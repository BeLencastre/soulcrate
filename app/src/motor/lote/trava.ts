// Uma execução por lista: `lotes/estado-<lista>.lock` vale também contra o antigo script PowerShell, que pode estar
// rodando numa pasta ainda não atualizada.
import { BOM } from '@shared/texto';
import { CODIGO, ErroDoLote } from '../ambiente';
import { carimboSemFuso } from '../datas';
import type { Disco, Relogio } from '../portas';
import { decodificarTexto, linhasDoTexto } from '../regras/lista';

export interface QuemSou {
  pid: number;
  /** nome do executável, sem ".exe" (node, Soulcrate…) */
  processo: string;
}

export interface Trava {
  sair(): void;
}

/**
 * Formato: `PID<TAB>início<TAB>id[<TAB>processo]`. O antigo script não escrevia a 4ª coluna: o processo dele é sempre
 * um PowerShell. Um PID reaproveitado por outro programa não segura a lista.
 */
export function entrarNaTrava(
  d: { disco: Disco; relogio: Relogio; nomeDoProcesso: (pid: number) => string | null },
  arquivo: string,
  id: string,
  eu: QuemSou,
): Trava {
  const dados = d.disco.ler(arquivo);
  if (dados !== null) {
    const primeira = linhasDoTexto(decodificarTexto(dados).replace(BOM, ''))[0] ?? '';
    const [pid = '', desde = '', , processo = ''] = primeira.split('\t');
    const outro = Number(pid);
    if (Number.isInteger(outro) && outro > 0 && outro !== eu.pid) {
      const nome = d.nomeDoProcesso(outro)?.toLowerCase();
      if (nome && (nome === 'powershell' || nome === 'pwsh' || nome === processo.toLowerCase())) {
        throw new ErroDoLote(
          CODIGO.jaRodando,
          `Esta lista ja esta sendo baixada por outro processo (PID ${outro}, desde ${desde}). Espere terminar ou pare aquele lote.`,
        );
      }
    }
  }
  d.disco.gravar(arquivo, `${eu.pid}\t${carimboSemFuso(d.relogio.agora())}\t${id}\t${eu.processo}\n`);
  return {
    sair() {
      try {
        d.disco.apagar(arquivo);
      } catch {
        /* trava que sobra é ignorada quando o processo não existe mais */
      }
    },
  };
}
