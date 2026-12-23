# Registros de decisão de arquitetura (ADR)

Um ADR guarda uma decisão de arquitetura: o contexto, o que foi decidido e as consequências. Ele existe para que a próxima pessoa (ou o próximo agente) entenda **por que** o sistema é como é antes de mudar. O formato segue o [MADR](https://adr.github.io/madr/), resumido.

**Quando escrever:** tecnologia ou dependência estrutural nova, mudança de camada ou de fronteira entre processos, mudança de protocolo ou de formato persistido, ou qualquer trade-off difícil de desfazer. Investigações que embasam uma decisão entram no próprio ADR (ou, se viram contrato com um serviço de terceiros, num documento de referência, como [`../apis-da-stack.md`](../apis-da-stack.md)).

**Como:** copie o modelo abaixo para `NNNN-titulo-em-kebab-case.md`, com o próximo número. Um ADR aceito não é reescrito. Se a decisão mudar, escreva um novo ADR que o substitui e marque o antigo como "Substituído por NNNN".

| Nº | Decisão | Status |
| --- | --- | --- |
| 0001 | Memória do repositório e mapa de dependências com hooks | Aceito, implementado e arquivado |
| 0002 | Modo DJ e Modo Dev: uma preferência que muda só o que aparece | Aceito, implementado e arquivado |
| 0003 | App desktop: decisões da primeira versão | Aceito, implementado e arquivado |
| [0004](0004-playlists-no-rekordbox-pelo-rekordbox-xml.md) | Playlists no Rekordbox pelo rekordbox XML, sem tocar no banco do Rekordbox | Proposto |
| 0005 | Organização do disco e do Rekordbox escolhidas no app, de forma independente | Aceito, implementado e arquivado |
| [0006](0006-versao-da-faixa-e-formato-como-regras-obrigatorias.md) | Versão da faixa (com a duração) e formato como regras obrigatórias, com o motivo da recusa separado por regra | Aceito |
| [0007](0007-subgenero-na-pasta-com-beatport.md) | Subgênero na pasta e no Rekordbox, com o Beatport (pela conta do usuário) como fonte e regras locais de reserva | Aceito |
| [0008](0008-lista-fechada-de-generos-e-subgeneros.md) | Lista fechada de gêneros e subgêneros, com todos os do Beatport, a escolha do DJ e um fluxo só para classificar e reorganizar | Aceito |
| 0009 | Motor do download em lote em TypeScript, em etapas e com os mesmos contratos | Aceito, implementado e arquivado |
| [0010](0010-refinamento-visual-do-app.md) | Refinamento visual do app: alturas, espaçamentos e estouros | Aceito |

**Arquivados:** os ADRs 0001, 0002, 0003, 0005 e 0009 já estão implementados e saíram da pasta (foram para fora do repositório). O texto continua no histórico do git, por exemplo `git show 3602116:docs/adr/0002-modo-dj-e-modo-dev.md` (o 0009, em `git show 39a72b7:docs/adr/0009-motor-do-lote-em-typescript.md`). Os números não são reaproveitados: o próximo ADR é o 0011.

## Modelo

```markdown
# NNNN. Título da decisão

- Status: Proposto | Aceito | Substituído por NNNN
- Data: AAAA-MM-DD

## Contexto

O problema, as forças em jogo e as restrições.

## Decisão

O que foi decidido, na voz ativa ("Usamos X para Y").

## Alternativas consideradas

- Opção A: por que não.
- Opção B: por que não.

## Consequências

O que fica mais fácil, o que fica mais difícil e o que precisa ser acompanhado.
```
