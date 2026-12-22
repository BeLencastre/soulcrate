// A pasta do Soulcrate vista pelo lote: o .env, a chave do slskd, onde ficam a lista, os downloads e os relatórios.
import { basename, extname, isAbsolute, resolve, sep } from 'node:path';
import { lerEnv } from '@shared/env';
import { lerLinhas } from './arquivos';
import type { Parametros } from './parametros';
import type { Disco } from './portas';
import { lerVersoes, type OrdemDasVersoes } from './regras/versao';
import { decodificarTexto } from './regras/lista';

/** Códigos de saída do lote (docs/eventos-lote.md). */
export const CODIGO = {
  concluido: 0,
  erro: 1,
  parado: 2,
  slskdFora: 3,
  config: 4,
  jaRodando: 5,
  interrompido: 130,
} as const;

/** Erro esperado, com o código de saída próprio. */
export type CodigoDoLote = (typeof CODIGO)[keyof typeof CODIGO];

export class ErroDoLote extends Error {
  constructor(
    readonly codigo: CodigoDoLote,
    message: string,
  ) {
    super(message);
    this.name = 'ErroDoLote';
  }
}

export interface Caminhos {
  raiz: string;
  lista: string;
  downloads: string;
  lotes: string;
  eventos: string | null;
  parada: string | null;
}

export function naRaiz(raiz: string, caminho: string): string {
  return isAbsolute(caminho) ? caminho : resolve(raiz, caminho);
}

/** Caminho relativo à pasta do Soulcrate, com "/" (como vai nos eventos). */
export function caminhoRelativo(raiz: string, caminho: string): string {
  let completo = resolve(raiz, caminho);
  const base = resolve(raiz).replace(/[\\/]+$/, '') + sep;
  if (completo.toLowerCase().startsWith(base.toLowerCase())) completo = completo.slice(base.length);
  return completo.replace(/\\/g, '/');
}

export function lerEnvDaRaiz(disco: Disco, raiz: string): Map<string, string> {
  const dados = disco.ler(resolve(raiz, '.env'));
  return dados === null ? new Map() : lerEnv(decodificarTexto(dados));
}

export function chaveDoSlskd(disco: Disco, raiz: string, env: Map<string, string>): string {
  const doEnv = env.get('SLSKD_API_KEY_SOULBEET');
  if (doEnv) return doEnv;
  for (const linha of lerLinhas(disco, resolve(raiz, 'slskd', 'slskd.yml')) ?? []) {
    const m = /^\s*key:\s*([0-9a-z]+)/i.exec(linha);
    if (m?.[1]) return m[1];
  }
  return '';
}

export function caminhos(raiz: string, p: Parametros, env: Map<string, string>): Caminhos {
  return {
    raiz,
    lista: naRaiz(raiz, p.Lista),
    downloads: resolve(raiz, env.get('DOWNLOADS_DIR') || './downloads'),
    lotes: resolve(raiz, 'lotes'),
    eventos: p.Eventos ? naRaiz(raiz, p.Eventos) : null,
    parada: p.ArquivoParada ? naRaiz(raiz, p.ArquivoParada) : null,
  };
}

/** `$listName`: o nome do arquivo da lista, usado na memória e na trava. */
export function nomeDaLista(caminho: string): string {
  return basename(caminho, extname(caminho)).replace(/[^\p{L}\p{Mn}\p{Nd}\p{Pc}-]+/gu, '_');
}

/** As conferências de antes de começar, na ordem do script. Devolve a ordem das versões. */
export function conferirParametros(disco: Disco, p: Parametros, chave: string, lista: string): OrdemDasVersoes | null {
  if (!chave && !p.SoAnalisar) {
    throw new ErroDoLote(
      CODIGO.config,
      'API key do slskd nao encontrada (.env SLSKD_API_KEY_SOULBEET ou slskd\\slskd.yml).',
    );
  }
  if (!p.SoAnalisar && !disco.existe(lista)) {
    throw new ErroDoLote(CODIGO.config, `Arquivo de lista nao encontrado: ${lista}`);
  }
  if (p.IdExecucao && !/^[A-Za-z0-9_-]{1,64}$/.test(p.IdExecucao)) {
    throw new ErroDoLote(
      CODIGO.config,
      `-IdExecucao invalido: use so letras, numeros, - e _ (ate 64): ${p.IdExecucao}`,
    );
  }
  let versoes: OrdemDasVersoes | null;
  try {
    versoes = lerVersoes(p.Versoes);
  } catch (e) {
    throw new ErroDoLote(CODIGO.config, (e as Error).message);
  }
  if (p.DuracaoMinima < 0 || p.DuracaoMinima > 3600) {
    throw new ErroDoLote(CODIGO.config, `-DuracaoMinima invalido: use de 0 a 3600 segundos: ${p.DuracaoMinima}`);
  }
  return versoes;
}
