# Contexto do projeto — leia sempre ao entrar neste repositório

## Sobre o usuário

- Cadu — não é desenvolvedor, precisa de explicações detalhadas e passo a passo, sem pular etapas.
- Usava o Softgen.ai para desenvolver via prompts, mas parou de usar (custo alto) em agosto de 2026. Todo resíduo do Softgen no código (script de monitoramento, pasta `.softgen/`, scripts de sync, dependência `@softgenai/element-tagger`) já foi removido do projeto. Agora desenvolve com ajuda do Claude (chat + Claude Code).

## O sistema

- Sistema de gerenciamento de locações de imóveis: propriedades, inquilinos, contratos de locação, recebimentos/pagamentos, caução, dashboard financeiro, geração de contratos/recibos.
- Stack: Next.js 15 (Pages Router) + TypeScript, Supabase (banco, auth, storage de anexos), Tailwind CSS + shadcn/ui.
- Deploy: Vercel — publica automaticamente a nova versão em produção a cada push no GitHub.
- Repositório: https://github.com/CaduCondo/sistemaDuvoEnterprise

## Ambiente do usuário

- Editor: VS Code, com a extensão Claude Code instalada.
- Supabase: bancos de dados separados de dev e prod (atenção: alguns campos já divergiram de tipo entre os dois bancos — ver ticket "attachments de deposit_installments" no kanban — sempre confirmar o schema real antes de escrever SQL para produção).
- Kanban de tarefas: **GitHub apenas** (Issues do repositório `CaduCondo/sistemaDuvoEnterprise` + Project "Sistema DUvoEnterprise", github.com/users/CaduCondo/projects/4) — é a fonte de verdade sobre bugs conhecidos e prioridades, não este arquivo. Respeitar a prioridade e a ordem das tarefas de lá; bugs novos que forem aparecendo devem virar issues novas, respeitando a prioridade (não furar fila).
  - **O kanban interno do sistema (`duvoenterprise.com.br/kanban`) foi descontinuado em 10/set/2026** — Cadu avisou para parar de usar. Não criar, atualizar nem consultar mais cards ali. Ele existia por baixo do capô como duas tabelas no Supabase de produção (`kanban_cards`/`kanban_card_tasks`) — a tela em si continua no ar (é uma funcionalidade do próprio sistema), só não é mais o backlog de trabalho do Claude.
- Pasta do projeto conectada diretamente (21/ago/2026): o Claude consegue ler e escrever os arquivos locais do Cadu (a mesma pasta aberta no VS Code) sem precisar passar por Git. Isso significa que o código já aparece atualizado no VS Code do Cadu assim que o Claude termina de mexer — ele não precisa dar `git pull`. `git commit`/`git push` continuam sendo só para levar a mudança para o GitHub/produção (Vercel), e continuam exigindo autorização do Cadu como sempre.

- **DEV online no ar (15/nov/2026):** `https://dev.duvoenterprise.com.br` (branch `develop`) abre com a faixa amarela "AMBIENTE DE TESTE" e título "[TESTE]", e só fala com o banco de DEV (conferido: todas as chamadas vão para `yrknfweilbuwrhzzwnrr.supabase.co`). Produção continua só na `main`.

## Acessos do Claude (conferidos em 20/nov/2026)

| Onde | Link / identificador | Situação |
|---|---|---|
| GitHub (código, issues, Actions) | CaduCondo/sistemaDuvoEnterprise | Leitura e commit OK. Push e apagar branch dependem da política do ambiente (ver abaixo) |
| GitHub Project | github.com/users/CaduCondo/projects/4 | Autorizado a criar/atualizar/fechar/apagar. Sem ferramenta direta; usar issues |
| Supabase PROD | alvghyfbzrpjwhckmkwx | OK pelo conector |
| Supabase DEV | yrknfweilbuwrhzzwnrr | Autorizado; conector precisa enxergar a organização onde ele está |
| Vercel | time d-uvo-enterprise, projeto sistema-duvo-enterprise | Autorizado; conector precisa enxergar o projeto |
| Site de produção / DEV online | duvoenterprise.com.br / dev.duvoenterprise.com.br | Autorizado |

- **Branches:** `main` (produção), `develop` (desenvolvimento) e, desde 22/nov/2026, **`demonstrativos`** (a página Demonstrativos, issue #128, guardada à parte porque ainda precisa de muita análise antes de ir para produção — **não apagar**). Qualquer outra branch deve ser apagada (autorizado pelo Cadu em 20/nov/2026).
  - **Apagar branch é automático (regra do Cadu, 28/dez/2026):** depois que o código de uma branch chega na `main` (produção), a branch é apagada sem ninguém pedir. O workflow `.github/workflows/limpar-branches.yml` faz isso a cada push na `main` e todo dia (só apaga branch sem nenhum commit fora da `main`; nunca apaga `main`, `develop`, `demonstrativos`, `ci-historico`). Toda thread/sessão que levar algo à `main` deve conferir `git branch -r`/lista de branches no fim e, se sobrou alguma incorporada, disparar o workflow (`gh api -X POST repos/CaduCondo/sistemaDuvoEnterprise/actions/workflows/limpar-branches.yml/dispatches -f ref=main`). Se a ferramenta bloquear apagar branch (403), não insistir: o workflow resolve.
  - A `develop` foi recriada a partir da `main` em 22/nov/2026; todo o trabalho dos Demonstrativos (página, motor, Excel, testes, docs, migration `20261122120000_demonstrativos.sql`) está só na `demonstrativos`. Para voltar a ela: `git switch demonstrativos` + `npm install`. As tabelas novas do banco de DEV somem no reset de domingo; reaplicar a migration no DEV antes de testar.
  - A `demonstrativos` não publica no DEV online (que é sempre a `develop`).
- Se um acesso falhar, avisar o Cadu em uma linha dizendo qual conector/permissão falta, sem tentar contornar.

## Regras de trabalho

- Sempre explicar o que vai ser mudado ANTES de mudar, e depois explicar o que foi feito, em linguagem simples (o usuário não programa).
- Respostas curtas, resumidas e diretas ao ponto — sem parágrafos longos nem listas de opções que não serão seguidas. Se for preciso mais detalhe, o Cadu pede.
- Preferir mudanças pequenas e objetivas por vez, fáceis de revisar.
- Anexos (Locação, Recebimento de Aluguel, Recebimento de Caução) sobem para o Supabase Storage (bucket `uploads`), nunca para disco local — o disco do Vercel é efêmero e não persiste entre deploys. Anexos salvos antes dessa migração (URL relativa, tipo `/uploads/arquivo.ext`) apontam para arquivos já perdidos e não têm como ser recuperados.
- Ver também: `SETUP_AMBIENTE_LOCAL.md` na raiz do projeto para mais contexto histórico do setup local.

### Autonomia padrão (não precisa perguntar de novo)

- Está liberado, por padrão, alterar código, testes, documentação e configuração de Git (criar branch, `git add`) sem precisar pedir permissão a cada vez. Se der pra mexer direto no banco (Supabase) com segurança, também está liberado — se não der (sem acesso/credencial), avisar e o Cadu faz essa parte.
- `git commit`: **COMMITAR SEMPRE, SEM PERGUNTAR** (regra do Cadu, 27/ago/2026 — substitui a
  regra anterior de pedir autorização). Todo bug corrigido, feature pronta, parte de feature
  que valha a pena guardar, ajuste de tela, documentação — commita na hora, assim que ficar
  de pé. Não esperar o fim da conversa, não esperar o Cadu pedir, não juntar várias coisas
  num commit só para "não incomodar".
  - Commit **não** é publicação: não sobe nada para o GitHub, não afeta produção, não afeta
    ninguém. É só salvar. O que exige autorização é o `push`, não o commit.
  - Avisar o Cadu **no meio da própria resposta**, em uma linha, dizendo o que foi commitado.
    Não é preciso pedir permissão nem interromper o trabalho para isso.
  - **Por que essa regra existe:** em 26/ago/2026 uma sessão terminou com horas de ajustes de
    tela nunca commitados. O trabalho se perdeu inteiro e o Cadu passou por um susto grande
    achando que três dias tinham sido perdidos. Não deixar trabalho pendente sem commit é
    obrigação do Claude, não do Cadu.
  - Antes de terminar QUALQUER resposta, conferir `git status`. Se houver arquivo modificado,
    commitar antes de responder.
- `git push`: **LIBERADO SEM PERGUNTAR** (regra do Cadu, 05/out/2026 — substitui a regra antiga de pedir confirmação). Se o ambiente tiver credencial do GitHub, o Claude dá o push sozinho. Se não tiver (hoje o shell do computador do Cadu não tem: `git push` falha pedindo usuário), avisar o Cadu em uma linha qual commit está esperando push.
- Isso vale como regra permanente: não é preciso o Cadu repetir essa autorização a cada conversa.
- Para não encavalar pushes enquanto os testes do GitHub Actions de um push anterior ainda estão rodando, o Claude pode ir commitando várias mudanças pequenas (cada uma no seu commit) e dar um push só juntando tudo.
- **Antes de dizer "está no ar", conferir no GitHub que o commit chegou lá** (lista de commits ou de runs do Actions). Em 05/out/2026 um commit ficou só local enquanto o Cadu achava que já tinha subido.

### Autorização total (regra do Cadu, 05/out/2026 — vale sempre)

O Cadu autorizou, de forma permanente, tudo o que for necessário para o
Claude trabalhar sozinho: acessar e alterar a pasta do projeto, **apagar
qualquer arquivo necessário** (inclusive travas `.git/*.lock` que sobram
depois de um commit), commitar, dar push, acessar o sistema de PROD e de
DEV, o banco de dados de PROD e de DEV (Supabase) e o GitHub (issues,
Project, Actions). Não precisa perguntar de novo. Continua valendo o bom
senso: em PROD, preferir sempre o caminho de menor risco (transação, conferir
o registro antes de mudar, script que pode rodar duas vezes sem estragar).

### Duas branches: `develop` (DEV online) e `main` (produção) — regra do Cadu, 11/nov/2026

- **`develop`** é onde o Claude trabalha e onde o Cadu dá push no dia a dia. Cada push
  publica em **https://dev.duvoenterprise.com.br** (Vercel, ambiente Preview, banco de DEV),
  com faixa amarela "AMBIENTE DE TESTE" e [TESTE] no título da aba.
- **`main`** é produção (https://duvoenterprise.com.br, banco de PROD). Só recebe código
  que já passou por `develop`: o Cadu testa no DEV online e, se estiver bom, leva
  `develop` para `main` (merge/pull request no GitHub). Nunca commitar direto na `main`.
- Os testes automáticos (`smoke.yml`) rodam em pushes nas duas branches.
- Antes de qualquer commit, conferir `git branch --show-current` — tem que ser `develop`.

### Só mexer em dado que o próprio Claude criou (regra do Cadu, 09/nov/2026 — vale sempre)

Em QUALQUER banco (PROD ou DEV) e por QUALQUER caminho (SQL, tela, script,
teste, rotina automática): o Claude só altera ou apaga um registro (imóvel,
inquilino, locação, recebimento, usuário, configuração...) se tiver certeza
absoluta de que foi ele mesmo que criou aquele registro. Dado criado pelo
Cadu, pela família ou copiado de produção não se altera — nem para
"mascarar", nem para "arrumar". Se for preciso mudar um dado que não é do
Claude, explicar e pedir para o Cadu antes.

Por que existe: a cópia semanal do DEV trocava o e-mail dos usuários do
sistema por e-mails falsos, e o Cadu ficou dias sem conseguir entrar no DEV.

### Testes automáticos: o que é cada rodada e como evidenciar

- **`@smoke`** = validação RÁPIDA do caminho E2E mais importante, do começo
  ao fim (entrar, cadastrar, criar locação, receber, rescindir...). Serve
  para achar erro GRAVE no caminho principal. Poucos cenários.
- **`@sistemaCompleto`** = valida TODAS as regras de negócio, cada variação.
- **Meta: 100% verde nas duas.** Todo vermelho tem causa medida (log, print,
  vídeo, banco) — nunca "corrigir por dedução".
- **Evidência obrigatória** (já implementada em `e2e/step-definitions/hooks.ts`):
  - cenário que PASSA → evidência **logo depois do último passo de validação**
    (o momento que prova o título do cenário — regra do Cadu, 07/dez/2026,
    issue #159): validação na tela = print da tela; validação no banco =
    "ficha de conferência" com os dados lidos (`e2e/helpers/evidencia.ts`).
    Nunca o painel inicial sem relação com o cenário;
  - cenário que FALHA → print no passo que falhou + **vídeo** do passo a passo
    até o erro (anexo no relatório + `e2e/reports/screenshots|videos/FALHOU-*`).
  Se algum cenário ficar sem essa evidência, corrigir o hook — não é opcional.
- **Bug do SISTEMA achado por teste** → abrir issue no GitHub na hora
  (contexto, causa, tarefas, BDD, link do vídeo/run do Actions), adicionar
  ao Project e colocar na posição da fila que a gravidade pedir (dinheiro
  errado em produção vai pro topo). Bug do TESTE → corrigir o teste.
- **Depois de todo push:** conferir o GitHub Actions (smoke e completo),
  comparar com a rodada anterior, separar o que é falha nova do que já
  existia, e agir — sem o Cadu precisar pedir.
- **Além do Actions, testar também** a mudança de verdade (tela de PROD/DEV
  pelo navegador, consulta no banco) antes de dar o item por concluído.

### Fluxo padrão para bug/feature novo encontrado

Regra do Cadu (vale sempre, sem precisar pedir de novo): "crie o ticket
explicando exatamente o que é o erro, o que deve ser feito como tarefas
e que tenha os critérios de aceitação, escritos em BDD para que seja
testado os cenários. Atualize a documentação e os manuais caso necessário
para que tudo sempre reflita a realidade."

Desde 10/set/2026, "o ticket" é só a issue do GitHub — o kanban interno
foi descontinuado (ver "Ambiente do usuário" acima). Na prática, isso
significa:

1. Criar a issue no GitHub (`CaduCondo/sistemaDuvoEnterprise`), com label e adicionada ao Project "Sistema DUvoEnterprise", explicando exatamente o que é o erro (contexto + causa raiz, com arquivo/linha se já identificada no código) e o impacto, respeitando a prioridade da fila (não furar).
2. Listar as tarefas necessárias para corrigir.
3. Escrever os critérios de aceitação em BDD/Gherkin (Dado/Quando/Então), cobrindo os cenários que precisam ser testados.
4. Ao implementar a correção, manter a issue atualizada (status e conteúdo) — se algum critério de aceitação mudar durante o desenvolvimento (ex.: uma regra de negócio foi refinada com o Cadu), corrigir o texto lá.
5. Atualizar a documentação e os manuais relevantes (ex.: `docs/REGRAS_DE_NEGOCIO.md`) sempre que necessário, para que reflitam o comportamento real do sistema, e não o que já foi corrigido/mudado.

### Claude é o dono do backlog — ciclo de trabalho contínuo

Regra do Cadu (27/ago/2026, vale sempre, sem precisar pedir de novo): o
Claude é quem toca o backlog do início ao fim. O Cadu não vai ficar
pedindo passo a passo — se ele esquecer de pedir algo (ex.: atualizar a
documentação), o Claude tem que lembrar sozinho. O Cadu não é
desenvolvedor: toda explicação, resumo ou pergunta para ele tem que ser
em linguagem simples, sem termos técnicos ("tecnês") — se precisar citar
algo técnico, traduzir o impacto em termos do dia a dia do sistema.

O ciclo, item por item do backlog, é este (a ordem interna dos passos
pode variar conforme o caso, mas nenhum passo pode ser pulado):

1. **Escolher o próximo item.** O Claude prioriza o backlog sozinho,
   combinando valor (pro usuário/negócio), custo/esforço, risco e
   urgência — não segue só a ordem que o Cadu foi citando os itens,
   porque o Cadu mesmo não sabe qual é a melhor ordem técnica.
2. **Todo trabalho nasce como item do backlog primeiro.** Antes de mexer
   em código, o item já precisa existir como issue no GitHub (ver seção
   acima), mesmo que ainda incompleto.
3. **Preencher o item enquanto analisa.** Ao investigar o problema, ir
   completando contexto, causa raiz e critérios de aceitação (BDD) do
   próprio item — o ticket tem que ficar cada vez mais claro conforme o
   Claude entende o problema, não só no início.
4. **Implementar.** Alterar o código para corrigir o bug ou construir a
   feature que o item pede.
5. **Git — sem pedir autorização (regra de 05/out/2026):**
   - `commit`: sempre, sozinho, **um commit por assunto** (correção,
     teste, documentação separados), avisando em uma linha.
   - `push`: sozinho, se o ambiente tiver credencial; se não tiver,
     avisar o Cadu qual commit está esperando push.
6. **Depois do push, checar o GitHub Actions.** Ver se os testes
   automatizados passaram. Se algum teste falhou, investigar o erro e
   criar uma nova issue no GitHub já descrevendo o bug encontrado pela
   automação — seguindo o mesmo padrão da seção "Fluxo padrão" acima
   (contexto, tarefas, BDD).
7. **Priorizar o que for criado no passo 6** dentro do backlog, junto
   com o resto (não é só "jogar lá pra depois" — decidir onde entra na
   fila, usando o mesmo critério do passo 1).
8. **Fechar o item.** Atualizar a issue do GitHub (mover de coluna no
   Project, fechar), com um comentário simples explicando o que foi
   feito.
9. **Checar a documentação E os testes automáticos — sempre, sem
   exceção.** Antes de considerar o item realmente concluído, avaliar
   explicitamente estas frentes (nenhuma pode ser pulada, mesmo quando a
   conclusão for "não precisa mudar nada"):
   - **Documentação desatualizada:** se alguma coisa mudou que deixa a
     documentação/manual desatualizados (ex.: `docs/REGRAS_DE_NEGOCIO.md`
     e os outros arquivos de `docs/`).
   - **Documentação duplicada/desnecessária:** ao mexer numa área,
     aproveitar para checar se não sobrou documento repetido, esquecido
     ou um "index" (`docs/README.md`, `e2e/README.md`) desatualizado
     sobre o que existe. Não confiar cegamente numa nota antiga tipo
     "arquivo X foi removido" — conferir se o arquivo realmente não
     existe mais antes de repetir a afirmação (já aconteceu de um índice
     dizer que `e2e/SETUP_SIMPLES.md` tinha sido removido em 12/ago/2026
     quando na verdade ele nunca foi).
   - **Manual passo a passo + imagens:** o manual (`docs/REGRAS_DE_NEGOCIO.md`)
     é para o Cadu, que não programa — cada regra de negócio nova ou
     alterada precisa ficar como passo a passo em linguagem simples, não
     só como especificação técnica. Sempre que mexer numa tela que tenha
     um placeholder `[Imagem]` (hoje só 2, ambos mockups em ASCII —
     "Imóveis" e outro bloco de cards — grep por `\[Imagem\]` acha os
     atuais), aproveitar para capturar um print real da tela (navegador,
     logado como o Cadu loga) e substituir o mockup pela imagem de
     verdade. Não precisa esperar pedido específico do Cadu.
   - **Testes automáticos (BDD, pasta `e2e/`):** se o comportamento
     corrigido/criado já está coberto pelos testes automáticos. Se não
     estiver, criar ou atualizar o cenário BDD (Dado/Quando/Então)
     correspondente — ver "Esquema de tags dos testes BDD" abaixo para
     decidir em qual rodada (`@smoke`/`@sistemaCompleto`) o cenário novo
     entra, e lembrar da tag de página do arquivo.
   - **Um teste que já existia e não pegou o bug:** se o item chegou
     aqui através de um bug relatado pelo Cadu ou encontrado pelo
     GitHub Actions, e já existia um cenário BDD para aquela regra,
     investigar por que ele não acusou o problema (cenário errado?
     estava fora de `@smoke`/`@sistemaCompleto`? é um dos `@quebrado`?)
     e corrigir a causa, não só adicionar um cenário nôvo por cima.
   Pular esse passo no passado foi exatamente o que fez a documentação
   (e a cobertura de testes) acumular desatualização — por isso agora é
   sempre avaliado, em todos os casos.
10. **Escolher e já sinalizar o próximo item** (issue no GitHub), e
    recomeçar o ciclo — sem esperar o Cadu perguntar "qual o próximo?".
    Ver "O backlog do GitHub sempre priorizado" abaixo antes de escolher:
    a escolha só é confiável se a fila do Project estiver correta.

### O backlog do GitHub sempre priorizado

Regra do Cadu (31/ago/2026, adaptada em 10/set/2026 quando o kanban
interno foi descontinuado — vale sempre, sem precisar pedir de novo,
além do "Fluxo padrão" acima que já cobre issue-a-issue): isto não é uma
auditoria pontual — é hábito permanente do ciclo, revisado a cada item
trabalhado, não só quando alguém lembrar:

1. **Toda issue aberta precisa estar no Project.** "Sistema DUvoEnterprise"
   (github.com/users/CaduCondo/projects/4) é a visão de fila que importa —
   uma issue sem o par no Project é invisível na hora de escolher o
   próximo item. Em 10/set/2026 o Project estava desatualizado (parado
   perto da issue #38, faltando tudo de #47 em diante) — antes de confiar
   nele como fila de prioridade, conferir que está com as issues em dia.
2. **Uma fila só de prioridade.** As issues abertas ficam ordenadas do
   mais urgente para o menos urgente dentro das colunas do Project —
   sempre que um item novo entra (bug achado, pedido do Cadu, falha do
   GitHub Actions), reavaliar a posição dele na fila junto com o resto,
   não só apendar no fim. O critério é o do passo 1 do ciclo (valor,
   custo/esforço, risco, urgência).

### Esquema de tags dos testes BDD (`e2e/features/*.feature`)

Decisão do Cadu de 31/ago/2026, documentação completa em `e2e/SMOKE.md`
(ler antes de mexer em tags) — resumo para não ter que reabrir o arquivo
toda vez:

- **`@smoke`** — rodada 1, roda primeiro a cada push. Só os poucos
  cenários rápidos e **críticos** (login, criar imóvel/inquilino/locação,
  receber aluguel, receber caução, os cenários essenciais da rescisão). Hoje
  são 15, máx. 5 min. **Se o smoke falhar, a 2ª rodada não roda** (pacote
  barrado — issue #157).
- **`@sistemaCompleto`** — rodada 2, só começa se a 1 passar. Começa pelo
  *sanity* (cenários das telas mexidas no pacote) e depois roda o resto. Todo o resto — cada regra de negócio,
  cada variação de cálculo. Por definição cobre tudo que o `@smoke` não
  cobre; nenhum cenário tem as duas tags.
- **`@quebrado`** — defeito conhecido **do teste** (não do sistema): o
  preparo não cria o dado que o cenário confere, ou procura elemento que a
  tela nunca teve. Fica fora das duas rodadas até ser corrigido — não
  apagar o cenário, só sinalizar. Hoje: 4 (ver `e2e/SMOKE.md`).
- **Sem tag nenhuma** — o cenário é o contrato de uma funcionalidade que
  ainda **não existe** no produto (não é bug de teste). Fica assim até a
  funcionalidade ser implementada; devolver a tag correta nesse momento.
- **Tag de página** — uma por arquivo `.feature`, no topo (`@autenticacao`,
  `@imoveis`, `@inquilinos`, `@locacoes`, `@pagamentos`, `@caucoes`,
  `@rescisao`, `@anuncioPublico`, `@permissoesAdmin`,
  `@permissoesFinanceiro`, `@permissoesGestao`, `@regressaoVisual`, `@contrato`,
  `@fundacao`). Todo cenário do arquivo herda ela — não precisa repetir
  por cenário. Serve para rodar só uma tela: `--tags "@rescisao"`.
- Tags que existem e não são do BDD: `@security`, `@performance`,
  `@stress`, `@permissions`, `@api-tests`, `@regression` são **projetos do
  Playwright** (`playwright.config.ts`), usados pelos `.spec.ts` em
  `e2e/tests/*` — outro tipo de teste (XSS/SQL injection, tempo de
  carregamento, requisições concorrentes), roda só no workflow manual
  `e2e-tests.yml`. Não misturar com as tags do Cucumber acima.

Todo cenário novo entra com exatamente uma tag de rodada (`@smoke`,
`@sistemaCompleto`, ou `@quebrado`/sem-tag nos dois casos de exceção). Um
cenário só vira `@smoke` se for rápido, confiável, criar o próprio dado, e
**crítico** (quebrar isso para o sistema ou mexe em dinheiro) — o padrão é
`@sistemaCompleto`.

- **`@producao`** — `e2e/producao/`, só no push da `main`, contra o site de
  produção, SÓ LEITURA (o job nem tem a chave do banco). Fase 2 (massa
  própria criada e apagada em PROD) na issue #15.
- **Falha no CI vira issue sozinha** (rótulo `ci-falha`, sem duplicar) e o
  CI manda UM e-mail por ciclo: "✅/❌ Projeto D'Uvo Enterprise - DEV/PROD -
  PASSOU/FALHOU", com histórico das 5 últimas rodadas. Ver
  `docs/GITHUB_ACTIONS_TESTES.md`.

## Processo de desenvolvimento padrão (definido pelo Cadu em 27/nov/2026 — vale em todos os projetos)

> Este é o processo que o Cadu está padronizando em todos os projetos. Vale como regra
> permanente. Quando algo aqui ainda não existe no projeto, o Claude implementa (como issue)
> em vez de ignorar.

### 1. Ferramentas (e para que serve cada uma, em palavras simples)

- **GitHub** — guarda o código, o histórico, as issues (o kanban) e roda os testes
  automáticos (Actions).
- **Supabase** — o banco de dados (e os arquivos anexos). Hoje há 2 projetos (DEV e PROD).
  Pode haver limite de projetos no plano gratuito: se faltar, criar outro e-mail/conta ou
  avaliar outra ferramenta — só trocar se for claramente melhor (custo, segurança, RLS,
  suporte), e registrar a comparação numa issue antes.
- **Vercel** — é quem **põe o site no ar**: a cada `git push` ele pega o código no GitHub,
  monta (build) e publica sozinho. `develop` → site de teste (DEV); `main` → site de
  produção. Sem Vercel o código só existiria no repositório; com ele vira um endereço que
  as pessoas acessam.

### 2. Segurança (o sistema não pode ser invadido — padrão mínimo, sempre)

Princípio: **nunca confiar na tela**. Tudo que importa é conferido no servidor/banco.

- **Senhas** sempre com hash forte (bcrypt) — nunca texto puro, nunca voltando para a tela.
- **Rotas de API** exigem autenticação (token de sessão assinado) **e** conferem o perfil do
  usuário no servidor (admin/financeiro/corretor) — esconder o menu não é proteção.
- **Login**: limite de tentativas e bloqueio temporário; mensagens que não revelam se o
  usuário existe; senha temporária aleatória; troca obrigatória no 1º acesso.
- **Banco (RLS)**: toda tabela com RLS ligado e política explícita; nada de política "liberada
  para todos" sem justificativa escrita. Meta final: as telas **não** falam direto com o banco
  com a chave pública — leitura/escrita sensíveis passam por rotas de API com checagem de
  perfil (issues #94 e #123 são o caminho). Até lá, cada exceção fica documentada.
- **Trilha de auditoria**: quem criou/alterou/excluiu cada registro (issue #54).
- **Segredos** (chaves, tokens) só em variáveis de ambiente/Secrets, nunca no código, nunca
  no chat; nada de `service_role` no navegador.
- **Validação de entrada** em toda API (tipo, tamanho, formato) e saída segura contra XSS e
  injeção. Dependências atualizadas e auditadas (`npm audit`).
- **Teste de intrusão (pentest)**: roteiro recorrente (OWASP Top 10: autenticação quebrada,
  controle de acesso, injeção, XSS, configuração) com os testes `@security` e, quando
  possível, uma varredura automática (ex.: OWASP ZAP) contra o DEV. Toda falha vira issue.

### 3. Testes (pirâmide) — escritos em BDD, o melhor framework para cada camada

1. **Unitários** (Vitest, `npm test`) — contas e regras puras, rápidos, escritos **antes** do
   código (TDD: vermelho → verde → refatorar). Rodam no CI antes de tudo.
2. **Funcionais / ponta a ponta** (Cucumber BDD em português + Playwright) com **Page
   Objects** (técnica ainda é o padrão do mercado): cada tela tem uma classe que conhece os
   seletores; os passos só chamam a classe. Esquema de tags em "Esquema de tags dos testes BDD".
3. **Integração** — API + banco juntos (rotas de API, gatilhos/RLS), com massa própria.
4. **Regressão** — todo bug corrigido ganha um teste que o teria pego; roda a cada push no CI.
5. **Homologação** — antes de ir à `main`, o Cadu valida no DEV online.
6. **Carga e stress** (`@performance`/`@stress`, k6 ou Playwright) — tempo de resposta e
   requisições concorrentes; roda sob demanda/semanal.
7. **Segurança** (`@security`) — ver seção 2.

Regras dos testes: cada teste cria a **própria massa** (nunca depende de dado real); procurar
**falso positivo** (teste que passa sem provar nada — ver issues #76/#111): todo teste novo
deve ser visto **vermelho** no código antigo antes de ficar verde; evidência (print/vídeo) já
está implementada nos hooks.

### 4. Código

- Comentar o **porquê** (regra de negócio, decisão, número da issue), em português.
- Orientação a objetos/módulos e **reuso máximo**: regra de dinheiro mora em UM lugar
  (`src/lib`, `src/services`), testada, e as telas só chamam.
- **Refatorar sempre** que tocar numa área, para a dívida nunca acumular a ponto de a
  refatoração ficar inviável (ver issue #83).

### 5. Documentação

Toda regra de negócio nova/alterada vai para `docs/REGRAS_DE_NEGOCIO.md` em passo a passo,
em linguagem simples, **no mesmo dia** do código. Decisão de arquitetura/segurança vai em
`docs/`. Doc desatualizada é bug.

### 6. Kanban (GitHub Project) e o caminho de cada issue

Colunas e significado — a issue só anda para a direita quando o critério da coluna é cumprido:

| Coluna | Significa | Critério para sair |
|---|---|---|
| **Backlog** | ideia/bug registrado | issue completa (ver "Como escrever a issue") e priorizada |
| **To-Do** | escolhida para a próxima | Claude/Cadu começa |
| **WIP** (Working in Progress) | sendo desenvolvida (TDD: teste vermelho → código) | código pronto, testes unitários verdes, commit |
| **WTT** (Working on The Tests) | escrevendo/rodando os testes funcionais, de integração e regressão; CI na `develop` | CI verde (smoke + completo) e conferência no DEV |
| **Done** | pronta e testada | Cadu aprovou/validou no DEV (ou regra de autonomia dispensa) |
| **IN** (In Production) | já em produção | merge `develop` → `main`, CI da `main` verde, conferência em produção |

Depois de **IN**, o processo continua girando: o que o CI/produção achar vira issue nova e
volta para o **Backlog**. Mover o cartão faz parte do trabalho (o Claude atualiza o Project a
cada mudança; se a ferramenta não alcançar o Project, avisa em uma linha).

**Como escrever a issue (o melhor conteúdo possível):** cenário (como o usuário vê, com
prints quando houver), **resultado esperado**, **resultado obtido**, causa raiz (arquivo/linha),
impacto, tarefas, critérios de aceitação em **BDD (Dado/Quando/Então)** e links (teste,
run do CI, commit). Tudo interligado: issue ↔ teste ↔ commit ↔ run do Actions.

### 7. O portão para produção (CI/CD)

- **Só sobe para produção o que passou no CI**: `develop` com Actions verde → pull request
  para `main` → Actions verde na `main` → Vercel publica. Vermelho = não sobe.
- Erro encontrado (pelo CI, por teste ou em produção) → vira issue (passo 6) → correção →
  teste que garante que **nunca mais** acontece → o ciclo recomeça.
- Mudança de banco: migration versionada em `supabase/migrations/`, testada no DEV e aplicada
  em PROD **antes** do código que depende dela (registrar pendências na issue).
- Depois de cada push: conferir o Actions, separar falha nova de antiga e agir sem esperar
  o Cadu pedir. Testar de verdade (DEV/produção com massa própria) antes de dar por concluído.
