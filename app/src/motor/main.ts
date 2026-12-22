// A entrada do motor do lote: `node baixar-lista.mjs [parâmetros]`, na pasta do Soulcrate. O bundle deste arquivo é o
// baixar-lista.mjs da raiz (scripts/motor.mjs); o app e o baixar-lista.bat rodam os dois o mesmo arquivo.
import { randomUUID } from 'node:crypto';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beetsPeloDocker } from './adaptadores/beets';
import { discoReal } from './adaptadores/disco';
import { musicBrainzHttp } from './adaptadores/musicbrainz';
import { manterAcordado, nomeDoProcesso, relogioReal, telaDoTerminal } from './adaptadores/sistema';
import { slskdHttp } from './adaptadores/slskd';
import { caminhos, chaveDoSlskd, CODIGO, conferirParametros, lerEnvDaRaiz, naRaiz } from './ambiente';
import { analisarLista } from './analise';
import { executarLote } from './lote/execucao';
import { lerParametros, type Parametros } from './parametros';
import { decodificarTexto } from './regras/lista';

const NODE_MINIMO = 24;

/** O dublê do docker dos testes (um script Node), como o `SOULCRATE_DOCKER_DUBLE` do app. */
const dockerDuble = (): string | undefined => process.env['SOULCRATE_MOTOR_DOCKER'] || undefined;

async function analisar(raiz: string, p: Parametros): Promise<number> {
  const env = lerEnvDaRaiz(discoReal, raiz);
  conferirParametros(discoReal, p, chaveDoSlskd(discoReal, raiz, env), naRaiz(raiz, p.Lista));
  const beets = beetsPeloDocker({ raiz, biblioteca: p.BeetsLib, pasta: p.BeetsDir, dockerDuble: dockerDuble() });
  const analise = await analisarLista({ disco: discoReal, beets, caminhos: caminhos(raiz, p, env) }, p);
  const json = JSON.stringify(analise);
  if (p.SaidaAnalise) discoReal.gravar(naRaiz(raiz, p.SaidaAnalise), json);
  else process.stdout.write(`${json}\n`);
  return analise.ok ? CODIGO.concluido : CODIGO.config;
}

async function principal(argumentos: string[]): Promise<number> {
  // a pasta do Soulcrate é a do arquivo; o app a informa quando roda o motor que veio com ele (pasta sem o motor)
  const informada = process.env['SOULCRATE_RAIZ'];
  const raiz = informada ? resolve(informada) : dirname(fileURLToPath(import.meta.url));
  if (Number(process.versions.node.split('.')[0]) < NODE_MINIMO) {
    process.stderr.write(
      `ERRO: o lote precisa do Node.js ${NODE_MINIMO} ou mais novo (este e o ${process.versions.node}). Instale em https://nodejs.org ou use o app do Soulcrate.\n`,
    );
    return CODIGO.config;
  }
  const p = lerParametros(argumentos);
  if (p.SoAnalisar) return analisar(raiz, p);

  const relogio = relogioReal();
  let interrompido = false;
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP'] as const) {
    process.on(sinal, () => {
      interrompido = true;
      relogio.interromper();
    });
  }
  const tela = telaDoTerminal(process.stdout);
  const lugares = caminhos(raiz, p, lerEnvDaRaiz(discoReal, raiz));
  const versao = discoReal.ler(resolve(raiz, 'VERSION'));
  return executarLote({
    p,
    caminhos: lugares,
    disco: discoReal,
    tela,
    agora: relogio.agora,
    eu: { pid: process.pid, processo: basename(process.execPath).replace(/\.exe$/i, '') },
    motor: { version: versao ? decodificarTexto(versao).trim() : '', node: process.versions.node },
    interrompido: () => interrompido,
    portas: (chave, contato) => ({
      slskd: slskdHttp(p.SlskdUrl, chave),
      musicBrainz: musicBrainzHttp(relogio, contato),
      beets: beetsPeloDocker({ raiz, biblioteca: p.BeetsLib, pasta: p.BeetsDir, dockerDuble: dockerDuble() }),
      disco: discoReal,
      relogio,
      tela,
      acordado: manterAcordado(),
      nomeDoProcesso,
      novoId: randomUUID,
    }),
  });
}

principal(process.argv.slice(2)).then(
  (codigo) => {
    process.exitCode = codigo;
  },
  (erro: unknown) => {
    // parâmetro errado ou configuração inválida na análise: a mensagem basta
    process.stderr.write(`ERRO: ${(erro as Error).message}\n`);
    process.exitCode = (erro as { codigo?: number }).codigo ?? CODIGO.config;
  },
);
