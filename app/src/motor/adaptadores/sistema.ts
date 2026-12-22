// Relógio, tela e "não deixar o PC dormir": o que depende do computador onde o lote roda.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { styleText } from 'node:util';
import type { Acordado, Cor, Relogio, Tela } from '../portas';

export interface RelogioInterrompivel extends Relogio {
  /** acorda quem está esperando e não deixa mais esperar */
  interromper(): void;
}

export function relogioReal(): RelogioInterrompivel {
  const acordar = new Set<() => void>();
  let interrompido = false;
  return {
    agora: () => Date.now(),
    dormir(ms) {
      if (interrompido) return Promise.resolve();
      return new Promise((resolver) => {
        const fim = () => {
          clearTimeout(timer);
          acordar.delete(fim);
          resolver();
        };
        const timer = setTimeout(fim, ms);
        acordar.add(fim);
      });
    },
    interromper() {
      interrompido = true;
      for (const fim of [...acordar]) fim();
    },
  };
}

const CORES: Readonly<Record<Cor, Parameters<typeof styleText>[0]>> = {
  vermelho: 'redBright',
  verde: 'greenBright',
  amarelo: 'yellowBright',
  amareloEscuro: 'yellow',
  ciano: 'cyanBright',
  cianoEscuro: 'cyan',
  cinza: 'white',
  cinzaEscuro: 'gray',
};

export function telaDoTerminal(saida: NodeJS.WriteStream): Tela {
  return {
    escrever(texto, cor) {
      saida.write(`${cor && saida.isTTY ? styleText(CORES[cor], texto, { stream: saida }) : texto}\n`);
    },
  };
}

/**
 * No Windows, um PowerShell ajudante pede ao sistema para não dormir e espera o processo do motor terminar (docs/adr/0009).
 * Fora do Windows, o lote não impede o computador de dormir, como antes.
 */
export function manterAcordado(pid = process.pid, plataforma = process.platform): Acordado {
  let ajudante: ChildProcess | null = null;
  return {
    ligar() {
      if (plataforma !== 'win32' || ajudante) return;
      const script = [
        `Add-Type -Namespace Win32 -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'`,
        `[void][Win32.Power]::SetThreadExecutionState([uint32]"0x80000001")`,
        `Wait-Process -Id ${pid}`,
      ].join('\n');
      try {
        ajudante = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
          { windowsHide: true, stdio: 'ignore' },
        );
        ajudante.on('error', () => undefined);
        ajudante.unref();
      } catch {
        ajudante = null;
      }
    },
    desligar() {
      ajudante?.kill();
      ajudante = null;
    },
  };
}

/** O nome do executável do processo com esse PID, sem ".exe"; null se não existe (usado pela trava da lista). */
export function nomeDoProcesso(pid: number, plataforma = process.platform): string | null {
  try {
    if (plataforma === 'win32') {
      const r = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
        encoding: 'utf8',
        windowsHide: true,
      });
      return /^"(.+?)(?:\.exe)?",/im.exec(r.stdout ?? '')?.[1] ?? null;
    }
    const r = spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' });
    const nome = (r.stdout ?? '').trim().split('/').pop();
    return nome || null;
  } catch {
    return null;
  }
}
