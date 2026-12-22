// A memória da lista (`lotes/estado-<lista>.tsv`): `status<TAB>chave<TAB>linha`, para continuar de onde parou.
import { anexarLinhas, lerLinhas } from './arquivos';
import type { Disco } from './portas';

/** chave → último status registrado */
export function lerMemoria(disco: Disco, arquivo: string): Map<string, string> {
  const memoria = new Map<string, string>();
  for (const linha of lerLinhas(disco, arquivo) ?? []) {
    const [status, chave] = linha.split('\t');
    if (status !== undefined && chave !== undefined) memoria.set(chave.toLowerCase(), status);
  }
  return memoria;
}

export function registrarNaMemoria(disco: Disco, arquivo: string, status: string, chave: string, linha: string): void {
  try {
    anexarLinhas(disco, arquivo, [`${status}\t${chave}\t${linha}`]);
  } catch {
    /* sem a memória o lote segue; a faixa só volta a ser tentada na próxima */
  }
}

/** Os status da execução anterior que fazem a faixa ser pulada. */
export function statusQuePulam(retentar: boolean): ReadonlySet<string> {
  const pulam = ['importada', 'baixada', 'baixada (beets falhou)', 'ja na biblioteca'];
  if (!retentar) pulam.push('nao encontrada', 'falhou');
  return new Set(pulam);
}
