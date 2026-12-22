// O laço principal: acompanha buscas e downloads, começa os próximos e importa em lotes, até a lista acabar ou alguém
// mandar parar.
import { ErroDoSlskd } from '../portas';
import type { Andamento } from './andamento';
import type { Buscador } from './busca';
import { finalizar, type Lote } from './contexto';
import { acompanharDownloads, iniciarDownload } from './downloads';
import type { Importador } from './importacao';
import { ehFinal, etapaAtual, type Status } from './item';

const MAXIMO_DE_ERROS_SEGUIDOS = 20;

export interface Partes {
  buscador: Buscador;
  importador: Importador;
  andamento: Andamento;
  parar: () => boolean;
}

/** `slskd-fora`: desistiu depois de muitos erros seguidos. */
export async function rodarLaco(lote: Lote, partes: Partes): Promise<'fim' | 'slskd-fora'> {
  const { buscador, importador, andamento, parar } = partes;
  const { portas, p } = lote;
  const com = (status: Status) => lote.itens.filter((i) => i.status === status);
  let errosSeguidos = 0;
  let ultimaLinhaDeProgresso = portas.relogio.agora();

  while (!parar()) {
    if (lote.itens.every((i) => ehFinal(i.status)) && !importador.emAndamento) break;

    try {
      // buscas em andamento (um erro de análise numa faixa não trava as outras)
      await buscador.acompanharCanario();
      if (!buscador.temCanario && com('verificar').length > 0) await buscador.iniciarCanario();
      for (const it of com('buscando')) {
        try {
          await buscador.acompanhar(it);
        } catch (e) {
          if (e instanceof ErroDoSlskd) throw e;
          const motivo = (e as Error).message;
          portas.tela.escrever(`  !  erro analisando a busca de '${it.line}': ${motivo}`, 'amareloEscuro');
          if ((it.status as Status) === 'buscando') {
            finalizar(lote, it, 'falhou', `erro interno ao analisar a busca: ${motivo}`);
          }
        }
      }

      // novas buscas (sem buscar longe demais à frente dos downloads)
      if (
        com('buscando').length < p.Buscas &&
        com('pronta').length < p.Paralelo &&
        portas.relogio.agora() - buscador.ultimaBusca >= 2000 &&
        buscador.temOrcamento()
      ) {
        const proxima = await buscador.proximaPendente(); // já resolve as que podem usar o cache do artista
        if (proxima) {
          if (proxima.etapa === 0) {
            const como = proxima.searchLine ? `  (como: ${proxima.searchLine})` : '';
            portas.tela.escrever(`  ?  buscando: ${proxima.line}${como}`, 'cinza');
          } else if (etapaAtual(proxima).tipo === 'artist') {
            portas.tela.escrever(`  ?  buscando so pelo artista: ${proxima.pedido.artista}`, 'cinza');
          }
          await buscador.iniciar(proxima);
        }
      }

      // Faixa parada na fila do outro usuário ("Queued, Remotely") não baixa nada: não ocupa vaga
      const baixando = com('baixando');
      let ativos = baixando.filter((i) => !i.remoteQueued).length;
      let total = baixando.length;
      for (const it of com('pronta')) {
        if (ativos >= p.Paralelo || total >= 3 * p.Paralelo) break;
        await iniciarDownload(lote, it);
        if ((it.status as Status) === 'baixando') {
          ativos++;
          total++;
        }
      }
      await acompanharDownloads(lote);
      errosSeguidos = 0;
    } catch (e) {
      errosSeguidos++;
      const motivo = (e as Error).message;
      portas.tela.escrever(
        `  !  erro falando com o slskd (${errosSeguidos}): ${motivo} -- tentando de novo em 15s`,
        'amarelo',
      );
      lote.emitir({
        type: 'warning',
        code: 'slskd_unreachable',
        message: motivo,
        streak: errosSeguidos,
        maxStreak: MAXIMO_DE_ERROS_SEGUIDOS,
      });
      if (errosSeguidos >= MAXIMO_DE_ERROS_SEGUIDOS) {
        portas.tela.escrever('  !  slskd fora do ar ha muito tempo; parando. Rode de novo para continuar.', 'vermelho');
        return 'slskd-fora';
      }
      await portas.relogio.dormir(15_000);
      continue;
    }

    await importador.conferir();
    importador.iniciarSeForHora();

    andamento.publicarFaixas();
    andamento.publicarProgresso();
    if (portas.relogio.agora() - ultimaLinhaDeProgresso >= 30_000) {
      andamento.mostrar();
      ultimaLinhaDeProgresso = portas.relogio.agora();
    }
    await portas.relogio.dormir(1500);
  }
  return 'fim';
}
