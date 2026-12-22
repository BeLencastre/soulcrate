# Contribuindo com o Soulcrate

## Testes

Rode antes de abrir um pull request. O CI roda os mesmos testes no Windows PowerShell 5.1, no PowerShell 7 e no Node.js.

```bash
powershell -File tests\Invoke-Testes.ps1                 # scripts (Pester 5+; a integração precisa do Node.js)
powershell -File tests\Invoke-Testes.ps1 -SemIntegracao  # só os rápidos
cd app && npm ci && npm run check                        # app: lint, formatação, tipos e testes
cd app && npm run test:e2e                                # app: ponta a ponta (abre o app de verdade, com um dublê do docker)
```

**Onde fica cada coisa no `app/`:** `src/main/` tem a entrada e o IPC; as regras por assunto ficam em `services/`, as peças sem regra de negócio (executor de processos, parsers do Docker, filtro de segredos, log, .zip) em `infra/` e os dublês de desenvolvimento e teste em `dubles/`. Em `src/renderer/`, `paginas/` guarda as telas (uma pasta por fluxo), `components/` o que as telas compartilham (com subpastas para o que é de uma tela só) e `lib/` os hooks e o estado. A pasta `tests/` espelha o `src/`: o teste de `src/main/infra/zip.ts` fica em `tests/main/infra/zip.test.ts`, o de `src/shared/motivos.ts` em `tests/shared/motivos.test.ts`. Detalhes em [`app/README.md`](app/README.md#estrutura).

| Arquivo | O que cobre |
| --- | --- |
| `tests/baixar-lista.casos.Tests.ps1` | Os casos das regras sem rede (`app/tests/fixtures/lote/regras.json`), que o `app/tests/motor/regras.test.ts` também lê |
| `tests/baixar-lista.lib.Tests.ps1` | Limpeza e leitura da lista, comparação de arquivos, formato, grafia e catálogo, com os exemplos do README |
| `tests/baixar-lista.Integracao.Tests.ps1` | O lote inteiro (nos dois motores) contra um slskd falso: relatórios, eventos, parada segura, trava, códigos de saída, análise |
| `tests/validar-config.Tests.ps1` | Regras do `.env` e do `slskd.yml` (casos em `app/tests/fixtures/config/casos.json`) |
| `tests/Repositorio.Tests.ps1` | Codificação: `.ps1` com acento precisa de BOM; `.bat` só com ASCII |
| `tests/soulbeet/test_pastas.py` | Nome das pastas do beets (`pastas.py`): primeiro artista e gênero unificado. Roda com `python -m unittest discover -s tests/soulbeet` (Python 3.11+, sem o contêiner) |

**Mudou o download em lote?** Enquanto os dois motores existirem ([ADR 0009](docs/adr/0009-motor-do-lote-em-typescript.md)), toda mudança vai nos dois: `app/src/motor/` e `baixar-lista.ps1`/`baixar-lista.lib.ps1`. Depois de mexer em `app/src/motor/`, rode `npm run motor` e commite o `baixar-lista.mjs` gerado (um teste confere). Os testes de integração rodam contra o motor novo com:

```powershell
$env:SOULCRATE_TESTE_MOTOR = 'typescript'; powershell -File tests\Invoke-Testes.ps1; $env:SOULCRATE_TESTE_MOTOR = $null
```

As regras sem rede têm os casos num arquivo só, lido pelos dois: mudou uma, ajuste `tests/CasosRegras.ps1` e rode `powershell -File tests\Gerar-Casos-Regras.ps1`.

Sem os parâmetros novos (`-Eventos`, `-ArquivoParada`, `-IdExecucao`, `-SoAnalisar`), a tela e os arquivos de `lotes/` precisam continuar iguais. Se o protocolo de eventos mudar, atualize [`docs/eventos-lote.md`](docs/eventos-lote.md), os tipos em `app/src/shared/` e regenere as fixtures:

```bash
powershell -File tests\Gerar-Fixtures.ps1
```

**Mudou as regras de formato ou uma opção do lote** (`Test-File` no `baixar-lista.lib.ps1`, parâmetros do `baixar-lista.ps1`)? Ande junto com: os testes de `tests/baixar-lista.lib.Tests.ps1` e da integração; a tabela "Decida pelo motivo" e a seção de opções do **README**; `app/src/shared/opcoes-lote.ts` (opções, grupos e receitas), `motivos.ts` (o texto exato de cada recusa e a opção que ela sugere) e `mensagens.ts`. Os testes `motivos.test.ts` e `opcoes-lote.test.ts` conferem o README contra o código, então eles avisam se um dos lados ficou para trás. Opção que sai do script vira "obsoleta" em `OPCOES_OBSOLETAS` (aceita sem erro, sem efeito), em vez de quebrar comandos e rascunhos antigos.

Ao regenerar as fixtures com `Gerar-Fixtures.ps1`, as datas dos eventos saem com o horário do dia. Os testes do app usam datas e durações fixas; mantenha o `run.start` das fixtures no horário que os testes esperam (`2026-10-07T15:48:09.420-03:00` em `eventos-completo.jsonl`) deslocando todas as datas por igual, e ajuste só as durações que os testes conferem.

**Mudou uma tela do app?** Regenere as capturas do README (abrem o app com dados de demonstração e gravam em `docs/img/`) e confira o resultado antes de commitar:

```bash
cd app && npm run capturas
```

**Vai publicar uma release?** Rode o [roteiro de teste manual](docs/roteiro-manual.md) com a stack real e siga [`docs/distribuicao.md`](docs/distribuicao.md#7-publicar-uma-versão).

## Codificação dos arquivos

- `.ps1` com acentos: **UTF-8 com BOM**. O Windows PowerShell 5.1 lê arquivo sem BOM como ANSI e quebra em silêncio (o teste `Repositorio.Tests.ps1` pega isso).
- `.bat`: só ASCII, com CRLF (`.gitattributes`).
- O resto: UTF-8 sem BOM.

## Commits

O histórico segue o [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/), em português:

```text
<tipo>(<escopo opcional>): <resumo no imperativo ou descritivo, minúsculo>

<corpo opcional: o quê e por quê>
```

| Tipo | Quando |
| --- | --- |
| `feat` | Funcionalidade nova para o usuário |
| `fix` | Correção de bug |
| `docs` | Só documentação |
| `test` | Só testes |
| `refactor` | Mudança de código sem mudar o comportamento |
| `chore` | Manutenção (dependências, configuração, CI) |

Escopos usados: `lote` (download em lote), `stack` (compose, Dockerfile, configuração), `app`, `deps` (dependências).

Também valem os tipos `perf`, `build`, `ci`, `style` e `revert` do padrão. O hook `commit-msg` (em `.githooks/`) confere o formato. O `npm ci` do app ativa os hooks; para ativar à mão, rode `git config core.hooksPath .githooks`.

## Dependências

Toda dependência fica mapeada em [`docs/dependencias.md`](docs/dependencias.md), com o motivo registrado em [`docs/dependencias.justificativas.json`](docs/dependencias.justificativas.json). A política para adicionar uma está no [`CLAUDE.md`](CLAUDE.md#dependências). Mexeu em um manifesto (`app/package.json`, `docker-compose.yml`, `Dockerfile`, workflows, `#Requires` dos testes)?

```bash
node scripts/dependencias.mjs          # refaz o mapa; dependência nova ganha motivo PENDENTE
node scripts/dependencias.mjs --check  # o que o pre-commit e o CI conferem
```

Preencha o `motivo` e commite o manifesto, o mapa e os motivos juntos. O CI recusa mapa desatualizado, motivo `PENDENTE` e licença de runtime fora da lista permissiva sem `licencaRevisada`.

Mudanças que quebram compatibilidade (parâmetro removido, formato de evento alterado, variável nova obrigatória no `.env`) levam `!` depois do tipo (`feat(lote)!: ...`) e uma linha `BREAKING CHANGE:` no corpo.

## Versões e changelog

- A **stack** tem a versão no arquivo [`VERSION`](VERSION) (SemVer). Mude-a quando mudar algo em `docker-compose.yml`, `soulbeet/`, `slskd/slskd.example.yml`, `.env.example` ou nos scripts.
- O **app** tem a versão própria em `app/package.json` (independente da versão da stack).
- Registre as mudanças visíveis em [`CHANGELOG.md`](CHANGELOG.md), na seção "Não lançado".
- **Mudar um arquivo da stack muda o que o app instala nas pastas dos usuários**: o app novo troca o que ninguém editou e deixa um `.novo` ao lado do que foi editado ([`docs/distribuicao.md`](docs/distribuicao.md#4-atualização-dos-arquivos-da-stack)). Se o arquivo é novo (ou deixou de existir), ajuste a lista `app/src/shared/stack-arquivos.ts`; o teste `pasta-service.test.ts` confere que ela anda junto com o repositório.
- **Lançar uma versão do app**: ajuste `version` em `app/package.json` (e em `app/package-lock.json`), a `VERSION` se a stack mudou, atualize o `CHANGELOG.md` e o README (versões e capturas), abra o pull request e, com ele na `main`, crie a tag `v<versão>` e envie. O passo a passo, o teste de instalar → atualizar → desinstalar e a assinatura estão em [`docs/distribuicao.md`](docs/distribuicao.md#7-publicar-uma-versão).
