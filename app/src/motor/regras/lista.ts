// A lista (.txt ou .csv), lida como o Get-Content e o Import-Csv do Windows PowerShell 5.1 leem: é o formato
// que as listas de sempre têm.
import { duracaoDaLinha, limparLinha } from './linha';
import { aparar, arredondar, ESPACO, FIM_DE_PALAVRA, INICIO_DE_PALAVRA } from './texto';

export interface LinhaDaLista {
  linha: string;
  /** número da linha no arquivo (no .csv, o do registro, com o cabeçalho na linha 1) */
  linhaDeOrigem: number;
  /** duração de referência em segundos (0 = sem) */
  duracao: number;
}

/** Bytes → texto, pelo BOM (UTF-16 ou UTF-8); sem BOM, UTF-8. */
export function decodificarTexto(dados: Uint8Array): string {
  const [a, b] = dados;
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(dados);
  if (a === 0xfe && b === 0xff) return new TextDecoder('utf-16be').decode(dados);
  return new TextDecoder('utf-8').decode(dados); // o TextDecoder já tira o BOM
}

export function linhasDoTexto(texto: string): string[] {
  const linhas = texto.split(/\r\n|\n|\r/);
  if (linhas.at(-1) === '') linhas.pop();
  return linhas;
}

/**
 * Um leitor de CSV com as regras do Import-Csv do 5.1: espaços antes de um campo são ignorados, aspas só abrem um campo
 * no começo dele, o que vem depois da aspa final é juntado ao campo e linhas vazias são puladas.
 */
export function lerCsv(texto: string, separador: string): string[][] {
  const registros: string[][] = [];
  let campos: string[] = [];
  let campo = '';
  let i = 0;
  const fimDeLinha = (): boolean => texto[i] === '\r' || texto[i] === '\n';
  const fecharRegistro = (): void => {
    campos.push(campo);
    if (campos.length > 1 || campos[0] !== '') registros.push(campos);
    campos = [];
    campo = '';
  };
  while (i < texto.length) {
    const c = texto[i] ?? '';
    if (c === separador) {
      campos.push(campo);
      campo = '';
      i++;
    } else if (fimDeLinha()) {
      if (texto[i] === '\r' && texto[i + 1] === '\n') i++;
      i++;
      fecharRegistro();
    } else if (campo === '' && (c === ' ' || c === '\t')) {
      i++;
    } else if (c === '"' && campo === '') {
      i++;
      while (i < texto.length) {
        if (texto[i] === '"') {
          if (texto[i + 1] !== '"') break;
          i++;
        }
        campo += texto[i];
        i++;
      }
      i++; // a aspa final
      while (texto[i] === ' ' || texto[i] === '\t') i++;
    } else {
      campo += c;
      i++;
    }
  }
  if (campo !== '' || campos.length > 0) fecharRegistro();
  return registros;
}

const COLUNA_TITULO = /^(track name|track|title|titulo|título|name|song|musica|música|faixa)$/iu;
const COLUNA_ARTISTA = /^(artist name\(s\)|artist name|artists?|artista\(s\)|artistas?)$/iu;
// Exportify: "Duration (ms)"; outros: "Track Duration (ms)", "duration_ms"
const COLUNA_DURACAO = /^(track duration \(ms\)|duration \(ms\)|duration_ms|dura[cç][aã]o \(ms\))$/iu;

const VARIOS_ARTISTAS = new RegExp(`${ESPACO}*[;|]${ESPACO}*`, 'u');
// "Title - X Remix" (Spotify) → "Title (X Remix)"
const SUFIXO_DE_MIX = new RegExp(
  `${ESPACO}+-${ESPACO}+((?:[^-]*?)${INICIO_DE_PALAVRA}(?:Remix|Mix|Edit|Version|Rework|Dub|VIP|Bootleg)${FIM_DE_PALAVRA}.*)$`,
  'iu',
);
const NUMERO = new RegExp(`^${ESPACO}*[+-]?(\\d+(\\.\\d*)?|\\.\\d+)([eE][+-]?\\d+)?${ESPACO}*$`, 'u');

function lerDaPlanilha(texto: string): LinhaDaLista[] {
  const primeira = linhasDoTexto(texto)[0] ?? '';
  const separador = primeira.split(';').length > primeira.split(',').length ? ';' : ',';
  let registros = lerCsv(texto, separador);
  if (registros[0]?.[0]?.startsWith('#TYPE')) registros = registros.slice(1);
  const [cabecalho, ...linhas] = registros;
  if (!cabecalho || linhas.length === 0) return [];
  const iTitulo = cabecalho.findIndex((c) => COLUNA_TITULO.test(c));
  const iArtista = cabecalho.findIndex((c) => COLUNA_ARTISTA.test(c));
  if (iTitulo < 0 || iArtista < 0) {
    throw new Error(`CSV sem colunas de titulo/artista reconhecidas. Colunas: ${cabecalho.join(', ')}`);
  }
  const iDuracao = cabecalho.findIndex((c) => COLUNA_DURACAO.test(c));
  const saida: LinhaDaLista[] = [];
  linhas.forEach((r, n) => {
    const artista = (r[iArtista] ?? '').split(VARIOS_ARTISTAS)[0] ?? ''; // o primeiro artista basta para a busca
    const titulo = (r[iTitulo] ?? '').replace(SUFIXO_DE_MIX, ' ($1)');
    let duracao = 0;
    const bruto = r[iDuracao] ?? '';
    if (iDuracao >= 0 && NUMERO.test(bruto)) {
      const ms = Number(bruto);
      if (ms > 0) duracao = arredondar(ms / 1000);
    }
    if (titulo) saida.push({ linha: limparLinha(`${artista} - ${titulo}`), linhaDeOrigem: n + 2, duracao });
  });
  return saida;
}

function lerDoTexto(texto: string): LinhaDaLista[] {
  const saida: LinhaDaLista[] = [];
  linhasDoTexto(texto).forEach((l, n) => {
    const t = aparar(l);
    if (!t || t.startsWith('#')) return;
    const duracao = duracaoDaLinha(t);
    const linha = limparLinha(t);
    if (linha) saida.push({ linha, linhaDeOrigem: n + 1, duracao });
  });
  return saida;
}

/** As linhas da lista, já limpas. O nome do arquivo diz se é planilha (.csv). */
export function lerLista(nome: string, texto: string): LinhaDaLista[] {
  return nome.toLowerCase().endsWith('.csv') ? lerDaPlanilha(texto) : lerDoTexto(texto);
}
