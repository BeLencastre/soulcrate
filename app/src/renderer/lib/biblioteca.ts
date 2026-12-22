// Biblioteca no renderer (Fase 5): o TanStack Query guarda o que o main leu do beets e do slskd (o main é a fonte da
// verdade) e o Zustand guarda a manutenção em andamento, que sobrevive a trocar de tela. As regras de apresentação
// ficam aqui, sem React, para os testes conferirem.
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import {
  pastaDaFaixa,
  type FaixaDaBiblioteca,
  type ParadoEmDownloads,
  type TarefaManutencao,
} from '@shared/biblioteca';
import type { AppError } from '@shared/erros';
import { chaveDoArtista, type OrigemDaClassificacao } from '@shared/generos';
import { rotuloDoMomento } from '@shared/historico';
import type { MainEvent } from '@shared/ipc';
import { msg } from '@shared/mensagens';
import { msgDj } from '@shared/mensagens-dj';
import { api } from './api';

/** Todas as consultas da biblioteca começam por aqui: um `invalidateQueries` com esta chave refaz todas. */
export const CHAVE_BIBLIOTECA = ['biblioteca'] as const;
/** O arquivo de playlists para o Rekordbox; o evento `rekordbox.state` do main o atualiza no cache. */
export const CHAVE_REKORDBOX = [...CHAVE_BIBLIOTECA, 'rekordbox'] as const;

export function useRekordbox() {
  return useQuery({ queryKey: CHAVE_REKORDBOX, queryFn: () => api.rekordbox.state(), retry: false });
}

/** Como as pastas são organizadas; lido do arquivo que o app grava na pasta do Soulcrate (não precisa da stack). */
export const CHAVE_ORGANIZACAO = [...CHAVE_BIBLIOTECA, 'organizacao'] as const;

export function useOrganizacao() {
  return useQuery({ queryKey: CHAVE_ORGANIZACAO, queryFn: () => api.library.organization(), retry: false });
}

/** A lista fechada de gêneros e as regras por artista (ADR 0008), lidas dos arquivos da pasta do Soulcrate. */
export const CHAVE_GENEROS = [...CHAVE_BIBLIOTECA, 'generos'] as const;

export function useGeneros() {
  return useQuery({ queryKey: CHAVE_GENEROS, queryFn: () => api.library.genres(), retry: false });
}

/** "Techno / Bounce"; a tag, para a faixa que ainda não foi classificada; o texto de "sem gênero" quando não há. */
export function rotuloDaClassificacao(f: FaixaDaBiblioteca): string {
  if (f.semGenero) return msg.biblioteca.semGenero;
  return [f.classificado ?? f.genero, f.subgenero].filter(Boolean).join(' / ');
}

export function rotuloDaOrigem(origem: OrigemDaClassificacao | null, dj: boolean): string {
  return (dj ? msgDj.biblioteca.origem : msg.biblioteca.genero.origem)[origem ?? 'pendente'];
}

/** O artista principal comum às faixas; null quando há mais de um. */
export function artistaDaSelecao(faixas: readonly FaixaDaBiblioteca[]): string | null {
  const primeiro = faixas[0]?.artistaPrincipal;
  if (!primeiro) return null;
  return faixas.every((f) => chaveDoArtista(f.artistaPrincipal) === chaveDoArtista(primeiro)) ? primeiro : null;
}

/** As pastas que contêm todas as faixas, da mais ampla à mais funda: `['Techno', 'Techno/Azyr']`. */
export function pastasDaSelecao(faixas: readonly FaixaDaBiblioteca[]): string[] {
  const [primeira, ...outras] = faixas.map((f) => pastaDaFaixa(f).split('/').filter(Boolean));
  if (!primeira) return [];
  const comum = primeira.findIndex((parte, i) => outras.some((p) => p[i] !== parte));
  const partes = comum < 0 ? primeira : primeira.slice(0, comum);
  return partes.map((_, i) => partes.slice(0, i + 1).join('/'));
}

export const estaNaPasta = (f: FaixaDaBiblioteca, pasta: string): boolean => f.arquivo.startsWith(`${pasta}/`);

/** As abas da lateral da Biblioteca, na ordem em que aparecem; a aberta fica no endereço (`?painel=`). */
export const PAINEIS = ['cuidar', 'organizacao', 'rekordbox', 'compartilhar'] as const;
export type PainelBiblioteca = (typeof PAINEIS)[number];
export const PAINEL_PADRAO: PainelBiblioteca = 'cuidar';

export function ehPainel(valor: unknown): valor is PainelBiblioteca {
  return typeof valor === 'string' && (PAINEIS as readonly string[]).includes(valor);
}

/** Enquanto o slskd varre a pasta, a tela relê o número a cada tanto. */
const RELER_VARREDURA_MS = 3000;

/** A biblioteca inteira. A chave inclui "o Soulbeet está de pé": ao ligar a stack, a tela lê sozinha. */
export function useLeituraDaBiblioteca(soulbeetNoAr: boolean) {
  return useQuery({
    queryKey: [...CHAVE_BIBLIOTECA, 'leitura', soulbeetNoAr],
    queryFn: () => api.library.list(),
    staleTime: 20_000,
    // o resultado carrega o erro do catálogo (stack fora...), então a leitura nunca "falha": só retorna `ok: false`
    retry: false,
  });
}

export function useCompartilhamento(slskdNoAr: boolean) {
  return useQuery({
    queryKey: [...CHAVE_BIBLIOTECA, 'compartilhamento', slskdNoAr],
    queryFn: () => api.library.sharing(),
    enabled: slskdNoAr,
    retry: false,
    refetchInterval: (q) => {
      const r = q.state.data;
      return r?.ok && r.compartilhamento.escaneando ? RELER_VARREDURA_MS : false;
    },
  });
}

/**
 * O nome da pasta como aparece no botão: as duas últimas partes do caminho (`C:\DJ\Musics` → `DJ/Musics`), que bastam
 * para reconhecer a pasta sem ocupar a linha toda; com uma parte só (`D:\Musics`), só ela.
 */
export function nomeCurtoDaPasta(caminho: string): string {
  const partes = caminho
    .split(/[\\/]+/)
    .filter(Boolean)
    .filter((p) => !/^[A-Za-z]:$/.test(p));
  return partes.slice(-2).join('/') || caminho;
}

/** "ontem, 21:02": desde quando há coisa parada em `downloads/` (a mais antiga). */
export function desdeQuandoParado(parados: readonly ParadoEmDownloads[], agora: number): string | null {
  if (parados.length === 0) return null;
  return rotuloDoMomento(Math.min(...parados.map((p) => p.modificadoEm)), agora);
}

// ---------------------------------------------------------------- Manutenção em andamento (Zustand)

/** O painel guarda no máximo isto; um `autobpm` em milhares de faixas escreve uma linha por faixa. */
export const MAX_LINHAS_MANUTENCAO = 1500;

export interface OperacaoManutencao {
  id: string;
  tarefa: TarefaManutencao;
  linhas: string[];
  terminou: boolean;
  erro: AppError | null;
}

interface ManutencaoStore {
  operacao: OperacaoManutencao | null;
  aoEvento(e: MainEvent): void;
  /** o app foi (re)aberto: se o main diz que há uma tarefa rodando, volta a mostrá-la */
  reconectar(): Promise<void>;
  dispensar(): void;
}

export const useManutencao = create<ManutencaoStore>((set, get) => ({
  operacao: null,
  aoEvento: (e) => {
    if (e.type === 'library.start') {
      set({ operacao: { id: e.id, tarefa: e.tarefa, linhas: [], terminou: false, erro: null } });
    } else if (e.type === 'library.log') {
      set((s) => {
        if (s.operacao?.id !== e.id) return s;
        const linhas = [...s.operacao.linhas, e.linha];
        if (linhas.length > MAX_LINHAS_MANUTENCAO) linhas.splice(0, linhas.length - MAX_LINHAS_MANUTENCAO);
        return { operacao: { ...s.operacao, linhas } };
      });
    } else if (e.type === 'library.end') {
      set((s) =>
        s.operacao?.id === e.id ? { operacao: { ...s.operacao, terminou: true, erro: e.error ?? null } } : s,
      );
    }
  },
  async reconectar() {
    if (get().operacao) return;
    const rodando = await api.library.running().catch(() => null);
    if (rodando && !get().operacao) {
      set({ operacao: { id: rodando.id, tarefa: rodando.tarefa, linhas: [], terminou: false, erro: null } });
    }
  },
  dispensar: () => set({ operacao: null }),
}));

export const manutencaoRodando = (s: ManutencaoStore): boolean => !!s.operacao && !s.operacao.terminou;
