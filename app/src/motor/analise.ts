// -SoAnalisar: lê e analisa a lista sem buscar nada (a pré-visualização do editor no app), com a mesma leitura,
// limpeza e separação do lote. Saída: um JSON (docs/eventos-lote.md).
import { resolve } from 'node:path';
import type { AnaliseLista, LinhaAnalise } from '@shared/analise-lista';
import { nomeDaLista, type Caminhos } from './ambiente';
import { lerMemoria, statusQuePulam } from './memoria';
import type { Parametros } from './parametros';
import type { Beets, Disco } from './portas';
import { acharNaBiblioteca, montarBiblioteca } from './regras/biblioteca';
import { interpretarLinha } from './regras/linha';
import { decodificarTexto, lerLista } from './regras/lista';
import { normalizar } from './regras/texto';

export async function analisarLista(
  d: { disco: Disco; beets: Beets; caminhos: Caminhos },
  p: Parametros,
): Promise<AnaliseLista> {
  const { disco, caminhos } = d;
  const lista = caminhos.lista;
  try {
    const dados = disco.ler(lista);
    if (dados === null) throw new Error(`Arquivo de lista nao encontrado: ${lista}`);
    const linhasDaLista = lerLista(lista, decodificarTexto(dados));
    const memoria = lerMemoria(disco, resolve(caminhos.lotes, `estado-${nomeDaLista(lista)}.tsv`));
    const pulam = statusQuePulam(p.Retentar);
    let biblioteca = null;
    if (p.AnalisarBiblioteca) {
      const lidas = await d.beets.listarBiblioteca();
      biblioteca = lidas === null ? null : montarBiblioteca(lidas);
    }
    const vistas = new Map<string, number>();
    const linhas: LinhaAnalise[] = [];
    const conta = { unicas: 0, repetidas: 0, feitas: 0, naBiblioteca: 0 };
    for (const item of linhasDaLista) {
      const pedido = interpretarLinha(item.linha);
      const chave = normalizar(item.linha);
      const avisos: string[] = [];
      if (item.linha.indexOf(' - ') <= 0) {
        avisos.push("sem ' - ' entre artista e titulo: a linha inteira vira o titulo e o artista nao e conferido");
      } else if (pedido.tokensBase.length === 0) avisos.push('titulo vazio');
      if (pedido.remixer) avisos.push('o artista da linha e o remixer: o artista original sera aceito livremente');
      const e: LinhaAnalise = {
        sourceLine: item.linhaDeOrigem,
        line: item.linha,
        key: chave,
        artist: pedido.artista,
        title: pedido.base,
        mix: pedido.mix,
        duration: item.duracao > 0 ? item.duracao : null,
        original: pedido.original,
        remixer: pedido.remixer,
        queries: pedido.buscas,
        status: 'nova',
        duplicateOf: null,
        previous: null,
        warnings: avisos,
        libraryId: null,
      };
      const primeira = vistas.get(chave);
      if (!chave) e.status = 'ignorada';
      else if (primeira !== undefined) {
        e.status = 'repetida';
        e.duplicateOf = primeira;
        conta.repetidas++;
      } else {
        vistas.set(chave, item.linhaDeOrigem);
        conta.unicas++;
        // a faixa da biblioteca vale também para o que já foi feito: o app monta a playlist da lista com ela
        const naBiblioteca = acharNaBiblioteca(biblioteca, pedido);
        if (naBiblioteca) e.libraryId = naBiblioteca.id;
        const antes = memoria.get(chave);
        if (antes !== undefined) e.previous = antes;
        if (antes !== undefined && pulam.has(antes.toLowerCase())) {
          e.status = 'ja feita';
          conta.feitas++;
        } else if (naBiblioteca) {
          e.status = 'ja na biblioteca';
          conta.naBiblioteca++;
        }
      }
      linhas.push(e);
    }
    return {
      v: 1,
      ok: true,
      list: lista,
      total: linhasDaLista.length,
      unique: conta.unicas,
      duplicates: conta.repetidas,
      alreadyDone: conta.feitas,
      libraryChecked: biblioteca !== null,
      inLibrary: biblioteca === null ? null : conta.naBiblioteca,
      toProcess: conta.unicas - conta.feitas - conta.naBiblioteca,
      lines: linhas,
    };
  } catch (erro) {
    return { v: 1, ok: false, list: lista, error: (erro as Error).message };
  }
}
