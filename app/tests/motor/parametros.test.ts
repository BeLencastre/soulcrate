// Os parâmetros escritos como no baixar-lista.ps1.
import { describe, expect, it } from 'vitest';
import { lerParametros, PADROES } from '../../src/motor/parametros';

describe('lerParametros', () => {
  it('sem argumentos, vale o padrão do script', () => {
    expect(lerParametros([])).toEqual(PADROES);
  });

  it('lê "-Nome valor", "-Nome:valor" e a chave sozinha', () => {
    expect(lerParametros(['-Lista', 'minhas.txt', '-Paralelo:6', '-Retentar'])).toMatchObject({
      Lista: 'minhas.txt',
      Paralelo: 6,
      Retentar: true,
    });
  });

  it('aceita o nome sem diferenciar maiúsculas e abreviado sem ambiguidade', () => {
    expect(lerParametros(['-sembee', '-PARALELO', '3', '-durac', '300'])).toMatchObject({
      SemBeets: true,
      Paralelo: 3,
      DuracaoMinima: 300,
    });
  });

  it('o nome exato ganha de quem só começa igual', () => {
    expect(lerParametros(['-Buscas', '4'])).toMatchObject({ Buscas: 4, BuscasPorJanela: 30 });
  });

  it.each(['-SemBeets:$false', '-SemBeets:false', '-SemBeets:0'])('%s desliga a chave', (argumento) => {
    expect(lerParametros([argumento]).SemBeets).toBe(false);
  });

  it('-SemBeets:$true liga a chave', () => {
    expect(lerParametros(['-SemBeets:$true']).SemBeets).toBe(true);
  });

  it('a chave não consome o argumento seguinte', () => {
    expect(lerParametros(['-SemBeets', 'minhas.txt'])).toMatchObject({ SemBeets: true, Lista: 'minhas.txt' });
  });

  it('valores sem nome seguem a ordem dos parâmetros, pulando as chaves e os já informados', () => {
    expect(lerParametros(['minhas.txt', '7', '3'])).toMatchObject({ Lista: 'minhas.txt', Paralelo: 7, Buscas: 3 });
    expect(lerParametros(['-Lista', 'a.csv', '7'])).toMatchObject({ Lista: 'a.csv', Paralelo: 7 });
  });

  it('o valor pode ter vírgula ou começar com "-"', () => {
    expect(lerParametros(['-Versoes', 'extended,club', '-DuracaoMinima', '-5'])).toMatchObject({
      Versoes: 'extended,club',
      DuracaoMinima: -5,
    });
  });

  it('número quebrado é arredondado como o [int] do PowerShell', () => {
    expect(lerParametros(['-Paralelo', '2.5', '-Buscas', '3.5'])).toMatchObject({ Paralelo: 2, Buscas: 4 });
  });

  it.each([
    [['-Nada'], 'Parametro desconhecido: -Nada.'],
    [['-Aceitar'], 'O parametro -Aceitar e ambiguo'],
    [['-Lista', 'a', '-lis', 'b'], 'O parametro -Lista foi informado duas vezes.'],
    [['-Paralelo'], 'Falta o valor de -Paralelo.'],
    [['-Paralelo', 'muitos'], '-Paralelo precisa de um numero: muitos'],
  ])('recusa %j', (argumentos, mensagem) => {
    expect(() => lerParametros(argumentos)).toThrow(mensagem);
  });
});
