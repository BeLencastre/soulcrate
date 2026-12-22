# Roteiro de teste manual (antes de cada release)

> Complementa os testes automáticos (veja o fim deste documento). Os testes automáticos usam dublês do Docker e um slskd falso; este roteiro confere o que só se vê com **a stack de verdade, a rede Soulseek e um Windows de verdade**. Rode antes de publicar a release (passo 4 de [`distribuicao.md`](distribuicao.md#7-publicar-uma-versão)) e anote o resultado no [registro](#registro-de-execuções).

**Quanto tempo leva:** de 2 a 3 horas na primeira vez (a primeira subida da stack leva de 5 a 10 minutos, e o lote real de 10 a 30 faixas depende da rede).

**Regra:** qualquer falha em **A** a **H** bloqueia a release. As demais viram issue, e a release sai se não forem graves.

## Preparação

- Um Windows 11 e, se possível, um Windows 10, **sem** o Soulcrate instalado e sem a pasta `%USERPROFILE%\Soulcrate` (use uma máquina virtual ou um usuário novo). `testar-instalador.ps1` recusa-se a rodar se achar uma instalação anterior.
- O instalador do **rascunho** da release (ou `npm run dist` em `app/`) e o `SHA256SUMS.txt`
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) com WSL 2 (instalado, mas você vai fechá-lo em alguns passos).
- Uma conta no Soulseek e uma lista de 10 a 30 faixas de house/techno, **incluindo**: uma com mix no nome (`(Extended Mix)`), uma com remix (`(Fulano Remix)`), uma com título errado de propósito e uma que já está na biblioteca de teste.
- Um segundo disco ou pendrive (para o caso de discos diferentes).

## Cenários

### A. Instalar

- [ ] O SHA-256 do `.exe` confere com o `SHA256SUMS.txt`.
- [ ] O SmartScreen aparece, e **Mais informações → Executar assim mesmo** instala sem pedir senha de administrador.
- [ ] O atalho "Soulcrate" está no menu Iniciar (e não na área de trabalho), e o app abre no fim.
- [ ] O app aparece em Configurações do Windows → Aplicativos.

### B. Docker

- [ ] **Sem Docker Desktop instalado** (se der para testar numa VM): o Início explica e leva ao download. Nada trava.
- [ ] **Docker Desktop fechado:** o Início diz que está fechado, e o botão o abre. A etapa muda sozinha quando a engine fica pronta.
- [ ] **Docker no ar:** o Início segue para "Configurar".

### C. Assistente e primeira subida

- [ ] O assistente aceita uma pasta do Soulcrate **com espaço e acento** (ex.: `C:\DJ Soulcrate\Músicas do Zé`).
- [ ] Com biblioteca e downloads em **discos diferentes**, o assistente **avisa**.
- [ ] Com a biblioteca num **disco externo** ou pendrive, a conferência de espaço e gravação passa.
- [ ] Ao final, o `.env` e o `slskd/slskd.yml` existem, com **a mesma API key**, e os backups (`.env.bak-<data>`) só aparecem se já havia arquivos.
- [ ] A **primeira subida** (build do Soulbeet, 5 a 10 minutos) mostra o log ao vivo e termina com **3/3 saudáveis**.
- [ ] O administrador do Navidrome foi criado, o Soulbeet entra com o mesmo usuário e a pasta `/music` já está lá, **sem abrir nenhuma interface web**.
- [ ] A porta 2234 aparece como conferida (ou com o aviso do redirecionamento no roteador).
- [ ] **Fechar o app durante o build** não derruba a stack: ao reabrir, o Início mostra o estado real.
- [ ] **Fechar o app durante a gravação da configuração** (Configurações → Aplicar e reiniciar) não deixa o `.env` pela metade (se deixasse, a conferência avisaria).

### D. Download em lote real

- [ ] Em **Baixar lista**, colar a lista mostra a pré-visualização (repetidas, "já na biblioteca", linhas com problema).
- [ ] Importar um `.csv` do Spotify (botão e arrastar para a janela) funciona.
- [ ] O lote roda até o fim. O painel mostra progresso, contadores e a tabela por faixa; a notificação do Windows aparece ao terminar.
- [ ] As faixas aparecem em `music/<Gênero>/<Artista>/`, com **BPM, tom e capa**, e o "(Extended Mix)" **não se perdeu**.
- [ ] Importar a pasta `Soulcrate` de *rekordbox xml* no Rekordbox traz as faixas novas com o tom e o BPM (veja **E3**).
- [ ] **Versão da faixa:** com o card no padrão, uma faixa que existe em Extended Mix e em Original Mix vem na Extended (mesmo em MP3 320, se ele estiver aceito); com a Radio Edit em *Não baixar*, uma faixa que só existe em Radio Edit cai no diagnóstico como "Só existe em versão não aceita", e **Tentar de novo** abre com a Radio Edit no fim do card. O card funciona só pelo teclado (Espaço, setas, Espaço).
- [ ] **Duração:** uma linha com a duração errada no fim (`... 3:00` para uma faixa de 6 min) não baixa e o diagnóstico diz "Duração diferente"; a pré-visualização mostra a duração ao lado da versão.
- [ ] A faixa com título errado cai no **Histórico → diagnóstico** com o motivo certo; o "talvez seja" corrige a linha com um clique, e **Tentar de novo** baixa a faixa.
- [ ] **Parar** no meio gera o `resultado-*.txt` e o `nao-baixadas-*.txt`, e rodar de novo continua de onde parou.
- [ ] **Fechar o app no meio de um lote:** o lote continua (confira em Serviços → slskd), e o painel volta de onde estava ao reabrir.
- [ ] **Motor novo com o Soulseek de verdade** (os testes só o conferem contra um slskd falso): rode a mesma lista curta num e noutro (troque em Configurações → Aplicativo → Motor do download em lote, usando `-Retentar` na segunda) e compare `resultado-*` e `nao-baixadas-*`.
- [ ] O `baixar-lista.bat` da pasta roda o motor novo pela janela, com os acentos certos, com o app instalado.
- [ ] Com um lote rodando, abrir o instalador (ou desinstalar) **avisa** antes de encerrar; cancelar deixa o lote seguir. Sem lote, não há aviso.
- [ ] **Suspender o PC** durante um lote e retomar: o lote segue (ou termina com a explicação no resultado), sem travar o app.
- [ ] Rodar a **mesma lista** pelo `baixar-lista.bat` enquanto o app a executa é **recusado** com a mensagem clara (código de saída 5).
- [ ] Uma lista rodada pelo `.bat` aparece no Histórico do app.

### E. Biblioteca e manutenção

- [ ] A tela Biblioteca lista as faixas do lote com BPM, tom, gênero e formato; os indicadores (sem BPM, sem tom, `_Sem Genero`, parados) batem com a realidade.
- [ ] **Remover** mostra tudo o que o filtro pega, pede confirmação e **só então** apaga (conferir que o arquivo sumiu do disco).
- [ ] Com um lote rodando, as operações que escrevem na biblioteca ficam bloqueadas ("Há um lote rodando").
- [ ] Sincronizar com o disco mostra a pré-visualização antes de rodar, e Reorganizar as pastas mostra a revisão antes de mover.
- [ ] Recalcular tom e BPM e Importar o que sobrou em `downloads/` rodam com a saída ao vivo.

### E3. Playlists no Rekordbox

Com o Rekordbox instalado e um backup da biblioteca dele (**Arquivo → Biblioteca → Fazer backup da biblioteca**). As perguntas em aberto estão no [plano](plano-rekordbox-xml.md#fase-0-teste-no-rekordbox-7219).

- [ ] **Biblioteca → Rekordbox → Criar as playlists** grava `rekordbox\soulcrate.xml` na pasta do Soulcrate e mostra quantas faixas, gêneros e listas entraram.
- [ ] Em **Preferências → Avançado → Banco de dados → rekordbox xml → Imported Library**, o arquivo aparece na árvore *rekordbox xml* com `Soulcrate › Gêneros` e `Soulcrate › Listas`.
- [ ] Botão direito em `Soulcrate` → **Importar playlist** traz a árvore inteira para Playlists, e as faixas entram na Coleção e tocam (inclusive com acento, `&`, `[ ]` e `( )` no caminho).
- [ ] A playlist de uma lista segue a ordem da lista e inclui as faixas que já estavam na biblioteca.
- [ ] Depois de um lote, o cartão diz que as playlists foram atualizadas sozinhas; atualizar *rekordbox xml* e importar `Soulcrate` de novo traz as faixas novas **sem duplicar** as playlists e **sem perder** a análise nem os cues das faixas antigas.
- [ ] Exportar `Soulcrate` para o pendrive mantém as pastas e as playlists no CDJ/XDJ.
- [ ] Nada disso exige fechar o Rekordbox.
- [ ] Em **Suas músicas → Organizar → No disco**, trocar para **Só por gênero** e usar **Reorganizar as pastas**: a revisão mostra os arquivos indo para `Gênero/Artista - Título` e as pastas de artista vazias somem. O *rekordbox xml* não muda de desenho.
- [ ] Com o disco só por gênero, **No Rekordbox → Por gênero e artista**: o *rekordbox xml* tem uma pasta por gênero com `Todas` e uma playlist por artista (o artista do começo do nome do arquivo). **No Rekordbox → Só por gênero**: uma playlist por gênero. As pastas do disco não mudam.
- [ ] Depois de reorganizar, uma faixa que já estava na Coleção do Rekordbox aparece como não encontrada, como o cartão avisa (confira como apontar o lugar novo no Rekordbox instalado).
- [ ] Um download feito pelo próprio Soulbeet (sem o app) cai na pasta da organização escolhida.

### E4. Subgênero e Conta Beatport

Com a stack real, uma **conta do Beatport** (a sua) e uma biblioteca com pelo menos 30 faixas já importadas. Antes, anote o gênero, o artista e o BPM de 3 faixas (tags do arquivo) e o `pastas.json` atual. O ADR 0007 pede este teste antes de liberar o recurso.

- [ ] Em **Configurações → Conta Beatport**, o texto de consentimento diz que artista e título são enviados e que o acesso não é oficial. Sem conta, o chip mostra "Sem conta".
- [ ] Salvar usuário **sem** senha avisa "preencha os dois ou deixe os dois vazios".
- [ ] Salvar usuário e senha reinicia o Soulbeet (o aviso da seção diz isso), e o chip passa a "Conectada". **Testar login** responde "Funcionou". Com uma senha errada de propósito: a mensagem de login recusado, sem a senha aparecer em lugar nenhum.
- [ ] Antes de conectar (ou depois de **Desconectar**), em **Suas músicas → Organizar**, marcar **Subgênero** mostra o painel **Conectar conta / Continuar sem conta**. **Continuar sem conta** liga só com as tags e as escolhas do DJ, e o cartão diz quantas faixas ficam direto na pasta do gênero. **Conectar conta** leva à seção Conta Beatport.
- [ ] Com a conta conectada, marcar **Subgênero** liga direto. O exemplo ao vivo troca conforme as caixas (`Techno / Peak Time / Azyr / No Escape`, `Techno / Peak Time`, `Techno / Azyr`, `Techno`), no disco e no Rekordbox.
- [ ] **Classificar a biblioteca** mostra a estimativa (cerca de 2 s por faixa), roda com progresso e pode ser interrompido e retomado: interrompa no meio, rode de novo e confira que ele continua das faixas que faltam. Classifique **30 faixas**.
- [ ] Terminada a classificação, a **revisão** lista cada arquivo indo para `Gênero/Subgênero/...` (ou direto em `Gênero/...` quando não há subgênero), com a origem. **Cancelar** não move nada. Confirme e confira no Explorer. O gênero de alguma faixa pode mudar de pasta se o Beatport discordar da tag: confira que a revisão mostrou isso.
- [ ] Com **Subgênero** ligado **só No Rekordbox** e o disco sem o nível, as pastas do disco não mudam, mas o `rekordbox\soulcrate.xml` tem `Soulcrate › Gêneros › <Gênero> › <Subgênero>` (com `Todas` e uma playlist por subgênero). Com o artista também ligado, o último nível são as playlists de artista. Importe no Rekordbox e confira.
- [ ] **A tag do arquivo não mudou:** compare gênero, artista e BPM das 3 faixas anotadas (Explorer, Rekordbox ou `beet ls -f`) com o que você anotou: iguais. Os campos `beatport_*` e `subgenero_resolvido` só aparecem no banco do beets (`beet ls -f '$title $subgenero_resolvido $beatport_situacao'`).
- [ ] Um download novo feito pelo Soulbeet (sem o app) com o subgênero ligado cai já na pasta do subgênero.
- [ ] **Desconectar** apaga as duas variáveis do `.env` e o `soulbeet/data/beatport-token.json`, o chip volta a "Sem conta", e uma importação nova funciona sem erro (usa as tags). Ao classificar de novo, nenhuma faixa fica com origem Beatport.
- [ ] **Pacote de suporte:** procure no `.zip` a senha do Beatport e o conteúdo do `beatport-token.json`. **Não pode haver nenhum.**
- [ ] Sem internet, ou com a conta desconectada: a importação de uma faixa nova **não falha** por causa do Beatport.

Se o Beatport bloquear (verificação de navegador, limite), isso **não** reprova a release do app: o plugin cai nas regras locais. Mas registre o código que o **Testar login** mostrou.

### E5. O gênero escolhido pelo DJ

Com a stack 1.6.0 no ar e um backup da pasta `music` (ou uma biblioteca de teste).

- [ ] Em **Suas músicas**, cada faixa mostra gênero, subgênero e origem, e o filtro **Origem** funciona. No Modo DJ os textos não falam em tag nem em beets.
- [ ] Marcar uma faixa mostra **Marcar a pasta…** e **Marcar tudo de…**. **Escolher gênero** só oferece nomes da lista. Depois de guardar, a origem vira **DJ** e o arquivo **não** muda de pasta.
- [ ] Com **Valer para tudo de** um artista, a regra aparece em **Organizar** e um download novo dele cai no gênero escolhido, também pelo Soulbeet, sem o app. **Remover** devolve as faixas ao automático.
- [ ] **Reorganizar as pastas**: classificar, corrigir uma faixa na revisão e cancelar: nada se moveu. De novo, confirmando: só o que a revisão mostrou se moveu, e as pastas vazias sumiram.
- [ ] As tags das faixas mexidas continuam iguais (Explorer ou `beet ls -f`).

### E2. Modo DJ e Modo Dev

- [ ] Numa **instalação nova**, a tela final do assistente pergunta o modo com o **Modo DJ** marcado; "Ir para o Início" abre o Início do Modo DJ ("Tudo pronto").
- [ ] Numa máquina que **já usava o app** antes desta versão, o app abre no **Modo Dev**, igual a antes.
- [ ] O alternador da barra lateral e o **Ctrl+Shift+D** trocam na hora, sem mudar de tela e sem aviso.
- [ ] **Com um lote rodando**, trocar de modo não interrompe nada (o Download no Modo DJ e a Execução no Modo Dev mostram o mesmo lote).
- [ ] No Modo DJ, Serviços com um serviço parado de verdade (`docker stop navidrome`) mostra "Parado" no Player, e **Reiniciar o player** o traz de volta.
- [ ] Fechar e abrir o app mantém o modo escolhido.

### F. Migração de um clone do Git

- [ ] Num clone com `.env` e `slskd.yml` já configurados, escolher **"usar uma pasta que já existe"** não copia nada, não altera o `.env` e mostra a configuração conferida.
- [ ] Com um arquivo da stack editado no clone (ex.: `soulbeet/config/config.yaml`), o assistente **avisa qual** antes de seguir.
- [ ] Depois, o `subir.bat` e o `baixar-lista.bat` continuam funcionando na mesma pasta.

### G. Atualização

- [ ] Instale a **última versão publicada**, publique a nova (o rascunho da release precisa estar publicado) e confira que o app **acha, baixa e aplica** a atualização ao reiniciar. Este é o único teste que precisa do GitHub Releases de verdade.
- [ ] Com um **lote em andamento**, o botão "Reiniciar e atualizar" fica desligado ("a atualização espera ele terminar"), e sair do app não instala nada.
- [ ] Se a nova versão traz arquivos da stack diferentes: o que você **não** editou é trocado, o que você **editou** fica como está e ganha um `.novo` ao lado, com um aviso só uma vez; o Início oferece **Reconstruir a stack** quando o compose ou o Soulbeet mudaram.
- [ ] `.env`, listas, `lotes/` e biblioteca ficam **idênticos** (compare antes e depois).

### H. Desinstalar

- [ ] A pergunta do desinstalador é sobre os **dados do app** (padrão: manter), e **não** oferece apagar a pasta do Soulcrate.
- [ ] Depois de desinstalar, a pasta do Soulcrate e a biblioteca estão intactas, e os `.bat` ainda funcionam.
- [ ] A stack (contêineres) continua no ar; **Desligar** antes de desinstalar a derruba (ou `parar.bat`).

### I. Demais verificações

- [ ] **Pacote de suporte:** abra o `.zip` e procure (Ctrl+F no texto) a senha do Soulseek, a senha da Web UI do slskd, a senha do Beatport e a API key. **Não pode haver nenhuma.** O `.env` e o `slskd.yml` não estão no pacote.
- [ ] **Bandeja:** o ícone muda de cor conforme o estado; fechar a janela minimiza para a bandeja (se a preferência estiver ligada); **Sair** encerra o app sem derrubar a stack nem o lote.
- [ ] **Iniciar com o Windows** abre minimizado na bandeja depois de reiniciar o PC.
- [ ] **Tema** escuro, claro e "igual ao Windows" valem para o app e para as Web UIs integradas.
- [ ] **Teclado:** do primeiro Tab ("Pular para o conteúdo") até o fim de cada tela, sem armadilha de foco.
- [ ] **Web UIs:** Soulbeet, slskd e Navidrome abrem dentro do app, o login persiste ao reabrir, e o botão ao lado abre no navegador.
- [ ] Com `BIND_ADDR=0.0.0.0`, o Navidrome abre de outro aparelho da rede; sem a variável, **só neste PC**.

### J. Importar playlist (rede de verdade)

Os testes automáticos usam respostas gravadas; só aqui o app fala com os streamings. Use playlists **públicas** (as editoriais servem).

- [ ] **Spotify, Apple Music, YouTube Music e Deezer:** colar o link de uma playlist de cada um traz nome, dono, faixas e capa; a lista criada abre no editor, com a primeira linha `# <Streaming> · <Nome> · <link>`.
- [ ] Um link do YouTube Music com envios de usuário (vídeos sem artista) mostra o chip *vídeos* na revisão e esses itens entram comentados.
- [ ] Uma playlist do Spotify com mais de 100 faixas mostra o aviso de que o link entrega no máximo 100.
- [ ] Link de faixa, de álbum e da Amazon Music são recusados sem buscar; uma playlist privada mostra *Não consegui abrir essa playlist*.
- [ ] Sem internet (desligue o Wi-Fi): *Não consegui falar com o streaming*, e o app continua usável.
- [ ] **Atualizar da playlist:** acrescente uma faixa à playlist no streaming; o botão traz só ela, no fim, e nada da lista some.

Falhas aqui não bloqueiam a release, mas viram issue: os sites mudam sem aviso, e o caminho de saída é exportar a playlist em `.csv`.

## O que os testes automáticos já cobrem

Para não repetir à mão o que o CI faz a cada push (`.github/workflows/ci.yml`):

| Item | Onde |
| --- | --- |
| Instalar → atualizar por cima → desinstalar, com os instaladores de verdade, sem perder a pasta do Soulcrate nem os dados do app | Job `instalador`: `app/scripts/testar-instalador.ps1` |
| O app instalado abre, o preload e o IPC respondem (`--smoke-test`) | Job `instalador` |
| Assistente, ligar/desligar/reconstruir, lote de 30 faixas com o motor novo, comparado com o `baixar-lista.ps1`, contra um slskd falso, histórico, diagnóstico, biblioteca com um "beets" falso | `app/tests/e2e/` |
| Importar playlist: reconhecimento do link, leitores de cada streaming (com respostas gravadas), revisão, lista gerada e "Atualizar da playlist", sem sair para a internet | `app/tests/shared/playlists.test.ts`, `app/tests/main/playlists-service.test.ts`, `app/tests/e2e/playlist.spec.ts` |
| Acessibilidade (axe-core, WCAG 2.1 AA) em todas as telas, nos dois temas, e navegação por teclado | `app/tests/e2e/acessibilidade.spec.ts` |
| Atualização do app e dos arquivos da stack (contra um `electron-updater` de mentira) | `app/tests/main/` e `app/tests/e2e/fase-6-7.spec.ts` |
| Segredos fora do pacote de suporte, do renderer e dos logs | `app/tests/main/` |
| O script do lote: leitura da lista, filtros, relatórios, parada segura, trava e códigos de saída | `tests/` (Pester, no PowerShell 5.1 e no 7; a integração também contra o motor em TypeScript) |
| O motor do lote em TypeScript: regras, laço, trava e adaptadores | `app/tests/motor/` |

## Registro de execuções

Preencha uma linha por rodada. Em falha, abra uma issue e ponha o número aqui.

| Data | Versão (app / stack) | Windows | Quem rodou | Resultado | Issues |
| --- | --- | --- | --- | --- | --- |
| | | | | | |
