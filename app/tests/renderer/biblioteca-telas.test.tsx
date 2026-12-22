// @vitest-environment jsdom
// A tela Biblioteca (Fase 5) renderizada de verdade (React + Testing Library), com o `window.soulcrate` simulado. O foco
// é o que protege o usuário: nada é apagado sem a prévia e a confirmação, e as tarefas que mexem nos arquivos só
// começam com o token da prévia.
import './matchers';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  FaixaDaBiblioteca,
  LeituraBiblioteca,
  ParadoEmDownloads,
  ResultadoCompartilhamento,
  ResultadoLeitura,
  ResultadoPreviaManutencao,
  ResultadoPreviaRemocao,
} from '../../src/shared/biblioteca';
import { criarErro } from '../../src/shared/erros';
import { lerLinhaEvento } from '../../src/shared/eventos-lote';
import type { EstadoGeneros } from '../../src/shared/generos';
import type { AppSettings, MainEvent } from '../../src/shared/ipc';
import type { EstadoRekordbox } from '../../src/shared/rekordbox';
import { statusInicial, type StackStatus } from '../../src/shared/stack';

const api = vi.hoisted(() => ({
  onEvent: vi.fn(),
  stack: { up: vi.fn(), status: vi.fn() },
  env: { startDockerDesktop: vi.fn(), check: vi.fn() },
  app: {
    copyText: vi.fn(),
    openLogsFolder: vi.fn(),
    openExternal: vi.fn(),
    getSettings: vi.fn(),
    setSettings: vi.fn(),
  },
  project: { openFolder: vi.fn() },
  lists: { create: vi.fn(), read: vi.fn(), save: vi.fn(), listRecent: vi.fn() },
  library: {
    list: vi.fn(),
    previewRemove: vi.fn(),
    remove: vi.fn(),
    previewMaintenance: vi.fn(),
    maintenance: vi.fn(),
    running: vi.fn(),
    revealTrack: vi.fn(),
    openMusicFolder: vi.fn(),
    sharing: vi.fn(),
    rescanSharing: vi.fn(),
    organization: vi.fn(),
    setOrganization: vi.fn(),
    genres: vi.fn(),
    chooseGenre: vi.fn(),
    undoGenre: vi.fn(),
    setArtistRule: vi.fn(),
  },
  rekordbox: { state: vi.fn(), generate: vi.fn() },
}));
vi.mock('../../src/renderer/lib/api', () => ({ api }));

const SO_GENERO = { subgenero: false, artista: false };
const ARTISTA = { subgenero: false, artista: true };
const SUBGENERO = { subgenero: true, artista: false };
const COM_SUBGENERO = { subgenero: true, artista: true };
const SETTINGS: AppSettings = {
  minimizarParaBandeja: true,
  avisoBandejaDispensado: true,
  pastaDoProjeto: null,
  iniciarComWindows: false,
  tema: 'escuro',
  abrirWebUi: 'app',
  avisarFimDoLote: true,
  avisarBuscasPausadas: true,
  modo: 'dev',
  avisoSubgeneroDispensado: true,
  motorDoLote: 'typescript',
};

const { Biblioteca } = await import('../../src/renderer/paginas/Biblioteca');
const { chaveStatus, ligarEventos } = await import('../../src/renderer/lib/estado');
const { nomeCurtoDaPasta, useManutencao } = await import('../../src/renderer/lib/biblioteca');
const { useRascunho } = await import('../../src/renderer/lib/lote-store');

// ---------------------------------------------------------------- Montagem

function faixa(id: number, extra: Partial<FaixaDaBiblioteca> = {}): FaixaDaBiblioteca {
  return {
    id,
    artista: 'Azyr',
    titulo: 'No Escape',
    bpm: 150,
    tom: 'F#m',
    genero: 'Hard Techno',
    formato: 'FLAC',
    arquivo: 'Hard Techno/Azyr/No Escape.flac',
    semGenero: false,
    classificado: null,
    subgenero: null,
    origem: null,
    artistaPrincipal: extra.artista ?? 'Azyr',
    ...extra,
  };
}

const FAIXAS: FaixaDaBiblioteca[] = [
  faixa(1),
  faixa(2, {
    artista: 'Azyr',
    titulo: 'Power (Extended Mix)',
    bpm: 152,
    tom: 'Gm',
    arquivo: 'Hard Techno/Azyr/Power.flac',
  }),
  faixa(3, {
    artista: 'Charlie Sparks',
    titulo: 'Tatakai',
    bpm: null,
    tom: 'Fm',
    formato: 'MP3 320',
    arquivo: 'Hard Techno/Charlie Sparks/Tatakai.mp3',
  }),
  faixa(4, {
    artista: 'Luciid',
    titulo: 'Bye Bye (NOVAH Remix)',
    bpm: null,
    tom: null,
    genero: null,
    semGenero: true,
    formato: 'MP3 320',
    arquivo: '_Sem Genero/Luciid/Bye Bye.mp3',
  }),
  faixa(5, { artista: 'Vendex', titulo: 'Plague', tom: null, arquivo: 'Hard Techno/Vendex/Plague.flac' }),
];

/** sempre "ontem, 12:00" no horário local, a qualquer hora em que o teste rode (o CI roda de madrugada em UTC) */
const ONTEM_AO_MEIO_DIA = new Date(new Date().setDate(new Date().getDate() - 1)).setHours(12, 0, 0, 0);

const PARADOS: ParadoEmDownloads[] = [
  { nome: 'f_hard', arquivos: ['Vengeance Of The Masked.mp3'], total: 1, modificadoEm: ONTEM_AO_MEIO_DIA },
];

function leitura(extra: Partial<LeituraBiblioteca> = {}): LeituraBiblioteca {
  return {
    pastaMusica: 'D:\\Musica\\Soulcrate\\music',
    pastaDownloads: 'D:\\Musica\\Soulcrate\\downloads',
    lidaEm: Date.now(),
    faixas: FAIXAS,
    ignoradas: 0,
    parados: PARADOS,
    ...extra,
  };
}

function stack(soulbeet: 'running' | 'exited' = 'running'): StackStatus {
  const base = statusInicial();
  return {
    ...base,
    atualizadoEm: 1,
    projeto: { dir: 'C:\\Soulcrate', origem: 'configurada' },
    docker: { ...base.docker, engine: true },
    servicos: [
      { id: 'slskd', container: 'running', saude: 'healthy', http: true, statusTexto: null },
      { id: 'soulbeet', container: soulbeet, saude: 'healthy', http: true, statusTexto: null },
      { id: 'navidrome', container: 'running', saude: 'healthy', http: true, statusTexto: null },
    ],
  };
}

function Local() {
  const l = useLocation();
  return <div data-testid="local">{l.pathname}</div>;
}

function LocalConfiguracoes() {
  const l = useLocation();
  return <div data-testid="local-configuracoes">{`${l.pathname}${l.search}`}</div>;
}

/** a aba da lateral aberta ao montar (o `?painel=` do endereço); null: a padrão, Cuidar */
let painelInicial: string | null = null;

function montar(s: StackStatus = stack()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(chaveStatus, s);
  const r = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[painelInicial ? `/biblioteca?painel=${painelInicial}` : '/biblioteca']}>
        <Routes>
          <Route path="/biblioteca" element={<Biblioteca />} />
          <Route path="/lista" element={<Local />} />
          <Route path="/configuracoes" element={<LocalConfiguracoes />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...r, qc };
}

const GENEROS: EstadoGeneros = {
  lista: [
    { nome: 'Hard Techno', subgeneros: ['Industrial', 'Schranz'] },
    { nome: 'Jazz', subgeneros: [] },
    { nome: 'Techno', subgeneros: ['Bounce', 'Peak Time'] },
  ],
  regras: [],
};

const lerOk = (l: LeituraBiblioteca = leitura()): ResultadoLeitura => ({ ok: true, leitura: l });
const XML_REKORDBOX = 'C:\\Soulcrate\\rekordbox\\soulcrate.xml';
const rekordbox = (extra: Partial<EstadoRekordbox> = {}): EstadoRekordbox => ({
  caminho: XML_REKORDBOX,
  geradoEm: null,
  resumo: null,
  gerando: false,
  erro: null,
  ...extra,
});
const compartilhando = (arquivos: number | null, escaneando = false): ResultadoCompartilhamento => ({
  ok: true,
  compartilhamento: { arquivos, escaneando },
});

beforeEach(() => {
  api.onEvent.mockReset();
  for (const [nome, grupo] of Object.entries(api)) {
    if (nome === 'onEvent') continue;
    for (const fn of Object.values(grupo as Record<string, unknown>)) (fn as ReturnType<typeof vi.fn>).mockReset();
  }
  api.library.list.mockResolvedValue(lerOk());
  api.library.sharing.mockResolvedValue(compartilhando(1204));
  api.library.running.mockResolvedValue(null);
  api.library.revealTrack.mockResolvedValue(true);
  api.library.previewMaintenance.mockResolvedValue({
    ok: true,
    previa: { tarefa: 'tomEBpm', token: null, afetadas: 0, linhas: [], totalDeLinhas: 0, esquecidas: 0, mudancas: [] },
  });
  api.library.genres.mockResolvedValue(GENEROS);
  api.stack.up.mockResolvedValue({ id: 'op', tipo: 'ligar' });
  api.app.copyText.mockResolvedValue(undefined);
  api.rekordbox.state.mockResolvedValue(rekordbox());
  api.library.organization.mockResolvedValue({
    disco: ARTISTA,
    rekordbox: ARTISTA,
    configAtende: true,
    configAtendeSubgenero: true,
    contaBeatport: true,
  });
  api.app.getSettings.mockResolvedValue(SETTINGS);
  api.app.setSettings.mockImplementation((p: Partial<AppSettings>) => Promise.resolve({ ...SETTINGS, ...p }));
  useManutencao.setState({ operacao: null });
  painelInicial = null;
  useRascunho.setState({ lista: null, texto: '', textoSalvo: '', erro: null });
});
afterEach(() => {
  cleanup();
});

const linhas = () => screen.queryAllByRole('row').filter((r) => r.getAttribute('aria-rowindex') !== '1');
const celulas = (linha: HTMLElement) => within(linha).getAllByRole('cell');
const carregada = () => screen.findByTestId('tabela-biblioteca');

// ---------------------------------------------------------------- Tabela e indicadores

describe('tabela, busca e indicadores', () => {
  it('mostra a pasta e o total, as colunas do protótipo e uma linha por faixa', async () => {
    montar();
    await carregada();
    expect(await screen.findByText('D:\\Musica\\Soulcrate\\music · 5 faixas')).toBeInTheDocument();
    const cab = screen.getAllByRole('columnheader').map((c) => c.textContent);
    expect(cab).toEqual(['', 'Artista', 'Título', 'BPM', 'Tom', 'Gênero', 'Formato', 'Ações']);
    expect(linhas()).toHaveLength(5);
    expect(screen.getByTestId('contagem')).toHaveTextContent('5 de 5');
    const primeira = celulas(linhas()[0] as HTMLElement).map((c) => c.textContent);
    // o tom na roda de Camelot, com o tom como o beets grava ao lado
    expect(primeira.slice(1, 7)).toEqual([
      'Azyr',
      'No Escape',
      '150',
      '11AF#m',
      'Hard TechnoAinda não classificada',
      'FLAC',
    ]);
  });

  it('BPM e tom ausentes aparecem como "sem" e o gênero vazio como _Sem Genero', async () => {
    montar();
    await carregada();
    const luciid = linhas().find((l) => l.textContent?.includes('Luciid')) as HTMLElement;
    expect(
      celulas(luciid)
        .map((c) => c.textContent)
        .slice(3, 6),
    ).toEqual(['sem', 'sem', '_Sem GeneroAinda não classificada']);
  });

  it('os quatro indicadores contam o que falta', async () => {
    montar();
    await carregada();
    const valor = (id: string) => document.querySelector(`[data-valor="${id}"]`)?.textContent;
    expect(valor('bpm')).toBe('2');
    expect(valor('tom')).toBe('2');
    expect(valor('gen')).toBe('1');
    expect(valor('dl')).toBe('1');
  });

  it('clicar num indicador filtra a tabela; clicar de novo limpa', async () => {
    montar();
    await carregada();
    const bpm = document.querySelector('[data-indicador="bpm"]') as HTMLElement;
    fireEvent.click(bpm);
    expect(bpm).toHaveAttribute('aria-pressed', 'true');
    expect(linhas().map((l) => celulas(l)[2]?.textContent)).toEqual(['Tatakai', 'Bye Bye (NOVAH Remix)']);
    expect(screen.getByTestId('contagem')).toHaveTextContent('2 de 5');
    fireEvent.click(bpm);
    expect(linhas()).toHaveLength(5);
  });

  it('a busca acha por artista ou título, sem acento nem maiúsculas', async () => {
    montar();
    await carregada();
    fireEvent.change(screen.getByTestId('busca'), { target: { value: 'POWER azyr' } });
    expect(linhas().map((l) => celulas(l)[2]?.textContent)).toEqual(['Power (Extended Mix)']);
    fireEvent.change(screen.getByTestId('busca'), { target: { value: 'zzz' } });
    expect(screen.getByText('Nenhuma faixa com esse filtro.')).toBeInTheDocument();
  });

  it('"Parados em downloads/": lista o que o beets não importou e oferece importar', async () => {
    montar();
    await carregada();
    fireEvent.click(document.querySelector('[data-indicador="dl"]') as HTMLElement);
    const vazio = await screen.findByTestId('parados-vazio');
    expect(vazio).toHaveTextContent(
      'downloads/f_hard/ tem 1 arquivo que o beets não importou: Vengeance Of The Masked.mp3',
    );
    fireEvent.click(within(vazio).getByRole('button', { name: 'Importar agora' }));
    expect(await screen.findByRole('dialog', { name: 'Importar o que sobrou em downloads/' })).toBeInTheDocument();
  });

  it('biblioteca vazia: explica e leva a baixar uma lista', async () => {
    api.library.list.mockResolvedValue(lerOk(leitura({ faixas: [], parados: [] })));
    montar();
    expect(await screen.findByTestId('biblioteca-vazia')).toHaveTextContent('A biblioteca está vazia');
    fireEvent.click(screen.getByRole('link', { name: 'Baixar uma lista' }));
    expect(await screen.findByTestId('local')).toHaveTextContent('/lista');
  });

  it('"Mostrar no Explorer" pede o arquivo pelo id; se não achar, avisa', async () => {
    montar();
    await carregada();
    fireEvent.click(screen.getAllByLabelText('Mostrar No Escape no Explorer')[0] as HTMLElement);
    await waitFor(() => expect(api.library.revealTrack).toHaveBeenCalledWith(1));
    api.library.revealTrack.mockResolvedValue(false);
    fireEvent.click(screen.getByLabelText('Mostrar Tatakai no Explorer'));
    expect(await screen.findByRole('status')).toHaveTextContent('não está mais em music/');
  });

  it('"Abrir Soulcrate/music no Explorer" (as duas últimas partes da pasta) e "Atualizar"', async () => {
    montar();
    await carregada();
    api.library.openMusicFolder.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Soulcrate/music no Explorer' }));
    expect(api.library.openMusicFolder).toHaveBeenCalled();
    const antes = api.library.list.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    await waitFor(() => expect(api.library.list.mock.calls.length).toBeGreaterThan(antes));
  });
});

// ---------------------------------------------------------------- Estados

describe('estados', () => {
  it('lendo: mostra o esqueleto e a explicação', async () => {
    api.library.list.mockReturnValue(new Promise(() => undefined));
    montar();
    expect(await screen.findByTestId('carregando')).toBeInTheDocument();
    expect(screen.getByText(/Com milhares de faixas, leva alguns segundos/)).toBeInTheDocument();
  });

  it('stack fora: erro do catálogo, sem tabela, com "Ligar a stack"', async () => {
    api.library.list.mockResolvedValue({ ok: false, erro: criarErro('biblioteca.stack-fora') });
    montar(stack('exited'));
    const cartao = await screen.findByRole('alert');
    expect(cartao).toHaveTextContent('A biblioteca só abre com a stack no ar');
    expect(screen.queryByTestId('tabela-biblioteca')).toBeNull();
    fireEvent.click(within(cartao).getByRole('button', { name: 'Ligar a stack' }));
    expect(api.stack.up).toHaveBeenCalled();
  });

  it('o beets falhou: mostra a saída dele e oferece tentar de novo', async () => {
    api.library.list.mockResolvedValueOnce({
      ok: false,
      erro: criarErro('biblioteca.falhou', { tarefa: 'ler a biblioteca', detalhes: 'error: database is locked' }),
    });
    montar();
    const cartao = await screen.findByRole('alert');
    expect(cartao).toHaveTextContent('Não consegui ler a biblioteca');
    expect(cartao).toHaveTextContent('database is locked');
    fireEvent.click(within(cartao).getByRole('button', { name: 'Tentar de novo' }));
    await carregada();
  });

  it('linhas que o beets disse e o app não entendeu são avisadas', async () => {
    api.library.list.mockResolvedValue(lerOk(leitura({ ignoradas: 3 })));
    montar();
    expect(await screen.findByText(/3 linhas da saída do beets não foram entendidas/)).toBeInTheDocument();
  });

  it('sem pasta do Soulcrate: leva ao assistente', async () => {
    const s = stack();
    montar({ ...s, projeto: { dir: null, origem: null } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Pasta do Soulcrate');
    expect(api.library.list).not.toHaveBeenCalledWith(expect.anything());
  });
});

// ---------------------------------------------------------------- Compartilhamento e Rekordbox

describe('nomeCurtoDaPasta (o botão "Abrir … no Explorer")', () => {
  it('as duas últimas partes do caminho; com uma só, ela', () => {
    expect(nomeCurtoDaPasta('C:\\DJ\\Musics')).toBe('DJ/Musics');
    expect(nomeCurtoDaPasta('D:\\Musica\\Soulcrate\\music\\')).toBe('Soulcrate/music');
    expect(nomeCurtoDaPasta('D:\\Musics')).toBe('Musics');
    expect(nomeCurtoDaPasta('/mnt/dados/musicas')).toBe('dados/musicas');
  });
});

describe('compartilhamento e Rekordbox', () => {
  beforeEach(({ task }) => {
    painelInicial = task.name.startsWith('Rekordbox') ? 'rekordbox' : 'compartilhar';
  });

  it('mostra quantos arquivos o slskd anuncia', async () => {
    montar();
    expect(await screen.findByTestId('compartilhamento-n')).toHaveTextContent(
      '1.204 músicas compartilhadas no Soulseek',
    );
  });

  it('0 arquivos: avisa que quem não compartilha vai para o fim da fila', async () => {
    api.library.sharing.mockResolvedValue(compartilhando(0));
    montar();
    expect(await screen.findByText(/Nenhuma música compartilhada/)).toBeInTheDocument();
  });

  it('Atualizar a lista pede a varredura e mostra o resultado', async () => {
    api.library.rescanSharing.mockResolvedValue(compartilhando(1204, true));
    montar();
    await screen.findByTestId('compartilhamento-n');
    fireEvent.click(screen.getByTestId('reescanear'));
    await waitFor(() => expect(api.library.rescanSharing).toHaveBeenCalled());
    expect(await screen.findByText('Atualizando a lista de músicas compartilhadas…')).toBeInTheDocument();
    expect(screen.getByTestId('reescanear')).toBeDisabled();
  });

  it('slskd fora: não consulta e explica', async () => {
    const s = stack();
    montar({
      ...s,
      servicos: s.servicos.map((x) => (x.id === 'slskd' ? { ...x, container: 'exited' as const } : x)),
    });
    await carregada();
    expect(screen.getByText('Ligue o Soulcrate para ver o compartilhamento.')).toBeInTheDocument();
    expect(api.library.sharing).not.toHaveBeenCalled();
    expect(screen.getByTestId('reescanear')).toBeDisabled();
  });

  it('erro do slskd aparece no cartão, sem derrubar a tela', async () => {
    api.library.sharing.mockResolvedValue({ ok: false, erro: criarErro('servico.inacessivel', { servico: 'slskd' }) });
    montar();
    expect(await screen.findByTestId('compartilhamento-erro')).toHaveTextContent(
      'Não consegui ver quantas músicas estão compartilhadas.',
    );
    expect(screen.getByTestId('tabela-biblioteca')).toBeInTheDocument();
  });

  it('Rekordbox ainda não criado: explica, oferece criar e diz como levar para o Rekordbox', async () => {
    montar();
    expect(await screen.findByTestId('rekordbox-situacao')).toHaveTextContent('Ainda não criadas.');
    const cartao = screen.getByTestId('cartao-rekordbox');
    expect(cartao).toHaveTextContent('por gênero (do jeito escolhido em Organizar) e uma por lista baixada');
    expect(screen.getByTestId('gerar-rekordbox')).toHaveTextContent('Criar as playlists');
    expect(screen.queryByTestId('arquivo-rekordbox')).toBeNull();
    // o Rekordbox 7 não tem pasta monitorada: o caminho é o rekordbox xml (Imported Library)
    expect(cartao).toHaveTextContent('rekordbox xml › Imported Library');
    expect(cartao).toHaveTextContent('Importar playlist');
    expect(cartao).not.toHaveTextContent(/monitorad/i);
  });

  it('Rekordbox: criar grava o arquivo e mostra quando, o resumo e o caminho para copiar', async () => {
    api.rekordbox.generate.mockResolvedValue({
      ok: true,
      estado: rekordbox({
        geradoEm: ONTEM_AO_MEIO_DIA,
        resumo: { faixas: 1204, generos: 12, listas: 3, listasComFalha: [] },
      }),
    });
    montar();
    await screen.findByTestId('rekordbox-situacao');
    fireEvent.click(screen.getByTestId('gerar-rekordbox'));
    await waitFor(() => expect(api.rekordbox.generate).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('rekordbox-situacao')).toHaveTextContent(
      'Atualizadas ontem, 12:00. 1.204 faixas em 12 gêneros e 3 listas.',
    );
    expect(screen.getByLabelText('Arquivo para o Rekordbox')).toHaveTextContent(XML_REKORDBOX);
    expect(screen.getByTestId('gerar-rekordbox')).toHaveTextContent('Atualizar agora');
    expect(screen.getByTestId('cartao-rekordbox')).toHaveTextContent('se atualizam sozinhas');
    fireEvent.click(screen.getByTestId('copiar-arquivo-rekordbox'));
    await waitFor(() => expect(api.app.copyText).toHaveBeenCalledWith(XML_REKORDBOX));
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
  });

  it('Rekordbox: um erro aparece no cartão, e Tentar de novo gera outra vez', async () => {
    const erro = criarErro('rekordbox.nao-gravou', { detalhes: XML_REKORDBOX });
    api.rekordbox.generate.mockResolvedValue({ ok: false, erro });
    montar();
    await screen.findByTestId('rekordbox-situacao');
    api.rekordbox.state.mockResolvedValue(rekordbox({ erro }));
    fireEvent.click(screen.getByTestId('gerar-rekordbox'));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não consegui gravar o arquivo para o Rekordbox');
    fireEvent.click(within(alerta).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(api.rekordbox.generate).toHaveBeenCalledTimes(2));
  });

  it('Rekordbox: avisa as listas que ficaram de fora', async () => {
    api.rekordbox.state.mockResolvedValue(
      rekordbox({
        geradoEm: ONTEM_AO_MEIO_DIA,
        resumo: { faixas: 5, generos: 2, listas: 1, listasComFalha: ['techno-pesado.txt'] },
      }),
    );
    montar();
    expect(await screen.findByTestId('rekordbox-listas-com-falha')).toHaveTextContent(
      'Esta lista ficou de fora desta vez: techno-pesado.txt.',
    );
  });

  it('Rekordbox: enquanto gera (também sozinho, pelo evento do main), o botão espera', async () => {
    let ouvinte: (e: MainEvent) => void = () => undefined;
    api.onEvent.mockImplementation((fn: (e: MainEvent) => void) => {
      ouvinte = fn;
      return () => undefined;
    });
    const { qc } = montar();
    const parar = ligarEventos(qc, vi.fn());
    await screen.findByTestId('rekordbox-situacao');
    act(() => ouvinte({ type: 'rekordbox.state', estado: rekordbox({ gerando: true }) }));
    expect(await screen.findByText('Montando as playlists…')).toBeInTheDocument();
    expect(screen.getByTestId('gerar-rekordbox')).toBeDisabled();
    act(() =>
      ouvinte({
        type: 'rekordbox.state',
        estado: rekordbox({
          geradoEm: ONTEM_AO_MEIO_DIA,
          resumo: { faixas: 1, generos: 1, listas: 0, listasComFalha: [] },
        }),
      }),
    );
    expect(await screen.findByText('Atualizadas ontem, 12:00. 1 faixa em 1 gênero.')).toBeInTheDocument();
    expect(screen.getByTestId('gerar-rekordbox')).toBeEnabled();
    parar();
  });
});

// ---------------------------------------------------------------- Remover

function previaDe(faixas: FaixaDaBiblioteca[], token = 'tok-1', filtro = 'x'): ResultadoPreviaRemocao {
  return { ok: true, previa: { filtro, token, faixas } };
}

async function abrirRemover(titulo = 'No Escape') {
  fireEvent.click(screen.getAllByLabelText(`Remover ${titulo}`)[0] as HTMLElement);
  return screen.findByRole('dialog');
}

describe('remover', () => {
  it('abre com o filtro da faixa e lista o que ele pega ANTES de qualquer botão de apagar funcionar', async () => {
    api.library.previewRemove.mockResolvedValue(previaDe([FAIXAS[0] as FaixaDaBiblioteca]));
    montar();
    await carregada();
    const d = await abrirRemover();
    expect(within(d).getByTestId('filtro-remover')).toHaveValue('id:1');
    expect(await within(d).findByTestId('previa-resumo')).toHaveTextContent('1 faixa · 1 arquivo');
    expect(api.library.previewRemove).toHaveBeenCalledWith('id:1');
    expect(within(d).getByTestId('previa-faixa')).toHaveTextContent('Azyr – No Escape');
    expect(within(d).getByTestId('previa-faixa')).toHaveTextContent('music/Hard Techno/Azyr/No Escape.flac');
    expect(within(d).getByText(/sem passar pela Lixeira/)).toBeInTheDocument();
    // o botão só liga depois do "conferi"
    const apagar = within(d).getByTestId('apagar');
    expect(apagar).toBeDisabled();
    expect(api.library.remove).not.toHaveBeenCalled();
  });

  it('com a prévia ainda carregando, o "conferi" e o botão ficam desligados', async () => {
    api.library.previewRemove.mockReturnValue(new Promise(() => undefined));
    montar();
    await carregada();
    const d = await abrirRemover();
    expect(await within(d).findByText('Conferindo o filtro…')).toBeInTheDocument();
    expect(within(d).getByTestId('conferi')).toBeDisabled();
    expect(within(d).getByTestId('apagar')).toBeDisabled();
  });

  it('confere e apaga: chama remove com o filtro e o token da prévia, mostra "saiu da biblioteca" e relê a tabela', async () => {
    api.library.previewRemove.mockResolvedValue(previaDe([FAIXAS[0] as FaixaDaBiblioteca], 'tok-abc'));
    api.library.remove.mockResolvedValue({
      ok: true,
      remocao: { removidas: [{ artista: 'Azyr', titulo: 'No Escape' }] },
    });
    montar();
    await carregada();
    const d = await abrirRemover();
    await within(d).findByTestId('previa-resumo');
    fireEvent.click(within(d).getByTestId('conferi'));
    const apagar = within(d).getByTestId('apagar');
    expect(apagar).toBeEnabled();
    expect(apagar).toHaveTextContent('Apagar 1 faixa');
    const leiturasAntes = api.library.list.mock.calls.length;
    fireEvent.click(apagar);
    expect(await within(d).findByTestId('remocao-feita')).toHaveTextContent('Azyr – No Escape saiu da biblioteca');
    expect(api.library.remove).toHaveBeenCalledWith('id:1', 'tok-abc');
    await waitFor(() => expect(api.library.list.mock.calls.length).toBeGreaterThan(leiturasAntes));
  });

  it('mudar o filtro invalida a prévia e a confirmação: é preciso conferir de novo', async () => {
    api.library.previewRemove
      .mockResolvedValueOnce(previaDe([FAIXAS[0] as FaixaDaBiblioteca], 'tok-1'))
      .mockResolvedValueOnce(previaDe(FAIXAS.slice(0, 2), 'tok-2'));
    montar();
    await carregada();
    const d = await abrirRemover();
    await within(d).findByTestId('previa-resumo');
    fireEvent.click(within(d).getByTestId('conferi'));
    expect(within(d).getByTestId('apagar')).toBeEnabled();
    fireEvent.change(within(d).getByTestId('filtro-remover'), { target: { value: 'artist:Azyr' } });
    // enquanto a nova prévia não chega, nada de apagar
    expect(within(d).getByTestId('apagar')).toBeDisabled();
    await waitFor(() => expect(within(d).getByTestId('previa-resumo')).toHaveTextContent('2 faixas'));
    expect((within(d).getByTestId('conferi') as HTMLInputElement).checked).toBe(false);
    expect(within(d).getByTestId('apagar')).toBeDisabled();
  });

  it('filtro que não pega nada: avisa e não deixa apagar', async () => {
    api.library.previewRemove.mockResolvedValue(previaDe([]));
    montar();
    await carregada();
    const d = await abrirRemover();
    expect(await within(d).findByTestId('previa-nenhuma')).toHaveTextContent('Nada será apagado');
    expect(within(d).getByTestId('conferi')).toBeDisabled();
    expect(within(d).getByTestId('apagar')).toBeDisabled();
  });

  it('filtro recusado mostra o motivo na própria janela', async () => {
    api.library.previewRemove.mockResolvedValue({
      ok: false,
      erro: criarErro('biblioteca.filtro-invalido', { motivo: 'opcao' }),
    });
    montar();
    await carregada();
    const d = await abrirRemover();
    expect(await within(d).findByRole('alert')).toHaveTextContent('começam com "-" são opções do beets');
    expect(within(d).getByTestId('apagar')).toBeDisabled();
  });

  it('muitas faixas: pede para digitar o número, e só então libera', async () => {
    const muitas = Array.from({ length: 30 }, (_, i) => faixa(100 + i, { titulo: `Faixa ${i}` }));
    api.library.previewRemove.mockResolvedValue(previaDe(muitas, 'tok-muitas'));
    montar();
    await carregada();
    const d = await abrirRemover();
    expect(await within(d).findByTestId('remocao-em-massa')).toHaveTextContent('Atenção: este filtro pega 30 faixas');
    // só 50 aparecem na lista; aqui são 30, todas
    expect(within(d).getAllByTestId('previa-faixa')).toHaveLength(30);
    fireEvent.click(within(d).getByTestId('conferi'));
    expect(within(d).getByTestId('apagar')).toBeDisabled();
    fireEvent.change(within(d).getByTestId('digitar-numero'), { target: { value: '29' } });
    expect(within(d).getByTestId('apagar')).toBeDisabled();
    fireEvent.change(within(d).getByTestId('digitar-numero'), { target: { value: '30' } });
    expect(within(d).getByTestId('apagar')).toBeEnabled();
    expect(within(d).getByTestId('apagar')).toHaveTextContent('Apagar 30 faixas');
  });

  it('a lista da prévia corta em 50 e diz quantas faltam', async () => {
    const muitas = Array.from({ length: 60 }, (_, i) => faixa(200 + i, { titulo: `F ${i}` }));
    api.library.previewRemove.mockResolvedValue(previaDe(muitas));
    montar();
    await carregada();
    const d = await abrirRemover();
    await within(d).findByTestId('previa-resumo');
    expect(within(d).getAllByTestId('previa-faixa')).toHaveLength(50);
    expect(within(d).getByText('e mais 10 faixas')).toBeInTheDocument();
  });

  it('a biblioteca mudou entre a prévia e a remoção: mostra o aviso, nada some e confere de novo', async () => {
    api.library.previewRemove
      .mockResolvedValueOnce(previaDe([FAIXAS[0] as FaixaDaBiblioteca], 'tok-1'))
      .mockResolvedValueOnce(previaDe([], 'tok-2'));
    api.library.remove.mockResolvedValue({ ok: false, erro: criarErro('biblioteca.mudou') });
    montar();
    await carregada();
    const d = await abrirRemover();
    await within(d).findByTestId('previa-resumo');
    fireEvent.click(within(d).getByTestId('conferi'));
    fireEvent.click(within(d).getByTestId('apagar'));
    expect(await within(d).findByText('A biblioteca mudou desde a pré-visualização')).toBeInTheDocument();
    // a prévia foi refeita sozinha e o botão voltou a exigir a confirmação
    await waitFor(() => expect(api.library.previewRemove).toHaveBeenCalledTimes(2));
    expect(within(d).getByTestId('apagar')).toBeDisabled();
    expect(within(d).queryByTestId('remocao-feita')).toBeNull();
  });

  it('lote rodando: a prévia já avisa', async () => {
    api.library.previewRemove.mockResolvedValue({ ok: false, erro: criarErro('biblioteca.ocupada') });
    montar();
    await carregada();
    const d = await abrirRemover();
    expect(await within(d).findByRole('alert')).toHaveTextContent('Há um lote rodando');
  });

  it('depois de remover uma faixa, "Nova lista com esta faixa" cria a lista com a linha e abre o editor', async () => {
    api.library.previewRemove.mockResolvedValue(previaDe([FAIXAS[0] as FaixaDaBiblioteca]));
    api.library.remove.mockResolvedValue({
      ok: true,
      remocao: { removidas: [{ artista: 'Azyr', titulo: 'No Escape' }] },
    });
    api.lists.create.mockResolvedValue({ nome: 'lista-2026-10-08.txt', tipo: 'txt', modificadaEm: 1, bytes: 0 });
    api.lists.read.mockResolvedValue({
      nome: 'lista-2026-10-08.txt',
      tipo: 'txt',
      modificadaEm: 1,
      bytes: 0,
      texto: '',
      somenteLeitura: false,
    });
    api.lists.save.mockResolvedValue({ nome: 'lista-2026-10-08.txt', tipo: 'txt', modificadaEm: 2, bytes: 22 });
    api.lists.listRecent.mockResolvedValue([]);
    montar();
    await carregada();
    const d = await abrirRemover();
    await within(d).findByTestId('previa-resumo');
    fireEvent.click(within(d).getByTestId('conferi'));
    fireEvent.click(within(d).getByTestId('apagar'));
    await within(d).findByTestId('remocao-feita');
    fireEvent.click(within(d).getByTestId('nova-lista'));
    expect(await screen.findByTestId('local')).toHaveTextContent('/lista');
    expect(api.lists.create).toHaveBeenCalledWith('vazia');
    expect(api.lists.save).toHaveBeenCalledWith('lista-2026-10-08.txt', 'Azyr - No Escape');
  });

  it('cancelar fecha sem apagar nada', async () => {
    api.library.previewRemove.mockResolvedValue(previaDe([FAIXAS[0] as FaixaDaBiblioteca]));
    montar();
    await carregada();
    const d = await abrirRemover();
    await within(d).findByTestId('previa-resumo');
    fireEvent.click(within(d).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.library.remove).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- Manutenção

function previaManutencao(
  extra: Partial<Extract<ResultadoPreviaManutencao, { ok: true }>['previa']>,
): ResultadoPreviaManutencao {
  return {
    ok: true,
    previa: {
      tarefa: 'update',
      token: 'tok-m',
      afetadas: 0,
      linhas: [],
      totalDeLinhas: 0,
      esquecidas: 0,
      mudancas: [],
      ...extra,
    },
  };
}

const tarefa = (id: string) => document.querySelector(`[data-tarefa="${id}"]`) as HTMLElement;

describe('manutenção', () => {
  it('os quatro botões do protótipo, com o texto de cada um', async () => {
    montar();
    await carregada();
    const card = screen.getByTestId('cartao-manutencao');
    for (const t of [
      'Calcular tom e BPM que faltam',
      'Organizar o que ficou em downloads',
      'Atualizar depois de mexer nos arquivos',
      'Reorganizar as pastas',
    ]) {
      expect(within(card).getByText(t)).toBeInTheDocument();
    }
    expect(within(card).getByText('1 pasta esperando desde ontem, 12:00.')).toBeInTheDocument();
  });

  it('update: mostra o que o beets faria; confirma só com o token da prévia', async () => {
    api.library.previewMaintenance.mockResolvedValue(
      previaManutencao({ afetadas: 2, esquecidas: 1, linhas: ['Azyr -  - No Escape', '  deleted'], totalDeLinhas: 2 }),
    );
    api.library.maintenance.mockResolvedValue({ ok: true, id: 'op-1', tarefa: 'update' });
    montar();
    await carregada();
    fireEvent.click(tarefa('update'));
    const d = await screen.findByTestId('dialogo-manutencao');
    expect(
      await within(d).findByText(/1 faixa será esquecida \(o arquivo não existe mais\) · 1 faixa terá as tags relidas/),
    ).toBeInTheDocument();
    expect(within(d).getByTestId('previa-manutencao')).toHaveTextContent('Azyr - - No Escape');
    expect(api.library.previewMaintenance).toHaveBeenCalledWith('update');
    expect(api.library.maintenance).not.toHaveBeenCalled();
    fireEvent.click(within(d).getByTestId('comecar-manutencao'));
    await waitFor(() => expect(api.library.maintenance).toHaveBeenCalledWith('update', 'tok-m'));
  });

  it('update sem nada a fazer: o botão de confirmar não liga', async () => {
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ afetadas: 0 }));
    montar();
    await carregada();
    fireEvent.click(tarefa('update'));
    const d = await screen.findByTestId('dialogo-manutencao');
    expect(await within(d).findByText('O banco e o disco estão iguais: não há o que sincronizar.')).toBeInTheDocument();
    expect(within(d).getByTestId('comecar-manutencao')).toBeDisabled();
  });

  it('enquanto a prévia não chega, não dá para confirmar update', async () => {
    api.library.previewMaintenance.mockReturnValue(new Promise(() => undefined));
    montar();
    await carregada();
    fireEvent.click(tarefa('update'));
    const d = await screen.findByTestId('dialogo-manutencao');
    expect(await within(d).findByTestId('conferindo')).toBeInTheDocument();
    expect(within(d).getByTestId('comecar-manutencao')).toBeDisabled();
  });

  it('acompanha a saída ao vivo e mostra "Concluído"; fechar depois do fim limpa o andamento', async () => {
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ tarefa: 'tomEBpm', token: null }));
    api.library.maintenance.mockResolvedValue({ ok: true, id: 'op-9', tarefa: 'tomEBpm' });
    montar();
    await carregada();
    fireEvent.click(tarefa('tomEBpm'));
    const d = await screen.findByTestId('dialogo-manutencao');
    expect(within(d).getByText(/Hoje há 2 faixas sem BPM e 2 sem tom/)).toBeInTheDocument();
    fireEvent.click(within(d).getByTestId('comecar-manutencao'));
    await waitFor(() => expect(api.library.maintenance).toHaveBeenCalledWith('tomEBpm', null));
    act(() => {
      useManutencao.getState().aoEvento({ type: 'library.start', id: 'op-9', tarefa: 'tomEBpm' });
      useManutencao.getState().aoEvento({ type: 'library.log', id: 'op-9', linha: '$ beet keyfinder' });
      useManutencao.getState().aoEvento({ type: 'library.log', id: 'op-9', linha: 'keyfinder: found key Am' });
    });
    const andamento = await screen.findByTestId('manutencao-andamento');
    expect(andamento).toHaveAttribute('data-fim', 'nao');
    expect(within(andamento).getByTestId('saida-manutencao')).toHaveTextContent('keyfinder: found key Am');
    expect(within(andamento).getByText('Rodando')).toBeInTheDocument();
    act(() => useManutencao.getState().aoEvento({ type: 'library.end', id: 'op-9', tarefa: 'tomEBpm', ok: true }));
    await waitFor(() => expect(screen.getByTestId('manutencao-andamento')).toHaveAttribute('data-fim', 'sim'));
    expect(screen.getByText('Concluído')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByTestId('dialogo-manutencao')).toBeNull());
    expect(useManutencao.getState().operacao).toBeNull();
  });

  it('terminou com erro: mostra o cartão do erro com a saída do beets', async () => {
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ tarefa: 'tomEBpm', token: null }));
    api.library.maintenance.mockResolvedValue({ ok: true, id: 'op-2', tarefa: 'tomEBpm' });
    montar();
    await carregada();
    fireEvent.click(tarefa('tomEBpm'));
    const d = await screen.findByTestId('dialogo-manutencao');
    fireEvent.click(within(d).getByTestId('comecar-manutencao'));
    await screen.findByTestId('manutencao-andamento');
    act(() => {
      useManutencao.getState().aoEvento({ type: 'library.start', id: 'op-2', tarefa: 'tomEBpm' });
      useManutencao.getState().aoEvento({
        type: 'library.end',
        id: 'op-2',
        tarefa: 'tomEBpm',
        ok: false,
        error: criarErro('biblioteca.falhou', { tarefa: 'recalcular o tom e o BPM', detalhes: 'keyfinder: erro' }),
      });
    });
    const cartao = await within(screen.getByTestId('dialogo-manutencao')).findByRole('alert');
    expect(cartao).toHaveTextContent('Não consegui recalcular o tom e o BPM');
    expect(cartao).toHaveTextContent('keyfinder: erro');
  });

  it('com um lote rodando, o erro aparece na própria conferência', async () => {
    api.library.previewMaintenance.mockResolvedValue({ ok: false, erro: criarErro('biblioteca.ocupada') });
    montar();
    await carregada();
    fireEvent.click(tarefa('update'));
    const d = await screen.findByTestId('dialogo-manutencao');
    expect(await within(d).findByRole('alert')).toHaveTextContent('Há um lote rodando');
    expect(within(d).getByTestId('comecar-manutencao')).toBeDisabled();
  });

  it('importar o que sobrou: lista o que está parado e começa sem token', async () => {
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ tarefa: 'importLeftovers', token: null }));
    api.library.maintenance.mockResolvedValue({ ok: true, id: 'op-3', tarefa: 'importLeftovers' });
    montar();
    await carregada();
    fireEvent.click(tarefa('importLeftovers'));
    const d = await screen.findByTestId('dialogo-manutencao');
    expect(within(d).getByTestId('parados-lista')).toHaveTextContent('downloads/f_hard');
    expect(within(d).getByTestId('parados-lista')).toHaveTextContent('1 arquivo: Vengeance Of The Masked.mp3');
    fireEvent.click(within(d).getByTestId('comecar-manutencao'));
    await waitFor(() => expect(api.library.maintenance).toHaveBeenCalledWith('importLeftovers', null));
  });

  it('sem nada parado, importar não liga', async () => {
    api.library.list.mockResolvedValue(lerOk(leitura({ parados: [] })));
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ tarefa: 'importLeftovers', token: null }));
    montar();
    await carregada();
    fireEvent.click(tarefa('importLeftovers'));
    const d = await screen.findByTestId('dialogo-manutencao');
    expect(within(d).getByText('Nada parado em downloads/: o beets importou tudo.')).toBeInTheDocument();
    expect(within(d).getByTestId('comecar-manutencao')).toBeDisabled();
  });

  it('com uma tarefa rodando, as outras ficam desligadas e "Ver andamento" reabre a que roda', async () => {
    useManutencao.setState({
      operacao: { id: 'op-5', tarefa: 'tomEBpm', linhas: ['$ beet keyfinder'], terminou: false, erro: null },
    });
    montar();
    await carregada();
    expect(tarefa('update')).toBeDisabled();
    expect(tarefa('move')).toBeDisabled();
    expect(tarefa('importLeftovers')).toBeDisabled();
    expect(tarefa('tomEBpm')).toBeEnabled();
    fireEvent.click(screen.getByTestId('ver-andamento'));
    const andamento = await screen.findByTestId('manutencao-andamento');
    expect(andamento).toHaveAttribute('data-fim', 'nao');
    expect(within(andamento).getByTestId('saida-manutencao')).toHaveTextContent('$ beet keyfinder');
    // reabrir não pede conferência nenhuma: a tarefa já está rodando
    expect(api.library.previewMaintenance).not.toHaveBeenCalled();
  });

  it('tomEBpm quando tudo já tem tom e BPM: não há o que calcular', async () => {
    api.library.list.mockResolvedValue(lerOk(leitura({ faixas: [faixa(1)], parados: [] })));
    montar();
    await carregada();
    fireEvent.click(tarefa('tomEBpm'));
    const d = await screen.findByTestId('dialogo-manutencao');
    expect(within(d).getByText('Todas as faixas já têm tom e BPM: não há o que calcular.')).toBeInTheDocument();
    expect(within(d).getByTestId('comecar-manutencao')).toBeDisabled();
  });
});

// ---------------------------------------------------------------- Eventos do main

describe('eventos do main', () => {
  function ligar() {
    let ouvinte: (e: MainEvent) => void = () => undefined;
    api.onEvent.mockImplementation((fn: (e: MainEvent) => void) => {
      ouvinte = fn;
      return () => undefined;
    });
    const qc = new QueryClient();
    const invalida = vi.spyOn(qc, 'invalidateQueries');
    const parar = ligarEventos(qc, vi.fn());
    return { enviar: (e: MainEvent) => act(() => ouvinte(e)), invalida, parar };
  }

  it('library.start, log e end alimentam o andamento; o fim manda reler a biblioteca', () => {
    const { enviar, invalida, parar } = ligar();
    enviar({ type: 'library.start', id: 'a', tarefa: 'update' });
    enviar({ type: 'library.log', id: 'a', linha: 'primeira' });
    enviar({ type: 'library.log', id: 'outra', linha: 'de outra operação' });
    expect(useManutencao.getState().operacao).toMatchObject({
      id: 'a',
      tarefa: 'update',
      linhas: ['primeira'],
      terminou: false,
    });
    expect(invalida).not.toHaveBeenCalled();
    enviar({ type: 'library.end', id: 'a', tarefa: 'update', ok: false, error: criarErro('biblioteca.falhou') });
    expect(useManutencao.getState().operacao).toMatchObject({ terminou: true, erro: { codigo: 'biblioteca.falhou' } });
    expect(invalida).toHaveBeenCalledWith({ queryKey: ['biblioteca'] });
    parar();
  });

  it('um lote que termina manda reler a biblioteca (ele importou faixas)', () => {
    const { enviar, invalida, parar } = ligar();
    const fim = lerLinhaEvento(
      '{"v":1,"t":"2026-10-07T15:48:35.767-03:00","type":"run.end","reason":"completed","exitCode":0,"message":"","summary":{},"files":{}}',
    );
    if (!fim) throw new Error('evento de teste inválido');
    enviar({ type: 'batch.events', runId: '20261007-154809', desde: 0, eventos: [fim] });
    expect(invalida).toHaveBeenCalledWith({ queryKey: ['biblioteca'] });
    parar();
  });

  it('reconectar: a tarefa que já roda no main volta ao cartão Manutenção', async () => {
    api.library.running.mockResolvedValue({ id: 'op-7', tarefa: 'move' });
    await useManutencao.getState().reconectar();
    expect(useManutencao.getState().operacao).toMatchObject({ id: 'op-7', tarefa: 'move', terminou: false });
    // e não atropela uma operação que a tela já conhece
    api.library.running.mockResolvedValue({ id: 'op-8', tarefa: 'update' });
    await useManutencao.getState().reconectar();
    expect(useManutencao.getState().operacao?.id).toBe('op-7');
  });
});

// ---------------------------------------------------------------- Organização (disco e Rekordbox)

describe('organização no disco e no Rekordbox', () => {
  beforeEach(() => {
    painelInicial = 'organizacao';
  });

  const caixa = (alvo: string, nivel: 'subgenero' | 'artista') =>
    document.querySelector(`[data-alvo="${alvo}"] [data-nivel="${nivel}"] input`) as HTMLInputElement;
  const exemploDe = (alvo: string) => screen.getByTestId(`organizacao-exemplo-${alvo}`);
  const estadoOrg = (extra: object = {}) => ({
    disco: ARTISTA,
    rekordbox: ARTISTA,
    configAtende: true,
    configAtendeSubgenero: true,
    contaBeatport: true,
    ...extra,
  });
  const cartaoPronto = async () => {
    await carregada();
    return screen.findByTestId('cartao-organizacao');
  };

  it('duas escolhas independentes, cada uma com as caixas Subgênero e Artista marcadas como estão gravadas', async () => {
    api.library.organization.mockResolvedValue(estadoOrg({ rekordbox: SO_GENERO, disco: COM_SUBGENERO }));
    montar();
    const card = await cartaoPronto();
    expect(within(card).getByRole('group', { name: 'No disco' })).toBeInTheDocument();
    expect(within(card).getByRole('group', { name: 'No Rekordbox' })).toBeInTheDocument();
    await waitFor(() => expect(caixa('disco', 'subgenero')).toBeChecked());
    expect(caixa('disco', 'artista')).toBeChecked();
    expect(caixa('rekordbox', 'subgenero')).not.toBeChecked();
    expect(caixa('rekordbox', 'artista')).not.toBeChecked();
    expect(screen.queryByTestId('organizacao-reorganizar')).toBeNull();
    expect(screen.queryByTestId('organizacao-config-antigo')).toBeNull();
  });

  it.each([
    [SO_GENERO, 'Techno / Azyr - No Escape', 'Gêneros › Techno'],
    [ARTISTA, 'Techno / Azyr / No Escape', 'Gêneros › Techno › Azyr'],
    [SUBGENERO, 'Techno / Peak Time / Azyr - No Escape', 'Gêneros › Techno › Peak Time'],
    [COM_SUBGENERO, 'Techno / Peak Time / Azyr / No Escape', 'Gêneros › Techno › Peak Time › Azyr'],
  ])('o exemplo ao vivo de cada combinação, nos dois destinos (%j)', async (niveis, noDisco, noRekordbox) => {
    api.library.organization.mockResolvedValue(estadoOrg({ disco: niveis, rekordbox: niveis }));
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('disco', 'artista').checked).toBe(niveis.artista));
    expect(exemploDe('disco')).toHaveTextContent(noDisco);
    expect(exemploDe('rekordbox')).toHaveTextContent(noRekordbox);
  });

  it('o exemplo acompanha a caixa na hora, antes de a gravação responder', async () => {
    api.library.setOrganization.mockReturnValue(new Promise(() => undefined));
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('rekordbox', 'artista')).toBeChecked());
    fireEvent.click(caixa('rekordbox', 'artista'));
    await waitFor(() => expect(exemploDe('rekordbox')).toHaveTextContent(/Gêneros › Techno$/));
    expect(exemploDe('disco')).toHaveTextContent('Techno / Azyr / No Escape');
  });

  it('no Modo DJ, o exemplo diz o nome da combinação', async () => {
    api.app.getSettings.mockResolvedValue({ ...SETTINGS, modo: 'dj' });
    api.library.organization.mockResolvedValue(estadoOrg({ disco: COM_SUBGENERO }));
    montar();
    await cartaoPronto();
    await waitFor(() => expect(exemploDe('disco')).toHaveTextContent('Gênero / Subgênero / Artista'));
    expect(screen.queryByTestId('organizacao-chaves-disco')).toBeNull();
  });

  it('desmarcar o artista no disco grava só o disco, avisa do Rekordbox e oferece reorganizar pelo fluxo de sempre', async () => {
    api.library.setOrganization.mockResolvedValue({ ok: true, estado: estadoOrg({ disco: SO_GENERO }) });
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ tarefa: 'move', afetadas: 5 }));
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('disco', 'artista')).toBeChecked());
    fireEvent.click(caixa('disco', 'artista'));
    await waitFor(() => expect(api.library.setOrganization).toHaveBeenCalledWith('disco', SO_GENERO));
    const card = screen.getByTestId('cartao-organizacao');
    expect(await within(card).findByText(/Guardado\. Vale para as próximas músicas/)).toBeInTheDocument();
    expect(within(card).getByText(/não encontradas até você apontar o lugar novo/)).toBeInTheDocument();
    expect(caixa('disco', 'artista')).not.toBeChecked();
    expect(caixa('rekordbox', 'artista')).toBeChecked();
    // reorganizar abre o fluxo de classificar: nada se move sem a revisão e a confirmação
    fireEvent.click(screen.getByTestId('organizacao-reorganizar'));
    expect(await screen.findByTestId('fluxo-inicio')).toBeInTheDocument();
    expect(api.library.maintenance).not.toHaveBeenCalled();
  });

  it('desmarcar o artista no Rekordbox grava só o Rekordbox, sem oferecer reorganizar o disco', async () => {
    api.library.setOrganization.mockResolvedValue({ ok: true, estado: estadoOrg({ rekordbox: SO_GENERO }) });
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('rekordbox', 'artista')).toBeChecked());
    fireEvent.click(caixa('rekordbox', 'artista'));
    await waitFor(() => expect(api.library.setOrganization).toHaveBeenCalledWith('rekordbox', SO_GENERO));
    const card = screen.getByTestId('cartao-organizacao');
    expect(await within(card).findByText(/importe a pasta Soulcrate de novo no Rekordbox/)).toBeInTheDocument();
    expect(caixa('rekordbox', 'artista')).not.toBeChecked();
    expect(caixa('disco', 'artista')).toBeChecked();
    expect(screen.queryByTestId('organizacao-reorganizar')).toBeNull();
  });

  it('com conta do Beatport, marcar Subgênero grava direto, sem painel', async () => {
    api.library.setOrganization.mockResolvedValue({ ok: true, estado: estadoOrg({ disco: COM_SUBGENERO }) });
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('disco', 'subgenero')).not.toBeChecked());
    fireEvent.click(caixa('disco', 'subgenero'));
    await waitFor(() => expect(api.library.setOrganization).toHaveBeenCalledWith('disco', COM_SUBGENERO));
    expect(screen.queryByTestId('organizacao-sem-conta')).toBeNull();
  });

  it('sem conta, marcar Subgênero mostra o painel e só grava em "Continuar sem conta"', async () => {
    api.library.organization.mockResolvedValue(estadoOrg({ contaBeatport: false }));
    api.library.setOrganization.mockResolvedValue({
      ok: true,
      estado: estadoOrg({ contaBeatport: false, rekordbox: COM_SUBGENERO }),
    });
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('rekordbox', 'subgenero')).not.toBeChecked());
    fireEvent.click(caixa('rekordbox', 'subgenero'));
    const painel = await screen.findByTestId('organizacao-sem-conta');
    expect(painel).toHaveTextContent('O subgênero funciona melhor com a conta do Beatport');
    expect(within(painel).getByRole('button', { name: 'Conectar conta' })).toBeInTheDocument();
    expect(api.library.setOrganization).not.toHaveBeenCalled();
    // com o painel aberto, as caixas ficam travadas
    expect(caixa('disco', 'artista')).toBeDisabled();
    fireEvent.click(within(painel).getByTestId('organizacao-continuar-sem-conta'));
    await waitFor(() => expect(api.library.setOrganization).toHaveBeenCalledWith('rekordbox', COM_SUBGENERO));
    await waitFor(() => expect(screen.queryByTestId('organizacao-sem-conta')).toBeNull());
    expect(caixa('rekordbox', 'subgenero')).toBeChecked();
  });

  it('sem conta, "Conectar conta" leva às Configurações e não grava nada', async () => {
    api.library.organization.mockResolvedValue(estadoOrg({ contaBeatport: false }));
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('disco', 'subgenero')).not.toBeChecked());
    fireEvent.click(caixa('disco', 'subgenero'));
    const painel = await screen.findByTestId('organizacao-sem-conta');
    fireEvent.click(within(painel).getByRole('button', { name: 'Conectar conta' }));
    expect(await screen.findByTestId('local-configuracoes')).toHaveTextContent('/configuracoes?secao=beatport');
    expect(api.library.setOrganization).not.toHaveBeenCalled();
  });

  it('desmarcar o subgênero não pede conta', async () => {
    api.library.organization.mockResolvedValue(estadoOrg({ contaBeatport: false, disco: COM_SUBGENERO }));
    api.library.setOrganization.mockResolvedValue({ ok: true, estado: estadoOrg({ contaBeatport: false }) });
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('disco', 'subgenero')).toBeChecked());
    fireEvent.click(caixa('disco', 'subgenero'));
    await waitFor(() => expect(api.library.setOrganization).toHaveBeenCalledWith('disco', ARTISTA));
    expect(screen.queryByTestId('organizacao-sem-conta')).toBeNull();
  });

  describe('o aviso de novidade', () => {
    beforeEach(() => {
      api.app.getSettings.mockResolvedValue({ ...SETTINGS, avisoSubgeneroDispensado: false });
      api.library.setOrganization.mockResolvedValue({ ok: true, estado: estadoOrg({ disco: SO_GENERO }) });
    });

    it('aparece enquanto não foi dispensado e some em "Entendi", gravando a preferência', async () => {
      montar();
      await cartaoPronto();
      const aviso = await screen.findByTestId('organizacao-novidade');
      expect(aviso).toHaveTextContent('Novidade: subgênero');
      fireEvent.click(within(aviso).getByRole('button', { name: 'Entendi' }));
      await waitFor(() => expect(api.app.setSettings).toHaveBeenCalledWith({ avisoSubgeneroDispensado: true }));
      await waitFor(() => expect(screen.queryByTestId('organizacao-novidade')).toBeNull());
    });

    it('mexer numa caixa também o dispensa', async () => {
      montar();
      await cartaoPronto();
      await screen.findByTestId('organizacao-novidade');
      await waitFor(() => expect(caixa('disco', 'artista')).toBeChecked());
      fireEvent.click(caixa('disco', 'artista'));
      await waitFor(() => expect(api.app.setSettings).toHaveBeenCalledWith({ avisoSubgeneroDispensado: true }));
      await waitFor(() => expect(screen.queryByTestId('organizacao-novidade')).toBeNull());
    });

    it('já dispensado, nem aparece', async () => {
      api.app.getSettings.mockResolvedValue({ ...SETTINGS, avisoSubgeneroDispensado: true });
      montar();
      await cartaoPronto();
      await waitFor(() => expect(caixa('disco', 'artista')).toBeChecked());
      expect(screen.queryByTestId('organizacao-novidade')).toBeNull();
      expect(api.app.setSettings).not.toHaveBeenCalled();
    });
  });

  it('não conseguiu gravar: o erro do catálogo, a escolha volta e tentar de novo repete o mesmo pedido', async () => {
    api.library.setOrganization.mockResolvedValue({ ok: false, erro: criarErro('organizacao.nao-gravou') });
    montar();
    await cartaoPronto();
    await waitFor(() => expect(caixa('rekordbox', 'artista')).toBeChecked());
    fireEvent.click(caixa('rekordbox', 'artista'));
    const card = screen.getByTestId('cartao-organizacao');
    expect(await within(card).findByText('Não consegui guardar a organização das pastas')).toBeInTheDocument();
    expect(caixa('rekordbox', 'artista')).toBeChecked();
    fireEvent.click(within(card).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(api.library.setOrganization).toHaveBeenCalledTimes(2));
    expect(api.library.setOrganization).toHaveBeenLastCalledWith('rekordbox', SO_GENERO);
  });

  it('config.yaml editado que não usa a escolha do disco: avisa que o beets continua no jeito antigo', async () => {
    api.library.organization.mockResolvedValue(estadoOrg({ configAtende: false }));
    montar();
    await carregada();
    expect(await screen.findByTestId('organizacao-config-antigo')).toHaveTextContent('config.yaml.novo');
  });

  it('config.yaml sem o nível de subgênero: avisa só quando o disco o usa', async () => {
    api.library.organization.mockResolvedValue(estadoOrg({ configAtendeSubgenero: false }));
    montar();
    await carregada();
    await waitFor(() => expect(caixa('disco', 'artista')).toBeChecked());
    expect(screen.queryByTestId('organizacao-config-sem-subgenero')).toBeNull();
    cleanup();
    api.library.organization.mockResolvedValue(estadoOrg({ configAtendeSubgenero: false, disco: COM_SUBGENERO }));
    montar();
    await carregada();
    expect(await screen.findByTestId('organizacao-config-sem-subgenero')).toHaveTextContent('config.yaml.novo');
  });

  it('com uma tarefa de Cuidar da biblioteca rodando, só as caixas do disco ficam travadas', async () => {
    useManutencao.setState({ operacao: { id: 'op', tarefa: 'move', linhas: [], terminou: false, erro: null } });
    montar();
    await carregada();
    await waitFor(() => expect(caixa('disco', 'artista')).toBeDisabled());
    expect(caixa('disco', 'subgenero')).toBeDisabled();
    expect(caixa('rekordbox', 'artista')).not.toBeDisabled();
  });

  describe('a conta do Beatport e a classificação', () => {
    const lerCom = (faixas: FaixaDaBiblioteca[]) => api.library.list.mockResolvedValue(lerOk(leitura({ faixas })));

    it('com conta: diz que está conectada, estima o tempo e o botão abre a tarefa Classificar', async () => {
      lerCom([faixa(1), faixa(2), faixa(3, { origem: 'tag', classificado: 'Techno', subgenero: 'Peak Time' })]);
      montar();
      await cartaoPronto();
      const conta = await screen.findByTestId('organizacao-conta');
      expect(conta).toHaveTextContent('Conta Beatport conectada');
      expect(within(conta).queryByRole('button', { name: 'Conta Beatport nas Configurações' })).toBeNull();
      expect(await screen.findByTestId('organizacao-estimativa')).toHaveTextContent(
        '2 músicas ainda não foram classificadas: até cerca de 1 min com o Beatport',
      );
      fireEvent.click(screen.getByTestId('organizacao-classificar'));
      const d = await screen.findByTestId('dialogo-manutencao');
      expect(within(d).getByText('Classificar e reorganizar')).toBeInTheDocument();
      expect(
        within(d).getByText(/2 músicas ainda não foram classificadas.*O Beatport só é consultado/),
      ).toBeInTheDocument();
      expect(within(d).getByTestId('comecar-manutencao')).toBeEnabled();
      expect(api.library.maintenance).not.toHaveBeenCalled();
    });

    it('sem conta: diz de onde vem o gênero e leva às Configurações', async () => {
      api.library.organization.mockResolvedValue(estadoOrg({ contaBeatport: false }));
      montar();
      await cartaoPronto();
      const conta = await screen.findByTestId('organizacao-conta');
      expect(conta).toHaveTextContent(
        'Sem conta do Beatport: o gênero e o subgênero vêm só do que está gravado em cada música.',
      );
      expect(within(conta).getByRole('button', { name: 'Conta Beatport nas Configurações' })).toBeInTheDocument();
    });

    it('sem conta também classifica: as escolhas do DJ e as tags bastam', async () => {
      api.library.organization.mockResolvedValue(estadoOrg({ contaBeatport: false }));
      montar();
      await cartaoPronto();
      expect(await screen.findByTestId('organizacao-estimativa')).toHaveTextContent('sem o Beatport');
      fireEvent.click(screen.getByTestId('organizacao-classificar'));
      const d = await screen.findByTestId('dialogo-manutencao');
      expect(
        within(d).getByText(/5 músicas ainda não foram classificadas.*Sem a conta do Beatport/),
      ).toBeInTheDocument();
    });

    it('tudo classificado: a estimativa diz que não falta nada', async () => {
      lerCom([faixa(1, { origem: 'tag' }), faixa(2, { origem: 'nenhuma' })]);
      montar();
      await cartaoPronto();
      expect(await screen.findByTestId('organizacao-estimativa')).toHaveTextContent(
        'Todas as músicas já foram classificadas.',
      );
    });

    it('antes de ligar o subgênero, conta quantas músicas ficariam direto na pasta do gênero', async () => {
      lerCom([faixa(1), faixa(2, { origem: 'tag', subgenero: 'Peak Time' }), faixa(3, { origem: 'tag' })]);
      montar();
      await cartaoPronto();
      expect(await screen.findByTestId('organizacao-ficariam-sem')).toHaveTextContent(
        'Hoje, 2 de 3 músicas não têm subgênero conhecido: ficariam direto na pasta do gênero.',
      );
    });

    it('com uma tarefa rodando, o botão de classificar fica travado', async () => {
      useManutencao.setState({ operacao: { id: 'op', tarefa: 'update', linhas: [], terminou: false, erro: null } });
      montar();
      await cartaoPronto();
      await waitFor(() => expect(screen.getByTestId('organizacao-classificar')).toBeDisabled());
    });
  });
});

describe('classificar e reorganizar, num fluxo só (ADR 0008)', () => {
  const MUDANCAS = [
    { id: 1, para: 'Techno/Bounce/Azyr/No Escape.flac' },
    { id: 3, para: 'Hard Techno/Schranz/Charlie Sparks/Tatakai.mp3' },
  ];
  const evento = (e: MainEvent) => act(() => useManutencao.getState().aoEvento(e));

  beforeEach(() => {
    painelInicial = 'organizacao';
    api.library.list.mockResolvedValue(
      lerOk(
        leitura({
          faixas: FAIXAS.map((f) =>
            f.id === 1 ? { ...f, classificado: 'Techno', subgenero: 'Bounce', origem: 'tag' as const } : f,
          ),
        }),
      ),
    );
    api.library.previewMaintenance.mockResolvedValue(
      previaManutencao({ tarefa: 'move', afetadas: 2, mudancas: MUDANCAS }),
    );
    api.library.maintenance.mockImplementation((t: string) =>
      Promise.resolve({ ok: true, id: t === 'move' ? 'op-m' : 'op-c', tarefa: t }),
    );
  });

  async function abrir(): Promise<HTMLElement> {
    montar();
    await carregada();
    fireEvent.click(await screen.findByTestId('organizacao-classificar'));
    return screen.findByTestId('dialogo-manutencao');
  }

  it('classificar → revisar → confirmar: o andamento, o que mudaria com a origem e só então o move com o token', async () => {
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('comecar-manutencao'));
    await waitFor(() => expect(api.library.maintenance).toHaveBeenCalledWith('classificar', null));
    await screen.findByTestId('manutencao-andamento');
    evento({ type: 'library.start', id: 'op-c', tarefa: 'classificar' });
    evento({ type: 'library.log', id: 'op-c', linha: 'soulcrate-beatport: 3/5 Techno / Peak Time' });
    expect(await screen.findByTestId('andamento-classificacao')).toHaveTextContent('3 de 5 classificadas');
    expect(api.library.previewMaintenance).not.toHaveBeenCalled();
    evento({ type: 'library.end', id: 'op-c', tarefa: 'classificar', ok: true });

    const lista = await screen.findByTestId('mudancas');
    expect(api.library.previewMaintenance).toHaveBeenCalledWith('move');
    expect(within(d).getByText('2 arquivos mudariam de lugar')).toBeInTheDocument();
    expect(lista).toHaveTextContent('de Hard Techno/Azyr/No Escape.flac');
    expect(lista).toHaveTextContent('para Techno/Bounce/Azyr/No Escape.flac');
    expect(lista).toHaveTextContent('Techno / Bounce · Tag');
    expect(api.library.maintenance).toHaveBeenCalledTimes(1);

    fireEvent.click(within(d).getByRole('button', { name: 'Mover 2 arquivos' }));
    await waitFor(() => expect(api.library.maintenance).toHaveBeenLastCalledWith('move', 'tok-m'));
    evento({ type: 'library.start', id: 'op-m', tarefa: 'move' });
    evento({ type: 'library.end', id: 'op-m', tarefa: 'move', ok: true });
    await waitFor(() => expect(screen.getByTestId('manutencao-andamento')).toHaveAttribute('data-fim', 'sim'));
    expect(screen.getByText('Movendo para as pastas novas')).toBeInTheDocument();
  });

  it('cancelar a revisão não move nada', async () => {
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('so-revisar'));
    await screen.findByTestId('mudancas');
    fireEvent.click(within(d).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByTestId('dialogo-manutencao')).toBeNull());
    expect(api.library.maintenance).not.toHaveBeenCalled();
  });

  it('corrigir uma faixa ali mesmo guarda a escolha e revisa de novo', async () => {
    api.library.chooseGenre.mockResolvedValue({ ok: true, faixas: 1 });
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('so-revisar'));
    fireEvent.click(await within(d).findByRole('button', { name: 'Corrigir o gênero de No Escape' }));
    fireEvent.change(await within(d).findByTestId('escolher-genero'), { target: { value: 'Hard Techno' } });
    fireEvent.click(within(d).getByTestId('genero-guardar'));
    await waitFor(() =>
      expect(api.library.chooseGenre).toHaveBeenCalledWith([1], { genero: 'Hard Techno', subgenero: null }),
    );
    await screen.findByTestId('mudancas');
    expect(api.library.previewMaintenance).toHaveBeenCalledTimes(2);
    expect(api.library.maintenance).not.toHaveBeenCalled();
  });

  it('nada a mudar: diz isso e não oferece mover', async () => {
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ tarefa: 'move' }));
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('so-revisar'));
    expect(await within(d).findByTestId('nada-a-mudar')).toHaveTextContent('Nada a mudar');
    expect(within(d).queryByTestId('comecar-manutencao')).toBeNull();
  });

  it('a revisão envelheceu: mostra o erro e deixa revisar de novo, sem mover', async () => {
    api.library.maintenance.mockResolvedValue({ ok: false, erro: criarErro('biblioteca.mudou') });
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('so-revisar'));
    await screen.findByTestId('mudancas');
    fireEvent.click(within(d).getByTestId('comecar-manutencao'));
    expect(await within(d).findByText('A biblioteca mudou desde a pré-visualização')).toBeInTheDocument();
    fireEvent.click(within(d).getByRole('button', { name: 'Revisar de novo' }));
    await waitFor(() => expect(api.library.previewMaintenance).toHaveBeenCalledTimes(2));
  });

  it('a revisão falhou: mostra o erro com tentar de novo e não deixa mover', async () => {
    api.library.previewMaintenance.mockResolvedValue({ ok: false, erro: criarErro('biblioteca.plugin-antigo') });
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('so-revisar'));
    expect(await within(d).findByRole('alert')).toHaveTextContent('precisam ser atualizados');
    expect(within(d).getByTestId('comecar-manutencao')).toBeDisabled();
  });

  it('a classificação que falhou mostra o erro e não segue para a revisão', async () => {
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('comecar-manutencao'));
    await screen.findByTestId('manutencao-andamento');
    evento({ type: 'library.start', id: 'op-c', tarefa: 'classificar' });
    const error = criarErro('biblioteca.falhou', { tarefa: 'classificar a biblioteca' });
    evento({ type: 'library.end', id: 'op-c', tarefa: 'classificar', ok: false, error });
    expect(await within(d).findByRole('alert')).toHaveTextContent('Não consegui classificar a biblioteca');
    expect(api.library.previewMaintenance).not.toHaveBeenCalled();
  });

  it('terminou com a janela fechada: reabrir vai direto para a revisão', async () => {
    useManutencao.setState({
      operacao: { id: 'op-c', tarefa: 'classificar', linhas: [], terminou: true, erro: null },
    });
    await abrir();
    expect(await screen.findByTestId('fluxo-revisao')).toBeInTheDocument();
  });

  it('uma lista grande aparece aos poucos', async () => {
    const muitas = Array.from({ length: 150 }, (_, i) => ({ id: i + 100, para: `Techno/${i}.flac` }));
    api.library.previewMaintenance.mockResolvedValue(
      previaManutencao({ tarefa: 'move', afetadas: 150, mudancas: muitas }),
    );
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('so-revisar'));
    const lista = await screen.findByTestId('mudancas');
    expect(within(lista).getAllByRole('listitem')).toHaveLength(100);
    fireEvent.click(within(d).getByRole('button', { name: 'Mostrar mais (faltam 50)' }));
    expect(within(lista).getAllByRole('listitem')).toHaveLength(150);
  });

  it('no Modo DJ, sem a saída técnica e com a origem em palavras comuns', async () => {
    api.app.getSettings.mockResolvedValue({ ...SETTINGS, modo: 'dj' });
    const d = await abrir();
    fireEvent.click(within(d).getByTestId('comecar-manutencao'));
    await screen.findByTestId('manutencao-andamento');
    evento({ type: 'library.start', id: 'op-c', tarefa: 'classificar' });
    evento({ type: 'library.log', id: 'op-c', linha: 'soulcrate-beatport: 3/5 Techno' });
    await screen.findByTestId('andamento-classificacao');
    expect(screen.queryByTestId('saida-manutencao')).toBeNull();
    evento({ type: 'library.end', id: 'op-c', tarefa: 'classificar', ok: true });
    expect(await screen.findByTestId('mudancas')).toHaveTextContent('Techno / Bounce · Gravado na música');
  });

  it('outra tarefa não mostra andamento de classificação', async () => {
    painelInicial = null;
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ tarefa: 'tomEBpm', token: null }));
    api.library.maintenance.mockResolvedValue({ ok: true, id: 'op-t', tarefa: 'tomEBpm' });
    montar();
    await carregada();
    fireEvent.click(tarefa('tomEBpm'));
    fireEvent.click(within(await screen.findByTestId('dialogo-manutencao')).getByTestId('comecar-manutencao'));
    await screen.findByTestId('manutencao-andamento');
    act(() => {
      useManutencao.getState().aoEvento({ type: 'library.start', id: 'op-t', tarefa: 'tomEBpm' });
      useManutencao.getState().aoEvento({ type: 'library.log', id: 'op-t', linha: 'soulcrate-beatport: 3/5 x' });
    });
    expect(screen.queryByTestId('andamento-classificacao')).toBeNull();
  });
});

// ---------------------------------------------------------------- Gênero escolhido pelo DJ

describe('escolher o gênero (ADR 0008)', () => {
  const marcar = (titulo: string) => fireEvent.click(screen.getByRole('checkbox', { name: `Marcar ${titulo}` }));
  const barra = () => screen.getByTestId('barra-da-selecao');
  const abrirEscolha = async () => {
    fireEvent.click(screen.getByTestId('escolher-genero-da-selecao'));
    const d = await screen.findByTestId('dialogo-genero');
    await within(d).findByTestId('escolher-genero');
    return d;
  };
  const lerCom = (faixas: FaixaDaBiblioteca[]) => api.library.list.mockResolvedValue(lerOk(leitura({ faixas })));

  beforeEach(() => {
    api.library.chooseGenre.mockResolvedValue({ ok: true, faixas: 1 });
    api.library.undoGenre.mockResolvedValue({ ok: true, faixas: 1 });
    api.library.setArtistRule.mockResolvedValue({ ok: true, faixas: 1 });
  });

  it('a barra só aparece com faixa marcada, e marca a pasta, o artista ou todas as que aparecem', async () => {
    montar();
    await carregada();
    expect(screen.queryByTestId('barra-da-selecao')).toBeNull();
    marcar('No Escape');
    expect(barra()).toHaveTextContent('1 marcada');
    fireEvent.click(within(barra()).getByRole('button', { name: 'Marcar tudo de Azyr' }));
    expect(barra()).toHaveTextContent('2 marcadas');
    fireEvent.click(within(barra()).getByRole('button', { name: 'Marcar a pasta Hard Techno' }));
    expect(barra()).toHaveTextContent('4 marcadas');
    // de artistas diferentes: some o botão do artista e fica a pasta comum
    expect(within(barra()).queryByRole('button', { name: /Marcar tudo de/ })).toBeNull();
    fireEvent.click(screen.getByTestId('marcar-todas'));
    expect(barra()).toHaveTextContent('5 marcadas');
    fireEvent.click(screen.getByTestId('marcar-todas'));
    expect(screen.queryByTestId('barra-da-selecao')).toBeNull();
  });

  it('gênero e subgênero saem da lista; guardar manda os ids, relê a biblioteca e desmarca', async () => {
    montar();
    await carregada();
    marcar('No Escape');
    marcar('Tatakai');
    const d = await abrirEscolha();
    expect(within(d).getByTestId('genero-guardar')).toBeDisabled();
    fireEvent.change(within(d).getByTestId('escolher-genero'), { target: { value: 'Techno' } });
    expect(
      within(within(d).getByTestId('escolher-subgenero'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Sem subgênero', 'Bounce', 'Peak Time']);
    fireEvent.change(within(d).getByTestId('escolher-subgenero'), { target: { value: 'Bounce' } });
    // de artistas diferentes: não dá para virar regra de artista
    expect(within(d).queryByTestId('genero-para-o-artista')).toBeNull();
    const antes = api.library.list.mock.calls.length;
    fireEvent.click(within(d).getByTestId('genero-guardar'));
    await waitFor(() =>
      expect(api.library.chooseGenre).toHaveBeenCalledWith([1, 3], { genero: 'Techno', subgenero: 'Bounce' }),
    );
    await waitFor(() => expect(screen.queryByTestId('dialogo-genero')).toBeNull());
    expect(screen.queryByTestId('barra-da-selecao')).toBeNull();
    await waitFor(() => expect(api.library.list.mock.calls.length).toBeGreaterThan(antes));
  });

  it('trocar de gênero esquece o subgênero do anterior', async () => {
    montar();
    await carregada();
    marcar('No Escape');
    const d = await abrirEscolha();
    fireEvent.change(within(d).getByTestId('escolher-genero'), { target: { value: 'Techno' } });
    fireEvent.change(within(d).getByTestId('escolher-subgenero'), { target: { value: 'Bounce' } });
    fireEvent.change(within(d).getByTestId('escolher-genero'), { target: { value: 'Jazz' } });
    expect(within(d).getByTestId('escolher-subgenero')).toBeDisabled();
    fireEvent.click(within(d).getByTestId('genero-guardar'));
    await waitFor(() => expect(api.library.chooseGenre).toHaveBeenCalledWith([1], { genero: 'Jazz', subgenero: null }));
  });

  it('valer para o artista cria a regra e solta a escolha das faixas, que venceria a regra', async () => {
    lerCom([faixa(1, { origem: 'dj', classificado: 'Jazz' }), faixa(2, { titulo: 'Power' })]);
    montar();
    await carregada();
    marcar('No Escape');
    marcar('Power');
    const d = await abrirEscolha();
    fireEvent.change(within(d).getByTestId('escolher-genero'), { target: { value: 'Hard Techno' } });
    fireEvent.click(within(d).getByTestId('genero-para-o-artista'));
    fireEvent.click(within(d).getByTestId('genero-guardar'));
    await waitFor(() => expect(api.library.undoGenre).toHaveBeenCalledWith([1]));
    expect(api.library.setArtistRule).toHaveBeenCalledWith('Azyr', { genero: 'Hard Techno', subgenero: null });
    expect(api.library.chooseGenre).not.toHaveBeenCalled();
  });

  it('"Voltar ao automático" só aparece com escolha do DJ e só desfaz as que têm', async () => {
    lerCom([faixa(1, { origem: 'dj', classificado: 'Jazz' }), faixa(2, { titulo: 'Power', origem: 'tag' })]);
    montar();
    await carregada();
    marcar('Power');
    let d = await abrirEscolha();
    expect(within(d).queryByTestId('genero-desfazer')).toBeNull();
    fireEvent.click(within(d).getByRole('button', { name: 'Cancelar' }));
    marcar('No Escape');
    d = await abrirEscolha();
    fireEvent.click(within(d).getByTestId('genero-desfazer'));
    await waitFor(() => expect(api.library.undoGenre).toHaveBeenCalledWith([1]));
  });

  it('não gravou: o erro fica no diálogo, com a escolha feita', async () => {
    api.library.chooseGenre.mockResolvedValue({ ok: false, erro: criarErro('biblioteca.em-tarefa') });
    montar();
    await carregada();
    marcar('No Escape');
    const d = await abrirEscolha();
    fireEvent.change(within(d).getByTestId('escolher-genero'), { target: { value: 'Techno' } });
    fireEvent.click(within(d).getByTestId('genero-guardar'));
    expect(await within(d).findByRole('alert')).toHaveTextContent('Uma tarefa da biblioteca está rodando');
    expect(barra()).toHaveTextContent('1 marcada');
  });

  it('arquivos antigos na pasta do Soulcrate: explica em vez de oferecer uma lista vazia', async () => {
    api.library.genres.mockResolvedValue({ lista: [], regras: [] });
    montar();
    await carregada();
    marcar('No Escape');
    fireEvent.click(screen.getByTestId('escolher-genero-da-selecao'));
    const d = await screen.findByTestId('dialogo-genero');
    expect(await within(d).findByRole('alert')).toHaveTextContent('precisam ser atualizados');
    expect(within(d).getByTestId('genero-guardar')).toBeDisabled();
  });

  it.each([
    ['dev', 'Beatport (aproximada)', 'DJ (artista)'],
    ['dj', 'Beatport (música parecida)', 'Escolha sua (artista)'],
  ] as const)('a origem aparece em cada faixa e filtra a tabela (modo %s)', async (modo, aproximada, artista) => {
    api.app.getSettings.mockResolvedValue({ ...SETTINGS, modo });
    lerCom([
      faixa(1, { origem: 'beatport-aproximada', classificado: 'Techno', subgenero: 'Peak Time' }),
      faixa(2, { titulo: 'Power', origem: 'dj-artista', classificado: 'Hard Techno' }),
    ]);
    montar();
    await carregada();
    await waitFor(() =>
      expect(celulas(linhas()[0] as HTMLElement)[5]).toHaveTextContent(`Techno / Peak Time${aproximada}`),
    );
    expect(celulas(linhas()[1] as HTMLElement)[5]).toHaveTextContent(`Hard Techno${artista}`);
    fireEvent.change(screen.getByTestId('filtro-origem'), { target: { value: 'dj' } });
    expect(linhas().map((l) => celulas(l)[2]?.textContent)).toEqual(['Power']);
  });

  it('as regras por artista ficam em Organizar, com remover', async () => {
    painelInicial = 'organizacao';
    api.library.genres.mockResolvedValue({
      ...GENEROS,
      regras: [{ artista: 'Azyr', genero: 'Hard Techno', subgenero: 'Schranz' }],
    });
    montar();
    await carregada();
    const regras = await screen.findByTestId('regras-de-artista');
    expect(regras).toHaveTextContent('Hard Techno / Schranz');
    api.library.genres.mockResolvedValue(GENEROS);
    fireEvent.click(within(regras).getByRole('button', { name: 'Remover a regra de Azyr' }));
    await waitFor(() => expect(api.library.setArtistRule).toHaveBeenCalledWith('Azyr', null));
    await waitFor(() => expect(screen.queryByTestId('regras-de-artista')).toBeNull());
  });
});

// ---------------------------------------------------------------- Abas da lateral

describe('abas da lateral', () => {
  const aba = (nome: string) => screen.getByRole('tab', { name: new RegExp(`^${nome}`) });

  it('quatro abas, com Cuidar aberta: um cartão por vez', async () => {
    montar();
    await carregada();
    const lista = screen.getByRole('tablist', { name: 'Ferramentas da biblioteca' });
    expect(
      within(lista)
        .getAllByRole('tab')
        .map((a) => a.textContent),
    ).toEqual(['Cuidar', 'Organizar', 'Rekordbox', 'Compartilhar']);
    expect(aba('Cuidar')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', aba('Cuidar').id);
    expect(screen.getByTestId('cartao-manutencao')).toBeInTheDocument();
    for (const outro of ['cartao-organizacao', 'cartao-rekordbox', 'cartao-compartilhamento']) {
      expect(screen.queryByTestId(outro)).toBeNull();
    }
  });

  it('clicar troca o cartão; as setas, Home e End andam entre as abas e levam o foco', async () => {
    montar();
    await carregada();
    fireEvent.click(aba('Rekordbox'));
    expect(await screen.findByTestId('cartao-rekordbox')).toBeInTheDocument();
    expect(screen.queryByTestId('cartao-manutencao')).toBeNull();
    fireEvent.keyDown(aba('Rekordbox'), { key: 'ArrowRight' });
    expect(await screen.findByTestId('cartao-compartilhamento')).toBeInTheDocument();
    expect(document.activeElement).toBe(aba('Compartilhar'));
    fireEvent.keyDown(aba('Compartilhar'), { key: 'ArrowRight' });
    expect(await screen.findByTestId('cartao-manutencao')).toBeInTheDocument();
    fireEvent.keyDown(aba('Cuidar'), { key: 'ArrowLeft' });
    expect(await screen.findByTestId('cartao-compartilhamento')).toBeInTheDocument();
    fireEvent.keyDown(aba('Compartilhar'), { key: 'Home' });
    expect(await screen.findByTestId('cartao-manutencao')).toBeInTheDocument();
    fireEvent.keyDown(aba('Cuidar'), { key: 'End' });
    expect(await screen.findByTestId('cartao-compartilhamento')).toBeInTheDocument();
    // só a aba aberta entra no Tab; as outras ficam nas setas
    expect(aba('Compartilhar')).toHaveAttribute('tabindex', '0');
    expect(aba('Cuidar')).toHaveAttribute('tabindex', '-1');
  });

  it('abre na aba do endereço; um painel desconhecido cai em Cuidar', async () => {
    painelInicial = 'organizacao';
    montar();
    await carregada();
    expect(await screen.findByTestId('cartao-organizacao')).toBeInTheDocument();
    cleanup();
    painelInicial = 'nada';
    montar();
    await carregada();
    expect(screen.getByTestId('cartao-manutencao')).toBeInTheDocument();
  });

  it('com uma tarefa de Cuidar rodando, a aba Cuidar avisa mesmo com outra aba aberta', async () => {
    painelInicial = 'rekordbox';
    montar();
    await carregada();
    expect(screen.queryByTestId('aba-cuidar-rodando')).toBeNull();
    act(() => {
      useManutencao.setState({ operacao: { id: 'op', tarefa: 'update', linhas: [], terminou: false, erro: null } });
    });
    expect(await screen.findByTestId('aba-cuidar-rodando')).toBeInTheDocument();
    expect(aba('Cuidar').textContent).toBe('Cuidar, uma tarefa está rodando');
  });

  it('Reorganizar as pastas, na aba Organizar, abre o diálogo mesmo fora da aba Cuidar', async () => {
    painelInicial = 'organizacao';
    api.library.setOrganization.mockResolvedValue({
      ok: true,
      estado: {
        disco: SO_GENERO,
        rekordbox: ARTISTA,
        configAtende: true,
        configAtendeSubgenero: true,
        contaBeatport: true,
      },
    });
    api.library.previewMaintenance.mockResolvedValue(previaManutencao({ tarefa: 'move', afetadas: 1 }));
    montar();
    await carregada();
    const opcaoDisco = () =>
      document.querySelector('[data-alvo="disco"] [data-nivel="artista"] input') as HTMLInputElement | null;
    await waitFor(() => expect(opcaoDisco()?.checked).toBe(true));
    const disco = opcaoDisco() as HTMLInputElement;
    fireEvent.click(disco);
    fireEvent.click(await screen.findByTestId('organizacao-reorganizar'));
    expect(await screen.findByTestId('dialogo-manutencao')).toBeInTheDocument();
  });
});
