// Os arquivos que as buscas trazem: qual serve, por que os outros não e em que ordem tentar.
import type { Formato } from '@shared/eventos-lote';
import { Contador } from './contador';
import { contemPalavra, distancia, dividirTrechos, palavraConhecida, temArtista, temTitulo } from './grafia';
import { entreParenteses, semParenteses, type Pedido } from './linha';
import {
  aparar,
  arredondar,
  compararTexto,
  ehAudio,
  ESPACO,
  extensao,
  juntarEspacos,
  normalizar,
  palavras,
  semExtensao,
  temAlguma,
  temTodas,
} from './texto';
import { formatarDuracao, folgaDaDuracao, NOME_DA_VERSAO, versaoDoArquivo, versoesAceitas } from './versao';
import type { OrdemDasVersoes } from './versao';

/** Um arquivo numa resposta de busca do slskd. */
export interface ArquivoRemoto {
  filename?: string;
  size?: number;
  length?: number;
  bitRate?: number;
  isVariableBitRate?: boolean;
  isLocked?: boolean;
}

export interface Resposta {
  username?: string;
  hasFreeUploadSlot?: boolean;
  queueLength?: number;
  uploadSpeed?: number;
  files?: ArquivoRemoto[] | null;
}

/** As opções do lote que mudam o que serve. */
export interface Regras {
  toleraGrafia: boolean;
  tituloAproximado: boolean;
  aceitarAacAiff: boolean;
  aceitarMp3320: boolean;
  aceitarMp3Menor: boolean;
  versoes: OrdemDasVersoes | null;
  /** segundos; 0 = desligado */
  duracaoMinima: number;
}

/** Formato de cada nível de preferência: só o que serve chega a ter um nível. */
export const FORMATO_POR_NIVEL: readonly Formato[] = ['FLAC', 'WAV', 'AIFF', 'MP3 320', 'AAC', 'MP3 256/VBR'];

export interface Recusado {
  serve: false;
  motivo: string;
  /** quão parecido era: título 2, artista 1; 4 = a faixa certa, só o formato não serviu */
  score: number;
}

export interface Aceito {
  serve: true;
  nivel: number;
  bonus: number;
  /** o trecho com palavras a mais, quando só passou pelo título aproximado */
  aproximado: string;
  posicaoDaVersao: number;
  duracaoConferida: boolean;
}

const inteiro = (n: number | undefined): number => (typeof n === 'number' && Number.isFinite(n) ? arredondar(n) : 0);

const COLCHETES_NO_COMECO = new RegExp(`\\]${ESPACO}*\\[`, 'gu');
const SO_COLCHETES = new RegExp(`^${ESPACO}*\\[`, 'u');

/** "[01][Vendex][Emotional_Khaos]" → "01 - Vendex - Emotional_Khaos" */
function abrirColchetes(nome: string): string {
  if (/[a-z]/i.test(semParenteses(nome)) || !SO_COLCHETES.test(nome)) return nome;
  return aparar(nome).replace(/^\[/, '').replace(/\]$/, '').replace(COLCHETES_NO_COMECO, ' - ');
}

const normalizarSemParenteses = (s: string): string => normalizar(semParenteses(s));

/** Avalia um arquivo. null = não é áudio (ignora em silêncio). */
export function avaliarArquivo(pedido: Pedido, f: ArquivoRemoto, regras: Regras): Recusado | Aceito | null {
  const nomeCompleto = String(f.filename ?? '');
  const ext = extensao(nomeCompleto);
  if (!ehAudio(ext)) return null;
  const partes = nomeCompleto.split(/[\\/]/);
  const nome = abrirColchetes(semExtensao(partes.at(-1) ?? ''));
  const parenteses = entreParenteses(nome).join(' ');
  const semPar = semParenteses(nome);
  // as duas pastas acima do arquivo (quando há) e o nome: onde o artista pode aparecer
  const fim = partes.slice(-3).slice(0, Math.min(2, partes.length - 1));
  const caminho = [...fim, nome].join(' ');
  const tem = (preciso: readonly string[], texto: string): boolean => temTodas(preciso, texto);

  const tituloOk = temTitulo(pedido.tokensBase, normalizar(semPar), regras.toleraGrafia);
  const dosParenteses = normalizar(parenteses);
  let artistaOk = temArtista(pedido, pedido.remixer ? normalizar(caminho) : normalizarSemParenteses(caminho));
  // o artista pedido dentro do parêntese, junto do mix pedido ("... (Selecta Klub Mix)"): é a versão dele
  if (!artistaOk && pedido.tokensMix.length > 0 && temArtista(pedido, dosParenteses)) {
    artistaOk = tem(pedido.tokensMix, dosParenteses);
  }
  const score = (tituloOk ? 2 : 0) + (artistaOk ? 1 : 0);
  const recusa = (motivo: string, s = score): Recusado => ({ serve: false, motivo, score: s });

  if (f.isLocked) return recusa('bloqueado pelo usuario');
  if (f.length && inteiro(f.length) < 90) return recusa('curto demais (previa)');
  if (!tituloOk) return recusa('titulo diferente');
  if (!artistaOk) return recusa('artista nao aparece');

  let porqueVersao = '';
  if (pedido.tokensMix.length > 0) {
    // outro mix: não confere o resto do nome (o mix diferente explica as palavras a mais), só o formato
    if (!tem(pedido.tokensMix, normalizar(parenteses || semPar))) porqueVersao = 'mix diferente';
  }
  const artistaNoNome = temArtista(pedido, normalizar(nome));
  const trechos = porqueVersao ? [] : dividirTrechos(semPar);
  let aproximado = '';
  let tituloNoProprioTrecho = false;
  let outrasPalavras = false;
  const tituloEhArtista =
    pedido.tokensArtista.length > 0 && pedido.tokensBase.every((t) => pedido.tokensArtista.includes(t));

  for (const trecho of trechos) {
    const n = normalizar(trecho);
    const doTrecho = palavras(trecho).filter((p) => !/^\p{Nd}+$/u.test(p));
    if (doTrecho.length === 0) continue;
    const ehDoArtista = pedido.tokensArtista.length > 0 && temAlguma(pedido.tokensArtista, n);
    if (temTitulo(pedido.tokensBase, n, regras.toleraGrafia) && !ehDoArtista) tituloNoProprioTrecho = true;
    if (ehDoArtista) continue; // trecho do artista: feat. etc. são livres
    const partesDoTrecho = n.split(' ');
    const temAlgoDoTitulo = pedido.tokensBase.some((t) => contemPalavra(t, partesDoTrecho, regras.toleraGrafia));
    if (!temAlgoDoTitulo) {
      outrasPalavras = true;
      // trecho sem o título e sem o artista pedido = outro artista (no remix o artista original é livre)
      if (pedido.remixer) continue;
      if (!artistaNoNome) return recusa(`outro artista no nome: '${aparar(trecho)}'`);
      continue; // ex.: nome do álbum no arquivo
    }
    for (const w of doTrecho) {
      if (palavraConhecida(pedido, w, regras.toleraGrafia)) continue;
      if (regras.tituloAproximado && !aproximado) {
        aproximado = aparar(trecho);
        break;
      }
      return recusa(`palavra a mais no titulo: '${w}'`);
    }
  }
  // "05-kobosil_x_somewhen--hora" para "Kobosil - X": o "x" só aparece colado no nome do artista
  if (!tituloNoProprioTrecho && outrasPalavras && trechos.length > 1 && !tituloEhArtista) {
    return recusa('titulo so aparece junto do nome do artista');
  }

  // --- regra da versão: o nome (card -Versoes ou palavras de versão fora da linha), depois a duração
  const aceitas = versoesAceitas(pedido, regras.versoes);
  let posicaoDaVersao = 0;
  let versao = '';
  if (aceitas) {
    const rotulos = [...entreParenteses(nome).map(normalizar), ...trechos.map(normalizar)];
    const v = versaoDoArquivo(rotulos);
    versao = v;
    const posicao = aceitas.get(v);
    if (posicao !== undefined) posicaoDaVersao = posicao;
    else if (!porqueVersao) porqueVersao = `versao nao aceita ('${NOME_DA_VERSAO[v]}')`;
  }
  if (!porqueVersao) {
    const palavrasDoNome = normalizar(nome).split(' ');
    // Radio Edit e VIP Mix aceitas no card: as palavras delas deixam de recusar
    const livres = versao === 'radioedit' ? ['radio', 'edit'] : versao === 'vip' ? ['vip'] : [];
    const proibida = pedido.proibidas.find((b) => !livres.includes(b) && palavrasDoNome.includes(b));
    if (proibida !== undefined) porqueVersao = `outra versao ('${proibida}')`;
  }
  // a duração confere se o arquivo é mesmo a versão que diz ser; sem duração informada, não há o que conferir
  const segundos = f.length ? inteiro(f.length) : 0;
  let duracaoConferida = false;
  if (!porqueVersao && segundos > 0) {
    const referencia = regras.versoes ? pedido.duracao : 0;
    if (referencia > 0) {
      duracaoConferida = true;
      if (Math.abs(segundos - referencia) > folgaDaDuracao(referencia)) {
        porqueVersao = `duracao diferente (${formatarDuracao(segundos)}, a linha pede ${formatarDuracao(referencia)})`;
      }
    } else if (regras.duracaoMinima > 0 && pedido.original) {
      duracaoConferida = true;
      if (segundos < regras.duracaoMinima) {
        porqueVersao = `curta para a versao (${formatarDuracao(segundos)}, minimo ${formatarDuracao(regras.duracaoMinima)})`;
      }
    }
  }

  const formato = avaliarFormato(ext, f, regras);
  if (porqueVersao && formato.nivel < 0) return recusa(`versao e formato: ${porqueVersao} + ${formato.porque}`);
  if (porqueVersao) return recusa(porqueVersao);
  if (formato.nivel < 0) return recusa(formato.porque, 4); // era a faixa certa, só o formato não serviu

  const bonus = pedido.original && /original mix|extended mix|extended version|club mix/.test(normalizar(nome)) ? 1 : 0;
  return { serve: true, nivel: formato.nivel, bonus, aproximado, posicaoDaVersao, duracaoConferida };
}

function avaliarFormato(ext: string, f: ArquivoRemoto, regras: Regras): { nivel: number; porque: string } {
  const tamanho = Number(f.size ?? 0);
  const duracao = inteiro(f.length);
  let kbps = f.bitRate ? inteiro(f.bitRate) : 0;
  const vbr = Boolean(f.isVariableBitRate);
  if (kbps <= 0 && ext === 'mp3' && tamanho > 0 && duracao > 0) {
    // muitos clientes não informam o bitrate: estima por tamanho e duração, com folga para a capa e as tags
    const estimado = arredondar((tamanho * 8) / duracao / 1000);
    kbps = estimado >= 310 ? 320 : estimado >= 250 ? 256 : estimado;
  }
  if (kbps <= 0 && (ext === 'm4a' || ext === 'aac') && tamanho > 0 && duracao > 0) {
    kbps = arredondar((tamanho * 8) / duracao / 1000);
  }
  const nivel = (n: number) => ({ nivel: n, porque: '' });
  const nao = (porque: string) => ({ nivel: -1, porque });
  // FLAC e WAV sempre servem. AIFF e AAC só com -AceitarAacAiff; MP3 320 só com -AceitarMp3320; MP3 256/VBR só com
  // -AceitarMp3Menor (que já inclui o 320).
  switch (ext) {
    case 'flac':
      return nivel(0);
    case 'wav':
      return nivel(1);
    case 'aif':
    case 'aiff':
      return regras.aceitarAacAiff ? nivel(2) : nao(`formato ${ext} (use -AceitarAacAiff)`);
    case 'mp3':
      if (kbps >= 315) {
        return regras.aceitarMp3320 || regras.aceitarMp3Menor ? nivel(3) : nao(`mp3 ${kbps} kbps (use -AceitarMp3320)`);
      }
      if (kbps >= 256 || (vbr && kbps >= 220)) {
        return regras.aceitarMp3Menor ? nivel(5) : nao(`mp3 ${kbps} kbps${vbr ? ' VBR' : ''} (use -AceitarMp3Menor)`);
      }
      return nao(`mp3 ${kbps} kbps (qualidade baixa)`);
    case 'm4a':
    case 'aac':
      // o bitrate vem primeiro: AAC abaixo de 250 kbps não serve nem com a opção
      if (kbps < 250) return nao(`aac ${kbps} kbps (qualidade baixa)`);
      return regras.aceitarAacAiff ? nivel(4) : nao(`formato ${ext} (use -AceitarAacAiff)`);
    default:
      return nao(`formato ${ext}`);
  }
}

// ---------------------------------------------------------------- diagnóstico e candidatos

export interface Parecido {
  score: number;
  motivo: string;
  usuario: string;
  arquivo: string;
  texto: string;
}

const LIMITE_DE_PARECIDOS = 300;

/** O que já se recusou para uma faixa: a contagem de motivos e os arquivos que chegaram perto. */
export class Diagnostico {
  readonly motivos = new Contador();
  readonly parecidos: Parecido[] = [];

  anotar(motivo: string, score: number, usuario: string, arquivo: string): void {
    this.motivos.somar(motivo);
    if (score < 1) return; // sem título nem artista: lixo da busca
    if (this.parecidos.length >= LIMITE_DE_PARECIDOS) {
      // Cheia, sai o menos parecido e não o que chegou por último: a faixa certa, recusada só pelo formato,
      // decide a mensagem da faixa e pode vir depois de centenas de outros arquivos.
      const pior = Math.min(...this.parecidos.map((x) => x.score));
      if (score <= pior) return;
      this.parecidos.splice(
        this.parecidos.findLastIndex((x) => x.score === pior),
        1,
      );
    }
    const texto = `${motivo.padEnd(40)} ${usuario} :: ${arquivo}`;
    this.parecidos.push({ score, motivo, usuario, arquivo, texto });
  }
}

export interface Candidato {
  usuario: string;
  arquivo: string;
  tamanho: number;
  nivel: number;
  bonus: number;
  posicaoDaVersao: number;
  duracaoConferida: boolean;
  aproximado: string;
  livre: boolean;
  fila: number;
  velocidade: number;
}

/**
 * Os arquivos que servem, um por usuário, na ordem de tentativa. `diagnostico` nulo não anota os recusados.
 * `usuariosRuins` conta quem já travou ou recusou nesta execução.
 */
export function candidatos(
  pedido: Pedido,
  respostas: readonly Resposta[],
  regras: Regras,
  usuariosRuins: Contador,
  diagnostico: Diagnostico | null,
): Candidato[] {
  const lista: Candidato[] = [];
  for (const r of respostas) {
    for (const f of r.files ?? []) {
      if (!f) continue;
      let res: Recusado | Aceito | null;
      try {
        res = avaliarArquivo(pedido, f, regras);
      } catch {
        res = { serve: false, motivo: 'nome de arquivo ilegivel', score: 0 }; // um arquivo estranho não derruba a busca
      }
      if (res === null) continue;
      if (!res.serve) {
        diagnostico?.anotar(res.motivo, res.score, String(r.username ?? ''), String(f.filename ?? ''));
        continue;
      }
      lista.push({
        usuario: String(r.username ?? ''),
        arquivo: String(f.filename ?? ''),
        tamanho: Number(f.size ?? 0),
        nivel: res.nivel,
        bonus: res.bonus,
        posicaoDaVersao: res.posicaoDaVersao,
        duracaoConferida: res.duracaoConferida,
        aproximado: res.aproximado,
        livre: Boolean(r.hasFreeUploadSlot),
        fila: inteiro(r.queueLength),
        velocidade: Number(r.uploadSpeed ?? 0),
      });
    }
  }
  const sim = (b: boolean): number => (b ? 1 : 0);
  const ruim = (c: Candidato): number => sim(usuariosRuins.total(c.usuario) >= 2);
  // título exato antes do aproximado; quem travou 2+ vezes vai para o fim. Com o card de versão: a ordem do card,
  // duração conferida antes da não informada, formato. Sem ele: formato, falhas, mix preferido.
  // Depois: vaga livre, fila, velocidade.
  lista.sort((a, b) => {
    const comuns = sim(!!a.aproximado) - sim(!!b.aproximado) || ruim(a) - ruim(b);
    if (comuns) return comuns;
    const preferencia = regras.versoes
      ? a.posicaoDaVersao - b.posicaoDaVersao ||
        sim(b.duracaoConferida) - sim(a.duracaoConferida) ||
        a.nivel - b.nivel ||
        usuariosRuins.total(a.usuario) - usuariosRuins.total(b.usuario)
      : a.nivel - b.nivel || usuariosRuins.total(a.usuario) - usuariosRuins.total(b.usuario) || b.bonus - a.bonus;
    return preferencia || sim(b.livre) - sim(a.livre) || a.fila - b.fila || b.velocidade - a.velocidade;
  });
  const vistos = new Set<string>();
  return lista.filter((c) => {
    const u = c.usuario.toLowerCase();
    if (vistos.has(u)) return false;
    vistos.add(u);
    return true;
  });
}

// ---------------------------------------------------------------- o que o artista tem no Soulseek

export interface TituloDoArtista {
  titulo: string;
  chave: string;
  usuarios: number;
}

const PREFIXO_DE_FAIXA = new RegExp(`^${ESPACO}*[a-d]?\\p{Nd}{1,4}${ESPACO}*[.\\-_ ]${ESPACO}*`, 'iu');
const MIX_ORIGINAL = new RegExp(`${ESPACO}*[([](original mix|extended mix|original)[)\\]]`, 'giu');
const COLCHETE_NO_FIM = new RegExp(`${ESPACO}*\\[[^\\]]*\\]${ESPACO}*$`, 'u');

/** Títulos limpos da busca só pelo artista, os mais compartilhados primeiro. */
export function titulosDoArtista(pedido: Pedido, respostas: readonly Resposta[]): TituloDoArtista[] {
  const titulos = new Map<string, TituloDoArtista>();
  for (const r of respostas) {
    const vistosAqui = new Set<string>();
    for (const f of r.files ?? []) {
      if (!f) continue;
      const nomeCompleto = String(f.filename ?? '');
      if (!ehAudio(extensao(nomeCompleto))) continue;
      if (f.length && inteiro(f.length) < 90) continue;
      const partes = nomeCompleto.split(/[\\/]/);
      if (!temArtista(pedido, normalizar(partes.slice(-3).join(' ')))) continue;
      const nome = abrirColchetes(semExtensao(partes.at(-1) ?? '')).replace(PREFIXO_DE_FAIXA, '');
      const trechos = dividirTrechos(nome).filter((t) => !temArtista(pedido, normalizar(t)) && /[a-z]{2}/i.test(t));
      const ultimo = trechos.at(-1);
      if (ultimo === undefined) continue;
      let titulo = aparar(juntarEspacos(ultimo.replace(/_/g, ' ')));
      titulo = aparar(titulo.replace(MIX_ORIGINAL, '').replace(COLCHETE_NO_FIM, ''));
      const chave = normalizar(titulo);
      if (!chave || /^[0-9a-f]{6,}$/.test(chave) || chave.length < 2) continue; // hashes e lixo
      if (vistosAqui.has(chave)) continue;
      vistosAqui.add(chave);
      const item = titulos.get(chave) ?? { titulo, chave, usuarios: 0 };
      item.usuarios++;
      titulos.set(chave, item);
    }
  }
  return [...titulos.values()].sort((a, b) => b.usuarios - a.usuarios || compararTexto(a.titulo, b.titulo));
}

/** Os títulos mais parecidos com o pedido, para sugerir a correção da lista. */
export function sugestoesDeTitulo(
  pedido: Pedido,
  titulos: readonly TituloDoArtista[],
  toleraGrafia: boolean,
): string[] {
  const preciso = pedido.tokensBase;
  if (preciso.length === 0) return [];
  const notas: { titulo: string; nota: number }[] = [];
  for (const t of titulos) {
    const lista = t.chave.split(' ');
    let acertos = preciso.filter((w) => contemPalavra(w, lista, toleraGrafia)).length;
    if (acertos === 0 && distancia(preciso.join(' '), t.chave, 3) <= 3) acertos = 0.5;
    if (acertos > 0) {
      const nota = acertos / preciso.length - 0.02 * Math.max(0, lista.length - preciso.length);
      notas.push({ titulo: t.titulo, nota });
    }
  }
  return notas
    .sort((a, b) => b.nota - a.nota)
    .slice(0, 5)
    .map((n) => n.titulo);
}
