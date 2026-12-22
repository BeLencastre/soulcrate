// Os parâmetros do lote, com os nomes e a forma de escrever do antigo baixar-lista.ps1: `-Nome valor`, `-Nome:valor`, a
// chave sozinha (`-SemBeets`), nome sem diferenciar maiúsculas ou abreviado sem ambiguidade, e valores sem nome na ordem
// dos parâmetros (`baixar-lista.bat minhas.txt`).
import { arredondar } from './regras/texto';

export interface Parametros {
  Lista: string;
  Paralelo: number;
  Buscas: number;
  BuscasPorJanela: number;
  Tentativas: number;
  FilaMaxMin: number;
  FilaUltimoMin: number;
  DownloadMaxMin: number;
  LoteBeets: number;
  AceitarAacAiff: boolean;
  AceitarMp3320: boolean;
  AceitarMp3Menor: boolean;
  /** obsoleto, sem efeito: o WAV é sempre aceito */
  AceitarWav: boolean;
  Retentar: boolean;
  NaoPularExistentes: boolean;
  SemBeets: boolean;
  SemBuscaArtista: boolean;
  /** não usado: uma busca de teste decide na hora */
  RetryMin: number;
  PausaBloqueioMin: number;
  TituloAproximado: boolean;
  NaoTolerarGrafia: boolean;
  SemCatalogo: boolean;
  PularForaDoCatalogo: boolean;
  Versoes: string;
  DuracaoMinima: number;
  SlskdUrl: string;
  BeetsLib: string;
  BeetsDir: string;
  Eventos: string;
  ArquivoParada: string;
  IdExecucao: string;
  SoAnalisar: boolean;
  AnalisarBiblioteca: boolean;
  SaidaAnalise: string;
}

/** Na ordem do `param()` do script: é a ordem em que os valores sem nome são atribuídos. */
export const PADROES: Readonly<Parametros> = {
  Lista: 'lista.txt',
  Paralelo: 5,
  Buscas: 2,
  BuscasPorJanela: 30,
  Tentativas: 5,
  FilaMaxMin: 4,
  FilaUltimoMin: 30,
  DownloadMaxMin: 20,
  LoteBeets: 10,
  AceitarAacAiff: false,
  AceitarMp3320: false,
  AceitarMp3Menor: false,
  AceitarWav: false,
  Retentar: false,
  NaoPularExistentes: false,
  SemBeets: false,
  SemBuscaArtista: false,
  RetryMin: 10,
  PausaBloqueioMin: 15,
  TituloAproximado: false,
  NaoTolerarGrafia: false,
  SemCatalogo: false,
  PularForaDoCatalogo: false,
  Versoes: '',
  DuracaoMinima: 0,
  SlskdUrl: 'http://localhost:5030',
  BeetsLib: '/music/.beets_library.db',
  BeetsDir: '/music',
  Eventos: '',
  ArquivoParada: '',
  IdExecucao: '',
  SoAnalisar: false,
  AnalisarBiblioteca: false,
  SaidaAnalise: '',
};

type Nome = keyof Parametros;
const NOMES = Object.keys(PADROES) as Nome[];

function procurar(escrito: string): Nome {
  const p = escrito.toLowerCase();
  const exato = NOMES.find((n) => n.toLowerCase() === p);
  if (exato) return exato;
  const comecam = NOMES.filter((n) => n.toLowerCase().startsWith(p));
  const [unico] = comecam;
  if (comecam.length === 1 && unico) return unico;
  throw new Error(
    comecam.length > 1
      ? `O parametro -${escrito} e ambiguo: ${comecam.map((n) => `-${n}`).join(', ')}.`
      : `Parametro desconhecido: -${escrito}.`,
  );
}

function ler(nome: Nome, texto: string): string | number {
  if (typeof PADROES[nome] !== 'number') return texto;
  const t = texto.trim();
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(t)) throw new Error(`-${nome} precisa de um numero: ${texto}`);
  return arredondar(Number(t));
}

export function lerParametros(argumentos: readonly string[]): Parametros {
  const definidos = new Map<Nome, string | number | boolean>();
  const semNome: string[] = [];
  for (let i = 0; i < argumentos.length; i++) {
    const a = argumentos[i] ?? '';
    const m = /^-([A-Za-z][A-Za-z0-9]*)(?::(.*))?$/s.exec(a);
    if (!m) {
      semNome.push(a);
      continue;
    }
    const nome = procurar(m[1] ?? '');
    if (definidos.has(nome)) throw new Error(`O parametro -${nome} foi informado duas vezes.`);
    const junto = m[2];
    if (typeof PADROES[nome] === 'boolean') {
      definidos.set(nome, junto === undefined || !/^\$?false$|^0$/i.test(junto));
      continue;
    }
    const valor = junto !== undefined && junto !== '' ? junto : argumentos[++i];
    if (valor === undefined) throw new Error(`Falta o valor de -${nome}.`);
    definidos.set(nome, ler(nome, valor));
  }
  for (const valor of semNome) {
    const nome = NOMES.find((n) => typeof PADROES[n] !== 'boolean' && !definidos.has(n));
    if (!nome) throw new Error(`Valor sem parametro: ${valor}`);
    definidos.set(nome, ler(nome, valor));
  }
  // cada chave recebe o tipo do padrão dela (`ler` e o ramo das chaves)
  return { ...PADROES, ...(Object.fromEntries(definidos) as Partial<Parametros>) };
}
