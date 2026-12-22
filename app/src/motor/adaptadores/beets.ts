// O beets, pelo contêiner do Soulbeet (`docker compose exec`). Argumentos sempre em lista, nunca numa string de shell.
import { spawn } from 'node:child_process';
import type { Beets } from '../portas';
import { linhasDoTexto } from '../regras/lista';

const PYTHON = 'import sys; from beets.ui import main; main(sys.argv[1:])';

export interface OpcoesDoBeets {
  raiz: string;
  biblioteca: string;
  pasta: string;
  /** dublê do docker nos testes (um script Node) */
  dockerDuble?: string | undefined;
}

export function beetsPeloDocker(o: OpcoesDoBeets): Beets {
  const base = [
    'compose',
    'exec',
    '-T',
    '-w',
    '/data',
    'soulbeet',
    '/usr/bin/python3',
    '-c',
    PYTHON,
    '-c',
    '/config/config.yaml',
    '-l',
    o.biblioteca,
  ];
  function rodar(args: readonly string[], comErros: boolean): Promise<{ codigo: number | null; saida: string[] }> {
    const [comando, todos] = o.dockerDuble
      ? [process.execPath, [o.dockerDuble, ...base, ...args]]
      : ['docker', [...base, ...args]];
    return new Promise((resolver) => {
      const pedacos: Buffer[] = [];
      const fim = (codigo: number | null) =>
        resolver({ codigo, saida: linhasDoTexto(Buffer.concat(pedacos).toString('utf8')) });
      let filho;
      try {
        filho = spawn(comando, todos, {
          cwd: o.raiz,
          windowsHide: true,
          // fora do Windows, o Ctrl+C vai para o grupo todo: a importação em andamento precisa terminar
          detached: process.platform !== 'win32',
          stdio: ['ignore', 'pipe', comErros ? 'pipe' : 'ignore'],
        });
      } catch {
        fim(null);
        return;
      }
      filho.stdout?.on('data', (d: Buffer) => pedacos.push(d));
      filho.stderr?.on('data', (d: Buffer) => pedacos.push(d));
      filho.once('error', () => fim(null));
      filho.once('close', (codigo) => fim(codigo));
    });
  }
  return {
    async listarBiblioteca() {
      const r = await rodar(['ls', '-f', '$id|||$artist|||$title'], false);
      return r.codigo === 0 ? r.saida : null;
    },
    importar: (caminhos) => rodar(['-d', o.pasta, 'import', '-q', '-s', ...caminhos], true),
  };
}
