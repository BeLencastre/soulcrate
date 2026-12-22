// Uma faixa da lista durante a execução: o que o lote sabe dela e em que ponto está.
import { Diagnostico, type Candidato } from '../regras/arquivo';
import type { Etapa } from '../regras/etapas';
import type { Pedido } from '../regras/linha';

export const STATUS_FINAIS = [
  'importada',
  'baixada',
  'baixada (beets falhou)',
  'nao encontrada',
  'falhou',
  'ja na biblioteca',
  'ja feita',
] as const;

export type StatusFinal = (typeof STATUS_FINAIS)[number];

export type Status =
  'pendente' | 'buscando' | 'verificar' | 'pronta' | 'baixando' | 'importar' | 'importando' | StatusFinal;

export const ehFinal = (s: Status): s is StatusFinal => (STATUS_FINAIS as readonly string[]).includes(s);

/** O andamento de uma busca no slskd (também o da busca de teste). */
export interface AndamentoDaBusca {
  /** quando começou a rodar */
  runAt: number | null;
  /** quando foi pedida a parada */
  stopAt: number | null;
  refetched: boolean;
}

export interface Item extends AndamentoDaBusca {
  line: string;
  key: string;
  pedido: Pedido;
  /** o pedido da lista, quando o catálogo trocou o título da busca */
  original: Pedido | null;
  status: Status;
  etapas: Etapa[];
  etapa: number;
  searchId: string;
  searchStart: number;
  searchIsArtist: boolean;
  firstSearchAt: number | null;
  notBefore: number | null;
  respostas: number;
  diagnostico: Diagnostico;
  candidatos: Candidato[];
  idx: number;
  atual: Candidato | null;
  started: number;
  activeAt: number | null;
  /** quando o slskd disse que concluiu, enquanto o arquivo ainda não chegou inteiro */
  concluidoEm: number | null;
  remoteQueued: boolean;
  note: string;
  /** caminho completo do arquivo baixado */
  local: string;
  via: string;
  searchLine: string;
  corrected: string;
  catNote: string;
  fora: boolean;
  skipped: number;
  retried: boolean;
  pauseReset: boolean;
  lostOnce: boolean;
  invalidQuery: boolean;
  /** a última situação publicada em evento */
  assinatura: string;
}

export function novoItem(line: string, key: string, pedido: Pedido, etapas: Etapa[]): Item {
  return {
    line,
    key,
    pedido,
    original: null,
    status: 'pendente',
    etapas,
    etapa: 0,
    searchId: '',
    searchStart: 0,
    searchIsArtist: false,
    firstSearchAt: null,
    notBefore: null,
    respostas: 0,
    diagnostico: new Diagnostico(),
    candidatos: [],
    idx: 0,
    atual: null,
    started: 0,
    activeAt: null,
    concluidoEm: null,
    remoteQueued: false,
    note: '',
    local: '',
    via: '',
    searchLine: '',
    corrected: '',
    catNote: '',
    fora: false,
    skipped: 0,
    retried: false,
    pauseReset: false,
    lostOnce: false,
    invalidQuery: false,
    runAt: null,
    stopAt: null,
    refetched: false,
    assinatura: '',
  };
}

/** A etapa de busca em que a faixa está. */
export function etapaAtual(it: Item): Etapa {
  const etapa = it.etapas[it.etapa];
  if (!etapa) throw new Error(`faixa sem etapa de busca: ${it.line}`);
  return etapa;
}
