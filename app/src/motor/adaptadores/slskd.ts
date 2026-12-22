// A API do slskd por HTTP (rotas em docs/apis-da-stack.md).
import { ErroDoSlskd, type Slskd } from '../portas';
import type { Resposta } from '../regras/arquivo';

const LIMITE_MS = 30_000;

/** `[uri]::EscapeDataString` */
export function escaparUrl(s: string): string {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : v ? [v as T] : []);

export function slskdHttp(url: string, chave: string, limiteMs = LIMITE_MS): Slskd {
  async function chamar(metodo: string, caminho: string, corpo?: unknown): Promise<unknown> {
    let resposta: Response;
    let texto: string;
    try {
      resposta = await fetch(`${url}/api/v0${caminho}`, {
        method: metodo,
        headers: {
          'X-API-Key': chave,
          ...(corpo === undefined ? {} : { 'Content-Type': 'application/json; charset=utf-8' }),
        },
        body: corpo === undefined ? null : JSON.stringify(corpo),
        signal: AbortSignal.timeout(limiteMs),
      });
      texto = await resposta.text();
    } catch (e) {
      const erro = e as Error & { cause?: { code?: string } };
      throw new ErroDoSlskd(`sem resposta do slskd (${erro.cause?.code ?? erro.name})`, 0);
    }
    if (!resposta.ok) throw new ErroDoSlskd(`o slskd respondeu HTTP ${resposta.status}`, resposta.status);
    try {
      return texto ? (JSON.parse(texto) as unknown) : null;
    } catch {
      return texto;
    }
  }
  const objeto = async <T>(caminho: string): Promise<T> => {
    const r = await chamar('GET', caminho);
    return (typeof r === 'object' && r !== null ? r : {}) as T;
  };
  return {
    aplicacao: () => objeto('/application'),
    varrerCompartilhamentos: async () => {
      await chamar('PUT', '/shares');
    },
    criarBusca: async (corpo) => {
      await chamar('POST', '/searches', corpo);
    },
    busca: (id) => objeto(`/searches/${id}`),
    respostas: async (id) => lista<Resposta>(await chamar('GET', `/searches/${id}/responses`)),
    pararBusca: async (id) => {
      await chamar('PUT', `/searches/${id}`);
    },
    apagarBusca: async (id) => {
      await chamar('DELETE', `/searches/${id}`);
    },
    baixar: async (usuario, arquivo, tamanho) => {
      await chamar('POST', `/transfers/downloads/${escaparUrl(usuario)}`, [{ filename: arquivo, size: tamanho }]);
    },
    transferencias: async () => lista(await chamar('GET', '/transfers/downloads')),
    cancelarTransferencia: async (usuario, id) => {
      await chamar('DELETE', `/transfers/downloads/${escaparUrl(usuario)}/${id}?remove=true`);
    },
  };
}
