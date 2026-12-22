// GenerosService: a escolha de gênero do DJ (ADR 0008). Lê a lista fechada da pasta do Soulcrate, guarda as regras por
// artista em `soulbeet/data/` (o Soulbeet importa sem o app, então quem as aplica é o plugin `pastas.py`) e pede ao beets
// que grave a escolha por faixa. Nada aqui toca em tag nem move arquivo: isso é o `move` do fluxo de classificar.
import { join } from 'node:path';
import { criarErro, type AppError } from '@shared/erros';
import {
  ARQUIVO_DA_LISTA,
  ARQUIVO_DAS_REGRAS,
  comRegra,
  escolhaNaLista,
  lerListaDeGeneros,
  lerRegras,
  textoDasRegras,
  type EscolhaDeGenero,
  type EstadoGeneros,
  type ResultadoGenero,
} from '@shared/generos';
import type { ProjetoStatus } from '@shared/stack';
import type { BibliotecaService } from './biblioteca-service';
import type { FsOrganizacao } from './organizacao-service';

export interface DependenciasGeneros {
  projeto(): ProjetoStatus;
  fs: FsOrganizacao;
  biblioteca: Pick<
    BibliotecaService,
    'escolherGenero' | 'desfazerGenero' | 'recalcularGeneros' | 'conferirQuePodeGravar'
  >;
  /** a classificação mudou: o rekordbox XML (se já existe) refaz a árvore */
  aoMudar(): void;
  aoErro?(erro: unknown): void;
}

export class GenerosService {
  constructor(private readonly dep: DependenciasGeneros) {}

  /** A lista e as regras; null sem pasta do Soulcrate. */
  estado(): EstadoGeneros | null {
    const dir = this.dep.projeto().dir;
    if (!dir) return null;
    return {
      lista: lerListaDeGeneros(this.dep.fs.lerTexto(join(dir, ...ARQUIVO_DA_LISTA))),
      regras: lerRegras(this.dep.fs.lerTexto(join(dir, ...ARQUIVO_DAS_REGRAS))),
    };
  }

  async escolher(ids: readonly number[], escolha: EscolhaDeGenero): Promise<ResultadoGenero> {
    const erro = this.recusa(escolha);
    if (erro) return { ok: false, erro };
    return this.avisar(await this.dep.biblioteca.escolherGenero(ids, escolha));
  }

  async desfazer(ids: readonly number[]): Promise<ResultadoGenero> {
    return this.avisar(await this.dep.biblioteca.desfazerGenero(ids));
  }

  /** Grava (ou, com null, tira) a regra do artista e refaz a classificação do que já está na biblioteca. */
  async definirRegra(artista: string, escolha: EscolhaDeGenero | null): Promise<ResultadoGenero> {
    const dir = this.dep.projeto().dir;
    if (!dir) return { ok: false, erro: criarErro('projeto.ausente') };
    const recusa = escolha ? this.recusa(escolha) : null;
    if (recusa) return { ok: false, erro: recusa };
    // antes de gravar: uma regra guardada sem reclassificar a biblioteca deixaria a tela e o arquivo em desacordo
    const impedimento = await this.dep.biblioteca.conferirQuePodeGravar();
    if (impedimento) return { ok: false, erro: impedimento };
    const caminho = join(dir, ...ARQUIVO_DAS_REGRAS);
    const texto = this.dep.fs.lerTexto(caminho);
    try {
      this.dep.fs.escreverAtomico(caminho, textoDasRegras(comRegra(lerRegras(texto), artista, escolha), texto));
    } catch (e) {
      this.dep.aoErro?.(e);
      return { ok: false, erro: criarErro('genero.nao-gravou', { detalhes: `${caminho}\n${String(e)}` }) };
    }
    return this.avisar(await this.dep.biblioteca.recalcularGeneros());
  }

  private recusa(escolha: EscolhaDeGenero): AppError | null {
    const estado = this.estado();
    if (!estado) return criarErro('projeto.ausente');
    if (estado.lista.length === 0) return criarErro('biblioteca.plugin-antigo');
    return escolhaNaLista(estado.lista, escolha) ? null : criarErro('genero.fora-da-lista');
  }

  private avisar(r: ResultadoGenero): ResultadoGenero {
    if (r.ok) this.dep.aoMudar();
    return r;
  }
}
