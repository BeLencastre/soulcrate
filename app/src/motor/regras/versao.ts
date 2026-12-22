// A versão da faixa e a duração (docs/adr/0006), e o veredito de uma faixa não encontrada.
import type { RegraRecusa } from '@shared/eventos-lote';
import { type Pedido } from './linha';
import { aparar, arredondar } from './texto';

export type Versao = 'extended' | 'original' | 'club' | 'vip' | 'semnome' | 'radioedit';

/** As versões de `-Versoes` e o nome de cada uma nos motivos, na ordem das mensagens. */
export const NOME_DA_VERSAO: Readonly<Record<Versao, string>> = {
  extended: 'extended mix',
  original: 'original mix',
  club: 'club mix',
  vip: 'vip mix',
  semnome: 'sem versao no nome',
  radioedit: 'radio edit',
};

/** Versão → posição na ordem de preferência. */
export type OrdemDasVersoes = ReadonlyMap<Versao, number>;

function ehVersao(s: string): s is Versao {
  return Object.hasOwn(NOME_DA_VERSAO, s);
}

/**
 * "extended,club,original+semnome" → posição de cada uma ("+" junta na mesma posição). Vazio → null: a regra antiga,
 * sem o card. Lança com a mensagem do script.
 */
export function lerVersoes(texto: string): OrdemDasVersoes | null {
  if (!aparar(texto)) return null;
  const ordem = new Map<Versao, number>();
  let posicao = 0;
  for (const grupo of texto.split(',')) {
    const nomes = grupo
      .split('+')
      .map((n) => aparar(n).toLowerCase())
      .filter(Boolean);
    if (nomes.length === 0) continue;
    for (const n of nomes) {
      if (!ehVersao(n)) {
        throw new Error(`Versao desconhecida em -Versoes: '${n}'. Use: ${Object.keys(NOME_DA_VERSAO).join(', ')}.`);
      }
      if (ordem.has(n)) throw new Error(`Versao repetida em -Versoes: '${n}'.`);
      ordem.set(n, posicao);
    }
    posicao++;
  }
  if (ordem.size === 0) throw new Error('-Versoes precisa de pelo menos uma versao.');
  return ordem;
}

/** A versão do arquivo pelos rótulos do nome (já normalizados); só um rótulo que é inteiro uma versão conta. */
export function versaoDoArquivo(rotulos: readonly string[]): Versao {
  const achou = new Set<Versao>();
  for (const l of rotulos) {
    if (/^radio (edit|mix|version|cut)$/.test(l)) achou.add('radioedit');
    else if (/^extended( mix| version)?$/.test(l)) achou.add('extended');
    else if (/^club (mix|version)$/.test(l)) achou.add('club');
    else if (/^vip( mix| version)?$/.test(l)) achou.add('vip');
    else if (/^original( mix| version)?$/.test(l)) achou.add('original');
  }
  const ordem: readonly Versao[] = ['radioedit', 'extended', 'club', 'vip', 'original'];
  return ordem.find((v) => achou.has(v)) ?? 'semnome';
}

const PEDE_ORIGINAL: OrdemDasVersoes = new Map([
  ['original', 0],
  ['semnome', 0],
]);

/** As versões aceitas para a linha, ou null quando o card não vale para ela. */
export function versoesAceitas(pedido: Pedido, ordem: OrdemDasVersoes | null): OrdemDasVersoes | null {
  if (!ordem || !pedido.original) return null;
  return pedido.pedeOriginal ? PEDE_ORIGINAL : ordem;
}

export function formatarDuracao(segundos: number): string {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
}

/** Folga da duração de referência: 5 s ou 2%, o que for maior. */
export function folgaDaDuracao(referencia: number): number {
  return Math.max(5, arredondar(referencia * 0.02));
}

export type RegraDoMotivo = 'versao' | 'formato' | 'ambas' | '';

/** A regra que recusou o arquivo, pelo texto do motivo ('' = não era a faixa). */
export function regraDoMotivo(motivo: string): RegraDoMotivo {
  if (/^versao e formato: /i.test(motivo)) return 'ambas';
  if (/^(mix diferente|outra versao|versao nao aceita|duracao diferente|curta para a versao)/i.test(motivo)) {
    return 'versao';
  }
  if (/^(formato |mp3 |aac )/i.test(motivo)) return 'formato';
  return '';
}

/** O veredito da faixa não encontrada, pelos motivos dos arquivos ('' = nenhum arquivo era a faixa certa). */
export function recusadaPela(motivos: Iterable<string>): RegraRecusa | '' {
  let versao = 0;
  let formato = 0;
  let ambas = 0;
  for (const m of motivos) {
    const regra = regraDoMotivo(m);
    if (regra === 'versao') versao++;
    else if (regra === 'formato') formato++;
    else if (regra === 'ambas') ambas++;
  }
  if (versao + formato + ambas === 0) return '';
  if (formato === 0 && ambas === 0) return 'versao';
  if (versao === 0 && ambas === 0) return 'formato';
  return 'versao-e-formato';
}
