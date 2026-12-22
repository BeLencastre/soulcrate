// Os arquivos de texto como o script os grava: `Set-Content`/`Add-Content -Encoding UTF8` do Windows PowerShell 5.1
// põem BOM em arquivo novo e terminam cada linha com CRLF.
import { BOM } from '@shared/texto';
import { decodificarTexto, linhasDoTexto } from './regras/lista';
import type { Disco } from './portas';

const comQuebras = (linhas: readonly string[]): string => linhas.map((l) => `${l}\r\n`).join('');

/** Substitui o arquivo pelas linhas (`Set-Content`). */
export function gravarLinhas(disco: Disco, caminho: string, linhas: readonly string[]): void {
  disco.gravar(caminho, BOM + comQuebras(linhas));
}

/** Acrescenta as linhas (`Add-Content`). */
export function anexarLinhas(disco: Disco, caminho: string, linhas: readonly string[]): void {
  const texto = comQuebras(linhas);
  if (disco.existe(caminho)) disco.anexar(caminho, texto);
  else disco.gravar(caminho, BOM + texto);
}

/** As linhas do arquivo (`Get-Content`), ou null se não existe. */
export function lerLinhas(disco: Disco, caminho: string): string[] | null {
  const dados = disco.ler(caminho);
  return dados === null ? null : linhasDoTexto(decodificarTexto(dados));
}
