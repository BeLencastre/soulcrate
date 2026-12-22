// O que as partes do lote compartilham: parâmetros, portas, caminhos, as faixas e como uma faixa termina.
import type { Caminhos } from '../ambiente';
import type { Emitir } from '../eventos';
import { registrarNaMemoria } from '../memoria';
import type { Parametros } from '../parametros';
import type { Acordado, Beets, Disco, MusicBrainz, Relogio, Slskd, Tela } from '../portas';
import type { Regras } from '../regras/arquivo';
import { Contador } from '../regras/contador';
import type { Item, StatusFinal } from './item';

export interface Portas {
  slskd: Slskd;
  musicBrainz: MusicBrainz;
  beets: Beets;
  disco: Disco;
  relogio: Relogio;
  tela: Tela;
  acordado: Acordado;
  /** o nome do executável do processo com esse PID (sem ".exe"), ou null se não existe */
  nomeDoProcesso: (pid: number) => string | null;
  /** um identificador novo para uma busca */
  novoId: () => string;
}

/** Os arquivos de uma execução, em `lotes/`. */
export interface ArquivosDaExecucao {
  resultado: string;
  naoBaixadas: string;
  diagnostico: string;
  catalogo: string;
  logDoBeets: string;
  registro: string;
  memoria: string;
  trava: string;
  cacheDoCatalogo: string;
}

export interface Lote {
  p: Parametros;
  regras: Regras;
  portas: Portas;
  caminhos: Caminhos;
  arquivos: ArquivosDaExecucao;
  id: string;
  emitir: Emitir;
  itens: Item[];
  /** quem travou ou recusou nesta execução: evitado nas faixas seguintes */
  usuariosRuins: Contador;
}

/** A faixa chegou ao fim: registra o motivo, lembra dela na próxima execução e avisa na tela. */
export function finalizar(lote: Lote, it: Item, status: StatusFinal, note = ''): void {
  it.status = status;
  if (status === 'importada' || status === 'baixada') it.note = ''; // limpa erros de tentativas anteriores
  if (note) it.note = note;
  if (status !== 'ja feita') {
    registrarNaMemoria(lote.portas.disco, lote.arquivos.memoria, status, it.key, it.line);
  }
  if (status === 'nao encontrada') {
    lote.portas.tela.escrever(`  x  NAO ENCONTRADA: ${it.line}  (${it.note})`, 'vermelho');
  } else if (status === 'falhou') {
    lote.portas.tela.escrever(`  x  FALHOU: ${it.line}  (${it.note})`, 'vermelho');
  }
}
