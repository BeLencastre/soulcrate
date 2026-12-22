// O lançador de verdade, com um processo de verdade: caminho com espaço e acento, argumentos com aspas e a saída em
// arquivos (o lote precisa continuar gravando depois que o app fecha).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LancadorReal } from '../../src/main/infra/processos';
import { ate, PROCESSO_REAL, removerPasta } from './ajudantes';

let dir: string;
beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), 'sc-lanc-')), 'João da Silva');
  mkdirSync(dir);
});
afterEach(() => removerPasta(join(dir, '..')));

const ler = (arquivo: string) => {
  try {
    return readFileSync(join(dir, arquivo), 'utf8');
  } catch {
    return '';
  }
};

describe('LancadorReal.destacar', PROCESSO_REAL, () => {
  it('volta antes de o processo terminar, passa os argumentos como estão e grava saída e erros', async () => {
    const script = join(dir, 'brinquedo.mjs');
    writeFileSync(
      script,
      `import { existsSync } from 'node:fs';
       const esperar = setInterval(() => {
         if (!existsSync('liberar.txt')) return;
         clearInterval(esperar);
         console.log(JSON.stringify({ args: process.argv.slice(2), marca: process.env.MARCA }));
         console.error('aviso');
       }, 20);`,
    );
    const args = ["lista do O'Brien.txt", 'set de sábado.txt', '$x `y "z"'];

    const r = await new LancadorReal().destacar(process.execPath, [script, ...args], {
      cwd: dir,
      env: { ...process.env, MARCA: 'ok' },
      saida: join(dir, 'saida.log'),
      erro: join(dir, 'erro.log'),
    });
    expect(r.erroSpawn).toBeNull();
    expect(ler('saida.log')).toBe('');

    writeFileSync(join(dir, 'liberar.txt'), '');
    await ate(() => ler('saida.log').includes('\n') && ler('erro.log').includes('\n'), 20_000);
    expect(JSON.parse(ler('saida.log'))).toEqual({ args, marca: 'ok' });
    expect(ler('erro.log')).toContain('aviso');
  });

  it('executável que não existe: devolve o erro, sem lançar exceção', async () => {
    const r = await new LancadorReal().destacar(join(dir, 'nao-existe.exe'), [], {
      cwd: dir,
      env: process.env,
      saida: join(dir, 'saida.log'),
      erro: join(dir, 'erro.log'),
    });
    expect(r.erroSpawn?.code).toBe('ENOENT');
  });
});
