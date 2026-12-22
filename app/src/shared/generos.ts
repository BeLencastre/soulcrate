// Gênero e subgênero de cada faixa (ADR 0008): a lista fechada, de onde veio a classificação, a escolha do DJ e as regras
// por artista. Regras puras; quem classifica é o plugin `pastas.py` do beets, e o app só mostra e pede.
//
// Dois arquivos são contrato com o plugin (mude os dois lados juntos):
// - `beatport-generos.json`, a lista fechada, que o app só lê;
// - `generos-por-artista.json`, as regras que o app grava e o plugin lê também nas importações sem o app:
//   { "versao": 1, "artistas": [{ "artista": "Azyr", "genero": "Hard Techno", "subgenero": "Schranz" | null }] }
import type { AppError } from './erros.js';

export const ARQUIVO_DA_LISTA = ['soulbeet', 'beets-plugins', 'beatport-generos.json'] as const;
/** É dado do usuário: a atualização dos arquivos da stack não toca nele. */
export const ARQUIVO_DAS_REGRAS = ['soulbeet', 'data', 'generos-por-artista.json'] as const;

/** A primeira versão da lista que o plugin trata como fechada; antes dela, o plugin não tem a escolha do DJ. */
const VERSAO_DA_LISTA_FECHADA = 2;

// ---------------------------------------------------------------- Origem

/** De onde veio a classificação (`origem_resolvida` no banco do beets). */
export type OrigemDaClassificacao = 'dj' | 'dj-artista' | 'beatport-exata' | 'beatport-aproximada' | 'tag' | 'nenhuma';

export const ORIGENS: readonly OrigemDaClassificacao[] = [
  'dj',
  'dj-artista',
  'beatport-exata',
  'beatport-aproximada',
  'tag',
  'nenhuma',
];

export const ehOrigem = (v: unknown): v is OrigemDaClassificacao =>
  typeof v === 'string' && (ORIGENS as readonly string[]).includes(v);

// ---------------------------------------------------------------- Lista e escolha

export interface GeneroDaLista {
  nome: string;
  subgeneros: string[];
}

export interface EscolhaDeGenero {
  genero: string;
  /** null = só o gênero */
  subgenero: string | null;
}

export interface RegraDeArtista extends EscolhaDeGenero {
  artista: string;
}

/** O que a tela precisa para oferecer a escolha; `lista` vazia = os arquivos da stack são antigos ou foram editados. */
export interface EstadoGeneros {
  lista: GeneroDaLista[];
  regras: RegraDeArtista[];
}

export type ResultadoGenero = { ok: true; faixas: number } | { ok: false; erro: AppError };

const objeto = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function lerJson(texto: string | null): Record<string, unknown> | null {
  try {
    return texto ? objeto(JSON.parse(texto)) : null;
  } catch {
    return null;
  }
}

/** "Juke / Footwork" → "Juke - Footwork": o nome como pasta, igual ao do plugin. */
const comoPasta = (nome: string): string =>
  nome
    .split('/')
    .map((p) => p.trim())
    .join(' - ');

const porNome = (a: string, b: string): number => a.localeCompare(b, 'pt-BR');

/** Os gêneros e subgêneros que o DJ pode escolher, em ordem alfabética; vazia se o arquivo não serve. */
export function lerListaDeGeneros(texto: string | null): GeneroDaLista[] {
  const dados = lerJson(texto);
  if (!dados || typeof dados['versao'] !== 'number' || dados['versao'] < VERSAO_DA_LISTA_FECHADA) return [];
  const porPasta = new Map<string, Set<string>>();
  for (const item of lista(dados['generos'])) {
    const g = objeto(item);
    if (!g || typeof g['pasta'] !== 'string') continue;
    const subgeneros = porPasta.get(g['pasta']) ?? new Set<string>();
    porPasta.set(g['pasta'], subgeneros);
    for (const s of [...lista(g['subgeneros']), ...lista(g['acrescimos']), g['qualificador']]) {
      if (typeof s === 'string' && s) subgeneros.add(comoPasta(s));
    }
  }
  return [...porPasta]
    .map(([nome, subgeneros]) => ({ nome, subgeneros: [...subgeneros].sort(porNome) }))
    .sort((a, b) => porNome(a.nome, b.nome));
}

/** Texto livre não é aceito: o gênero e o subgênero (dele) precisam estar na lista. */
export function escolhaNaLista(generos: readonly GeneroDaLista[], e: EscolhaDeGenero): boolean {
  const g = generos.find((x) => x.nome === e.genero);
  return g !== undefined && (e.subgenero === null || g.subgeneros.includes(e.subgenero));
}

// ---------------------------------------------------------------- Regras por artista

/** O mesmo artista com outras maiúsculas ou espaços (`chave_do_artista` no plugin). */
export const chaveDoArtista = (nome: string): string => nome.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

function lerRegra(item: unknown): RegraDeArtista | null {
  const r = objeto(item);
  if (!r || typeof r['artista'] !== 'string' || typeof r['genero'] !== 'string') return null;
  if (!chaveDoArtista(r['artista'])) return null;
  const subgenero = r['subgenero'];
  return {
    artista: r['artista'],
    genero: r['genero'],
    subgenero: typeof subgenero === 'string' && subgenero ? subgenero : null,
  };
}

export function lerRegras(texto: string | null): RegraDeArtista[] {
  return lista(lerJson(texto)?.['artistas'])
    .map(lerRegra)
    .filter((r) => r !== null);
}

/** As regras com a do artista trocada (ou tirada, com `escolha` null), por nome. */
export function comRegra(
  regras: readonly RegraDeArtista[],
  artista: string,
  escolha: EscolhaDeGenero | null,
): RegraDeArtista[] {
  const outras = regras.filter((r) => chaveDoArtista(r.artista) !== chaveDoArtista(artista));
  const nova = escolha ? [{ artista: artista.trim(), genero: escolha.genero, subgenero: escolha.subgenero }] : [];
  return [...outras, ...nova].sort((a, b) => porNome(a.artista, b.artista));
}

/** O texto novo do arquivo; as chaves que o app não conhece (de um app mais novo) ficam. */
export function textoDasRegras(regras: readonly RegraDeArtista[], textoAnterior: string | null = null): string {
  return `${JSON.stringify({ versao: 1, ...lerJson(textoAnterior), artistas: regras }, null, 2)}\n`;
}
