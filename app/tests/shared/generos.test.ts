// A lista fechada de gêneros e as regras por artista (src/shared/generos.ts, ADR 0008), e o contrato com o plugin
// pastas.py: os dois lados leem os mesmos arquivos e têm de andar juntos.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ARQUIVO_DA_LISTA,
  ARQUIVO_DAS_REGRAS,
  chaveDoArtista,
  comRegra,
  ehOrigem,
  escolhaNaLista,
  lerListaDeGeneros,
  lerRegras,
  ORIGENS,
  textoDasRegras,
} from '../../src/shared/generos';

const RAIZ = join(import.meta.dirname, '..', '..', '..');
const LISTA = lerListaDeGeneros(readFileSync(join(RAIZ, ...ARQUIVO_DA_LISTA), 'utf8'));
const PLUGIN = readFileSync(join(RAIZ, 'soulbeet', 'beets-plugins', 'pastas.py'), 'utf8');
const de = (nome: string) => LISTA.find((g) => g.nome === nome)?.subgeneros;

describe('a lista do repositório', () => {
  it('tem os gêneros do Beatport e os acréscimos do Soulcrate, em ordem, sem repetir', () => {
    const nomes = LISTA.map((g) => g.nome);
    expect(nomes).toEqual(expect.arrayContaining(['Techno', 'Hard Techno', 'Jazz', 'Brazilian Music']));
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(nomes).toEqual([...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR')));
    expect(de('Techno')).toEqual(expect.arrayContaining(['Bounce', 'Peak Time', 'Peak Time - Driving']));
    expect(de('Hard Techno')).toEqual(['Acid', 'Industrial', 'Schranz']);
    expect(de('Jazz')).toEqual([]);
  });

  it('nenhum nome tem barra (viraria duas pastas)', () => {
    for (const g of LISTA) expect([g.nome, ...g.subgeneros].filter((n) => n.includes('/'))).toEqual([]);
  });

  it('só vale a escolha da lista, com o subgênero do próprio gênero', () => {
    expect(escolhaNaLista(LISTA, { genero: 'Techno', subgenero: 'Bounce' })).toBe(true);
    expect(escolhaNaLista(LISTA, { genero: 'Techno', subgenero: null })).toBe(true);
    expect(escolhaNaLista(LISTA, { genero: 'Techno', subgenero: 'Schranz' })).toBe(false);
    expect(escolhaNaLista(LISTA, { genero: 'Meu Techno', subgenero: null })).toBe(false);
  });

  it('arquivo ilegível ou de uma versão anterior à lista fechada: sem lista', () => {
    for (const ruim of [null, '', 'x{', '[]', '{"versao":1,"generos":[{"pasta":"Techno"}]}', '{"versao":2}']) {
      expect(lerListaDeGeneros(ruim)).toEqual([]);
    }
  });
});

describe('as regras por artista', () => {
  const AZYR = { artista: 'Azyr', genero: 'Hard Techno', subgenero: 'Schranz' };

  it('grava e lê de volta, e preserva o que não conhece', () => {
    const texto = textoDasRegras([AZYR], '{"versao":1,"futuro":{"x":1},"artistas":[]}');
    expect(lerRegras(texto)).toEqual([AZYR]);
    expect(JSON.parse(texto)).toEqual({ versao: 1, futuro: { x: 1 }, artistas: [AZYR] });
    expect(lerRegras(textoDasRegras([], 'lixo'))).toEqual([]);
  });

  it('ignora o que não serve', () => {
    const texto = JSON.stringify({ artistas: [AZYR, null, 3, { artista: ' ', genero: 'X' }, { artista: 'B' }] });
    expect(lerRegras(texto)).toEqual([AZYR]);
    expect(lerRegras(null)).toEqual([]);
  });

  it('uma regra por artista, sem diferenciar maiúsculas e espaços; null tira', () => {
    const uma = comRegra([], ' Vendex ', { genero: 'Jazz', subgenero: null });
    expect(uma).toEqual([{ artista: 'Vendex', genero: 'Jazz', subgenero: null }]);
    const duas = comRegra(uma, 'Azyr', AZYR);
    expect(duas.map((r) => r.artista)).toEqual(['Azyr', 'Vendex']);
    expect(comRegra(duas, 'VENDEX', { genero: 'Techno', subgenero: null })).toHaveLength(2);
    expect(comRegra(duas, 'vendex', null)).toEqual([AZYR]);
    expect(chaveDoArtista('Charlie\u00a0 SPARKS')).toBe('charlie sparks');
  });
});

describe('o contrato com o plugin', () => {
  it('lê o mesmo arquivo de regras, pelo volume /data, e a mesma lista', () => {
    expect(ARQUIVO_DAS_REGRAS).toEqual(['soulbeet', 'data', 'generos-por-artista.json']);
    expect(PLUGIN).toContain('"/data/generos-por-artista.json"');
    expect(PLUGIN).toContain('beatport-generos.json');
  });

  it('o app conhece todas as origens que o plugin grava', () => {
    for (const o of ORIGENS) expect(PLUGIN, o).toContain(`"${o}"`);
    expect(ehOrigem('tag')).toBe(true);
    expect(ehOrigem('outra')).toBe(false);
  });
});
