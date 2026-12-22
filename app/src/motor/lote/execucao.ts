// Uma execução do lote, do começo ao fim: confere a configuração, trava a lista, espera o slskd, pula o que já existe,
// confere o catálogo, roda o laço e grava os relatórios. É o que o baixar-lista.bat e o app rodam.
import { join } from 'node:path';
import { BOM } from '@shared/texto';
import type { ArquivosExecucao, MotivoFim } from '@shared/eventos-lote';
import {
  caminhoRelativo,
  chaveDoSlskd,
  CODIGO,
  type CodigoDoLote,
  conferirParametros,
  ErroDoLote,
  lerEnvDaRaiz,
  nomeDaLista,
  type Caminhos,
} from '../ambiente';
import { idDaExecucao } from '../datas';
import { criarEmissor } from '../eventos';
import { lerMemoria, statusQuePulam } from '../memoria';
import type { Parametros } from '../parametros';
import { ErroDoSlskd, type Disco, type Tela } from '../portas';
import { acharNaBiblioteca, montarBiblioteca, type Biblioteca } from '../regras/biblioteca';
import { Contador } from '../regras/contador';
import { montarEtapas } from '../regras/etapas';
import { interpretarLinha } from '../regras/linha';
import { decodificarTexto, lerLista, type LinhaDaLista } from '../regras/lista';
import { normalizar } from '../regras/texto';
import { Andamento } from './andamento';
import { Buscador } from './busca';
import { conferirNoCatalogo } from './catalogo';
import { finalizar, type ArquivosDaExecucao, type Lote, type Portas } from './contexto';
import { Importador } from './importacao';
import { ehFinal, novoItem, type Item } from './item';
import { rodarLaco } from './laco';
import { gravarRelatorios, resumoPorStatus } from './relatorios';
import { entrarNaTrava, type QuemSou, type Trava } from './trava';

export interface Execucao {
  p: Parametros;
  caminhos: Caminhos;
  /** as portas que dependem da configuração lida (o slskd precisa da chave) */
  portas: (chave: string, contatoDoMusicBrainz: string) => Portas;
  disco: Disco;
  tela: Tela;
  agora: () => number;
  eu: QuemSou;
  motor: { version: string; node: string };
  /** o usuário apertou Ctrl+C (ou o processo recebeu um sinal para sair) */
  interrompido: () => boolean;
}

/** As opções que vão no `run.start`, na ordem do script. */
const OPCOES = [
  'Paralelo',
  'Buscas',
  'BuscasPorJanela',
  'Tentativas',
  'FilaMaxMin',
  'FilaUltimoMin',
  'DownloadMaxMin',
  'LoteBeets',
  'PausaBloqueioMin',
  'AceitarAacAiff',
  'AceitarMp3320',
  'AceitarMp3Menor',
  'Retentar',
  'NaoPularExistentes',
  'SemBeets',
  'SemBuscaArtista',
  'TituloAproximado',
  'NaoTolerarGrafia',
  'SemCatalogo',
  'PularForaDoCatalogo',
  'Versoes',
  'DuracaoMinima',
  'SlskdUrl',
] as const satisfies readonly (keyof Parametros)[];

/** Escreve na tela e no registro da execução (`execucao-<id>.log`), que o pacote de suporte leva. */
function comRegistro(tela: Tela, disco: Disco, arquivo: string): Tela {
  return {
    escrever(texto, cor) {
      tela.escrever(texto, cor);
      try {
        disco.anexar(arquivo, `${texto}\r\n`);
      } catch {
        /* o registro é uma cópia: sem ele o lote segue */
      }
    },
  };
}

function relativos(raiz: string, arquivos: Record<string, string | null>): ArquivosExecucao {
  return Object.fromEntries(
    Object.entries(arquivos)
      .filter((e): e is [string, string] => e[1] !== null)
      .map(([nome, caminho]) => [nome, caminhoRelativo(raiz, caminho)]),
  );
}

export async function executarLote(x: Execucao): Promise<number> {
  const { p, caminhos, disco } = x;
  const { raiz } = caminhos;
  const emitir = criarEmissor(disco, { agora: x.agora, dormir: async () => undefined }, caminhos.eventos);
  let tela = x.tela;
  let trava: Trava | null = null;
  let itens: Item[] = [];
  let daExecucao: Record<string, string | null> = {};
  let registro = '';
  let encerrada = false;

  /** Solta a trava e grava o `run.end`, uma vez só. */
  const encerrar = (reason: MotivoFim, exitCode: CodigoDoLote, message = ''): void => {
    if (encerrada) return;
    encerrada = true;
    trava?.sair();
    if (caminhos.parada) {
      try {
        disco.apagar(caminhos.parada);
      } catch {
        /* a próxima execução usa outro arquivo de parada */
      }
    }
    const existentes = Object.fromEntries(Object.entries(daExecucao).filter(([, c]) => c !== null && disco.existe(c)));
    emitir({
      type: 'run.end',
      reason,
      exitCode,
      message,
      summary: Object.fromEntries(resumoPorStatus(itens)),
      files: relativos(raiz, existentes),
    });
  };

  try {
    const env = lerEnvDaRaiz(disco, raiz);
    const chave = chaveDoSlskd(disco, raiz, env);
    const versoes = conferirParametros(disco, p, chave, caminhos.lista);
    const id = p.IdExecucao || idDaExecucao(x.agora());
    disco.criarPasta(caminhos.lotes);
    const nome = nomeDaLista(caminhos.lista);
    const emLotes = (arquivo: string): string => join(caminhos.lotes, arquivo);
    const arquivos: ArquivosDaExecucao = {
      resultado: emLotes(`resultado-${id}.txt`),
      naoBaixadas: emLotes(`nao-baixadas-${id}.txt`),
      diagnostico: emLotes(`diagnostico-${id}.txt`),
      catalogo: emLotes(`catalogo-${id}.txt`),
      logDoBeets: emLotes(`beets-${id}.log`),
      registro: emLotes(`execucao-${id}.log`),
      memoria: emLotes(`estado-${nome}.tsv`),
      trava: emLotes(`estado-${nome}.lock`),
      cacheDoCatalogo: emLotes('catalogo-mb'),
    };
    try {
      disco.gravar(arquivos.registro, BOM);
      tela = comRegistro(x.tela, disco, arquivos.registro);
      registro = arquivos.registro;
    } catch {
      /* sem o registro, a tela continua */
    }

    const portas: Portas = { ...x.portas(chave, env.get('MUSICBRAINZ_CONTATO') ?? ''), tela };
    const { relogio, slskd } = portas;
    let paradaPedida = false;
    const paradaDoUsuario = (): boolean => {
      if (!paradaPedida && caminhos.parada && disco.existe(caminhos.parada)) {
        paradaPedida = true;
        tela.escrever('Parada pedida: terminando o que esta em andamento e gravando os relatorios...', 'amarelo');
        emitir({ type: 'run.stopping', reason: 'user' });
      }
      return paradaPedida;
    };
    const parar = (): boolean => paradaDoUsuario() || x.interrompido();

    // ---- a lista
    let linhas: LinhaDaLista[];
    try {
      const dados = disco.ler(caminhos.lista);
      if (dados === null) throw new Error(`Arquivo de lista nao encontrado: ${caminhos.lista}`);
      linhas = lerLista(caminhos.lista, decodificarTexto(dados));
    } catch (e) {
      throw new ErroDoLote(CODIGO.config, (e as Error).message);
    }
    const porArtista = new Contador();
    for (const l of linhas) {
      const artista = interpretarLinha(l.linha).chaveArtista;
      if (artista) porArtista.somar(artista);
    }
    const faixasPorArtista = (chaveArtista: string): number => porArtista.total(chaveArtista);
    const vistas = new Set<string>();
    for (const l of linhas) {
      const key = normalizar(l.linha);
      if (!key || vistas.has(key)) continue;
      vistas.add(key);
      // a duração de referência é a da primeira linha, se repetida
      const pedido = { ...interpretarLinha(l.linha), duracao: l.duracao };
      itens.push(novoItem(l.linha, key, pedido, montarEtapas(pedido, faixasPorArtista, p.SemBuscaArtista)));
    }
    if (itens.length === 0) throw new ErroDoLote(CODIGO.config, `A lista esta vazia: ${caminhos.lista}`);
    tela.escrever(`Lista: ${caminhos.lista}  (${itens.length} faixas unicas)`, 'ciano');

    // ---- só uma execução por lista (o .bat e o app usam a mesma trava)
    trava = entrarNaTrava({ disco, relogio, nomeDoProcesso: portas.nomeDoProcesso }, arquivos.trava, id, x.eu);
    daExecucao = {
      result: arquivos.resultado,
      notDownloaded: arquivos.naoBaixadas,
      diagnostic: arquivos.diagnostico,
      catalog: arquivos.catalogo,
      beetsLog: arquivos.logDoBeets,
      runLog: arquivos.registro,
      state: arquivos.memoria,
      events: caminhos.eventos,
    };
    emitir({
      type: 'run.start',
      id,
      pid: x.eu.pid,
      list: caminhoRelativo(raiz, caminhos.lista),
      listName: nome,
      total: itens.length,
      options: Object.fromEntries(OPCOES.map((o) => [o, p[o]])),
      files: relativos(raiz, daExecucao),
      powershell: '',
      engine: { name: 'typescript', ...x.motor },
    });

    // ---- o slskd pode levar alguns segundos para subir (logo depois do subir.bat): espera até 2 min
    let respondeu = false;
    let ultimoErro = '';
    let chaveRecusada = false;
    for (let tentativa = 1; tentativa <= 12 && !parar(); tentativa++) {
      try {
        await slskd.aplicacao();
        respondeu = true;
        break;
      } catch (e) {
        ultimoErro = (e as Error).message;
        chaveRecusada = e instanceof ErroDoSlskd && (e.status === 401 || e.status === 403);
        if (chaveRecusada) break; // chave errada: não adianta esperar
        if (tentativa === 1) tela.escrever(`Aguardando o slskd responder em ${p.SlskdUrl} ...`, 'cinzaEscuro');
        await relogio.dormir(10_000);
      }
    }
    if (!respondeu && !parar()) {
      throw new ErroDoLote(
        chaveRecusada ? CODIGO.config : CODIGO.slskdFora,
        `Nao consegui falar com o slskd em ${p.SlskdUrl} (a stack esta no ar? API key correta?). Detalhe: ${ultimoErro}`,
      );
    }

    // ---- quem não compartilha nada costuma ser recusado: o slskd só reescaneia quando pedem
    try {
      const { shares } = await slskd.aplicacao();
      if (shares && !shares.scanning && !shares.files) {
        await slskd.varrerCompartilhamentos();
        tela.escrever(
          'O slskd estava compartilhando 0 arquivos: pedi uma nova varredura da biblioteca (music\\).',
          'amarelo',
        );
        tela.escrever(
          '  (quem nao compartilha nada costuma ser recusado ou ficar no fim da fila dos outros usuarios)',
          'cinzaEscuro',
        );
      }
    } catch {
      /* é uma gentileza com a rede: sem ela o lote roda igual */
    }

    const lote: Lote = {
      p,
      regras: {
        toleraGrafia: !p.NaoTolerarGrafia,
        tituloAproximado: p.TituloAproximado,
        aceitarAacAiff: p.AceitarAacAiff,
        aceitarMp3320: p.AceitarMp3320,
        aceitarMp3Menor: p.AceitarMp3Menor,
        versoes,
        duracaoMinima: p.DuracaoMinima,
      },
      portas,
      caminhos,
      arquivos,
      id,
      emitir,
      itens,
      usuariosRuins: new Contador(),
    };
    const buscador = new Buscador(lote);

    // ---- 1) o que já foi feito antes ou já existe na biblioteca
    const memoria = lerMemoria(disco, arquivos.memoria);
    const pulam = statusQuePulam(p.Retentar);
    let biblioteca: Biblioteca | null = null;
    if (!p.NaoPularExistentes && !p.SemBeets) {
      tela.escrever('Lendo a biblioteca do beets...', 'cinzaEscuro');
      const faixas = await portas.beets.listarBiblioteca();
      biblioteca = faixas === null ? null : montarBiblioteca(faixas);
      if (biblioteca) tela.escrever(`  ${biblioteca.total} faixas na biblioteca`, 'cinzaEscuro');
      else tela.escrever('  (nao consegui ler a biblioteca; nada sera pulado por ela)', 'amareloEscuro');
    }
    let jaFeitas = 0;
    let naBiblioteca = 0;
    for (const it of itens) {
      const antes = memoria.get(it.key);
      if (antes !== undefined && pulam.has(antes.toLowerCase())) {
        it.status = 'ja feita';
        it.note = `execucao anterior: ${antes}`;
        jaFeitas++;
      } else if (acharNaBiblioteca(biblioteca, it.pedido)) {
        naBiblioteca++;
        finalizar(lote, it, 'ja na biblioteca');
      }
    }
    const aProcessar = itens.length - jaFeitas - naBiblioteca;
    tela.escrever(
      `Pulando: ${jaFeitas} ja feitas em execucoes anteriores, ${naBiblioteca} ja na biblioteca. A processar: ${aProcessar}`,
      'ciano',
    );
    if (jaFeitas > 0 && !p.Retentar) {
      tela.escrever('  (use -Retentar para tentar de novo as que falharam antes)', 'cinzaEscuro');
    }
    emitir({
      type: 'run.skip',
      alreadyDone: jaFeitas,
      inLibrary: naBiblioteca,
      toProcess: aProcessar,
      libraryChecked: biblioteca !== null,
    });
    new Andamento(lote, buscador, 0).publicarFaixas();

    // ---- 2) confere os títulos no catálogo (o que não existe vai para o fim da fila)
    if (!p.SemCatalogo) {
      await conferirNoCatalogo(lote, { parar, faixasPorArtista });
      for (const it of itens) {
        if (it.status === 'pendente' && it.searchLine && acharNaBiblioteca(biblioteca, it.pedido)) {
          finalizar(lote, it, 'ja na biblioteca');
        }
      }
      const fora = itens.filter((i) => i.fora);
      if (p.PularForaDoCatalogo) {
        for (const it of fora) {
          if (it.status === 'pendente') finalizar(lote, it, 'nao encontrada', `nao buscada: ${it.catNote}`);
        }
      }
      itens = [...itens.filter((i) => !i.fora), ...fora];
      lote.itens = itens;
      new Andamento(lote, buscador, 0).publicarFaixas();
    }

    const andamento = new Andamento(lote, buscador, itens.filter((i) => ehFinal(i.status)).length);
    const importador = new Importador(lote);
    tela.escrever(
      `Downloads: ${p.Paralelo} em paralelo | buscas: ${p.Buscas} (max ${p.BuscasPorJanela} a cada 220 s) | beets em lotes de ${p.LoteBeets} | Ctrl+C para parar (rode de novo para continuar)`,
      'cinzaEscuro',
    );

    portas.acordado.ligar();
    let fim: Awaited<ReturnType<typeof rodarLaco>> = 'fim';
    try {
      fim = await rodarLaco(lote, { buscador, importador, andamento, parar });
    } finally {
      // ---- os relatórios saem sempre: parada, erro ou Ctrl+C
      if (importador.emAndamento) {
        tela.escrever('Aguardando o lote do beets terminar...', 'cinzaEscuro');
        await importador.conferir(true);
      }
      portas.acordado.desligar();
      gravarRelatorios(lote, andamento.minutosDeExecucao);
      andamento.publicarFaixas();
    }

    if (paradaPedida) {
      encerrar('user', CODIGO.parado);
      return CODIGO.parado;
    }
    if (fim === 'slskd-fora') {
      encerrar('slskd_down', CODIGO.slskdFora, 'slskd fora do ar ha muito tempo');
      return CODIGO.slskdFora;
    }
    if (x.interrompido()) {
      encerrar('interrupted', CODIGO.interrompido, 'interrompido (Ctrl+C)');
      return CODIGO.interrompido;
    }
    encerrar('completed', CODIGO.concluido);
    return CODIGO.concluido;
  } catch (e) {
    const erro = e as Error;
    const codigo: CodigoDoLote = erro instanceof ErroDoLote ? erro.codigo : CODIGO.erro;
    tela.escrever('');
    tela.escrever(`ERRO: ${erro.message}`, 'vermelho');
    if (!(erro instanceof ErroDoLote) && erro.stack) tela.escrever(erro.stack, 'vermelho');
    if (registro) tela.escrever(`  (registro completo em ${registro})`, 'cinzaEscuro');
    const motivos: Record<number, MotivoFim> = {
      [CODIGO.slskdFora]: 'slskd_down',
      [CODIGO.config]: 'config',
      [CODIGO.jaRodando]: 'locked',
    };
    encerrar(motivos[codigo] ?? 'error', codigo, erro.message);
    return codigo;
  }
}
