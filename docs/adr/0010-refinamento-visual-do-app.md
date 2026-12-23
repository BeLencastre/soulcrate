# 0010. Refinamento visual do app: alturas, espaçamentos e estouros

- Status: Aceito
- Data: 2026-12-23

## Contexto

A auditoria cobriu o renderer (`app/src/renderer/`: `estilos.css`, telas e componentes). O app foi compilado e fotografado
com dados de demonstração em 960×620 (o mínimo da janela), 1280×840 (o padrão) e 1920×1080, medindo os elementos que
passam da própria caixa. O restante veio da leitura do código.

Caminhos deste documento são relativos a `app/src/renderer/`. **[visto]** = confirmado na captura ou na medição;
**[código]** = deduzido das classes, a confirmar na execução.

Problemas encontrados:

1. **Conteúdo vazando ou escondido.** No Início (1280), "saudável" sai do cartão "Serviços saudáveis". Na Biblioteca
   (1280 e 960), as colunas "Formato" e "Ações" ficam fora da vista. No detalhe do Histórico (960), o mesmo com as ações.
2. **Janela baixa (960×620).** A barra lateral ganha rolagem própria, ao lado da rolagem da tela. Em Configurações, o menu
   de seções passa para cima do conteúdo e empurra tudo para fora da primeira tela.
3. **Alturas que não batem na mesma linha.** `.inp` tem 42px e `.btn` 40px; busca com 36px ao lado de chips com 34px.
4. **Texto longo sem quebra** (nome de lista, caminho, URL) em títulos, cartões e diálogos.
5. **Pequenas diferenças entre telas irmãs:** paddings, raios e tamanhos de título.

## Decisão

Corrigimos só dimensão, espaçamento, alinhamento e quebra de texto. Não mudam a ordem dos elementos, a lógica, as cores, as
fontes nem os textos.

Padrões adotados, todos com utilitários do Tailwind v4 e classes já existentes em `estilos.css`:

| Assunto | Regra |
| --- | --- |
| Altura de controles | Três degraus: 32px (`.btn-sm`), 34px (chips de filtro e o que fica ao lado deles), 40px (`.btn`, `.inp`, campos e selects) |
| `.inp` | Passa de 42px para 40px em `estilos.css`, em vez de acertar botão por botão |
| Texto longo | `min-w-0` no item flex ou de grade, e `break-all` para caminho e nome de arquivo, `break-words` para frase. `truncate` só com `title` |
| Ícones, LEDs, rádios e caixas | Sempre `shrink-0` |
| Grades de tabela | A soma das colunas mínimas cabe em 616px (área útil em 960 com barra de rolagem) sempre que as colunas permitirem |
| Cabeçalho de coluna | Alinhado como o conteúdo da coluna |
| Diálogos | `p-6`, `rounded-[10px]`, altura máxima que cabe na janela |
| Cartões lado a lado | Mesmo padding |

Valores entre colchetes só onde não há token (colunas de grade e limites de quebra).

## Plano de ação

### 1. Alta: conteúdo escondido ou quebrado

| Arquivo | Problema | Correção |
| --- | --- | --- |
| `paginas/Inicio.tsx` (etapas) | [visto] linha do serviço vaza do cartão; chip longo aperta o rótulo | `@container` no cartão; na linha, `flex-wrap` e o estado em linha própria (`w-full pl-4`) até o cartão ter 200px (`@min-[200px]:ml-auto @min-[200px]:w-auto @min-[200px]:pl-0`). Cabeçalho com `flex-wrap` |
| `paginas/Biblioteca.tsx` (tabela) | [visto] exige 744px e recebe ~630px | Colunas `40px minmax(80px,1.1fr) minmax(96px,1.6fr) 44px 68px minmax(124px,1.4fr) 72px 82px`, `larguraMinima={606}`, sem `pr-2` nas ações |
| `paginas/historico/Detalhe.tsx` (tabela) | [visto] exige 800px; ações escondidas em 960 | Colunas `minmax(188px,1fr) minmax(130px,1.6fr) minmax(158px,2fr) 140px`, `larguraMinima={616}` |
| `paginas/historico/Historico.tsx` | [visto] `min-w-[900px]`: em 960 "Fim" e as ações somem | `min-w-[630px]`, resultado `w-[180px]`, ações com `flex-wrap justify-end`, lista com `break-all` |
| `components/biblioteca/DialogoRemover.tsx` | [código] `top` + `max-h` passam do fim da janela e cortam os botões | `max-h-[calc(100vh-min(96px,8vh)-24px)]` |
| `paginas/Servicos.tsx` (logs) | [código] `min-h-[600px]` deixa o painel crescer sem limite e o "Seguir" não rola | `h-[600px]` |
| `components/configuracoes/secoes-config.tsx` | [código] botão "Usar <caminho>" estoura a caixa de aviso | `h-auto max-w-full py-1.5 text-left leading-snug whitespace-normal break-all` |
| `paginas/assistente/PassoRevisao.tsx` | [código] caminho longo é cortado | `grid-cols-[200px_minmax(0,1fr)]` e `min-w-0 break-all` no `dd` |

### 2. Média: janela pequena e alinhamento

| Arquivo | Problema | Correção |
| --- | --- | --- |
| `components/BarraLateral.tsx` | [visto] rolagem própria em 960×620 | Em altura ≤ 660px: `pt-3.5 pb-3 gap-4` |
| `paginas/Configuracoes.tsx` | [visto] menu de seções empilha em 960 | Seção com `flex-[999_1_380px]`; linha da pasta com `flex-wrap` e campo `flex-[1_1_240px]` |
| `estilos.css` (`.inp`) | [visto] campo 42px, botão ao lado 40px | `height: 40px`; os campos `min-h-[44px]` de `DialogoPlaylist` passam a `min-h-[40px]` |
| `paginas/lote/Execucao.tsx` (contadores) | [visto] 7+2 em 1280, "Não achadas" quebra | `@container`; `grid-cols-3`, e 9 em linha com 1180px ou mais; quadradinho `shrink-0` |
| `paginas/lote/Execucao.tsx` (tabela) | [visto] rolagem lateral já em 1280 | `larguraMinima={906}`. Em 960 a rolagem interna continua (sete colunas) |
| `paginas/lote/Lista.tsx` (prévia) | [visto] "Versão" e "Título" cortados com "Aviso" vazia e larga | `40px minmax(90px,1.2fr) minmax(110px,1.6fr) minmax(72px,1fr) minmax(104px,1.1fr)` |
| `paginas/lote/Lista.tsx` (rodapé fixo) | [código] cabeçalho da prévia pode passar por cima; vão no fim da rolagem | `z-20 -mb-12` |
| `estilos.css` (`.ed`) | [código] linha longa do editor é cortada sem rolagem | `overflow-x: auto; overflow-y: hidden`, com a altura reservando a barra |
| `paginas/historico/Diagnostico.tsx` | [visto] em 960 a lista de faixas fica a 360px com vazio ao lado | `@container` no pai; abaixo de 860px, `max-w-none max-h-[240px] overflow-y-auto` |
| `paginas/Biblioteca.tsx` (indicadores) | [visto] 3 + 1 em 960 | `minmax(140px,1fr)` |
| `paginas/Biblioteca.tsx` (botões de pasta/artista) | [código] nome longo é cortado | `max-w-full` e texto com `truncate` e `title` |
| `paginas/lote/Opcoes.tsx` (avançadas) | [código] os botões − + caem para a linha de baixo | rótulo `min-w-[150px]` |

### 3. Baixa: polimento

- **Alinhar cabeçalho ao conteúdo:** "BPM" e "Ações" (Biblioteca) e "Ações" (detalhe do Histórico) à direita.
- **Busca ao lado de chips:** `!h-9` vira `!h-[34px]` (Execução e detalhe do Histórico); selects com `h-10`.
- **Texto longo:** `min-w-0` + quebra nos `h1` com nome de lista (Lista, Opções, Execução, detalhe), `CabecalhoPagina`,
  `ListaTarefas`, `Inicio`, `InicioDj`, `DialogoRemover`, `DialogoManutencao`, `DialogoReprocessar`,
  `AndamentoDaTarefa`, `secoes-app` e `secoes-config`.
- **`shrink-0`:** `FaixaDeAviso`, `PassoPasta`, número do passo no `Assistente`, ícone de aviso em Configurações,
  caixas de marcar em `CartaoOrganizacao`, `FormularioGenero` e `DialogoRemover`; `min-w-0` nos `fieldset` e `aside`.
- **Quebra de linha em linhas apertadas:** `CampoSenha`, cartão da porta em `secoes-config`, chips do log no Início,
  títulos dos checks em Serviços.
- **Consistência:** `p-5` nos cartões lado a lado do Início e do "Sobre"; `gap-5` no cabeçalho da Execução e `gap-6` em
  Configurações; título do assistente `text-[34px]` como as outras telas; logs com `leading-[1.75]`; diálogos com o mesmo
  padding, raio e título; `DialogoBandeja` com `max-h-[85vh] overflow-y-auto`.
- **Contorno de foco** das tabelas para dentro (`focus-visible:-outline-offset-2`); `list-decimal` nos passos do
  `FluxoClassificar`.

### 4. Consolidação (vem das alternativas abaixo)

Entra depois das correções, em commits separados, para o que muda na tela ficar isolado do que não muda.

| Arquivo | Repetição | Correção |
| --- | --- | --- |
| `estilos.css` e os 10 diálogos | A mesma sequência de classes repetida em cada `Dialog.Content` | Classe `.dlg` (posição, borda, raio, fundo, `p-6`, sombra e altura máxima com rolagem). Cada diálogo mantém só a largura, o `gap` e o que for próprio dele |
| `components/ui.tsx` e Lista, Opções, Execução e detalhe do Histórico | O mesmo título com o nome da lista, quatro vezes | Componente `TituloDaLista`, já com `min-w-0` e quebra; o `data-testid="nome-da-lista"` continua |
| Telas e componentes | Mais de 200 espaçamentos em `px` entre colchetes com equivalente exato na escala | `gap-[10px]` vira `gap-2.5`, `gap-[6px]` vira `gap-1.5`, `py-[14px]` vira `py-3.5`, e assim por diante, em `p*`, `m*` e `gap*`. Larguras, alturas e colunas de grade ficam como estão |

## Fora do escopo

- **Tamanhos de fonte intermediários** (10,5, 11,5, 12,5 e 13,5px): vêm do protótipo e não quebram nenhuma caixa.
- **Botões do cabeçalho que descem para baixo do título em 960:** é o `flex-wrap` funcionando. O botão sem borda fica
  recuado 16px nesse caso; mexer exigiria outro desenho do cabeçalho.
- **Capturas do README:** são regeneradas (`npm run capturas`) depois das correções.

## Alternativas consideradas

O dono do projeto aprovou as três, a critério de quem avaliar se valem a pena.

| Alternativa | Veredito | Por quê |
| --- | --- | --- |
| Componentes novos de tabela e cabeçalho | **Em parte** (seção 4) | Entram `.dlg` e `TituloDaLista`, que já se repetem mais de três vezes. Tabela nova não: a `TabelaVirtual` já existe, e a tabela do Histórico é um uso só. `CabecalhoPagina` também já existe |
| Aumentar a janela mínima (`minWidth`/`minHeight`) | **Não** | Pioraria o problema. Um notebook de 1366×768 com o Windows em 125% tem 614px de altura, já menos que os 620px do mínimo atual |
| Padronizar a escala de fontes e espaçamentos | **Em parte** (seção 4) | Os espaçamentos entram, porque a troca é exata e não muda um pixel. As fontes não: arredondar 12,5 e 13,5px muda a identidade e o ponto em que o texto é cortado, sem corrigir defeito |

## Consequências

- As tabelas cabem na largura padrão sem rolagem lateral. Em troca, artista e título são truncados mais cedo na
  Biblioteca (o texto inteiro continua no `title`).
- Na Execução, a grade 3×3 dos contadores ocupa uma linha a mais em 1280 e empurra a tabela uns 90px para baixo.
- Com `.inp` em 40px, todo campo do app fica 2px mais baixo, inclusive no Assistente.
- A consolidação aumenta o diff (dezenas de arquivos) quase sem mudança visível. Conferimos comparando as capturas de
  antes e depois desses commits.
- A classe `.dlg` iguala sombra, borda e raio dos diálogos; o `DialogoRemover` é o que mais muda.
- Cabeçalho e botões com nome longo passam a ocupar duas linhas em vez de estourar.
- Risco: os testes comparam alguns textos e usam o layout nos e2e. Conferimos com `npm run check`, `npm run test:e2e` e
  uma nova rodada de capturas nos três tamanhos. Só o app em 100% de escala do Windows é verificado.
