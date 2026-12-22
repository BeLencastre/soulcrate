// Monta o comando que roda o lote: o motor em TypeScript (o próprio app como Node) ou o baixar-lista.ps1. Tudo aqui é
// puro e testado. No PowerShell é o ponto onde aspas, espaços e acentos dão errado: o `-ArgumentList` do Start-Process junta os itens com espaço e
// SEM aspas, então todo item com espaço precisa das suas, e o comando inteiro vai em -EncodedCommand para não
// depender de nenhuma regra de aspas da linha de comando do Windows.
import { join } from 'node:path';
import type { MotorDoLote } from '@shared/ipc';
import { arquivosDaExecucao } from '@shared/lote';
import { argumentosDasOpcoes, type OpcoesLote } from '@shared/opcoes-lote';

export const POWERSHELL = 'powershell.exe';

export const SCRIPT_DO_MOTOR: Readonly<Record<MotorDoLote, string>> = {
  typescript: 'baixar-lista.mjs',
  powershell: 'baixar-lista.ps1',
};

/** O executável do app (ou o Electron do desenvolvimento) rodando como Node. */
export function envDoMotor(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...env, ELECTRON_RUN_AS_NODE: '1' };
}

/** Argumentos do `powershell.exe` para rodar o baixar-lista.ps1 com esses parâmetros. */
export function argumentosDoPowerShell(dir: string, parametros: readonly string[]): string[] {
  const script = join(dir, SCRIPT_DO_MOTOR.powershell);
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...parametros];
}

export interface EntradaComando {
  /** pasta do Soulcrate (onde ficam o baixar-lista.ps1, o .env e lotes/) */
  dir: string;
  /** nome do arquivo da lista, dentro de `dir` */
  lista: string;
  idExecucao: string;
  opcoes: OpcoesLote;
  /** só para os testes ponta a ponta (apontam o script para um slskd falso) */
  slskdUrl?: string | null;
}

/** Os parâmetros do lote: os mesmos para os dois motores. */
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

/** Argumentos do `powershell.exe` que roda o lote (sem as aspas do `-ArgumentList`; ver `comandoDoLancador`). */
export function argumentosDoLote(e: EntradaComando): string[] {
  return argumentosDoPowerShell(e.dir, parametrosDoLote(e));
}

/** Texto entre aspas simples do PowerShell (`'` vira `''`; nada mais é especial lá dentro). */
export function literalPs(valor: string): string {
  return `'${valor.replace(/'/g, "''")}'`;
}

/** Item do `-ArgumentList`: com espaço, ganha aspas duplas (o Windows não permite `"` em nome de arquivo). */
export function itemDoArgumentList(valor: string): string {
  return /\s/.test(valor) ? `"${valor}"` : valor;
}

export interface EntradaLancador {
  argumentosDoLote: readonly string[];
  /** onde o lote grava a saída de texto e os erros (arquivos, não pipes: fechar o app não mata o lote) */
  saida: string;
  erro: string;
  cwd: string;
}

/** O PowerShell lançador: inicia o lote escondido, com stdout e stderr em arquivos, e sai. */
export function comandoDoLancador(e: EntradaLancador): string {
  const itens = e.argumentosDoLote.map((a) => literalPs(itemDoArgumentList(a))).join(', ');
  return [
    '$ErrorActionPreference = "Stop"',
    `Start-Process -FilePath ${literalPs(POWERSHELL)} -WindowStyle Hidden -WorkingDirectory ${literalPs(e.cwd)}` +
      ` -RedirectStandardOutput ${literalPs(e.saida)} -RedirectStandardError ${literalPs(e.erro)}` +
      ` -ArgumentList @(${itens})`,
  ].join('; ');
}

/** `-EncodedCommand`: base64 do texto em UTF-16 little-endian. */
export function codificarComando(comando: string): string {
  return Buffer.from(comando, 'utf16le').toString('base64');
}

/** Argumentos completos do lançador, prontos para o `spawn`. */
export function argumentosDoLancador(e: EntradaLancador): string[] {
  return [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-EncodedCommand',
    codificarComando(comandoDoLancador(e)),
  ];
}
