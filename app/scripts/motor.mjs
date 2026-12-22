// Empacota o motor do lote (app/src/motor) num arquivo só, o baixar-lista.mjs da raiz, que vai junto com a stack e é o
// que o app e o baixar-lista.bat rodam (docs/adr/0009). Ele é commitado: quem usa pelo terminal não tem o código do app.
//
//   node scripts/motor.mjs            (ou npm run motor)  gera
//   node scripts/motor.mjs --check                        confere se o commitado está em dia
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DESTINO = join(app, '..', 'baixar-lista.mjs');

const AVISO =
  '// GERADO a partir de app/src/motor por app/scripts/motor.mjs: não edite. Refaça com "npm run motor" (em app/).';

/** O conteúdo do arquivo, sempre com LF. */
export async function gerarMotor() {
  const resultado = await build({
    configFile: false,
    root: app,
    logLevel: 'error',
    resolve: { alias: { '@shared': join(app, 'src', 'shared') } },
    // nada externo além do próprio Node: o arquivo precisa rodar sozinho na pasta do Soulcrate
    ssr: { noExternal: true },
    build: {
      ssr: join(app, 'src', 'motor', 'main.ts'),
      target: 'node24',
      minify: false,
      write: false,
      rollupOptions: { output: { format: 'es', banner: AVISO } },
    },
  });
  const saida = Array.isArray(resultado) ? resultado[0] : resultado;
  const [pedaco, ...outros] = saida.output;
  if (!pedaco || outros.length > 0) throw new Error('o motor deveria virar um arquivo só');
  return pedaco.code.replace(/\r\n/g, '\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const codigo = await gerarMotor();
  if (process.argv.includes('--check')) {
    const atual = readFileSync(DESTINO, 'utf8').replace(/\r\n/g, '\n');
    if (atual !== codigo) {
      console.error('baixar-lista.mjs está desatualizado: rode "npm run motor" em app/ e commite o resultado.');
      process.exit(1);
    }
  } else {
    writeFileSync(DESTINO, codigo);
    console.log(`motor gravado em ${DESTINO} (${Math.round(codigo.length / 1024)} KB)`);
  }
}
