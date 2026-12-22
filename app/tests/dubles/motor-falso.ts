// Dublês das portas do motor do lote (src/motor/portas.ts) e uma "pasta do Soulcrate" em memória para rodar o lote de
// ponta a ponta: sem rede, sem Docker, sem disco e sem relógio de verdade (dormir só avança o tempo).
import { join, resolve, sep } from 'node:path';
import type { EventoLote } from '@shared/eventos-lote';
import { caminhos, lerEnvDaRaiz } from '../../src/motor/ambiente';
import { executarLote } from '../../src/motor/lote/execucao';
import { lerParametros } from '../../src/motor/parametros';
import {
  ErroDoSlskd,
  type Acordado,
  type ArquivoDoDisco,
  type Beets,
  type CorpoDaBusca,
  type Disco,
  type MusicBrainz,
  type Relogio,
  type Slskd,
  type Tela,
  type TransferenciasDoUsuario,
} from '../../src/motor/portas';
import type { ArquivoRemoto, Resposta } from '../../src/motor/regras/arquivo';

/** 22/12/2026 10:00:00 no fuso de quem roda: as datas formatadas saem iguais em qualquer máquina. */
export const INICIO = new Date(2026, 11, 22, 10, 0, 0).getTime();

export const RAIZ = resolve('/soulcrate');
export const naPasta = (...partes: string[]): string => join(RAIZ, ...partes);

export class RelogioFalso implements Relogio {
  private ms = INICIO;
  readonly esperas: number[] = [];
  /** roda a cada espera, já com o tempo avançado */
  aoDormir: () => void = () => undefined;

  /** passando deste número de esperas, o laço não vai terminar: falha em vez de travar o teste */
  constructor(private readonly maximo = 20_000) {}

  agora = (): number => this.ms;

  avancar(ms: number): void {
    this.ms += ms;
  }

  dormir = async (ms: number): Promise<void> => {
    this.esperas.push(ms);
    if (this.esperas.length > this.maximo) throw new Error('o lote nao terminou (esperas demais)');
    this.ms += ms;
    this.aoDormir();
  };
}

export class DiscoFalso implements Disco {
  private readonly itens = new Map<string, { texto: string; modificadoEm: number }>();
  private readonly pastas = new Set<string>();

  constructor(private readonly relogio: Relogio) {}

  ler(caminho: string): Uint8Array | null {
    const item = this.itens.get(resolve(caminho));
    return item ? new TextEncoder().encode(item.texto) : null;
  }

  /** o texto como foi gravado (com o BOM), ou null */
  texto(caminho: string): string | null {
    return this.itens.get(resolve(caminho))?.texto ?? null;
  }

  linhas(caminho: string): string[] {
    return (this.texto(caminho) ?? '')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .filter((l) => l !== '');
  }

  existe(caminho: string): boolean {
    const completo = resolve(caminho);
    return this.itens.has(completo) || this.pastas.has(completo);
  }

  modificadoEm(caminho: string): number | null {
    return this.itens.get(resolve(caminho))?.modificadoEm ?? null;
  }

  tamanho(caminho: string): number | null {
    const texto = this.itens.get(resolve(caminho))?.texto;
    return texto === undefined ? null : Buffer.byteLength(texto);
  }

  gravar(caminho: string, texto: string): void {
    this.itens.set(resolve(caminho), { texto, modificadoEm: this.relogio.agora() });
  }

  anexar(caminho: string, texto: string): void {
    this.gravar(caminho, (this.texto(caminho) ?? '') + texto);
  }

  apagar(caminho: string): void {
    this.itens.delete(resolve(caminho));
  }

  criarPasta(caminho: string): void {
    this.pastas.add(resolve(caminho));
  }

  arquivos(pasta: string): ArquivoDoDisco[] {
    const base = resolve(pasta) + sep;
    return [...this.itens]
      .filter(([caminho]) => caminho.startsWith(base))
      .map(([caminho, i]) => ({ caminho, nome: caminho.split(sep).at(-1) ?? '', modificadoEm: i.modificadoEm }));
  }
}

/** Um arquivo FLAC como o slskd devolve: `shared\<pasta>\<nome>`. */
export function arquivo(pasta: string, nome: string, extra: Partial<ArquivoRemoto> = {}): ArquivoRemoto {
  return { filename: `shared\\${pasta}\\${nome}`, size: 30_000_000, length: 360, ...extra };
}

export function resposta(username: string, files: ArquivoRemoto[], extra: Partial<Resposta> = {}): Resposta {
  return { username, files, hasFreeUploadSlot: true, queueLength: 0, uploadSpeed: 1000, ...extra };
}

export interface BuscaFeita {
  texto: string;
  quando: number;
}

interface Download {
  usuario: string;
  arquivo: string;
  estado: string;
  quando: number;
  concluidoEm?: number;
}

export class SlskdFalso implements Slskd {
  readonly buscas: BuscaFeita[] = [];
  readonly downloads: Download[] = [];
  readonly cancelados: string[] = [];
  varreduras = 0;
  chamadasDeAplicacao = 0;

  /** o que cada busca devolve */
  responder: (texto: string) => Resposta[] = () => [];
  /** o estado da transferência de um usuário; '' = ela não aparece na fila */
  estadoDoDownload: (usuario: string) => string = () => 'Completed, Succeeded';
  /** quanto o slskd leva, depois do "Succeeded", para o arquivo estar inteiro em downloads/ */
  demoraParaMover = 0;
  /** enquanto move, o destino já existe, pela metade (cópia entre os volumes do Docker) */
  apareceAosPoucos = false;
  erroDaAplicacao: ErroDoSlskd | null = null;
  erroDaBusca: (texto: string) => ErroDoSlskd | null = () => null;
  erroDoDownload: (usuario: string) => ErroDoSlskd | null = () => null;
  compartilhados = 100;

  private readonly porId = new Map<string, string>();

  constructor(
    private readonly disco: DiscoFalso,
    private readonly relogio: Relogio,
  ) {}

  async aplicacao() {
    this.chamadasDeAplicacao++;
    if (this.erroDaAplicacao) throw this.erroDaAplicacao;
    return { shares: { scanning: false, files: this.compartilhados } };
  }

  async varrerCompartilhamentos(): Promise<void> {
    this.varreduras++;
  }

  async criarBusca(corpo: CorpoDaBusca): Promise<void> {
    const erro = this.erroDaBusca(corpo.searchText);
    if (erro) throw erro;
    this.porId.set(corpo.id, corpo.searchText);
    this.buscas.push({ texto: corpo.searchText, quando: this.relogio.agora() });
  }

  async busca(id: string) {
    const texto = this.porId.get(id);
    if (texto === undefined) throw new ErroDoSlskd('o slskd respondeu HTTP 404', 404);
    return { state: 'Completed', isComplete: true, responseCount: this.responder(texto).length };
  }

  async respostas(id: string): Promise<Resposta[]> {
    return this.responder(this.porId.get(id) ?? '');
  }

  async pararBusca(): Promise<void> {}

  async apagarBusca(id: string): Promise<void> {
    this.porId.delete(id);
  }

  async baixar(usuario: string, caminho: string): Promise<void> {
    const erro = this.erroDoDownload(usuario);
    if (erro) throw erro;
    this.downloads.push({ usuario, arquivo: caminho, estado: '', quando: this.relogio.agora() });
  }

  async transferencias(): Promise<TransferenciasDoUsuario[]> {
    const saida: TransferenciasDoUsuario[] = [];
    for (const [n, d] of this.downloads.entries()) {
      d.estado = this.estadoDoDownload(d.usuario);
      if (!d.estado) continue;
      if (/succeeded/i.test(d.estado)) {
        const [pasta = '', nome = ''] = d.arquivo.split('\\').slice(-2);
        d.concluidoEm ??= this.relogio.agora();
        const inteiro = this.relogio.agora() - d.concluidoEm >= this.demoraParaMover;
        if (inteiro || this.apareceAosPoucos) {
          this.disco.gravar(naPasta('downloads', pasta, nome), inteiro ? 'audio' : 'au');
        }
      }
      saida.push({
        username: d.usuario,
        directories: [{ files: [{ id: String(n), filename: d.arquivo, state: d.estado, size: 'audio'.length }] }],
      });
    }
    return saida;
  }

  async cancelarTransferencia(usuario: string): Promise<void> {
    this.cancelados.push(usuario);
  }
}

export class BeetsFalso implements Beets {
  /** linhas `$id|||$artist|||$title`; null = não deu para ler */
  biblioteca: string[] | null = [];
  resultado: { codigo: number | null; saida: string[] } = { codigo: 0, saida: [] };
  readonly importacoes: string[][] = [];
  leituras = 0;

  async listarBiblioteca(): Promise<string[] | null> {
    this.leituras++;
    return this.biblioteca;
  }

  async importar(pastas: readonly string[]) {
    this.importacoes.push([...pastas]);
    return this.resultado;
  }
}

/** Uma resposta de /ws/2/recording com esses títulos de um artista. */
export function gravacoes(artista: string, titulos: string[], total = titulos.length) {
  return { count: total, recordings: titulos.map((title) => ({ title, 'artist-credit': [{ name: artista }] })) };
}

export class MusicBrainzFalso implements MusicBrainz {
  readonly consultas: string[] = [];
  noAr = true;
  responder: (consulta: string) => unknown = () => ({ count: 0, recordings: [] });

  async gravacoes(consulta: string): Promise<unknown> {
    this.consultas.push(consulta);
    return this.responder(consulta);
  }

  disponivel(): boolean {
    return this.noAr;
  }
}

export class TelaFalsa implements Tela {
  readonly linhas: string[] = [];
  escrever(texto: string): void {
    this.linhas.push(texto);
  }
  get tudo(): string {
    return this.linhas.join('\n');
  }
}

export class AcordadoFalso implements Acordado {
  readonly chamadas: string[] = [];
  ligar(): void {
    this.chamadas.push('ligar');
  }
  desligar(): void {
    this.chamadas.push('desligar');
  }
}

/** A pasta do Soulcrate e tudo o que o lote usa de fora. */
export class Mundo {
  readonly relogio = new RelogioFalso();
  readonly disco = new DiscoFalso(this.relogio);
  readonly slskd = new SlskdFalso(this.disco, this.relogio);
  readonly beets = new BeetsFalso();
  readonly musicBrainz = new MusicBrainzFalso();
  readonly tela = new TelaFalsa();
  readonly acordado = new AcordadoFalso();
  interrompido = false;
  /** PID → nome do executável dos processos vivos (a trava da lista) */
  processos: Record<number, string> = {};
  private ids = 0;

  constructor(lista?: string[]) {
    this.disco.gravar(naPasta('.env'), 'SLSKD_API_KEY_SOULBEET=chavedeteste\n');
    if (lista) this.lista(lista);
  }

  lista(linhas: string[]): void {
    this.disco.gravar(naPasta('lista.txt'), linhas.map((l) => `${l}\r\n`).join(''));
  }

  /** `-IdExecucao teste -Eventos eventos.jsonl -SemCatalogo`, mais os argumentos dados. */
  async rodar(argumentos: string[] = [], opcoes: { catalogo?: boolean } = {}): Promise<number> {
    const p = lerParametros([
      '-IdExecucao',
      'teste',
      '-Eventos',
      'eventos.jsonl',
      ...(opcoes.catalogo ? [] : ['-SemCatalogo']),
      ...argumentos,
    ]);
    this.disco.apagar(naPasta('eventos.jsonl'));
    return executarLote({
      p,
      caminhos: caminhos(RAIZ, p, lerEnvDaRaiz(this.disco, RAIZ)),
      disco: this.disco,
      tela: this.tela,
      agora: this.relogio.agora,
      eu: { pid: 4321, processo: 'node' },
      motor: { version: '9.9.9', node: '24.0.0' },
      interrompido: () => this.interrompido,
      portas: () => ({
        slskd: this.slskd,
        musicBrainz: this.musicBrainz,
        beets: this.beets,
        disco: this.disco,
        relogio: this.relogio,
        tela: this.tela,
        acordado: this.acordado,
        nomeDoProcesso: (pid) => this.processos[pid] ?? null,
        novoId: () => `busca-${++this.ids}`,
      }),
    });
  }

  eventos(): EventoLote[] {
    return this.disco.linhas(naPasta('eventos.jsonl')).map((l) => JSON.parse(l) as EventoLote);
  }

  eventosDe<T extends EventoLote['type']>(tipo: T): Extract<EventoLote, { type: T }>[] {
    return this.eventos().filter((e): e is Extract<EventoLote, { type: T }> => e.type === tipo);
  }

  /** `STATUS<TAB>linha<TAB>detalhe` de cada faixa */
  resultado(): string[] {
    return this.disco.linhas(naPasta('lotes', 'resultado-teste.txt'));
  }

  status(): Record<string, string> {
    return Object.fromEntries(
      this.resultado().map((l) => {
        const [status = '', linha = ''] = l.split('\t');
        return [linha, status];
      }),
    );
  }
}
