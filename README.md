# Soulcrate

![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows&logoColor=white)
![PowerShell](https://img.shields.io/badge/PowerShell-5.1%2B-5391FE?logo=powershell&logoColor=white)
![Rekordbox](https://img.shields.io/badge/Rekordbox-ready-black)

**Baixe, organize e prepare músicas para discotecar: busca no Soulseek, tags com BPM e tom, pastas organizadas e uma biblioteca pronta para o Rekordbox.**

> *Soul*seek + *crate*: o caixote de discos do DJ. O Soulcrate garimpa as faixas na rede Soulseek e entrega tudo no seu caixote, pronto para tocar.

```mermaid
flowchart LR
    A[Sua lista de faixas] --> B[Soulcrate procura e baixa]
    B --> C[Organiza e etiqueta: BPM, tom e capa]
    C --> D[Biblioteca pronta]
    D --> E[Rekordbox, pendrive, CDJ/XDJ]
```

> **Status:** o **app desktop para Windows** está na versão `1.4.0` e a stack (Docker Compose, scripts e configuração do beets) na `1.5.0` (veja o [`CHANGELOG.md`](CHANGELOG.md)). O instalador está na página de [Releases](https://github.com/BeLencastre/soulcrate/releases) (veja [Instalação pelo app](#instalação-pelo-app-windows)). Os `.bat` continuam funcionando em qualquer caso.

![O app do Soulcrate: a tela Baixar lista, com o editor e a pré-visualização do que o lote vai ler](docs/img/03-lista.png)


---

## Sumário

**Conhecendo o projeto**

- [O que é o Soulcrate](#o-que-é-o-soulcrate)
- [O problema](#o-problema)
- [Como o Soulcrate resolve](#como-o-soulcrate-resolve)
- [Para quem é](#para-quem-é)

**Começando**

- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Configuração inicial](#configuração-inicial)

**Usando no dia a dia**

- [O app desktop](#o-app-desktop)
  - [Modo DJ e Modo Dev](#modo-dj-e-modo-dev)
  - [As telas](#as-telas)
  - [Bandeja, preferências e suporte](#bandeja-preferências-e-suporte)
  - [Atualização e desinstalação](#atualização-e-desinstalação)
- [Uso no dia a dia](#uso-no-dia-a-dia)
  - [Mapa rápido](#mapa-rápido)
  - [Rotina: ligar, usar, desligar](#rotina-ligar-usar-desligar)
  - [Baixar uma faixa pelo Soulbeet](#baixar-uma-faixa-pelo-soulbeet)
- [Download em lote](#download-em-lote)
  - [Escrevendo a lista](#escrevendo-a-lista)
  - [Rodando](#rodando)
- [Rekordbox e pendrive](#rekordbox-e-pendrive)
- [Solução de problemas](#solução-de-problemas)

**Por dentro do projeto**

- [Como funciona](#como-funciona)
- [O que acontece com cada faixa (beets)](#o-que-acontece-com-cada-faixa-beets)
- [Personalização](#personalização)
- [Estrutura do projeto](#estrutura-do-projeto)

**Referência avançada**

- [Download em lote a fundo](#download-em-lote-a-fundo)
  - [Como o script escolhe o arquivo](#como-o-script-escolhe-o-arquivo)
  - [Lendo a tela](#lendo-a-tela)
  - [Arquivos em](#arquivos-em-lotes) `lotes/`
  - [Faixas que não vieram](#faixas-que-não-vieram)
  - [Opções](#opções)
- [Manutenção da biblioteca](#manutenção-da-biblioteca)
- [Versões](#versões)
- [Atualização](#atualização)
- [Backup](#backup)

**Sobre o projeto**

- [Aviso](#aviso)
- [Créditos](#créditos)
- [Contribuindo](#contribuindo)
- [Licença](#licença)

---

## O que é o Soulcrate

O Soulcrate é um **garimpeiro de músicas para DJs**. Você diz quais faixas quer, uma a uma ou colando uma lista inteira, e ele:

1. **Procura** cada faixa na rede [Soulseek](https://www.slsknet.org), uma rede de compartilhamento de músicas entre usuários;
2. **Escolhe e baixa** a melhor versão disponível (FLAC ou WAV; AIFF, AAC e MP3 se você permitir);
3. **Etiqueta** a faixa com BPM, tom harmônico e capa;
4. **Organiza** tudo em pastas por gênero, com subgênero e artista se você quiser (ver [Como as pastas são organizadas](#como-as-pastas-são-organizadas));
5. **Entrega** uma biblioteca que o Rekordbox lê direto, pronta para ir para o pendrive.

Ele roda **no seu próprio computador**, e os arquivos ficam com você. Não há assinatura nem serviço online do Soulcrate (só uma conta no Soulseek, criada no primeiro login): é um conjunto de ferramentas open source já configuradas para trabalhar juntas, com scripts de um clique no Windows.

**O que você ganha:**

- **Uma lista vira uma biblioteca.** Cole 50 faixas num arquivo de texto e vá tomar um café.
- **BPM e tom já gravados** nas faixas, sem esperar a análise do Rekordbox para saber onde cada uma se encaixa.
- **A versão certa da faixa.** Se você pediu a "Extended Mix", ela não vira "Radio Edit" no caminho.
- **Pastas limpas e previsíveis**, com nomes que o pendrive aceita.
- **Compatível com Rekordbox, CDJ e XDJ**, com as tags no formato mais compatível com esses equipamentos.
- **Transparência.** Para cada faixa que não veio, um relatório diz por quê e o que dá para fazer.
- **Um clique.** Ligar, desligar, ver o estado e baixar uma lista são arquivos `.bat`, ou botões no [app desktop](#o-app-desktop), que ainda mostra o progresso ao vivo e explica o que não veio.

## O problema

Montar o repertório de um set dá trabalho antes mesmo de tocar a primeira música:

- **Garimpar faixa por faixa** na rede é lento. Cada busca devolve centenas de arquivos, e a maioria é a versão errada, uma prévia, um MP3 de baixa qualidade ou outra música com nome parecido.
- **Os arquivos chegam bagunçados**: tags faltando ou erradas, sem capa, sem BPM, sem tom, com nomes confusos.
- **As versões se perdem.** Ferramentas de organização automática costumam trocar "Track (Extended Mix)" por "Track".
- **BPM e tom ficam para depois**, e a análise de uma biblioteca grande no Rekordbox é demorada.
- **Cada faixa em uma pasta aleatória**, com caracteres que o pendrive não aceita.
- **Listas grandes são impraticáveis à mão.** Uma playlist exportada do Spotify ou uma tracklist do 1001Tracklists pode ter dezenas de faixas, e a rede ainda bloqueia quem faz buscas demais.

O resultado é um fim de semana de trabalho braçal para cada atualização do repertório.

## Como o Soulcrate resolve

Cada dor acima tem uma resposta direta:


| Antes                                      | Com o Soulcrate                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Buscar e conferir arquivo por arquivo      | Uma lista `.txt` ou `.csv` (inclusive de playlist do Spotify); ele busca e escolhe sozinho |
| Arquivos de qualidade duvidosa             | Só FLAC ou WAV, por padrão (AIFF, AAC e MP3 320 são opção); prévias e arquivos curtos são recusados |
| Versão trocada ou arquivo de outro artista | Confere artista, título e mix pedido antes de aceitar um arquivo                           |
| Títulos errados na lista                   | Confere os títulos no catálogo do MusicBrainz e avisa quando o título não existe           |
| Sem BPM, tom ou capa                       | Grava BPM, tom harmônico e capa embutida em cada faixa                                     |
| Pastas e nomes bagunçados                  | `music/<Gênero>/[<Subgênero>/][<Artista>/]<Título>`, com nomes seguros para pendrive       |
| Bloqueio do Soulseek por excesso de buscas | Ritmo de buscas controlado e retomada automática                                           |
| "Por que essa faixa não veio?"             | Relatório com o motivo de cada recusa e sugestões de título                                |


**Na prática**, você escreve isto no `lista.txt`:

```text
Azyr - No Escape
Creeds - Push Up (Original Mix)
RIOT CODE - Direct It To The Roof (Azyr Remix)
```

Dá dois cliques em `baixar-lista.bat` e, quando termina, as faixas estão assim, já com BPM, tom e capa (exemplo ilustrativo):

```text
music/
└── Techno/
    ├── Azyr/No Escape.flac
    ├── Creeds/Push Up (Original Mix).flac
    └── RIOT CODE/Direct It To The Roof (Azyr Remix).flac
```

Se você parar no meio, ao rodar de novo ele continua de onde parou e pula o que já está na biblioteca.

## Para quem é

- **DJs que tocam em Rekordbox, CDJ ou XDJ** e querem montar a biblioteca sem trabalho manual.
- Quem já usa (ou quer usar) o Soulseek e está cansado de conferir arquivo por arquivo.
- Quem tem um computador com Windows 10/11 e aceita instalar o [Docker Desktop](https://www.docker.com/products/docker-desktop/). Linux e macOS também funcionam, via linha de comando.

No Windows há um **app desktop** que faz a configuração por um assistente (sem editar arquivo nenhum). Também dá para instalar à mão, configurando o `.env` você mesmo. Nos dois casos a primeira subida da stack leva de 5 a 10 minutos. O passo a passo está em [Instalação](#instalação).

> [!NOTE]
> O Soulseek é uma rede P2P. Leia o [Aviso](#aviso) antes de usar.

---

## Requisitos


|                    |                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| Sistema            | Windows 10/11 (o app e os scripts `.bat` são para Windows). Linux e macOS funcionam via `docker compose` e `pwsh`, sem o app |
| Docker             | [Docker Desktop](https://www.docker.com/products/docker-desktop/) com backend WSL 2                       |
| Disco              | ~3 GB para as imagens, mais o espaço da sua biblioteca. FLAC de house/techno tem 30–60 MB por faixa       |
| Conta Soulseek     | Qualquer usuário/senha: a conta é criada no primeiro login                                                |
| Rede (recomendado) | Poder redirecionar a porta **2234/TCP** no roteador                                                       |


## Instalação

### Instalação pelo app (Windows)

O jeito mais simples: o `Soulcrate-Setup-<versão>.exe` instala o app por usuário (sem senha de administrador), com atalho no menu Iniciar. O app liga e desliga a stack, configura tudo por um assistente (o `.env` e o `slskd.yml` são gerados por ele, com as chaves iguais nos dois), roda o download em lote com progresso ao vivo, mostra o que não veio e por quê, cuida da biblioteca e se atualiza sozinho. Os `.bat` continuam funcionando na mesma pasta. As telas estão descritas em [O app desktop](#o-app-desktop).

> [!NOTE]
> **Baixe o instalador** na página de [Releases](https://github.com/BeLencastre/soulcrate/releases) (`Soulcrate-Setup-<versão>.exe`). Para gerá-lo a partir do código, precisa do Node.js 24:
>
> ```bash
> cd app
> npm ci
> npm run dist      # gera dist/Soulcrate-Setup-<versão>.exe
> ```
>
> Ou, para só experimentar o app sem instalar, `npm run dev`. Os detalhes estão em [`app/README.md`](app/README.md).

> [!NOTE]
> **O instalador não é assinado**, então o Windows mostra o aviso do SmartScreen ("O Windows protegeu seu computador"). Clique em **Mais informações → Executar assim mesmo**, só se o arquivo foi gerado por você ou veio da página de Releases deste repositório (nas releases, confira o SHA-256 em `SHA256SUMS.txt`). Detalhes em [`docs/distribuicao.md`](docs/distribuicao.md).

O app precisa do [Docker Desktop](https://www.docker.com/products/docker-desktop/) (ele não o instala por você; se faltar, o Início explica e leva ao download). Desinstalar **nunca apaga** a pasta do Soulcrate (`.env`, listas, relatórios e biblioteca); a atualização do app e da stack também não toca no que é seu. Quem já usa por um clone do Git escolhe "usar uma pasta que já existe" no assistente: nada é copiado, e o assistente avisa se os arquivos da stack têm alterações locais.

![Primeiro passo do assistente de configuração: onde fica a pasta do Soulcrate](docs/img/02-assistente.png)

No assistente (sete passos), você escolhe a pasta do Soulcrate (padrão `%USERPROFILE%\Soulcrate`), as pastas de músicas, downloads e incompletos, a conta do Soulseek e o login da Web UI do slskd. O app gera as chaves, grava o `.env` e o `slskd.yml` (com backup do que já existia), liga a stack e termina sozinho o que, na instalação manual, é feito nas interfaces web: o administrador do Navidrome e a URL, a API key e a pasta `/music` do Soulbeet. Por isso, **quem instala pelo app pode pular a [Configuração inicial](#configuração-inicial)**.

A **instalação manual**, pelo Git e pelos `.bat`, continua valendo:

**Em resumo**, são quatro passos, detalhados logo abaixo:

1. Instale o Docker Desktop (veja [Requisitos](#requisitos)).
2. Baixe o projeto e copie o `.env.example` para `.env`.
3. Preencha o `.env` e crie a API key do slskd.
4. Dê dois cliques em `subir.bat` e faça a [configuração inicial](#configuração-inicial) (uma vez só).

### 1. Baixe o projeto

```bash
git clone https://github.com/BeLencastre/soulcrate.git
cd soulcrate
```

Ou baixe o ZIP pelo botão **Code → Download ZIP** e extraia. De preferência, extraia num disco com espaço para a biblioteca.

### 2. Crie o `.env`

```bash
copy .env.example .env      # Windows
cp .env.example .env        # Linux/macOS
```

Edite o `.env`:


| Variável                                       | O que colocar                                                                                                                                                                                                                     |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUID` / `PGID`                                | `1000` / `1000` no Windows. No Linux, a saída de `id -u` / `id -g`                                                                                                                                                                |
| `TZ`                                           | Seu fuso, ex.: `America/Sao_Paulo`                                                                                                                                                                                                |
| `DOWNLOADS_DIR`, `INCOMPLETE_DIR`, `MUSIC_DIR` | Pastas no seu PC. O padrão (`./downloads` etc.) fica dentro da pasta do Soulcrate. No Windows, a biblioteca pode ficar ao lado, no mesmo disco: `C:/DJ/Musics`, `C:/DJ/Downloads` e `C:/DJ/Incomplete`. **Mantenha** `DOWNLOADS_DIR` **e** `MUSIC_DIR` **no mesmo disco**: assim o "mover" do beets é instantâneo. Use barras normais. |
| `SLSK_USERNAME` / `SLSK_PASSWORD`              | Sua conta Soulseek (ou invente uma)                                                                                                                                                                                               |
| `SLSKD_WEB_USER` / `SLSKD_WEB_PASSWORD`        | Login da Web UI do slskd                                                                                                                                                                                                          |
| `SOULBEET_SECRET_KEY`                          | Uma string aleatória longa (veja abaixo)                                                                                                                                                                                          |
| `SLSKD_API_KEY_SOULBEET`                       | A mesma chave do passo 3 (usada pelo download em lote)                                                                                                                                                                            |
| `BEATPORT_USERNAME` / `BEATPORT_PASSWORD` (opcionais) | Sua conta do Beatport, só para descobrir o subgênero das faixas (veja [Conta Beatport](#conta-beatport-opcional)). Os dois ou nenhum |
| `MUSICBRAINZ_CONTATO` (opcional)               | Seu e-mail ou URL. Vai no User-Agent das consultas ao MusicBrainz, como ele recomenda                                                                                                                                             |
| `BIND_ADDR` (opcional)                         | Deixe de fora para as interfaces web abrirem só neste PC. Use `0.0.0.0` para abri-las de outro aparelho da rede (ex.: Navidrome no celular)                                                                                       |


Para gerar as chaves aleatórias:

```powershell
# PowerShell
-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
```

```bash
# Linux/macOS
openssl rand -hex 32
```

> [!CAUTION]
> Senhas e chaves ficam só no `.env` e em `slskd/slskd.yml`. Os dois estão no `.gitignore`: nunca os publique.

### 3. Crie a API key do slskd

O repositório traz um modelo, `slskd/slskd.example.yml`. Copie-o para `slskd/slskd.yml`:

```bash
copy slskd\slskd.example.yml slskd\slskd.yml     # Windows
cp slskd/slskd.example.yml slskd/slskd.yml        # Linux/macOS
```

Gere uma chave como acima e coloque-a no `slskd/slskd.yml`, no lugar de `TROQUE_POR_UMA_CHAVE_ALEATORIA`, e também no `.env` (`SLSKD_API_KEY_SOULBEET`). As duas precisam ser idênticas:

```yaml
web:
  authentication:
    api_keys:
      soulbeet:
        key: TROQUE_POR_UMA_CHAVE_ALEATORIA
        role: ReadWrite          # o Soulbeet precisa enfileirar downloads
        cidr: 172.16.0.0/12,10.0.0.0/8,192.168.0.0/16
```

### 4. Suba a stack

Com o Docker Desktop aberto, dê dois cliques em `subir.bat`, ou rode o comando abaixo. O `subir.bat` cria o `.env` e o `slskd/slskd.yml` a partir dos modelos se eles não existirem e confere os dois com o `validar-config.ps1`. Ele se recusa a subir enquanto houver senhas ou chaves de exemplo, campos vazios, pasta que não existe ou API keys diferentes nos dois arquivos, e avisa (sem impedir) sobre pastas no OneDrive, em discos diferentes ou chaves curtas. As regras estão em [`docs/validacao-configuracao.md`](docs/validacao-configuracao.md).

```bash
docker compose up -d --build
```

O primeiro build compila o keyfinder e leva de **5 a 10 minutos**. No log, procure as linhas `plugins ok - beets 2.x` e `lastgenre ok`. Se o Windows Firewall perguntar, permita o acesso em redes privadas.

Confira se está tudo de pé com `status.bat` (ou `docker compose ps`). Cada serviço tem healthcheck: em um ou dois minutos, os três devem aparecer como `healthy`.

> [!NOTE]
> Por padrão, Soulbeet, slskd e Navidrome só abrem **neste PC** (`localhost`). Para usá-los de outro aparelho da rede, ponha `BIND_ADDR=0.0.0.0` no `.env` e rode o `subir.bat` de novo.

## Configuração inicial

> [!NOTE]
> Estes passos são da instalação manual. O assistente do app já faz os itens 1 e 2 sozinho e confere a porta 2234 (item 3).

1. **Navidrome**: abra [http://localhost:4533](http://localhost:4533) e crie o usuário administrador.
2. **Soulbeet**: abra [http://localhost:9765](http://localhost:9765) e entre com o **mesmo usuário do Navidrome**.
  - **Settings → Config**
    - slskd URL: `http://slskd:5030` (é o nome do contêiner, não `localhost`)
    - API Key: o valor de `SLSKD_API_KEY_SOULBEET`
  - **Settings → Library**: adicione a pasta `/music`.
3. **Porta do Soulseek** (recomendado): no roteador, redirecione **2234/TCP** para o IP deste PC. Sem isso os downloads funcionam, mas menos usuários conseguem te enviar arquivos.
4. **Teste**: baixe uma faixa pelo Soulbeet e veja se ela aparece em `music/<Gênero>/<Artista>/`.

## O app desktop

O app (Windows, feito em Electron) é uma camada de orquestração e visualização sobre a mesma stack: a busca, os filtros e a escolha do arquivo são do motor do lote (`baixar-lista.mjs`, o mesmo do `.bat`), e a organização das faixas continua no beets. Por isso dá para **alternar entre o app e os `.bat`** na mesma pasta, sem perder nada: usam o mesmo `.env`, os mesmos `lotes/` e o mesmo estado das listas. A mesma lista não roda duas vezes ao mesmo tempo, nem entre o app e o `.bat`.

### Modo DJ e Modo Dev

O app tem dois modos, que mudam **só o que aparece na tela** (nada é apagado, e um download em andamento continua):

- **Modo DJ:** só o que importa para baixar, organizar e ouvir. O Início diz numa frase o que está acontecendo e mostra o único botão que resolve; Serviços tem um cartão por coisa que você usa; os ajustes do download falam o que fazem ("Organizar depois de baixar") em vez de mostrar os flags do script. O Histórico e a Biblioteca são os mesmos nos dois modos.
- **Modo Dev:** tudo o que a stack faz, como nas capturas da próxima seção: as etapas do ambiente, os logs dos contêineres, as portas, as opções do script e a configuração completa.

Troque pelo alternador no rodapé da barra lateral, ou pelo atalho **Ctrl+Shift+D**. Numa instalação nova, o assistente pergunta o modo no fim (o Modo DJ vem marcado); quem já usava o app continua no Modo Dev. Onde o Modo DJ esconde algo útil para resolver um problema, **Mostrar detalhes técnicos** leva à mesma tela no Modo Dev.

![Início no Modo DJ: "Tudo pronto", os atalhos para baixar, buscar, ouvir e ver transferências, e o último download](docs/img/10-modo-dj-inicio.png)

### As telas

A barra lateral tem seis telas, o estado da stack e o alternador de modo; quando há um lote rodando, um cartão com o progresso fica sempre à mão. O app abre no tema escuro (há também o claro). As capturas desta seção são do Modo Dev.

> As capturas abaixo usam **dados de demonstração** (uma biblioteca e um slskd de mentira), não uma instalação real. Elas são geradas por `npm run capturas`, em `app/`.

#### Início

As cinco etapas do ambiente (Docker, Docker Desktop, configuração, stack e serviços) e dois botões: **Ligar**, que vira **Desligar** quando a stack está de pé, e **Reiniciar**, que refaz a imagem e recria os contêineres (os mesmos dois botões aparecem no Modo DJ). O log aparece ao vivo. Se o Docker Desktop está fechado, o app o abre. Também avisa quando há versão nova do app ou dos arquivos da stack.

![Tela Início: a stack no ar, com as cinco etapas do ambiente e as interfaces web](docs/img/01-inicio.png)

#### Baixar lista

Três etapas: **01 Lista**, **02 Ajustes** e **03 Download**. A Lista tem o editor com a pré-visualização feita pelo próprio script (o que vai ser baixado, repetidas, "já na biblioteca", "baixada antes", linhas com problema). Importa `.txt`/`.csv` pelo botão ou arrastando para a janela e cria a lista a partir do exemplo.

![Tela Baixar lista: o editor à esquerda e a pré-visualização do que o lote vai ler à direita](docs/img/03-lista.png)

**Importar playlist** traz uma playlist **pública** do Spotify, Apple Music, YouTube Music ou Deezer pelo link. Antes de criar a lista, a revisão mostra as faixas, as repetidas e o nome do arquivo; depois, **Atualizar da playlist** traz só as faixas novas. Sem login e sem conta: o app só lê o que é público. Pelo link, o Spotify entrega no máximo 100 faixas, e a Amazon Music não é aceita (não há caminho gratuito para ler as playlists dela).

![Diálogo Importar playlist: a revisão de uma playlist do Deezer, com as faixas, a repetida marcada e o nome da lista](docs/img/03-importar-playlist.png)

Depois vêm os **ajustes** do lote: as receitas da tabela de [Opções](#opções) (um clique liga, outro desliga), a qualidade em caixas de marcar, os outros ajustes em interruptores e as avançadas, com o que difere do padrão destacado. No Modo Dev, cada ajuste mostra o parâmetro do script e o resumo traz o comando equivalente; no Modo DJ, cada um diz o que faz.

![Tela de ajustes do lote, com as receitas, a qualidade e os interruptores, e o que difere do padrão destacado](docs/img/04-opcoes.png)

E o **Download**, ao vivo: progresso, contadores, tabela por faixa (com filtro e busca), log bruto, parada segura e notificação do Windows ao terminar. A Lista e o Download são iguais nos dois modos. **Fechar o app não interrompe o lote**: ao reabrir, o painel volta de onde estava.

![Painel de execução do lote concluído: 10 baixadas e 1 não encontrada, com a tabela por faixa](docs/img/05-execucao.png)

#### Histórico

**Seus downloads**: tudo o que está em `lotes/`, inclusive o que foi rodado pelos `.bat`, com quantas faixas cada lista tinha, o que chegou, o que faltou e como cada download terminou. Execuções antigas podem ser apagadas (vão para a Lixeira, com prévia) e uma lista pode ser reprocessada do zero (com confirmação).

![Tela Histórico: a lista de execuções, a segunda gerada pelo "Tentar de novo"](docs/img/06-historico.png)

O detalhe mostra cada faixa, com o arquivo na biblioteca e **Mostrar no Explorer**.

![Detalhe de uma execução: contadores e a tabela de faixas com o arquivo de cada uma](docs/img/06-historico-detalhe.png)

O **diagnóstico** explica por que cada faixa não veio, na linguagem da tabela de [Faixas que não vieram](#faixas-que-não-vieram): os arquivos mais parecidos, o catálogo do artista no Soulseek, o resultado do MusicBrainz e o "talvez seja", que **corrige a linha na lista com um clique**. **Tentar de novo** gera a lista das que faltaram, já com as correções.

![Diagnóstico de uma faixa que não veio, com a sugestão "Dark Tower" e o motivo da recusa](docs/img/06-diagnostico.png)

#### Biblioteca

"Suas músicas": as faixas do beets com artista, título, BPM, tom, gênero (e de onde ele veio) e formato, com busca, filtro por origem do gênero e indicadores do que falta (sem BPM, sem tom, sem gênero, esperando organizar em `downloads/`), numa tabela que vai até o fim da janela. Ao lado, as ferramentas ficam em abas, um cartão por vez: **Cuidar**, **Organizar**, **Rekordbox** e **Compartilhar**. **Remover uma faixa nunca é imediato**: o app mostra tudo o que o filtro pega, avisa que o arquivo é apagado de vez (sem Lixeira) e só apaga depois da sua confirmação. Em **Cuidar da biblioteca** faz a [manutenção](#manutenção-da-biblioteca) sem linha de comando (calcular tom e BPM que faltam, organizar o que ficou em `downloads/`, atualizar depois de mexer nos arquivos e reorganizar as pastas, os dois últimos com pré-visualização). Marque músicas na tabela para [escolher o gênero delas](#o-gênero-de-cada-música), mostra quantas músicas estão compartilhadas no Soulseek (com **Atualizar a lista**) e cria as [playlists para o Rekordbox](#rekordbox-e-pendrive) (por gênero e uma por lista baixada). Na aba **Organizar**, escolha à parte como organizar **no disco** e **no Rekordbox**, cada um entre **Por gênero e artista** (o padrão) e **Só por gênero**. No disco: `Hard Techno/Azyr/No Escape` ou `Hard Techno/Azyr - No Escape`; a escolha vale para o que for importado daqui em diante, e para mudar o que já está no disco use **Reorganizar as pastas**, com prévia. No Rekordbox: uma pasta por gênero com a playlist `Todas` e uma playlist por artista, ou uma playlist por gênero. O botão **Abrir … no Explorer** diz qual pasta abre (por exemplo, "Abrir DJ/Musics no Explorer"). Nada disso roda com a stack desligada nem com um lote em andamento.

![Tela Biblioteca: as faixas com BPM, tom e gênero, os indicadores e a manutenção](docs/img/09-biblioteca.png)

#### Serviços

As verificações do `status.bat` (contêineres, endpoints de saúde, plugins do beets, pastas compartilhadas e últimas importações), os logs de cada contêiner e as Web UIs do Soulbeet, slskd e Navidrome dentro do app, uma sessão separada para cada.

![Tela Serviços: as cinco verificações e o log do slskd](docs/img/07-servicos.png)

#### Configurações

As mesmas seções do assistente em abas (Pastas, Conta Soulseek, Conta Beatport, Web UI do slskd, Rede, Avançado), a conferência do `.env` e do `slskd.yml`, **Aplicar e reiniciar**, as preferências do app e a tela **Sobre**.

![Configurações, seção Aplicativo: iniciar com o Windows, bandeja, avisos, onde abrir as interfaces e o tema](docs/img/08-configuracoes-aplicativo.png)

### Bandeja, preferências e suporte

- **Bandeja do sistema:** o ícone muda de cor conforme o estado da stack e tem Abrir, Ligar, Desligar, atalhos para as interfaces e Sair. Fechar a janela pode apenas minimizá-la para a bandeja (a stack e o lote seguem rodando); para sair de vez, use **Sair** no ícone.
- **Preferências** (Configurações → Aplicativo, iguais nos dois modos): tema escuro (padrão), claro ou igual ao Windows (a tela Início no tema claro está em [`docs/img/01-inicio-claro.png`](docs/img/01-inicio-claro.png)); iniciar com o Windows direto na bandeja; abrir as interfaces web dentro do app ou no navegador; avisos do Windows quando um download termina ou as buscas são pausadas.
- **Sobre** mostra as versões do app, da stack e dos componentes (lidas dos contêineres), os créditos e a licença.
- **Pacote de suporte** (Sobre, ou Ajuda → Gerar pacote de suporte): um `.zip` com os logs do app, os últimos `execucao-*.log`, o `docker compose ps` e as versões, **com senhas e chaves removidas**. O `.env` e o `slskd.yml` nunca entram.
- **Acessibilidade:** navegação completa por teclado ("Pular para o conteúdo", foco visível), contraste AA nos dois temas, e uma tela que trava não derruba a janela inteira.
- **Privacidade:** a única conversa do app com a internet é a procura por atualização (GitHub Releases); não há telemetria. Segredos ficam só no processo principal e nunca chegam à interface.
- **Logs do app:** `%APPDATA%\Soulcrate\logs\main.log` (Ajuda → Abrir pasta de logs).

### Atualização e desinstalação

- **O app se atualiza** ao abrir e a cada 24 horas, pelos GitHub Releases, e **só reinicia para atualizar quando nenhum lote está rodando**.
- **Os arquivos da stack** (`docker-compose.yml`, scripts, `Dockerfile` do Soulbeet, config do beets) vêm junto com o app. Numa versão nova, ele troca o que você não editou e, para o que você editou, **mantém o seu e grava o novo ao lado como `.novo`**. Nunca toca no `.env`, no `slskd.yml`, nas listas, em `lotes/` nem na biblioteca.
- **Desinstalar nunca apaga a pasta do Soulcrate**. O desinstalador só pergunta (padrão: manter) se remove as preferências e os logs do app.

Mais detalhes em [`docs/distribuicao.md`](docs/distribuicao.md) (instalar, atualizar, desinstalar e publicar), [`app/README.md`](app/README.md) (desenvolvimento do app). As decisões de arquitetura estão em [`docs/adr/`](docs/adr/README.md).

## Uso no dia a dia

### Mapa rápido


| O quê                                    | Onde                                                                        |
| ---------------------------------------- | --------------------------------------------------------------------------- |
| Soulbeet (busca + download individual)   | [http://localhost:9765](http://localhost:9765) (login do Navidrome)         |
| slskd (transferências, buscas, usuários) | [http://localhost:5030](http://localhost:5030) (`SLSKD_WEB_USER` do `.env`) |
| Navidrome (ouvir a biblioteca)           | [http://localhost:4533](http://localhost:4533)                              |
| **Biblioteca final**                     | `music/<Gênero>/<Artista>/<Título>.flac/.mp3`                               |
| Downloads em andamento / prontos         | `incomplete/` / `downloads/` (o beets esvazia a `downloads/`)               |
| Relatórios do lote                       | `lotes/` (ou a tela **Histórico** do app)                                   |
| Configuração do beets                    | `soulbeet/config/config.yaml`                                               |



| Script             | No app                    | Para quê                                                                                    |
| ------------------ | ------------------------- | ------------------------------------------------------------------------------------------- |
| `subir.bat`        | Início → **Ligar**        | Liga tudo (e reconstrói a imagem do Soulbeet se o `Dockerfile` mudou). Abre as 3 interfaces |
| `parar.bat`        | Início → **Desligar**     | Desliga tudo (`docker compose down`). A biblioteca não é afetada                            |
| `status.bat`       | **Serviços**              | Contêineres, plugins, pastas compartilhadas e últimas linhas do log do beets                |
| `baixar-lista.bat` | **Baixar lista**          | [Download em lote](#download-em-lote)                                                       |


### Rotina: ligar, usar, desligar

1. Abra o **Docker Desktop** e espere ele ficar verde (o app abre para você).
2. Rode o `subir.bat` ou use **Ligar** no app. Se nada mudou, sobe em segundos.
3. Baixe faixas pelo [Soulbeet](#baixar-uma-faixa-pelo-soulbeet) ou por [lista](#download-em-lote).
4. Abra o Rekordbox e importe de novo a pasta `Soulcrate` de *rekordbox xml* para trazer as faixas e as playlists novas ([Rekordbox e pendrive](#rekordbox-e-pendrive)).
5. Quando terminar, rode o `parar.bat` (ou **Desligar** no app), ou só feche o Docker Desktop.

Os contêineres têm `restart: unless-stopped`: se o Docker Desktop abrir com o Windows, a stack volta sozinha.

> [!TIP]
> Enquanto a stack está no ar, o slskd compartilha a sua `music` na rede Soulseek. Isso é bom: usuários que não compartilham são despriorizados ou banidos. Deixar ligado por mais tempo ajuda a sua "reputação" na rede.

### Baixar uma faixa pelo Soulbeet

1. Em [http://localhost:9765](http://localhost:9765), busque por **artista + título**.
2. Escolha o resultado e a pasta `/music`.
3. Acompanhe a transferência em [http://localhost:5030](http://localhost:5030) → **Downloads**.
4. Ao terminar, o Soulbeet chama o beets, e a faixa vai para `music/<Gênero>/<Artista>/` com tags, BPM, tom e capa.

Use o Soulbeet para faixas avulsas ou quando quiser escolher o arquivo na mão. Para mais de 3 ou 4 faixas, o lote é mais rápido.

## Download em lote

O `baixar-lista.bat` lê uma lista de faixas, busca cada uma no slskd, escolhe o melhor arquivo, baixa em paralelo e importa no beets. No app, a tela **Baixar lista** roda o mesmo motor, com editor, opções e painel ao vivo; o que está abaixo vale para os dois.

O motor do lote é o `baixar-lista.mjs`, escrito em TypeScript ([ADR 0009](docs/adr/0009-motor-do-lote-em-typescript.md)). O `.bat` o roda com o próprio app, se instalado, ou com o Node.js 24 ou mais novo; sem nenhum dos dois, usa o script `baixar-lista.ps1`, que continua na pasta com as mesmas opções e os mesmos arquivos. No app, se o motor novo der problema, troque em **Configurações → Aplicativo → Motor do download em lote** (Modo Dev).

### Escrevendo a lista

Formato: `Artista - Título (Mix)`, uma faixa por linha.

O separador é **espaço-hífen-espaço**.

```text
# Comentários começam com #. Linhas em branco são ignoradas.

# Sem mix: vale o card "Versão da faixa" (no app: Extended, depois Original, Club, VIP e sem versão no nome)
Azyr - No Escape

# "Original Mix" pede o original (com ou sem o nome no arquivo)
Creeds - Push Up (Original Mix)

# Duração no fim (opcional): o arquivo precisa ter essa duração, com folga de 5 s
Creeds - Push Up (Extended Mix) 6:58

# Remix específico: o nome do remixer vai DENTRO do parêntese
RIOT CODE - Direct It To The Roof (Azyr Remix)
MICH, Teletech - C4 Explosive (Azyr Full Throttle Remix)

# Vários artistas: o PRIMEIRO é o que precisa estar no arquivo
Azyr & Charlie Sparks - Power

# Sufixos como (UK) no artista são ignorados na busca
Paul Clark (UK) - Ruach (Azyr Remix)

# Artista = remixer (comum em listas tiradas do perfil do remixer no Spotify):
# o script entende que o artista ORIGINAL é desconhecido e aceita qualquer um
Novah - Bye Bye (NOVAH Remix)          # acha "Luciid - Bye Bye (NOVAH Remix)"
Cloudy - Yeah (Cloudy Remix)
```

**Dicas para acertar mais:**

- **Ordem do artista:** o primeiro artista da linha precisa aparecer no arquivo ou na pasta. Em colaborações, ponha primeiro o nome mais forte (`Azyr & Charlie Sparks` acha `Charlie Sparks (UK), Azyr - Power`).
- **Título exato:** palavras a mais no título do arquivo fazem ele ser recusado. Por isso "Azyr - Power" não aceita "Northern Power". Se o título oficial tem uma palavra, escreva-a.
- **Grafia:** acentos, maiúsculas e letras como `ø`/`æ`/`ß` não importam (`Byørn` também acha `BYORN`). Erros pequenos de digitação são tolerados (`Abaddon` acha `Abbadon`). Censura ("Mxther Fxcker") importa: escreva como a faixa costuma aparecer nos arquivos.
- **Confira os títulos:** listas montadas de memória ou por IA costumam ter títulos que não existem. O script confere cada título no MusicBrainz antes de buscar, e quando uma faixa não vem o diagnóstico mostra **os títulos daquele artista que existem no Soulseek** ([Faixas que não vieram](#faixas-que-não-vieram)).
- **Versões:** remix, edit, rework, bootleg, dub, VIP, live, acapella, instrumental, radio, mashup, cover, sped/slowed etc. só entram se a palavra estiver na sua linha. Nas linhas sem mix, quais versões da própria faixa entram (Extended, Original, Club, VIP, sem versão no nome, Radio Edit) e em que ordem você escolhe no card **Versão da faixa** ([Versão da faixa](#versão-da-faixa)).
- **Duração:** com uma duração no fim da linha (`Título 6:58`), só entra o arquivo com essa duração, com folga de 5 s (ou 2% em faixas longas). É o jeito mais preciso de garantir a versão certa: a Radio Edit de 3:10 não passa por uma Extended de 6:58.

**Colando de outros lugares:** o script limpa sozinho a numeração (`01.`, `1)`, `-` , `*` ) e o traço longo (`–` e `—` viram `-`). A duração no fim (`3:45`) sai da linha e passa a ser conferida no arquivo (veja **Duração** acima). Dá para colar tracklist do 1001Tracklists, Beatport ou YouTube quase direto.

**Playlist de streaming no app:** em *Baixar lista → Importar playlist*, escolha Spotify, Apple Music, YouTube Music ou Deezer e cole o link de uma playlist **pública**. O app revisa as faixas e cria a `.txt`; *Atualizar da playlist* traz depois só as faixas novas. Pelo link, o Spotify entrega no máximo 100 faixas: para playlists maiores, use o CSV abaixo.

**Playlist do Spotify:** exporte em CSV (pelo [Exportify](https://exportify.app) ou TuneMyMusic, por exemplo) e use o `.csv` no lugar do `.txt`. Ele lê as colunas *Track Name* e *Artist Name(s)*, e o "Título - X Remix" do Spotify vira "Título (X Remix)". A coluna *Duration (ms)*, quando existe, vira a duração de cada faixa.

### Rodando

- **Dois cliques** em `baixar-lista.bat` → usa a `lista.txt`.
- **Arrastar** um `.txt`/`.csv` em cima do `baixar-lista.bat` → usa esse arquivo.
- **Com opções**, abra um terminal na pasta e rode:
  ```bat
  baixar-lista.bat minhas.txt -Paralelo 8 -AceitarAacAiff
  ```
- **No app:** tela **Baixar lista** → escolha ou cole a lista → **Ajustes** → iniciar.
- **Linux/macOS:** `node ./baixar-lista.mjs -Lista lista.txt` (Node.js 24 ou mais novo) ou `pwsh ./baixar-lista.ps1 -Lista lista.txt`.
- **Pelo script PowerShell**, se o motor novo der problema no Windows: `powershell -ExecutionPolicy Bypass -File baixar-lista.ps1 -Lista lista.txt`.

O Docker precisa estar no ar (o `.bat` avisa se não estiver). Pode **fechar a janela no meio**: ao rodar de novo a mesma lista, ele continua de onde parou. Downloads já enfileirados no slskd continuam por lá. Enquanto roda, o PC não entra em suspensão.

A **mesma lista não roda duas vezes ao mesmo tempo**: se você abrir o `baixar-lista.bat` com uma lista que já está rodando em outra janela, ele avisa e sai. Listas diferentes podem rodar juntas (mas dividem o limite de buscas do Soulseek). Se a janela foi fechada à força, a trava é ignorada na próxima vez.

**Instalar ou desinstalar o app durante um lote encerra o lote**, porque o motor roda dentro do app. O instalador avisa antes; os relatórios daquela execução se perdem, e a lista continua de onde parou na próxima vez. A atualização automática espera o lote terminar.

**O que acontece, em ordem:**

1. Lê a lista, limpa as linhas e remove repetidas.
2. Consulta a biblioteca do beets e marca o que **já existe** como "ja na biblioteca".
3. Consulta `lotes/estado-<lista>.tsv` e pula o que **já foi feito** em execuções anteriores.
4. Confere os títulos no catálogo do **MusicBrainz** ([detalhes](#conferência-no-catálogo-musicbrainz)).
5. Busca no Soulseek (2 buscas ao mesmo tempo, no máximo 30 a cada 220 s) e baixa (5 downloads ao mesmo tempo).
6. Importa no beets em **lotes de 10**, em segundo plano, sem parar os downloads.
7. Mostra o resumo e grava os relatórios em `lotes/`.

## Rekordbox e pendrive

O Rekordbox não tem pasta monitorada: ele não enxerga sozinho as faixas que chegam depois. O app resolve isso com as **playlists do Soulcrate**: um arquivo no formato oficial *rekordbox xml* com a pasta `Soulcrate`, que organiza `Gêneros` do jeito escolhido em **Suas músicas → Organizar → No Rekordbox**, independente das pastas do disco (só por gênero: uma playlist por gênero; por gênero e artista: uma pasta por gênero, com a playlist `Todas` e uma playlist por artista, tirado da pasta do artista ou, com o disco só por gênero, do começo do nome do arquivo) e tem uma playlist por lista baixada (`Listas`, na ordem da lista). O app não mexe no banco do Rekordbox, então pode deixar o Rekordbox aberto. A decisão está no [ADR 0004](docs/adr/0004-playlists-no-rekordbox-pelo-rekordbox-xml.md).

**Configuração (uma vez):**

1. No app, em **Biblioteca → Rekordbox**, clique em **Criar as playlists**. O arquivo fica em `rekordbox\soulcrate.xml`, na pasta do Soulcrate (o cartão mostra o caminho, com **Copiar**). Daí em diante, ele se atualiza sozinho ao fim de cada download e de cada tarefa de **Cuidar da biblioteca**.
2. No Rekordbox, em **Preferências → Avançado → Banco de dados → rekordbox xml → Imported Library** (*Preferences → Advanced → Database → rekordbox xml → Imported Library*), escolha esse arquivo. Se *rekordbox xml* não aparecer na árvore à esquerda, ligue em **Preferências → Exibição → Layout → Media Browser** (*Preferences → View → Layout → Media Browser*).
3. Em **Preferências → Análise**, desative a **detecção de tom** se quiser manter o tom do keyfinder (gravado na tag padrão `TKEY`). Deixe o **beatgrid** ativo: o BPM é gravado como número inteiro.

**Depois de cada lote:**

1. Na árvore do Rekordbox, em *rekordbox xml*, clique em atualizar. Depois, clique com o botão direito na pasta `Soulcrate` e escolha **Importar playlist** (*Import Playlist*). As faixas novas entram na Coleção junto com as playlists.
2. Analise as faixas novas no Rekordbox (beatgrid e waveform).
3. Faça hot cues e memory cues.
4. Exporte a pasta `Soulcrate` (ou as playlists que quiser) para o pendrive, como de costume.

Reorganizar as pastas (por exemplo, depois de trocar a organização) muda o lugar dos arquivos: as faixas que já estão na Coleção do Rekordbox aparecem como não encontradas até você apontar o lugar novo delas no Rekordbox.

Prefere montar as suas playlists à mão? Importe só as faixas em **Arquivo → Importar → Importar pasta** (*File → Import → Import Folder*), escolhendo a pasta `music` (ou a de `MUSIC_DIR`), e repita depois de cada lote.

**Formato:** FLAC toca no Rekordbox e nos XDJ/CDJ recentes (XDJ-XZ, XDJ-RX3, XDJ-AZ, CDJ-3000). Se for tocar num equipamento antigo, confirme o suporte a FLAC antes da gig ou mantenha AIFF ou MP3 320 dessas faixas (e rode com `-AceitarAacAiff` ou `-AceitarMp3320` para baixá-los).

## Solução de problemas

**Não consigo abrir o Navidrome (ou o Soulbeet, ou o slskd) de outro aparelho**

Por padrão, as interfaces só abrem no próprio PC. Ponha `BIND_ADDR=0.0.0.0` no `.env` e rode o `subir.bat`. Se ainda não abrir, permita o acesso no Windows Firewall para redes privadas.

**O `subir.bat` não sobe e abre o `.env` (ou o `slskd.yml`)**

A configuração tem um erro, descrito na linha `[!]` logo acima. As regras e o que fazer em cada caso estão em [`docs/validacao-configuracao.md`](docs/validacao-configuracao.md). Linhas `[aviso]` não impedem de subir.

**"Esta lista ja esta sendo baixada por outro processo"**

A mesma lista já está rodando em outra janela. Espere terminar, ou feche aquela janela e rode de novo.

**O Soulbeet não conecta no slskd**

Use `http://slskd:5030`, não `localhost`. Confira se a API key em **Settings** é idêntica à de `slskd/slskd.yml` e se o slskd está de pé (`status.bat`).

**O download termina, mas a faixa não aparece em** `music/`

Veja `soulbeet/data/beets-import.log` e `lotes/beets-*.log`. Confirme que `DOWNLOADS_DIR` é o mesmo nos dois serviços (o `docker-compose.yml` já garante isso).

`error loading plugin mbtwopass` **ou erro no** `lastgenre`

- `mbtwopass`: o `pluginpath` do `config.yaml` precisa incluir `/opt/beets-plugins`. Não remova essa linha.
- `lastgenre: ... No package metadata ... httpx2/httpcore2`: pacotes da imagem base sem metadados. O `fix-metadata.py` corrige isso no build: rode o `subir.bat` para reconstruir a imagem e procure `lastgenre ok` no log.

`Bandcamp ... Permission denied: 'response.json'`

O beets estava rodando numa pasta sem permissão de escrita. O download em lote já roda o beets com `-w /data`. Se aparecer em importações pelo Soulbeet, confira as permissões de `soulbeet/data/` (`PUID`/`PGID` no `.env`).

**Todas as faixas entram "as-is" / faixa com tags ruins**

Significa que o MusicBrainz/Bandcamp não tinha a faixa. Ela é importada com as tags originais do arquivo, mas ainda recebe BPM, tom e capa. É comum em hard techno, promos e edits. Corrija as tags no Rekordbox ou com `BEET modify`.

**O download em lote diz "Nao consegui falar com o slskd"**

A stack está no ar (`subir.bat`)? A API key está em `SLSKD_API_KEY_SOULBEET` no `.env` e é idêntica à de `slskd/slskd.yml`? O `cidr` da chave aceita redes privadas, que incluem o Docker Desktop.

**Muitas faixas "nao encontrada" no download em lote**

Abra o `lotes/diagnostico-<data>.txt` (veja [Faixas que não vieram](#faixas-que-não-vieram)):

- **"talvez seja" / título que não aparece no catálogo**: a linha provavelmente está errada; corrija com o título real.
- **"existe, mas so em formato/qualidade recusados"**: rode as não baixadas com `-AceitarAacAiff -AceitarMp3320 -AceitarMp3Menor`.
- **muitas faixas seguidas com 0 respostas**: ou o título não existe/ninguém compartilha, ou o servidor do Soulseek bloqueou as buscas. O script faz uma busca de teste para saber qual dos dois e só pausa no bloqueio; se continuar, use `-BuscasPorJanela 20`.
- **muitas** `nao encontrada` **mesmo com centenas de respostas**: veja `lotes/catalogo-<data>.txt`. Se a faixa aparece como `NAO EXISTE`, o título da lista provavelmente está errado.

Para tentar de novo: `baixar-lista.bat lotes\nao-baixadas-<data>.txt -Retentar`.

**Baixou a faixa errada (título parecido)**

Apague com `BEET remove -d "title:..."` (confira antes com `BEET ls`) e rode a linha de novo numa **lista nova**: a lista antiga já a marca como feita (ou use `-Retentar -NaoPularExistentes`).

**O Windows bloqueia o instalador do app ("O Windows protegeu seu computador")**

O instalador não é assinado. Veja o aviso em [Instalação pelo app](#instalação-pelo-app-windows): **Mais informações → Executar assim mesmo**, só se o arquivo é seu ou veio das Releases deste repositório.

**O app diz que o Docker Desktop está fechado ou não foi encontrado**

Abra o Docker Desktop (o botão do Início faz isso) e espere a engine ficar pronta, o que pode levar um minuto. Se ele não está instalado, o Início leva ao download. O app não instala o Docker.

**O app avisa da porta 2234 (Soulseek)**

Com a stack desligada, "em uso" significa que outro programa deste PC ocupa a porta: feche-o antes de ligar, ou o slskd não consegue escutar. Com a stack no ar, "nada atende" pede para reiniciar a stack e conferir se o Docker consegue publicar a porta. Já o redirecionamento no roteador o app não consegue confirmar: veja o item 3 da [Configuração inicial](#configuração-inicial).

**Preciso de ajuda e não sei o que enviar**

Em Configurações → Sobre (ou Ajuda → Gerar pacote de suporte), gere o pacote de suporte: um `.zip` com os logs e o estado dos contêineres, sem senhas nem chaves.

**Poucos resultados / downloads parados em** `Queued, Remotely`

O usuário tem fila enorme ou não tem slot livre. O script troca sozinho depois de 4 min (`-FilaMaxMin`); aumente `-Paralelo` para compensar. Redirecione a porta 2234/TCP no roteador e mantenha a pasta `music` compartilhada (o slskd já compartilha por padrão). Usuários que não compartilham costumam ser despriorizados ou banidos por outros.

---

## Como funciona

Uma stack Docker que junta três ferramentas open source, com um perfil de tagging pensado para DJs que tocam em Rekordbox / CDJ / XDJ:


| Serviço                                         | Função                                                                 | Porta  |
| ----------------------------------------------- | ---------------------------------------------------------------------- | ------ |
| [slskd](https://github.com/slskd/slskd)         | Cliente Soulseek (busca e download) com Web UI e API                   | `5030` |
| [Soulbeet](https://github.com/terry90/soulbeet) | Interface que busca no slskd e importa com o [beets](https://beets.io) | `9765` |
| [Navidrome](https://www.navidrome.org)          | Player web / servidor Subsonic. O login do Soulbeet usa as contas dele | `4533` |


```mermaid
flowchart LR
    L[lista.txt / .csv] -->|baixar-lista.bat| S
    U[Soulbeet UI :9765] -->|busca e enfileira| S[slskd :5030]
    S <-->|rede Soulseek| P((outros usuários))
    S -->|arquivo pronto| D[(downloads/)]
    D -->|beets: BPM, tom, capa, tags| M[(music/Gênero/Artista/Título)]
    M --> N[Navidrome :4533]
    M --> R[Rekordbox → USB → CDJ/XDJ]
```



1. O slskd baixa de outros usuários do Soulseek para `downloads/`. Os arquivos parciais ficam em `incomplete/`, então o beets nunca vê um arquivo pela metade.
2. O beets, dentro do contêiner do Soulbeet, identifica a faixa, grava as tags e move o arquivo para `music/`.
3. O Navidrome e o Rekordbox leem `music/`.

> [!IMPORTANT]
> `downloads/` e `music/` são montados **no mesmo caminho** (`/downloads` e `/music`) no slskd e no Soulbeet. É isso que permite ao beets achar o arquivo que o slskd informou. Não mude um sem mudar o outro.

## O que acontece com cada faixa (beets)

Vale para as faixas do Soulbeet e do lote:

1. **Identificação:** procura a faixa no MusicBrainz e no Bandcamp. Se não achar, entra **"as-is"**, com as tags do próprio arquivo. Isso é comum em hard techno, promos e edits, e não é erro.
2. **Título preservado:** o `keepmix` garante que "(Original Mix)", "(Extended Mix)" etc. não se percam no autotag.
3. **BPM** (autobpm): calculado se o arquivo não tiver. É gravado como inteiro, com referência de 125 BPM.
4. **Tom** (keyfinder): calculado se o arquivo não tiver. Vai na tag `TKEY` / `initial_key`.
5. **Gênero** (lastgenre): só se o arquivo não tiver gênero.
6. **Capa:** busca uma capa de pelo menos 500 px e embute uma versão de 600 px. Se o arquivo já tem capa, ela é mantida.
7. **Limpeza:** remove tags-lixo e grava em **ID3v2.3**.
8. **Move** para `music/<Gênero>/<Artista>/<Título>.<ext>` (ou com a pasta de subgênero, se você ligou; o plugin `pastas` escolhe os nomes; as tags não mudam):
  - **Gênero:** sempre um nome da lista fechada: a tag é traduzida, e o texto que não está na lista não cria pasta. `Hard Dance / Hardcore / Neo Rave` e `Hard Dance;Hardcore` vão para `Hard Dance`; `Techno (Peak Time / Driving)` para `Techno`; `psytrance` e `Psy Trance` para `Psy-Trance`; `Schranz` para `Hard Techno`. Veja [O gênero de cada música](#o-gênero-de-cada-música);
  - **Subgênero** (opcional, desligado por padrão): a pasta depois do gênero, como `Techno/Peak Time`. Veja a próxima seção;
  - **Artista:** o primeiro da faixa. `KUKO, 9inebro, NEUF` e `KUKO feat. NEUF` vão para `KUKO`. O `&` não separa: `Above & Beyond` continua inteiro;
  - sem gênero na lista (ou com o nome de um site no lugar dele, como `djsoundtop.com`), a pasta é `_Sem Genero`;
  - caracteres proibidos em pendrive (`/ \ : * ? " < > |`) são trocados ou removidos;
  - se a faixa já está na biblioteca, ela é **pulada** (não duplica).

O Navidrome reescaneia a `music` a cada 15 min.

### Como as pastas são organizadas

Em **Suas músicas → Organizar** você monta a organização por **níveis**, separadamente para **No disco** e **No Rekordbox**: o **Gênero** vem sempre primeiro, e você liga ou desliga o **Subgênero** e o **Artista** (a ordem é fixa: `Gênero / Subgênero / Artista`). Um exemplo ao vivo mostra o resultado, como `Techno / Peak Time / Azyr / No Escape` no disco e `Gêneros › Techno › Peak Time › Azyr` no Rekordbox. A escolha fica em `soulbeet/data/pastas.json` (chaves `disco`, `rekordbox` e `subgenero`, esta com um valor ligado/desligado para cada destino), porque o Soulbeet importa sem o app. Um `pastas.json` antigo continua valendo.

**O subgênero vem desligado**: quem atualiza não vê o nível aparecer. Ao ligá-lo, a faixa com subgênero conhecido ganha a pasta (ou a playlist) dele, e a que não tem fica **direto na pasta do gênero**. Se ligar sem a conta do Beatport, o cartão mostra **Conectar conta** ou **Continuar sem conta**.

### O gênero de cada música

Só uma **lista fechada** cria pasta: todos os gêneros e subgêneros do Beatport e alguns acréscimos (Schranz, Industrial e Acid em Hard Techno, Bounce em Techno, Hardcore em Hard Dance, Jazz e Brazilian Music). Ela está em `soulbeet/beets-plugins/beatport-generos.json`, com as traduções dos textos comuns. O gênero e o subgênero de cada faixa saem da primeira fonte que responder:

1. a **sua escolha** para a música;
2. a **sua escolha** para o artista;
3. o **Beatport**, se você conectou a conta e a faixa foi achada;
4. a **tag** do arquivo, traduzida para a lista (`Bouncy` vira Techno / Bounce, `Electronic, Techno` vira Techno);
5. nenhuma: `_Sem Genero`.

A tabela de **Suas músicas** mostra o gênero, o subgênero e a **origem** de cada faixa, e filtra por ela.

**Para escolher você mesmo**, marque as músicas (ou use **Marcar a pasta…** e **Marcar tudo de…**) e clique em **Escolher gênero**. Se todas são do mesmo artista, dá para **valer para tudo dele, inclusive os próximos downloads**; essas regras aparecem em **Organizar**, com **Remover**. **Voltar ao automático** desfaz a escolha. Escolher não move arquivo nenhum.

**Para arrumar as pastas**, **Reorganizar as pastas** (em Cuidar) e **Classificar a biblioteca** (em Organizar) abrem o mesmo passo a passo:

1. **Classificar** recalcula todas as músicas. Com a conta, consulta o Beatport só para as que ele ainda não respondeu (cerca de 2 s por faixa); pode ser interrompido e retomado.
2. **Revisar**: cada arquivo que mudaria de pasta, de onde para onde, com a origem do gênero e um botão **Corrigir**.
3. **Confirmar**: só então os arquivos se movem. Cancelar deixa tudo onde está.

O resultado fica no banco do beets, **nunca na tag do arquivo**: o Rekordbox continua lendo as tags originais. As playlists do Rekordbox usam essa classificação, então podem ter o subgênero mesmo com o disco sem ele. As regras por artista ficam em `soulbeet/data/generos-por-artista.json`. Sem a conta do Beatport as tags dizem pouco sobre subgênero, e mesmo com ela o Beatport só o traz para cerca de 1 em cada 4 faixas.

> [!NOTE]
> **Atualizando da stack 1.5.0 ou anterior?** Gêneros fora da lista perdem a pasta própria, e `_Sem Subgenero` deixa de existir. Nada muda sozinho no disco para o que já está na biblioteca: use **Reorganizar as pastas** e confira a revisão antes de confirmar.

### Conta Beatport (opcional)

Em **Configurações → Conta Beatport** você pode informar usuário e senha do Beatport, só para o Soulcrate descobrir o gênero e o subgênero das faixas. É opcional: sem ela tudo funciona, com as suas escolhas e as tags.

- **O que sai do seu computador:** o artista e o título de cada faixa, ligados à sua conta do Beatport. Nada mais, e nada é enviado sem a conta.
- **O acesso não é oficial.** O Beatport não oferece API pública para isso; o Soulcrate usa o mesmo caminho que o site usa para você entrar. Pode parar de funcionar a qualquer momento (o Soulcrate usa as tags, e nada se perde). Use por sua conta e risco. Os detalhes técnicos estão em [`docs/apis-da-stack.md`](docs/apis-da-stack.md#beatport-subgênero-pela-conta-do-usuário).
- **Onde a senha fica:** só no `.env` (`BEATPORT_USERNAME` e `BEATPORT_PASSWORD`), como a da conta do Soulseek, e o login guardado em `soulbeet/data/beatport-token.json`. Nada disso vai para os logs nem para o pacote de suporte.
- **Salvar reinicia o Soulbeet** para ele enxergar a conta. **Testar login** confere o login e faz uma busca; **Desconectar** apaga o usuário, a senha e o login guardado. As respostas já recebidas ficam guardadas, mas deixam de valer enquanto não houver conta: ao classificar de novo, valem as suas escolhas e as tags.

## Personalização

Tudo o que o beets faz está em `[soulbeet/config/config.yaml](soulbeet/config/config.yaml)`. Os pontos mais comuns:


| Quero...                                     | Altere                                                     |
| -------------------------------------------- | ---------------------------------------------------------- |
| Outra estrutura de pastas                    | `paths:` (ex.: `'$genero_pasta/$artist - $title'`); gênero, subgênero e artista se escolhem no app |
| Levar outro texto de gênero para uma pasta, até fora da lista | `pastas.apelidos` (ex.: `'Trilha Sonora': 'Trilhas'`)     |
| Sobrescrever o BPM/tom que já vem no arquivo | `autobpm.force` / `keyfinder.overwrite`                    |
| Outro gênero de referência para o BPM        | `autobpm.beat_track_kwargs.start_bpm` (125 = house/techno) |
| Capa maior/menor                             | `embedart.maxwidth`                                        |
| Não buscar no Bandcamp                       | Remova `bandcamp` de `plugins:`                            |


> [!NOTE]
> Mantenha `/opt/beets-plugins` em `pluginpath` e `musicbrainz`/`mbtwopass` em `plugins`: o Soulbeet depende deles.

Depois de editar o `config.yaml`, basta reiniciar: `docker compose restart soulbeet`. Mudanças no `Dockerfile` exigem rebuild (`subir.bat`). Depois de mudar `paths:` ou `pastas:`, use **Suas músicas → Cuidar da biblioteca → Reorganizar as pastas** no app (ou `BEET move`) para reorganizar o que já está na biblioteca.

## Estrutura do projeto

O repositório guarda o código. A instalação em uso fica em `%USERPROFILE%\Soulcrate` (ou na pasta que você escolher no assistente do app), e a biblioteca fica no mesmo disco, fora das duas pastas. Dentro dos contêineres os caminhos continuam `/music`, `/downloads` e `/incomplete`. Quem usa o app não precisa clonar o repositório: o instalador traz os arquivos da stack e o assistente os copia para a pasta da instalação.

```text
soulcrate/                      # repositório (código)
├── docker-compose.yml          # os 3 serviços e os volumes compartilhados
├── .env.example                # modelo de configuração (copie para .env)
├── VERSION                     # versão da stack (CHANGELOG.md tem o histórico)
├── CHANGELOG.md / CONTRIBUTING.md / LICENSE
├── subir.bat / parar.bat       # sobe / derruba a stack
├── validar-config.ps1          # confere o .env e o slskd.yml (usado pelo subir.bat)
├── status.bat                  # saúde dos contêineres e plugins
├── baixar-lista.bat            # download em lote
├── baixar-lista.mjs            # motor do lote (gerado de app/src/motor)
├── baixar-lista.ps1 / .lib.ps1 # motor anterior, em PowerShell (a volta)
├── lista.exemplo.txt           # modelo da lista (copiado para lista.txt na 1ª vez)
├── slskd/slskd.example.yml     # modelo (o slskd.yml fica na instalação)
├── soulbeet/
│   ├── Dockerfile              # soulbeet:full + keyfinder + autobpm + beetcamp
│   ├── fix-metadata.py         # corrige metadados de pacotes da imagem base (lastgenre)
│   ├── config/config.yaml      # configuração do beets (perfil DJ)
│   └── beets-plugins/          # keepmix.py (título com o mix) e pastas.py (nome das pastas)
├── docs/                       # distribuição, roteiro de teste manual, protocolo do lote, validação da configuração,
│   │                           #   rotas do Navidrome e do Soulbeet, ADRs e img/ (as capturas de tela do README)
├── tests/                      # testes (Pester) e o slskd falso usado por eles
├── .github/                    # workflows (CI e release do instalador) e modelos de issue
└── app/                        # app desktop (Electron, React, TypeScript), versão 1.4.0
    ├── src/main/               # processo principal: entrada, IPC, janela, bandeja e menu
    │   ├── services/           #   um serviço por assunto (Docker, lote, biblioteca, configuração, atualização…)
    │   ├── infra/              #   peças sem regra de negócio: processos, parsers do Docker, segredos, log, .zip
    │   └── dubles/             #   dublês só para desenvolvimento e testes (Docker, playlists, atualizador)
    ├── src/preload/            # a API mínima e tipada que a interface enxerga
    ├── src/renderer/           # a interface: paginas/ (telas por fluxo), components/ e lib/ (hooks e estado)
    ├── src/shared/             # contrato do IPC, mensagens em português, tipos do protocolo do lote
    ├── resources/              # ícones do app e da bandeja, modelo do instalador
    └── tests/                  # espelha o src/: main/ (e main/infra/), shared/, renderer/; mais e2e/ (Playwright),
                                #   capturas/ (README), dubles/ (Docker falso) e fixtures/

%USERPROFILE%\Soulcrate/        # instalação (configuração, segredos e bancos)
├── .env                        # inclui DOWNLOADS_DIR, INCOMPLETE_DIR e MUSIC_DIR
├── lista.txt                   # sua lista de faixas
├── lotes/                      # relatórios do download em lote
├── slskd/                      # slskd.yml, banco e logs
├── navidrome/                  # banco e cache do Navidrome
├── soulbeet/data/              # banco do Soulbeet
└── .soulcrate/                 # só com o app: manifesto dos arquivos da stack que ele instalou

%APPDATA%\Soulcrate/            # só com o app: preferências (settings.json) e logs (logs\main.log)

C:/DJ/                          # biblioteca, no mesmo disco da instalação
├── Musics/                     # MUSIC_DIR
├── Downloads/                  # DOWNLOADS_DIR
└── Incomplete/                 # INCOMPLETE_DIR
```

Para desenvolver ou rodar os testes, veja o [`CONTRIBUTING.md`](CONTRIBUTING.md) e o [`app/README.md`](app/README.md).

---

## Download em lote a fundo

Esta parte detalha o que o `baixar-lista.ps1` faz por baixo do `baixar-lista.bat`: a ordem das buscas, os filtros de cada arquivo, como ler a tela, os relatórios, o diagnóstico das faixas que não vieram e todas as opções. Para o uso básico, veja [Download em lote](#download-em-lote).

### Como o script escolhe o arquivo

#### Ordem das buscas

Para cada faixa, o script percorre estas buscas e para na primeira que der um arquivo aproveitável:

1. **Só o nome do artista**, quando ele tem **2 ou mais faixas na lista**. Essa busca maior traz o catálogo do artista e serve para todas as faixas dele de uma vez.
2. `Artista Título Mix`
3. `Artista Título`
4. A mesma busca sem acentos e letras especiais, só se a linha tiver alguma (`Byørn 2 LOUD` → `byorn 2 loud`).
5. Só o nome do artista, quando ele tem uma faixa só na lista (como último recurso).
6. `Título Mix` sem o artista, só quando você pediu um remix.
7. **Só o título**, sem o artista (quando o título tem 6+ letras): pega a faixa quando o artista está escrito diferente na pasta (`Vegas (BR)`, `VEGAS`) ou quando o nome do artista é comum demais (`Vegas`, `Invasion`). O arquivo ainda precisa ter o artista no caminho.
8. Se o catálogo corrigiu o título, as buscas com o **título original da lista** vêm por último, e todas as respostas são conferidas com os dois títulos.

Se a linha for do tipo "artista = remixer" (`Novah - Bye Bye (NOVAH Remix)`), a primeira busca pela faixa é `Bye Bye NOVAH Remix`, sem exigir o artista original.

A busca pelo artista é feita **uma vez por artista** e reaproveitada pelas outras faixas dele. Desative com `-SemBuscaArtista`.

Se a busca do artista veio **completa** (menos de ~270 respostas, ou seja, não bateu no limite do Soulseek), as buscas `Artista Título...` dessa faixa são **puladas**: o Soulseek só devolveria um pedaço do que já veio. Artistas com muitos arquivos (~300 respostas, cortadas) continuam com a busca específica. A busca **não** conta como completa quando voltou com **0 respostas** ou quando algum usuário mandou 100+ arquivos (os clientes cortam a lista que devolvem, e a faixa pedida pode ter ficado de fora).

#### Como cada busca é lida

O slskd só grava as respostas de uma busca **quando ela termina**; enquanto está rodando, a lista de respostas vem vazia. Buscas amplas (só o nome do artista) continuariam recebendo respostas por minutos. Por isso, passado o tempo de cada busca (20 s; 30 s para a busca do artista; 12 s para a busca de teste), o script **para** a busca no slskd (o mesmo botão "parar" da interface), o que a conclui e mantém tudo o que já chegou, e só então lê as respostas. Busca ainda esperando na fila do próprio slskd não conta tempo.

#### Conferência no catálogo (MusicBrainz)

Antes de buscar no Soulseek, o script consulta a API pública do MusicBrainz (sem conta nem chave) e compara cada título com as faixas do artista:


| Resultado        | O que acontece                                                                                                                                                                                                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OK`             | Segue normal                                                                                                                                                                                                                                                                              |
| `CORRIGIDO`      | Grafia diferente (`Tataku` → `Tatakai`, `Abaddon` → `Abbadon`) ou título incompleto que só bate com **um** título do artista (`Vengeance` → `Vengeance Of The Masked`). A busca usa o título corrigido e, se não achar, o original; o relatório e o estado continuam com a linha original |
| `NAO EXISTE`     | O artista está no MusicBrainz, mas esse título não. Quase sempre é título errado na lista. A faixa vai para o **fim da fila** (com `-PularForaDoCatalogo`, nem é buscada) e o relatório mostra os títulos parecidos                                                                       |
| `NAO CONFIRMADO` | O nome do artista é comum (vários artistas com o mesmo nome: `Vegas`, `Vermont`, `Invasion`) e o catálogo veio cortado em 300 gravações. Não dá para afirmar que o título não existe: busca normal                                                                                        |
| `SEM DADOS`      | O artista não está no MusicBrainz (comum em edits/bootlegs do SoundCloud) ou a linha é do tipo "artista = remixer": busca normal                                                                                                                                                          |


O resultado fica em `lotes/catalogo-<data>.txt`, e o catálogo de cada artista fica guardado por 7 dias em `lotes/catalogo-mb/`. O MusicBrainz aceita no máximo 1 consulta por segundo, então a primeira conferência de uma lista com muitos artistas leva alguns minutos (até ~3 consultas por artista, mais 2 por título que não bate de primeira); as seguintes usam o cache. Se o MusicBrainz não responder, o script segue sem conferir. Desative com `-SemCatalogo`.

#### Limite de buscas (proteção contra bloqueio)

O servidor do Soulseek **bloqueia as buscas por 30 min** quando se busca demais (acima de ~34 buscas em 220 s). Durante o bloqueio, toda busca volta com 0 respostas. Para evitar isso, o script:

- faz no máximo **30 buscas a cada 220 s** (`-BuscasPorJanela`). Quando o limite é atingido, as buscas esperam; os downloads continuam;
- faz só **2 buscas ao mesmo tempo** (`-Buscas`). O slskd executa só 2 por vez, e as outras ficariam na fila dele, perdendo o tempo limite;
- se **6 buscas seguidas** voltarem sem nenhuma resposta (ou uma faixa terminar com 0 respostas em tudo), faz uma **busca de teste** com algo que sempre tem resposta (`daft punk`, ou a busca com mais respostas até ali). Se o teste responde, o servidor está ok: as buscas vazias eram títulos que ninguém compartilha, e **não há pausa**. Se o teste também volta vazio, é bloqueio: **pausa as buscas por 15 min** (`-PausaBloqueioMin`) e as faixas afetadas são buscadas de novo depois.

Com o limite, o lote fica mais lento (cerca de 8 buscas por minuto), mas não perde faixas por bloqueio. A busca por artista compensa: um artista com 8 faixas na lista custa 1 busca em vez de 8 ou mais.

#### Filtros de cada arquivo

Cada arquivo encontrado passa por estes filtros. O motivo de cada recusa aparece no diagnóstico ([Faixas que não vieram](#faixas-que-não-vieram)):


| Filtro                   | Regra                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tipo                     | Só áudio. Capas, `.lrc`, `.nfo`, vídeos etc. são ignorados sem aparecer no diagnóstico                                                                                                                                                                                                                                                                                                                                                      |
| Duração                  | Recusa arquivos com menos de 90 s (prévias)                                                                                                                                                                                                                                                                                                                                                                                                 |
| Título                   | Todas as palavras do título no nome do arquivo. Títulos curtos como "X" também são exigidos                                                                                                                                                                                                                                                                                                                                                 |
| Grafia                   | Tolera erros pequenos de digitação no título: 1 letra em palavras de 5–6 letras e 2 letras em palavras de 7+ (`Abaddon` acha `Abbadon`, `Cthulhu` acha `Cthulu`). A primeira letra precisa bater (`Power` **não** vira `Tower`). Desative com `-NaoTolerarGrafia`                                                                                                                                                                           |
| Título colado no artista | Se o título só aparece grudado no nome do artista e o arquivo tem outro trecho de título, é recusado. Ex.: `Kobosil - X` não aceita `05-kobosil_x_somewhen--hora` (lá o "x" é "Kobosil **x** Somewhen")                                                                                                                                                                                                                                     |
| Artista                  | O primeiro artista no nome do arquivo ou nas 2 pastas acima. "RIOTCODE" também vale para "RIOT CODE". Também vale o artista **dentro do parêntese junto com o mix pedido**: `Adrián Mills & Selecta - Orgasm (Klub Mix)` aceita `La Zowi - Orgasm (Adrián Mills & Selecta Klub Mix)`                                                                                                                                                        |
| Mix                      | Se você pediu um mix, o nome dele precisa estar no parêntese do arquivo. Isso evita pegar o remix invertido                                                                                                                                                                                                                                                                                                                                 |
| Palavras extras          | Proibidas no trecho do título; permitidas no trecho do artista (feat. etc.). Números e tons Camelot (`5A`, `12B`) são liberados (`Paranoia 5A 160`). Nomes estilo scene (`09-kobosil-while_the_stars`) e com colchetes (`[01][Vendex][Emotional_Khaos]`) são separados em trechos. Com `-TituloAproximado`, um título com palavras a mais é aceito **por último** (`Vendex - Vengeance` → `Vengeance Of The Masked`) e marcado no relatório |
| Outro artista            | Se o artista pedido só aparece na **pasta** e o nome do arquivo traz outro artista, é recusado. Ex.: pasta "Novah Curates Hard Dance", arquivo "Acid - Marie Vaunt"                                                                                                                                                                                                                                                                         |
| Versão                   | Remix/edit/radio... só se estiverem na sua linha. Nas linhas sem mix, com `-Versoes`, só as versões aceitas no card (Extended Mix, Original Mix, Club Mix, VIP Mix, sem versão no nome, Radio Edit), reconhecidas pelo parêntese ou pelo trecho depois de " - " (`(Extended)`, `- Extended Mix`)                                                                                                                                                     |
| Duração da versão        | Com `-Versoes`, a duração no fim da linha (ou a do CSV) precisa bater com a do arquivo, com folga de 5 s ou 2%. Com `-DuracaoMinima`, as linhas sem mix e sem duração recusam arquivos mais curtos. Arquivo sem duração informada passa (fica atrás dos que têm a duração conferida)                                                                                                                                                         |
| Formato (por último)     | **FLAC e WAV são sempre aceitos.** AIFF e AAC (256 kbps ou mais) só com `-AceitarAacAiff`; MP3 **320 kbps** só com `-AceitarMp3320`; MP3 256 ou VBR (V0, ~220–300 kbps) só com `-AceitarMp3Menor` (que já inclui o 320). Quando o usuário não informa o bitrate do MP3 ou do AAC, ele é estimado por tamanho ÷ duração                                                                                                                                                                                                                              |


A **versão** (nome e duração) e o **formato** são as duas regras obrigatórias: o arquivo precisa cumprir as duas. Elas são conferidas por último e **juntas**, sem parar na primeira que falha. Assim o diagnóstico diz "era a faixa certa, mas em AIFF", "era a faixa certa, mas Radio Edit" ou as duas coisas, em vez de esconder o arquivo certo atrás de um motivo genérico. Quando a faixa não vem, o diagnóstico diz qual regra impediu: a da versão, a do formato ou as duas ([ADR 0006](docs/adr/0006-versao-da-faixa-e-formato-como-regras-obrigatorias.md)).

#### Preferência entre os arquivos aprovados

1. Título exato antes de título aproximado (`-TituloAproximado`).
2. Com `-Versoes` (o app sempre manda): a **versão** na ordem do card, depois a duração conferida antes da não informada, depois o melhor formato. Uma Extended em MP3 320 ganha de uma Original em FLAC, se você aceitou MP3 320 e pôs a Extended na frente.
3. Sem `-Versoes` (como sempre foi): o melhor formato (FLAC > WAV > AIFF > MP3 320 > AAC > MP3 256/VBR; só entram os que você aceitou), depois Original, Extended ou Club Mix no nome (quando você não pediu um mix).
4. Um usuário com **slot livre**, depois **fila menor**, depois **velocidade maior**.

Usuários que travaram (fila longa, recusa, erro) **2 vezes ou mais** na execução vão para o fim da lista nas faixas seguintes; com 1 vez, perdem o desempate dentro do mesmo formato.

#### Troca de usuário e filas

São tentados no máximo 5 usuários diferentes (`-Tentativas`), um arquivo por usuário. A troca para o próximo acontece quando:

- o download dá erro, é recusado ou é cancelado;
- a faixa fica mais de **4 min** parada na fila do usuário (`-FilaMaxMin`). Se esse é o **último** usuário que tem a faixa, espera até **30 min** (`-FilaUltimoMin`);
- a transferência passa de **20 min** depois de começar (`-DownloadMaxMin`; o tempo na fila não conta).

Uma faixa **parada na fila de outro usuário** não ocupa vaga de download: enquanto ela espera, outras faixas começam a baixar (até 3× `-Paralelo` faixas entre baixando e na fila).

#### Compartilhamento

Ao iniciar, se o slskd estiver anunciando **0 arquivos compartilhados**, o script pede uma nova varredura de `music/`. O slskd lê a lista do compartilhamento de um cache e só reescaneia quando pedido; se o cache foi criado com `music/` vazia, ele continua em "0 arquivos" mesmo com a biblioteca cheia. Muitos usuários recusam (`Completed, Rejected`) ou deixam no fim da fila quem não compartilha nada.

### Lendo a tela

```text
  ?  buscando: Azyr - No Escape                         ← começou a busca
  ?  buscando so pelo artista: Vendex                    ← busca pelo artista (1 vez por artista)
  ~  Charlie Sparks - Tataku  ->  Charlie Sparks - Tatakai   ← título corrigido pelo catálogo
  ?  buscas sem resposta: conferindo se o servidor do Soulseek bloqueou (busca de teste: 'daft punk')...
     servidor respondendo normalmente ...  Sem pausa.              ← eram títulos que ninguém tem
  !! busca de teste tambem sem resposta: ... Pausando buscas por 15 min   ← bloqueio de verdade
  -> Azyr - No Escape  [FLAC de dare204, tentativa 1]  ← download enfileirado
     x Azyr - No Escape: dare204: Completed, Errored    ← falhou, vai tentar o próximo usuário
  OK BAIXADA: Azyr - No Escape                          ← arquivo pronto em downloads/
  [beets] importando lote de 10 faixa(s) em segundo plano...
  [beets] lote concluido: 10 faixa(s) importadas        ← já está em music/
  x  NAO ENCONTRADA: Azyr - When The Devil Meets Trance  (1 respostas, nenhuma compativel)
[16:16] 14/30 concluidas | buscando 1 | baixando 4 | aguardando 9 | beets 5 | ok 10 | nao achadas 2 | falhas 0 | faltam ~12 min
         limite de 30 buscas por 220 s atingido; aguardando           ← normal em listas grandes
```

A linha de progresso aparece a cada 30 s. "Aguardando" são faixas que ainda vão ser buscadas ou já têm candidato e esperam uma vaga de download.

**Status finais** (no resumo e no `resultado-*.txt`):


| Status                   | Significado                                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `importada`              | Baixada e organizada em `music/`                                                                                                                     |
| `baixada`                | Baixada, mas não importada (`-SemBeets`, ou o arquivo não foi localizado)                                                                            |
| `baixada (beets falhou)` | Está em `downloads/`, mas o beets deu erro. Veja `beets-*.log`                                                                                       |
| `ja na biblioteca`       | Já existia em `music/`, não baixou de novo                                                                                                           |
| `ja feita`               | Concluída numa execução anterior desta lista                                                                                                         |
| `nao encontrada`         | Nenhum arquivo passou nos filtros. Se o motivo for "existe, mas so em formato/qualidade recusados", a faixa está lá em AIFF/AAC, em MP3 ou em outro formato que você não aceitou |
| `falhou`                 | Havia candidatos, mas todos os usuários falharam                                                                                                     |


### Arquivos em `lotes/`


| Arquivo                   | Conteúdo                                                                                                                                                                                                         | Quando olhar                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `resultado-<data>.txt`    | Status, linha e caminho/motivo de cada faixa. `[busca pelo artista]` indica que ela veio da busca pelo artista; `[titulo aproximado: ...]`, que o título do arquivo não era idêntico ao da linha (confira esses) | Conferir o que veio                                             |
| `nao-baixadas-<data>.txt` | Só as linhas que faltaram                                                                                                                                                                                        | Rodar de novo ([Faixas que não vieram](#faixas-que-não-vieram)) |
| `diagnostico-<data>.txt`  | Para cada faixa não encontrada: as buscas feitas, a contagem de cada motivo, os 10 arquivos **mais parecidos**, sugestões de título ("talvez seja") e o catálogo do artista no Soulseek                          | Entender por que não achou                                      |
| `catalogo-<data>.txt`     | Resultado da conferência no MusicBrainz (`OK`, `CORRIGIDO`, `NAO EXISTE`...) com os títulos parecidos                                                                                                            | Corrigir títulos errados na lista                               |
| `catalogo-mb/`            | Cache do catálogo de cada artista (7 dias)                                                                                                                                                                       | —                                                               |
| `beets-<data>.log`        | Saída completa do beets, por lote                                                                                                                                                                                | Quando aparecer "beets falhou"                                  |
| `estado-<lista>.tsv`      | Memória do que já foi feito com aquela lista                                                                                                                                                                     | Apague para reprocessar a lista do zero                         |
| `estado-<lista>.lock`     | Existe só enquanto a lista está rodando: impede de rodar a mesma lista em duas janelas                                                                                                                           | —                                                               |
| `execucao-<data>.log`     | Tudo o que apareceu na tela                                                                                                                                                                                      | Quando o script parou com `ERRO`                                |
| `eventos-<data>.jsonl`    | Só quando o lote é iniciado por um programa (o app) com `-Eventos`: o andamento em formato de máquina                                                                                                            | —                                                               |


Esses arquivos podem ser apagados quando quiser (o `.lock`, só com o lote parado). O único que muda o comportamento é o `estado-*.tsv`.

### Faixas que não vieram

**1. Abra o** `diagnostico-<data>.txt` **mais recente.** Exemplo:

```text
### Vendex - Abaddon
    buscas: Vendex Abaddon | [artista] Vendex
    motivos: titulo diferente x3
    arquivos mais parecidos:
      titulo diferente                         f :: @@f\Hard\Vendex - Plague.flac
      ...
    talvez seja: Abbadon | Abbadon (Kyar Remix)
    catalogo de 'Vendex' no Soulseek (4 titulos, os mais compartilhados primeiro): Abbadon (3) | Emotional Khaos | Vengeance Of The Masked | ...

### Novah - ACID
    buscas: Novah ACID | [artista] Novah
    motivos: outro artista no nome: 'Marie Vaunt' x1; formato m4a x1
    arquivos mais parecidos:
      formato m4a                              e :: @@e\music\Novah\ACID\ACID.m4a
```

- **motivos**: quantos arquivos foram recusados por cada razão.
- **arquivos mais parecidos**: primeiro os que eram a faixa certa num formato recusado, depois os que tinham título e artista, depois só um dos dois. Arquivos sem nada a ver com a linha não aparecem.
- **talvez seja**: os títulos do catálogo mais parecidos com o da sua linha. É o atalho para corrigir a lista: troque o título e rode de novo.
- **catalogo de '...'**: o que existe do artista na rede, limpo (sem números de faixa, códigos e "Original Mix") e ordenado pelos mais compartilhados. O número entre parênteses é quantos usuários têm a faixa. Se o título da sua linha não está ali, ele provavelmente está errado ou a faixa não está compartilhada.

**2. Decida pelo motivo:**


| Motivo                                                                                    | O que fazer                                                                                                       |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `formato aiff/m4a/aac (use -AceitarAacAiff)`                                              | Rode com `-AceitarAacAiff`                                                                                        |
| `mp3 320 kbps (use -AceitarMp3320)`                                                       | Rode com `-AceitarMp3320`                                                                                         |
| `mp3 256 kbps` / `mp3 2xx kbps VBR (use -AceitarMp3Menor)`                                | Rode com `-AceitarMp3Menor`                                                                                       |
| `mp3 192/128 kbps (qualidade baixa)`                                                      | Só existe em qualidade baixa. Compre a faixa ou procure outra versão                                              |
| `aac 128 kbps (qualidade baixa)`                                                          | Só existe em AAC abaixo de 250 kbps. Compre a faixa ou procure outra versão                                       |
| `formato opus/ogg/wma`                                                                    | Só existe nesses formatos (não aceitos). Compre a faixa ou baixe pelo Soulbeet                                    |
| `titulo diferente` + lista de títulos do artista                                          | O título da linha provavelmente está errado. Corrija com um dos títulos listados                                  |
| `outro artista no nome`                                                                   | O arquivo é de outro artista (estava numa pasta com o nome do seu). A recusa estava certa                         |
| `titulo so aparece junto do nome do artista`                                              | O título é uma palavra que também aparece no nome dos artistas (ex.: "X"). A recusa estava certa                  |
| `palavra a mais no titulo` com o título certo + palavras (ex.: `Vengeance Of The Masked`) | Corrija a linha com o título completo, ou rode com `-TituloAproximado`                                            |
| `palavra a mais no titulo` (outra faixa)                                                  | O título real é outro? Corrija a linha. Se for outra faixa (o caso de "Northern Power"), a recusa estava certa    |
| `artista nao aparece`                                                                     | Troque o artista principal na linha (ex.: o outro colaborador)                                                    |
| `mix diferente`                                                                           | Confira o nome exato do remix                                                                                     |
| `outra versao ('edit')`                                                                   | Só existe a edit. Se servir, escreva `(... Edit)` na linha                                                        |
| `versao nao aceita ('radio edit')`                                                        | Só existe uma versão que você deixou em "Não baixar" no card Versão da faixa. Se servir, leve-a para "Baixar"     |
| `duracao diferente (3:10, a linha pede 6:58)`                                             | Achou a faixa com outra duração, ou seja, outra versão. Confira a duração na lista, ou apague-a                   |
| `curta para a versao (3:10, minimo 5:00)`                                                 | Só existe mais curta que a duração mínima. Diminua ou desligue a duração mínima (`-DuracaoMinima`)              |
| `versao e formato: ...`                                                                   | O arquivo falha nas duas regras. Mudar só uma não basta: aceite a versão e o formato                              |
| `0 respostas` (mesmo após a busca pelo artista)                                           | Ninguém compartilha nada desse artista no momento. Confira a grafia do artista, tente outro dia ou compre a faixa |


Se a faixa aparece como `NAO EXISTE` no `catalogo-<data>.txt`, o título da lista provavelmente está errado: os títulos parecidos do artista estão ali e no diagnóstico.

**3. Rode de novo só as que faltaram:**

```bat
baixar-lista.bat lotes\nao-baixadas-<data>.txt -Retentar -AceitarAacAiff -AceitarMp3320 -AceitarMp3Menor
```

O `-Retentar` é necessário quando você roda **a mesma lista** de novo. Sem ele, o que falhou antes é pulado.

### Opções


| Opção                  | Padrão | Efeito                                                 |
| ---------------------- | ------ | ------------------------------------------------------ |
| `-Paralelo N`          | 5      | Downloads simultâneos                                  |
| `-Buscas N`            | 2      | Buscas simultâneas                                     |
| `-BuscasPorJanela N`   | 30     | Máximo de buscas a cada 220 s                          |
| `-PausaBloqueioMin N`  | 15     | Pausa das buscas quando o servidor bloqueia            |
| `-Tentativas N`        | 5      | Quantos usuários/arquivos tentar por faixa             |
| `-FilaMaxMin N`        | 4      | Minutos na fila de um usuário antes de trocar          |
| `-FilaUltimoMin N`     | 30     | Idem, quando é o último usuário que tem a faixa        |
| `-DownloadMaxMin N`    | 20     | Tempo máximo de cada transferência (sem contar a fila) |
| `-LoteBeets N`         | 10     | Faixas por chamada do beets                            |
| `-AceitarAacAiff`      | —      | Aceita AIFF e AAC (256 kbps ou mais)                   |
| `-AceitarMp3320`       | —      | Aceita MP3 320 kbps                                    |
| `-AceitarMp3Menor`     | —      | Aceita MP3 256 kbps e VBR (V0); já inclui o MP3 320    |
| `-TituloAproximado`    | —      | Aceita por último títulos com palavras a mais          |
| `-NaoTolerarGrafia`    | —      | Exige o título sem erros de digitação                  |
| `-SemCatalogo`         | —      | Não confere os títulos no MusicBrainz antes de buscar  |
| `-PularForaDoCatalogo` | —      | Nem busca as faixas cujo título não existe no catálogo |
| `-SemBuscaArtista`     | —      | Não faz a busca só pelo nome do artista                |
| `-Retentar`            | —      | Tenta de novo o que falhou em execuções anteriores     |
| `-NaoPularExistentes`  | —      | Baixa mesmo o que já existe na biblioteca              |
| `-SemBeets`            | —      | Só baixa, sem importar                                 |
| `-Versoes "..."`       | —      | Versões aceitas nas linhas sem mix, em ordem ([Versão da faixa](#versão-da-faixa)) |
| `-DuracaoMinima N`     | 0      | Segundos: recusa versões mais curtas nas linhas sem mix e sem duração (0 desliga) |

#### Versão da faixa

`-Versoes` lista as versões aceitas nas linhas sem mix, em ordem de preferência: `extended`, `original`, `club`, `vip`, `semnome` (arquivo sem versão no nome, quase sempre o original) e `radioedit`. A vírgula separa as posições e o `+` põe versões na mesma posição. No `.bat`, ponha o valor entre aspas (o `cmd` separa na vírgula):

```bat
baixar-lista.bat lista.txt -Versoes "extended,original,club,vip,semnome"
```

Com ela, a versão passa na frente do formato na escolha do arquivo, e a duração no fim da linha passa a ser conferida. Sem ela, vale a regra de sempre. O app sempre a manda, com o que está no card **Versão da faixa** da aba Ajustes (o padrão é o do exemplo). A linha que pede um mix (`(Azyr Remix)`, `(Extended Mix)`) não usa a lista; `(Original Mix)` na linha aceita o original, com ou sem o nome no arquivo.


Há também opções para programas que controlam o lote, como o app: `-Eventos` (andamento em JSON), `-ArquivoParada` (parada segura), `-IdExecucao` (nome dos arquivos) e `-SoAnalisar` (analisa a lista sem baixar, com `-AnalisarBiblioteca` e `-SaidaAnalise`). Elas e os códigos de saída estão em [`docs/eventos-lote.md`](docs/eventos-lote.md). Para apontar o script para outro endereço, há `-SlskdUrl` (padrão `http://localhost:5030`), `-BeetsLib` e `-BeetsDir`.

**Receitas:**


| Situação                                                     | Comando                                                                                         |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Lista grande, internet boa                                   | `baixar-lista.bat lista.txt -Paralelo 8`                                                        |
| Usuários lentos, filas longas                                | `baixar-lista.bat lista.txt -FilaMaxMin 10 -DownloadMaxMin 40`                                  |
| Quero tudo, nem que seja MP3 256                             | `baixar-lista.bat lista.txt -AceitarAacAiff -AceitarMp3320 -AceitarMp3Menor`                       |
| Tentar de novo as que falharam nesta lista                   | `baixar-lista.bat lista.txt -Retentar`                                                          |
| Trocar um arquivo ruim que já está na biblioteca             | Apague-o ([Manutenção](#manutenção-da-biblioteca)) e rode com `-NaoPularExistentes`             |
| Só baixar, organizar depois                                  | `baixar-lista.bat lista.txt -SemBeets`                                                          |
| Muitas buscas sem resposta / pausas por bloqueio             | Reduza o ritmo: `-BuscasPorJanela 20 -PausaBloqueioMin 30`                                      |
| Lista com muitos títulos duvidosos (ex.: gerada de memória)  | `baixar-lista.bat lista.txt -PularForaDoCatalogo` e corrija a lista com o `catalogo-<data>.txt` |
| Títulos da lista incompletos (o arquivo tem palavras a mais) | `baixar-lista.bat lista.txt -TituloAproximado`, e confira o `resultado`                         |
| Lista enorme e com pressa                                    | `baixar-lista.bat lista.txt -SemBuscaArtista`                                                   |


## Manutenção da biblioteca

> [!TIP]
> O app desktop faz isto sem linha de comando, na tela **Biblioteca**: listar e buscar, remover (com a lista do que será apagado e confirmação), sincronizar com o disco, reorganizar pastas, recalcular tom e BPM e importar o que sobrou em `downloads/`. Veja [`app/README.md`](app/README.md).

Os comandos do beets rodam dentro do contêiner. Abra um terminal na pasta do projeto e use este prefixo (chamado de `BEET` abaixo):

```bat
docker compose exec soulbeet /usr/bin/python3 -c "import sys; from beets.ui import main; main(sys.argv[1:])" -c /config/config.yaml -l /music/.beets_library.db
```


| Tarefa                                                                     | Comando (`BEET` + ...)                                     |
| -------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Listar faixas de um artista                                                | `ls artist:Azyr`                                           |
| Listar com BPM e tom                                                       | `ls -f "$artist - $title [$bpm $initial_key]" artist:Azyr` |
| Faixas sem BPM                                                             | `ls bpm:0`                                                 |
| Recalcular tom das faixas sem tom                                          | `keyfinder`                                                |
| Recalcular BPM das faixas sem BPM                                          | `autobpm`                                                  |
| **Apagar uma faixa errada** (do banco e do disco)                          | `remove -d "title:Northern Power"`                         |
| Corrigir tags na mão                                                       | `modify "title:..." genre=Techno`                          |
| Mover arquivos depois de mudar `paths:` ou a organização no disco          | `move`                                                     |
| Sincronizar o banco com o disco (arquivos apagados/editados fora do beets) | `update`                                                   |
| Importar na mão o que sobrou em `downloads/`                               | `import -q -s /downloads/<pasta>`                          |


> [!WARNING]
> Antes de qualquer `remove -d`, rode o mesmo filtro com `ls` para ver o que será apagado.

**Outras tarefas:**

- **Arquivo apagado na mão** no Explorer: rode `BEET update` para o banco esquecer a faixa. Senão, o lote acha que ela "já está na biblioteca".
- **Limpar** `downloads/`**:** depois de um lote, ela deve ficar vazia. O que sobrar não foi importado; veja o `resultado-*.txt` ou importe na mão (tabela acima).
- **Mudou o** `config.yaml`**:** `docker compose restart soulbeet`.
- **Mudou o** `Dockerfile`**:** `subir.bat` (reconstrói a imagem).

## Versões

A stack como um todo está na versão do arquivo [`VERSION`](VERSION); o histórico de mudanças fica no [`CHANGELOG.md`](CHANGELOG.md).

Versões testadas juntas (outubro de 2026). As marcadas como **fixa** estão travadas no `docker-compose.yml` ou no `soulbeet/Dockerfile`. As outras vêm junto com a imagem base do Soulbeet ou são resolvidas pelo `pip` a partir das fixas. Veja [Atualização](#atualização) para trocar de versão.

**Serviços (contêineres)**


| Componente                                          | Versão                                                                                                                 | Onde é definida       |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------- |
| [slskd](https://github.com/slskd/slskd)             | `0.26.0` (fixa)                                                                                                        | `docker-compose.yml`  |
| [Navidrome](https://github.com/navidrome/navidrome) | `0.64.2` (fixa)                                                                                                        | `docker-compose.yml`  |
| [Soulbeet](https://github.com/terry90/soulbeet)     | imagem `docccccc/soulbeet:full`, travada no digest `sha256:c419f11e…` (build de 15/08/2026, posterior à v0.6.1) (fixa) | `soulbeet/Dockerfile` |


**Análise de áudio e tags (dentro da imagem do Soulbeet)**


| Componente                                                      | Versão                                    | Observação                                                                        |
| --------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------- |
| Python                                                          | `3.11.2`                                  | o da imagem base (distroless, Debian 12)                                          |
| [beets](https://github.com/beetbox/beets)                       | `2.11.0` (fixa)                           | restrição no `Dockerfile`; usado por `keepmix.py` e `pastas.py` (`beets.plugins`) |
| [mediafile](https://github.com/beetbox/mediafile)               | `0.17.0`                                  | usado por `keepmix.py` (`MediaFile`); vem com o beets                             |
| [beetcamp](https://github.com/snejus/beetcamp)                  | `0.25.0` (fixa)                           | plugin `bandcamp`                                                                 |
| [librosa](https://github.com/librosa/librosa)                   | `0.11.0` (fixa)                           | plugin `autobpm`                                                                  |
| [resampy](https://github.com/bmcfee/resampy)                    | `0.4.3` (fixa)                            | plugin `autobpm`                                                                  |
| numpy / lap                                                     | `2.2.6` / `0.5.13` (fixas)                | mantidas iguais às da imagem base                                                 |
| numba / llvmlite / scipy / soundfile                            | `0.68.0` / `0.50.0` / `1.17.1` / `0.14.0` | dependências do librosa                                                           |
| [libkeyfinder](https://github.com/mixxxdj/libkeyfinder)         | `v2.2.6` (fixa)                           | compilada no build                                                                |
| [keyfinder-cli](https://github.com/evanpurkhiser/keyfinder-cli) | commit `c8a0c6f` (fixa)                   | compilado no build; plugin `keyfinder`                                            |
| mbtwopass                                                       | o da imagem do Soulbeet                   | em `/opt/beets-plugins`                                                           |


Plugins do beets ativos (`soulbeet/config/config.yaml`): `musicbrainz`, `mbtwopass`, `chroma`, `bandcamp`, `keepmix`, `pastas`, `autobpm`, `keyfinder`, `lastgenre`, `fetchart`, `embedart`, `scrub`.

**Estágios de build** (só existem durante o `docker compose build`): `debian:bookworm-slim` e `python:3.11-slim-bookworm`.

**No seu PC**


| Componente     | Versão testada  | Mínimo                                                                |
| -------------- | --------------- | --------------------------------------------------------------------- |
| Docker Engine  | `29.8.2`        | Docker Desktop com Compose v2 (`docker compose`, sem hífen)           |
| Docker Compose | `5.5.1`         | v2 ou mais novo (o que vem no Docker Desktop)                         |
| PowerShell     | `5.1` (Windows) | 5.1 no Windows (mantém o PC acordado durante o lote), ou `pwsh` 7+ para o `baixar-lista.ps1` |
| Node.js        | `24.15`         | 24+ para rodar o `baixar-lista.mjs` sem o app; e para desenvolver (`app/.nvmrc`) |
| Electron       | `44.x`          | O app (`app/package.json`), com React 19 e TypeScript; já vem no instalador |
| App Soulcrate  | `1.4.0`         | Versão própria, independente da `VERSION` da stack (`app/package.json`) |


> [!TIP]
> O VS Code pode sublinhar `from beets...` e `from mediafile...` no `keepmix.py` porque esses pacotes só existem dentro do contêiner, não no seu PC. Não é erro. Para o editor reconhecê-los, rode `pip install beets==2.11.0` num ambiente virtual local.

## Atualização

As versões das imagens são **fixas**, para que uma atualização de terceiros não quebre a stack de surpresa. Elas só mudam quando você muda:


| Componente                          | Onde                                                           |
| ----------------------------------- | -------------------------------------------------------------- |
| slskd, Navidrome                    | `image:` no `docker-compose.yml`                               |
| Soulbeet (base), keyfinder, plugins | topo do `soulbeet/Dockerfile` (digest, `ARG`s e `PLUGIN_PINS`) |


Depois de trocar uma versão (ou de um `git pull` que traga versões novas):

```bash
docker compose pull            # slskd e navidrome
docker compose build           # soulbeet (imagem estendida)
docker compose up -d
```

Sua biblioteca (`music/`), os bancos (`navidrome/`, `soulbeet/data/`, `slskd/data/`) e o `.env` não são afetados. Antes de atualizar, leia o [`CHANGELOG.md`](CHANGELOG.md): ele avisa quando uma versão muda algo no uso (como as interfaces passarem a abrir só neste PC).

**Com o app**, as versões da stack chegam junto com a atualização do app: ele troca os arquivos que você não editou, grava um `.novo` ao lado dos que você editou e, se o `docker-compose.yml` ou a imagem do Soulbeet mudaram, o Início oferece **Reconstruir a stack**. Veja [Atualização e desinstalação](#atualização-e-desinstalação).

## Backup

O que importa guardar:


| Caminho                  | Conteúdo                                  |
| ------------------------ | ----------------------------------------- |
| `music/`                 | A biblioteca (inclui `.beets_library.db`) |
| `soulbeet/data/`         | Dados e logs do Soulbeet                  |
| `navidrome/navidrome.db` | Usuários, playlists e favoritos           |
| `.env`                   | Configuração e senhas                     |
| `slskd/slskd.yml`        | API key do slskd                          |
| `lista*.txt`, `lotes/`   | Suas listas, relatórios e o estado de cada lista (o que já foi baixado) |


---

## Aviso

O Soulseek é uma rede de compartilhamento P2P. Baixe apenas o que você tem direito de baixar e respeite os direitos dos artistas. Comprar as faixas que você toca (Beatport, Bandcamp etc.) é o que mantém a cena viva.

## Créditos

- [slskd](https://github.com/slskd/slskd), [Soulbeet](https://github.com/terry90/soulbeet), [beets](https://github.com/beetbox/beets), [Navidrome](https://github.com/navidrome/navidrome)
- [libkeyfinder](https://github.com/mixxxdj/libkeyfinder) e [keyfinder-cli](https://github.com/evanpurkhiser/keyfinder-cli)
- [beetcamp](https://github.com/snejus/beetcamp)
- [MusicBrainz](https://musicbrainz.org) (catálogo usado na conferência de títulos)

## Contribuindo

Como rodar os testes, convenções de commit e de codificação dos arquivos: [`CONTRIBUTING.md`](CONTRIBUTING.md). O guia de desenvolvimento do app desktop está em [`app/README.md`](app/README.md), e as decisões de arquitetura, em [`docs/adr/`](docs/adr/README.md). Antes de cada release, rode o [roteiro de teste manual](docs/roteiro-manual.md); o passo a passo de publicar está em [`docs/distribuicao.md`](docs/distribuicao.md#7-publicar-uma-versão). Problemas e ideias: [abra uma issue](https://github.com/BeLencastre/soulcrate/issues/new/choose).

## Licença

[MIT](LICENSE). Vale para os scripts e configurações deste repositório; cada imagem e ferramenta usada (slskd, Soulbeet, beets, Navidrome etc.) segue a própria licença.