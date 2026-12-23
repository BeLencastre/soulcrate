// A escolha de gênero do DJ (ADR 0008): gênero e subgênero saem da lista fechada, nunca de texto livre. Vale para as
// faixas escolhidas ou, se todas são do mesmo artista, vira uma regra dele, que pega também os próximos downloads. Não
// move arquivo: isso é o último passo do fluxo de classificar. Aparece no diálogo da tabela e dentro da revisão.
import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { FaixaDaBiblioteca } from '@shared/biblioteca';
import { criarErro, erroInesperado, type AppError } from '@shared/erros';
import type { ResultadoGenero } from '@shared/generos';
import { msg } from '@shared/mensagens';
import { api } from '../../lib/api';
import { artistaDaSelecao, useGeneros } from '../../lib/biblioteca';
import { CartaoErro } from '../CartaoErro';
import { Botao } from '../ui';

const CLASSE_SELECT = 'h-10 w-full rounded-md border border-borda-forte bg-campo px-3 py-2 text-sm';

export function FormularioGenero({
  faixas,
  aoFechar,
  aoMudar,
}: {
  /** pelo menos uma */
  faixas: readonly FaixaDaBiblioteca[];
  aoFechar(): void;
  /** guardado: quem abriu relê a biblioteca (e a revisão) */
  aoMudar(): void;
}) {
  const t = msg.biblioteca.genero;
  const q = useGeneros();
  const lista = q.data?.lista ?? [];
  const unica = faixas.length === 1 ? faixas[0] : undefined;
  const [genero, setGenero] = useState(unica?.classificado ?? '');
  const [subgenero, setSubgenero] = useState(unica?.subgenero ?? '');
  const [paraOArtista, setParaOArtista] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [erro, setErro] = useState<AppError | null>(null);

  const artista = artistaDaSelecao(faixas);
  const escolhidas = faixas.filter((f) => f.origem === 'dj').map((f) => f.id);
  const daLista = lista.find((g) => g.nome === genero);
  const subgeneros = daLista?.subgeneros ?? [];
  const subgeneroValido = subgeneros.includes(subgenero) ? subgenero : '';

  async function guardar(pedido: () => Promise<ResultadoGenero>) {
    setGuardando(true);
    setErro(null);
    const r = await pedido().catch((e: unknown): ResultadoGenero => ({ ok: false, erro: erroInesperado(e) }));
    setGuardando(false);
    if (!r.ok) {
      setErro(r.erro);
      return;
    }
    aoMudar();
    aoFechar();
  }

  async function escolher(nome: string): Promise<ResultadoGenero> {
    const escolha = { genero: nome, subgenero: subgeneroValido || null };
    if (!paraOArtista || !artista) {
      return api.library.chooseGenre(
        faixas.map((f) => f.id),
        escolha,
      );
    }
    const r = await api.library.setArtistRule(artista, escolha);
    // a escolha de uma faixa vence a do artista: sem desfazê-la, a regra nova não valeria para estas
    return r.ok && escolhidas.length > 0 ? api.library.undoGenre(escolhidas) : r;
  }

  return (
    <div className="flex flex-col gap-4" data-testid="formulario-genero">
      <Dialog.Title className="m-0 text-xl font-extrabold">{t.titulo}</Dialog.Title>
      <Dialog.Description className="m-0 text-sm leading-normal text-texto-claro">
        {unica ? t.umaFaixa(unica.artista, unica.titulo) : t.variasFaixas(faixas.length)} {t.explicacao}
      </Dialog.Description>
      {q.isPending ? (
        <p role="status" className="m-0 text-sm text-texto-suave">
          {msg.app.carregando}
        </p>
      ) : lista.length === 0 ? (
        <CartaoErro erro={criarErro('biblioteca.plugin-antigo')} />
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm font-bold">
            {t.genero}
            <select
              className={CLASSE_SELECT}
              value={daLista ? genero : ''}
              onChange={(e) => {
                setGenero(e.target.value);
                setSubgenero('');
              }}
              data-testid="escolher-genero"
            >
              <option value="" disabled>
                {t.escolha}
              </option>
              {lista.map((g) => (
                <option key={g.nome} value={g.nome}>
                  {g.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-bold">
            {t.subgenero}
            <select
              className={CLASSE_SELECT}
              value={subgeneroValido}
              disabled={subgeneros.length === 0}
              onChange={(e) => setSubgenero(e.target.value)}
              data-testid="escolher-subgenero"
            >
              <option value="">{t.semSubgenero}</option>
              {subgeneros.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          {artista ? (
            <label className="flex cursor-pointer items-start gap-[10px] text-sm">
              <input
                type="checkbox"
                className="mt-[3px] shrink-0 accent-ambar"
                checked={paraOArtista}
                onChange={(e) => setParaOArtista(e.target.checked)}
                data-testid="genero-para-o-artista"
              />
              <span className="flex flex-col gap-[2px]">
                <span className="font-bold">{t.paraOArtista(artista)}</span>
                <span className="text-[12.5px] text-texto-suave">{t.paraOArtistaDica}</span>
              </span>
            </label>
          ) : null}
        </>
      )}
      {erro ? <CartaoErro erro={erro} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        {escolhidas.length > 0 ? (
          <Botao
            className="mr-auto"
            disabled={guardando}
            onClick={() => void guardar(() => api.library.undoGenre(escolhidas))}
            data-testid="genero-desfazer"
          >
            {t.desfazer}
          </Botao>
        ) : null}
        <Botao variante="fantasma" onClick={aoFechar}>
          {msg.biblioteca.dialogo.cancelar}
        </Botao>
        <Botao
          variante="primario"
          disabled={!daLista || guardando}
          onClick={() => void guardar(() => escolher(genero))}
          data-testid="genero-guardar"
        >
          {guardando ? t.guardando : t.guardar}
        </Botao>
      </div>
    </div>
  );
}

export function DialogoGenero({
  faixas,
  aoFechar,
  aoMudar,
}: {
  /** vazia = fechado */
  faixas: readonly FaixaDaBiblioteca[];
  aoFechar(): void;
  aoMudar(): void;
}) {
  return (
    <Dialog.Root open={faixas.length > 0} onOpenChange={(aberto) => (aberto ? undefined : aoFechar())}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(520px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[10px] border border-borda-forte bg-dialogo p-6 shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
          data-testid="dialogo-genero"
        >
          {faixas.length > 0 ? <FormularioGenero faixas={faixas} aoFechar={aoFechar} aoMudar={aoMudar} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
