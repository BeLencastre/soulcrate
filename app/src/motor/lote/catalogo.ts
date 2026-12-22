// Confere os títulos da lista no MusicBrainz ANTES de gastar buscas no Soulseek: corrige grafia e título incompleto
// e marca os que não existem no catálogo do artista (lista errada). Cache por artista em lotes/catalogo-mb (7 dias).
import { join } from 'node:path';
import type { CatalogResult } from '@shared/eventos-lote';
import { gravarLinhas, lerLinhas } from '../arquivos';
import { acharNoCatalogo, escaparLucene, lerGravacoes, type Gravacao, type NoCatalogo } from '../regras/catalogo';
import { montarEtapas } from '../regras/etapas';
import { temArtista } from '../regras/grafia';
import { interpretarLinha, RE_FORA_DO_ASCII, type Pedido } from '../regras/linha';
import { normalizar } from '../regras/texto';
import type { Lote } from './contexto';
import type { Item } from './item';

const VALIDADE_MS = 7 * 24 * 60 * 60_000;

/** O que se precisa saber de fora da conferência. */
export interface OpcoesDaConferencia {
  parar: () => boolean;
  /** quantas linhas da lista são de cada artista (decide a ordem das etapas de busca) */
  faixasPorArtista: (chave: string) => number;
}

class Catalogo {
  private readonly memoria = new Map<string, Gravacao[] | null>();
  /** artista → total de gravações com esse nome no MusicBrainz */
  readonly totais = new Map<string, number>();

  constructor(private readonly lote: Lote) {}

  private async consultar(consulta: string, limite: number, inicio = 0): Promise<unknown> {
    return this.lote.portas.musicBrainz.gravacoes(consulta, limite, inicio);
  }

  private doCache(arquivo: string, chave: string): Gravacao[] | null {
    const { disco, relogio } = this.lote.portas;
    const quando = disco.modificadoEm(arquivo);
    if (quando === null || relogio.agora() - quando >= VALIDADE_MS) return null;
    let total = 0;
    const faixas: Gravacao[] = [];
    for (const linha of lerLinhas(disco, arquivo) ?? []) {
      const [a = '', ...resto] = linha.split('\t');
      if (a === '#total') total = Number(resto[0]) || 0;
      else if (resto.length) faixas.push({ artista: a, titulo: resto.join('\t') });
    }
    this.totais.set(chave, Math.max(total, faixas.length));
    return faixas;
  }

  /** Faixas do artista (até 300 gravações, sem repetir título). null = não deu para consultar. */
  async faixasDoArtista(artista: string): Promise<Gravacao[] | null> {
    const chave = normalizar(artista);
    if (!chave) return null;
    const lembrada = this.memoria.get(chave);
    if (lembrada !== undefined) return lembrada;
    const { disco, musicBrainz } = this.lote.portas;
    const pasta = this.lote.arquivos.cacheDoCatalogo;
    const nomeSeguro = chave.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
    const arquivo = join(pasta, `${nomeSeguro}.tsv`);
    let faixas = this.doCache(arquivo, chave);
    if (faixas === null) {
      const acumuladas: Gravacao[] = [];
      const vistas = new Set<string>();
      let falhou = false;
      let total = 0;
      // "Byørn" e "byorn"
      const nomes = RE_FORA_DO_ASCII.test(artista) ? [artista, chave] : [artista];
      for (const nome of nomes) {
        for (let inicio = 0; inicio < 300; inicio += 100) {
          const r = await this.consultar(`artistname:"${escaparLucene(nome)}"`, 100, inicio);
          if (r === null) {
            falhou = true;
            if (inicio === 0 && acumuladas.length === 0 && !musicBrainz.disponivel()) {
              this.memoria.set(chave, null);
              return null;
            }
            break;
          }
          const { count, recordings } = r as { count?: number; recordings?: unknown[] };
          total = Math.max(total, count ?? 0);
          for (const g of lerGravacoes(r)) {
            const k = `${normalizar(g.artista)}\t${normalizar(g.titulo)}`;
            if (!vistas.has(k)) {
              vistas.add(k);
              acumuladas.push(g);
            }
          }
          if ((recordings?.length ?? 0) < 100 || inicio + 100 >= (count ?? 0)) break;
        }
        if (acumuladas.length > 0) break;
      }
      faixas = acumuladas;
      // acima das 300 lidas, o catálogo está CORTADO (nome comum são vários artistas) e "não existe" não vale
      this.totais.set(chave, Math.max(total, faixas.length));
      if (!falhou || faixas.length > 0) {
        try {
          disco.criarPasta(pasta);
          gravarLinhas(disco, arquivo, [
            `#total\t${this.totais.get(chave) ?? 0}`,
            ...faixas.map((g) => `${g.artista}\t${g.titulo}`),
          ]);
        } catch {
          /* sem o cache, só se consulta de novo na próxima execução */
        }
      }
    }
    this.memoria.set(chave, faixas);
    return faixas;
  }

  /** Busca direta "artista + título": pega faixas fora das 300 do artista, e erros de grafia. */
  async direta(pedido: Pedido): Promise<Gravacao[]> {
    const saida = lerGravacoes(
      await this.consultar(
        `recording:"${escaparLucene(pedido.base)}" AND artistname:"${escaparLucene(pedido.artista)}"`,
        25,
      ),
    );
    // tolerante: busca aproximada (~) nas palavras do título. Em minúsculas, porque AND/OR/NOT seriam operadores
    const termos = (texto: string): string[] =>
      texto
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => /[\p{L}\p{N}]/u.test(w));
    const titulo = termos(pedido.base)
      .map((w) => (w.length >= 4 ? `${escaparLucene(w)}~` : escaparLucene(w)))
      .join(' ');
    const artista = termos(pedido.artista).map(escaparLucene).join(' ');
    if (titulo && artista) {
      saida.push(...lerGravacoes(await this.consultar(`recording:(${titulo}) AND artist:(${artista})`, 25)));
    }
    return saida;
  }
}

/** Troca o título usado na busca (a linha original continua no relatório e na memória). */
export function trocarTitulo(
  it: Item,
  base: string,
  semBuscaArtista: boolean,
  faixas: (chave: string) => number,
): void {
  const i = it.line.indexOf(' - ');
  const artista = i > 0 ? it.line.slice(0, i) : it.pedido.artista;
  const linha = `${artista} - ${base}${it.pedido.mix ? ` (${it.pedido.mix})` : ''}`;
  const original = it.pedido;
  it.searchLine = linha;
  it.pedido = { ...interpretarLinha(linha), duracao: original.duracao };
  it.original = original;
  it.etapas = montarEtapas(it.pedido, faixas, semBuscaArtista);
  // a correção pode estar errada: as buscas com o título ORIGINAL ficam no fim, e as respostas são conferidas com os dois
  const jaTem = new Set(it.etapas.map((e) => e.busca.toLowerCase()));
  for (const busca of original.buscas) {
    if (!jaTem.has(busca.toLowerCase())) it.etapas.push({ tipo: 'q', busca });
  }
}

export async function conferirNoCatalogo(lote: Lote, o: OpcoesDaConferencia): Promise<void> {
  const aConferir = lote.itens.filter(
    (i) => i.status === 'pendente' && i.pedido.artista && i.pedido.tokensBase.length > 0 && !i.pedido.remixer,
  );
  if (aConferir.length === 0) return;
  const { portas, p, regras } = lote;
  const { tela, musicBrainz } = portas;
  const total = aConferir.length;
  tela.escrever(
    `Conferindo os titulos no catalogo do MusicBrainz (${total} faixas; 1 consulta/s, cache de 7 dias; -SemCatalogo desliga)...`,
    'cinzaEscuro',
  );
  lote.emitir({ type: 'catalog.progress', done: 0, total });
  if ((await musicBrainz.gravacoes('artistname:"daft punk"', 1, 0)) === null) {
    tela.escrever('  (catalogo do MusicBrainz indisponivel agora; seguindo sem conferir)', 'amareloEscuro');
    lote.emitir({
      type: 'warning',
      code: 'musicbrainz_unavailable',
      message: 'catalogo do MusicBrainz indisponivel; seguindo sem conferir',
    });
    return;
  }
  const catalogo = new Catalogo(lote);
  const relatorio: string[] = [];
  const conta = { ok: 0, corrigidas: 0, fora: 0, semDados: 0 };
  let i = 0;

  const registrar = (
    it: Item,
    resultado: CatalogResult['result'] | '?',
    detalhe = '',
    parecidos: string[] = [],
  ): void => {
    relatorio.push(detalhe ? `${resultado}\t${it.line}\t${detalhe}` : `${resultado}\t${it.line}`);
    lote.emitir({
      type: 'catalog.result',
      key: it.key,
      line: it.line,
      result: resultado === '?' ? 'INDISPONIVEL' : resultado,
      searchLine: it.searchLine,
      similar: parecidos,
      detail: detalhe,
    });
  };

  const conferir = async (it: Item): Promise<void> => {
    const pedido = it.pedido;
    const faixas = await catalogo.faixasDoArtista(pedido.artista);
    if (faixas === null) {
      conta.semDados++;
      registrar(it, '?', '(catalogo indisponivel)');
      return;
    }
    const doArtista = (g: Gravacao): boolean => temArtista(pedido, normalizar(g.artista));
    const minhas = faixas.filter(doArtista);
    let achado: NoCatalogo = acharNoCatalogo(pedido, minhas, regras.toleraGrafia);
    if (achado.tipo !== 'exato') {
      const mais = (await catalogo.direta(pedido)).filter(doArtista);
      if (mais.length) {
        minhas.push(...mais);
        achado = acharNoCatalogo(pedido, minhas, regras.toleraGrafia);
      }
    }
    if (minhas.length === 0) {
      conta.semDados++;
      registrar(it, 'SEM DADOS', '(artista nao encontrado no MusicBrainz: busca normal)');
      return;
    }
    const totalNoCatalogo = catalogo.totais.get(normalizar(pedido.artista)) ?? 0;
    if (achado.tipo === 'exato') {
      conta.ok++;
      registrar(it, 'OK');
    } else if (achado.tipo === 'fora' && totalNoCatalogo > faixas.length) {
      // nome comum (vários artistas com o mesmo nome) e catálogo cortado: ausência não prova nada
      conta.semDados++;
      registrar(
        it,
        'NAO CONFIRMADO',
        `(catalogo de '${pedido.artista}' cortado: ${totalNoCatalogo} gravacoes com esse nome; busca normal)`,
      );
    } else if (achado.tipo === 'fora') {
      conta.fora++;
      it.fora = true;
      const parecidos = achado.sugestoes.length
        ? `parecidos: ${achado.sugestoes.join(' | ')}`
        : 'nenhum titulo parecido';
      it.catNote = `titulo nao existe no catalogo de '${pedido.artista}' no MusicBrainz (${minhas.length} faixas); ${parecidos}`;
      registrar(it, 'NAO EXISTE', parecidos, achado.sugestoes);
    } else {
      conta.corrigidas++;
      trocarTitulo(it, achado.base, p.SemBuscaArtista, o.faixasPorArtista);
      it.corrected = `titulo corrigido pelo catalogo: '${pedido.base}' -> '${achado.base}'`;
      registrar(it, 'CORRIGIDO', `-> ${it.searchLine}`);
      tela.escrever(`  ~  ${it.line}  ->  ${it.searchLine}`, 'cianoEscuro');
    }
  };

  for (const it of aConferir) {
    if (o.parar()) break;
    i++;
    if (i > 1) lote.emitir({ type: 'catalog.progress', done: i - 1, total });
    if (!musicBrainz.disponivel()) {
      registrar(it, '?', '(MusicBrainz parou de responder)');
      conta.semDados++;
      continue;
    }
    if (i % 15 === 0) tela.escrever(`  ... ${i}/${total}`, 'cinzaEscuro');
    try {
      await conferir(it);
    } catch (e) {
      conta.semDados++;
      registrar(it, '?', `(erro: ${(e as Error).message})`);
    }
  }
  lote.emitir({ type: 'catalog.progress', done: i, total });
  try {
    gravarLinhas(portas.disco, lote.arquivos.catalogo, [
      `# Conferencia dos titulos no catalogo do MusicBrainz (${lote.id})`,
      '# OK = existe | CORRIGIDO = grafia/titulo completado (a busca usa o titulo corrigido)',
      '# NAO EXISTE = o artista esta no MusicBrainz, mas esse titulo nao: provavelmente errado na lista',
      '# NAO CONFIRMADO = nome de artista comum (catalogo cortado): nao da para afirmar que nao existe; busca normal',
      '# SEM DADOS = artista nao esta no MusicBrainz (comum em edits/bootlegs): busca normal',
      '',
      ...relatorio,
    ]);
  } catch {
    /* sem o relatório, o resultado vai para a tela e para os eventos */
  }
  tela.escrever(
    `Catalogo: ${conta.ok} confirmadas | ${conta.corrigidas} corrigidas | ${conta.fora} NAO EXISTEM no catalogo | ${conta.semDados} sem dados  (${lote.arquivos.catalogo})`,
    'ciano',
  );
  if (conta.fora > 0) {
    tela.escrever(
      p.PularForaDoCatalogo
        ? `  as ${conta.fora} que nao existem serao puladas (-PularForaDoCatalogo)`
        : `  as ${conta.fora} que nao existem ficam para o fim (use -PularForaDoCatalogo para nem buscar)`,
      'amarelo',
    );
  }
}
