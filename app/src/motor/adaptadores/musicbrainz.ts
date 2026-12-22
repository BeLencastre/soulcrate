// O MusicBrainz: sem conta nem chave, com User-Agent identificável e no máximo 1 requisição por segundo.
import type { MusicBrainz, Relogio } from '../portas';
import { escaparUrl } from './slskd';

export function musicBrainzHttp(
  relogio: Relogio,
  contato: string,
  url = 'https://musicbrainz.org/ws/2/recording',
): MusicBrainz {
  const agente = `soulcrate-baixar-lista/1.1 ( ${contato || 'uso pessoal'} )`;
  let fora = false;
  let falhas = 0;
  let ultima = 0;

  return {
    disponivel: () => !fora,
    async gravacoes(consulta, limite, inicio) {
      if (fora) return null;
      const endereco = `${url}?fmt=json&limit=${limite}&offset=${inicio}&query=${escaparUrl(consulta)}`;
      for (let tentativa = 1; tentativa <= 4; tentativa++) {
        const espera = 1100 - (relogio.agora() - ultima);
        if (espera > 0) await relogio.dormir(Math.round(espera));
        ultima = relogio.agora();
        let status = 0;
        try {
          const r = await fetch(endereco, {
            headers: { Accept: 'application/json', 'User-Agent': agente },
            signal: AbortSignal.timeout(20_000),
          });
          status = r.status;
          if (r.ok) {
            const corpo = JSON.parse(await r.text()) as { error?: unknown };
            falhas = 0;
            return corpo.error ? null : corpo;
          }
        } catch {
          /* sem resposta: conta como falha abaixo */
        }
        if (status === 400 || status === 404) {
          falhas = 0; // consulta inválida, não é queda do serviço
          return null;
        }
        if (status === 503 || status === 429) {
          await relogio.dormir(2000 * tentativa); // acima do limite: espera e repete
          continue;
        }
        if (tentativa >= 3) break;
        await relogio.dormir(2000);
      }
      falhas++;
      if (falhas >= 3) fora = true;
      return null;
    },
  };
}
