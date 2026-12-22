// Tolerância a erros de grafia ("abaddon" ~ "abbadon") e os trechos do nome de um arquivo.
import { type Pedido } from './linha';
import { aparar, ESPACO, temAlguma, temTodas } from './texto';

/** Palavras que o nome do arquivo pode ter a mais sem ser outra faixa. */
const EXTRAS_PERMITIDAS: ReadonlySet<string> = new Set([
  'original',
  'mix',
  'extended',
  'version',
  'club',
  'feat',
  'ft',
  'featuring',
  'and',
  'the',
  'vs',
  'x',
  'e',
  'official',
  'audio',
  'hq',
  'kbps',
  'mp3',
  'flac',
  'wav',
  'aiff',
  'www',
  'free',
  'download',
  'master',
  'mastered',
  'remastered',
  'remaster',
]);

/** Distância de edição, com troca de letras vizinhas; passa de `max`, devolve `max + 1`. */
export function distancia(a: string, b: string, max: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  const largura = lb + 1;
  const d = new Array<number>((la + 1) * largura).fill(0);
  const em = (i: number, j: number): number => d[i * largura + j] ?? 0;
  for (let i = 0; i <= la; i++) d[i * largura] = i;
  for (let j = 0; j <= lb; j++) d[j] = j;
  for (let i = 1; i <= la; i++) {
    let menorDaLinha = Number.MAX_SAFE_INTEGER;
    for (let j = 1; j <= lb; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(em(i - 1, j) + 1, em(i, j - 1) + 1, em(i - 1, j - 1) + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, em(i - 2, j - 2) + 1);
      d[i * largura + j] = v;
      if (v < menorDaLinha) menorDaLinha = v;
    }
    if (menorDaLinha > max) return max + 1;
  }
  return em(la, lb);
}

/** Erros tolerados numa palavra: 0 até 4 letras, 1 com 5 ou 6, 2 com 7 ou mais. */
function tolerancia(p: string): number {
  if (p.length >= 7) return 2;
  return p.length >= 5 ? 1 : 0;
}

const SO_DIGITOS = /^\p{Nd}+$/u;

export function contemPalavra(t: string, lista: readonly string[], toleraGrafia: boolean): boolean {
  if (lista.includes(t)) return true;
  const k = tolerancia(t);
  if (k === 0 || !toleraGrafia) return false;
  for (const w of lista) {
    // filtros baratos antes da distância
    if (w.length < 4 || t[0] !== w[0] || Math.abs(t.length - w.length) > k || SO_DIGITOS.test(w)) continue;
    const dist = distancia(t, w, k);
    // a primeira letra tem de bater ("power" não é "tower"); com 2 erros, a última também
    if (dist <= 1 && tolerancia(w) >= 1) return true;
    if (dist === 2 && k >= 2 && t.at(-1) === w.at(-1)) return true;
  }
  return false;
}

/** Todas as palavras do título presentes, aceitando pequenos erros de grafia. */
export function temTitulo(preciso: readonly string[], textoNormalizado: string, toleraGrafia: boolean): boolean {
  if (temTodas(preciso, textoNormalizado)) return true;
  const lista = textoNormalizado.split(' ').filter(Boolean);
  return preciso.every((t) => contemPalavra(t, lista, toleraGrafia));
}

/** Palavra "conhecida" no trecho do título: está na linha (ou quase), é permitida, é número ou tom (5A, 12B). */
export function palavraConhecida(pedido: Pedido, w: string, toleraGrafia: boolean): boolean {
  if (EXTRAS_PERMITIDAS.has(w) || SO_DIGITOS.test(w) || /^(1[0-2]|[1-9])[ab]$/.test(w)) return true;
  return contemPalavra(w, pedido.todas, toleraGrafia);
}

/** O artista do pedido aparece no texto normalizado ("RIOT CODE" e "RIOTCODE" valem os dois). */
export function temArtista(pedido: Pedido, textoNormalizado: string): boolean {
  if (pedido.tokensArtista.length === 0) return true;
  if (temTodas(pedido.tokensArtista, textoNormalizado)) return true;
  return temAlguma([pedido.artistaJunto], textoNormalizado);
}

const RE_TRECHOS = new RegExp(`${ESPACO}+[-–—]${ESPACO}+`, 'u');
const RE_ESPACO = new RegExp(ESPACO, 'u');

/**
 * Divide o nome do arquivo em trechos "artista - título". Nomes sem espaços ("09-kobosil-while_the_stars") usam "-"
 * como separador e "_" como espaço.
 */
export function dividirTrechos(nomeSemParenteses: string): string[] {
  let s = nomeSemParenteses;
  if (!RE_ESPACO.test(s) || (s.includes('_') && !s.includes(' - '))) s = s.replace(/_/g, ' ').replace(/-/g, ' - ');
  return s.split(RE_TRECHOS).filter((t) => aparar(t) !== '');
}
