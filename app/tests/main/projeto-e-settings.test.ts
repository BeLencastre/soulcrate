import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppSettingsService, normalizarSettings, SETTINGS_PADRAO } from '../../src/main/services/app-settings';
import { ehPastaDoSoulcrate, lerVersaoDaStack, resolverProjeto } from '../../src/main/services/project-service';

const compose = (dir: string) => join(dir, 'docker-compose.yml');

describe('resolverProjeto', () => {
  const candidatos = {
    configurada: 'C:\\Escolhida',
    ambiente: 'C:\\Ambiente',
    desenvolvimento: 'C:\\Repo',
    padrao: 'C:\\Users\\dj\\Soulcrate',
  };

  it('ordem: escolhida, SOULCRATE_DIR, desenvolvimento, padrão', () => {
    const todas = new Set(Object.values(candidatos).map(compose));
    const existe = (p: string) => todas.has(p);
    expect(resolverProjeto(candidatos, existe)).toEqual({ dir: 'C:\\Escolhida', origem: 'configurada' });
    expect(resolverProjeto({ ...candidatos, configurada: null }, existe)).toEqual({
      dir: 'C:\\Ambiente',
      origem: 'ambiente',
    });
    expect(resolverProjeto({ ...candidatos, configurada: null, ambiente: null }, existe)).toEqual({
      dir: 'C:\\Repo',
      origem: 'desenvolvimento',
    });
    expect(
      resolverProjeto({ ...candidatos, configurada: null, ambiente: null, desenvolvimento: null }, existe),
    ).toEqual({
      dir: 'C:\\Users\\dj\\Soulcrate',
      origem: 'padrao',
    });
  });

  it('pula quem não tem o docker-compose.yml (pasta apagada, escolha antiga)', () => {
    const existe = (p: string) => p === compose('C:\\Repo');
    expect(resolverProjeto(candidatos, existe)).toEqual({ dir: 'C:\\Repo', origem: 'desenvolvimento' });
  });

  it('nenhuma serve: sem projeto', () => {
    expect(resolverProjeto(candidatos, () => false)).toEqual({ dir: null, origem: null });
    expect(ehPastaDoSoulcrate('C:\\x', () => false)).toBe(false);
  });
});

describe('lerVersaoDaStack (S3)', () => {
  it('lê só o número SemVer do VERSION', () => {
    expect(lerVersaoDaStack('C:\\x', () => '1.0.0\n')).toBe('1.0.0');
    expect(lerVersaoDaStack('C:\\x', () => '  2.3.1-beta  ')).toBe('2.3.1-beta');
  });
  it('arquivo ausente, vazio ou com outra coisa: null', () => {
    expect(lerVersaoDaStack('C:\\x', () => null)).toBeNull();
    expect(lerVersaoDaStack('C:\\x', () => '')).toBeNull();
    expect(lerVersaoDaStack('C:\\x', () => 'stack 1.0.0')).toBeNull();
    expect(lerVersaoDaStack(null, () => '1.0.0')).toBeNull();
  });
});

describe('AppSettingsService', () => {
  const pastas: string[] = [];
  afterEach(() => {
    for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
  });
  const novo = () => {
    const d = mkdtempSync(join(tmpdir(), 'sc-settings-'));
    pastas.push(d);
    return join(d, 'dados', 'settings.json');
  };

  it('sem arquivo: o padrão (minimizar para a bandeja; tema escuro; avisos ligados; nada ao iniciar o PC)', () => {
    const s = new AppSettingsService(novo());
    expect(s.get()).toEqual(SETTINGS_PADRAO);
    expect(s.get()).toMatchObject({
      minimizarParaBandeja: true,
      iniciarComWindows: false,
      tema: 'escuro',
      abrirWebUi: 'app',
      avisarFimDoLote: true,
      avisarBuscasPausadas: true,
    });
  });

  it('as preferências novas (tema, onde abrir as Web UIs, avisos) são gravadas e voltam; valor inválido cai no padrão', () => {
    const arq = novo();
    const s = new AppSettingsService(arq);
    s.set({ tema: 'claro', abrirWebUi: 'navegador', iniciarComWindows: true, avisarFimDoLote: false });
    expect(new AppSettingsService(arq).get()).toMatchObject({
      tema: 'claro',
      abrirWebUi: 'navegador',
      iniciarComWindows: true,
      avisarFimDoLote: false,
      avisarBuscasPausadas: true,
    });
    expect(normalizarSettings({ tema: 'roxo', abrirWebUi: 'janela', iniciarComWindows: 'sim' })).toEqual(
      SETTINGS_PADRAO,
    );
    // um settings.json de antes da Fase 6 (só os três campos antigos) abre sem perder nada e com os padrões novos
    expect(
      normalizarSettings({ minimizarParaBandeja: false, avisoBandejaDispensado: true, pastaDoProjeto: 'D:\\S' }),
    ).toEqual({
      ...SETTINGS_PADRAO,
      minimizarParaBandeja: false,
      avisoBandejaDispensado: true,
      pastaDoProjeto: 'D:\\S',
    });
  });

  it('grava, cria a pasta e recarrega o que foi gravado', () => {
    const arq = novo();
    const s = new AppSettingsService(arq);
    expect(s.set({ avisoBandejaDispensado: true, pastaDoProjeto: 'D:\\Soulcrate' }).avisoBandejaDispensado).toBe(true);
    const outra = new AppSettingsService(arq);
    expect(outra.get()).toEqual({
      ...SETTINGS_PADRAO,
      avisoBandejaDispensado: true,
      pastaDoProjeto: 'D:\\Soulcrate',
    });
    expect(JSON.parse(readFileSync(arq, 'utf8'))).toMatchObject({ pastaDoProjeto: 'D:\\Soulcrate' });
  });

  it('arquivo corrompido ou com campos errados cai no padrão, sem quebrar o app', () => {
    const arq = novo();
    mkdirSync(join(arq, '..'), { recursive: true });
    writeFileSync(arq, '{ isto não é json');
    expect(new AppSettingsService(arq).get()).toEqual(SETTINGS_PADRAO);
    expect(
      normalizarSettings({ minimizarParaBandeja: 'sim', pastaDoProjeto: 42, avisoBandejaDispensado: null }),
    ).toEqual(SETTINGS_PADRAO);
    expect(normalizarSettings(null)).toEqual(SETTINGS_PADRAO);
    expect(normalizarSettings({ minimizarParaBandeja: false, extra: 1 })).toEqual({
      ...SETTINGS_PADRAO,
      minimizarParaBandeja: false,
    });
  });

  it('modo da interface: sem escolha fica null (age como Dev), DJ e Dev são gravados, valor estranho cai em null', () => {
    const arq = novo();
    const s = new AppSettingsService(arq);
    // quem já usava o app antes dos modos não tem o campo: continua sem escolha, e o app mostra o Modo Dev
    expect(s.get().modo).toBeNull();
    expect(normalizarSettings({ tema: 'claro' }).modo).toBeNull();
    s.set({ modo: 'dj' });
    expect(new AppSettingsService(arq).get().modo).toBe('dj');
    s.set({ modo: 'dev' });
    expect(new AppSettingsService(arq).get().modo).toBe('dev');
    expect(normalizarSettings({ modo: 'iniciante' }).modo).toBeNull();
    expect(normalizarSettings({ modo: 1 }).modo).toBeNull();
  });

  it('a preferência do motor do lote saiu: um arquivo antigo com ela é aceito e o resto se mantém', () => {
    const antigo = normalizarSettings({ motorDoLote: 'powershell', tema: 'claro' });
    expect(antigo).toEqual({ ...SETTINGS_PADRAO, tema: 'claro' });
    expect(antigo).not.toHaveProperty('motorDoLote');
  });

  it('get devolve cópia: mexer nela não muda as preferências', () => {
    const s = new AppSettingsService(novo());
    s.get().minimizarParaBandeja = false;
    expect(s.get().minimizarParaBandeja).toBe(true);
  });
});
