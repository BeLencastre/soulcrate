// O lote inteiro, de fora: o baixar-lista.mjs da raiz rodando como processo, numa pasta temporária, contra o slskd falso
// (tests/dubles/slskd-falso.mjs). Toda execução recebe o endereço do falso e -SemCatalogo, e o docker é um script que
// não existe: nada aqui fala com a rede nem com a stack de verdade.
//
// Cada bloco tem a própria pasta e o próprio slskd, e os blocos rodam em paralelo. Por isso as execuções que dependem
// uma da outra ficam no `beforeAll`, na ordem, e os testes só conferem.
import { spawn, type ChildProcess } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { lerAnaliseLista, type AnaliseListaOk } from '@shared/analise-lista';
import type { EventoLote, TipoEvento } from '@shared/eventos-lote';

const REPO = join(import.meta.dirname, '..', '..', '..');
const SLSKD_FALSO = join(REPO, 'tests', 'dubles', 'slskd-falso.mjs');
/** um lote que passa disto travou */
const LIMITE_DO_LOTE_MS = 150_000;
const LIMITE_DO_BLOCO_MS = 300_000;

interface ArquivoDoCatalogo {
  usuario: string;
  arquivo: string;
  duracao?: number;
  bitrate?: number;
}

const CATALOGO: ArquivoDoCatalogo[] = [
  { usuario: 'u1', arquivo: '@@a\\Music\\Azyr\\Azyr - No Escape.flac' },
  { usuario: 'u2', arquivo: '@@b\\Music\\Creeds\\Creeds - Push Up (Original Mix).wav' },
  { usuario: 'u3', arquivo: '@@c\\Music\\Vendex\\Vendex - Plague.aiff' },
];

// ---------------------------------------------------------------- o ambiente

interface Ambiente {
  raiz: string;
  url: string;
}

interface Resultado {
  codigo: number | null;
  /** stdout e stderr juntos */
  saida: string;
  stdout: string;
}

const pastas: string[] = [];
const processos = new Set<ChildProcess>();

function acompanhar(processo: ChildProcess): void {
  processos.add(processo);
  processo.once('close', () => processos.delete(processo));
}

function subirSlskd(catalogo: string, downloads: string): Promise<string> {
  const processo = spawn(process.execPath, [SLSKD_FALSO, '--catalogo', catalogo, '--downloads', downloads], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  acompanhar(processo);
  return new Promise((resolver, rejeitar) => {
    let saida = '';
    let erros = '';
    processo.stderr.on('data', (d: Buffer) => (erros += d.toString('utf8')));
    processo.stdout.on('data', (d: Buffer) => {
      saida += d.toString('utf8');
      const fim = saida.indexOf('\n');
      if (fim < 0) return;
      const primeira: { porta: number } = JSON.parse(saida.slice(0, fim));
      resolver(`http://127.0.0.1:${primeira.porta}`);
    });
    processo.once('error', rejeitar);
    processo.once('exit', () => rejeitar(new Error(`slskd falso nao subiu: ${erros}`)));
  });
}

/** O texto como o `Set-Content -Encoding UTF8` do Windows PowerShell grava: com BOM e CRLF. */
function gravarTexto(caminho: string, linhas: readonly string[]): void {
  writeFileSync(caminho, `\uFEFF${linhas.map((l) => `${l}\r\n`).join('')}`, 'utf8');
}

async function novoAmbiente(
  o: {
    arquivos?: ArquivoDoCatalogo[];
    usuariosLentos?: string[];
    usuariosComErro?: string[];
    chaveNoEnv?: string;
  } = {},
): Promise<Ambiente> {
  const raiz = mkdtempSync(join(tmpdir(), 'soulcrate-teste-'));
  pastas.push(raiz);
  mkdirSync(join(raiz, 'downloads'));
  for (const arquivo of ['baixar-lista.mjs', 'VERSION']) copyFileSync(join(REPO, arquivo), join(raiz, arquivo));
  gravarTexto(join(raiz, '.env'), [
    `SLSKD_API_KEY_SOULBEET=${o.chaveNoEnv ?? 'chave-teste'}`,
    'DOWNLOADS_DIR=./downloads',
  ]);
  // a busca de teste ("daft punk") precisa ter resposta, senão toda faixa sem resposta vira "bloqueio"
  const canario = { usuario: 'canario', arquivo: '@@c\\Music\\Daft Punk\\Daft Punk - One More Time.flac' };
  const catalogo = join(raiz, 'catalogo.json');
  writeFileSync(
    catalogo,
    JSON.stringify({
      arquivos: [...(o.arquivos ?? []), canario],
      usuariosLentos: o.usuariosLentos ?? [],
      usuariosComErro: o.usuariosComErro ?? [],
      compartilhados: 10,
    }),
  );
  return { raiz, url: await subirSlskd(catalogo, join(raiz, 'downloads')) };
}

/** Roda o motor da pasta do ambiente. Fora dela como pasta atual: os caminhos relativos valem a partir do motor. */
function iniciarMotor(amb: Ambiente, argumentos: string[]): { processo: ChildProcess; fim: Promise<Resultado> } {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    SOULCRATE_MOTOR_DOCKER: join(amb.raiz, 'sem-docker-nos-testes.mjs'),
  };
  delete env['SOULCRATE_RAIZ'];
  const processo = spawn(
    process.execPath,
    // o -SlskdUrl vai sempre: o padrão é o slskd de verdade
    [join(amb.raiz, 'baixar-lista.mjs'), '-SlskdUrl', amb.url, ...argumentos],
    { cwd: tmpdir(), env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: LIMITE_DO_LOTE_MS },
  );
  acompanhar(processo);
  const fim = new Promise<Resultado>((resolver, rejeitar) => {
    const tudo: Buffer[] = [];
    const padrao: Buffer[] = [];
    processo.stdout.on('data', (d: Buffer) => {
      tudo.push(d);
      padrao.push(d);
    });
    processo.stderr.on('data', (d: Buffer) => tudo.push(d));
    processo.once('error', rejeitar);
    processo.once('close', (codigo) =>
      resolver({
        codigo,
        saida: Buffer.concat(tudo).toString('utf8'),
        stdout: Buffer.concat(padrao).toString('utf8'),
      }),
    );
  });
  return { processo, fim };
}

function escreverLista(amb: Ambiente, linhas: readonly string[], nome: string): string {
  const lista = join(amb.raiz, nome);
  gravarTexto(lista, linhas);
  return lista;
}

function iniciarLote(amb: Ambiente, linhas: readonly string[], extra: string[] = [], nome = 'lista.txt') {
  const lista = escreverLista(amb, linhas, nome);
  return iniciarMotor(amb, ['-Lista', lista, '-SemCatalogo', '-SemBeets', ...extra]);
}

/** Roda o lote e espera terminar. */
const rodar = (amb: Ambiente, linhas: readonly string[], extra: string[] = [], nome = 'lista.txt') =>
  iniciarLote(amb, linhas, extra, nome).fim;

// ---------------------------------------------------------------- o que o lote deixa

const noAmbiente = (amb: Ambiente, ...partes: string[]): string => join(amb.raiz, ...partes);
const existe = (amb: Ambiente, ...partes: string[]): boolean => existsSync(noAmbiente(amb, ...partes));
const texto = (caminho: string): string => readFileSync(caminho, 'utf8').replace(/^\uFEFF/, '');

/** Como o `Get-Content`: uma entrada por linha, sem a vazia do fim. */
function linhas(caminho: string): string[] {
  const partes = texto(caminho).split(/\r?\n/);
  if (partes.at(-1) === '') partes.pop();
  return partes;
}

function relatorios(amb: Ambiente, prefixo: string): string[] {
  const lotes = noAmbiente(amb, 'lotes');
  if (!existsSync(lotes)) return [];
  return readdirSync(lotes)
    .filter((n) => n.startsWith(prefixo))
    .sort()
    .map((n) => join(lotes, n));
}

/** O primeiro relatório com esse começo de nome. */
function relatorio(amb: Ambiente, prefixo: string): string {
  const [primeiro] = relatorios(amb, prefixo);
  if (!primeiro) throw new Error(`sem relatorio ${prefixo}`);
  return primeiro;
}

const linhasQueCasam = (todas: readonly string[], padrao: RegExp): string[] => todas.filter((l) => padrao.test(l));

function lerEventos(arquivo: string): EventoLote[] {
  if (!existsSync(arquivo)) return [];
  return readFileSync(arquivo, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l): EventoLote => JSON.parse(l));
}

function doTipo<T extends TipoEvento>(eventos: readonly EventoLote[], tipo: T): Extract<EventoLote, { type: T }>[] {
  return eventos.filter((e): e is Extract<EventoLote, { type: T }> => e.type === tipo);
}

afterAll(async () => {
  const fins = [...processos].map(
    (p) =>
      new Promise<void>((resolver) => {
        p.once('close', () => resolver());
        p.kill();
      }),
  );
  await Promise.all(fins);
  for (const pasta of pastas) rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}, 60_000);

// ---------------------------------------------------------------- os cenários

describe.concurrent('lote: execução completa', () => {
  const LISTA = [
    'Azyr - No Escape',
    'Creeds - Push Up (Original Mix)',
    'Vendex - Plague',
    'Fulano Inexistente - Nada Aqui',
  ];
  let amb: Ambiente;
  let primeira: Resultado;
  let segunda: Resultado;
  let retentativa: Resultado;
  let doPrimeiro: {
    resultados: string[];
    resultado: string[];
    naoBaixadas: string[];
    diagnostico: string;
    estado: string[];
  };
  let aiffAntesDaRetentativa: boolean;

  beforeAll(async () => {
    amb = await novoAmbiente({ arquivos: CATALOGO });
    primeira = await rodar(amb, ['# minha lista', ...LISTA]);
    doPrimeiro = {
      resultados: relatorios(amb, 'resultado-'),
      resultado: linhas(relatorio(amb, 'resultado-')),
      naoBaixadas: linhas(relatorio(amb, 'nao-baixadas-')),
      diagnostico: texto(relatorio(amb, 'diagnostico-')),
      estado: linhas(noAmbiente(amb, 'lotes', 'estado-lista.tsv')),
    };
    segunda = await rodar(amb, LISTA);
    aiffAntesDaRetentativa = existe(amb, 'downloads', 'Vendex', 'Vendex - Plague.aiff');
    retentativa = await rodar(amb, LISTA, ['-Retentar', '-AceitarAacAiff']);
  }, LIMITE_DO_BLOCO_MS);

  it('termina com código 0', () => {
    expect(primeira.codigo, primeira.saida).toBe(0);
  });

  it('baixa as faixas encontradas para downloads, na pasta remota do arquivo', () => {
    expect(existe(amb, 'downloads', 'Azyr', 'Azyr - No Escape.flac')).toBe(true);
    expect(existe(amb, 'downloads', 'Creeds', 'Creeds - Push Up (Original Mix).wav')).toBe(true);
  });

  it('grava o resultado de cada faixa', () => {
    expect(doPrimeiro.resultados).toHaveLength(1);
    const r = doPrimeiro.resultado;
    expect(r).toHaveLength(4);
    expect(linhasQueCasam(r, /^BAIXADA\tAzyr - No Escape\t/)).toHaveLength(1);
    expect(linhasQueCasam(r, /^BAIXADA\tCreeds - Push Up \(Original Mix\)\t/)).toHaveLength(1);
    expect(linhasQueCasam(r, /^NAO ENCONTRADA\tVendex - Plague\t.*formato\/qualidade recusados/)).toHaveLength(1);
    expect(linhasQueCasam(r, /^NAO ENCONTRADA\tFulano Inexistente - Nada Aqui\t.*0 respostas/)).toHaveLength(1);
  });

  it('lista as que faltaram em nao-baixadas-*.txt', () => {
    expect(doPrimeiro.naoBaixadas).toEqual(['Vendex - Plague', 'Fulano Inexistente - Nada Aqui']);
  });

  it('explica no diagnóstico por que não achou', () => {
    expect(doPrimeiro.diagnostico).toContain('### Vendex - Plague');
    expect(doPrimeiro.diagnostico).toMatch(/motivos: formato aiff \(use -AceitarAacAiff\) x\d+/);
  });

  it('guarda o estado da lista', () => {
    expect(doPrimeiro.estado).toHaveLength(4);
  });

  it('mostra o resumo na tela', () => {
    expect(primeira.saida).toContain('==== Resumo');
    expect(primeira.saida).toContain('OK BAIXADA: Azyr - No Escape');
  });

  it('rodando a mesma lista de novo, pula o que já foi feito', () => {
    expect(segunda.saida).toContain('Pulando: 4 ja feitas em execucoes anteriores');
  });

  it('com -Retentar e -AceitarAacAiff, baixa a que só existia em AIFF', () => {
    expect(aiffAntesDaRetentativa).toBe(false);
    expect(retentativa.codigo, retentativa.saida).toBe(0);
    expect(existe(amb, 'downloads', 'Vendex', 'Vendex - Plague.aiff')).toBe(true);
  });
});

// o slskd recusa a busca só pelo artista com HTTP 400
describe.concurrent('lote: artista escrito letra por letra', () => {
  let amb: Ambiente;
  let r: Resultado;

  beforeAll(async () => {
    amb = await novoAmbiente({ arquivos: CATALOGO });
    r = await rodar(amb, ['t e s t p r e s s - FREAKY', 'Azyr - No Escape']);
  }, LIMITE_DO_BLOCO_MS);

  it('não confunde com slskd fora do ar: termina com código 0', () => {
    expect(r.codigo, r.saida).toBe(0);
  });

  it('não repete a busca recusada nem fala em erro do slskd', () => {
    expect(r.saida).not.toMatch(/erro falando com o slskd/i);
    expect(r.saida).not.toMatch(/slskd fora do ar/i);
  });

  it('as outras faixas da lista continuam sendo baixadas', () => {
    expect(existe(amb, 'downloads', 'Azyr', 'Azyr - No Escape.flac')).toBe(true);
  });

  it('a faixa do artista inválido aparece como não encontrada, sem derrubar o lote', () => {
    const rel = linhas(relatorio(amb, 'resultado-'));
    expect(linhasQueCasam(rel, /^NAO ENCONTRADA\tt e s t p r e s s - FREAKY\t/)).toHaveLength(1);
  });
});

describe.concurrent('lote: troca de usuário', () => {
  let amb: Ambiente;
  let r: Resultado;

  beforeAll(async () => {
    amb = await novoAmbiente({
      arquivos: [
        { usuario: 'ruim', arquivo: '@@r\\Music\\Azyr\\Azyr - No Escape.flac' },
        { usuario: 'bom', arquivo: '@@b\\Music\\Azyr\\Azyr - No Escape.wav' },
      ],
      usuariosComErro: ['ruim'],
    });
    r = await rodar(amb, ['Azyr - No Escape']);
  }, LIMITE_DO_BLOCO_MS);

  it('tenta o próximo usuário quando o download falha', () => {
    expect(r.saida).toContain('ruim: Completed, Errored');
    expect(existe(amb, 'downloads', 'Azyr', 'Azyr - No Escape.wav')).toBe(true);
  });
});

describe.concurrent('lote: erros de configuração (código de saída 4)', () => {
  let amb: Ambiente;
  let chaveErrada: Ambiente;
  let inexistente: Resultado;
  let vazia: Resultado;
  let recusada: Resultado;
  let idInvalido: Resultado;

  beforeAll(async () => {
    amb = await novoAmbiente();
    chaveErrada = await novoAmbiente({ chaveNoEnv: 'chave-errada' });
    inexistente = await iniciarMotor(amb, ['-Lista', 'nao-existe.txt', '-SemCatalogo', '-SemBeets']).fim;
    vazia = await rodar(amb, ['# so comentario']);
    recusada = await rodar(chaveErrada, ['Azyr - No Escape'], ['-Eventos', 'ev-401.jsonl']);
    idInvalido = await rodar(amb, ['Azyr - No Escape'], ['-IdExecucao', '../fora']);
  }, LIMITE_DO_BLOCO_MS);

  it('lista inexistente: falha com mensagem clara', () => {
    expect(inexistente.codigo, inexistente.saida).toBe(4);
    expect(inexistente.saida).toContain('Arquivo de lista nao encontrado');
  });

  it('lista vazia: falha com mensagem clara', () => {
    expect(vazia.codigo, vazia.saida).toBe(4);
    expect(vazia.saida).toContain('A lista esta vazia');
  });

  it('API key recusada pelo slskd: não espera e sai com 4', () => {
    expect(recusada.codigo, recusada.saida).toBe(4);
    expect(recusada.saida).toContain('Nao consegui falar com o slskd');
    const eventos = lerEventos(noAmbiente(chaveErrada, 'ev-401.jsonl'));
    expect(eventos.at(-1)).toMatchObject({ type: 'run.end', reason: 'config', exitCode: 4 });
  });

  it('-IdExecucao inválido: sai com 4', () => {
    expect(idInvalido.codigo, idInvalido.saida).toBe(4);
  });
});

describe.concurrent('lote: -Eventos e -IdExecucao', () => {
  let amb: Ambiente;
  let r: Resultado;
  let arquivo: string;
  let ev: EventoLote[];

  beforeAll(async () => {
    amb = await novoAmbiente({
      arquivos: [...CATALOGO, { usuario: 'ruim', arquivo: '@@r\\Music\\Azyr\\Azyr - No Escape.flac' }],
      usuariosComErro: ['ruim'],
    });
    r = await rodar(
      amb,
      ['Azyr - No Escape', 'Creeds - Push Up (Original Mix)', 'Vendex - Plague', 'Fulano Inexistente - Nada Aqui'],
      ['-Eventos', join('lotes', 'eventos-teste1.jsonl'), '-IdExecucao', 'teste1'],
    );
    arquivo = noAmbiente(amb, 'lotes', 'eventos-teste1.jsonl');
    ev = lerEventos(arquivo);
  }, LIMITE_DO_BLOCO_MS);

  it('termina com código 0', () => {
    expect(r.codigo, r.saida).toBe(0);
  });

  it('grava UTF-8 sem BOM, um JSON válido por linha, com v, t e type', () => {
    expect(readFileSync(arquivo)[0]).not.toBe(0xef);
    expect(ev.length).toBeGreaterThan(5);
    for (const e of ev) {
      expect(e.v).toBe(1);
      expect(e.t).toBeTruthy();
      expect(e.type).toBeTruthy();
    }
  });

  it('começa com run.start e termina com run.end (completed, 0)', () => {
    expect(ev[0]).toMatchObject({
      type: 'run.start',
      id: 'teste1',
      total: 4,
      options: { Paralelo: 5, SemBeets: true },
      files: { result: 'lotes/resultado-teste1.txt' },
    });
    expect(ev.at(-1)).toMatchObject({
      type: 'run.end',
      reason: 'completed',
      exitCode: 0,
      summary: { baixada: 2, 'nao encontrada': 2 },
    });
    expect(doTipo(ev, 'run.end')).toHaveLength(1);
  });

  it('usa o -IdExecucao no nome dos arquivos', () => {
    expect(existe(amb, 'lotes', 'resultado-teste1.txt')).toBe(true);
    expect(existe(amb, 'lotes', 'nao-baixadas-teste1.txt')).toBe(true);
    expect(ev.at(-1)).toMatchObject({
      files: { result: 'lotes/resultado-teste1.txt', diagnostic: 'lotes/diagnostico-teste1.txt' },
    });
  });

  it('emite item.final uma vez por faixa, com a chave do estado', () => {
    const finais = doTipo(ev, 'item.final');
    expect(finais).toHaveLength(4);
    expect(finais.filter((e) => e.line === 'Azyr - No Escape')).toEqual([
      expect.objectContaining({
        status: 'baixada',
        local: 'downloads/Azyr/Azyr - No Escape.flac',
        user: 'u1',
        key: 'azyr no escape',
      }),
    ]);
  });

  it('emite item.status enquanto a faixa anda (busca e download)', () => {
    const estados = doTipo(ev, 'item.status').filter((e) => e.key === 'creeds push up original mix');
    expect(estados.map((e) => e.status)).toContain('pendente');
    expect(estados.find((e) => e.status === 'pendente')?.search?.query).toBeTruthy();
  });

  it('emite item.attemptFailed quando troca de usuário', () => {
    const falhas = doTipo(ev, 'item.attemptFailed');
    expect(falhas).toHaveLength(1);
    expect(falhas[0]?.user).toBe('ruim');
    expect(falhas[0]?.reason).toContain('Completed, Errored');
  });

  it('emite item.diagnostic estruturado para as não encontradas', () => {
    const d = doTipo(ev, 'item.diagnostic');
    expect(d).toHaveLength(2);
    const plague = d.find((e) => e.line === 'Vendex - Plague');
    expect(plague?.reasons['formato aiff (use -AceitarAacAiff)']).toBeGreaterThan(0);
    expect(plague?.closest[0]).toMatchObject({ reason: 'formato aiff (use -AceitarAacAiff)', user: 'u3' });
    expect(plague?.closest[0]?.file).toMatch(/Vendex - Plague\.aiff$/);
    expect(plague?.searches.length).toBeGreaterThan(0);
    expect(d.find((e) => e.line === 'Fulano Inexistente - Nada Aqui')?.responses).toBe(0);
  });

  it('item.diagnostic diz a regra que recusou, só quando foi uma regra', () => {
    const d = doTipo(ev, 'item.diagnostic');
    expect(d.find((e) => e.line === 'Vendex - Plague')?.rejectedBy).toBe('formato');
    const fulano = d.find((e) => e.line === 'Fulano Inexistente - Nada Aqui');
    expect(fulano).toBeDefined();
    expect(fulano).not.toHaveProperty('rejectedBy');
  });

  it('emite a busca de teste (search.check) quando as buscas voltam vazias', () => {
    const testes = doTipo(ev, 'search.check');
    expect(testes[0]?.phase).toBe('start');
    const fins = testes.filter((e) => e.phase === 'end');
    expect(fins.length).toBeGreaterThan(0);
    for (const fim of fins) expect(fim.blocked).toBe(false);
  });

  it('emite progress com os contadores', () => {
    const progresso = doTipo(ev, 'progress');
    expect(progresso.length).toBeGreaterThan(0);
    expect(progresso.at(-1)?.total).toBe(4);
  });

  it('solta a trava da lista no fim', () => {
    expect(existe(amb, 'lotes', 'estado-lista.lock')).toBe(false);
  });
});

describe.concurrent('lote: -ArquivoParada', () => {
  const LISTA = ['Azyr - No Escape', 'Creeds - Push Up (Original Mix)'];
  let amb: Ambiente;
  let parada: string;
  let travaDurante: boolean;
  let outra: Resultado;
  let terminou: boolean;
  let parado: Resultado;
  let ev: EventoLote[];

  beforeAll(async () => {
    amb = await novoAmbiente({
      arquivos: [
        { usuario: 'lento', arquivo: '@@l\\Music\\Azyr\\Azyr - No Escape.flac' },
        { usuario: 'u2', arquivo: '@@b\\Music\\Creeds\\Creeds - Push Up (Original Mix).flac' },
      ],
      usuariosLentos: ['lento'],
    });
    const eventos = noAmbiente(amb, 'ev-parada.jsonl');
    parada = noAmbiente(amb, 'parar.flag');
    const lote = iniciarLote(amb, LISTA, ['-Eventos', eventos, '-ArquivoParada', parada]);
    // espera a faixa do usuário lento ficar parada na fila dele
    await vi.waitFor(() => expect(readFileSync(eventos, 'utf8')).toContain('"remoteQueued":true'), {
      timeout: 90_000,
      interval: 200,
    });
    travaDurante = existe(amb, 'lotes', 'estado-lista.lock');
    // tentar a mesma lista enquanto ela roda
    outra = await rodar(amb, LISTA);
    writeFileSync(parada, '');
    const fim = await Promise.race([lote.fim, esperar(60_000, null, { ref: false })]);
    terminou = fim !== null;
    if (fim === null) lote.processo.kill();
    parado = await lote.fim;
    ev = lerEventos(eventos);
  }, LIMITE_DO_BLOCO_MS);

  it('cria a trava enquanto roda', () => {
    expect(travaDurante).toBe(true);
  });

  it('recusa outra execução da mesma lista com código 5', () => {
    expect(outra.codigo, outra.saida).toBe(5);
    expect(outra.saida).toContain('ja esta sendo baixada por outro processo');
  });

  it('para com código 2', () => {
    expect(terminou).toBe(true);
    expect(parado.codigo, parado.saida).toBe(2);
  });

  it('grava run.stopping e termina com run.end (user)', () => {
    expect(doTipo(ev, 'run.stopping')).toHaveLength(1);
    expect(ev.at(-1)).toMatchObject({ type: 'run.end', reason: 'user', exitCode: 2 });
  });

  it('grava os relatórios mesmo parando no meio', () => {
    expect(relatorios(amb, 'resultado-')).toHaveLength(1);
    const r = linhas(relatorio(amb, 'resultado-'));
    expect(linhasQueCasam(r, /^BAIXANDO\tAzyr - No Escape\t/)).toHaveLength(1);
  });

  it('solta a trava e apaga o arquivo de parada', () => {
    expect(existe(amb, 'lotes', 'estado-lista.lock')).toBe(false);
    expect(existsSync(parada)).toBe(false);
  });
});

describe.concurrent('lote: trava que já estava no disco', () => {
  let abandonada: Ambiente;
  let daAbandonada: Resultado;

  async function comTrava(linha: string): Promise<Ambiente> {
    const amb = await novoAmbiente({ arquivos: CATALOGO });
    mkdirSync(noAmbiente(amb, 'lotes'));
    writeFileSync(noAmbiente(amb, 'lotes', 'estado-lista.lock'), `${linha}\r\n`);
    return amb;
  }

  beforeAll(async () => {
    abandonada = await comTrava('999999\t2026-01-01T00:00:00\tvelho');
    daAbandonada = await rodar(abandonada, ['Azyr - No Escape']);
  }, LIMITE_DO_BLOCO_MS);

  it('ignora trava de processo que não existe mais', () => {
    expect(daAbandonada.codigo, daAbandonada.saida).toBe(0);
    expect(existe(abandonada, 'lotes', 'estado-lista.lock')).toBe(false);
  });

  // o formato do script em PowerShell (sem a 4ª coluna), com o nome do processo lido do Windows de verdade
  it.runIf(process.platform === 'win32')(
    'respeita a trava do script enquanto o PowerShell dele está vivo',
    { timeout: LIMITE_DO_BLOCO_MS },
    async () => {
      const dono = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 120'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      acompanhar(dono);
      try {
        const linha = `${dono.pid}\t2026-01-01T00:00:00\toutra`;
        const amb = await comTrava(linha);

        const r = await rodar(amb, ['Azyr - No Escape']);

        expect(r.codigo, r.saida).toBe(5);
        expect(texto(noAmbiente(amb, 'lotes', 'estado-lista.lock'))).toBe(`${linha}\r\n`);
      } finally {
        dono.kill();
      }
    },
  );
});

describe.concurrent('lote: versão da faixa, -Versoes e duração', () => {
  const VERSOES = 'extended,club,original+semnome';
  let amb: Ambiente;
  let r: Resultado;
  let soAzyr: Resultado;
  let invalida: Resultado;
  let ev: EventoLote[];

  const diagnosticoDe = (linha: string) => doTipo(ev, 'item.diagnostic').find((e) => e.line === linha);

  beforeAll(async () => {
    amb = await novoAmbiente({
      arquivos: [
        { usuario: 'u1', arquivo: '@@a\\Music\\Azyr\\Azyr - No Escape (Radio Edit).flac', duracao: 200 },
        { usuario: 'u2', arquivo: '@@b\\Music\\Azyr\\Azyr - No Escape (Extended Mix).mp3', duracao: 418, bitrate: 320 },
        { usuario: 'u3', arquivo: '@@c\\Music\\Creeds\\Creeds - Push Up (Original Mix).flac', duracao: 300 },
        {
          usuario: 'u4',
          arquivo: '@@d\\Music\\Creeds\\Creeds - Push Up (Extended Mix).mp3',
          duracao: 420,
          bitrate: 320,
        },
        { usuario: 'u5', arquivo: '@@e\\Music\\Vendex\\Vendex - Plague (Radio Edit).flac', duracao: 190 },
        { usuario: 'u6', arquivo: '@@f\\Music\\Kobosil\\Kobosil - Hora.flac', duracao: 190 },
      ],
    });
    r = await rodar(
      amb,
      ['Azyr - No Escape', 'Creeds - Push Up', 'Vendex - Plague', 'Kobosil - Hora 6:58'],
      [
        '-Versoes',
        VERSOES,
        '-AceitarMp3320',
        '-Eventos',
        join('lotes', 'eventos-versao.jsonl'),
        '-IdExecucao',
        'versao',
      ],
    );
    ev = lerEventos(noAmbiente(amb, 'lotes', 'eventos-versao.jsonl'));
    // sem -AceitarMp3320
    soAzyr = await rodar(
      amb,
      ['Azyr - No Escape'],
      ['-Versoes', VERSOES, '-Eventos', join('lotes', 'eventos-azyr.jsonl'), '-IdExecucao', 'azyr'],
      'so-azyr.txt',
    );
    invalida = await rodar(amb, ['Azyr - No Escape'], ['-Versoes', 'extended,remix'], 'invalida.txt');
  }, LIMITE_DO_BLOCO_MS);

  it('termina com código 0 e registra as opções no run.start', () => {
    expect(r.codigo, r.saida).toBe(0);
    expect(ev[0]).toMatchObject({ type: 'run.start', options: { Versoes: VERSOES, DuracaoMinima: 0 } });
  });

  it('a versão vem antes do formato: baixa a Extended em MP3 320, não a Original em FLAC', () => {
    expect(existe(amb, 'downloads', 'Creeds', 'Creeds - Push Up (Extended Mix).mp3')).toBe(true);
    expect(existe(amb, 'downloads', 'Creeds', 'Creeds - Push Up (Original Mix).flac')).toBe(false);
  });

  it('Extended em MP3 320 e Radio Edit em FLAC, com MP3 320 aceito: baixa a Extended', () => {
    expect(existe(amb, 'downloads', 'Azyr', 'Azyr - No Escape (Extended Mix).mp3')).toBe(true);
  });

  it('só a Radio Edit: recusada pela versão', () => {
    const plague = diagnosticoDe('Vendex - Plague');
    expect(plague?.rejectedBy).toBe('versao');
    expect(plague?.reasons["versao nao aceita ('radio edit')"]).toBeGreaterThan(0);
  });

  it('duração da linha diferente da do arquivo: recusada pela versão, com a duração no diagnóstico', () => {
    const hora = diagnosticoDe('Kobosil - Hora');
    expect(hora?.rejectedBy).toBe('versao');
    expect(hora?.duration).toBe(418);
    expect(hora?.reasons['duracao diferente (3:10, a linha pede 6:58)']).toBeGreaterThan(0);
  });

  it('sem MP3: nenhum arquivo cumpre as duas regras', () => {
    expect(soAzyr.codigo, soAzyr.saida).toBe(0);
    const d = doTipo(lerEventos(noAmbiente(amb, 'lotes', 'eventos-azyr.jsonl')), 'item.diagnostic');
    expect(d[0]?.rejectedBy).toBe('versao-e-formato');
    const resultado = linhas(noAmbiente(amb, 'lotes', 'resultado-azyr.txt'));
    expect(linhasQueCasam(resultado, /nenhum arquivo cumpre a versao e o formato juntos/)).toHaveLength(1);
  });

  it('-Versoes inválido: sai com 4', () => {
    expect(invalida.codigo, invalida.saida).toBe(4);
  });
});

describe.concurrent('lote: -SoAnalisar', () => {
  let amb: Ambiente;
  let primeira: Resultado;
  let criouLotes: boolean;

  /** Cada análise usa a sua lista: os testes rodam em paralelo. */
  const analisar = (lista: readonly string[], nome: string, extra: string[] = []) =>
    iniciarMotor(amb, ['-Lista', escreverLista(amb, lista, nome), '-SoAnalisar', ...extra]).fim;

  function analiseOk(r: Resultado): AnaliseListaOk {
    const analise = lerAnaliseLista(r.stdout);
    if (!analise.ok) throw new Error(analise.error);
    return analise;
  }

  beforeAll(async () => {
    amb = await novoAmbiente({ arquivos: CATALOGO });
    primeira = await analisar(
      [
        '# comentario',
        '01. Azyr - No Escape',
        '',
        'Byørn – 2 LOUD',
        'azyr - no escape',
        'So Um Titulo',
        'Novah - Bye Bye (NOVAH Remix)',
      ],
      'primeira.txt',
    );
    criouLotes = existe(amb, 'lotes');
  }, LIMITE_DO_BLOCO_MS);

  it('devolve um JSON só na saída padrão, sem criar lotes\\', () => {
    expect(primeira.codigo, primeira.saida).toBe(0);
    expect(analiseOk(primeira).ok).toBe(true);
    expect(criouLotes).toBe(false);
  });

  it('separa artista, título e mix, com o número da linha de origem', { timeout: 60_000 }, async () => {
    const j = analiseOk(
      await analisar(
        ['# comentario', '01. Azyr - No Escape', '', 'RIOT CODE - Direct It To The Roof (Azyr Remix)'],
        'separa.txt',
      ),
    );

    expect(j.total).toBe(2);
    expect(j.lines[0]).toMatchObject({ sourceLine: 2, line: 'Azyr - No Escape', artist: 'Azyr', title: 'No Escape' });
    expect(j.lines[1]).toMatchObject({ sourceLine: 4, mix: 'Azyr Remix', original: false });
  });

  it('marca repetidas, avisos e remixer', { timeout: 60_000 }, async () => {
    const j = analiseOk(
      await analisar(
        ['Azyr - No Escape', 'azyr - no escape', 'So Um Titulo', 'Novah - Bye Bye (NOVAH Remix)'],
        'marca.txt',
      ),
    );

    expect(j.unique).toBe(3);
    expect(j.duplicates).toBe(1);
    expect(j.lines[1]).toMatchObject({ status: 'repetida', duplicateOf: 1 });
    expect(j.lines[2]?.warnings[0]).toContain("sem ' - '");
    expect(j.lines[3]?.remixer).toBe(true);
  });

  it('devolve a duração do fim da linha (null sem duração), sem ela na linha', { timeout: 60_000 }, async () => {
    const j = analiseOk(await analisar(['Creeds - Push Up (Extended Mix) 6:58', 'Azyr - No Escape'], 'duracao.txt'));

    expect(j.lines[0]).toMatchObject({ line: 'Creeds - Push Up (Extended Mix)', duration: 418 });
    expect(j.lines[1]?.duration).toBeNull();
  });

  it('mantém acentos no JSON', { timeout: 60_000 }, async () => {
    const j = analiseOk(await analisar(['Byørn – 2 LOUD'], 'acentos.txt'));

    expect(j.lines[0]?.line).toBe('Byørn - 2 LOUD');
  });

  it('marca o que já foi feito numa execução anterior da mesma lista', { timeout: LIMITE_DO_BLOCO_MS }, async () => {
    const lote = await rodar(amb, ['Azyr - No Escape'], [], 'feita.txt');
    expect(lote.codigo, lote.saida).toBe(0);

    const j = analiseOk(await analisar(['Azyr - No Escape', 'Creeds - Push Up (Original Mix)'], 'feita.txt'));

    expect(j.lines[0]).toMatchObject({ status: 'ja feita', previous: 'baixada' });
    expect(j.lines[1]?.status).toBe('nova');
    expect(j.alreadyDone).toBe(1);
    expect(j.toProcess).toBe(1);
  });

  it('grava em arquivo com -SaidaAnalise', { timeout: 60_000 }, async () => {
    const saida = noAmbiente(amb, 'analise.json');

    const a = await analisar(['Azyr - No Escape'], 'arquivo.txt', ['-SaidaAnalise', saida]);

    expect(a.codigo, a.saida).toBe(0);
    const j = lerAnaliseLista(readFileSync(saida, 'utf8'));
    expect(j).toMatchObject({ ok: true, lines: [{ artist: 'Azyr' }] });
  });

  it('CSV inválido: ok=false e código 4', { timeout: 60_000 }, async () => {
    const a = await analisar(['a,b', '1,2'], 'ruim.csv');

    expect(a.codigo, a.saida).toBe(4);
    const j = lerAnaliseLista(a.stdout);
    expect(j.ok).toBe(false);
    expect(j.ok ? '' : j.error).toContain('CSV sem colunas');
  });

  it('lista inexistente: ok=false e código 4, ainda em JSON', { timeout: 60_000 }, async () => {
    const a = await iniciarMotor(amb, ['-Lista', 'nao-existe.txt', '-SoAnalisar']).fim;

    expect(a.codigo, a.saida).toBe(4);
    expect(lerAnaliseLista(a.stdout).ok).toBe(false);
  });
});
