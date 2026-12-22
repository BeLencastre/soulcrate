// Os downloads: enfileira no slskd, troca de usuário quando trava ou falha, e acha o arquivo que chegou.
import { join } from 'node:path';
import type { Formato } from '@shared/eventos-lote';
import type { Transferencia } from '../portas';
import { FORMATO_POR_NIVEL, type Candidato } from '../regras/arquivo';
import { arredondar, extensao, nomeDoArquivo, semExtensao } from '../regras/texto';
import { finalizar, type Lote } from './contexto';
import type { Item } from './item';

export const formatoDe = (c: Candidato): Formato => FORMATO_POR_NIVEL[c.nivel] ?? 'FLAC';

// O slskd diz "Succeeded" antes de mover o arquivo de incomplete/ para downloads/. São volumes diferentes
// no contêiner, então ele copia: o destino demora a aparecer e, por um tempo, aparece pela metade.
const ESPERA_DO_ARQUIVO_MS = 2 * 60_000;

const chaveDaTransferencia = (usuario: string, arquivo: string): string => `${usuario}|${arquivo}`.toLowerCase();

export async function iniciarDownload(lote: Lote, it: Item): Promise<void> {
  const { slskd, tela, relogio } = lote.portas;
  while (it.idx < it.candidatos.length && it.idx < lote.p.Tentativas) {
    const c = it.candidatos[it.idx];
    if (!c) break;
    try {
      await slskd.baixar(c.usuario, c.arquivo, c.tamanho);
      it.atual = c;
      it.started = relogio.agora();
      it.status = 'baixando';
      it.remoteQueued = false;
      it.activeAt = null;
      it.concluidoEm = null;
      tela.escrever(`  -> ${it.line}  [${formatoDe(c)} de ${c.usuario}, tentativa ${it.idx + 1}]`, 'cianoEscuro');
      return;
    } catch (e) {
      const motivo = (e as Error).message;
      tela.escrever(`     x nao enfileirou em ${c.usuario}: ${motivo}`, 'amareloEscuro');
      lote.emitir({
        type: 'item.attemptFailed',
        key: it.key,
        user: c.usuario,
        attempt: it.idx + 1,
        reason: `nao enfileirou: ${motivo}`,
      });
      it.idx++;
    }
  }
  finalizar(lote, it, 'falhou', it.note || 'nenhum usuario aceitou');
}

async function proximoCandidato(lote: Lote, it: Item, porque: string): Promise<void> {
  lote.portas.tela.escrever(`     x ${it.line}: ${porque}`, 'amareloEscuro');
  lote.emitir({
    type: 'item.attemptFailed',
    key: it.key,
    user: it.atual?.usuario ?? null,
    attempt: it.idx + 1,
    reason: porque,
  });
  // evita o mesmo usuário lento nas próximas faixas
  if (it.atual) lote.usuariosRuins.somar(it.atual.usuario);
  it.note = porque;
  it.idx++;
  await iniciarDownload(lote, it);
}

async function todasAsTransferencias(lote: Lote): Promise<Map<string, Transferencia>> {
  const mapa = new Map<string, Transferencia>();
  for (const u of await lote.portas.slskd.transferencias()) {
    for (const d of u.directories ?? []) {
      for (const f of d.files ?? []) {
        const chave = chaveDaTransferencia(u.username ?? '', f.filename ?? '');
        const antes = mapa.get(chave);
        if (!antes || (f.requestedAt ?? '') > (antes.requestedAt ?? '')) mapa.set(chave, f);
      }
    }
  }
  return mapa;
}

async function cancelar(lote: Lote, c: Candidato, t: Transferencia | undefined): Promise<void> {
  if (t?.id) await lote.portas.slskd.cancelarTransferencia(c.usuario, t.id).catch(() => undefined);
}

/** O arquivo que o slskd gravou em `downloads/`, pelo nome remoto; null se não der para achar. */
export function acharArquivoBaixado(lote: Lote, c: Candidato, desde: number): string | null {
  const { disco } = lote.portas;
  const pasta = lote.caminhos.downloads;
  const [remota, nome] = [c.arquivo.split(/[\\/]/).at(-2), nomeDoArquivo(c.arquivo)];
  // o slskd salva em downloads\<pasta remota>\<arquivo>. O nome vem de outro usuário: ".." não sai da pasta
  if (remota && remota !== '..' && remota !== '.' && nome !== '..') {
    const direto = join(pasta, remota, nome);
    if (disco.existe(direto)) return direto;
  }
  // o slskd troca caracteres inválidos no Windows por "_": compara com as duas formas
  const inicio = semExtensao(nome);
  const semInvalidos = inicio.replace(/[<>:"|?*]/g, '_');
  const ext = extensao(nome).toLowerCase();
  const achados = disco
    .arquivos(pasta)
    .filter((f) => {
      const base = semExtensao(f.nome);
      return (
        extensao(f.nome).toLowerCase() === ext &&
        (base.startsWith(inicio) || base.startsWith(semInvalidos)) &&
        f.modificadoEm >= desde - 60_000
      );
    })
    .sort((a, b) => b.modificadoEm - a.modificadoEm);
  return achados[0]?.caminho ?? null;
}

/** Confere todos os downloads em andamento com uma única chamada. */
export async function acompanharDownloads(lote: Lote): Promise<void> {
  const ativos = lote.itens.filter((i) => i.status === 'baixando');
  if (ativos.length === 0) return;
  const { p, portas } = lote;
  const transferencias = await todasAsTransferencias(lote);
  for (const it of ativos) {
    const c = it.atual;
    if (!c) continue;
    const t = transferencias.get(chaveDaTransferencia(c.usuario, c.arquivo));
    const estado = t?.state ?? '';
    it.remoteQueued = /queued/i.test(estado) && /remotely/i.test(estado);
    if (it.activeAt === null && /initializing|inprogress/i.test(estado)) it.activeAt = portas.relogio.agora();
    const minutos = (portas.relogio.agora() - it.started) / 60_000;
    // o tempo máximo conta a partir do início da transferência, não da espera na fila
    const ativaDemais = it.activeAt !== null && (portas.relogio.agora() - it.activeAt) / 60_000 > p.DownloadMaxMin;
    // só troca de usuário rápido quando há outro para tentar; com o último, espera mais
    const ultimo = it.idx + 1 >= Math.min(it.candidatos.length, p.Tentativas);
    if (/succeeded/i.test(estado)) {
      const arquivo = acharArquivoBaixado(lote, c, it.started);
      const inteiro = arquivo !== null && (t?.size === undefined || portas.disco.tamanho(arquivo) === t.size);
      if (!inteiro) {
        it.concluidoEm ??= portas.relogio.agora();
        if (portas.relogio.agora() - it.concluidoEm < ESPERA_DO_ARQUIVO_MS) continue;
        finalizar(lote, it, 'baixada', `baixou, mas o arquivo nao foi localizado em ${lote.caminhos.downloads}`);
        continue;
      }
      it.local = arquivo;
      portas.tela.escrever(`  OK BAIXADA: ${it.line}`, 'verde');
      if (p.SemBeets) finalizar(lote, it, 'baixada');
      else it.status = 'importar';
    } else if (/errored|rejected|timedout|cancelled|aborted|failed/i.test(estado)) {
      await cancelar(lote, c, t);
      await proximoCandidato(lote, it, `${c.usuario}: ${estado}`);
    } else if (!t && minutos > 1) {
      await proximoCandidato(lote, it, `transferencia sumiu da fila (${c.usuario})`);
    } else if (/queued/i.test(estado) && minutos > (ultimo ? p.FilaUltimoMin : p.FilaMaxMin)) {
      await cancelar(lote, c, t);
      await proximoCandidato(lote, it, `fila longa em ${c.usuario} (>${arredondar(minutos)} min)`);
    } else if (ativaDemais || (it.activeAt === null && !/queued/i.test(estado) && minutos > p.DownloadMaxMin)) {
      await cancelar(lote, c, t);
      await proximoCandidato(lote, it, `tempo esgotado em ${c.usuario} (>${p.DownloadMaxMin} min)`);
    }
  }
}
