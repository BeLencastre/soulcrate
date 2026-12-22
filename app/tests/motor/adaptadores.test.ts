// Os adaptadores de rede do motor (slskd e MusicBrainz), com o `fetch` trocado: nada sai da máquina.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { musicBrainzHttp } from '../../src/motor/adaptadores/musicbrainz';
import { escaparUrl, slskdHttp } from '../../src/motor/adaptadores/slskd';
import { ErroDoSlskd } from '../../src/motor/portas';
import { RelogioFalso } from '../dubles/motor-falso';

afterEach(() => {
  vi.unstubAllGlobals();
});

type Saida = Response | Error;

/** Um `fetch` que responde na ordem dada; a última resposta se repete. */
function fetchFalso(...saidas: (() => Saida)[]) {
  const falso = vi.fn(async (endereco: string, opcoes?: RequestInit) => {
    const chamada = falso.mock.calls.length - 1;
    const saida = (saidas[chamada] ?? saidas.at(-1))?.();
    if (saida === undefined) throw new Error(`fetch sem resposta: ${endereco} ${opcoes?.method ?? 'GET'}`);
    if (saida instanceof Error) throw saida;
    return saida;
  });
  vi.stubGlobal('fetch', falso);
  return falso;
}

const json =
  (corpo: unknown, status = 200) =>
  () =>
    new Response(JSON.stringify(corpo), { status });
const semRede = () => () => new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
const http = (status: number) => () => new Response('', { status });

describe('escaparUrl', () => {
  it("escapa como o EscapeDataString, inclusive ! ' ( ) *", () => {
    expect(escaparUrl("a b!'()*-_.~/&ç")).toBe('a%20b%21%27%28%29%2A-_.~%2F%26%C3%A7');
  });
});

describe('MusicBrainz por HTTP', () => {
  it('manda o User-Agent com o contato e a consulta escapada', async () => {
    const falso = fetchFalso(json({ recordings: [] }));

    await musicBrainzHttp(new RelogioFalso(), 'alguem@exemplo.test', 'http://mb.test/r').gravacoes('a b(c)', 25, 100);

    expect(falso).toHaveBeenCalledWith(
      'http://mb.test/r?fmt=json&limit=25&offset=100&query=a%20b%28c%29',
      expect.objectContaining({
        headers: {
          Accept: 'application/json',
          'User-Agent': 'soulcrate-baixar-lista/1.1 ( alguem@exemplo.test )',
        },
      }),
    );
  });

  it('espera 1,1 s entre uma requisição e a outra', async () => {
    fetchFalso(json({ recordings: [] }));
    const relogio = new RelogioFalso();
    const mb = musicBrainzHttp(relogio, '');

    await mb.gravacoes('a', 1, 0);
    expect(relogio.esperas).toEqual([]);
    await mb.gravacoes('b', 1, 0);
    relogio.avancar(400);
    await mb.gravacoes('c', 1, 0);

    expect(relogio.esperas).toEqual([1100, 700]);
  });

  it.each([503, 429])('com HTTP %i, espera e repete', async (status) => {
    const falso = fetchFalso(http(status), http(status), json({ count: 1 }));
    const relogio = new RelogioFalso();

    const r = await musicBrainzHttp(relogio, '').gravacoes('a', 1, 0);

    expect(r).toEqual({ count: 1 });
    expect(falso).toHaveBeenCalledTimes(3);
    expect(relogio.esperas).toEqual([2000, 4000]);
  });

  it.each([400, 404])('com HTTP %i, devolve null sem repetir nem contar como queda', async (status) => {
    const falso = fetchFalso(http(status));
    const mb = musicBrainzHttp(new RelogioFalso(), '');

    for (let i = 0; i < 4; i++) expect(await mb.gravacoes('a', 1, 0)).toBeNull();

    expect(falso).toHaveBeenCalledTimes(4);
    expect(mb.disponivel()).toBe(true);
  });

  it('desiste do serviço depois de 3 consultas sem resposta', async () => {
    const falso = fetchFalso(semRede());
    const mb = musicBrainzHttp(new RelogioFalso(), '');

    await mb.gravacoes('a', 1, 0);
    await mb.gravacoes('b', 1, 0);
    expect(mb.disponivel()).toBe(true);
    await mb.gravacoes('c', 1, 0);
    expect(mb.disponivel()).toBe(false);
    expect(await mb.gravacoes('d', 1, 0)).toBeNull();

    // 3 tentativas por consulta; a quarta consulta nem sai
    expect(falso).toHaveBeenCalledTimes(9);
  });

  it('um sucesso zera a contagem de falhas', async () => {
    const tres = [semRede(), semRede(), semRede()];
    fetchFalso(...tres, ...tres, json({}), ...tres, ...tres, json({}));
    const mb = musicBrainzHttp(new RelogioFalso(), '');

    for (let i = 0; i < 5; i++) await mb.gravacoes('a', 1, 0);

    expect(mb.disponivel()).toBe(true);
  });

  it('resposta com "error" vira null', async () => {
    fetchFalso(json({ error: 'consulta invalida' }));

    expect(await musicBrainzHttp(new RelogioFalso(), '').gravacoes('a', 1, 0)).toBeNull();
  });
});

describe('slskd por HTTP', () => {
  const slskd = () => slskdHttp('http://slskd.test', 'chavedeteste');

  it('manda a chave e o corpo da busca', async () => {
    const falso = fetchFalso(http(200));
    const corpo = {
      id: 'x',
      searchText: 'a',
      filterResponses: true,
      minimumResponseFileCount: 1,
      fileLimit: 10,
      searchTimeout: 1000,
      responseLimit: 5,
    };

    await slskd().criarBusca(corpo);

    expect(falso).toHaveBeenCalledWith(
      'http://slskd.test/api/v0/searches',
      expect.objectContaining({
        method: 'POST',
        headers: { 'X-API-Key': 'chavedeteste', 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(corpo),
      }),
    );
  });

  it('escapa o nome do usuário nas rotas de transferência', async () => {
    const falso = fetchFalso(http(200));

    await slskd().baixar('dj (br)/x', 'pasta\\a.flac', 10);
    await slskd().cancelarTransferencia('dj (br)/x', 'id-1');

    const base = 'http://slskd.test/api/v0/transfers/downloads/dj%20%28br%29%2Fx';
    expect(falso.mock.calls.map(([endereco, o]) => [o?.method, endereco, o?.body])).toEqual([
      ['POST', base, JSON.stringify([{ filename: 'pasta\\a.flac', size: 10 }])],
      ['DELETE', `${base}/id-1?remove=true`, null],
    ]);
  });

  it.each([400, 401, 404, 500])('HTTP %i vira ErroDoSlskd com o status', async (status) => {
    fetchFalso(http(status));

    const erro = await slskd()
      .aplicacao()
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(ErroDoSlskd);
    expect(erro).toMatchObject({ status, message: `o slskd respondeu HTTP ${status}` });
  });

  it('sem resposta, o status é 0 e a mensagem traz o código da rede', async () => {
    fetchFalso(semRede());

    await expect(slskd().aplicacao()).rejects.toMatchObject({
      status: 0,
      message: 'sem resposta do slskd (ECONNREFUSED)',
    });
  });

  it('listas vazias, um objeto solto ou corpo vazio viram listas', async () => {
    fetchFalso(json([]), json({ username: 'a' }), http(200));

    expect(await slskd().respostas('1')).toEqual([]);
    expect(await slskd().transferencias()).toEqual([{ username: 'a' }]);
    expect(await slskd().respostas('2')).toEqual([]);
  });

  it('corpo vazio onde se espera um objeto vira {}', async () => {
    fetchFalso(http(200));

    expect(await slskd().aplicacao()).toEqual({});
  });
});
