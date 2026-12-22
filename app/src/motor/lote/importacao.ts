// A importação no beets, em lotes e em segundo plano: as buscas e os downloads continuam enquanto ela roda.
import { relative } from 'node:path';
import { caminhoRelativo } from '../ambiente';
import { anexarLinhas } from '../arquivos';
import { horaCompleta } from '../datas';
import { finalizar, type Lote } from './contexto';
import type { Item } from './item';

interface LoteDoBeets {
  faixas: Item[];
  resultado: { codigo: number | null; saida: string[] } | null;
  fim: Promise<void>;
}

export class Importador {
  private rodando: LoteDoBeets | null = null;
  /** quando o último lote começou (ou o início da execução) */
  private ultimo: number;

  constructor(private readonly lote: Lote) {
    this.ultimo = lote.portas.relogio.agora();
  }

  get emAndamento(): boolean {
    return this.rodando !== null;
  }

  /** Começa um lote quando há o bastante, nada mais para baixar ou já faz tempo. */
  iniciarSeForHora(): void {
    if (this.rodando) return;
    const { itens, p, portas } = this.lote;
    const esperando = itens.filter((i) => i.status === 'importar').length;
    if (esperando === 0) return;
    const ocupado = itens.some((i) => ['pendente', 'buscando', 'pronta', 'baixando'].includes(i.status));
    if (esperando >= p.LoteBeets || !ocupado || portas.relogio.agora() - this.ultimo >= 90_000) this.iniciar();
  }

  private iniciar(): void {
    const { itens, p, portas, caminhos } = this.lote;
    const faixas = itens.filter((i) => i.status === 'importar').slice(0, p.LoteBeets);
    if (faixas.length === 0) return;
    const pastas = faixas.map((i) => `/downloads/${relative(caminhos.downloads, i.local).replace(/\\/g, '/')}`);
    for (const faixa of faixas) faixa.status = 'importando';
    const rodando: LoteDoBeets = { faixas, resultado: null, fim: Promise.resolve() };
    rodando.fim = portas.beets
      .importar(pastas)
      .catch(() => ({ codigo: null, saida: [] }))
      .then((r) => {
        rodando.resultado = r;
      });
    this.rodando = rodando;
    this.ultimo = portas.relogio.agora();
    portas.tela.escrever(`  [beets] importando lote de ${faixas.length} faixa(s) em segundo plano...`, 'cinzaEscuro');
    this.lote.emitir({ type: 'beets.batch', phase: 'start', count: faixas.length, keys: faixas.map((i) => i.key) });
  }

  /** Recolhe o resultado, se o lote terminou. Com `esperar`, aguarda terminar. */
  async conferir(esperar = false): Promise<void> {
    const rodando = this.rodando;
    if (!rodando) return;
    if (esperar) await rodando.fim;
    const r = rodando.resultado;
    if (!r) return;
    const { portas, arquivos, caminhos } = this.lote;
    const ok = r.codigo === 0;
    try {
      anexarLinhas(portas.disco, arquivos.logDoBeets, [
        `==== lote ${horaCompleta(portas.relogio.agora())} (codigo ${r.codigo ?? ''})`,
        ...r.saida,
      ]);
    } catch {
      /* sem o log, o resultado do lote ainda vale */
    }
    const erros = [...new Set(r.saida.filter((l) => /^\*\* |^error|error in/i.test(l)))].slice(0, 3);
    for (const erro of erros) portas.tela.escrever(`  [beets] ${erro}`, 'amareloEscuro');
    for (const faixa of rodando.faixas) finalizar(this.lote, faixa, ok ? 'importada' : 'baixada (beets falhou)');
    portas.tela.escrever(
      `  [beets] lote concluido: ${rodando.faixas.length} faixa(s) ${ok ? 'importadas' : `COM ERRO (veja ${arquivos.logDoBeets})`}`,
      ok ? 'verde' : 'vermelho',
    );
    this.lote.emitir({
      type: 'beets.batch',
      phase: 'end',
      count: rodando.faixas.length,
      ok,
      errors: erros,
      log: caminhoRelativo(caminhos.raiz, arquivos.logDoBeets),
    });
    this.rodando = null;
  }
}
