# 🧪 Testes automatizados no GitHub Actions

> Reescrito em 31/ago/2026. A versão anterior descrevia a suíte completa como
> "manual" — hoje ela roda sozinha, automaticamente, logo depois do smoke
> passar (job `sistema_completo` dentro do próprio workflow `smoke.yml`). Se
> algo aqui divergir do que está em `.github/workflows/`, os arquivos mandam.

## Os 4 workflows

| Workflow | Arquivo | O que faz | Quando roda | Duração |
|---|---|---|---|---|
| **Smoke Test** | `smoke.yml` | **Job `smoke`** (portão, máx. 5 min de teste): cenários `@smoke`, o caminho que não pode quebrar. **Job `sistema_completo`**: **só roda se o smoke passar**; começa pelo *sanity* (cenários das telas mexidas no pacote) e, se ele passar, roda o resto do `@sistemaCompleto`. **Job `producao`**: só no push da `main`, confere o site de produção depois que a Vercel publica (só leitura). **Job `relatorio`**: abre issue para cada falha e manda UM e-mail. | Todo push e PR em `main`/`develop`, ou manual | smoke: ~4 min · completo: ~40 min · produção: ~3 min |
| **Trava de ambiente** | `trava-ambiente.yml` | Confere que a trava que impede produção de subir apontando para o banco de DEV continua funcionando. Não usa banco, nem navegador, nem segredo. | Todo push e PR | ~12 s |
| **E2E Tests (suíte completa - manual)** | `e2e-tests.yml` | A suíte Playwright completa (permissões, segurança, performance, stress — fora do BDD). Fica manual porque cobre um tipo de teste diferente do BDD e ainda não foi toda revisada. | **Só manual** (Actions → Run workflow) | 10-60 min |
| **Reset do banco de DEV** | `reset-dev.yml` | Substitui o banco de DEV por uma cópia de produção com os dados pessoais mascarados (issue #36). Precisa dos secrets `PROD_DB_URL` e `DEV_DB_URL` — passo a passo em [RESET_DEV.md](./RESET_DEV.md). | Domingo às 3h (Brasília) ou manual | poucos min |

### Relatório final padronizado (28/dez/2026)

O e-mail e o Summary do CI agora trazem, além das rodadas de tela, um quadro **"Qualidade, segurança e outros testes"**. Como funciona (e como reaproveitar em outros projetos):

1. Cada tipo de teste grava um JSON pequeno no formato de `scripts/ci/lib/secao.cjs` (`secao`, `titulo`, `status`, `resumo`, `numeros`, `detalhes`, `ambiente`, `commit`, `run`). Status possíveis: `passou`, `falhou`, `aviso`, `nao-rodou`, `cancelado-por-limite`, `nao-se-aplica`.
2. `qualidade.yml` e `seguranca.yml` são chamados pelo `smoke.yml` (workflow reutilizável), então entram na **mesma rodada** e o job `relatorio` baixa os JSONs (`secoes-*`).
3. `scripts/ci/lib/secoes.cjs` define a lista fixa de seções. Seção fixa que não gerou resultado aparece **cinza ("não rodou")**, nunca some; as ainda não implementadas vão numa linha só ("Ainda não implementados"); carga/stress avisam "não se aplica a PROD".
4. Seção `falhou` deixa o pacote **FALHOU** (assunto do e-mail, issue e barreira para a `main`). `aviso` não barra.
5. Para outro projeto: copiar `scripts/ci/lib/secao.cjs` + `secoes.cjs`, ajustar a lista `SECOES_PADRAO` e fazer cada workflow gravar o JSON e subir o artefato `secoes-<nome>`.

### Segurança (28/dez/2026, auditoria dos testes)

| Workflow | Arquivo | O que faz | Quando roda |
|---|---|---|---|
| **Seguranca** | `seguranca.yml` | `npm audit` (dependências de produção) e Gitleaks (segredos no código e no histórico). Cada passo grava uma "seção" em JSON (`scripts/ci/lib/secao.cjs`), o formato padrão do relatório. Por enquanto a auditoria só **avisa** (há falhas antigas a corrigir); com `AUDIT_BARRAR=sim` ela passa a barrar. Segredo achado sempre falha. | Push/PR em `main`/`develop` e toda segunda |
| **Qualidade** | `qualidade.yml` | `npm run lint`, `npm run tipos` (tsc) e os testes unitários com cobertura (`npm run test:cobertura`). Lint com aviso só avisa; erro de lint, de tipo ou teste unitário falhando barra. A cobertura hoje só mede (linhas ~24% em `src/lib` + `src/services`, ramos ~78%); a meta mínima fica em `COBERTURA_MINIMA`. | Push/PR em `main`/`develop` |
| **CodeQL** | `codeql.yml` | Análise estática do código (SAST). Resultado em Security > Code scanning. | Push, PR para `main` e toda segunda |
| **Dependabot** | `dependabot.yml` | Abre PR para `develop` com atualizações de dependências (agrupadas, semanal). | Semanal |

Os quatro são independentes e podem rodar ao mesmo tempo (atenção: se o
reset do DEV rodar junto com os testes, os testes daquele push podem falhar —
é só rodar de novo), exceto os dois jobs
de `smoke.yml`: o `sistema_completo` só começa quando o `smoke` termina e
passa (`needs: smoke`).

## As rodadas, e o que acontece quando uma falha (issue #157, 07/dez/2026)

**1ª rodada — Smoke (`@smoke`), no máximo 5 minutos.** O caminho que não
pode dar errado de jeito nenhum: o sistema no ar, entrar, cadastrar imóvel e
inquilino, criar locação, **receber aluguel**, receber caução e rescindir
(lista completa em [e2e/SMOKE.md](../e2e/SMOKE.md)). Se passar de 5 minutos,
o próprio passo falha — smoke lento também é problema.

**Se o smoke falhar, o pacote é barrado e a 2ª rodada NÃO roda.** É a prática
consagrada para o smoke ("teste de verificação do pacote", *Build Verification
Test*): se o básico quebrou, o pacote é rejeitado ali. Rodar mais 40 minutos
num pacote que já se sabe quebrado só gasta tempo e gera dezenas de falhas em
cascata (todas pela mesma causa), escondendo o problema real. Isso substitui a
decisão de 07/set/2026, quando a 2ª rodada rodava sempre.

**2ª rodada — Sanity + Sistema completo (`@sistemaCompleto`).**
1. **Sanity:** primeiro rodam só os cenários das **telas mexidas no pacote**
   (o script `scripts/ci/telas-afetadas.js` olha os arquivos alterados e
   escolhe as tags de página: mexeu em `payments.tsx` → `@pagamentos`). Se o
   sanity falhar, o resto não roda (mesma regra do smoke). Se o pacote só
   mexeu em documentação/CI, ou em algo geral (Layout, componentes de tela),
   não há sanity e roda tudo.
2. **Restante:** todas as outras regras de negócio, sem repetir o que o
   sanity e o smoke já rodaram.

**Produção (só push na `main`).** Depois que a Vercel publica, o job
`producao` abre https://duvoenterprise.com.br e confere: site no ar, página
pública sem erro, não é o ambiente de teste, login abre, área restrita e API
recusam quem não está logado. **Só leitura**: o job nem recebe a chave do
banco. Criar e apagar massa própria em produção é a fase 2 (issue #15).

## Como mover um cenário entre as rodadas

O que decide em qual rodada um cenário roda é a marca escrita acima dele, no
arquivo `.feature`: `@smoke` ou `@sistemaCompleto`. Não existe pasta
separada.

- Um cenário da rodada 2 que precisa de resposta mais rápida (por exemplo,
  proteger um bug crítico recém-corrigido): troque `@sistemaCompleto` por
  `@smoke`.
- Um cenário `@quebrado` (defeito conhecido do teste, não do sistema) que foi
  consertado: troque `@quebrado` por `@sistemaCompleto`.

Cada arquivo `.feature` também carrega uma tag de página (`@imoveis`,
`@locacoes`, `@rescisao` etc. — ver [e2e/SMOKE.md](../e2e/SMOKE.md)), útil
para rodar só os cenários de uma tela:

```
npx cucumber-js --config e2e/cucumber.config.cjs --tags "@rescisao"
```

## Rodando na sua máquina

```bash
npm run test:smoke                    # sobe a aplicação e roda os cenários @smoke
npm run test:completo                 # sobe a aplicação e roda os cenários @sistemaCompleto
npm run test:bdd:smoke                # só os cenários @smoke, com a aplicação já rodando
npm run test:bdd:sistemaCompleto      # só os cenários @sistemaCompleto, com a aplicação já rodando
npm run test:bdd                      # a suíte BDD inteira (as duas rodadas juntas)
npm run test:e2e                      # a suíte Playwright completa
```

`npm run test:smoke` e `npm run test:completo` fazem tudo sozinhos: compilam
(se precisar), sobem a aplicação, esperam ela responder, rodam os cenários em
paralelo e derrubam a aplicação no fim. Ver `scripts/smoke.js`.

## Node 22, não 20

O Cucumber 13 só funciona em Node 22, 24 ou 26+. Com Node 20 ele nem começa:

```
Cucumber can only run on Node.js versions 22 || 24 || >=26.
```

Os workflows usam Node 22. Se você criar um workflow novo que rode testes,
use 22 também.

## Configuração: os 3 secrets do Supabase

Os testes usam o banco de **DEV**. Em **Settings → Secrets and variables →
Actions**, precisam existir:

| Secret | Onde encontrar |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API → anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API → service_role key |

⚠️ A `service_role` dá acesso total ao banco: nunca vai para o código, só
para os secrets. E os três devem apontar para **DEV**, nunca para produção —
os testes criam e apagam dados. Qual banco pertence a qual ambiente está em
`supabase-environments.json`.

## Lendo o resultado

Actions → clique na execução. Cada passo pode ser aberto e mostra o log.

⚠️ Resolvido em 02/set/2026 (issue #68): o Smoke Test (job `smoke`) sempre
guarda um artefato chamado `smoke-report`, e o Sistema Completo (job
`sistema_completo`) sempre guarda `sistema-completo-report` — passando ou
falhando, não só quando quebra como era antes. Os dois trazem o relatório em
HTML, o JSON e os screenshots das falhas (quando houver).

⚠️ O `.html` cru gerado pelo Cucumber (o que vem dentro desse artefato) usa
um bundle de JavaScript pesado — em alguns navegadores/computadores, abrir
esse arquivo direto (duplo-clique, sem servidor) pode ficar em branco (foi o
que aconteceu com o Cadu em 03/set/2026 tentando abrir um desses). Esse
`.html` continua existindo pra quem quer o detalhe de cada passo, mas **não
é mais o jeito recomendado de olhar o resultado** — use o link do e-mail ou
o resumo do run (próxima seção), que são HTML+CSS simples e abrem em
qualquer navegador.

Uma observação que vale mais que qualquer relatório: **a mensagem quase
sempre está no log do passo que ficou vermelho**, em texto claro.

## Relatório: issues automáticas e UM e-mail (issue #157)

O job `relatorio` roda no fim de cada ciclo e faz três coisas
(scripts em `scripts/ci/` e `scripts/enviar-relatorio-email.js`):

1. **Evidências** (`preparar-relatorio.js`): a evidência de TODO cenário e o
   vídeo de quem falhou são publicados no Storage do Supabase de DEV, em
   `ci-reports/<run_id>/evidencias/`. Desde 07/dez/2026 (issue #159) a
   evidência é tirada **no último passo de validação** ("Então/E"), não no fim
   do cenário: se a validação é na tela, vai a foto da tela; se é no banco de
   dados ou na resposta do servidor, vai uma **ficha de conferência** (o que foi
   conferido + dados lidos do banco naquele instante). Quem falha tem a foto no
   passo que falhou. Quem decide "tela ou dados" é
   `e2e/helpers/classificarPassos.ts`, lendo o código do step definition.
   A página do relatório é uma **lista**: clicar no título abre os passos do
   BDD; clicar no passo marcado com 📷 mostra a evidência.
2. **Issue por falha** (`abrir-issues-de-falha.js`): cada cenário que falhou
   vira uma issue com o rótulo `ci-falha`, com passo a passo (✅/❌ por
   passo), erro, **massa usada** (o que o cenário criou, anexado pelo
   `hooks.ts`; senhas e tokens mascarados), pré-requisitos de massa (os
   passos "Dado"), foto, vídeo e o comando para rodar só aquele cenário.
   - Se já existe issue **aberta** do mesmo cenário, não abre outra e não
     comenta (comentário gera e-mail do GitHub): só atualiza a linha
     "Última falha" da issue.
   - No máximo 5 issues novas por rodada; o resto vai junto numa issue só
     (muita falha junta quase sempre é uma causa única).
   - Para a issue já entrar no kanban, é preciso um secret `PROJECT_TOKEN`
     (token pessoal do GitHub com permissão de Project). Sem ele, a issue é
     aberta mesmo assim e só falta pôr no quadro.
3. **E-mail** (via Resend, secret `RESEND_API_KEY`), assunto no formato:
   `✅ Projeto D'Uvo Enterprise - DEV - PASSOU` /
   `❌ Projeto D'Uvo Enterprise - PROD - FALHOU` (`main` = PROD, resto = DEV).
   O corpo traz: números da rodada (cenários, passaram, falharam, instáveis,
   % de sucesso, tempo do CI), cada rodada com barra colorida, as falhas com
   o link da issue e do kanban, gráfico do tempo e da taxa de sucesso das
   **últimas 5 rodadas**, os 10 cenários mais lentos e os que mais
   pioraram/melhoraram em relação à rodada anterior, a lista de commits do
   pacote e o link da página com **todos os cenários e suas evidências**
   (`https://duvoenterprise.com.br/api/ci-reports/<run_id>`).

**Teste de desempenho (22/dez/2026):** toda rodada compara o tempo de hoje com a
**média das últimas 4 rodadas anteriores** (só entram rodadas em que o cenário
passou). Fica "mais lento" (🐢) ou "mais rápido" (⚡) só se passar das **duas**
tolerâncias: cenário 30% **e** 2 s; etapa (smoke/completo) 30% **e** 20 s; CI
inteiro 25% **e** 60 s — assim oscilação normal do servidor do GitHub não gera
alarme. Precisa de 2+ rodadas de referência; antes disso aparece "sem base".
É **só aviso**: aparece na aba Summary da rodada (toda rodada) e no e-mail
quando ele é enviado; não reprova o CI e não gera e-mail nem issue a mais.

**Histórico das 5 últimas rodadas:** um arquivo por ambiente na **branch
`ci-historico`** do GitHub (`dev.json` e `prod.json`, mesmo padrão do projeto
projetoOrcamento; desde 22/dez/2026 — antes ficava no Storage, que ainda serve
de semente na primeira rodada). Cada rodada, passe ou falhe, grava aí o tempo
total, o de cada etapa e o **tempo de cada cenário**. Ao guardar a 6ª rodada, a
mais antiga sai — e as evidências dela são apagadas junto. Além disso, a
foto de quem **passou** só fica guardada na rodada mais recente (a cada rodada
nova, as fotos de "passou" das anteriores são apagadas; as de **falha** ficam
enquanto a rodada estiver entre as 5). Motivo: o Storage do DEV é de 1 GB e
uma rodada completa tem ~250 fotos. Por isso, na página de uma rodada antiga,
as fotos de quem passou aparecem quebradas — é esperado.

**Sem bombardeio de e-mail (07/dez/2026):**
- só a última rodada de uma sequência de pushes manda e-mail e abre issue;
  pull request e rodada cancelada não mandam;
- **DEV só manda e-mail quando FALHA ou quando VOLTA a passar** depois de uma
  falha. "Passou" depois de "passou" fica só no histórico. **PROD manda sempre.**
  Rodada manual (Run workflow) também manda sempre;
- a Vercel não comenta mais nos PRs/commits (`"github": {"silent": true}` no
  `vercel.json`) — cada comentário dela virava e-mail do GitHub;
- o que depende da conta do Cadu, não do projeto: o e-mail "Run failed" /
  "PR run failed" do próprio GitHub (github.com/settings/notifications →
  *System* → *Actions* → desmarcar *Email*) e os e-mails das issues abertas
  pelo CI (no repositório, botão *Watch* → *Participating and @mentions*).

Histórico deste e-mail: #69 (primeiro e-mail), #70 e #75 (página servida
pelo próprio site, porque o Storage entrega `.html` como texto; a rota usa a
variável `CI_REPORTS_SUPABASE_URL` da Vercel, que aponta para o Supabase de DEV).

## Problemas comuns

**"Cucumber can only run on Node.js versions..."**
O workflow está com `node-version: '20'`. Troque para `'22'`.

**Um cenário só passa às vezes.**
Não repita até passar. Nenhuma das duas rodadas tem repetição automática de
propósito: cenário instável é cenário com defeito. As causas mais comuns são
depender de um dado que já estava no banco, ou depender do que outro cenário
criou — os cenários rodam **ao mesmo tempo** (2 em paralelo), cada um tem que
criar e validar o próprio dado.

**"Missing required secrets" / variáveis vazias.**
Faltam os 3 secrets acima.

**Dezenas de cenários falham todos com "Usuário ou senha inválidos" no login.**
Sinal de que o reset da senha dos usuários de teste (admin/financeiro/gestão)
não foi confirmado antes dos cenários começarem — ver
`e2e/support/seed-test-users.ts` (issue #65). Desde 02/set/2026 esse reset
roda uma vez, fora do Cucumber, antes dos cenários (`scripts/smoke.js` chama
o script antes de `cucumber-js`); se mesmo assim aparecer esse padrão de
falha em massa, o log do passo "Rodar o..." mostra `[seed] Falha ao preparar
os usuários de teste: ...` com o motivo exato.

**"Build failed".**
Rode `npm run build` na sua máquina; o erro é o mesmo.

**O job `sistema_completo` nem começou.**
Ele só roda se o job `smoke` passar (`needs: smoke`). Veja o log do `smoke`
primeiro.

## Escrevendo testes novos

Os testes deste projeto são **BDD**: cenários escritos em português
(Dado/Quando/Então) nos arquivos `e2e/features/*.feature`, com os passos
implementados em `e2e/step-definitions/`.

Antes de inventar um passo novo, **procure em `e2e/step-definitions/common.steps.ts`**
— quase tudo o que se precisa (clicar, preencher, ver botão, fazer login, ver
o dashboard) já existe. Repetir um passo com outro nome cria dialeto e, se o
texto colidir, o Cucumber acusa "ambiguous step".

Todo cenário novo precisa de exatamente uma marca de rodada — `@smoke` ou
`@sistemaCompleto` — mais a tag de página do arquivo (herdada
automaticamente, não precisa repetir). Regras para um cenário entrar no
`@smoke` em vez do `@sistemaCompleto`:

1. **Rápido** — a rodada inteira tem que terminar em poucos minutos.
2. **Confiável** — se só passa às vezes, está com defeito.
3. **Cria o próprio dado** — nunca depender do banco nem de outro cenário.
4. **Crítico** — se quebrar, para o sistema ou perde dinheiro. Detalhe de
   regra de negócio (mais uma variação de cálculo, mais um filtro) é
   `@sistemaCompleto`, não `@smoke`.

## Documentação relacionada

- [e2e/SMOKE.md](../e2e/SMOKE.md) — como as duas rodadas funcionam, o esquema de tags completo e a história dos defeitos encontrados
- [e2e/README.md](../e2e/README.md) — guia geral dos testes
- [e2e/COMANDOS.md](../e2e/COMANDOS.md) — comandos
- [DEPLOYMENT.md](./DEPLOYMENT.md) — deploy e a trava de ambiente
- [RESET_DEV.md](./RESET_DEV.md) — reset semanal do DEV a partir de produção (dados pessoais mascarados)

## Os testes não deixam resíduo no banco de DEV (27/dez/2026)

Cada rodada (smoke e sistema completo) faz isto:

1. **Antes dos testes:** `scripts/ci/massa.js salvar` conta as linhas de todas as tabelas e os arquivos do Storage.
2. **Durante:** todo dado criado leva o selo `[E2E]` e é apagado ao fim (e no começo da rodada seguinte, caso a anterior tenha sido cortada).
3. **Depois (sempre, mesmo se os testes falharem):** `npm run limpar:restos` apaga o que o selo não alcança: usuários descartáveis `…e2e…@teste.*`, auditoria e liberações das contas de teste, auditoria automática (sem usuário) e arquivos do Storage nascidos durante a rodada.
4. **Conferência:** `scripts/ci/massa.js comparar` mostra a tabela "antes x depois" no resumo da rodada no GitHub. Se alguma tabela ou o Storage **cresceu**, o passo fica vermelho.

Só roda contra o banco de DEV (trava em `supabase-environments.json`). Produção nunca é tocada.
