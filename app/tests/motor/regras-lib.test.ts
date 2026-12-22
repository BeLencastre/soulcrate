// O que o tests/baixar-lista.lib.Tests.ps1 conferia e os casos do regras.json (regras.test.ts) não cobrem.
import { describe, expect, it } from 'vitest';
import { lerEnvDaRaiz } from '../../src/motor/ambiente';
import { avaliarArquivo, FORMATO_POR_NIVEL, type ArquivoRemoto, type Regras } from '../../src/motor/regras/arquivo';
import { acharNaBiblioteca, montarBiblioteca } from '../../src/motor/regras/biblioteca';
import { contemPalavra } from '../../src/motor/regras/grafia';
import { interpretarLinha } from '../../src/motor/regras/linha';
import { lerVersoes } from '../../src/motor/regras/versao';
import { DiscoFalso, naPasta, RAIZ, RelogioFalso } from '../dubles/motor-falso';

/** As opções do lote com os valores padrão. */
const PADRAO: Regras = {
  toleraGrafia: true,
  tituloAproximado: false,
  aceitarAacAiff: false,
  aceitarMp3320: false,
  aceitarMp3Menor: false,
  versoes: null,
  duracaoMinima: 0,
};

const avaliar = (linha: string, arquivo: ArquivoRemoto, regras: Partial<Regras> = {}) =>
  avaliarArquivo(interpretarLinha(linha), { length: 300, bitRate: 0, size: 0, ...arquivo }, { ...PADRAO, ...regras });

describe('tolerância a grafia: erros aceitos pelo tamanho da palavra', () => {
  it.each([
    ['até 4 letras, nenhum', 'abcd', 'abdc', false],
    ['com 5 letras, um', 'power', 'pwoer', true],
    ['com 5 letras, dois não', 'power', 'pwore', false],
    ['com 7 letras, dois', 'abaddon', 'abbadon', true],
  ])('%s: "%s" e "%s"', (_caso, palavra, noArquivo, aceita) => {
    expect(contemPalavra(palavra, [noArquivo], true)).toBe(aceita);
  });
});

describe('formato', () => {
  it('a ordem de preferência é FLAC, WAV, AIFF, MP3 320, AAC e MP3 256', () => {
    expect(FORMATO_POR_NIVEL).toEqual(['FLAC', 'WAV', 'AIFF', 'MP3 320', 'AAC', 'MP3 256/VBR']);
  });

  it.each([
    ['informado pelo usuário, sem a opção', { bitRate: 128 }, false],
    ['estimado pelo tamanho, com a opção', { size: 4_800_000 }, true],
  ])('AAC de qualidade baixa é recusado (bitrate %s)', (_caso, extra, aceitarAacAiff) => {
    const r = avaliar('Azyr - No Escape', { filename: 'Azyr - No Escape.m4a', ...extra }, { aceitarAacAiff });

    expect(r).toEqual({ serve: false, motivo: 'aac 128 kbps (qualidade baixa)', score: 4 });
  });
});

describe('versão: a ordem do card', () => {
  it('a Original Mix fica na posição dela num card com VIP', () => {
    const versoes = lerVersoes('extended,original,club,vip,semnome');

    const r = avaliar('Azyr - No Escape', { filename: 'Azyr - No Escape (Original Mix).flac' }, { versoes });

    expect(r).toMatchObject({ serve: true, posicaoDaVersao: 1 });
  });
});

describe('biblioteca: o que não casa', () => {
  const pedido = interpretarLinha('Azyr - No Escape');

  it('só a Radio Edit na biblioteca não conta como a faixa', () => {
    expect(acharNaBiblioteca(montarBiblioteca(['7|||Azyr|||No Escape (Radio Edit)']), pedido)).toBeNull();
  });

  it('sem biblioteca, nada casa', () => {
    expect(acharNaBiblioteca(null, pedido)).toBeNull();
  });
});

describe('.env da pasta do Soulcrate', () => {
  it('lê chave=valor, ignora comentários e linhas inválidas e tira aspas', () => {
    const disco = new DiscoFalso(new RelogioFalso());
    disco.gravar(naPasta('.env'), '\uFEFF# comentario\r\nA=1\r\nB = "dois" \r\nC=\'tres\'\r\ninvalida\r\n# D=4\r\n');

    expect(Object.fromEntries(lerEnvDaRaiz(disco, RAIZ))).toEqual({ A: '1', B: 'dois', C: 'tres' });
  });
});
