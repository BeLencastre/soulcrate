// Layout (ADR 0010): nada vaza da própria caixa nem fica escondido no tamanho padrão da janela (1280×840) e no mínimo
// (960×620). Mede a geometria no app de verdade, sem comparar imagens.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { abrirApp, criarAmbiente, fecharApp, TODOS_NO_AR, type Ambiente, type AppAberto } from './ajudantes';

const FIXTURE = join(import.meta.dirname, '..', 'fixtures', 'lote', 'eventos-completo.jsonl');
const PADRAO = [1280, 840] as const;
const MINIMO = [960, 620] as const;

let amb: Ambiente;
let aberto: AppAberto | null = null;

test.afterEach(async () => {
  if (aberto) await fecharApp(aberto.app);
  aberto = null;
  amb?.limpar();
});

async function abrir(): Promise<AppAberto> {
  aberto = await abrirApp(amb, { SOULCRATE_SLSKD_URL: 'http://127.0.0.1:1' });
  return aberto;
}

async function tamanho(app: ElectronApplication, janela: Page, [w, h]: readonly [number, number]): Promise<void> {
  await app.evaluate(({ BrowserWindow }, t) => BrowserWindow.getAllWindows()[0]?.setContentSize(t.w, t.h), { w, h });
  await expect.poll(() => janela.evaluate(() => window.innerWidth)).toBe(w);
}

const menu = (janela: Page, nome: string) =>
  janela.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: nome });

/** Quantos pixels de conteúdo ficam fora da caixa, na horizontal ou na vertical. */
const sobraX = (alvo: Locator) => alvo.evaluate((el) => el.scrollWidth - el.clientWidth);
const sobraY = (alvo: Locator) => alvo.evaluate((el) => el.scrollHeight - el.clientHeight);
const altura = async (alvo: Locator) => (await alvo.boundingBox())?.height;

test('início, barra lateral e configurações cabem nos dois tamanhos', async () => {
  amb = criarAmbiente({ mundo: { containers: TODOS_NO_AR } });
  const { app, janela } = await abrir();
  await expect(janela.getByTestId('resumo-stack')).toContainText('3/3');

  for (const t of [PADRAO, MINIMO]) {
    await tamanho(app, janela, t);
    await expect.poll(() => sobraX(janela.locator('[data-etapa="servicos"]')), `serviços em ${t[0]}`).toBe(0);
  }
  await expect.poll(() => sobraY(janela.locator('aside').first()), 'barra lateral em 620 de altura').toBe(0);

  await menu(janela, 'Configurações').click();
  const secoes = janela.getByRole('navigation', { name: 'Seções' });
  await secoes.getByRole('button', { name: 'Pastas' }).click();
  const secao = janela.getByRole('region', { name: 'Pastas' });
  await expect(secao).toBeVisible();
  const [nav, conteudo] = [await secoes.boundingBox(), await secao.boundingBox()];
  expect(conteudo?.x, 'o menu de seções fica ao lado do conteúdo').toBeGreaterThan((nav?.x ?? 0) + (nav?.width ?? 0));
  const campo = await altura(janela.getByTestId('pasta-do-projeto'));
  expect(await altura(secao.getByRole('button', { name: 'Abrir no Explorer' })), 'campo e botão').toBe(campo);
});

test('a tabela da biblioteca cabe sem rolagem lateral e o diálogo de remover cabe na janela', async () => {
  amb = criarAmbiente({ mundo: { containers: TODOS_NO_AR } });
  const music = join(amb.projeto, 'music');
  const faixas = [
    {
      id: 1,
      artista: 'RIOT CODE',
      titulo: 'Direct It To The Roof (Azyr Remix)',
      bpm: 150,
      tom: 'Bm',
      generos: 'Hard Techno',
      classificado: 'Hard Techno',
      subgenero: 'Schranz',
      origem: 'beatport-aproximada',
      formato: 'MP3 320',
      bitrate: '320kbps',
      arquivo: 'Hard Techno/RIOT CODE/Direct It To The Roof.mp3',
    },
  ];
  for (const f of faixas) {
    mkdirSync(dirname(join(music, f.arquivo)), { recursive: true });
    writeFileSync(join(music, f.arquivo), 'audio');
  }
  amb.mudarMundo({
    containers: TODOS_NO_AR,
    biblioteca: { musicaDir: music, downloadsDir: join(amb.projeto, 'downloads'), faixas, importaveis: {} },
  } as never);
  const { app, janela } = await abrir();
  await menu(janela, 'Biblioteca').click();
  const tabela = janela.getByTestId('tabela-biblioteca');
  await expect(tabela).toContainText('RIOT CODE');

  for (const t of [PADRAO, MINIMO]) {
    await tamanho(app, janela, t);
    await expect.poll(() => sobraX(tabela), `tabela em ${t[0]}`).toBe(0);
  }

  await tamanho(app, janela, PADRAO);
  await janela.getByLabel(`Remover ${faixas[0]?.titulo ?? ''}`).click();
  const passaDaJanela = await janela
    .getByTestId('dialogo-remover')
    .evaluate((el) => el.getBoundingClientRect().top + parseFloat(getComputedStyle(el).maxHeight) - window.innerHeight);
  expect(passaDaJanela, 'o diálogo na altura máxima não passa do fim da janela').toBeLessThanOrEqual(0);
});

test('no tamanho mínimo, o histórico e o detalhe mostram as ações sem rolagem lateral', async () => {
  amb = criarAmbiente({ mundo: { containers: TODOS_NO_AR } });
  mkdirSync(join(amb.projeto, 'lotes'), { recursive: true });
  // histórico longo (a tela ganha barra de rolagem e perde largura) e um nome que não pode ser partido no meio
  const eventos = readFileSync(FIXTURE, 'utf8').replaceAll('"lista.txt"', '"set-sexta.txt"');
  for (let i = 0; i < 8; i++) {
    const id = `20261007-15480${i}`;
    writeFileSync(
      join(amb.projeto, 'lotes', `eventos-${id}.jsonl`),
      eventos.replaceAll('"id":"exemplo"', `"id":"${id}"`),
    );
  }
  const { app, janela } = await abrir();
  await tamanho(app, janela, MINIMO);

  await menu(janela, 'Histórico').click();
  await expect(janela.getByTestId('linha-execucao')).toHaveCount(8);
  await expect.poll(() => sobraX(janela.locator('section:has(table)')), 'lista de execuções').toBe(0);

  const nome = janela.getByTestId('linha-execucao').first().getByRole('link', { name: 'set-sexta.txt' });
  expect(await altura(nome), 'o nome fica numa linha só').toBeLessThan(28);

  await janela.getByTestId('linha-execucao').first().getByRole('link', { name: 'Abrir' }).click();
  const tabela = janela.getByTestId('tabela-faixas');
  await expect(tabela).toBeVisible();
  await expect.poll(() => sobraX(tabela), 'faixas da execução').toBe(0);
});
