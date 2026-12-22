// As regras do motor contra os casos que a biblioteca em PowerShell também lê (tests/fixtures/lote/regras.json, com o
// resultado gerado por tests/Gerar-Casos-Regras.ps1; o Pester confere o outro lado em baixar-lista.casos.Tests.ps1).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  avaliarArquivo,
  candidatos,
  Diagnostico,
  sugestoesDeTitulo,
  titulosDoArtista,
} from '../../src/motor/regras/arquivo';
import type { ArquivoRemoto, Regras, Resposta } from '../../src/motor/regras/arquivo';
import { acharNaBiblioteca, montarBiblioteca } from '../../src/motor/regras/biblioteca';
import { acharNoCatalogo, escaparLucene, lerGravacoes, tituloBase } from '../../src/motor/regras/catalogo';
import { Contador } from '../../src/motor/regras/contador';
import { montarEtapas } from '../../src/motor/regras/etapas';
import { contemPalavra, distancia } from '../../src/motor/regras/grafia';
import { buscaValida, duracaoDaLinha, interpretarLinha, limparBusca, limparLinha } from '../../src/motor/regras/linha';
import { lerLista } from '../../src/motor/regras/lista';
import { normalizar, palavras } from '../../src/motor/regras/texto';
import {
  lerVersoes,
  NOME_DA_VERSAO,
  recusadaPela,
  regraDoMotivo,
  versaoDoArquivo,
} from '../../src/motor/regras/versao';
import type { Versao } from '../../src/motor/regras/versao';

/* eslint-disable @typescript-eslint/no-explicit-any -- as entradas vêm de um JSON e cada grupo tem um formato */
type Entrada = any;

interface RegrasDoCaso {
  toleraGrafia?: boolean;
  tituloAproximado?: boolean;
  aceitarAacAiff?: boolean;
  aceitarMp3320?: boolean;
  aceitarMp3Menor?: boolean;
  versoes?: string;
  duracaoMinima?: number;
}

function regras(r: RegrasDoCaso = {}): Regras {
  return {
    toleraGrafia: r.toleraGrafia !== false,
    tituloAproximado: !!r.tituloAproximado,
    aceitarAacAiff: !!r.aceitarAacAiff,
    aceitarMp3320: !!r.aceitarMp3320,
    aceitarMp3Menor: !!r.aceitarMp3Menor,
    versoes: lerVersoes(r.versoes ?? ''),
    duracaoMinima: r.duracaoMinima ?? 0,
  };
}

function pedido(e: { linha: string; duracao?: number }) {
  return { ...interpretarLinha(e.linha), duracao: e.duracao ?? 0 };
}

const REGRAS_DOS_GRUPOS: Record<string, (e: Entrada) => unknown> = {
  normalizar: (e: string) => normalizar(e),
  palavras: (e: string) => palavras(e),
  limparLinha: (e: string) => limparLinha(e),
  duracaoDaLinha: (e: string) => duracaoDaLinha(e),
  limparBusca: (e: string) => limparBusca(e),
  buscaValida: (e: string) => buscaValida(e),
  interpretarLinha: (e: string) => {
    const p = interpretarLinha(e);
    return {
      artista: p.artista,
      artistaBusca: p.artistaBusca,
      chaveArtista: p.chaveArtista,
      base: p.base,
      mix: p.mix,
      original: p.original,
      remixer: p.remixer,
      pedeOriginal: p.pedeOriginal,
      tokensArtista: p.tokensArtista,
      tokensBase: p.tokensBase,
      tokensMix: p.tokensMix,
      todas: p.todas,
      proibidas: p.proibidas,
      buscas: p.buscas,
      buscasFinais: p.buscasFinais,
    };
  },
  distancia: (e: { a: string; b: string; max: number }) => distancia(e.a, e.b, e.max),
  contemPalavra: (e: { palavra: string; lista: string[]; toleraGrafia?: boolean }) =>
    contemPalavra(e.palavra, e.lista, e.toleraGrafia !== false),
  arquivo: (e: Entrada) => {
    const r = avaliarArquivo(pedido(e), e.arquivo as ArquivoRemoto, regras(e.regras));
    if (r === null) return null;
    if (!r.serve) return { motivo: r.motivo, score: r.score };
    const { nivel, bonus, aproximado, posicaoDaVersao, duracaoConferida } = r;
    return { nivel, bonus, aproximado, posicaoDaVersao, duracaoConferida };
  },
  versoes: (e: string) => {
    try {
      const ordem = lerVersoes(e);
      if (ordem === null) return null;
      const nomes = Object.keys(NOME_DA_VERSAO) as Versao[];
      return Object.fromEntries(nomes.filter((n) => ordem.has(n)).map((n) => [n, ordem.get(n)]));
    } catch (erro) {
      return { erro: (erro as Error).message };
    }
  },
  versaoDoArquivo: (e: string[]) => versaoDoArquivo(e),
  regraDoMotivo: (e: string) => regraDoMotivo(e),
  recusadaPela: (e: string[]) => recusadaPela(e),
  candidatos: (e: Entrada) => {
    const ruins = new Contador();
    for (const [usuario, n] of Object.entries(e.ruins as Record<string, number>)) ruins.somar(usuario, n);
    const diagnostico = new Diagnostico();
    const lista = candidatos(pedido(e), e.respostas as Resposta[], regras(e.regras), ruins, diagnostico);
    const motivos = diagnostico.motivos.chaves().sort();
    return {
      ordem: lista.map((c) => `${c.usuario}|${c.arquivo}|${c.nivel}`),
      motivos: Object.fromEntries(motivos.map((m) => [m, diagnostico.motivos.total(m)])),
      parecidos: diagnostico.parecidos.map((p) => p.texto),
    };
  },
  lista: (e: { nome: string; conteudo: string }) => {
    try {
      // o PowerShell lê o arquivo sem o BOM, como o decodificarTexto
      return lerLista(e.nome, e.conteudo.replace(/^\uFEFF/, ''));
    } catch (erro) {
      return { erro: (erro as Error).message };
    }
  },
  catalogo: (e: { linha: string; titulos: string[]; toleraGrafia?: boolean }) => {
    const gravacoes = e.titulos.map((titulo) => ({ artista: 'Vendex', titulo }));
    const r = acharNoCatalogo(interpretarLinha(e.linha), gravacoes, e.toleraGrafia !== false);
    return { tipo: r.tipo, base: r.base, sugestoes: r.sugestoes };
  },
  tituloBase: (e: string) => tituloBase(e),
  escaparLucene: (e: string) => escaparLucene(e),
  gravacoes: (e: unknown) => lerGravacoes(e),
  biblioteca: (e: { linha: string; faixas: string[] }) =>
    acharNaBiblioteca(montarBiblioteca(e.faixas), interpretarLinha(e.linha))?.id ?? null,
  titulosDoArtista: (e: { linha: string; respostas: Resposta[] }) => {
    const p = interpretarLinha(e.linha);
    const titulos = titulosDoArtista(p, e.respostas);
    return {
      titulos: titulos.map((t) => ({ titulo: t.titulo, usuarios: t.usuarios })),
      sugestoes: sugestoesDeTitulo(p, titulos, true),
    };
  },
  etapas: (e: { linha: string; faixasDoArtista: number; semBuscaArtista: boolean }) =>
    montarEtapas(interpretarLinha(e.linha), () => e.faixasDoArtista, e.semBuscaArtista).map(
      (x) => `${x.tipo}:${x.busca}`,
    ),
};

const casos = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'fixtures', 'lote', 'regras.json'), 'utf8'),
) as Record<string, { e: Entrada; r: unknown }[]>;

describe('regras do motor: os mesmos casos do PowerShell', () => {
  it('todo grupo do fixture tem a regra correspondente aqui', () => {
    expect(Object.keys(casos).filter((g) => !REGRAS_DOS_GRUPOS[g])).toEqual([]);
  });

  for (const [grupo, lista] of Object.entries(casos)) {
    it(grupo, () => {
      const regra = REGRAS_DOS_GRUPOS[grupo];
      if (!regra) throw new Error(`sem regra para o grupo ${grupo}`);
      const obtidos = lista.map((c) => ({ e: c.e, r: JSON.parse(JSON.stringify(regra(c.e) ?? null)) as unknown }));
      expect(obtidos).toEqual(lista);
    });
  }
});
