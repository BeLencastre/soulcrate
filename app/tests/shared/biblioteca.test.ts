// A parte pura da Fase 5 (src/shared/biblioteca.ts), conferida contra saídas REAIS do beets 2.11 gravadas em
// tests/fixtures/biblioteca/ (o `ls -f` e o `update -p` rodados na imagem local/soulbeet-dj
// contra uma biblioteca descartável): o formato que o app lê é o que o beets de verdade escreve.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  tomCamelot,
  contarIndicadores,
  andamentoDaClassificacao,
  ehTarefaDeManutencao,
  faixasSemClassificacao,
  minutosParaClassificar,
  TAREFAS_COM_PREVIA,
  filtrarFaixas,
  filtroDaFaixa,
  filtroDaOrigem,
  FORMATO_LS,
  lerCompartilhamento,
  lerFaixas,
  lerLinhaDeFaixa,
  lerMudancas,
  lerPreviaDoUpdate,
  ordenarFaixas,
  rotuloDoFormato,
  semAnsi,
  termosDoFiltro,
  type FaixaDaBiblioteca,
  type ParadoEmDownloads,
} from '../../src/shared/biblioteca';

const fixture = (nome: string) => readFileSync(join(import.meta.dirname, '..', 'fixtures', 'biblioteca', nome), 'utf8');

const faixa = (extra: Partial<FaixaDaBiblioteca> = {}): FaixaDaBiblioteca => ({
  id: 1,
  artista: 'Azyr',
  titulo: 'No Escape',
  bpm: 150,
  tom: 'F#m',
  genero: 'Hard Techno',
  formato: 'FLAC',
  arquivo: 'Hard Techno/Azyr/No Escape.flac',
  semGenero: false,
  classificado: null,
  subgenero: null,
  origem: null,
  artistaPrincipal: 'Azyr',
  ...extra,
});

describe('o formato do ls', () => {
  it('pede os campos separados por tabulação, com a classificação antes do caminho', () => {
    expect(FORMATO_LS.split('\t')).toEqual([
      '$id',
      '$artist',
      '$title',
      '$bpm',
      '$initial_key',
      '$genres',
      '$format',
      '$bitrate',
      '$subgenero_resolvido',
      '$genero_resolvido',
      '$origem_resolvida',
      '$artista_pasta',
      '$path',
    ]);
  });

  it('lê a saída real do beets', () => {
    const { faixas, ignoradas } = lerFaixas(fixture('ls.txt'));
    expect(ignoradas).toBe(0);
    expect(faixas).toHaveLength(4);
    expect(faixas[0]).toEqual({
      id: 1,
      artista: 'Azyr',
      titulo: 'No Escape',
      bpm: 150,
      tom: 'F#m',
      genero: 'Hard Techno',
      formato: 'WAV',
      arquivo: 'Hard Techno/Azyr/No Escape.wav',
      semGenero: false,
      classificado: null,
      subgenero: null,
      origem: null,
      artistaPrincipal: 'Azyr',
    });
  });

  it('BPM 0 e tom vazio do beets viram "sem"', () => {
    const { faixas } = lerFaixas(fixture('ls.txt'));
    const vendex = faixas.find((f) => f.artista === 'Vendex');
    expect(vendex).toMatchObject({ bpm: null, tom: null, genero: null, semGenero: true });
    expect(vendex?.arquivo).toBe('_Sem Genero/Vendex/Vengeance Of The Masked.wav');
  });

  it('um gênero com vírgula é um gênero só (só o ponto e vírgula separa vários)', () => {
    const { faixas } = lerFaixas(fixture('ls.txt'));
    const cloudy = faixas.find((f) => f.artista === 'Cloudy');
    expect(cloudy?.genero).toBe('Electro, Techno/House, Dance');
    // o beets troca "/" por "_" no nome da pasta: o caminho vem da saída, não do gênero
    expect(cloudy?.arquivo).toBe('Electro, Techno_House, Dance/Cloudy/Yeah (Cloudy Remix).wav');
    expect(cloudy?.semGenero).toBe(false);
  });

  it('vários gêneros: vale o primeiro, o que dá nome à pasta', () => {
    const f = lerLinhaDeFaixa('7\tA\tB\t120\tAm\tHouse; Techno\tFLAC\t900kbps\t/music/House/A/B.flac');
    expect(f?.genero).toBe('House');
  });

  it('um ponto e vírgula colado é parte de um gênero só (só "; " separa vários, como no `%first{$genres}`)', () => {
    const f = lerLinhaDeFaixa(
      '7	A	B	120	Am	Hard Dance;Hardcore;Neo Rave	FLAC	900kbps	/music/Hard Dance;Hardcore;Neo Rave/A/B.flac',
    );
    expect(f?.genero).toBe('Hard Dance;Hardcore;Neo Rave');
    // e o gênero repetido que alguns arquivos trazem ("Psychedelic; Psychedelic; …") vale pelo primeiro
    expect(
      lerLinhaDeFaixa('8	A	B	0		Psychedelic; Psychedelic; Psychedelic	FLAC	1kbps	/music/Psychedelic/A/B.flac')?.genero,
    ).toBe('Psychedelic');
  });

  describe('o subgênero (ADR 0007)', () => {
    const nova = (sub: string, caminho = '/music/Techno/Peak Time/A/B.flac') =>
      `1\tA\tB\t120\tAm\tTechno\tFLAC\t900kbps\t${sub}\t${caminho}`;

    it('a linha nova traz o subgênero antes do caminho', () => {
      expect(lerLinhaDeFaixa(nova('Peak Time'))).toMatchObject({
        subgenero: 'Peak Time',
        arquivo: 'Techno/Peak Time/A/B.flac',
      });
    });

    it('a linha antiga, de 9 campos, continua valendo, sem subgênero', () => {
      const f = lerLinhaDeFaixa('1\tA\tB\t120\tAm\tTechno\tFLAC\t900kbps\t/music/Techno/A/B.flac');
      expect(f).toMatchObject({ subgenero: null, arquivo: 'Techno/A/B.flac' });
    });

    it('o campo que o beets deixa literal, ou vazio, é "ainda sem classificação"', () => {
      expect(lerLinhaDeFaixa(nova('$subgenero_resolvido'))?.subgenero).toBeNull();
      expect(lerLinhaDeFaixa(nova(''))?.subgenero).toBeNull();
      expect(lerLinhaDeFaixa(nova('  '))?.subgenero).toBeNull();
      // o que uma versão antiga do plugin gravava no lugar de "sem subgênero"
      expect(lerLinhaDeFaixa(nova('_Sem Subgenero'))?.subgenero).toBeNull();
    });

    it('com a linha nova, um caminho com tabulação continua inteiro; fora de /music, é ignorada', () => {
      expect(lerLinhaDeFaixa(nova('Peak Time', '/music/Techno/A/B\tC.flac'))?.arquivo).toBe('Techno/A/B\tC.flac');
      expect(lerLinhaDeFaixa(nova('Peak Time', '/outro/B.flac'))).toBeNull();
    });
  });

  describe('a classificação (ADR 0008)', () => {
    const linha = (campos: string[], generos = 'Bouncy') =>
      ['1', 'Azyr, Vendex', 'B', '150', 'Am', generos, 'FLAC', '900kbps', ...campos, '/music/Bouncy/A/B.flac'].join(
        '\t',
      );

    it('traz o gênero da lista, o subgênero, a origem e o artista principal; a tag continua como está', () => {
      expect(lerLinhaDeFaixa(linha(['Bounce', 'Techno', 'tag', 'Azyr']))).toMatchObject({
        genero: 'Bouncy',
        classificado: 'Techno',
        subgenero: 'Bounce',
        origem: 'tag',
        artistaPrincipal: 'Azyr',
        semGenero: false,
        arquivo: 'Bouncy/A/B.flac',
      });
    });

    it('sem classificação ainda: os campos literais do beets viram null, e o artista é o da faixa', () => {
      const f = lerLinhaDeFaixa(linha(['$subgenero_resolvido', '$genero_resolvido', '$origem_resolvida', '']));
      expect(f).toMatchObject({ classificado: null, subgenero: null, origem: null, artistaPrincipal: 'Azyr, Vendex' });
    });

    it('classificada como sem gênero: conta em "Sem gênero" mesmo com texto na tag; uma origem desconhecida é null', () => {
      expect(lerLinhaDeFaixa(linha(['', '_Sem Genero', 'nenhuma', 'Azyr'], 'Blues'))).toMatchObject({
        semGenero: true,
        origem: 'nenhuma',
      });
      expect(lerLinhaDeFaixa(linha(['', 'Techno', 'futuro', 'Azyr']))?.origem).toBeNull();
    });

    it('classificada com gênero: não conta em "Sem gênero" mesmo com a pasta antiga `_Sem Genero` e sem tag', () => {
      const f = lerLinhaDeFaixa('1\tA\tB\t0\t\t\tMP3\t320kbps\t\tTechno\tdj\tA\t/music/_Sem Genero/A/B.mp3');
      expect(f).toMatchObject({ semGenero: false, classificado: 'Techno', origem: 'dj' });
    });

    it('filtra por origem: "dj" junta a escolha da faixa e a do artista, e "pendente" é a não classificada', () => {
      const faixas = [
        faixa({ id: 1, origem: 'dj' }),
        faixa({ id: 2, origem: 'dj-artista' }),
        faixa({ id: 3, origem: 'tag' }),
        faixa({ id: 4 }),
      ];
      const ids = (o: Parameters<typeof filtrarFaixas>[3]) => filtrarFaixas(faixas, '', null, o).map((f) => f.id);
      expect(ids('dj')).toEqual([1, 2]);
      expect(ids('tag')).toEqual([3]);
      expect(ids('pendente')).toEqual([4]);
      expect(ids(null)).toEqual([1, 2, 3, 4]);
      expect(filtroDaOrigem('beatport-aproximada')).toBe('beatport-aproximada');
    });
  });

  it('faixa sem título nas tags: o nome do arquivo ocupa o lugar; sem artista fica vazio', () => {
    const f = lerLinhaDeFaixa('9			0			MP3	320kbps	/music/_Sem Genero.mp3');
    expect(f).toMatchObject({ artista: '', titulo: '_Sem Genero', arquivo: '_Sem Genero.mp3' });
  });

  it('"sem gênero" vale para a tag vazia e para a pasta _Sem Genero, mesmo quando só uma das duas acontece', () => {
    // sem a tag, mas o arquivo está fora de _Sem Genero (um arquivo solto em music/)
    expect(lerLinhaDeFaixa('9			0			MP3	320kbps	/music/_Sem Genero.mp3')?.semGenero).toBe(true);
    // com a tag, mas na pasta _Sem Genero (importada antes de o lastgenre achar o gênero)
    expect(lerLinhaDeFaixa('4	A	B	0		House	MP3	320kbps	/music/_Sem Genero/A/B.mp3')?.semGenero).toBe(true);
    expect(lerLinhaDeFaixa('5	A	B	0		House	MP3	320kbps	/music/House/A/B.mp3')?.semGenero).toBe(false);
  });

  it('o caminho vira relativo a music/, com barras normais', () => {
    expect(lerLinhaDeFaixa('1\tA\tB\t0\t\t\tMP3\t320kbps\t/music/_Sem Genero/A/B.mp3')?.arquivo).toBe(
      '_Sem Genero/A/B.mp3',
    );
  });

  it('linha torta, id inválido e arquivo fora de /music são ignorados e contados', () => {
    expect(lerLinhaDeFaixa('lixo')).toBeNull();
    expect(lerLinhaDeFaixa('x\tA\tB\t0\t\t\tMP3\t1kbps\t/music/a.mp3')).toBeNull();
    expect(lerLinhaDeFaixa('1\tA\tB\t0\t\t\tMP3\t1kbps\t/outra/a.mp3')).toBeNull();
    expect(lerFaixas('lixo\n\n1\tA\tB\t0\t\t\tMP3\t320kbps\t/music/g/A/B.mp3\r\n')).toMatchObject({ ignoradas: 1 });
  });

  it('o BPM é arredondado para inteiro (o beets grava inteiro, mas o campo pode vir "150.0")', () => {
    expect(lerLinhaDeFaixa('1\tA\tB\t149.6\tAm\tX\tFLAC\t1kbps\t/music/X/A/B.flac')?.bpm).toBe(150);
  });
});

describe('rotuloDoFormato', () => {
  it.each([
    ['FLAC', '1000kbps', 'FLAC'],
    ['WAVE', '128kbps', 'WAV'],
    ['MP3', '320kbps', 'MP3 320'],
    ['MP3', '245kbps', 'MP3 245'],
    ['MP3', '', 'MP3'],
    ['AIFF', '1411kbps', 'AIFF'],
    ['', '', '?'],
  ])('%s %s → %s', (formato, bitrate, esperado) => {
    expect(rotuloDoFormato(formato, bitrate)).toBe(esperado);
  });
});

describe('ordenarFaixas', () => {
  it('artista, depois título, sem diferenciar maiúsculas nem acento de ordem', () => {
    const f = [
      faixa({ id: 3, artista: 'vendex', titulo: 'b' }),
      faixa({ id: 1, artista: 'Azyr', titulo: 'Power' }),
      faixa({ id: 2, artista: 'Azyr', titulo: 'No Escape' }),
      faixa({ id: 4, artista: 'Éter', titulo: 'x' }),
    ];
    expect(ordenarFaixas(f).map((x) => x.id)).toEqual([2, 1, 4, 3]);
  });
});

describe('semAnsi', () => {
  it('tira as cores que o beets coloca mesmo sem terminal', () => {
    expect(semAnsi('\u001b[1;31m  deleted\u001b[39;49;00m')).toBe('  deleted');
  });
});

describe('indicadores e busca', () => {
  const todas = [
    faixa({ id: 1 }),
    faixa({
      id: 2,
      artista: 'Vendex',
      titulo: 'Vengeance Of The Masked',
      bpm: null,
      tom: null,
      semGenero: true,
      genero: null,
    }),
    faixa({ id: 3, artista: 'Charlie Sparks', titulo: 'Tatakai', bpm: null }),
    faixa({ id: 4, artista: 'Cloudy', titulo: 'Yeah (Cloudy Remix)', tom: null }),
  ];
  const parados: ParadoEmDownloads[] = [
    { nome: 'f_hard', arquivos: ['a.mp3'], total: 1, modificadoEm: 1 },
    { nome: 'f_house', arquivos: ['b.mp3', 'c.mp3'], total: 5, modificadoEm: 2 },
  ];

  it('conta o que falta; os parados são arquivos, não pastas', () => {
    expect(contarIndicadores(todas, parados)).toEqual({ semBpm: 2, semTom: 2, semGenero: 1, parados: 6 });
  });

  it('cada indicador filtra a tabela', () => {
    expect(filtrarFaixas(todas, '', 'bpm').map((f) => f.id)).toEqual([2, 3]);
    expect(filtrarFaixas(todas, '', 'tom').map((f) => f.id)).toEqual([2, 4]);
    expect(filtrarFaixas(todas, '', 'gen').map((f) => f.id)).toEqual([2]);
    // "Parados em downloads/" olha para fora da biblioteca: a tabela fica vazia e a tela lista os parados
    expect(filtrarFaixas(todas, '', 'dl')).toEqual([]);
  });

  it('a busca acha por artista ou título, sem acento, sem maiúsculas, com todas as palavras', () => {
    expect(filtrarFaixas(todas, 'vendex', null).map((f) => f.id)).toEqual([2]);
    expect(filtrarFaixas(todas, 'YEAH remix', null).map((f) => f.id)).toEqual([4]);
    expect(filtrarFaixas(todas, 'cloudy vengeance', null)).toEqual([]);
    expect(filtrarFaixas(todas, '  ', null)).toHaveLength(4);
  });

  it('busca e indicador se combinam', () => {
    expect(filtrarFaixas(todas, 'charlie', 'bpm').map((f) => f.id)).toEqual([3]);
    expect(filtrarFaixas(todas, 'azyr', 'bpm')).toEqual([]);
  });
});

describe('termosDoFiltro (o filtro do beets vira argumentos, nunca uma string de shell)', () => {
  const termos = (t: string) => {
    const r = termosDoFiltro(t);
    if (!r.ok) throw new Error(`recusado: ${r.motivo}`);
    return r.termos;
  };

  it('as aspas juntam o que tem espaço num termo só', () => {
    expect(termos('title:"Northern Power"')).toEqual(['title:Northern Power']);
    expect(termos('artist:"Azyr" title:"Power (Extended Mix)"')).toEqual(['artist:Azyr', 'title:Power (Extended Mix)']);
    expect(termos('  Azyr   Power  ')).toEqual(['Azyr', 'Power']);
  });

  it('a vírgula (OU do beets) e a negação com ^ passam', () => {
    expect(termos('artist:Azyr , artist:Vendex')).toEqual(['artist:Azyr', ',', 'artist:Vendex']);
    expect(termos('artist:Azyr ^title:Power')).toEqual(['artist:Azyr', '^title:Power']);
  });

  it('metacaracteres de shell são texto comum: não há shell', () => {
    expect(termos('title:a;b&c|d$HOME')).toEqual(['title:a;b&c|d$HOME']);
  });

  it('vazio recusado: sem filtro o beets pegaria a biblioteca inteira', () => {
    for (const t of ['', '   ', '""', ',', '^artist:x', ', ^a']) {
      expect(termosDoFiltro(t)).toEqual({ ok: false, motivo: 'vazio' });
    }
  });

  it('aspas abertas recusadas', () => {
    expect(termosDoFiltro('title:"Northern')).toEqual({ ok: false, motivo: 'aspas' });
  });

  it('termo que começa com "-" recusado: o beets o leria como opção (-f, --format, -d...)', () => {
    for (const t of ['-d', '--format=x', 'artist:Azyr -f', '"-x"']) {
      expect(termosDoFiltro(t)).toEqual({ ok: false, motivo: 'opcao' });
    }
    // dentro de um valor o hífen é comum ("Hard-Techno", "e-motion")
    expect(termos('genres:Hard-Techno')).toEqual(['genres:Hard-Techno']);
  });

  it('termos demais ou grandes demais recusados', () => {
    expect(termosDoFiltro(Array.from({ length: 21 }, (_, i) => `a${i}`).join(' '))).toEqual({
      ok: false,
      motivo: 'muitos',
    });
    expect(termosDoFiltro(`title:${'x'.repeat(250)}`)).toEqual({ ok: false, motivo: 'longo' });
  });
});

describe('filtroDaFaixa', () => {
  it('propõe `id:N`: só a faixa clicada (artist: e title: são buscas por trecho e pegariam outras)', () => {
    expect(filtroDaFaixa({ id: 9 })).toBe('id:9');
    expect(termosDoFiltro('id:9')).toEqual({ ok: true, termos: ['id:9'] });
  });
});

describe('lerPreviaDoUpdate (o `-p` do beets)', () => {
  it('update -p real: uma faixa cujo arquivo sumiu será esquecida', () => {
    const p = lerPreviaDoUpdate(fixture('update-p.txt'));
    expect(p).toMatchObject({ afetadas: 1, esquecidas: 1, totalDeLinhas: 2 });
    expect(p.linhas).toEqual(['Azyr -  - No Escape', '  deleted']);
  });

  it('update -p sem nada a fazer', () => {
    expect(lerPreviaDoUpdate('')).toMatchObject({ afetadas: 0, esquecidas: 0, totalDeLinhas: 0, linhas: [] });
  });

  it('update -p: tags editadas por fora contam como relidas, não como esquecidas', () => {
    const saida = [
      'Azyr -  - Power',
      '  bpm: 150 -> 152',
      'Cloudy -  - Yeah',
      '\u001b[1;31m  deleted\u001b[39;49;00m',
    ].join('\n');
    expect(lerPreviaDoUpdate(saida)).toMatchObject({ afetadas: 2, esquecidas: 1 });
  });

  it('limita as linhas mostradas mas conta todas', () => {
    const saida = Array.from({ length: 100 }, (_, i) => `faixa ${i}`).join('\n');
    const p = lerPreviaDoUpdate(saida);
    expect(p.linhas).toHaveLength(40);
    expect(p.totalDeLinhas).toBe(100);
  });
});

describe('lerMudancas (o `genero-revisar` do plugin)', () => {
  const linha = (id: number, para: string) => `soulcrate-mudanca: ${JSON.stringify({ id, para })}`;

  it('lê cada arquivo que mudaria de lugar, com qualquer caractere no nome', () => {
    const saida = ['aviso qualquer', linha(1, 'Techno/Bounce/A/É "x".mp3'), linha(7, 'House/B.mp3'), ''].join('\n');
    expect(lerMudancas(`${saida}soulcrate-mudanca: fim=2\n`)).toEqual([
      { id: 1, para: 'Techno/Bounce/A/É "x".mp3' },
      { id: 7, para: 'House/B.mp3' },
    ]);
    expect(lerMudancas('soulcrate-mudanca: fim=0\n')).toEqual([]);
  });

  it('saída cortada, com a conta errada ou com linha estranha não vale: ninguém confirma o que não viu', () => {
    expect(lerMudancas('')).toBeNull();
    expect(lerMudancas(linha(1, 'a'))).toBeNull();
    expect(lerMudancas(`${linha(1, 'a')}\nsoulcrate-mudanca: fim=2`)).toBeNull();
    expect(lerMudancas('soulcrate-mudanca: {"id": 1\nsoulcrate-mudanca: fim=1')).toBeNull();
    expect(lerMudancas('soulcrate-mudanca: {"id": "1", "para": "a"}\nsoulcrate-mudanca: fim=1')).toBeNull();
  });
});

describe('tarefas de manutenção', () => {
  it('só as quatro que o app conhece', () => {
    for (const t of ['update', 'move', 'tomEBpm', 'importLeftovers', 'classificar'])
      expect(ehTarefaDeManutencao(t)).toBe(true);
    for (const t of ['ls', 'remove', 'modify', 'rm -rf', '', null, 3]) expect(ehTarefaDeManutencao(t)).toBe(false);
  });
});

describe('lerCompartilhamento (GET /api/v0/application do slskd)', () => {
  it('lê os arquivos e a varredura', () => {
    expect(lerCompartilhamento({ shares: { files: 1204, scanning: false } })).toEqual({
      arquivos: 1204,
      escaneando: false,
    });
    expect(lerCompartilhamento({ shares: { files: 0, scanning: true } })).toEqual({ arquivos: 0, escaneando: true });
  });

  it('resposta sem o que se espera não inventa número', () => {
    expect(lerCompartilhamento({})).toEqual({ arquivos: null, escaneando: false });
    expect(lerCompartilhamento(null)).toEqual({ arquivos: null, escaneando: false });
    expect(lerCompartilhamento({ shares: { files: '10' } })).toEqual({ arquivos: null, escaneando: false });
  });
});

describe('tomCamelot (o tom como DJ lê)', () => {
  it('menores viram A e maiores viram B, com sustenido ou bemol', () => {
    expect(['Am', 'Em', 'Bm', 'Dm', 'Gm', 'F#m', 'Dbm', 'C#m', 'Bbm', 'G#m'].map(tomCamelot)).toEqual([
      '8A',
      '9A',
      '10A',
      '7A',
      '6A',
      '11A',
      '12A',
      '12A',
      '3A',
      '1A',
    ]);
    expect(['C', 'G', 'F#', 'Gb', 'Eb', 'B', 'Ab'].map(tomCamelot)).toEqual(['8B', '9B', '2B', '2B', '5B', '1B', '4B']);
  });

  it('aceita "min", "minor", minúsculas e o que já vem em Camelot; o resto é null', () => {
    expect(tomCamelot('A minor')).toBe('8A');
    expect(tomCamelot('dmin')).toBe('7A');
    expect(tomCamelot('C maj')).toBe('8B');
    expect(tomCamelot('8a')).toBe('8A');
    expect(tomCamelot(' 12B ')).toBe('12B');
    expect(tomCamelot('13A')).toBeNull();
    expect(tomCamelot('H')).toBeNull();
    expect(tomCamelot('')).toBeNull();
  });
});

describe('a classificação do subgênero', () => {
  it('é uma tarefa de manutenção, sem prévia', () => {
    expect(ehTarefaDeManutencao('classificar')).toBe(true);
    expect(TAREFAS_COM_PREVIA).not.toContain('classificar');
  });

  it('conta as faixas que ainda não passaram pelo resolvedor', () => {
    expect(faixasSemClassificacao([])).toBe(0);
    expect(
      faixasSemClassificacao([
        faixa({ id: 1 }),
        faixa({ id: 2, origem: 'tag', classificado: 'Techno', subgenero: 'Peak Time' }),
        faixa({ id: 3, origem: 'nenhuma', classificado: '_Sem Genero' }),
      ]),
    ).toBe(1);
  });

  it('estima os minutos pelo Beatport, arredondando para cima', () => {
    expect(minutosParaClassificar(0)).toBe(0);
    expect(minutosParaClassificar(1)).toBe(1);
    expect(minutosParaClassificar(30)).toBe(1);
    expect(minutosParaClassificar(31)).toBe(2);
    expect(minutosParaClassificar(300)).toBe(10);
  });

  it('o andamento sai da última linha soulcrate-beatport; sem nenhuma, é null', () => {
    expect(andamentoDaClassificacao([])).toBeNull();
    expect(andamentoDaClassificacao(['Importando', 'soulcrate-beatport: iniciando'])).toBeNull();
    expect(
      andamentoDaClassificacao([
        'soulcrate-beatport: 1/300 Techno / Peak Time',
        'ruído',
        'soulcrate-beatport: 12/300 Techno / Peak Time',
        'outra linha qualquer',
      ]),
    ).toEqual({ feitas: 12, total: 300 });
    expect(andamentoDaClassificacao(['  soulcrate-beatport: 300/300  '])).toEqual({ feitas: 300, total: 300 });
  });
});
