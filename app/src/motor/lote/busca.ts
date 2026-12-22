// As buscas no Soulseek (sem bloquear o laço): etapas por faixa, a busca só pelo artista (compartilhada), o limite
// de buscas por janela e a busca de teste que confere se o servidor bloqueou.
import { carimboComFuso } from '../datas';
import { ErroDoSlskd, type CorpoDaBusca } from '../portas';
import { candidatos, titulosDoArtista, type Resposta, type TituloDoArtista } from '../regras/arquivo';
import { regraDoMotivo, recusadaPela } from '../regras/versao';
import type { Etapa } from '../regras/etapas';
import { buscaValida } from '../regras/linha';
import { finalizar, type Lote } from './contexto';
import { registrarDiagnostico } from './diagnostico';
import { etapaAtual, type AndamentoDaBusca, type Item } from './item';

export const JANELA_MS = 220_000;
const LIMITE_DE_VAZIAS = 6;
const RESPOSTAS_DO_ARTISTA = 300;

interface CacheDoArtista {
  estado: 'buscando' | 'pronto';
  respostas: Resposta[];
  titulos: TituloDoArtista[] | null;
  /** não bateu no limite de respostas: as buscas "Artista Titulo" trariam os mesmos arquivos */
  completa: boolean;
}

interface Canario extends AndamentoDaBusca {
  id: string;
  start: number;
  busca: string;
}

export class Buscador {
  private readonly artistas = new Map<string, CacheDoArtista>();
  private buscas: number[] = [];
  private pausaAte = 0;
  private vaziasSeguidas = 0;
  /** última vez que ALGUMA busca voltou com respostas (= servidor respondendo) */
  private ultimaComRespostas = 0;
  private canario: Canario | null = null;
  private melhorBusca = '';
  private melhorTotal = 0;
  ultimaBusca = 0;

  constructor(private readonly lote: Lote) {}

  private get agora(): number {
    return this.lote.portas.relogio.agora();
  }

  get temCanario(): boolean {
    return this.canario !== null;
  }

  /** até quando as buscas estão pausadas, ou null */
  get pausadasAte(): number | null {
    return this.agora < this.pausaAte ? this.pausaAte : null;
  }

  get janelaCheia(): boolean {
    return this.buscas.length >= this.lote.p.BuscasPorJanela;
  }

  /** como `janelaCheia`, mas sem contar a pausa nem as buscas que já saíram da janela (o aviso ao app) */
  get janelaCheiaAgora(): boolean {
    const agora = this.agora;
    if (agora < this.pausaAte || this.canario) return false;
    return this.buscas.filter((t) => agora - t <= JANELA_MS).length >= this.lote.p.BuscasPorJanela;
  }

  temOrcamento(): boolean {
    const agora = this.agora;
    if (agora < this.pausaAte || this.canario) return false;
    this.buscas = this.buscas.filter((t) => agora - t <= JANELA_MS);
    return this.buscas.length < this.lote.p.BuscasPorJanela;
  }

  private redundante(it: Item, etapa: Etapa): boolean {
    const artista = it.pedido.artistaBusca;
    if (etapa.tipo !== 'q' || !artista) return false;
    const c = this.artistas.get(it.pedido.chaveArtista);
    if (!c || c.estado !== 'pronto' || !c.completa) return false;
    return etapa.busca.toLowerCase().includes(artista.toLowerCase());
  }

  private corpo(id: string, busca: string, limiteMs: number, respostas: number, arquivos: number): CorpoDaBusca {
    return {
      id,
      searchText: busca,
      filterResponses: true,
      minimumResponseFileCount: 1,
      fileLimit: arquivos,
      searchTimeout: limiteMs,
      responseLimit: respostas,
    };
  }

  async iniciar(it: Item): Promise<void> {
    const etapa = etapaAtual(it);
    const id = this.lote.portas.novoId();
    const doArtista = etapa.tipo === 'artist';
    if (!buscaValida(etapa.busca)) {
      await this.ignorarInvalida(it, etapa, 'nenhum termo com mais de 1 caractere');
      return;
    }
    const corpo = this.corpo(
      id,
      etapa.busca,
      doArtista ? 25_000 : 15_000,
      doArtista ? RESPOSTAS_DO_ARTISTA : 100,
      10_000,
    );
    try {
      await this.lote.portas.slskd.criarBusca(corpo);
    } catch (e) {
      // 400 = o slskd recusou ESTA consulta; ele está no ar, então não conta como "slskd fora do ar"
      if (e instanceof ErroDoSlskd && e.status === 400) {
        await this.ignorarInvalida(it, etapa, 'o slskd recusou a busca (HTTP 400)');
        return;
      }
      throw e;
    }
    const agora = this.agora;
    this.buscas.push(agora);
    it.searchId = id;
    it.searchStart = agora;
    it.status = 'buscando';
    it.searchIsArtist = doArtista;
    it.runAt = null;
    it.stopAt = null;
    it.refetched = false;
    it.firstSearchAt ??= agora;
    if (doArtista) {
      this.artistas.set(it.pedido.chaveArtista, {
        estado: 'buscando',
        respostas: [],
        titulos: [],
        completa: false,
      });
    }
    this.ultimaBusca = this.agora;
  }

  /**
   * Consulta que o slskd não aceita: pula a etapa (sem gastar o limite de buscas). Se era a busca do artista, o
   * cache fica "pronto e vazio" para as outras faixas dele não tentarem de novo.
   */
  private async ignorarInvalida(it: Item, etapa: Etapa, porque: string): Promise<void> {
    this.lote.portas.tela.escrever(`  -  busca ignorada ('${etapa.busca}'): ${porque}`, 'amareloEscuro');
    this.lote.emitir({
      type: 'warning',
      code: 'search_invalid',
      message: `busca ignorada: ${etapa.busca} (${porque})`,
    });
    it.invalidQuery = true;
    if (etapa.tipo === 'artist') {
      this.artistas.set(it.pedido.chaveArtista, { estado: 'pronto', respostas: [], titulos: null, completa: false });
    }
    await this.processarRespostas(it, []);
  }

  /** A próxima faixa pendente que pode andar agora. As que o cache do artista resolve são resolvidas aqui. */
  async proximaPendente(): Promise<Item | null> {
    const agora = this.agora;
    for (const it of this.lote.itens) {
      if (it.status !== 'pendente') continue;
      if (it.notBefore !== null && it.notBefore > agora) continue;
      const etapa = etapaAtual(it);
      if (etapa.tipo === 'artist') {
        const c = this.artistas.get(it.pedido.chaveArtista);
        if (c?.estado === 'pronto') {
          await this.processarRespostas(it, c.respostas); // reaproveita, sem nova busca
          continue;
        }
        if (c?.estado === 'buscando') continue; // outra faixa já está buscando
      } else if (this.redundante(it, etapa)) {
        await this.processarRespostas(it, []);
        continue;
      }
      return it;
    }
    return null;
  }

  /**
   * Acompanha uma busca até ela TERMINAR e devolve as respostas (null = ainda não terminou). O slskd só grava as
   * respostas quando a busca termina: passado o tempo, ela é PARADA (o que a conclui e preserva o que chegou).
   */
  private async respostasQuandoTerminar(
    id: string,
    enviada: number,
    segundos: number,
    st: AndamentoDaBusca,
  ): Promise<Resposta[] | null> {
    const { slskd } = this.lote.portas;
    const agora = this.agora;
    const s = await slskd.busca(id);
    const estado = String(s.state ?? '');
    if (!s.isComplete && !/completed/i.test(estado)) {
      if (!/inprogress/i.test(estado)) {
        // ainda na fila do slskd (ele roda poucas buscas por vez): não conta o tempo, até 3 min
        if (agora - enviada < 180_000) return null;
      } else st.runAt ??= agora;
      const rodando = agora - (st.runAt ?? enviada);
      if (st.stopAt === null) {
        if (rodando < segundos * 1000) return null;
        await slskd.pararBusca(id).catch(() => undefined); // as respostas recebidas são mantidas
        st.stopAt = agora;
        return null;
      }
      if (agora - st.stopAt < 20_000) return null; // não concluiu ao parar: lê o que houver
    }
    const respostas = await slskd.respostas(id);
    // a busca diz que teve respostas, mas a lista veio vazia: ainda gravando no banco; lê de novo
    if (respostas.length === 0 && (s.responseCount ?? 0) > 0 && !st.refetched) {
      st.refetched = true;
      return null;
    }
    return respostas;
  }

  async acompanhar(it: Item): Promise<void> {
    const idade = this.agora - it.searchStart;
    let respostas: Resposta[];
    try {
      const lidas = await this.respostasQuandoTerminar(it.searchId, it.searchStart, it.searchIsArtist ? 30 : 20, it);
      if (lidas === null) return;
      respostas = lidas;
    } catch (e) {
      if (e instanceof ErroDoSlskd && e.status === 404) {
        // a busca sumiu do slskd (reiniciou?): refaz a mesma etapa uma vez, sem contar como "0 respostas"
        if (it.searchIsArtist) this.artistas.delete(it.pedido.chaveArtista);
        if (!it.lostOnce) {
          it.lostOnce = true;
          it.status = 'pendente';
          return;
        }
      } else if (idade < 240_000) throw e; // erro de rede: o laço principal tenta de novo
      respostas = [];
    }
    await this.lote.portas.slskd.apagarBusca(it.searchId).catch(() => undefined);

    if (it.searchIsArtist) {
      let arquivos = 0;
      let maior = 0;
      for (const r of respostas) {
        const n = r.files?.length ?? 0;
        arquivos += n;
        maior = Math.max(maior, n);
      }
      // NÃO é completa: 0 respostas (busca que falhou não prova nada) e usuário com 100+ arquivos (os clientes
      // cortam a lista que devolvem, então a faixa pedida pode ter ficado de fora)
      const completa =
        respostas.length > 0 && respostas.length < RESPOSTAS_DO_ARTISTA * 0.9 && arquivos < 9000 && maior < 100;
      this.artistas.set(it.pedido.chaveArtista, { estado: 'pronto', respostas, titulos: null, completa });
    }
    if (respostas.length > 0) {
      this.vaziasSeguidas = 0;
      this.ultimaComRespostas = this.agora;
      if (respostas.length > this.melhorTotal) {
        this.melhorTotal = respostas.length;
        this.melhorBusca = etapaAtual(it).busca;
      }
    } else {
      this.vaziasSeguidas++;
      // várias buscas seguidas sem NENHUMA resposta: ou o servidor bloqueou, ou são faixas que ninguém
      // compartilha. Uma busca de teste com algo que SEMPRE tem resposta decide.
      if (this.vaziasSeguidas >= LIMITE_DE_VAZIAS && !this.canario && this.agora >= this.pausaAte) {
        await this.iniciarCanario();
      }
    }
    await this.processarRespostas(it, respostas);
  }

  async iniciarCanario(): Promise<void> {
    const busca = this.melhorBusca && this.melhorTotal >= 20 ? this.melhorBusca : 'daft punk';
    const id = this.lote.portas.novoId();
    try {
      await this.lote.portas.slskd.criarBusca(this.corpo(id, busca, 10_000, 20, 500));
    } catch {
      this.vaziasSeguidas = 0;
      return;
    }
    const agora = this.agora;
    this.buscas.push(agora);
    this.canario = { id, start: agora, busca, runAt: null, stopAt: null, refetched: false };
    this.lote.portas.tela.escrever(
      `  ?  buscas sem resposta: conferindo se o servidor do Soulseek bloqueou (busca de teste: '${busca}')...`,
      'amareloEscuro',
    );
    this.lote.emitir({ type: 'search.check', phase: 'start', query: busca });
  }

  async acompanharCanario(): Promise<void> {
    const c = this.canario;
    if (!c) return;
    const idade = this.agora - c.start;
    let n: number;
    try {
      // mesma regra das buscas normais: só lê depois de terminar
      const respostas = await this.respostasQuandoTerminar(c.id, c.start, 12, c);
      if (respostas === null) return;
      n = respostas.length;
    } catch (e) {
      if (e instanceof ErroDoSlskd && e.status !== 404 && idade < 240_000) throw e;
      n = 0;
    }
    await this.lote.portas.slskd.apagarBusca(c.id).catch(() => undefined);
    this.canario = null;
    this.vaziasSeguidas = 0;
    const { lote } = this;
    const esperando = lote.itens.filter((i) => i.status === 'verificar');
    if (n > 0) {
      this.ultimaComRespostas = this.agora;
      lote.portas.tela.escrever(
        `     servidor respondendo normalmente (${n} respostas no teste): as buscas vazias eram faixas que ninguem compartilha. Sem pausa.`,
        'cinzaEscuro',
      );
      lote.emitir({ type: 'search.check', phase: 'end', query: c.busca, responses: n, blocked: false });
      for (const it of esperando) this.naoEncontrada(it);
      return;
    }
    // bloqueio confirmado: pausa e devolve para a fila o que só teve buscas vazias
    const minutos = lote.p.PausaBloqueioMin;
    this.pausaAte = this.agora + minutos * 60_000;
    lote.portas.tela.escrever(
      `  !! busca de teste tambem sem resposta: o servidor do Soulseek limitou as buscas. Pausando buscas por ${minutos} min (downloads continuam).`,
      'amarelo',
    );
    lote.emitir({ type: 'search.check', phase: 'end', query: c.busca, responses: 0, blocked: true });
    lote.emitir({ type: 'search.paused', until: carimboComFuso(this.pausaAte), minutes: minutos, reason: 'bloqueio' });
    for (const it of esperando) {
      it.retried = true;
      it.pauseReset = true;
      it.etapa = 0;
      it.status = 'pendente';
      it.notBefore = this.pausaAte;
      it.firstSearchAt = null;
    }
    for (const it of lote.itens) {
      if (it.status === 'pendente' && it.respostas === 0 && !it.pauseReset) {
        it.pauseReset = true;
        it.etapa = 0;
        it.notBefore = this.pausaAte;
      }
      const cache = this.artistas.get(it.pedido.chaveArtista);
      if (cache?.estado === 'pronto' && cache.respostas.length === 0) this.artistas.delete(it.pedido.chaveArtista);
    }
  }

  async processarRespostas(it: Item, respostas: readonly Resposta[]): Promise<void> {
    const { regras, usuariosRuins } = this.lote;
    it.respostas += respostas.length;
    let lista = candidatos(it.pedido, respostas, regras, usuariosRuins, it.diagnostico);
    let usouOriginal = false;
    if (lista.length === 0 && it.original && respostas.length > 0) {
      // o título corrigido não achou: tenta o da lista
      lista = candidatos(it.original, respostas, regras, usuariosRuins, null);
      usouOriginal = lista.length > 0;
    }
    const primeiro = lista[0];
    if (primeiro) {
      it.candidatos = lista;
      it.idx = 0;
      it.status = 'pronta';
      const via: string[] = [];
      if (usouOriginal) via.push('titulo original da lista (a correcao do catalogo nao achou)');
      else if (it.corrected) via.push(it.corrected);
      if (etapaAtual(it).tipo === 'artist') via.push('busca pelo artista');
      if (primeiro.aproximado) via.push(`titulo aproximado: '${primeiro.aproximado}'`);
      it.via = via.join('; ');
      return;
    }
    // próxima etapa (pulando as buscas já cobertas por uma busca completa do artista)
    let proxima = it.etapa + 1;
    for (let etapa = it.etapas[proxima]; etapa && this.redundante(it, etapa); etapa = it.etapas[proxima]) {
      it.skipped++;
      proxima++;
    }
    if (proxima < it.etapas.length) {
      it.etapa = proxima;
      it.status = 'pendente';
      return;
    }
    // 0 respostas em TUDO: se outra busca teve respostas depois que esta faixa começou, o servidor está ok e
    // ninguém compartilha a faixa. Senão, fica em espera até a busca de teste dizer se houve bloqueio.
    if (
      it.respostas === 0 &&
      !it.invalidQuery &&
      !it.retried &&
      it.firstSearchAt !== null &&
      this.ultimaComRespostas < it.firstSearchAt
    ) {
      it.status = 'verificar';
      if (!this.canario) await this.iniciarCanario();
      return;
    }
    this.naoEncontrada(it);
  }

  private naoEncontrada(it: Item): void {
    const { motivos } = it.diagnostico;
    const soFormato = it.diagnostico.parecidos.filter((d) => d.score >= 4).length;
    const regra = recusadaPela(motivos.chaves());
    const pelaRegra = motivos.chaves().reduce((n, chave) => n + (regraDoMotivo(chave) ? motivos.total(chave) : 0), 0);
    let porque: string;
    if (it.respostas === 0 && it.invalidQuery) {
      porque = '0 respostas (o slskd recusou algumas buscas: nome curto demais)';
    } else if (it.respostas === 0) porque = 'ninguem tem (0 respostas)';
    else if (regra === 'versao') {
      porque = `existe, mas so em versao recusada (${pelaRegra} arquivo(s)) - veja o diagnostico`;
    } else if (regra === 'versao-e-formato') {
      porque = `existe, mas nenhum arquivo cumpre a versao e o formato juntos (${pelaRegra} arquivo(s)) - veja o diagnostico`;
    } else if (soFormato > 0) {
      porque = `existe, mas so em formato/qualidade recusados (${soFormato} arquivo(s)) - veja o diagnostico`;
    } else porque = `${it.respostas} respostas, nenhuma compativel`;
    if (it.catNote) porque += ` | ${it.catNote}`;
    finalizar(this.lote, it, 'nao encontrada', porque);
    registrarDiagnostico(this.lote, it, this.titulosAchados(it));
  }

  private titulosAchados(it: Item): TituloDoArtista[] | null {
    const cache = this.artistas.get(it.pedido.chaveArtista);
    if (cache?.estado !== 'pronto') return null;
    cache.titulos ??= titulosDoArtista(it.pedido, cache.respostas);
    return cache.titulos;
  }
}
