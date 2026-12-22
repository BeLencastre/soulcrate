// O andamento: a linha de progresso na tela e os eventos `item.status`, `item.final`, `progress` e o aviso de limite
// de buscas, sempre só o que mudou.
import type { Progress } from '@shared/eventos-lote';
import { caminhoRelativo } from '../ambiente';
import { carimboComFuso, horaMinuto } from '../datas';
import { arredondar } from '../regras/texto';
import type { Buscador } from './busca';
import type { Lote } from './contexto';
import { formatoDe } from './downloads';
import { ehFinal, type Item, type Status } from './item';

export type Contadores = Omit<Progress, 'v' | 't' | 'type'>;

const contar = (itens: readonly Item[], ...status: Status[]): number =>
  itens.filter((i) => status.includes(i.status)).length;

export class Andamento {
  private janelaCheia = false;
  private ultimoProgresso = 0;
  private readonly inicio: number;

  constructor(
    private readonly lote: Lote,
    private readonly buscador: Buscador,
    /** faixas já resolvidas antes do laço: não entram na estimativa de tempo */
    private readonly puladas: number,
  ) {
    this.inicio = lote.portas.relogio.agora();
  }

  get minutosDeExecucao(): number {
    return (this.lote.portas.relogio.agora() - this.inicio) / 60_000;
  }

  contadores(): Contadores {
    const { itens } = this.lote;
    const done = itens.filter((i) => ehFinal(i.status)).length;
    const feitas = done - this.puladas;
    const pausa = this.buscador.pausadasAte;
    return {
      done,
      total: itens.length,
      searching: contar(itens, 'buscando', 'verificar'),
      downloading: contar(itens, 'baixando'),
      remoteQueued: itens.filter((i) => i.status === 'baixando' && i.remoteQueued).length,
      waiting: contar(itens, 'pendente', 'pronta'),
      beets: contar(itens, 'importar', 'importando'),
      ok: contar(itens, 'importada', 'baixada'),
      notFound: contar(itens, 'nao encontrada'),
      failed: contar(itens, 'falhou', 'baixada (beets falhou)'),
      etaMin: feitas >= 3 ? arredondar((this.minutosDeExecucao / feitas) * (itens.length - done)) : null,
      searchesPausedUntil: pausa === null ? null : carimboComFuso(pausa),
      searchWindowFull: this.buscador.janelaCheia,
    };
  }

  mostrar(): void {
    const p = this.contadores();
    const { tela, relogio } = this.lote.portas;
    const fila = p.remoteQueued ? ` (${p.remoteQueued} na fila de outros usuarios)` : '';
    const eta = p.etaMin === null ? '' : ` | faltam ~${p.etaMin} min`;
    tela.escrever(
      `[${horaMinuto(relogio.agora())}] ${p.done}/${p.total} concluidas | buscando ${p.searching} | baixando ${p.downloading}${fila}` +
        ` | aguardando ${p.waiting} | beets ${p.beets} | ok ${p.ok} | nao achadas ${p.notFound} | falhas ${p.failed}${eta}`,
      'ciano',
    );
    const pausa = this.buscador.pausadasAte;
    if (pausa !== null) {
      tela.escrever(
        `         buscas pausadas ate ${horaMinuto(pausa)} (protecao contra bloqueio do servidor)`,
        'amarelo',
      );
    } else if (this.buscador.janelaCheia) {
      tela.escrever(
        `         limite de ${this.lote.p.BuscasPorJanela} buscas por 220 s atingido; aguardando`,
        'cinzaEscuro',
      );
    }
  }

  /** Compara cada faixa com o último publicado e emite só o que mudou. */
  publicarFaixas(): void {
    const { lote } = this;
    for (const it of lote.itens) {
      const atual = it.atual;
      const assinatura = `${it.status}|${it.etapa}|${it.idx}|${it.remoteQueued}|${atual?.usuario ?? ''}`;
      if (it.assinatura === assinatura) continue;
      it.assinatura = assinatura;
      const status = it.status;
      if (ehFinal(status)) {
        lote.emitir({
          type: 'item.final',
          key: it.key,
          line: it.line,
          status,
          note: it.note,
          via: it.via,
          local: it.local ? caminhoRelativo(lote.caminhos.raiz, it.local) : null,
          user: atual?.usuario ?? null,
          format: atual ? formatoDe(atual) : null,
        });
        continue;
      }
      const etapa = it.etapas[it.etapa];
      lote.emitir({
        type: 'item.status',
        key: it.key,
        line: it.line,
        status,
        ...(it.searchLine ? { searchLine: it.searchLine } : {}),
        ...((status === 'pendente' || status === 'buscando') && etapa
          ? { search: { kind: etapa.tipo, query: etapa.busca, stage: it.etapa + 1, stages: it.etapas.length } }
          : {}),
        ...(status === 'pronta' ? { candidates: it.candidatos.length } : {}),
        ...(atual && status === 'baixando'
          ? { user: atual.usuario, format: formatoDe(atual), attempt: it.idx + 1, remoteQueued: it.remoteQueued }
          : {}),
      });
    }
  }

  /** O aviso de limite de buscas (só na mudança) e o progresso periódico, para o app. */
  publicarProgresso(): void {
    const agora = this.lote.portas.relogio.agora();
    const cheia = this.buscador.janelaCheiaAgora;
    if (cheia !== this.janelaCheia) {
      this.janelaCheia = cheia;
      this.lote.emitir({
        type: 'search.windowFull',
        full: cheia,
        limit: this.lote.p.BuscasPorJanela,
        windowSeconds: 220,
      });
    }
    if (agora - this.ultimoProgresso >= 5000) {
      this.ultimoProgresso = agora;
      this.lote.emitir({ type: 'progress', ...this.contadores() });
    }
  }
}
