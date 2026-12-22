// As regras por artista que o DJ criou ao escolher um gênero (ADR 0008), no cartão Organização: o que cada uma diz e o
// botão que a tira, o que devolve as músicas do artista à classificação automática.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { erroInesperado, type AppError } from '@shared/erros';
import type { ResultadoGenero } from '@shared/generos';
import { msg } from '@shared/mensagens';
import { api } from '../../lib/api';
import { CHAVE_BIBLIOTECA, useGeneros } from '../../lib/biblioteca';
import { CartaoErro } from '../CartaoErro';
import { Botao } from '../ui';

export function RegrasDeArtista({ travada }: { travada: boolean }) {
  const t = msg.biblioteca.genero.regras;
  const qc = useQueryClient();
  const regras = useGeneros().data?.regras ?? [];
  const [tirando, setTirando] = useState<string | null>(null);
  const [erro, setErro] = useState<AppError | null>(null);

  async function tirar(artista: string) {
    setTirando(artista);
    setErro(null);
    const r = await api.library
      .setArtistRule(artista, null)
      .catch((e: unknown): ResultadoGenero => ({ ok: false, erro: erroInesperado(e) }));
    if (!r.ok) setErro(r.erro);
    await qc.invalidateQueries({ queryKey: CHAVE_BIBLIOTECA });
    setTirando(null);
  }

  if (regras.length === 0 && !erro) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-borda-fraca pt-[10px]" data-testid="regras-de-artista">
      <span className="text-[12.5px] font-bold text-texto-medio">{t.titulo}</span>
      <span className="text-[12.5px] leading-normal text-texto-suave">{t.explicacao}</span>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {regras.map((r) => (
          <li key={r.artista} className="flex items-center gap-2 text-[13px]">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-bold">{r.artista}</span>
              <span className="text-[12.5px] text-texto-suave">
                {[r.genero, r.subgenero].filter(Boolean).join(' / ')}
              </span>
            </span>
            <Botao
              pequeno
              disabled={travada || tirando !== null}
              aria-label={t.removerDe(r.artista)}
              onClick={() => void tirar(r.artista)}
            >
              {t.remover}
            </Botao>
          </li>
        ))}
      </ul>
      {erro ? <CartaoErro erro={erro} /> : null}
    </div>
  );
}
