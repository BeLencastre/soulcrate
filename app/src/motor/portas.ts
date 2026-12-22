// O que o motor precisa do mundo: slskd, MusicBrainz, beets, disco, relógio e tela. Cada um é uma interface, para os
// testes trocarem por um dublê.
import type { Resposta } from './regras/arquivo';

/** Falha ao falar com o slskd (rede, tempo esgotado ou HTTP fora de 2xx). `status` 0 = sem resposta. */
export class ErroDoSlskd extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ErroDoSlskd';
  }
}

export interface CorpoDaBusca {
  id: string;
  searchText: string;
  filterResponses: boolean;
  minimumResponseFileCount: number;
  fileLimit: number;
  searchTimeout: number;
  responseLimit: number;
}

export interface EstadoDaBusca {
  state?: string;
  isComplete?: boolean;
  responseCount?: number;
}

export interface Transferencia {
  id?: string;
  filename?: string;
  state?: string;
  requestedAt?: string;
  size?: number;
}

export interface TransferenciasDoUsuario {
  username?: string;
  directories?: { files?: Transferencia[] | null }[] | null;
}

export interface Aplicacao {
  shares?: { scanning?: boolean; files?: number } | null;
}

export interface Slskd {
  aplicacao(): Promise<Aplicacao>;
  varrerCompartilhamentos(): Promise<void>;
  criarBusca(corpo: CorpoDaBusca): Promise<void>;
  busca(id: string): Promise<EstadoDaBusca>;
  respostas(id: string): Promise<Resposta[]>;
  pararBusca(id: string): Promise<void>;
  apagarBusca(id: string): Promise<void>;
  baixar(usuario: string, arquivo: string, tamanho: number): Promise<void>;
  transferencias(): Promise<TransferenciasDoUsuario[]>;
  cancelarTransferencia(usuario: string, id: string): Promise<void>;
}

export interface MusicBrainz {
  /** a resposta de /ws/2/recording, ou null quando não deu para consultar */
  gravacoes(consulta: string, limite: number, inicio: number): Promise<unknown>;
  /** false depois de falhas seguidas: o serviço está fora e não se tenta mais nesta execução */
  disponivel(): boolean;
}

export interface Beets {
  /** as linhas `$id|||$artist|||$title` da biblioteca, ou null se não deu para ler */
  listarBiblioteca(): Promise<string[] | null>;
  /** importa caminhos `/downloads/...`; `codigo` null = não rodou */
  importar(caminhos: readonly string[]): Promise<{ codigo: number | null; saida: string[] }>;
}

export interface ArquivoDoDisco {
  caminho: string;
  nome: string;
  modificadoEm: number;
}

export interface Disco {
  /** null = não existe ou não deu para ler */
  ler(caminho: string): Uint8Array | null;
  existe(caminho: string): boolean;
  modificadoEm(caminho: string): number | null;
  /** em bytes; null = não existe ou não deu para ler */
  tamanho(caminho: string): number | null;
  gravar(caminho: string, texto: string): void;
  anexar(caminho: string, texto: string): void;
  apagar(caminho: string): void;
  criarPasta(caminho: string): void;
  /** todos os arquivos da pasta e das subpastas */
  arquivos(pasta: string): ArquivoDoDisco[];
}

export interface Relogio {
  agora(): number;
  /** espera; volta antes se o lote for interrompido */
  dormir(ms: number): Promise<void>;
}

export type Cor =
  'vermelho' | 'verde' | 'amarelo' | 'amareloEscuro' | 'ciano' | 'cianoEscuro' | 'cinza' | 'cinzaEscuro';

export interface Tela {
  escrever(texto: string, cor?: Cor): void;
}

/** Impede o computador de dormir enquanto o lote roda. */
export interface Acordado {
  ligar(): void;
  desligar(): void;
}
