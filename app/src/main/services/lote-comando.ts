// Monta o comando que roda o lote: o motor em TypeScript (baixar-lista.mjs), com o próprio app como Node. Os argumentos
// vão em lista, então nomes com espaço, aspas e acentos não precisam de escape.
import { join } from 'node:path';
import { arquivosDaExecucao } from '@shared/lote';
import { argumentosDasOpcoes, type OpcoesLote } from '@shared/opcoes-lote';

export const SCRIPT_DO_MOTOR = 'baixar-lista.mjs';

/** O executável do app (ou o Electron do desenvolvimento) rodando como Node, na pasta do Soulcrate `dir`. */
export function envDoMotor(dir: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...env, ELECTRON_RUN_AS_NODE: '1', SOULCRATE_RAIZ: dir };
}

/**
 * O motor da pasta do Soulcrate. Uma pasta que o app não atualiza (clone do Git, "usar uma pasta que já existe") pode
 * não ter o arquivo: aí roda o que veio com o app.
 */
export function caminhoDoMotor(dir: string, doApp: string | null, existe: (caminho: string) => boolean): string | null {
  const candidatos = [dir, doApp].filter((pasta): pasta is string => pasta !== null);
  return candidatos.map((pasta) => join(pasta, SCRIPT_DO_MOTOR)).find(existe) ?? null;
}

export interface EntradaComando {
  /** pasta do Soulcrate (onde ficam o baixar-lista.mjs, o .env e lotes/) */
  dir: string;
  /** nome do arquivo da lista, dentro de `dir` */
  lista: string;
  idExecucao: string;
  opcoes: OpcoesLote;
  /** só para os testes ponta a ponta (apontam o motor para um slskd falso) */
  slskdUrl?: string | null;
}

/** Os parâmetros do lote, com os nomes que o baixar-lista.bat também aceita. */
export function parametrosDoLote(e: EntradaComando): string[] {
  const arq = arquivosDaExecucao(e.idExecucao);
  return [
    '-Lista',
    e.lista,
    '-IdExecucao',
    e.idExecucao,
    '-Eventos',
    arq.eventos,
    '-ArquivoParada',
    arq.parada,
    ...argumentosDasOpcoes(e.opcoes),
    ...(e.slskdUrl ? ['-SlskdUrl', e.slskdUrl] : []),
  ];
}
