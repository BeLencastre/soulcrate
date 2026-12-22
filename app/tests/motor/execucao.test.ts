// Uma execução do lote de ponta a ponta, em memória: lista, buscas, downloads, beets, relatórios, eventos e os
// códigos de saída.
import { describe, expect, it } from 'vitest';
import { ErroDoSlskd } from '../../src/motor/portas';
import { arquivo, Mundo, naPasta, resposta } from '../dubles/motor-falso';

const HORA = 'Vendex - Hora';
const PULSO = 'Blazy - Pulso';

const daVendex = () => arquivo('Vendex', 'Vendex - Hora.flac');
const daBlazy = () => arquivo('Blazy', 'Blazy - Pulso.flac');

/** O servidor que tem as duas faixas, cada uma na busca dela. */
function comAsDuas(mundo: Mundo): void {
  mundo.slskd.responder = (texto) => {
    if (texto.includes('Vendex')) return [resposta('ana', [daVendex()])];
    if (texto.includes('Blazy')) return [resposta('bia', [daBlazy()])];
    return [];
  };
}

/** Dois usuários com a mesma faixa; `ana` é tentada primeiro (mais rápida). */
function comDoisUsuarios(mundo: Mundo): void {
  mundo.slskd.responder = () => [
    resposta('ana', [daVendex()], { uploadSpeed: 2000 }),
    resposta('bia', [daVendex()], { uploadSpeed: 1000 }),
  ];
}

const trava = naPasta('lotes', 'estado-lista.lock');

describe('executarLote: caminho feliz', () => {
  it('baixa, importa no beets num lote só e grava relatórios, memória e eventos', async () => {
    const mundo = new Mundo([HORA, PULSO]);
    comAsDuas(mundo);

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA', [PULSO]: 'IMPORTADA' });
    expect(mundo.beets.importacoes).toHaveLength(1);
    expect([...(mundo.beets.importacoes[0] ?? [])].sort()).toEqual([
      '/downloads/Blazy/Blazy - Pulso.flac',
      '/downloads/Vendex/Vendex - Hora.flac',
    ]);
    expect(mundo.disco.linhas(naPasta('lotes', 'estado-lista.tsv'))).toEqual([
      'importada\tvendex hora\tVendex - Hora',
      'importada\tblazy pulso\tBlazy - Pulso',
    ]);
    expect(mundo.disco.existe(trava)).toBe(false);
    expect(mundo.disco.existe(naPasta('lotes', 'nao-baixadas-teste.txt'))).toBe(false);
    expect(mundo.acordado.chamadas).toEqual(['ligar', 'desligar']);

    const eventos = mundo.eventos();
    expect(eventos[0]).toMatchObject({
      type: 'run.start',
      id: 'teste',
      pid: 4321,
      total: 2,
      list: 'lista.txt',
      engine: { name: 'typescript', version: '9.9.9', node: '24.0.0' },
    });
    expect(eventos.at(-1)).toMatchObject({
      type: 'run.end',
      reason: 'completed',
      exitCode: 0,
      summary: { importada: 2 },
    });
    expect(mundo.eventosDe('beets.batch').map((e) => e.phase)).toEqual(['start', 'end']);
    expect(mundo.eventosDe('item.final').map((e) => [e.line, e.status, e.user, e.format])).toEqual([
      [HORA, 'importada', 'ana', 'FLAC'],
      [PULSO, 'importada', 'bia', 'FLAC'],
    ]);
  });

  it('com o beets falhando, a faixa fica "baixada (beets falhou)" e o erro vai para o log', async () => {
    const mundo = new Mundo([HORA]);
    comAsDuas(mundo);
    mundo.beets.resultado = { codigo: 1, saida: ['** erro na faixa', '** erro na faixa', 'outra linha'] };

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.status()).toEqual({ [HORA]: 'BAIXADA (BEETS FALHOU)' });
    expect(mundo.disco.linhas(naPasta('lotes', 'beets-teste.log'))).toEqual([
      expect.stringMatching(/^==== lote \d\d:\d\d:\d\d \(codigo 1\)$/),
      '** erro na faixa',
      '** erro na faixa',
      'outra linha',
    ]);
    expect(mundo.eventosDe('beets.batch')[1]).toMatchObject({
      ok: false,
      errors: ['** erro na faixa'],
      log: 'lotes/beets-teste.log',
    });
  });

  it('com -SemBeets, não lê a biblioteca nem importa', async () => {
    const mundo = new Mundo([HORA]);
    comAsDuas(mundo);

    expect(await mundo.rodar(['-SemBeets'])).toBe(0);

    expect(mundo.status()).toEqual({ [HORA]: 'BAIXADA' });
    expect(mundo.beets.leituras).toBe(0);
    expect(mundo.beets.importacoes).toEqual([]);
  });

  it('pede a varredura quando o slskd compartilha zero arquivos', async () => {
    const mundo = new Mundo([HORA]);
    comAsDuas(mundo);
    mundo.slskd.compartilhados = 0;

    await mundo.rodar();

    expect(mundo.slskd.varreduras).toBe(1);
  });
});

describe('executarLote: o que já existe', () => {
  it('pula o que está na biblioteca e o que foi feito antes, sem buscar', async () => {
    const mundo = new Mundo([HORA, PULSO]);
    mundo.beets.biblioteca = ['7|||Vendex|||Hora'];
    mundo.disco.gravar(naPasta('lotes', 'estado-lista.tsv'), 'importada\tblazy pulso\tBlazy - Pulso\r\n');

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.status()).toEqual({ [HORA]: 'JA NA BIBLIOTECA', [PULSO]: 'JA FEITA' });
    expect(mundo.slskd.buscas).toEqual([]);
    expect(mundo.eventosDe('run.skip')[0]).toMatchObject({
      alreadyDone: 1,
      inLibrary: 1,
      toProcess: 0,
      libraryChecked: true,
    });
  });

  it('sem conseguir ler a biblioteca, não pula nada por ela', async () => {
    const mundo = new Mundo([HORA]);
    comAsDuas(mundo);
    mundo.beets.biblioteca = null;

    await mundo.rodar();

    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
    expect(mundo.eventosDe('run.skip')[0]).toMatchObject({ libraryChecked: false, toProcess: 1 });
  });

  it('só tenta de novo o que não foi encontrado com -Retentar', async () => {
    const mundo = new Mundo([HORA]);
    comAsDuas(mundo);
    mundo.disco.gravar(naPasta('lotes', 'estado-lista.tsv'), 'nao encontrada\tvendex hora\tVendex - Hora\r\n');

    await mundo.rodar();
    expect(mundo.status()).toEqual({ [HORA]: 'JA FEITA' });

    await mundo.rodar(['-Retentar']);
    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
  });
});

describe('executarLote: configuração e slskd no começo', () => {
  it('com o slskd fora, tenta 12 vezes de 10 em 10 s e sai com o código 3', async () => {
    const mundo = new Mundo([HORA]);
    mundo.slskd.erroDaAplicacao = new ErroDoSlskd('sem resposta do slskd (ECONNREFUSED)', 0);

    expect(await mundo.rodar()).toBe(3);

    expect(mundo.slskd.chamadasDeAplicacao).toBe(12);
    expect(new Set(mundo.relogio.esperas)).toEqual(new Set([10_000]));
    expect(mundo.eventos().at(-1)).toMatchObject({ type: 'run.end', reason: 'slskd_down', exitCode: 3 });
    expect(mundo.disco.existe(trava)).toBe(false);
  });

  it.each([401, 403])('com a chave recusada (HTTP %i), sai na hora com o código 4', async (status) => {
    const mundo = new Mundo([HORA]);
    mundo.slskd.erroDaAplicacao = new ErroDoSlskd(`o slskd respondeu HTTP ${status}`, status);

    expect(await mundo.rodar()).toBe(4);

    expect(mundo.slskd.chamadasDeAplicacao).toBe(1);
    expect(mundo.eventos().at(-1)).toMatchObject({ reason: 'config', exitCode: 4 });
    expect(mundo.disco.existe(trava)).toBe(false);
  });

  it('sem a chave da API, sai com o código 4', async () => {
    const mundo = new Mundo([HORA]);
    mundo.disco.apagar(naPasta('.env'));

    expect(await mundo.rodar()).toBe(4);
    expect(mundo.tela.tudo).toContain('API key do slskd nao encontrada');
  });

  it('com a lista inexistente, sai com o código 4', async () => {
    const mundo = new Mundo();

    expect(await mundo.rodar()).toBe(4);

    expect(mundo.eventos()).toEqual([expect.objectContaining({ type: 'run.end', reason: 'config', exitCode: 4 })]);
    expect(mundo.tela.tudo).toContain('Arquivo de lista nao encontrado');
  });

  it('com a lista só de comentários, sai com o código 4', async () => {
    const mundo = new Mundo(['# nada aqui', '']);

    expect(await mundo.rodar()).toBe(4);
    expect(mundo.tela.tudo).toContain('A lista esta vazia');
  });

  it('com outra execução dona da lista, sai com o código 5 sem mexer na trava', async () => {
    const mundo = new Mundo([HORA]);
    const daOutra = '200\t2026-12-22T09:00:00\toutra\n';
    mundo.disco.gravar(trava, daOutra);
    mundo.processos = { 200: 'powershell' };

    expect(await mundo.rodar()).toBe(5);

    expect(mundo.disco.texto(trava)).toBe(daOutra);
    expect(mundo.eventos()).toEqual([expect.objectContaining({ type: 'run.end', reason: 'locked', exitCode: 5 })]);
    expect(mundo.slskd.buscas).toEqual([]);
  });
});

describe('executarLote: parar no meio', () => {
  it('com o arquivo de parada, grava os relatórios e sai com o código 2', async () => {
    const mundo = new Mundo([HORA, PULSO]);
    const parada = naPasta('parar.flag');
    mundo.relogio.aoDormir = () => {
      if (mundo.slskd.buscas.length > 0) mundo.disco.gravar(parada, '');
    };

    expect(await mundo.rodar(['-ArquivoParada', 'parar.flag'])).toBe(2);

    expect(mundo.eventosDe('run.stopping')).toEqual([expect.objectContaining({ reason: 'user' })]);
    expect(mundo.eventos().at(-1)).toMatchObject({ type: 'run.end', reason: 'user', exitCode: 2 });
    expect(mundo.resultado()).toHaveLength(2);
    expect(mundo.disco.existe(parada)).toBe(false);
    expect(mundo.disco.existe(trava)).toBe(false);
    expect(mundo.acordado.chamadas).toEqual(['ligar', 'desligar']);
  });

  it('interrompido (Ctrl+C), grava os relatórios e sai com o código 130', async () => {
    const mundo = new Mundo([HORA]);
    mundo.relogio.aoDormir = () => {
      mundo.interrompido = true;
    };

    expect(await mundo.rodar()).toBe(130);

    expect(mundo.eventos().at(-1)).toMatchObject({ type: 'run.end', reason: 'interrupted', exitCode: 130 });
    expect(mundo.resultado()).toHaveLength(1);
  });

  it('com o slskd caindo no meio, desiste depois de 20 erros seguidos (código 3)', async () => {
    const mundo = new Mundo([HORA]);
    mundo.slskd.erroDaBusca = () => new ErroDoSlskd('sem resposta do slskd (ECONNRESET)', 0);

    expect(await mundo.rodar()).toBe(3);

    const avisos = mundo.eventosDe('warning').filter((e) => e.code === 'slskd_unreachable');
    expect(avisos.map((e) => e.streak)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(mundo.relogio.esperas.filter((ms) => ms === 15_000)).toHaveLength(19);
    expect(mundo.eventos().at(-1)).toMatchObject({ reason: 'slskd_down', exitCode: 3 });
  });

  it('um erro isolado do slskd não derruba o lote', async () => {
    const mundo = new Mundo([HORA]);
    comAsDuas(mundo);
    let falhas = 0;
    mundo.slskd.erroDaBusca = () => (falhas++ === 0 ? new ErroDoSlskd('sem resposta do slskd', 0) : null);

    expect(await mundo.rodar()).toBe(0);
    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
  });

  it('uma busca recusada com HTTP 400 é ignorada, sem contar como slskd fora', async () => {
    const mundo = new Mundo([HORA]);
    mundo.slskd.erroDaBusca = () => new ErroDoSlskd('o slskd respondeu HTTP 400', 400);

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.eventosDe('warning').every((e) => e.code === 'search_invalid')).toBe(true);
    expect(mundo.status()).toEqual({ [HORA]: 'NAO ENCONTRADA' });
    expect(mundo.resultado()[0]).toContain('o slskd recusou algumas buscas');
  });
});

describe('executarLote: buscas vazias e a busca de teste', () => {
  it('sem resposta nem na busca de teste, pausa as buscas e tenta de novo depois', async () => {
    const mundo = new Mundo([HORA]);
    let bloqueado = true;
    mundo.slskd.responder = () => (bloqueado ? [] : [resposta('ana', [daVendex()])]);
    mundo.relogio.aoDormir = () => {
      // o bloqueio acaba durante a pausa
      if (mundo.relogio.agora() - (mundo.slskd.buscas.at(-1)?.quando ?? 0) > 10 * 60_000) bloqueado = false;
    };

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.eventosDe('search.check').map((e) => [e.phase, e.query, 'blocked' in e && e.blocked])).toEqual([
      ['start', 'daft punk', false],
      ['end', 'daft punk', true],
    ]);
    expect(mundo.eventosDe('search.paused')).toEqual([expect.objectContaining({ minutes: 15, reason: 'bloqueio' })]);
    const teste = mundo.slskd.buscas.findIndex((b) => b.texto === 'daft punk');
    const [doTeste, depois] = mundo.slskd.buscas.slice(teste, teste + 2);
    expect((depois?.quando ?? 0) - (doTeste?.quando ?? 0)).toBeGreaterThanOrEqual(15 * 60_000);
    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
  });

  it('com a busca de teste respondendo, não pausa: a faixa é que ninguém tem', async () => {
    const mundo = new Mundo([HORA]);
    mundo.slskd.responder = (texto) => (texto === 'daft punk' ? [resposta('ana', [])] : []);

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.eventosDe('search.check')[1]).toMatchObject({ phase: 'end', blocked: false, responses: 1 });
    expect(mundo.eventosDe('search.paused')).toEqual([]);
    expect(mundo.resultado()).toEqual([`NAO ENCONTRADA\t${HORA}\tninguem tem (0 respostas)`]);
    expect(mundo.disco.linhas(naPasta('lotes', 'nao-baixadas-teste.txt'))).toEqual([HORA]);
    expect(mundo.eventosDe('item.diagnostic')).toHaveLength(1);
  });

  it('usa como teste a busca que já voltou com 20 ou mais respostas', async () => {
    const mundo = new Mundo([HORA, 'Omiki - Sumida']);
    const muitas = Array.from({ length: 20 }, (_, i) => resposta(`usuario${i}`, [daVendex()]));
    mundo.slskd.responder = (texto) => (texto === 'Vendex Hora' ? muitas : []);

    expect(await mundo.rodar(['-Buscas', '1', '-SemBuscaArtista'])).toBe(0);

    expect(mundo.eventosDe('search.check').map((e) => e.query)).toEqual(['Vendex Hora', 'Vendex Hora']);
    expect(mundo.status()['Omiki - Sumida']).toBe('NAO ENCONTRADA');
  });
});

describe('executarLote: o motivo quando nada serve', () => {
  it('avisa do formato recusado mesmo quando o arquivo chega depois de centenas de outros recusados', async () => {
    const mundo = new Mundo([HORA]);
    const previas = Array.from({ length: 300 }, (_, i) => arquivo(`previas${i}`, 'Vendex - Hora.flac', { length: 30 }));
    const soOFormato = arquivo('mp3', 'Vendex - Hora.mp3', { bitRate: 320 });
    mundo.slskd.responder = () => [resposta('ana', [...previas, soOFormato])];

    expect(await mundo.rodar(['-SemBuscaArtista'])).toBe(0);

    expect(mundo.resultado().join()).toContain('existe, mas so em formato/qualidade recusados');
    const [diagnostico] = mundo.eventosDe('item.diagnostic');
    expect(diagnostico?.closest[0]).toMatchObject({ score: 4, file: soOFormato.filename });
  });
});

describe('executarLote: downloads', () => {
  it.each([
    ['ainda não apareceu', false],
    ['está pela metade', true],
  ])('o slskd diz que concluiu e o arquivo %s: espera e importa', async (_, apareceAosPoucos) => {
    const mundo = new Mundo([HORA]);
    mundo.slskd.responder = () => [resposta('ana', [daVendex()])];
    mundo.slskd.demoraParaMover = 14_000;
    mundo.slskd.apareceAosPoucos = apareceAosPoucos;
    const comecou = mundo.relogio.agora();

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
    expect(mundo.relogio.agora() - comecou).toBeGreaterThanOrEqual(14_000);
    expect(mundo.beets.importacoes).toHaveLength(1);
  });

  it('se o arquivo nunca chega, desiste depois de um tempo e diz onde procurou', async () => {
    const mundo = new Mundo([HORA]);
    mundo.slskd.responder = () => [resposta('ana', [daVendex()])];
    mundo.slskd.demoraParaMover = Number.POSITIVE_INFINITY;

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.status()).toEqual({ [HORA]: 'BAIXADA' });
    expect(mundo.resultado().join()).toContain('o arquivo nao foi localizado em');
    expect(mundo.beets.importacoes).toEqual([]);
  });

  it('quando o download falha, cancela e troca de usuário', async () => {
    const mundo = new Mundo([HORA]);
    comDoisUsuarios(mundo);
    mundo.slskd.estadoDoDownload = (usuario) => (usuario === 'ana' ? 'Completed, Errored' : 'Completed, Succeeded');

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.slskd.downloads.map((d) => d.usuario)).toEqual(['ana', 'bia']);
    expect(mundo.slskd.cancelados).toEqual(['ana']);
    expect(mundo.eventosDe('item.attemptFailed')).toEqual([
      expect.objectContaining({ user: 'ana', attempt: 1, reason: 'ana: Completed, Errored' }),
    ]);
    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
    expect(mundo.tela.tudo).toContain('Usuarios que travaram (evitados nas faixas seguintes): ana x1');
  });

  it('quando ninguém aceita enfileirar, a faixa fica como "falhou"', async () => {
    const mundo = new Mundo([HORA]);
    comDoisUsuarios(mundo);
    mundo.slskd.erroDoDownload = () => new ErroDoSlskd('o slskd respondeu HTTP 500', 500);

    expect(await mundo.rodar()).toBe(0);

    expect(mundo.resultado()).toEqual([`FALHOU\t${HORA}\tnenhum usuario aceitou`]);
    expect(mundo.eventosDe('item.attemptFailed').map((e) => e.reason)).toEqual([
      'nao enfileirou: o slskd respondeu HTTP 500',
      'nao enfileirou: o slskd respondeu HTTP 500',
    ]);
  });

  it('na fila remota por mais de 4 min, tenta o próximo usuário', async () => {
    const mundo = new Mundo([HORA]);
    comDoisUsuarios(mundo);
    mundo.slskd.estadoDoDownload = (usuario) => (usuario === 'ana' ? 'Queued, Remotely' : 'Completed, Succeeded');

    expect(await mundo.rodar()).toBe(0);

    const [ana, bia] = mundo.slskd.downloads;
    const espera = (bia?.quando ?? 0) - (ana?.quando ?? 0);
    expect(espera).toBeGreaterThan(4 * 60_000);
    expect(espera).toBeLessThan(5 * 60_000);
    expect(mundo.eventosDe('item.attemptFailed')[0]?.reason).toMatch(/^fila longa em ana \(>4 min\)$/);
    expect(mundo.eventosDe('item.status').some((e) => e.remoteQueued)).toBe(true);
    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
  });

  it('com o último usuário na fila, espera o -FilaUltimoMin antes de desistir', async () => {
    const mundo = new Mundo([HORA]);
    comAsDuas(mundo);
    mundo.slskd.estadoDoDownload = () => 'Queued, Remotely';

    expect(await mundo.rodar()).toBe(0);

    const inicio = mundo.slskd.downloads[0]?.quando ?? 0;
    expect(mundo.relogio.agora() - inicio).toBeGreaterThan(30 * 60_000);
    expect(mundo.status()).toEqual({ [HORA]: 'FALHOU' });
  });

  it('transferência que some da fila por mais de 1 min é trocada', async () => {
    const mundo = new Mundo([HORA]);
    comDoisUsuarios(mundo);
    mundo.slskd.estadoDoDownload = (usuario) => (usuario === 'ana' ? '' : 'Completed, Succeeded');

    await mundo.rodar();

    expect(mundo.eventosDe('item.attemptFailed')[0]?.reason).toBe('transferencia sumiu da fila (ana)');
    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
  });

  it('transferência que passa do -DownloadMaxMin é cancelada', async () => {
    const mundo = new Mundo([HORA]);
    comDoisUsuarios(mundo);
    mundo.slskd.estadoDoDownload = (usuario) => (usuario === 'ana' ? 'InProgress' : 'Completed, Succeeded');

    await mundo.rodar(['-DownloadMaxMin', '2']);

    expect(mundo.eventosDe('item.attemptFailed')[0]?.reason).toBe('tempo esgotado em ana (>2 min)');
    expect(mundo.slskd.cancelados).toEqual(['ana']);
    expect(mundo.status()).toEqual({ [HORA]: 'IMPORTADA' });
  });
});
