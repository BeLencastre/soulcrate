// Biblioteca (Fase 5): tipos e regras puras compartilhadas entre o main (que fala com o beets) e o renderer (que mostra
// a tabela). Nada aqui toca em disco, em Docker ou em React, para os testes conferirem sem nenhum dos três.
import type { AppError } from './erros.js';
import { ehOrigem, type OrigemDaClassificacao } from './generos.js';
import { normalizar } from './texto.js';

// ---------------------------------------------------------------- Modelo

export interface FaixaDaBiblioteca {
  /** `$id` do beets: identifica a faixa para "Mostrar no Explorer" (o renderer nunca manda caminho) */
  id: number;
  artista: string;
  titulo: string;
  /** null quando o beets guarda 0 (sem BPM) */
  bpm: number | null;
  tom: string | null;
  /** o primeiro gênero da tag do arquivo, como foi escrito; null quando não há */
  genero: string | null;
  /** FLAC, WAV, MP3 320... */
  formato: string;
  /** caminho relativo a `music/`, com `/` (`Hard Techno/Azyr/No Escape.flac`) */
  arquivo: string;
  /** nenhuma fonte diz um gênero da lista (ou, se ainda não foi classificada, falta a tag ou a pasta é `_Sem Genero`) */
  semGenero: boolean;
  /**
   * A classificação que o plugin `pastas.py` guardou no banco do beets, nunca na tag (ADR 0008): o gênero da lista
   * fechada (ou `_Sem Genero`), o subgênero e de onde vieram. `origem` null = a faixa ainda não foi classificada.
   */
  classificado: string | null;
  /** null = sem subgênero conhecido: a faixa fica direto na pasta do gênero */
  subgenero: string | null;
  origem: OrigemDaClassificacao | null;
  /** o primeiro artista, como o plugin o entende: é dele a pasta e a regra por artista */
  artistaPrincipal: string;
}

/** O que sobrou em `downloads/` (a pasta ou o arquivo solto, no primeiro nível) e o beets não importou. */
export interface ParadoEmDownloads {
  /** nome da pasta (ou do arquivo) dentro de `downloads/` */
  nome: string;
  /** os primeiros arquivos de áudio, relativos à pasta (o nome, se for um arquivo solto) */
  arquivos: string[];
  /** quantos arquivos de áudio há ao todo (pode passar de `arquivos.length`) */
  total: number;
  /** epoch ms do arquivo mais recente: o app só considera "parado" o que está quieto há um tempo */
  modificadoEm: number;
}

export interface LeituraBiblioteca {
  /** a pasta `music/` no disco (a que se importa no Rekordbox) */
  pastaMusica: string;
  pastaDownloads: string;
  /** epoch ms */
  lidaEm: number;
  faixas: FaixaDaBiblioteca[];
  /** linhas da saída do beets que não deu para entender */
  ignoradas: number;
  parados: ParadoEmDownloads[];
}

export type ResultadoLeitura = { ok: true; leitura: LeituraBiblioteca } | { ok: false; erro: AppError };

// ---------------------------------------------------------------- Leitura da saída do beets

/**
 * Formato do `ls -f`: campos separados por tabulação (nenhum deles costuma ter uma). O caminho fica por último, porque
 * é o único que pode ter tabulação; a classificação (ADR 0007 e 0008) vem antes dele.
 */
export const FORMATO_LS = [
  '$id',
  '$artist',
  '$title',
  '$bpm',
  '$initial_key',
  '$genres',
  '$format',
  '$bitrate',
  '$subgenero_resolvido',
  '$genero_resolvido',
  '$origem_resolvida',
  '$artista_pasta',
  '$path',
].join('\t');

/**
 * O valor de um campo flexível no `ls -f`: o beets deixa o `$campo` escrito quando a faixa não o tem, e o plugin só o
 * grava na importação ou na classificação.
 */
function campoFlexivel(valor: string, nome: string): string | null {
  const v = valor.trim();
  return v === '' || v === `$${nome}` ? null : v;
}

/** A pasta `music/` como o contêiner a vê (`/music`, o mesmo caminho no slskd e no Soulbeet). */
export const MUSICA_NO_CONTEINER = '/music';
export const DOWNLOADS_NO_CONTEINER = '/downloads';
export const PASTA_SEM_GENERO = '_Sem Genero';
/** O que uma versão antiga do plugin gravava no lugar do subgênero; deixou de ser pasta e playlist (ADR 0008). */
export const SEM_SUBGENERO_ANTIGO = '_Sem Subgenero';

// eslint-disable-next-line no-control-regex -- é justamente a sequência de escape ANSI que o beets colore a saída
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

/** O beets colore a saída mesmo sem terminal (`\e[1;31m  deleted\e[39;49;00m`). */
export function semAnsi(texto: string): string {
  return texto.replace(ANSI, '');
}

/** `WAVE` vira `WAV`; `MP3` + `320kbps` vira `MP3 320`; o resto fica como o beets diz. */
export function rotuloDoFormato(formato: string, bitrate: string): string {
  const f = formato.trim().toUpperCase();
  if (f === 'WAVE') return 'WAV';
  if (f === 'MP3') {
    const kbps = /(\d+)/.exec(bitrate)?.[1];
    return kbps ? `MP3 ${kbps}` : 'MP3';
  }
  return f || '?';
}

/** Uma linha do `ls -f FORMATO_LS`; null se ela não tem o formato esperado ou o arquivo está fora de `/music`. */
export function lerLinhaDeFaixa(linha: string): FaixaDaBiblioteca | null {
  const campos = linha.replace(/\r$/, '').split('\t');
  if (campos.length < 9) return null;
  const [id, artista, titulo, bpm, tom, generos, formato, bitrate] = campos as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const numero = Number(id);
  if (!Number.isInteger(numero) || numero < 0) return null;
  const prefixo = `${MUSICA_NO_CONTEINER}/`;
  // o caminho é o primeiro campo, dali em diante, que está em /music; ele pode ter tabulação (muito raro), e o que
  // sobra depois também faz parte. Uma linha de antes da classificação não tem os campos do meio.
  const inicioDoCaminho = campos.findIndex((c, i) => i >= 8 && c.startsWith(prefixo));
  if (inicioDoCaminho < 0) return null;
  const completo = campos.slice(inicioDoCaminho).join('\t');
  const [sub = '', gen = '', ori = '', principal = ''] = campos.slice(8, inicioDoCaminho);
  const subgenero = campoFlexivel(sub, 'subgenero_resolvido');
  const classificado = campoFlexivel(gen, 'genero_resolvido');
  const origem = campoFlexivel(ori, 'origem_resolvida');
  const arquivo = completo.slice(prefixo.length);
  const bpmNumero = Math.round(Number(bpm));
  // vários gêneros vêm separados por "; " (ponto e vírgula e espaço); um ";" colado é parte de um gênero só
  // ("Hard Dance;Hardcore;Neo Rave"), e a pasta usa o primeiro, como o `%first{$genres}` do config.yaml
  const primeiroGenero = generos.split('; ')[0]?.trim() ?? '';
  // faixa sem título nas tags (o beets a guarda assim): o nome do arquivo ocupa o lugar na tabela
  const nomeDoArquivo = (arquivo.split('/').pop() ?? arquivo).replace(/\.[^./]+$/, '');
  return {
    id: numero,
    artista: artista.trim(),
    titulo: titulo.trim() || nomeDoArquivo,
    bpm: Number.isFinite(bpmNumero) && bpmNumero > 0 ? bpmNumero : null,
    tom: tom.trim() || null,
    genero: primeiroGenero || null,
    formato: rotuloDoFormato(formato, bitrate),
    arquivo,
    // classificada: vale a decisão. Antes disso, "sem gênero" é sem a tag ou na pasta `_Sem Genero` (as duas coisas
    // costumam andar juntas, mas nem sempre)
    semGenero: classificado
      ? classificado === PASTA_SEM_GENERO
      : !primeiroGenero || arquivo.split('/')[0] === PASTA_SEM_GENERO,
    classificado,
    subgenero: subgenero === SEM_SUBGENERO_ANTIGO ? null : subgenero,
    origem: ehOrigem(origem) ? origem : null,
    artistaPrincipal: campoFlexivel(principal, 'artista_pasta') ?? artista.trim(),
  };
}

/** Lê toda a saída do `ls`; devolve as faixas e quantas linhas não deu para entender. */
export function lerFaixas(saida: string): { faixas: FaixaDaBiblioteca[]; ignoradas: number } {
  const faixas: FaixaDaBiblioteca[] = [];
  let ignoradas = 0;
  for (const linha of saida.split('\n')) {
    if (!linha.trim()) continue;
    const f = lerLinhaDeFaixa(linha);
    if (f) faixas.push(f);
    else ignoradas++;
  }
  return { faixas, ignoradas };
}

/** Artista e título, nessa ordem, para ordenar a tabela como um caixote de discos. */
export function ordenarFaixas(faixas: readonly FaixaDaBiblioteca[]): FaixaDaBiblioteca[] {
  const chave = (s: string) => s.toLocaleLowerCase('pt-BR');
  return faixas.slice().sort((a, b) => {
    const porArtista = chave(a.artista).localeCompare(chave(b.artista), 'pt-BR');
    return porArtista || chave(a.titulo).localeCompare(chave(b.titulo), 'pt-BR') || a.id - b.id;
  });
}

// ---------------------------------------------------------------- Indicadores e filtro da tabela

export type IndicadorId = 'bpm' | 'tom' | 'gen' | 'dl';

export interface Indicadores {
  semBpm: number;
  semTom: number;
  semGenero: number;
  /** arquivos de áudio parados em `downloads/` */
  parados: number;
}

export function contarIndicadores(
  faixas: readonly FaixaDaBiblioteca[],
  parados: readonly ParadoEmDownloads[],
): Indicadores {
  return {
    semBpm: faixas.filter((f) => f.bpm === null).length,
    semTom: faixas.filter((f) => f.tom === null).length,
    semGenero: faixas.filter((f) => f.semGenero).length,
    parados: parados.reduce((soma, p) => soma + p.total, 0),
  };
}

/** O filtro por origem da tabela; "dj" junta a escolha da faixa e a do artista, e "pendente" é a não classificada. */
export type FiltroDeOrigem = 'dj' | 'beatport-exata' | 'beatport-aproximada' | 'tag' | 'nenhuma' | 'pendente';
export const FILTROS_DE_ORIGEM: readonly FiltroDeOrigem[] = [
  'dj',
  'beatport-exata',
  'beatport-aproximada',
  'tag',
  'nenhuma',
  'pendente',
];

export function filtroDaOrigem(origem: OrigemDaClassificacao | null): FiltroDeOrigem {
  if (origem === null) return 'pendente';
  return origem === 'dj-artista' ? 'dj' : origem;
}

/** A pasta em que a faixa está agora (`Hard Techno/Azyr`); vazia na raiz de `music/`. */
export function pastaDaFaixa(f: Pick<FaixaDaBiblioteca, 'arquivo'>): string {
  return f.arquivo.split('/').slice(0, -1).join('/');
}

/** Busca por artista ou título (sem acento, sem maiúsculas, todas as palavras) e, se houver, indicador e origem. */
export function filtrarFaixas(
  faixas: readonly FaixaDaBiblioteca[],
  busca: string,
  indicador: IndicadorId | null,
  origem: FiltroDeOrigem | null = null,
): FaixaDaBiblioteca[] {
  // o indicador "Parados em downloads/" olha para fora da biblioteca: a tabela fica vazia e a tela lista os parados
  if (indicador === 'dl') return [];
  const palavras = normalizar(busca).split(' ').filter(Boolean);
  return faixas.filter((f) => {
    if (indicador === 'bpm' && f.bpm !== null) return false;
    if (indicador === 'tom' && f.tom !== null) return false;
    if (indicador === 'gen' && !f.semGenero) return false;
    if (origem !== null && filtroDaOrigem(f.origem) !== origem) return false;
    if (palavras.length === 0) return true;
    const texto = normalizar(`${f.artista} ${f.titulo}`);
    return palavras.every((p) => texto.includes(p));
  });
}

// ---------------------------------------------------------------- Tom na roda de Camelot

const SEMITOM: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** O número da roda de Camelot de cada tônica (0 = C), nos tons menores (A) e maiores (B). */
const CAMELOT_MENOR = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10] as const;
const CAMELOT_MAIOR = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1] as const;

/**
 * O tom como DJ lê, na tabela da Biblioteca: `Am` → `8A`, `F#` → `2B`, `Dbm` → `12A`. Aceita sustenido e bemol
 * (`#`, `b`, `♯`, `♭`), "m", "min" e "minor", e um tom que já vem em Camelot. `null` se não reconhecer.
 */
export function tomCamelot(tom: string): string | null {
  const t = tom.trim();
  const jaCamelot = /^(1[0-2]|[1-9])\s*([AB])$/i.exec(t);
  if (jaCamelot) return `${jaCamelot[1]}${(jaCamelot[2] ?? '').toUpperCase()}`;
  const m = /^([A-Ga-g])\s*([#b♯♭]?)\s*(m|min|minor|maj|major)?$/.exec(t);
  if (!m) return null;
  const nota = SEMITOM[(m[1] ?? '').toUpperCase()];
  if (nota === undefined) return null;
  const acidente = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  const indice = (nota + acidente + 12) % 12;
  const menor = m[3] === 'm' || m[3] === 'min' || m[3] === 'minor';
  return menor ? `${CAMELOT_MENOR[indice]}A` : `${CAMELOT_MAIOR[indice]}B`;
}

// ---------------------------------------------------------------- Filtro do beets (remoção)

const MAX_TERMOS = 20;
const MAX_TAMANHO_TERMO = 200;

export type MotivoFiltro = 'vazio' | 'aspas' | 'opcao' | 'longo' | 'muitos';
export type TermosDoFiltro = { ok: true; termos: string[] } | { ok: false; motivo: MotivoFiltro };

/**
 * Quebra o texto do filtro nos termos do beets, como um terminal faria com as aspas: `title:"Northern Power"` é um
 * termo só (`title:Northern Power`). Cada termo vira **um argumento** do comando (nunca passa por um shell), então
 * só é preciso barrar o que o beets leria como opção (`-f`, `--format`) e o filtro vazio, que pegaria a biblioteca toda.
 */
export function termosDoFiltro(texto: string): TermosDoFiltro {
  const termos: string[] = [];
  let atual = '';
  let temAtual = false;
  let dentroDeAspas = false;
  for (const c of texto) {
    if (c === '"') {
      dentroDeAspas = !dentroDeAspas;
      temAtual = true;
    } else if (!dentroDeAspas && /\s/.test(c)) {
      if (temAtual) termos.push(atual);
      atual = '';
      temAtual = false;
    } else {
      atual += c;
      temAtual = true;
    }
  }
  if (dentroDeAspas) return { ok: false, motivo: 'aspas' };
  if (temAtual) termos.push(atual);
  const uteis = termos.filter((t) => t !== '');
  if (uteis.length === 0) return { ok: false, motivo: 'vazio' };
  if (uteis.length > MAX_TERMOS) return { ok: false, motivo: 'muitos' };
  if (uteis.some((t) => t.length > MAX_TAMANHO_TERMO)) return { ok: false, motivo: 'longo' };
  if (uteis.some((t) => t.startsWith('-'))) return { ok: false, motivo: 'opcao' };
  // só vírgulas ou só negações não escolhem nada de verdade: o beets pegaria a biblioteca inteira
  if (uteis.every((t) => t === ',' || t.startsWith('^'))) return { ok: false, motivo: 'vazio' };
  return { ok: true, termos: uteis };
}

/**
 * O filtro que o botão de remover de uma linha propõe: `id:N`, que pega só aquela faixa. `artist:` e `title:` são
 * buscas por trecho (`title:Power` pega "Power" e "Power (Extended Mix)", e `artist:` vazio pega a biblioteca
 * inteira), então a linha clicada não seria a única a sair. O usuário pode trocar por um filtro mais largo, e o
 * app lista tudo o que ele pega antes de apagar.
 */
export function filtroDaFaixa(f: Pick<FaixaDaBiblioteca, 'id'>): string {
  return `id:${f.id}`;
}

/** A partir de quantas faixas a remoção pede para digitar o número (um filtro largo demais apaga muita coisa de vez). */
export const REMOCAO_EM_MASSA = 25;
/** Quantas faixas a pré-visualização lista (o resto vira "e mais N"). */
export const FAIXAS_NA_PREVIA = 50;

export interface PreviaRemocao {
  /** o filtro como será usado (termos separados por espaço, com aspas onde há espaço) */
  filtro: string;
  /** só vale para este filtro e para este conjunto de faixas; a remoção o exige */
  token: string;
  /** todas as faixas que o filtro pega (a tela lista as primeiras) */
  faixas: FaixaDaBiblioteca[];
}

export type ResultadoPreviaRemocao = { ok: true; previa: PreviaRemocao } | { ok: false; erro: AppError };

export interface RemocaoFeita {
  /** as faixas que saíram, como a prévia as mostrou */
  removidas: { artista: string; titulo: string }[];
}

export type ResultadoRemocao = { ok: true; remocao: RemocaoFeita } | { ok: false; erro: AppError };

// ---------------------------------------------------------------- Manutenção

/**
 * As tarefas de manutenção que o app sabe pedir ao beets (sem comando livre na v1):
 * `update`, `move`, `keyfinder` + `autobpm` das faixas sem, `import -q -s` do que sobrou em `downloads/` e
 * `beatport-classificar` (recalcula gênero e subgênero de todas, ADR 0008; só grava no banco do beets e pode ser
 * interrompida e retomada, por isso não pede prévia). Classificar e mover são os dois passos de um fluxo só: a pessoa
 * classifica, revisa o que mudaria de pasta e confirma.
 */
export type TarefaManutencao = 'update' | 'move' | 'tomEBpm' | 'importLeftovers' | 'classificar';

export const TAREFAS_DE_MANUTENCAO: readonly TarefaManutencao[] = [
  'tomEBpm',
  'importLeftovers',
  'update',
  'move',
  'classificar',
];

/** Cerca de 2 s por faixa com o Beatport (1 s de pausa mais a busca); só as regras locais são quase instantâneas. */
export const SEGUNDOS_POR_FAIXA_COM_BEATPORT = 2;

/** Quantas faixas nunca foram classificadas (importadas antes, ou por um plugin antigo). */
export function faixasSemClassificacao(faixas: readonly FaixaDaBiblioteca[]): number {
  return faixas.filter((f) => f.origem === null).length;
}

/** Minutos estimados (arredondados para cima) para classificar `n` faixas pelo Beatport. */
export function minutosParaClassificar(n: number): number {
  return Math.ceil((n * SEGUNDOS_POR_FAIXA_COM_BEATPORT) / 60);
}

/**
 * O andamento da classificação, tirado das linhas que o subcomando `beatport-classificar` imprime
 * (`soulcrate-beatport: 12/300 Techno / Peak Time`): a última que der; null antes da primeira.
 */
export function andamentoDaClassificacao(linhas: readonly string[]): { feitas: number; total: number } | null {
  for (let i = linhas.length - 1; i >= 0; i--) {
    const m = /^soulcrate-beatport: (\d+)\/(\d+)\b/.exec((linhas[i] ?? '').trim());
    if (m) return { feitas: Number(m[1]), total: Number(m[2]) };
  }
  return null;
}

export const ehTarefaDeManutencao = (v: unknown): v is TarefaManutencao =>
  typeof v === 'string' && (TAREFAS_DE_MANUTENCAO as readonly string[]).includes(v);

/** As tarefas que mexem na biblioteca sem volta fácil: pedem a pré-visualização e o token. */
export const TAREFAS_COM_PREVIA: readonly TarefaManutencao[] = ['update', 'move'];

export interface PreviaManutencao {
  tarefa: TarefaManutencao;
  /** devolvido para as tarefas com prévia; a execução o exige */
  token: string | null;
  /** quantas faixas a tarefa mexeria (0 = nada a fazer) */
  afetadas: number;
  /** o que o beets disse que faria, sem cor, as primeiras linhas */
  linhas: string[];
  /** quantas linhas a saída teve ao todo */
  totalDeLinhas: number;
  /** `update`: faixas cujo arquivo sumiu e que o banco esqueceria */
  esquecidas: number;
  /** `move`: cada arquivo que mudaria de lugar */
  mudancas: MudancaDePasta[];
}

export interface MudancaDePasta {
  /** `$id` do beets */
  id: number;
  /** o caminho novo, relativo a `music/`, com `/` */
  para: string;
}

export type ResultadoPreviaManutencao = { ok: true; previa: PreviaManutencao } | { ok: false; erro: AppError };

export type ResultadoManutencao = { ok: true; id: string; tarefa: TarefaManutencao } | { ok: false; erro: AppError };

const LINHAS_NA_PREVIA = 40;

/** Lê o que `update -p` disse: quantas faixas seriam alteradas ou esquecidas. */
export function lerPreviaDoUpdate(saida: string): Omit<PreviaManutencao, 'token' | 'tarefa' | 'mudancas'> {
  const todas = semAnsi(saida)
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim() !== '');
  // uma linha por faixa mexida (sem recuo); "  deleted" logo abaixo = o arquivo não existe mais
  const esquecidas = todas.filter((l) => /^\s+deleted$/i.test(l)).length;
  const cabecalhos = todas.filter((l) => !/^\s/.test(l)).length;
  return {
    linhas: todas.slice(0, LINHAS_NA_PREVIA),
    totalDeLinhas: todas.length,
    afetadas: cabecalhos,
    esquecidas: Math.min(esquecidas, cabecalhos),
  };
}

const PREFIXO_DAS_MUDANCAS = 'soulcrate-mudanca: ';

function lerMudanca(json: string): MudancaDePasta | null {
  try {
    const m: unknown = JSON.parse(json);
    if (typeof m !== 'object' || m === null) return null;
    const id: unknown = Reflect.get(m, 'id');
    const para: unknown = Reflect.get(m, 'para');
    return typeof id === 'number' && Number.isInteger(id) && typeof para === 'string' ? { id, para } : null;
  } catch {
    return null;
  }
}

/** Lê o que `genero-revisar` disse; null se a saída não veio inteira (a linha `fim=N` confere a conta). */
export function lerMudancas(saida: string): MudancaDePasta[] | null {
  const linhas = saida
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith(PREFIXO_DAS_MUDANCAS))
    .map((l) => l.slice(PREFIXO_DAS_MUDANCAS.length));
  const fim = /^fim=(\d+)$/.exec(linhas.pop() ?? '');
  const mudancas = linhas.map(lerMudanca).filter((m) => m !== null);
  return fim && Number(fim[1]) === mudancas.length && linhas.length === mudancas.length ? mudancas : null;
}

// ---------------------------------------------------------------- Compartilhamento (slskd)

export interface Compartilhamento {
  /** arquivos que o slskd anuncia no Soulseek; null se a API não disse */
  arquivos: number | null;
  /** o slskd está varrendo a pasta agora */
  escaneando: boolean;
}

export type ResultadoCompartilhamento =
  { ok: true; compartilhamento: Compartilhamento } | { ok: false; erro: AppError };

/** A resposta de `GET /api/v0/application` do slskd, só com o que o app lê. */
export function lerCompartilhamento(corpo: unknown): Compartilhamento {
  const shares = (corpo as { shares?: { files?: unknown; scanning?: unknown } } | null)?.shares;
  const arquivos = typeof shares?.files === 'number' && Number.isFinite(shares.files) ? shares.files : null;
  return { arquivos, escaneando: shares?.scanning === true };
}
