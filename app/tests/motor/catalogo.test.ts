// A conferência dos títulos no catálogo (MusicBrainz falso), dentro do lote: o que muda na busca, na ordem, nos
// eventos e no cache em disco.
import { describe, expect, it } from 'vitest';
import { gravacoes, Mundo, naPasta } from '../dubles/motor-falso';

const DIA = 24 * 60 * 60_000;
const SONDA = 'artistname:"daft punk"';

/** artista → o que o MusicBrainz devolve para a busca das faixas dele; o resto vem vazio. */
function catalogo(mundo: Mundo, porArtista: Record<string, unknown>): void {
  mundo.musicBrainz.responder = (consulta) => {
    if (consulta === SONDA) return gravacoes('Daft Punk', ['One More Time']);
    const artista = /^artistname:"(.*)"$/.exec(consulta)?.[1] ?? '';
    return porArtista[artista] ?? { count: 0, recordings: [] };
  };
}

const rodar = (mundo: Mundo, argumentos: string[] = []) => mundo.rodar(argumentos, { catalogo: true });

const resultados = (mundo: Mundo) =>
  Object.fromEntries(mundo.eventosDe('catalog.result').map((e) => [e.line, e.result]));

const textos = (mundo: Mundo) => mundo.slskd.buscas.map((b) => b.texto);

describe('catálogo', () => {
  it('confirma o título que existe e conta o progresso', async () => {
    const mundo = new Mundo(['Vendex - Hora']);
    catalogo(mundo, { Vendex: gravacoes('Vendex', ['Hora (Original Mix)']) });

    expect(await rodar(mundo)).toBe(0);

    expect(resultados(mundo)).toEqual({ 'Vendex - Hora': 'OK' });
    expect(mundo.eventosDe('catalog.progress').map((e) => [e.done, e.total])).toEqual([
      [0, 1],
      [1, 1],
    ]);
    expect(mundo.disco.linhas(naPasta('lotes', 'catalogo-teste.txt')).at(-1)).toBe('OK\tVendex - Hora');
  });

  it('corrige o título incompleto e busca com o corrigido', async () => {
    const mundo = new Mundo(['Kobosil - Vengeance']);
    catalogo(mundo, { Kobosil: gravacoes('Kobosil', ['Vengeance Of The Masked']) });

    await rodar(mundo);

    expect(mundo.eventosDe('catalog.result')).toEqual([
      expect.objectContaining({
        result: 'CORRIGIDO',
        line: 'Kobosil - Vengeance',
        searchLine: 'Kobosil - Vengeance Of The Masked',
      }),
    ]);
    expect(textos(mundo)[0]).toBe('Kobosil Vengeance Of The Masked');
    // o título da lista continua como reserva
    expect(textos(mundo)).toContain('Kobosil Vengeance');
    // a memória e o relatório continuam com a linha original
    expect(mundo.status()).toEqual({ 'Kobosil - Vengeance': 'NAO ENCONTRADA' });
  });

  it('o que não existe no catálogo vai para o fim da fila', async () => {
    const mundo = new Mundo(['Blazy - Inexistente', 'Vendex - Hora']);
    catalogo(mundo, {
      Blazy: gravacoes('Blazy', ['Outra Coisa']),
      Vendex: gravacoes('Vendex', ['Hora']),
    });

    await rodar(mundo, ['-Buscas', '1']);

    expect(resultados(mundo)).toEqual({ 'Blazy - Inexistente': 'NAO EXISTE', 'Vendex - Hora': 'OK' });
    expect(textos(mundo)[0]).toBe('Vendex Hora');
    expect(textos(mundo)).toContain('Blazy Inexistente');
    expect(mundo.resultado().map((l) => l.split('\t')[1])).toEqual(['Vendex - Hora', 'Blazy - Inexistente']);
    expect(mundo.resultado()[1]).toContain("titulo nao existe no catalogo de 'Blazy'");
  });

  it('com -PularForaDoCatalogo, nem busca o que não existe', async () => {
    const mundo = new Mundo(['Blazy - Inexistente']);
    catalogo(mundo, { Blazy: gravacoes('Blazy', ['Outra Coisa']) });

    expect(await rodar(mundo, ['-PularForaDoCatalogo'])).toBe(0);

    expect(textos(mundo)).toEqual([]);
    expect(mundo.resultado()[0]).toMatch(/^NAO ENCONTRADA\tBlazy - Inexistente\tnao buscada: titulo nao existe/);
  });

  it('com o catálogo do artista cortado, não afirma que o título não existe', async () => {
    const mundo = new Mundo(['Vegas - Inexistente']);
    catalogo(mundo, { Vegas: gravacoes('Vegas', ['Outra Coisa'], 1000) });

    await rodar(mundo, ['-PularForaDoCatalogo']);

    expect(resultados(mundo)).toEqual({ 'Vegas - Inexistente': 'NAO CONFIRMADO' });
    expect(textos(mundo)).toContain('Vegas Inexistente');
  });

  it('sem o artista no MusicBrainz, faz a busca normal', async () => {
    const mundo = new Mundo(['Anonimo - Faixa']);
    catalogo(mundo, {});

    await rodar(mundo);

    expect(resultados(mundo)).toEqual({ 'Anonimo - Faixa': 'SEM DADOS' });
    expect(textos(mundo)).toContain('Anonimo Faixa');
  });

  it('com o MusicBrainz indisponível desde o começo, avisa e segue sem conferir', async () => {
    const mundo = new Mundo(['Vendex - Hora']);
    mundo.musicBrainz.responder = () => null;

    expect(await rodar(mundo)).toBe(0);

    expect(mundo.musicBrainz.consultas).toEqual([SONDA]);
    expect(mundo.eventosDe('warning').map((e) => e.code)).toContain('musicbrainz_unavailable');
    expect(mundo.eventosDe('catalog.result')).toEqual([]);
    expect(textos(mundo)).toContain('Vendex Hora');
  });

  it('quando o MusicBrainz cai no meio, as faixas que faltam saem como indisponíveis', async () => {
    const mundo = new Mundo(['Vendex - Hora', 'Blazy - Pulso']);
    mundo.musicBrainz.responder = (consulta) => {
      if (consulta === SONDA) return gravacoes('Daft Punk', ['One More Time']);
      mundo.musicBrainz.noAr = false;
      return null;
    };

    await rodar(mundo);

    expect(resultados(mundo)).toEqual({ 'Vendex - Hora': 'INDISPONIVEL', 'Blazy - Pulso': 'INDISPONIVEL' });
    expect(mundo.musicBrainz.consultas).toHaveLength(2);
    // consulta que falhou não vira cache
    expect(mundo.disco.existe(naPasta('lotes', 'catalogo-mb', 'vendex.tsv'))).toBe(false);
  });

  it('guarda as faixas do artista em disco por 7 dias', async () => {
    const mundo = new Mundo(['Vendex - Hora']);
    catalogo(mundo, { Vendex: gravacoes('Vendex', ['Hora']) });
    const doArtista = () => mundo.musicBrainz.consultas.filter((c) => c === 'artistname:"Vendex"').length;

    await rodar(mundo);
    expect(mundo.disco.linhas(naPasta('lotes', 'catalogo-mb', 'vendex.tsv'))).toEqual(['#total\t1', 'Vendex\tHora']);
    expect(doArtista()).toBe(1);

    mundo.relogio.avancar(6 * DIA);
    await rodar(mundo, ['-Retentar']);
    expect(doArtista()).toBe(1);
    expect(resultados(mundo)).toEqual({ 'Vendex - Hora': 'OK' });

    mundo.relogio.avancar(2 * DIA);
    await rodar(mundo, ['-Retentar']);
    expect(doArtista()).toBe(2);
  });
});
