// As datas como o script as escreve: hora local, com o fuso nos eventos.

const dois = (n: number): string => String(n).padStart(2, '0');

function fuso(d: Date): string {
  const minutos = -d.getTimezoneOffset();
  const sinal = minutos < 0 ? '-' : '+';
  const m = Math.abs(minutos);
  return `${sinal}${dois(Math.floor(m / 60))}:${dois(m % 60)}`;
}

const data = (d: Date): string => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const hora = (d: Date): string => `${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`;

/** `yyyy-MM-ddTHH:mm:ss.fffzzz` (o `t` dos eventos). */
export function carimboDoEvento(ms: number): string {
  const d = new Date(ms);
  return `${data(d)}T${hora(d)}.${String(d.getMilliseconds()).padStart(3, '0')}${fuso(d)}`;
}

/** `yyyy-MM-ddTHH:mm:sszzz` */
export function carimboComFuso(ms: number): string {
  const d = new Date(ms);
  return `${data(d)}T${hora(d)}${fuso(d)}`;
}

/** `Get-Date -Format s` (a trava). */
export function carimboSemFuso(ms: number): string {
  const d = new Date(ms);
  return `${data(d)}T${hora(d)}`;
}

/** `yyyyMMdd-HHmmss` (o nome dos arquivos da execução). */
export function idDaExecucao(ms: number): string {
  const d = new Date(ms);
  return `${data(d).replace(/-/g, '')}-${hora(d).replace(/:/g, '')}`;
}

export const horaMinuto = (ms: number): string => hora(new Date(ms)).slice(0, 5);
export const horaCompleta = (ms: number): string => hora(new Date(ms));
