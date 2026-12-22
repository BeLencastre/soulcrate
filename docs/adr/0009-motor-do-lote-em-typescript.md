# 0009. Motor do download em lote em TypeScript

- Status: Aceito
- Data: 2026-12-21

## Contexto

O download em lote é o `baixar-lista.ps1` com a `baixar-lista.lib.ps1`, cerca de 2 mil linhas de PowerShell. O resto do app é TypeScript. O app não chama o lote como código: inicia um PowerShell lançador, que inicia o PowerShell do lote, e acompanha a execução lendo os arquivos de `lotes/` ([protocolo](../eventos-lote.md)).

Isso tem custo:

- Há regras escritas nas duas linguagens (leitura do `.env`, normalização de texto, nova varredura dos compartilhamentos do slskd).
- O Windows PowerShell 5.1 traz armadilhas próprias: codificação sem BOM, arrays de JSON, `Start-Job`, argumentos com vírgula no `.bat`, módulos herdados no CI.
- O lote exige uma segunda suíte de testes (Pester), em dois PowerShells.
- Busca, catálogo, downloads, importação e relatórios vivem num arquivo só, com um laço principal que só se testa por inteiro, contra um slskd falso.

As forças contrárias:

- O script guarda muito ajuste feito no uso real do Soulseek (limite e bloqueio de buscas, busca de teste, filas remotas, buscas que não terminam). Uma reescrita pode trazer esses defeitos de volta.
- Compatibilidade é requisito: o `baixar-lista.bat`, o `pwsh` no Linux e no macOS, as opções, os rascunhos e a memória das listas precisam continuar funcionando.
- O lote precisa continuar rodando com o app fechado.

## Decisão

Reescrevemos o motor do lote em TypeScript, em etapas, mantendo os contratos. Os plugins do beets continuam em Python (rodam no contêiner) e o `validar-config.ps1` continua como está.

**O que não muda**

- Os parâmetros do script, com os mesmos nomes, inclusive os obsoletos.
- Os códigos de saída e o protocolo de eventos, versão 1.
- Os nomes e o formato dos arquivos de `lotes/`, inclusive a codificação.
- A chave da faixa (a linha normalizada). Uma diferença de um caractere faria o lote esquecer o que já baixou.
- A trava por lista, que precisa valer **entre os dois motores**: hoje o script só reconhece como vivo um PID de `powershell` ou `pwsh`, e o motor novo não é nenhum dos dois.

**Onde fica.** Um módulo próprio, sem dependência do Electron, rodando num processo separado do app. A regra fica em funções puras; slskd, MusicBrainz, beets, disco e relógio ficam atrás de interfaces com dublês.

**Etapas**

1. **Prova de viabilidade** (feita, veja abaixo), antes de aceitar este ADR: um processo de poucas linhas que sobrevive ao app fechado, mantém o PC acordado e não atrapalha a atualização nem a desinstalação.
2. **Regras sem rede** (o que hoje está na `lib`). Os casos do Pester viram fixtures que as duas implementações leem, como já acontece com a validação da configuração.
3. **`-SoAnalisar`**, o primeiro uso real do motor novo: é só leitura, e a saída das duas implementações pode ser comparada campo a campo.
4. **Laço de busca e download**, atrás de uma opção desligada por padrão, com o PowerShell ainda como padrão.
5. **Troca do padrão**, depois de listas reais rodadas nos dois motores sem diferença de resultado.
6. **Remoção do PowerShell do lote**, numa versão posterior, com o `baixar-lista.bat` chamando o motor novo.

Em cada etapa o app continua publicável. Se a prova ou a comparação falhar, o PowerShell fica e este ADR é marcado como não adotado.

## Prova de viabilidade (etapa 1, 2026-12-21)

Feita no Windows 11, com processos de teste fora do repositório, o Electron 44.7.0 do projeto e o `Soulcrate.exe` instalado.

| Pergunta | Resultado |
| --- | --- |
| O processo sobrevive ao app fechado? | **Sim.** Um app Electron iniciou o motor destacado (`ELECTRON_RUN_AS_NODE`, saída em arquivo) e saiu; o motor continuou até o fim, chamando `docker` e `powershell.exe` |
| O `Soulcrate.exe` instalado serve de Node? | **Sim.** Node 24.21.0 |
| Mantém o PC acordado com o app fechado? | **Sim, com um PowerShell ajudante** que chama o `SetThreadExecutionState` e espera o PID do motor. O Windows registrou o pedido e o desfez quando o motor foi morto sem se despedir |
| Atrapalha o instalador? | **Sim.** O instalador e o desinstalador do electron-builder encerram **todo processo cujo executável está na pasta do app** (`_CHECK_APP_RUNNING`), sem perguntar no modo silencioso. Um motor rodando no `Soulcrate.exe` é pego por essa busca |

Não foi verificado: uma instalação ou desinstalação de verdade (só a busca que o instalador faz), o PC deixar de dormir na prática, o logoff do Windows, o Linux e o macOS.

### Consequência para o instalador

O PowerShell de hoje fica fora da pasta do app e atravessa instalação e desinstalação. O motor no `Soulcrate.exe` não atravessaria, e poupá-lo no instalador não resolve: os arquivos em uso não podem ser trocados. A atualização automática já espera o lote; o caso que sobra é rodar o instalador à mão ou desinstalar durante um lote.

| Saída | Custo |
| --- | --- |
| A. Aceitar: o lote é encerrado e continua da memória da lista na próxima execução | Os relatórios daquela execução se perdem e a trava fica para trás (é reconhecida e ignorada). O instalador precisa avisar antes |
| B. Levar um `node.exe` junto e copiá-lo para fora da pasta do app | Dependência nova (versão fixa, licença, atualização) e instalador dezenas de MB maior |

**Decidido pelo dono do produto em 2026-12-21: saída A, com aviso.** O caso é raro e o lote já sabe continuar. O aviso no instalador e no desinstalador (`resources/installer.nsh`) e a nota no README precisam estar prontos antes de o motor novo virar o padrão (etapa 5).

## Decisões complementares

| Ponto | Decisão |
| --- | --- |
| Quem usa sem o app | O motor é um arquivo `.js` único junto da stack. No Windows com o app instalado, o `.bat` usa o próprio `Soulcrate.exe` como Node, e nada muda para a pessoa. **Sem o app, inclusive no Linux e no macOS, o lote passa a exigir o Node** na versão que o app usa (24 ou mais nova). Sem ele, o `.bat` diz o que instalar |
| PC acordado | No Windows, um PowerShell ajudante que dura enquanto o motor durar. Fora do Windows fica como hoje: o lote não impede o computador de dormir |
| Evento `run.start` | O campo `powershell` continua, vazio no motor novo, e um campo novo traz o motor e a versão |

Falta conferir, na etapa 4, se a saída de texto do `Soulcrate.exe` aparece na janela do `.bat`. Se não aparecer, o `.bat` passa a exigir o Node também com o app instalado, e essa mudança volta a ser discutida.

## Atualização de 2026-12-22: etapas 2 a 5 implementadas

- **Troca do padrão sem a comparação com listas reais.** Decidido pelo dono do produto: o motor em TypeScript é o padrão a partir da stack 1.7.0. A comparação foi feita com o slskd falso (os testes de integração nos dois motores, e os relatórios, o diagnóstico, a memória, a análise e os eventos iguais lado a lado). O que ela não cobre é o comportamento do Soulseek de verdade, então o PowerShell fica como volta: na preferência "Motor do download em lote" do app e rodando o `.ps1` direto. A etapa 6 continua pendente.
- **O `.bat` não passa a exigir o Node agora.** Sem o app e sem o Node 24, ele usa o `baixar-lista.ps1`. A mudança de requisito descrita acima só acontece na etapa 6.
- **A saída do `Soulcrate.exe` aparece na janela do `.bat`** (conferido no Windows 11, com acentos, erros e o código de saída).
- **Parâmetro desconhecido** passa a ser recusado pelo motor novo. O script o ignorava, o que fazia um nome digitado errado rodar o lote sem a opção.
- **A trava** ganhou uma quarta coluna com o nome do processo, e o script a respeita.

## Alternativas consideradas

- **Manter o PowerShell e só dividir o script em módulos:** menor risco e resolve o tamanho do arquivo, mas mantém as duas linguagens, as regras repetidas e as armadilhas do 5.1. É o que fazemos se a prova de viabilidade falhar.
- **Python:** obrigaria a instalar ou embutir o Python em cada máquina, para ter duas linguagens do mesmo jeito.
- **Motor num contêiner da stack:** sobrevive ao app sozinho e roda igual nos três sistemas, mas para importar no beets precisaria do socket do Docker (privilégio demais) ou de uma rota nova no Soulbeet, que é de terceiros.
- **Motor dentro do processo principal do app:** o mais simples, mas o lote morreria ao fechar o app.
- **Reescrever de uma vez:** sem comparação possível com o comportamento atual.

## Consequências

- Uma linguagem e uma suíte de testes para o lote, com os tipos dos eventos compartilhados entre quem escreve e quem lê.
- O lançador com `-EncodedCommand` deixa de existir.
- Instalar à mão ou desinstalar durante um lote passa a encerrá-lo, depois de um aviso: os relatórios daquela execução se perdem e a lista continua na próxima. A atualização automática continua esperando o lote.
- Enquanto os dois motores existirem, toda mudança no lote precisa ser feita nos dois: convém congelar funcionalidade nova no lote entre as etapas 4 e 6.
- Quem usa o `pwsh` sem o app muda de requisito (Node), o que é uma quebra de compatibilidade: vai no changelog com a versão correspondente.
- O Pester continua para o `validar-config.ps1` e para a codificação dos arquivos.
