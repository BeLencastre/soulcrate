// As buscas de uma faixa, na ordem.
import type { Pedido } from './linha';

export interface Etapa {
  /** `artist` = busca só pelo artista, compartilhada entre as faixas dele */
  tipo: 'q' | 'artist';
  busca: string;
}

export function montarEtapas(
  pedido: Pedido,
  faixasPorArtista: (chaveArtista: string) => number,
  semBuscaArtista: boolean,
): Etapa[] {
  const usaArtista = !semBuscaArtista && pedido.tokensArtista.length > 0 && pedido.artistaBusca !== '';
  // artista com 2+ faixas na lista: busca o artista primeiro (uma busca serve para todas)
  const artistaPrimeiro = usaArtista && faixasPorArtista(pedido.chaveArtista) >= 2;
  const etapas: Etapa[] = [];
  const artista: Etapa = { tipo: 'artist', busca: pedido.artistaBusca };
  if (artistaPrimeiro) etapas.push(artista);
  for (const busca of pedido.buscas) etapas.push({ tipo: 'q', busca });
  if (usaArtista && !artistaPrimeiro) etapas.push(artista);
  const jaTem = pedido.buscas.map((b) => b.toLowerCase());
  for (const busca of pedido.buscasFinais) {
    if (!jaTem.includes(busca.toLowerCase())) etapas.push({ tipo: 'q', busca });
  }
  return etapas;
}
