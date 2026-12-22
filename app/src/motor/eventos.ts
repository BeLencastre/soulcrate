// Um evento por linha (JSONL, UTF-8 sem BOM) no arquivo de `-Eventos`; sem ele, não faz nada.
import { VERSAO_EVENTOS, type EventoLote } from '@shared/eventos-lote';
import { carimboDoEvento } from './datas';
import type { Disco, Relogio } from './portas';

/** O evento sem os campos que o emissor preenche. */
export type DadosDoEvento = EventoLote extends infer E ? (E extends EventoLote ? Omit<E, 'v' | 't'> : never) : never;

export type Emitir = (evento: DadosDoEvento) => void;

export function criarEmissor(disco: Disco, relogio: Relogio, arquivo: string | null): Emitir {
  return ({ type, ...campos }) => {
    if (!arquivo) return;
    const linha = JSON.stringify({ v: VERSAO_EVENTOS, t: carimboDoEvento(relogio.agora()), type, ...campos });
    try {
      disco.anexar(arquivo, `${linha}\n`);
    } catch {
      /* um evento perdido não pode parar o lote */
    }
  };
}
