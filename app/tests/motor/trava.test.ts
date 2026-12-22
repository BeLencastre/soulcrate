// A trava por lista (`lotes/estado-<lista>.lock`), que vale entre o script e o motor.
import { describe, expect, it } from 'vitest';
import { ErroDoLote } from '../../src/motor/ambiente';
import { entrarNaTrava } from '../../src/motor/lote/trava';
import { DiscoFalso, naPasta, RelogioFalso } from '../dubles/motor-falso';

const ARQUIVO = naPasta('lotes', 'estado-lista.lock');
const EU = { pid: 100, processo: 'node' };
const GRAVADA_POR_MIM = '100\t2026-12-22T10:00:00\tminha\tnode\n';

/** @param vivos PID → nome do executável */
function preparar(anterior: string | null, vivos: Record<number, string> = {}) {
  const relogio = new RelogioFalso();
  const disco = new DiscoFalso(relogio);
  if (anterior !== null) disco.gravar(ARQUIVO, anterior);
  const entrar = () =>
    entrarNaTrava({ disco, relogio, nomeDoProcesso: (pid) => vivos[pid] ?? null }, ARQUIVO, 'minha', EU);
  return { disco, entrar };
}

function erroDe(acao: () => unknown): ErroDoLote {
  try {
    acao();
  } catch (e) {
    if (e instanceof ErroDoLote) return e;
    throw e;
  }
  throw new Error('a trava deveria ter recusado');
}

describe('trava da lista', () => {
  it('grava PID, início, id e processo, e sai() a apaga', () => {
    const { disco, entrar } = preparar(null);

    const trava = entrar();
    expect(disco.texto(ARQUIVO)).toBe(GRAVADA_POR_MIM);

    trava.sair();
    expect(disco.existe(ARQUIVO)).toBe(false);
  });

  it.each([
    ['o script no Windows PowerShell (sem a 4ª coluna)', '200\t2026-12-22T09:00:00\toutra\n', 'powershell'],
    ['o script no PowerShell 7', '200\t2026-12-22T09:00:00\toutra\n', 'pwsh'],
    ['o script gravado com BOM', '\uFEFF200\t2026-12-22T09:00:00\toutra\r\n', 'PowerShell'],
    ['outro motor, com o mesmo nome da 4ª coluna', '200\t2026-12-22T09:00:00\toutra\tSoulcrate\n', 'soulcrate'],
  ])('recusa quando a dona está viva: %s', (_caso, anterior, processo) => {
    const { disco, entrar } = preparar(anterior, { 200: processo });

    const erro = erroDe(entrar);

    expect(erro.codigo).toBe(5);
    expect(erro.message).toContain('PID 200, desde 2026-12-22T09:00:00');
    expect(disco.texto(ARQUIVO)).toBe(anterior);
  });

  it.each([
    ['o processo morreu', '200\t2026-12-22T09:00:00\toutra\tnode\n', {}],
    ['o PID foi reaproveitado por outro programa', '200\t2026-12-22T09:00:00\toutra\tnode\n', { 200: 'chrome' }],
    ['sem a 4ª coluna, um node não é o script', '200\t2026-12-22T09:00:00\toutra\n', { 200: 'node' }],
    ['o PID é o desta execução', '100\t2026-12-22T09:00:00\toutra\tnode\n', { 100: 'node' }],
    ['o conteúdo não é uma trava', 'lixo', {}],
    ['o arquivo está vazio', '', {}],
  ])('assume a trava quando %s', (_caso, anterior, vivos) => {
    const { disco, entrar } = preparar(anterior, vivos);

    entrar();

    expect(disco.texto(ARQUIVO)).toBe(GRAVADA_POR_MIM);
  });
});
