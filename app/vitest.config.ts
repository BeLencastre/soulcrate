import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

/** O lote inteiro como processo, contra o slskd falso: dezenas de Node ao mesmo tempo, por quase um minuto. */
const INTEGRACAO_DO_MOTOR = 'tests/motor/integracao.test.ts';

export default defineConfig({
  resolve: { alias: { '@shared': resolve(import.meta.dirname, 'src/shared') } },
  test: {
    // com a suíte inteira numa máquina ocupada, os testes de tela mais longos passam dos 5 s do padrão
    testTimeout: 15_000,
    // em grupos, um depois do outro: junto com os outros testes, a integração do motor estourava o tempo dos da tela
    projects: [
      {
        extends: true,
        test: {
          name: 'unidade',
          include: ['tests/**/*.test.{ts,tsx}'],
          exclude: ['tests/e2e/**', 'tests/capturas/**', INTEGRACAO_DO_MOTOR, 'node_modules/**'],
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: { name: 'integracao', include: [INTEGRACAO_DO_MOTOR], sequence: { groupOrder: 1 } },
      },
    ],
  },
});
