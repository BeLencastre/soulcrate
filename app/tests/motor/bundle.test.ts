// O baixar-lista.mjs da raiz é o bundle commitado de src/motor (ADR 0009): mudou o motor, precisa regerar.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DESTINO, gerarMotor } from '../../scripts/motor.mjs';

const comLf = (texto: string): string => texto.replace(/\r\n/g, '\n');

describe('bundle do motor', () => {
  it('o baixar-lista.mjs da raiz está em dia (senão, rode "npm run motor")', { timeout: 60_000 }, async () => {
    const gerado = comLf(await gerarMotor());
    const commitado = comLf(readFileSync(DESTINO, 'utf8'));

    // comparar o texto inteiro deixaria o erro do vitest ilegível
    expect(commitado === gerado, 'baixar-lista.mjs desatualizado').toBe(true);
  });
});
