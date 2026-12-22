// Por que uma faixa não foi encontrada: o bloco no diagnostico-<id>.txt e o evento `item.diagnostic`.
import { anexarLinhas } from '../arquivos';
import { sugestoesDeTitulo, type TituloDoArtista } from '../regras/arquivo';
import { formatarDuracao, recusadaPela } from '../regras/versao';
import type { Lote } from './contexto';
import type { Item } from './item';

const NOME_DA_REGRA = { versao: 'versao', formato: 'formato', 'versao-e-formato': 'versao e formato' } as const;

/**
 * @param titulos o que a busca só pelo artista achou dele, ou null se ela não foi feita
 */
export function registrarDiagnostico(lote: Lote, it: Item, titulos: readonly TituloDoArtista[] | null): void {
  const { regras, portas } = lote;
  const pedido = it.pedido;
  const linhas = [
    '',
    `### ${it.line}`,
    `    buscas: ${it.etapas.map((e) => (e.tipo === 'artist' ? `[artista] ${e.busca}` : e.busca)).join(' | ')}`,
  ];
  if (it.skipped) linhas.push(`    (${it.skipped} busca(s) pulada(s): a busca so pelo artista ja veio completa)`);
  if (it.corrected) linhas.push(`    ${it.corrected}`);
  if (it.catNote) linhas.push(`    catalogo: ${it.catNote}`);
  if (pedido.remixer) linhas.push('    (o artista da linha e o remixer: o artista original foi aceito livremente)');
  const comDuracao = regras.versoes !== null && pedido.duracao > 0;
  if (comDuracao) linhas.push(`    duracao pedida: ${formatarDuracao(pedido.duracao)}`);
  const motivos = it.diagnostico.motivos.emOrdem();
  const regra = recusadaPela(it.diagnostico.motivos.chaves());
  if (regra) linhas.push(`    recusada pela regra: ${NOME_DA_REGRA[regra]}`);
  if (motivos.length) linhas.push(`    motivos: ${motivos.map((m) => `${m.chave} x${m.total}`).join('; ')}`);
  const parecidos = [...it.diagnostico.parecidos].sort((a, b) => b.score - a.score).slice(0, 10);
  if (parecidos.length) linhas.push('    arquivos mais parecidos:', ...parecidos.map((d) => `      ${d.texto}`));
  else linhas.push('    nenhum arquivo com o titulo ou o artista apareceu');

  let sugestoes: string[] = [];
  if (titulos !== null) {
    if (titulos.length) {
      sugestoes = sugestoesDeTitulo(pedido, titulos, regras.toleraGrafia);
      if (sugestoes.length) linhas.push(`    talvez seja: ${sugestoes.join(' | ')}`);
      const amostra = titulos.slice(0, 40).map((t) => (t.usuarios > 1 ? `${t.titulo} (${t.usuarios})` : t.titulo));
      linhas.push(
        `    catalogo de '${pedido.artista}' no Soulseek (${titulos.length} titulos, os mais compartilhados primeiro): ` +
          amostra.join(' | ') +
          (titulos.length > 40 ? ' | ...' : ''),
      );
    } else {
      linhas.push(`    a busca so por '${pedido.artista}' nao achou nenhuma faixa desse artista`);
    }
  }
  try {
    anexarLinhas(portas.disco, lote.arquivos.diagnostico, linhas);
  } catch {
    return; // sem o arquivo, a faixa já terminou e o lote segue
  }

  lote.emitir({
    type: 'item.diagnostic',
    key: it.key,
    line: it.line,
    searches: it.etapas.map((e) => ({ kind: e.tipo, query: e.busca })),
    skipped: it.skipped,
    corrected: it.corrected,
    catalog: it.catNote,
    remixer: pedido.remixer,
    responses: it.respostas,
    reasons: Object.fromEntries(motivos.map((m) => [m.chave, m.total])),
    closest: parecidos.map((d) => ({ reason: d.motivo, user: d.usuario, file: d.arquivo, score: d.score })),
    suggestions: sugestoes,
    artistSearched: titulos !== null,
    artistCatalog: (titulos ?? []).slice(0, 100).map((t) => ({ title: t.titulo, users: t.usuarios })),
    artistCatalogTotal: (titulos ?? []).length,
    ...(regra ? { rejectedBy: regra } : {}),
    ...(comDuracao ? { duration: pedido.duracao } : {}),
  });
}
