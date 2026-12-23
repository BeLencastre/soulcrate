// Tela Biblioteca (protótipo "Biblioteca", Fase 5): o caixote. A tabela das faixas (artista, título, BPM, tom, gênero,
// de onde ele veio, formato) lida do beets, que vai até o fim da janela, e os indicadores que filtram o que está
// faltando. As faixas marcadas podem ter o gênero escolhido pelo DJ (ADR 0008). Na lateral, em
// abas: a manutenção, a organização, as playlists para o Rekordbox e o compartilhamento do slskd. Remover e as tarefas
// que mexem nos arquivos passam por diálogos com pré-visualização. A tela é a mesma nos dois modos (Modo DJ e Modo Dev).
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  contarIndicadores,
  faixasSemClassificacao,
  filtrarFaixas,
  FILTROS_DE_ORIGEM,
  type FiltroDeOrigem,
  type FaixaDaBiblioteca,
  type IndicadorId,
  type LeituraBiblioteca,
  type TarefaManutencao,
  tomCamelot,
} from '@shared/biblioteca';
import { chaveDoArtista } from '@shared/generos';
import { msg } from '@shared/mensagens';
import { msgDj } from '@shared/mensagens-dj';
import { servicoDe, servicoSaudavel } from '@shared/stack';
import { DialogoManutencao } from '../components/biblioteca/DialogoManutencao';
import { CartaoCompartilhamento } from '../components/biblioteca/CartaoCompartilhamento';
import { CartaoOrganizacao } from '../components/biblioteca/CartaoOrganizacao';
import { CartaoRekordbox } from '../components/biblioteca/CartaoRekordbox';
import { DialogoGenero } from '../components/biblioteca/FormularioGenero';
import { DialogoRemover } from '../components/biblioteca/DialogoRemover';
import { PainelLateral } from '../components/biblioteca/PainelLateral';
import { CartaoErro } from '../components/CartaoErro';
import { Carregando, SemPasta, useSemPasta } from '../components/estados';
import { IconeLixeira, IconePasta, IconeRecarregar } from '../components/icones';
import { TabelaVirtual, useAlturaAteOFim } from '../components/TabelaVirtual';
import { Botao, CabecalhoPagina, Cartao, Chip, classeBotao, Rotulo } from '../components/ui';
import { seguro } from '../lib/acoes';
import { api } from '../lib/api';
import {
  artistaDaSelecao,
  CHAVE_BIBLIOTECA,
  desdeQuandoParado,
  estaNaPasta,
  manutencaoRodando,
  nomeCurtoDaPasta,
  pastasDaSelecao,
  rotuloDaClassificacao,
  rotuloDaOrigem,
  useLeituraDaBiblioteca,
  useManutencao,
} from '../lib/biblioteca';
import { useAgora, useStackStatus } from '../lib/estado';
import { useModoDj } from '../lib/modo';

const COLUNAS = '40px minmax(80px,1.1fr) minmax(96px,1.6fr) 44px 68px minmax(124px,1.4fr) 72px 82px';
const FALTA = 'font-bold text-chip-laranja';
/** a tabela nunca fica mais baixa que isto (era a altura fixa); em janela alta, cresce até o fim da página */
const ALTURA_MINIMA_DA_TABELA = 560;
/** o respiro de baixo da página e a borda do cartão da tabela */
const FOLGA_ABAIXO_DA_TABELA = 40;

// ---------------------------------------------------------------- Indicadores

const COR_DO_NUMERO = { zero: 'var(--color-texto)', pendente: 'var(--color-chip-laranja)' } as const;

function Indicadores({
  leitura,
  selecionado,
  aoEscolher,
}: {
  leitura: LeituraBiblioteca;
  selecionado: IndicadorId | null;
  aoEscolher(id: IndicadorId | null): void;
}) {
  const t = msg.biblioteca.indicadores;
  const n = contarIndicadores(leitura.faixas, leitura.parados);
  const itens: { id: IndicadorId; nome: string; valor: number }[] = [
    { id: 'bpm', nome: t.bpm, valor: n.semBpm },
    { id: 'tom', nome: t.tom, valor: n.semTom },
    { id: 'gen', nome: t.gen, valor: n.semGenero },
    { id: 'dl', nome: t.dl, valor: n.parados },
  ];
  return (
    <div role="group" aria-label={t.grupo} className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-[10px]">
      {itens.map((i) => (
        <button
          key={i.id}
          type="button"
          className="ind"
          aria-pressed={selecionado === i.id}
          onClick={() => aoEscolher(selecionado === i.id ? null : i.id)}
          data-indicador={i.id}
        >
          <span className="lbl">{i.nome}</span>
          <span
            className="font-mono text-[26px] font-bold"
            style={{ color: i.valor > 0 ? COR_DO_NUMERO.pendente : COR_DO_NUMERO.zero }}
            data-valor={i.id}
          >
            {i.valor.toLocaleString('pt-BR')}
          </span>
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Tabela

/** O tom na roda de Camelot, em destaque, com o tom como o beets o grava ao lado ("7A Dm"): é o que se usa para mixar. */
function Tom({ tom }: { tom: string | null }) {
  if (tom === null) return <span className={`block font-mono ${FALTA}`}>{msg.biblioteca.sem}</span>;
  const camelot = tomCamelot(tom);
  if (!camelot) return <span className="block font-mono">{tom}</span>;
  return (
    <span className="flex items-baseline gap-[6px] font-mono" title={tom}>
      <b>{camelot}</b>
      <span className="text-xs text-texto-mudo">{tom}</span>
    </span>
  );
}

/** O que dá para fazer com as faixas marcadas: marcar mais (a pasta, o artista) e escolher o gênero delas. */
function BarraDaSelecao({
  selecionadas,
  aoMarcar,
  aoEscolherGenero,
  aoLimpar,
}: {
  selecionadas: readonly FaixaDaBiblioteca[];
  aoMarcar(quais: (f: FaixaDaBiblioteca) => boolean): void;
  aoEscolherGenero(): void;
  aoLimpar(): void;
}) {
  const t = msg.biblioteca.selecao;
  const artista = artistaDaSelecao(selecionadas);
  return (
    <div
      role="group"
      aria-label={t.grupo}
      className="flex flex-wrap items-center gap-2 border-b border-borda-fraca bg-painel px-4 py-2"
      data-testid="barra-da-selecao"
    >
      <span role="status" className="mr-1 text-[13px] font-semibold">
        {t.quantas(selecionadas.length)}
      </span>
      {pastasDaSelecao(selecionadas).map((p) => (
        <Botao key={p} pequeno className="max-w-full" onClick={() => aoMarcar((f) => estaNaPasta(f, p))}>
          <span className="truncate" title={t.pasta(p)}>
            {t.pasta(p)}
          </span>
        </Botao>
      ))}
      {artista ? (
        <Botao
          pequeno
          className="max-w-full"
          onClick={() => aoMarcar((f) => chaveDoArtista(f.artistaPrincipal) === chaveDoArtista(artista))}
        >
          <span className="truncate" title={t.artista(artista)}>
            {t.artista(artista)}
          </span>
        </Botao>
      ) : null}
      <span className="ml-auto flex gap-2">
        <Botao pequeno variante="fantasma" onClick={aoLimpar}>
          {t.limpar}
        </Botao>
        <Botao pequeno variante="primario" onClick={aoEscolherGenero} data-testid="escolher-genero-da-selecao">
          {t.escolherGenero}
        </Botao>
      </span>
    </div>
  );
}

function TabelaDeFaixas({
  leitura,
  indicador,
  aoRemover,
  aoImportar,
  aoMudarGenero,
}: {
  leitura: LeituraBiblioteca;
  indicador: IndicadorId | null;
  aoRemover(f: FaixaDaBiblioteca): void;
  aoImportar(): void;
  aoMudarGenero(): void;
}) {
  const t = msg.biblioteca;
  const dj = useModoDj();
  const nomeDaOrigem = dj ? msgDj.biblioteca.origem : t.genero.origem;
  const [busca, setBusca] = useState('');
  const [refDaTabela, alturaDaTabela] = useAlturaAteOFim(ALTURA_MINIMA_DA_TABELA, FOLGA_ABAIXO_DA_TABELA);
  const [aviso, setAviso] = useState<string | null>(null);
  const [origem, setOrigem] = useState<FiltroDeOrigem | null>(null);
  const [marcadas, setMarcadas] = useState<ReadonlySet<number>>(new Set());
  const [escolhendo, setEscolhendo] = useState(false);
  const visiveis = useMemo(
    () => filtrarFaixas(leitura.faixas, busca, indicador, origem),
    [leitura.faixas, busca, indicador, origem],
  );
  const selecionadas = useMemo(() => leitura.faixas.filter((f) => marcadas.has(f.id)), [leitura.faixas, marcadas]);
  const todasMarcadas = visiveis.length > 0 && visiveis.every((f) => marcadas.has(f.id));

  function marcar(faixas: readonly FaixaDaBiblioteca[], sim: boolean) {
    const novas = new Set(marcadas);
    for (const f of faixas) {
      if (sim) novas.add(f.id);
      else novas.delete(f.id);
    }
    setMarcadas(novas);
  }

  async function mostrar(f: FaixaDaBiblioteca) {
    setAviso(null);
    const achou = await api.library.revealTrack(f.id).catch(() => false);
    if (!achou) setAviso(t.naoAchouArquivo);
  }

  const vazio =
    indicador === 'dl' ? (
      leitura.parados.length === 0 ? (
        <span data-testid="parados-nenhum">{t.parados.nenhum}</span>
      ) : (
        <span className="flex flex-col items-center gap-3" data-testid="parados-vazio">
          {leitura.parados.map((p) => (
            <span key={p.nome}>{t.parados.item(p.nome, p.arquivos, p.total)}</span>
          ))}
          <Botao pequeno onClick={aoImportar}>
            {t.parados.importarAgora}
          </Botao>
        </span>
      )
    ) : leitura.faixas.length === 0 ? (
      <span className="flex flex-col items-center gap-3" data-testid="biblioteca-vazia">
        <strong className="text-base text-texto">{t.vazioBiblioteca.titulo}</strong>
        <span>{t.vazioBiblioteca.corpo}</span>
        <Link className={classeBotao('primario', true)} to="/lista">
          {t.vazioBiblioteca.irParaLista}
        </Link>
      </span>
    ) : (
      t.vazioFiltro
    );

  return (
    <section className="min-w-0 flex-[999_1_560px] overflow-hidden rounded-lg border border-borda bg-cartao">
      <div className="flex flex-wrap items-center gap-3 border-b border-borda-fraca px-4 py-3">
        <label className="flex h-10 min-w-[280px] flex-[1_1_280px] items-center gap-[10px] rounded-md border border-borda-forte bg-fundo px-3 focus-within:border-ambar focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ambar">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--color-texto-mudo)"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <span className="sr-only">{t.buscar}</span>
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={t.placeholderBusca}
            className="h-[38px] min-w-0 flex-1 border-0 bg-transparent text-sm outline-none"
            data-testid="busca"
          />
        </label>
        <label className="flex items-center gap-2 text-[13px] text-texto-suave">
          {t.genero.filtro}
          <select
            className="h-10 rounded-md border border-borda-forte bg-campo px-2 text-sm text-texto"
            value={origem ?? ''}
            onChange={(e) => setOrigem(FILTROS_DE_ORIGEM.find((o) => o === e.target.value) ?? null)}
            data-testid="filtro-origem"
          >
            <option value="">{t.genero.todas}</option>
            {FILTROS_DE_ORIGEM.map((o) => (
              <option key={o} value={o}>
                {nomeDaOrigem[o]}
              </option>
            ))}
          </select>
        </label>
        <span className="font-mono text-xs text-texto-mudo" data-testid="contagem">
          {t.contagem(visiveis.length, leitura.faixas.length)}
        </span>
      </div>
      {selecionadas.length > 0 ? (
        <BarraDaSelecao
          selecionadas={selecionadas}
          aoMarcar={(quais) => marcar(leitura.faixas.filter(quais), true)}
          aoEscolherGenero={() => setEscolhendo(true)}
          aoLimpar={() => setMarcadas(new Set())}
        />
      ) : null}
      {aviso ? (
        <p role="status" className="m-0 border-b border-borda-fraca px-4 py-2 text-[13px] text-chip-laranja">
          {aviso}
        </p>
      ) : null}
      <div ref={refDaTabela}>
        <TabelaVirtual
          rotulo={t.tabela}
          colunas={COLUNAS}
          cabecalho={[
            <input
              key="todas"
              type="checkbox"
              className="block accent-ambar"
              aria-label={t.selecao.todas}
              checked={todasMarcadas}
              disabled={visiveis.length === 0}
              onChange={(e) => marcar(visiveis, e.target.checked)}
              data-testid="marcar-todas"
            />,
            t.colunas.artista,
            t.colunas.titulo,
            <span key="bpm" className="block text-right">
              {t.colunas.bpm}
            </span>,
            t.colunas.tom,
            t.colunas.genero,
            t.colunas.formato,
            <span key="acoes" className="block text-right">
              {t.colunas.acoes}
            </span>,
          ]}
          linhas={visiveis}
          alturaLinha={46}
          alturaMax={alturaDaTabela}
          larguraMinima={606}
          chave={(f) => String(f.id)}
          vazio={vazio}
          testId="tabela-biblioteca"
          celulas={(f) => [
            <input
              key="s"
              type="checkbox"
              className="block accent-ambar"
              aria-label={t.selecao.faixa(f.titulo)}
              checked={marcadas.has(f.id)}
              onChange={(e) => marcar([f], e.target.checked)}
            />,
            <span
              key="a"
              className={`block truncate ${f.artista ? 'font-semibold' : 'text-texto-mudo'}`}
              title={f.artista}
            >
              {f.artista || '—'}
            </span>,
            <span key="t" className="block truncate" title={f.titulo}>
              {f.titulo}
            </span>,
            <span key="b" className={`block text-right font-mono ${f.bpm === null ? FALTA : ''}`}>
              {f.bpm ?? t.sem}
            </span>,
            <Tom key="k" tom={f.tom} />,
            <span
              key="g"
              className="flex flex-col leading-tight"
              title={`${rotuloDaClassificacao(f)} · ${rotuloDaOrigem(f.origem, dj)}`}
            >
              <span className={`truncate ${f.semGenero ? 'text-chip-laranja' : 'text-texto-claro'}`}>
                {rotuloDaClassificacao(f)}
              </span>
              <span className="truncate text-[11.5px] text-texto-suave" data-origem={f.origem ?? 'pendente'}>
                {rotuloDaOrigem(f.origem, dj)}
              </span>
            </span>,
            <span key="f" className="block font-mono text-texto-suave">
              {f.formato}
            </span>,
            <span key="x" className="flex justify-end gap-[2px] whitespace-nowrap">
              <button
                type="button"
                className="ico-btn !h-8 !w-8"
                aria-label={t.mostrarNoExplorer(f.titulo)}
                title={t.mostrarNoExplorer(f.titulo)}
                onClick={() => void mostrar(f)}
                data-acao="explorer"
              >
                <IconePasta tamanho={15} />
              </button>
              <button
                type="button"
                className="ico-btn ico-d !h-8 !w-8"
                aria-label={t.removerFaixa(f.titulo)}
                title={t.removerFaixa(f.titulo)}
                onClick={() => aoRemover(f)}
                data-acao="remover"
              >
                <IconeLixeira tamanho={15} />
              </button>
            </span>,
          ]}
        />
      </div>
      <DialogoGenero
        faixas={escolhendo ? selecionadas : []}
        aoFechar={() => setEscolhendo(false)}
        aoMudar={() => {
          setMarcadas(new Set());
          aoMudarGenero();
        }}
      />
    </section>
  );
}

// ---------------------------------------------------------------- Lateral

function CartaoManutencao({
  leitura,
  agora,
  aoEscolher,
}: {
  leitura: LeituraBiblioteca;
  agora: number;
  aoEscolher(t: TarefaManutencao): void;
}) {
  const t = msg.biblioteca.manutencao;
  const operacao = useManutencao((s) => s.operacao);
  const rodando = useManutencao(manutencaoRodando);
  const desde = desdeQuandoParado(leitura.parados, agora);
  const tarefas: { id: TarefaManutencao; titulo: string; descricao: string; desabilitada?: boolean }[] = [
    { id: 'tomEBpm', ...t.tomEBpm },
    {
      id: 'importLeftovers',
      titulo: t.importLeftovers.titulo,
      descricao: t.importLeftovers.descricao(leitura.parados.length, desde),
    },
    { id: 'update', ...t.update },
    { id: 'move', ...t.move },
  ];
  return (
    <Cartao como="section" className="flex flex-col gap-[2px] px-[6px] py-3" data-testid="cartao-manutencao">
      <span className="flex items-center gap-3 px-[14px] pt-1 pb-2">
        <Rotulo>{t.titulo}</Rotulo>
        {rodando && operacao ? (
          <button
            type="button"
            className="ml-auto inline-flex items-center gap-2 text-xs font-semibold text-chip-azul hover:underline"
            onClick={() => aoEscolher(operacao.tarefa)}
            data-testid="ver-andamento"
          >
            <Chip cor="azul">{t.rodando}</Chip>
            {t.verProgresso}
          </button>
        ) : null}
      </span>
      {tarefas.map((x) => (
        <button
          key={x.id}
          type="button"
          className="act"
          disabled={rodando && operacao?.tarefa !== x.id}
          onClick={() => aoEscolher(x.id)}
          data-tarefa={x.id}
        >
          <span className="flex flex-col gap-[2px]">
            <span className="text-sm font-bold">{x.titulo}</span>
            <span className="text-[12.5px] text-texto-suave">{x.descricao}</span>
          </span>
        </button>
      ))}
    </Cartao>
  );
}

// ---------------------------------------------------------------- Página

export function Biblioteca() {
  const t = msg.biblioteca;
  const qc = useQueryClient();
  const semPasta = useSemPasta();
  const status = useStackStatus();
  const soulbeetNoAr = servicoDe(status, 'soulbeet').container === 'running';
  const slskdNoAr = servicoSaudavel(servicoDe(status, 'slskd'));
  const leitura = useLeituraDaBiblioteca(soulbeetNoAr);
  const agora = useAgora(true, 60_000);
  const [indicador, setIndicador] = useState<IndicadorId | null>(null);
  const [removendo, setRemovendo] = useState<FaixaDaBiblioteca | null>(null);
  const [tarefa, setTarefa] = useState<TarefaManutencao | null>(null);

  const r = leitura.data;
  const lida = r?.ok ? r.leitura : null;
  const indicadores = useMemo(
    () => (lida ? contarIndicadores(lida.faixas, lida.parados) : { semBpm: 0, semTom: 0, semGenero: 0, parados: 0 }),
    [lida],
  );
  const recarregar = () => void qc.invalidateQueries({ queryKey: CHAVE_BIBLIOTECA });

  return (
    <div className="flex flex-col gap-[22px]">
      <CabecalhoPagina
        rotulo={t.rotulo}
        titulo={t.titulo}
        {...(lida ? { subtitulo: t.subtitulo(lida.pastaMusica, lida.faixas.length) } : {})}
        acoes={
          <>
            <Botao variante="fantasma" onClick={recarregar} disabled={semPasta || leitura.isFetching}>
              <IconeRecarregar />
              {t.atualizar}
            </Botao>
            <Botao onClick={() => seguro(api.library.openMusicFolder())} disabled={semPasta}>
              <IconePasta />
              {t.abrirMusic(lida ? nomeCurtoDaPasta(lida.pastaMusica) : null)}
            </Botao>
          </>
        }
      />

      {semPasta ? (
        <SemPasta />
      ) : leitura.isPending ? (
        <>
          <Carregando rotulo={t.carregando} />
          <p className="m-0 text-[13px] text-texto-suave">{t.lendo}</p>
        </>
      ) : leitura.isError ? (
        <CartaoErro
          erro={{
            codigo: 'inesperado',
            titulo: msg.erro.inesperado.titulo,
            mensagem: msg.erro.inesperado.mensagem,
            acoes: [{ id: 'tentarDeNovo', rotulo: msg.acoes.tentarDeNovo, primaria: true }],
            detalhes: String(leitura.error),
          }}
          aoTentarDeNovo={() => void leitura.refetch()}
        />
      ) : r && !r.ok ? (
        <CartaoErro erro={r.erro} aoTentarDeNovo={() => void leitura.refetch()} />
      ) : lida ? (
        <>
          <Indicadores leitura={lida} selecionado={indicador} aoEscolher={setIndicador} />
          {lida.ignoradas > 0 ? <p className="m-0 text-xs text-texto-mudo">{t.ignoradas(lida.ignoradas)}</p> : null}
          <div className="flex flex-wrap items-start gap-5">
            <TabelaDeFaixas
              leitura={lida}
              indicador={indicador}
              aoRemover={setRemovendo}
              aoImportar={() => setTarefa('importLeftovers')}
              aoMudarGenero={recarregar}
            />
            <PainelLateral
              paineis={{
                cuidar: <CartaoManutencao leitura={lida} agora={agora} aoEscolher={setTarefa} />,
                organizacao: (
                  <CartaoOrganizacao
                    faixas={lida.faixas}
                    aoReorganizar={() => setTarefa('move')}
                    aoClassificar={() => setTarefa('classificar')}
                  />
                ),
                rekordbox: <CartaoRekordbox agora={agora} />,
                compartilhar: <CartaoCompartilhamento slskdNoAr={slskdNoAr} />,
              }}
            />
          </div>
        </>
      ) : null}

      <DialogoRemover
        faixa={removendo}
        totalNaBiblioteca={lida?.faixas.length ?? 0}
        aoFechar={() => setRemovendo(null)}
        aoRemover={recarregar}
      />
      <DialogoManutencao
        tarefa={tarefa}
        indicadores={indicadores}
        faixas={lida?.faixas ?? []}
        semClassificacao={lida ? faixasSemClassificacao(lida.faixas) : 0}
        parados={lida?.parados ?? []}
        agora={agora}
        aoFechar={() => setTarefa(null)}
        aoMudar={recarregar}
      />
    </div>
  );
}
