// Uma tarefa da biblioteca rodando ou terminada: o estado, o andamento da classificação, a saída ao vivo e o erro.
// Comum ao diálogo de manutenção e ao fluxo de classificar e reorganizar.
import { useEffect, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { andamentoDaClassificacao, type TarefaManutencao } from '@shared/biblioteca';
import { msg } from '@shared/mensagens';
import { useManutencao, type OperacaoManutencao } from '../../lib/biblioteca';
import { CartaoErro } from '../CartaoErro';
import { Botao, Chip } from '../ui';

function Saida({ linhas, vivo }: { linhas: readonly string[]; vivo: boolean }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [linhas.length]);
  if (linhas.length === 0 && !vivo) return null;
  return (
    <pre
      ref={ref}
      aria-label={msg.biblioteca.dialogo.saida}
      className="m-0 max-h-[220px] overflow-auto rounded-md bg-log p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-texto-claro"
      data-testid="saida-manutencao"
    >
      {linhas.join('\n')}
    </pre>
  );
}

/** "12 de 300 classificadas", lido da saída do `beatport-classificar` enquanto ele roda. */
function Andamento({ linhas }: { linhas: readonly string[] }) {
  const a = andamentoDaClassificacao(linhas);
  if (!a) return null;
  return (
    <p role="status" className="m-0 text-sm font-semibold" data-testid="andamento-classificacao">
      {msg.biblioteca.dialogo.classificar.andamento(a.feitas, a.total)}
    </p>
  );
}

export function AndamentoDaTarefa({
  tarefa,
  titulo,
  operacao,
  comSaida = true,
  aoFechar,
}: {
  tarefa: TarefaManutencao;
  titulo: string;
  /** null = pedida agora, o primeiro evento ainda não chegou */
  operacao: OperacaoManutencao | null;
  /** o Modo DJ não mostra a saída do beets no fluxo de classificar */
  comSaida?: boolean;
  aoFechar(): void;
}) {
  const d = msg.biblioteca.dialogo;
  const dispensar = useManutencao((s) => s.dispensar);
  const terminou = operacao?.terminou ?? false;
  const linhas = operacao?.linhas ?? [];
  return (
    <div className="flex flex-col gap-4" data-testid="manutencao-andamento" data-fim={terminou ? 'sim' : 'nao'}>
      <div className="flex items-center gap-3">
        <Chip cor={!terminou ? 'azul' : operacao?.erro ? 'vermelho' : 'verde'}>
          {!terminou ? d.rodando : operacao?.erro ? msg.erro.categoria[operacao.erro.codigo] : d.concluido}
        </Chip>
        <Dialog.Title className="m-0 min-w-0 text-xl font-extrabold break-words">{titulo}</Dialog.Title>
      </div>
      {!terminou ? (
        <Dialog.Description className="m-0 text-[13.5px] leading-normal text-texto-suave">
          {comSaida ? d.emSegundoPlano : d.emSegundoPlanoSimples}
        </Dialog.Description>
      ) : operacao?.erro ? (
        <Dialog.Description className="sr-only">{operacao.erro.titulo}</Dialog.Description>
      ) : (
        <Dialog.Description className="m-0 text-sm text-texto-claro">{d.concluidoCorpo}</Dialog.Description>
      )}
      {tarefa === 'classificar' ? <Andamento linhas={linhas} /> : null}
      {comSaida ? <Saida linhas={linhas} vivo={!terminou} /> : null}
      {operacao?.erro ? <CartaoErro erro={operacao.erro} /> : null}
      <div className="flex justify-end">
        <Botao
          variante={terminou ? 'primario' : 'padrao'}
          onClick={() => {
            if (terminou) dispensar();
            aoFechar();
          }}
        >
          {d.fechar}
        </Botao>
      </div>
    </div>
  );
}
