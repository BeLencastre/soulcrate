import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { ArquivoDoDisco, Disco } from '../portas';

export const discoReal: Disco = {
  ler(caminho) {
    try {
      return readFileSync(caminho);
    } catch {
      return null;
    }
  },
  existe: (caminho) => existsSync(caminho),
  modificadoEm(caminho) {
    try {
      return statSync(caminho).mtimeMs;
    } catch {
      return null;
    }
  },
  tamanho(caminho) {
    try {
      return statSync(caminho).size;
    } catch {
      return null;
    }
  },
  gravar: (caminho, texto) => writeFileSync(caminho, texto, 'utf8'),
  anexar: (caminho, texto) => appendFileSync(caminho, texto, 'utf8'),
  apagar: (caminho) => rmSync(caminho, { force: true }),
  criarPasta: (caminho) => {
    mkdirSync(caminho, { recursive: true });
  },
  arquivos(pasta) {
    const saida: ArquivoDoDisco[] = [];
    const visitar = (dir: string): void => {
      let itens;
      try {
        itens = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const item of itens) {
        const caminho = join(dir, item.name);
        if (item.isDirectory()) visitar(caminho);
        else {
          const quando = this.modificadoEm(caminho);
          if (quando !== null) saida.push({ caminho, nome: item.name, modificadoEm: quando });
        }
      }
    };
    visitar(pasta);
    return saida;
  },
};
