// Texto e comparação, como no baixar-lista.lib.ps1. O motor precisa decidir igual ao script (a chave de uma faixa é a
// linha normalizada: um caractere diferente faria o lote esquecer o que já baixou), então as diferenças entre o .NET e
// o JavaScript ficam resolvidas aqui, de propósito. Por isso não se usa o `normalizar` de @shared/texto, que guarda
// letras de outros alfabetos; o script só guarda a-z e 0-9.

/** Palavras que não contam na comparação. */
const PALAVRAS_VAZIAS: ReadonlySet<string> = new Set(['feat', 'ft', 'featuring', 'and', 'the', 'vs', 'x', 'e']);

const EXTENSOES_DE_AUDIO: ReadonlySet<string> = new Set([
  'flac',
  'mp3',
  'wav',
  'aif',
  'aiff',
  'm4a',
  'aac',
  'ogg',
  'opus',
  'wma',
  'alac',
  'ape',
  'wv',
]);

/** Letras que o NFD não decompõe (a mesma tabela do script: sem o "ð"). */
const SEM_DECOMPOSICAO: Readonly<Record<string, string>> = {
  ø: 'o',
  æ: 'ae',
  ß: 'ss',
  ł: 'l',
  đ: 'd',
  þ: 'th',
  œ: 'oe',
  ı: 'i',
};

// ---------------------------------------------------------------- classes de caracteres do .NET (para usar com /u)

/** O `\s` do .NET (o do JavaScript difere: não tem o U+0085 e tem o U+FEFF). */
export const ESPACO = '[\\t\\n\\v\\f\\r\\x85\\p{Z}]';
/** O `\w` do .NET. */
export const PALAVRA = '[\\p{L}\\p{Mn}\\p{Nd}\\p{Pc}]';
/** `\b` antes e depois de uma palavra, com o `\w` acima. */
export const INICIO_DE_PALAVRA = `(?<!${PALAVRA})`;
export const FIM_DE_PALAVRA = `(?!${PALAVRA})`;

const APARAR = new RegExp(`^${ESPACO}+|${ESPACO}+$`, 'gu');
const ESPACOS = new RegExp(`${ESPACO}+`, 'gu');

/** O `.Trim()` do .NET. */
export function aparar(s: string): string {
  return s.replace(APARAR, '');
}

/** `-replace '\s+', ' '` */
export function juntarEspacos(s: string): string {
  return s.replace(ESPACOS, ' ');
}

/** O `[Math]::Round` do .NET (metade vai para o número par), que é também o `[int]` do PowerShell. */
export function arredondar(n: number): number {
  const abaixo = Math.floor(n);
  const resto = n - abaixo;
  if (resto > 0.5) return abaixo + 1;
  if (resto < 0.5) return abaixo;
  return abaixo % 2 === 0 ? abaixo : abaixo + 1;
}

const colador = new Intl.Collator(undefined, { sensitivity: 'accent' });

/** A ordem de texto do `Sort-Object`: pela cultura do computador, sem diferenciar maiúsculas. */
export function compararTexto(a: string, b: string): number {
  return colador.compare(a, b);
}

/** Letras que a comparação de texto do Windows considera iguais a duas ("ß" é "ss"). */
const EQUIVALENTES: Readonly<Record<string, string>> = {
  ß: 'ss',
  ẞ: 'SS',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  þ: 'th',
  Þ: 'TH',
  ﬁ: 'fi',
  ﬂ: 'fl',
  Ĳ: 'IJ',
  K: 'K',
};
const RE_EQUIVALENTES = /[ßẞæÆœŒþÞﬁﬂĲK]/g;

/**
 * `Select-Object -Unique`: tira as repetidas, diferenciando maiúsculas, e mantém a ordem. A comparação é a de texto do
 * Windows, em que "ßa" e "ssa" são a mesma coisa.
 */
export function semRepetidas(lista: readonly string[]): string[] {
  const vistas = new Set<string>();
  return lista.filter((s) => {
    const chave = s.normalize('NFC').replace(RE_EQUIVALENTES, (c) => EQUIVALENTES[c] ?? c);
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  });
}

// ---------------------------------------------------------------- nomes de arquivo (sem node:path: vêm de outro sistema)

export function nomeDoArquivo(caminho: string): string {
  return caminho.split(/[\\/]/).at(-1) ?? '';
}

export function extensao(caminho: string): string {
  const nome = nomeDoArquivo(caminho);
  const i = nome.lastIndexOf('.');
  if (i < 0 || i >= nome.length - 1) return '';
  return nome.slice(i + 1).toLowerCase();
}

export function semExtensao(nome: string): string {
  const i = nome.lastIndexOf('.');
  return i <= 0 ? nome : nome.slice(0, i);
}

export function ehAudio(ext: string): boolean {
  return EXTENSOES_DE_AUDIO.has(ext);
}

// ---------------------------------------------------------------- normalização e palavras

const normalizados = new Map<string, string>();

function normalizarSemCache(s: string): string {
  const texto = s
    // o ToLowerInvariant do .NET deixa o "İ" como está (o toLowerCase do JavaScript o transforma em "i̇")
    .replace(/[^İ]+/g, (trecho) => trecho.toLowerCase())
    .replace(/[øæßłđþœı]/g, (c) => SEM_DECOMPOSICAO[c] ?? c)
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[’']/g, '')
    // sem a flag `u` de propósito: o `i` sem ela dobra só o ASCII, como o `-replace` do PowerShell
    .replace(/[^a-z0-9]+/gi, ' ');
  return aparar(texto);
}

/** O `Normalize` do script: minúsculas, sem acento, só a-z e 0-9, um espaço entre as palavras. */
export function normalizar(s: string): string {
  if (!s) return '';
  const guardado = normalizados.get(s);
  if (guardado !== undefined) return guardado;
  // chamada milhares de vezes por busca (os mesmos nomes para várias faixas do mesmo artista)
  if (normalizados.size > 200_000) normalizados.clear();
  const r = normalizarSemCache(s);
  normalizados.set(s, r);
  return r;
}

export function palavras(s: string): string[] {
  return normalizar(s)
    .split(' ')
    .filter((p) => p !== '' && !PALAVRAS_VAZIAS.has(p));
}

/** Todas as palavras de `preciso` no texto já normalizado. */
export function temTodas(preciso: readonly string[], textoNormalizado: string): boolean {
  const texto = ` ${textoNormalizado} `;
  return preciso.every((p) => texto.includes(` ${p} `));
}

export function temAlguma(preciso: readonly string[], textoNormalizado: string): boolean {
  const texto = ` ${textoNormalizado} `;
  return preciso.some((p) => texto.includes(` ${p} `));
}
