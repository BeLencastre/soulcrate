// Contagem por chave sem diferenciar maiúsculas, como as tabelas do PowerShell: guarda a grafia da primeira vez.

export class Contador {
  private readonly itens = new Map<string, { chave: string; total: number }>();

  somar(chave: string, quanto = 1): void {
    const k = chave.toLowerCase();
    const item = this.itens.get(k);
    if (item) item.total += quanto;
    else this.itens.set(k, { chave, total: quanto });
  }

  total(chave: string): number {
    return this.itens.get(chave.toLowerCase())?.total ?? 0;
  }

  get tamanho(): number {
    return this.itens.size;
  }

  chaves(): string[] {
    return [...this.itens.values()].map((i) => i.chave);
  }

  /** Do maior total para o menor; empate na ordem em que apareceram. */
  emOrdem(): { chave: string; total: number }[] {
    return [...this.itens.values()].sort((a, b) => b.total - a.total).map((i) => ({ ...i }));
  }
}
