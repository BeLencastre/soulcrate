// Gera as fixtures do protocolo do lote (eventos JSONL, relatórios e análise da lista) rodando o baixar-lista.mjs de
// verdade contra o slskd falso. O app usa essas fixtures nos testes (app/tests/fixtures/lote/). Rode de novo sempre que
// o formato dos eventos mudar:
//
//   node tests/gerar-fixtures.mjs [pasta de destino]
//
// As fixtures não têm segredos: o .env do ambiente de teste só tem a chave "chave-teste".
import { spawn } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const REPO = dirname(AQUI);
const DESTINO = resolve(process.argv[2] ?? join(REPO, 'app', 'tests', 'fixtures', 'lote'));
const BOM = String.fromCharCode(0xfeff);
const LIMITE_MS = 120_000;

const CATALOGO = [
  { usuario: 'ruim', arquivo: '@@r\\Music\\Azyr\\Azyr - No Escape.flac' },
  { usuario: 'u1', arquivo: '@@a\\Music\\Azyr\\Azyr - No Escape.wav' },
  { usuario: 'u2', arquivo: '@@b\\Music\\Creeds\\Creeds - Push Up (Original Mix).flac' },
  { usuario: 'u3', arquivo: '@@c\\Music\\Vendex\\Vendex - Plague.aiff' },
  { usuario: 'u4', arquivo: '@@d\\Music\\Vendex\\Vendex - Abbadon.flac' },
  { usuario: 'u5', arquivo: '@@e\\Music\\Byørn\\Byørn - 2 LOUD.flac' },
];
const LINHAS = [
  '# lista de exemplo',
  'Azyr - No Escape',
  'Creeds - Push Up (Original Mix)',
  'Vendex - Plague',
  'Vendex - Abaddon',
  'Byørn – 2 LOUD',
  'Fulano Inexistente - Nada Aqui',
];

const texto = (linhas) => BOM + linhas.map((l) => `${l}\r\n`).join('');

async function subirSlskd(raiz, { arquivos, lentos, comErro }) {
  const catalogo = join(raiz, 'catalogo.json');
  // a busca de teste ("daft punk") precisa ter resposta, senão toda faixa sem resposta vira "bloqueio"
  const canario = { usuario: 'canario', arquivo: '@@c\\Music\\Daft Punk\\Daft Punk - One More Time.flac' };
  writeFileSync(
    catalogo,
    JSON.stringify({
      arquivos: [...arquivos, canario],
      usuariosLentos: lentos,
      usuariosComErro: comErro,
      compartilhados: 10,
    }),
  );
  const processo = spawn(
    process.execPath,
    [join(AQUI, 'dubles', 'slskd-falso.mjs'), '--catalogo', catalogo, '--downloads', join(raiz, 'downloads')],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const porta = await new Promise((resolver, rejeitar) => {
    let saida = '';
    processo.stdout.on('data', (d) => {
      saida += d.toString('utf8');
      if (saida.includes('\n')) resolver(JSON.parse(saida.slice(0, saida.indexOf('\n'))).porta);
    });
    processo.once('exit', () => rejeitar(new Error('o slskd falso não subiu')));
  });
  return { processo, url: `http://127.0.0.1:${porta}` };
}

/** Uma pasta temporária do Soulcrate com o motor e um slskd falso, apagada no fim. */
async function noAmbiente(cenario, usar) {
  const raiz = realpathSync.native(mkdtempSync(join(tmpdir(), 'soulcrate-fixtures-')));
  mkdirSync(join(raiz, 'downloads'));
  for (const f of ['baixar-lista.mjs', 'VERSION']) copyFileSync(join(REPO, f), join(raiz, f));
  const env = (chave) => texto([`SLSKD_API_KEY_SOULBEET=${chave}`, 'DOWNLOADS_DIR=./downloads']);
  writeFileSync(join(raiz, '.env'), env('chave-teste'));
  const slskd = await subirSlskd(raiz, { arquivos: [], lentos: [], comErro: [], ...cenario });

  const iniciar = (args) => {
    const ambiente = { ...process.env, SOULCRATE_MOTOR_DOCKER: join(raiz, 'sem-docker') };
    delete ambiente.SOULCRATE_RAIZ;
    const motor = spawn(
      process.execPath,
      [join(raiz, 'baixar-lista.mjs'), ...args, '-SlskdUrl', slskd.url, '-SemCatalogo', '-SemBeets'],
      { cwd: raiz, env: ambiente, stdio: 'ignore', timeout: LIMITE_MS },
    );
    return new Promise((resolver) => motor.once('close', resolver));
  };

  // troca a pasta temporária (que tem o nome do usuário) por C:\Soulcrate e a porta aleatória pela padrão
  const copiar = (origem, nome) => {
    const comBarrasDoJson = (p) => p.replaceAll('\\', '\\\\');
    const t = readFileSync(origem, 'utf8')
      .replaceAll(comBarrasDoJson(raiz), comBarrasDoJson('C:\\Soulcrate'))
      .replaceAll(raiz, 'C:\\Soulcrate')
      .replace(/127\.0\.0\.1:\d+/g, 'localhost:5030');
    writeFileSync(join(DESTINO, nome), t);
    console.log(`  ${nome}`);
  };

  try {
    await usar({
      raiz,
      iniciar,
      copiar,
      lista: (linhas) => {
        const caminho = join(raiz, 'lista.txt');
        writeFileSync(caminho, texto(linhas));
        return caminho;
      },
      chaveDoEnv: (chave) => writeFileSync(join(raiz, '.env'), env(chave)),
    });
  } finally {
    slskd.processo.kill();
    await esperar(300);
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5 });
  }
}

function exigir(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
}

mkdirSync(DESTINO, { recursive: true });
console.log(`Gerando fixtures em ${DESTINO}`);

// 1) execução completa e 2) análise da mesma lista depois dela (marca as já feitas)
await noAmbiente({ arquivos: CATALOGO, comErro: ['ruim'] }, async ({ raiz, iniciar, copiar, lista }) => {
  const caminho = lista(LINHAS);
  const codigo = await iniciar([
    '-Lista',
    caminho,
    '-Eventos',
    'lotes\\eventos-exemplo.jsonl',
    '-IdExecucao',
    'exemplo',
  ]);
  exigir(codigo === 0, `a execução completa saiu com ${codigo}`);
  const lotes = join(raiz, 'lotes');
  copiar(join(lotes, 'eventos-exemplo.jsonl'), 'eventos-completo.jsonl');
  copiar(join(lotes, 'resultado-exemplo.txt'), 'resultado-exemplo.txt');
  copiar(join(lotes, 'nao-baixadas-exemplo.txt'), 'nao-baixadas-exemplo.txt');
  copiar(join(lotes, 'diagnostico-exemplo.txt'), 'diagnostico-exemplo.txt');
  copiar(join(lotes, 'estado-lista.tsv'), 'estado-lista.tsv');

  const saida = join(raiz, 'analise.json');
  await iniciar(['-Lista', caminho, '-SoAnalisar', '-SaidaAnalise', saida]);
  copiar(saida, 'analise-lista.json');
});

// 3) execução parada pelo usuário
await noAmbiente(
  {
    arquivos: [{ usuario: 'lento', arquivo: '@@l\\Music\\Azyr\\Azyr - No Escape.flac' }],
    lentos: ['lento'],
  },
  async ({ raiz, iniciar, copiar, lista }) => {
    const eventos = join(raiz, 'ev.jsonl');
    const parada = join(raiz, 'parar.flag');
    const fim = iniciar([
      '-Lista',
      lista(['Azyr - No Escape']),
      '-Eventos',
      eventos,
      '-ArquivoParada',
      parada,
      '-IdExecucao',
      'parada',
    ]);
    const naFila = () => existsSync(eventos) && readFileSync(eventos, 'utf8').includes('"remoteQueued":true');
    for (let i = 0; i < 180 && !naFila(); i++) await esperar(500);
    exigir(naFila(), 'o download não chegou à fila remota');
    writeFileSync(parada, '');
    await fim;
    copiar(eventos, 'eventos-parado.jsonl');
  },
);

// 4) erro de configuração (API key recusada)
await noAmbiente({}, async ({ raiz, iniciar, copiar, lista, chaveDoEnv }) => {
  chaveDoEnv('chave-errada');
  await iniciar(['-Lista', lista(['Azyr - No Escape']), '-Eventos', 'ev.jsonl', '-IdExecucao', 'erro']);
  copiar(join(raiz, 'ev.jsonl'), 'eventos-erro-config.jsonl');
});

console.log('Pronto.');
