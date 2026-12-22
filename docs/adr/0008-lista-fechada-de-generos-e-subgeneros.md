# 0008. Lista fechada de gêneros e subgêneros, com todos os do Beatport

- Status: Aceito
- Data: 2026-12-21

## Contexto

Hoje a lista de subgêneros é fechada, mas a de gêneros é aberta: qualquer texto de tag vira uma pasta (`pastas.py`, `_grafia`). Numa biblioteca real de 256 faixas saíram 23 pastas de gênero, 12 delas com uma faixa só. O Soulcrate é para outros DJs, que tocam outras coisas, então a lista precisa cobrir **tudo** o que o Beatport tem, e não só o que aparece numa biblioteca.

## Decisão

### 1. Só a lista cria pasta

Tag, MusicBrainz, Bandcamp, Last.fm e Beatport são **traduzidos** para a lista abaixo, que continua em `beatport-generos.json`. Texto que não dá para traduzir cai em `_Sem Genero`. A tag do arquivo não muda.

A exceção é `pastas.apelidos` no `config.yaml`: quem o preencheu escolheu o nome, e ele continua valendo.

### 2. A lista

Todos os gêneros e subgêneros do Beatport (ADR 0007, apêndice A), mais os acréscimos da coluna da direita. `/` no nome vira ` - `.

| Pasta de gênero | Subgêneros do Beatport | Acréscimos do Soulcrate |
| --- | --- | --- |
| 140 - Deep Dubstep - Grime | Grime | |
| Afro House | Afro - Latin, 3Step, Afro Melodic | |
| African | Afrobeats, Afropop, Afro R&B, Alte | |
| Amapiano | | |
| Ambient | | |
| Bass - Club | Juke - Footwork, Global Club, Jersey Club, Gqom, Bass - Club, Reggae - Dancehall, UK Funky | |
| Bass House | | |
| Brazilian Funk | Carioca Funk, Mandelao Funk, BH Funk, Melodic Funk, Eletrofunk | |
| Breakbeat | Glitch Hop | |
| Caribbean | Reggae, Dancehall, Soca, Calypso, Ska & Rocksteady | |
| Country | Country Pop, Country Dance | |
| Dance | Pop, Tropical House, Afro Pop | |
| Deep House | | |
| Disco | Funk - Soul, Italo | |
| DJ Tools | Loops, Acapellas, Battle Tools | |
| Downtempo | | |
| Drum & Bass | Liquid, Jump Up, Jungle, Deep, Halftime | |
| Dubstep | Melodic Dubstep, Midtempo | |
| Electro | | |
| Electronica | | |
| Funky House | | |
| Hard Dance | Hardstyle, Hard House, Uptempo, Terror, UK - Happy Hardcore, Frenchcore, Neo Rave | Hardcore |
| Hard Techno | | Schranz, Industrial, Acid |
| Hip-Hop | East Coast, West Coast, Global, Southern | |
| House | Acid, Soulful, Latin House | |
| Indie Dance | Dark Disco | |
| Indie Tech | | |
| Latin | Cumbia, Salsa, Merengue, Reggaeton, Dembow, Regional Mexican, Bachata, Latin Dance, Latin Pop, Latin Hip-Hop | |
| Latin Electronic | Raptor House, Tribal - Guaracha, Electronic Cumbia, Moombahton | |
| Mainstage | Big Room, Electro House, Future House, Speed House, Future Rave | |
| Melodic House & Techno | Melodic House, Melodic Techno | |
| Minimal | Bounce, Deep Tech, Minimal House | |
| Organic House | | |
| Pop | K-Pop, J-Pop, Holiday | |
| Progressive House | | |
| Psy-Trance | Full-On, Progressive Psy, Psychedelic, Goa Trance, Dark & Forest, Psycore & H-Tech | |
| R&B | Funk, Soul | |
| Rock | Indie Rock, Metal, Punk & Pop Punk, Ska | |
| Tech House | Latin Tech | |
| Techno | Peak Time, Driving, Psy-Techno, Deep - Hypnotic, Raw, EBM, Dub, Broken | Bounce |
| Trance | Progressive Trance, Tech Trance, Hard Trance, Uplifting Trance, Vocal Trance, Raw Trance, Deep Trance, Hypnotic Trance | |
| Trap - Future Bass | Trap | |
| UK Garage - Bassline | UK Garage, Bassline, 2-Step, Speed Garage | |
| Jazz (acréscimo) | | |
| Brazilian Music (acréscimo: MPB, samba, forró) | | |

Continuam valendo os subgêneros de qualificador, quando a faixa não traz um mais preciso: `Peak Time - Driving` e `Raw - Deep - Hypnotic` (Techno), `Main Floor` e `Raw - Deep - Hypnotic` (Trance).

### 3. Tradução de outros textos

| Texto na fonte | Vai para |
| --- | --- |
| Hardcore, Gabber | Hard Dance / Hardcore |
| Hardstyle, Neo Rave, Frenchcore | Hard Dance / o mesmo nome |
| Hard House | Hard Dance / Hard House |
| Schranz; Industrial Techno; Acid Techno | Hard Techno / Schranz; Industrial; Acid |
| Techno Bounce, Hard Bounce, Bounce, Bouncy (na tag de gênero) | Techno / Bounce |
| Acid House | House / Acid |
| Hard Trance | Trance / Hard Trance |
| Melodic Techno | Melodic House & Techno / Melodic Techno |
| UK Garage, Bassline | UK Garage - Bassline / o mesmo nome |
| Nu Disco | Disco |
| Electro Dance, Electro & Dance | Dance |

- O **nome completo** de um gênero do Beatport é reconhecido antes de separar pela `/`: hoje `UK Garage / Bassline` vira `UK Garage`, e `Bass / Club` vira `Bass`.
- Texto genérico (`Electronic`, `Music`) é pulado em favor do próximo da lista: `Electronic, Techno` vira `Techno`. Sozinho, vira `_Sem Genero`.
- `Bounce` **vindo do Beatport** continua em Minimal / Bounce.
- A tradução vale com o subgênero ligado ou desligado, para o gênero não mudar de pasta ao ligar o nível.

### 4. Sem pasta pequena à toa

- Pasta só existe quando há faixa nela.
- Faixa sem subgênero conhecido fica **direto na pasta do gênero**. `_Sem Subgenero` deixa de ser pasta no disco e playlist no Rekordbox.

### 5. A escolha do DJ vence

A ordem passa a ser: **escolha do DJ**, Beatport, tag, sem classificação.

- O DJ seleciona faixas, uma pasta ou um artista e escolhe gênero e subgênero **da lista**. Texto livre não é aceito.
- A escolha por faixa ou pasta vai para o banco do beets (`genero_manual`, `subgenero_manual`), nunca para a tag. A pasta é só um jeito de selecionar as faixas que estão nela agora.
- A regra por **artista** é opcional e vale também para os próximos downloads. Fica em `soulbeet/data/`, porque o Soulbeet importa sem o app.
- Entre regras, a da faixa vence a do artista.
- Desfazer a escolha devolve a faixa à classificação automática.

### 6. Origem visível

Uma lista mostra, por faixa, gênero, subgênero e de onde vieram: **DJ**, **Beatport (exata)**, **Beatport (aproximada)**, **tag** ou **sem classificação**. Dá para filtrar por origem e corrigir ali mesmo. Vale nos dois modos, com o texto do Modo DJ sem termos técnicos.

### 7. Recalcular quando algo muda

Classificar recalcula **todas** as faixas a partir das fontes atuais (escolha do DJ, resposta do Beatport guardada e tag), sem repetir consulta ao Beatport já respondida. Com a conta desconectada, a resposta guardada é ignorada no gênero **e** no subgênero, para não misturar fontes. O gênero gravado no banco segue a mesma regra do subgênero.

### 8. Um fluxo só para classificar e reorganizar

**Classificar**, revisar o que mudaria, corrigir e **confirmar**. Só a confirmação move os arquivos. Cancelar não move nada. A classificação continua retomável.

## Ordem de implementação

1. Lista fechada, leitura das tags, fim do `_Sem Subgenero` e recálculo (itens 1 a 4 e 7).
2. Escolha do DJ e origem visível (itens 5 e 6).
3. Fluxo único de classificar e reorganizar (item 8).

## Alternativas consideradas

- **Lista enxuta, só com eletrônica comum.** Recusada: outros DJs tocam outros gêneros.
- **Só o Beatport, sem acréscimos.** Manda Schranz e Gabber para pastas amplas e não tem Jazz nem música brasileira.
- **Analisar o áudio para descobrir o estilo.** Recusada: o classificador pronto conferido (Essentia com os estilos do Discogs) não tem Techno Bounce, e os modelos são CC BY-NC-SA 4.0, que proíbe uso comercial.
- **Juntar subpastas com poucas faixas automaticamente.** Recusada: os arquivos mudariam de lugar conforme a biblioteca cresce, e o Rekordbox perderia o caminho.

## Consequências

- O número de pastas passa a ter teto: o da lista. Uma biblioteca variada ainda pode ter pastas com poucas faixas, principalmente nos subgêneros.
- Gênero fora da lista deixa de ter pasta própria, o que muda o comportamento atual. Os arquivos só mudam de lugar com **Reorganizar as pastas** (com prévia), e o Rekordbox pode pedir que a pessoa aponte o lugar novo.
- A lista é uma cópia da página do Beatport lida em 2026-11-24. Gênero novo lá precisa entrar aqui numa versão nova. O agrupamento dos gêneros "open format" (Hip-Hop, Pop, R&B, Latin, African, Caribbean, Rock, Country) ainda precisa ser conferido com a página.
- Mudam juntos: `pastas.py`, `beatport-generos.json`, `config.yaml`, `shared/organizacao.ts`, `shared/rekordbox.ts`, `biblioteca-service.ts` (subcomandos novos na lista fechada), o IPC e o preload, os textos da tela, os testes, o README, o CHANGELOG e a versão da stack.

## Acréscimos confirmados

`Jazz` e `Brazilian Music` entram na lista (decisão do dono do projeto, 2026-12-21). Trilha sonora e música clássica ficam de fora. Não há pontos em aberto.
