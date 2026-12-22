// O fim da execução: resultado-<id>.txt, nao-baixadas-<id>.txt e o resumo na tela.
import { gravarLinhas } from '../arquivos';
import { arredondar } from '../regras/texto';
import type { Lote } from './contexto';
import type { Item } from './item';

/** status → quantas faixas, do maior para o menor */
export function resumoPorStatus(itens: readonly Item[]): [string, number][] {
  const grupos = new Map<string, number>();
  for (const it of itens) grupos.set(it.status, (grupos.get(it.status) ?? 0) + 1);
  return [...grupos].sort((a, b) => b[1] - a[1]);
}

function detalhe(it: Item): string {
  if (it.note) return it.note;
  return it.via ? `${it.local}  [${it.via}]` : it.local;
}

export function gravarRelatorios(lote: Lote, minutos: number): void {
  const { itens, arquivos, usuariosRuins } = lote;
  const { disco, tela } = lote.portas;
  gravarLinhas(
    disco,
    arquivos.resultado,
    itens.map((it) => `${it.status.toUpperCase()}\t${it.line}\t${detalhe(it)}`),
  );
  const faltaram = itens.filter((i) => i.status === 'falhou' || i.status === 'nao encontrada');
  if (faltaram.length) {
    gravarLinhas(
      disco,
      arquivos.naoBaixadas,
      faltaram.map((i) => i.line),
    );
  }
  tela.escrever('');
  tela.escrever(`==== Resumo (${arredondar(minutos)} min) ====`, 'ciano');
  for (const [status, n] of resumoPorStatus(itens)) tela.escrever(`${String(n).padStart(5)}  ${status}`);
  tela.escrever(`Relatorio: ${arquivos.resultado}`);
  if (disco.existe(arquivos.logDoBeets)) tela.escrever(`Log do beets: ${arquivos.logDoBeets}`);
  if (disco.existe(arquivos.diagnostico)) {
    tela.escrever(`Por que nao achou (arquivos recusados): ${arquivos.diagnostico}`);
  }
  const soFormato = itens.filter((i) => i.status === 'nao encontrada' && /^existe, mas/i.test(i.note)).length;
  const fora = itens.filter((i) => i.fora && i.status === 'nao encontrada').length;
  if (fora) {
    tela.escrever(
      `${fora} nao encontrada(s) nem existem no catalogo do artista (titulo provavelmente errado na lista): veja ${arquivos.catalogo}`,
      'amarelo',
    );
  }
  if (usuariosRuins.tamanho) {
    const piores = usuariosRuins
      .emOrdem()
      .slice(0, 5)
      .map((u) => `${u.chave} x${u.total}`);
    tela.escrever(`Usuarios que travaram (evitados nas faixas seguintes): ${piores.join(', ')}`, 'cinzaEscuro');
  }
  if (soFormato) {
    tela.escrever(
      `${soFormato} faixa(s) existem, mas so em AIFF/AAC, MP3 ou outro formato recusado: rode as nao baixadas com -AceitarAacAiff -AceitarMp3320 -AceitarMp3Menor`,
      'amarelo',
    );
  }
  if (faltaram.length) {
    tela.escrever(
      `Para tentar de novo so as que faltaram:  baixar-lista.bat lotes\\nao-baixadas-${lote.id}.txt -AceitarMp3Menor -AceitarWav`,
      'amarelo',
    );
  }
}
