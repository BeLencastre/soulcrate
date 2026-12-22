import { describe, expect, it } from 'vitest';
import { caminhoDoMotor, envDoMotor, parametrosDoLote } from '../../src/main/services/lote-comando';
import { novasOpcoes } from '../../src/shared/opcoes-lote';

const dir = 'C:\\Users\\João da Silva\\Soulcrate';

describe('parametrosDoLote', () => {
  const base = { dir, lista: 'set de sábado.txt', idExecucao: '20261007-161002', opcoes: novasOpcoes() };

  it('leva a lista, o id, o arquivo de eventos e o de parada, sem aspas nem escape', () => {
    expect(parametrosDoLote(base)).toEqual([
      '-Lista',
      'set de sábado.txt',
      '-IdExecucao',
      '20261007-161002',
      '-Eventos',
      'lotes/eventos-20261007-161002.jsonl',
      '-ArquivoParada',
      'lotes/parar-20261007-161002.flag',
      '-Versoes',
      'extended,original,club,vip,semnome',
    ]);
  });

  it('acrescenta só as opções que diferem do padrão', () => {
    const a = parametrosDoLote({ ...base, opcoes: { ...novasOpcoes(), Paralelo: 8, AceitarAacAiff: true } });
    expect(a.slice(8)).toEqual(['-Paralelo', '8', '-AceitarAacAiff', '-Versoes', 'extended,original,club,vip,semnome']);
  });

  it('só aponta o slskd para outro endereço quando pedido (testes ponta a ponta)', () => {
    expect(parametrosDoLote(base)).not.toContain('-SlskdUrl');
    expect(parametrosDoLote({ ...base, slskdUrl: 'http://127.0.0.1:1234' }).slice(-2)).toEqual([
      '-SlskdUrl',
      'http://127.0.0.1:1234',
    ]);
  });
});

describe('como o motor é rodado', () => {
  it('o executável do app vira Node, e a pasta do Soulcrate vai no ambiente', () => {
    expect(envDoMotor(dir, { PATH: 'x' })).toEqual({ PATH: 'x', ELECTRON_RUN_AS_NODE: '1', SOULCRATE_RAIZ: dir });
  });

  it('prefere o motor da pasta; sem ele, o que veio com o app; sem nenhum, null', () => {
    const tem =
      (...pastas: string[]) =>
      (caminho: string) =>
        pastas.some((p) => caminho.startsWith(p));
    expect(caminhoDoMotor('C:\\pasta', 'C:\\app', tem('C:\\pasta', 'C:\\app'))).toBe('C:\\pasta\\baixar-lista.mjs');
    expect(caminhoDoMotor('C:\\pasta', 'C:\\app', tem('C:\\app'))).toBe('C:\\app\\baixar-lista.mjs');
    expect(caminhoDoMotor('C:\\pasta', null, tem('C:\\app'))).toBeNull();
  });
});
