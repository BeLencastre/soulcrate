// O catálogo (MusicBrainz): as partes que não acessam a rede.
import { contemPalavra, distancia, palavraConhecida, temTitulo } from './grafia';
import { semParenteses, type Pedido } from './linha';
import {
  aparar,
  compararTexto,
  FIM_DE_PALAVRA,
  INICIO_DE_PALAVRA,
  juntarEspacos,
  normalizar,
  semRepetidas,
} from './texto';

/** Uma gravação do MusicBrainz: artistas creditados ("X feat. Y") e título. */
export interface Gravacao {
  artista: string;
  titulo: string;
}

/** Escapa os caracteres especiais da sintaxe de busca (Lucene). */
export function escaparLucene(s: string): string {
  return s.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, '\\$1');
}

const objeto = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const texto = (v: unknown): string => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

/** A resposta de /ws/2/recording → gravações com título. */
export function lerGravacoes(resposta: unknown): Gravacao[] {
  const saida: Gravacao[] = [];
  for (const r of lista(objeto(resposta)?.recordings)) {
    const gravacao = objeto(r);
    const titulo = texto(gravacao?.title);
    if (!gravacao || !titulo) continue;
    const artista = lista(gravacao['artist-credit'])
      .map((c) => `${texto(objeto(c)?.name)}${texto(objeto(c)?.joinphrase)}`)
      .join('');
    saida.push({ artista, titulo });
  }
  return saida;
}

const SUFIXO_DE_VERSAO = new RegExp(
  `[\\t\\n\\v\\f\\r\\x85\\p{Z}]+-[\\t\\n\\v\\f\\r\\x85\\p{Z}]+.*${INICIO_DE_PALAVRA}` +
    `(mix|remix|edit|version|rework|vip|dub|remaster(ed)?)${FIM_DE_PALAVRA}.*$`,
  'iu',
);

/** "Vengeance Of The Masked (Original Mix)" / "Hora - Extended Mix" → "Vengeance Of The Masked" / "Hora" */
export function tituloBase(titulo: string): string {
  return aparar(juntarEspacos(semParenteses(titulo).replace(SUFIXO_DE_VERSAO, '')));
}

/**
 * exato = mesmo título; grafia = escrito diferente; completado = o pedido é parte de um único título; fora = o artista
 * existe e o título não.
 */
export interface NoCatalogo {
  tipo: 'exato' | 'grafia' | 'completado' | 'fora';
  base: string;
  sugestoes: string[];
}

interface Parecido {
  base: string;
  distancia: number;
  extra: number;
  vezes: number;
}

export function acharNoCatalogo(pedido: Pedido, gravacoes: readonly Gravacao[], toleraGrafia: boolean): NoCatalogo {
  const quero = normalizar(pedido.base);
  let exato: string | null = null;
  const maiores = new Map<string, Parecido>();
  const aproximados = new Map<string, Parecido>();
  const parciais = new Map<string, string>();
  const tolera = !toleraGrafia ? 0 : quero.length >= 6 ? 2 : quero.length >= 4 ? 1 : 0;
  for (const gravacao of gravacoes) {
    const base = tituloBase(gravacao.titulo);
    const n = normalizar(base);
    if (!n) continue;
    if (n === quero) {
      exato = base;
      break;
    }
    if (temTitulo(pedido.tokensBase, n, toleraGrafia)) {
      const extra = n.split(' ').filter((w) => !palavraConhecida(pedido, w, toleraGrafia)).length;
      if (extra === 0) {
        exato ||= base; // só grafia ou palavras vazias
        continue;
      }
      const item = maiores.get(n) ?? { base, extra, distancia: 0, vezes: 0 };
      item.vezes++;
      maiores.set(n, item);
      continue;
    }
    if (tolera > 0 && n[0] === quero[0] && Math.abs(n.length - quero.length) <= tolera) {
      const d = distancia(quero, n, tolera);
      if (d <= tolera) {
        const item = aproximados.get(n) ?? { base, extra: 0, distancia: d, vezes: 0 };
        item.vezes++;
        aproximados.set(n, item);
        continue;
      }
    }
    // só para sugerir: títulos com alguma palavra em comum ("Bloody Angel" → "Corrupted Angel")
    if (parciais.size < 20) {
      const palavrasDoTitulo = n.split(' ');
      if (pedido.tokensBase.some((t) => t.length >= 3 && contemPalavra(t, palavrasDoTitulo, toleraGrafia))) {
        parciais.set(n, base);
      }
    }
  }
  if (exato) return { tipo: normalizar(exato) === quero ? 'exato' : 'grafia', base: exato, sugestoes: [] };
  const [maior] = maiores.values();
  const [aproximado] = aproximados.values();
  if (maiores.size === 1 && aproximados.size === 0 && maior) {
    return { tipo: 'completado', base: maior.base, sugestoes: [] };
  }
  if (maiores.size === 0 && aproximados.size === 1 && aproximado) {
    return { tipo: 'grafia', base: aproximado.base, sugestoes: [] };
  }
  const proximos = [
    ...[...aproximados.values()].sort((a, b) => a.distancia - b.distancia),
    ...[...maiores.values()].sort((a, b) => a.extra - b.extra || b.vezes - a.vezes),
  ].map((p) => p.base);
  const sugestoes = semRepetidas([...proximos, ...[...parciais.values()].sort(compararTexto)]).slice(0, 5);
  return { tipo: 'fora', base: '', sugestoes };
}
