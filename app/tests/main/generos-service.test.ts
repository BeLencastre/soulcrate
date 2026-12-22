// GenerosService (ADR 0008): a escolha só sai da lista fechada, a regra por artista fica em soulbeet/data/ e nada é
// gravado quando o beets não poderia refazer a classificação.
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarErro } from '../../src/shared/erros';
import { GenerosService } from '../../src/main/services/generos-service';

const DIR = 'C:\\Soulcrate';
const LISTA = join(DIR, 'soulbeet', 'beets-plugins', 'beatport-generos.json');
const REGRAS = join(DIR, 'soulbeet', 'data', 'generos-por-artista.json');
const TECHNO = { genero: 'Techno', subgenero: 'Bounce' };

let arquivos: Map<string, string>;
let dir: string | null;
let falhaAoGravar: boolean;
const biblioteca = {
  escolherGenero: vi.fn(),
  desfazerGenero: vi.fn(),
  recalcularGeneros: vi.fn(),
  conferirQuePodeGravar: vi.fn(),
};
const aoMudar = vi.fn();

const servico = () =>
  new GenerosService({
    projeto: () => ({ dir, origem: dir ? 'configurada' : null }),
    fs: {
      lerTexto: (c) => arquivos.get(c) ?? null,
      escreverAtomico: (c, texto) => {
        if (falhaAoGravar) throw new Error('EACCES');
        arquivos.set(c, texto);
      },
    },
    biblioteca,
    aoMudar,
  });

const codigo = (r: { ok: boolean; erro?: { codigo: string } }) => (r.ok ? null : r.erro?.codigo);

beforeEach(() => {
  dir = DIR;
  falhaAoGravar = false;
  arquivos = new Map([
    [LISTA, JSON.stringify({ versao: 2, generos: [{ pasta: 'Techno', subgeneros: ['Raw'], acrescimos: ['Bounce'] }] })],
  ]);
  aoMudar.mockReset();
  for (const f of Object.values(biblioteca)) f.mockReset().mockResolvedValue({ ok: true, faixas: 1 });
  biblioteca.conferirQuePodeGravar.mockResolvedValue(null);
});

describe('GenerosService', () => {
  it('estado: a lista e as regras da pasta; sem pasta, null', () => {
    expect(servico().estado()).toEqual({ lista: [{ nome: 'Techno', subgeneros: ['Bounce', 'Raw'] }], regras: [] });
    dir = null;
    expect(servico().estado()).toBeNull();
  });

  it('escolher e desfazer passam para o beets e avisam da mudança', async () => {
    const s = servico();
    expect(await s.escolher([1, 2], TECHNO)).toEqual({ ok: true, faixas: 1 });
    expect(biblioteca.escolherGenero).toHaveBeenCalledWith([1, 2], TECHNO);
    await s.desfazer([1]);
    expect(biblioteca.desfazerGenero).toHaveBeenCalledWith([1]);
    expect(aoMudar).toHaveBeenCalledTimes(2);
  });

  it('fora da lista, sem lista (arquivos antigos) ou sem pasta: recusa sem chamar o beets', async () => {
    expect(codigo(await servico().escolher([1], { genero: 'Meu Techno', subgenero: null }))).toBe(
      'genero.fora-da-lista',
    );
    expect(codigo(await servico().definirRegra('Azyr', { genero: 'Techno', subgenero: 'X' }))).toBe(
      'genero.fora-da-lista',
    );
    arquivos.set(LISTA, '{"versao":1}');
    expect(codigo(await servico().escolher([1], TECHNO))).toBe('biblioteca.plugin-antigo');
    dir = null;
    expect(codigo(await servico().escolher([1], TECHNO))).toBe('projeto.ausente');
    expect(codigo(await servico().definirRegra('Azyr', null))).toBe('projeto.ausente');
    expect(biblioteca.escolherGenero).not.toHaveBeenCalled();
    expect(arquivos.has(REGRAS)).toBe(false);
  });

  it('regra por artista: grava o arquivo que o plugin lê e refaz a classificação; null tira', async () => {
    const s = servico();
    expect(await s.definirRegra('Azyr', TECHNO)).toEqual({ ok: true, faixas: 1 });
    expect(JSON.parse(arquivos.get(REGRAS) ?? '')).toEqual({ versao: 1, artistas: [{ artista: 'Azyr', ...TECHNO }] });
    expect(s.estado()?.regras).toEqual([{ artista: 'Azyr', ...TECHNO }]);
    await s.definirRegra('azyr', null);
    expect(s.estado()?.regras).toEqual([]);
    expect(biblioteca.recalcularGeneros).toHaveBeenCalledTimes(2);
    expect(aoMudar).toHaveBeenCalledTimes(2);
  });

  it('com a biblioteca ocupada, a regra nem é gravada', async () => {
    biblioteca.conferirQuePodeGravar.mockResolvedValue(criarErro('biblioteca.ocupada'));
    expect(codigo(await servico().definirRegra('Azyr', TECHNO))).toBe('biblioteca.ocupada');
    expect(arquivos.has(REGRAS)).toBe(false);
  });

  it('não gravou o arquivo: erro com a saída, sem reclassificar nem avisar', async () => {
    falhaAoGravar = true;
    expect(codigo(await servico().definirRegra('Azyr', TECHNO))).toBe('genero.nao-gravou');
    expect(biblioteca.recalcularGeneros).not.toHaveBeenCalled();
    expect(aoMudar).not.toHaveBeenCalled();
  });
});
