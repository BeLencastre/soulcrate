// Classificar e reorganizar num fluxo só (ADR 0008): classificar, revisar o que mudaria de pasta, corrigir ali mesmo e
// confirmar. Só a confirmação move arquivos, e ela leva o token da revisão que está na tela; cancelar não move nada.
// "Reorganizar as pastas" e "Classificar a biblioteca" abrem este mesmo fluxo.
import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { FaixaDaBiblioteca, ResultadoPreviaManutencao, TarefaManutencao } from '@shared/biblioteca';
import { erroInesperado, type AppError } from '@shared/erros';
import { msg } from '@shared/mensagens';
import { api } from '../../lib/api';
import { rotuloDaClassificacao, rotuloDaOrigem, useManutencao, useOrganizacao } from '../../lib/biblioteca';
import { useModoDj } from '../../lib/modo';
import { CartaoErro } from '../CartaoErro';
import { Botao } from '../ui';
import { AndamentoDaTarefa } from './AndamentoDaTarefa';
import { FormularioGenero } from './FormularioGenero';

/** Quantas mudanças entram na lista de cada vez. */
const MUDANCAS_POR_VEZ = 100;

const ehDoFluxo = (t: TarefaManutencao): t is 'classificar' | 'move' => t === 'classificar' || t === 'move';

interface Props {
  faixas: readonly FaixaDaBiblioteca[];
  semClassificacao: number;
  aoFechar(): void;
  /** uma correção mudou a classificação: a tela relê a biblioteca */
  aoMudar(): void;
}

function Inicio({
  semClassificacao,
  iniciando,
  erro,
  aoClassificar,
  aoRevisar,
  aoFechar,
}: {
  semClassificacao: number;
  iniciando: boolean;
  erro: AppError | null;
  aoClassificar(): void;
  aoRevisar(): void;
  aoFechar(): void;
}) {
  const t = msg.biblioteca.dialogo.classificar;
  const comConta = useOrganizacao().data?.contaBeatport ?? false;
  return (
    <div className="flex flex-col gap-4" data-testid="fluxo-inicio">
      <Dialog.Title className="m-0 text-2xl font-extrabold" style={{ fontStretch: '110%' }}>
        {t.titulo}
      </Dialog.Title>
      <Dialog.Description className="m-0 text-sm leading-[1.55] text-texto-claro">
        {t.corpo(semClassificacao, comConta)}
      </Dialog.Description>
      <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm leading-normal text-texto-medio">
        {t.passos.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ol>
      {erro ? <CartaoErro erro={erro} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Botao variante="fantasma" onClick={aoFechar}>
          {msg.biblioteca.dialogo.cancelar}
        </Botao>
        <Botao onClick={aoRevisar} disabled={iniciando} data-testid="so-revisar">
          {t.soRevisar}
        </Botao>
        <Botao variante="primario" disabled={iniciando} onClick={aoClassificar} data-testid="comecar-manutencao">
          {t.confirmar}
        </Botao>
      </div>
    </div>
  );
}

function Revisao({
  faixas,
  iniciando,
  erro,
  aoConfirmar,
  aoFechar,
  aoMudar,
}: {
  faixas: readonly FaixaDaBiblioteca[];
  iniciando: boolean;
  /** a mudança de pasta não começou (a classificação mudou, a confirmação expirou...): é preciso revisar de novo */
  erro: AppError | null;
  aoConfirmar(token: string | null): void;
  aoFechar(): void;
  aoMudar(): void;
}) {
  const t = msg.biblioteca.dialogo.revisao;
  const dj = useModoDj();
  const [previa, setPrevia] = useState<ResultadoPreviaManutencao | null>(null);
  const [rodada, setRodada] = useState(0);
  const [limite, setLimite] = useState(MUDANCAS_POR_VEZ);
  const [corrigindo, setCorrigindo] = useState<FaixaDaBiblioteca | null>(null);

  useEffect(() => {
    let vale = true;
    api.library
      .previewMaintenance('move')
      .catch((e: unknown): ResultadoPreviaManutencao => ({ ok: false, erro: erroInesperado(e) }))
      .then((r) => {
        if (vale) setPrevia(r);
      });
    return () => {
      vale = false;
    };
  }, [rodada]);

  const revisarDeNovo = () => {
    setPrevia(null);
    setRodada((n) => n + 1);
  };

  if (corrigindo) {
    return (
      <FormularioGenero
        faixas={[corrigindo]}
        aoFechar={() => setCorrigindo(null)}
        aoMudar={() => {
          revisarDeNovo();
          aoMudar();
        }}
      />
    );
  }

  const porId = new Map(faixas.map((f) => [f.id, f]));
  const mudancas = previa?.ok ? previa.previa.mudancas : [];
  const nada = previa?.ok === true && mudancas.length === 0;
  return (
    <div className="flex flex-col gap-4" data-testid="fluxo-revisao">
      <Dialog.Title className="m-0 text-2xl font-extrabold" style={{ fontStretch: '110%' }}>
        {t.titulo}
      </Dialog.Title>
      <Dialog.Description className="m-0 text-sm leading-[1.55] text-texto-claro">{t.corpo}</Dialog.Description>
      {previa === null ? (
        <p role="status" className="m-0 text-sm text-texto-suave" data-testid="conferindo">
          {t.conferindo}
        </p>
      ) : !previa.ok ? (
        <CartaoErro erro={previa.erro} aoTentarDeNovo={revisarDeNovo} />
      ) : nada ? (
        <p className="m-0 text-sm text-texto-suave" data-testid="nada-a-mudar">
          {t.nada}
        </p>
      ) : (
        <>
          <p role="status" className="m-0 text-sm font-semibold">
            {t.resumo(mudancas.length)}
          </p>
          <ul
            className="m-0 flex max-h-[42vh] list-none flex-col overflow-auto rounded-md border border-borda-fraca p-0"
            aria-label={t.lista}
            tabIndex={0}
            data-testid="mudancas"
          >
            {mudancas.slice(0, limite).map((m) => {
              const f = porId.get(m.id);
              return (
                <li key={m.id} className="flex items-center gap-3 border-t border-linha px-3 py-2 first:border-t-0">
                  <span className="flex min-w-0 flex-1 flex-col gap-[2px] text-[13px]">
                    {f ? (
                      <span className="truncate font-semibold">
                        {f.artista ? `${f.artista} – ` : ''}
                        {f.titulo}
                      </span>
                    ) : null}
                    <span className="font-mono text-xs break-words text-texto-medio">
                      {f ? `${t.de} ${f.arquivo}` : null}
                    </span>
                    <span className="font-mono text-xs break-words">{`${t.para} ${m.para}`}</span>
                    {f ? (
                      <span className="text-xs text-texto-suave">
                        {rotuloDaClassificacao(f)} · {rotuloDaOrigem(f.origem, dj)}
                      </span>
                    ) : null}
                  </span>
                  {f ? (
                    <Botao pequeno aria-label={t.corrigirFaixa(f.titulo)} onClick={() => setCorrigindo(f)}>
                      {t.corrigir}
                    </Botao>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {mudancas.length > limite ? (
            <Botao pequeno className="self-start" onClick={() => setLimite((n) => n + MUDANCAS_POR_VEZ)}>
              {t.verMais(mudancas.length - limite)}
            </Botao>
          ) : null}
          <p className="m-0 text-[12.5px] leading-normal text-texto-suave">{t.avisoRekordbox}</p>
        </>
      )}
      {erro ? <CartaoErro erro={erro} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Botao variante="fantasma" onClick={aoFechar}>
          {nada ? msg.biblioteca.dialogo.fechar : msg.biblioteca.dialogo.cancelar}
        </Botao>
        {erro && previa?.ok ? <Botao onClick={revisarDeNovo}>{t.revisarDeNovo}</Botao> : null}
        {!nada ? (
          <Botao
            variante="primario"
            disabled={iniciando || !previa?.ok}
            onClick={() => aoConfirmar(previa?.ok ? previa.previa.token : null)}
            data-testid="comecar-manutencao"
          >
            {t.confirmar(mudancas.length)}
          </Botao>
        ) : null}
      </div>
    </div>
  );
}

export function FluxoClassificar({ faixas, semClassificacao, aoFechar, aoMudar }: Props) {
  const d = msg.biblioteca.dialogo;
  const dj = useModoDj();
  const operacao = useManutencao((s) => s.operacao);
  const dispensar = useManutencao((s) => s.dispensar);
  /**
   * A tarefa que este fluxo acompanha: a que ele começou ou, ao reabrir, a que ficou rodando ou a classificação que
   * terminou com a janela fechada (que segue direto para a revisão).
   */
  const [minha, setMinha] = useState<{ id: string; tarefa: TarefaManutencao } | null>(() =>
    operacao &&
    ehDoFluxo(operacao.tarefa) &&
    (!operacao.terminou || (operacao.tarefa === 'classificar' && !operacao.erro))
      ? { id: operacao.id, tarefa: operacao.tarefa }
      : null,
  );
  const [revisando, setRevisando] = useState(false);
  const [iniciando, setIniciando] = useState(false);
  const [erro, setErro] = useState<AppError | null>(null);

  async function comecar(tarefa: 'classificar' | 'move', token: string | null) {
    setIniciando(true);
    setErro(null);
    try {
      const r = await api.library.maintenance(tarefa, token);
      if (r.ok) setMinha({ id: r.id, tarefa: r.tarefa });
      else setErro(r.erro);
    } catch (e) {
      setErro(erroInesperado(e));
    } finally {
      setIniciando(false);
    }
  }

  const atual = operacao && operacao.id === minha?.id ? operacao : null;
  const classificou = atual?.tarefa === 'classificar' && atual.terminou && !atual.erro;

  if (minha && !classificou) {
    const titulo = minha.tarefa === 'move' ? d.revisao.movendo : d.classificar.titulo;
    return (
      <AndamentoDaTarefa tarefa={minha.tarefa} titulo={titulo} operacao={atual} comSaida={!dj} aoFechar={aoFechar} />
    );
  }
  if (revisando || classificou) {
    return (
      <Revisao
        faixas={faixas}
        iniciando={iniciando}
        erro={erro}
        aoConfirmar={(token) => void comecar('move', token)}
        aoFechar={() => {
          if (classificou) dispensar();
          aoFechar();
        }}
        aoMudar={() => {
          setErro(null);
          aoMudar();
        }}
      />
    );
  }
  return (
    <Inicio
      semClassificacao={semClassificacao}
      iniciando={iniciando}
      erro={erro}
      aoClassificar={() => void comecar('classificar', null)}
      aoRevisar={() => {
        setErro(null);
        setRevisando(true);
      }}
      aoFechar={aoFechar}
    />
  );
}
