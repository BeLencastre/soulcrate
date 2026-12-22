// A biblioteca do beets, para pular o que já existe (a leitura, que chama o docker, fica no adaptador).
import { temArtista } from './grafia';
import type { Pedido } from './linha';
import { normalizar, temTodas } from './texto';

export interface FaixaDaBiblioteca {
  /** o $id do beets */
  id: number;
  artista: string;
  titulo: string;
}

export interface Biblioteca {
  total: number;
  indice: ReadonlyMap<string, readonly FaixaDaBiblioteca[]>;
}

/** As linhas do `ls -f '$id|||$artist|||$title'` indexadas pelas palavras do artista. */
export function montarBiblioteca(linhas: readonly string[]): Biblioteca {
  const indice = new Map<string, FaixaDaBiblioteca[]>();
  let total = 0;
  for (const linha of linhas) {
    const i = linha.indexOf('|||');
    const j = i < 0 ? -1 : linha.indexOf('|||', i + 3);
    if (j < 0) continue;
    const id = linha.slice(0, i).trim();
    if (!/^[+-]?\d+$/.test(id)) continue;
    const faixa: FaixaDaBiblioteca = {
      id: Number(id),
      artista: normalizar(linha.slice(i + 3, j)),
      titulo: normalizar(linha.slice(j + 3)),
    };
    for (const palavra of new Set(faixa.artista.split(' '))) {
      if (!palavra) continue;
      const lista = indice.get(palavra);
      if (lista) lista.push(faixa);
      else indice.set(palavra, [faixa]);
    }
    total++;
  }
  return { total, indice };
}

/** A faixa da biblioteca que casa com o pedido, ou null. */
export function acharNaBiblioteca(biblioteca: Biblioteca | null, pedido: Pedido): FaixaDaBiblioteca | null {
  const primeira = pedido.tokensArtista[0];
  if (!biblioteca || primeira === undefined) return null;
  for (const faixa of biblioteca.indice.get(primeira) ?? []) {
    if (!temTodas(pedido.tokensBase, faixa.titulo)) continue;
    if (!temArtista(pedido, `${faixa.artista} ${faixa.titulo}`)) continue;
    if (pedido.tokensMix.length > 0 && !temTodas(pedido.tokensMix, faixa.titulo)) continue;
    const palavras = faixa.titulo.split(' ');
    if (!pedido.proibidas.some((p) => palavras.includes(p))) return faixa;
  }
  return null;
}
