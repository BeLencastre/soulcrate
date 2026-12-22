// A linha da lista ("Artista - Título (Mix)"): limpeza e o que se busca por ela.
import {
  aparar,
  ESPACO,
  FIM_DE_PALAVRA,
  INICIO_DE_PALAVRA,
  juntarEspacos,
  normalizar,
  palavras,
  PALAVRA,
  semRepetidas,
  temTodas,
} from './texto';

/** Palavras de versão: as que não estão na linha recusam o arquivo que as tiver. */
const PALAVRAS_DE_VERSAO: readonly string[] = [
  'remix',
  'edit',
  'rework',
  'bootleg',
  'dub',
  'vip',
  'live',
  'acapella',
  'acappella',
  'instrumental',
  'radio',
  'karaoke',
  'mashup',
  'cover',
  'reprise',
  'remake',
  'flip',
  'sped',
  'slowed',
  'nightcore',
  '8d',
];

export interface Pedido {
  linha: string;
  artista: string;
  artistaBusca: string;
  chaveArtista: string;
  base: string;
  mix: string;
  original: boolean;
  /** "Cloudy - Yeah (Cloudy Remix)": o artista da linha é o remixer; o original é desconhecido */
  remixer: boolean;
  /** "(Original Mix)" escrito na linha */
  pedeOriginal: boolean;
  /** duração de referência em segundos (0 = sem), preenchida por quem lê a lista */
  duracao: number;
  tokensArtista: string[];
  artistaJunto: string;
  tokensBase: string[];
  tokensMix: string[];
  todas: string[];
  proibidas: string[];
  buscas: string[];
  buscasFinais: string[];
}

// duração no fim da linha: "6:58", "(6:58)", "[6:58]"
const DURACAO_NO_FIM = `${ESPACO}*[\\[\\(]?${INICIO_DE_PALAVRA}([0-9]{1,2}):([0-9]{2})${FIM_DE_PALAVRA}[\\]\\)]?${ESPACO}*$`;
const RE_DURACAO = new RegExp(DURACAO_NO_FIM, 'u');
const RE_TRACO = new RegExp(`${ESPACO}+[–—]${ESPACO}+`, 'gu');
const RE_NUMERACAO = new RegExp(`^${ESPACO}*(\\p{Nd}{1,4}${ESPACO}*[.)\\-:]${ESPACO}+|[\\-*•]${ESPACO}+)`, 'u');

export function limparLinha(linha: string): string {
  const s = juntarEspacos(linha.replace(/\t/g, ' ').replace(RE_TRACO, ' - '));
  return aparar(s.replace(RE_NUMERACAO, '').replace(RE_DURACAO, ''));
}

/** Segundos da duração no fim da linha, ou 0. */
export function duracaoDaLinha(linha: string): number {
  const m = RE_DURACAO.exec(linha.replace(/\t/g, ' '));
  if (!m || Number(m[2]) > 59) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

const RE_FORA_DA_BUSCA = new RegExp(`(?!${PALAVRA}|${ESPACO})[\\s\\S]`, 'gu');

export function limparBusca(q: string): string {
  return aparar(juntarEspacos(q.replace(RE_FORA_DA_BUSCA, ' ')));
}

/** O slskd recusa (HTTP 400) a busca sem nenhum termo com mais de 1 caractere; termos com "-" são exclusões. */
export function buscaValida(q: string): boolean {
  return q.split(new RegExp(`${ESPACO}+`, 'u')).some((termo) => termo.length > 1 && !termo.startsWith('-'));
}

const RE_PARENTESES = /[([]([^)\]]*)[)\]]/g;
const SEPARADOR_DE_ARTISTAS = new RegExp(`${ESPACO}+(?:feat\\.?|ft\\.?|featuring|&|x|vs\\.?|and)${ESPACO}+|,`, 'iu');
const RE_NAO_LETRA = /[^\p{L}]/gu;
// "Fora do ASCII" como o `-match` do script, que não diferencia maiúsculas: "İ" e o "K" do Kelvin têm minúscula ASCII
// eslint-disable-next-line no-control-regex
export const RE_FORA_DO_ASCII = /[^\x00-\x7F\u0130\u212A]/;

/** O que está dentro de parênteses e colchetes. */
export function entreParenteses(s: string): string[] {
  return [...s.matchAll(RE_PARENTESES)].map((m) => m[1] ?? '');
}

export function semParenteses(s: string): string {
  return s.replace(RE_PARENTESES, ' ');
}

export function interpretarLinha(linha: string): Pedido {
  let artistaBruto = '';
  let titulo = linha;
  const i = linha.indexOf(' - ');
  if (i > 0) {
    artistaBruto = linha.slice(0, i);
    titulo = linha.slice(i + 3);
  }
  const mix = entreParenteses(titulo).join(' ');
  const base = aparar(semParenteses(titulo));
  // "Paul Clark (UK)" → "Paul Clark"
  const artista = aparar(semParenteses(artistaBruto).split(SEPARADOR_DE_ARTISTAS)[0] ?? '');
  const mixNormalizado = normalizar(mix);
  const original = mixNormalizado === '' || mixNormalizado === 'original mix' || mixNormalizado === 'original';
  const tokensMix = original ? [] : palavras(mix).filter((p) => p !== 'mix');
  const tokensArtista = palavras(artista);
  let tokensBase = palavras(base);
  // título feito só de palavras vazias ("X", "The"): usa as palavras assim mesmo
  if (tokensBase.length === 0) {
    const n = normalizar(base);
    if (n) tokensBase = n.split(' ');
  }
  const todas = semRepetidas([...palavras(linha), ...tokensBase]);
  const remixer = tokensArtista.length > 0 && tokensMix.length > 0 && temTodas(tokensArtista, tokensMix.join(' '));
  const artistaBusca = limparBusca(artista);
  const baseBusca = limparBusca(base);
  const mixBusca = limparBusca(mix);
  const candidatas = remixer
    ? [`${baseBusca} ${mixBusca}`]
    : [[artistaBusca, baseBusca, ...(original ? [] : [mixBusca])].join(' '), `${artistaBusca} ${baseBusca}`];
  // "Byørn 2 LOUD" → "byorn 2 loud"
  if (RE_FORA_DO_ASCII.test(`${artista} ${base}`)) candidatas.push(normalizar(`${artista} ${base}`));
  const arrumar = (q: string): string => aparar(juntarEspacos(q));
  const buscas = semRepetidas(candidatas.map(arrumar).filter((q) => q !== ''));

  let buscasFinais: string[] = [];
  if (!original && !remixer) {
    buscasFinais = [arrumar(`${baseBusca} ${mixBusca}`)]; // "Título X Remix", sem artista
  } else if (!remixer && artistaBusca && baseBusca.replace(RE_NAO_LETRA, '').length >= 6) {
    // último recurso: só o título (o arquivo ainda precisa ter o artista no caminho)
    buscasFinais = [baseBusca];
  }

  return {
    linha,
    artista,
    artistaBusca,
    chaveArtista: tokensArtista.join(' '),
    base,
    mix,
    original,
    remixer,
    pedeOriginal: original && mixNormalizado !== '',
    duracao: 0,
    tokensArtista,
    artistaJunto: tokensArtista.join(''),
    tokensBase,
    tokensMix,
    todas,
    proibidas: PALAVRAS_DE_VERSAO.filter((p) => !todas.includes(p)),
    buscas,
    buscasFinais,
  };
}
