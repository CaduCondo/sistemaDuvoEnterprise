# 📋 Documentação Completa - Sistema de Gestão de Locações

## 📑 Índice

1. [Visão Geral do Sistema](#visão-geral-do-sistema)
2. [Autenticação e Permissões](#autenticação-e-permissões)
3. [Dashboard](#dashboard)
4. [Locais](#locais)
5. [Imóveis](#imóveis)
6. [Inquilinos](#inquilinos)
7. [Locações](#locações)
8. [Pagamentos/Recebimentos](#pagamentosrecebimentos)
9. [Financeiro](#financeiro)
10. [Configurações](#configurações)
11. [Página Pública de Imóveis](#página-pública-de-imóveis)
12. [Fluxos Completos](#fluxos-completos)
13. [Estrutura do Banco de Dados](#estrutura-do-banco-de-dados)

---

## 🌐 Visão Geral do Sistema

### Objetivo
Sistema completo de gestão de locações de imóveis com controle de:
- Cadastro de imóveis, inquilinos e locações
- Gestão de pagamentos e inadimplência
- Controle financeiro com taxas e despesas
- Sistema de permissões por perfil de usuário
- Relatórios e análises gerenciais
- Página pública para divulgação de imóveis disponíveis

### Tecnologias Principais
- **Frontend**: Next.js 15.5 (Page Router), React 18, TypeScript
- **UI**: Tailwind CSS v3, Shadcn/UI
- **Backend**: Supabase (PostgreSQL, Auth, Storage)
- **Autenticação**: Supabase Auth (email/senha)

### Comportamento Padrão das Telas (NOVO — Agosto/2026)
Nenhuma tela/formulário do sistema fecha mais sozinha ao clicar fora dela ou
apertar Esc (antes isso apagava o que estava sendo preenchido em Novo
Imóvel, Novo Inquilino, Recebimentos, etc). Agora só fecha pelo "X" ou pelos
botões da própria tela (Cancelar, Criar, Salvar...). Padrão alterado em
`src/components/ui/dialog.tsx`, vale para todas as telas do sistema.

**Aviso de "Sucesso" (NOVO — novembro/2026):** depois de salvar, aparece
**um** aviso só, e ele só abre quando o formulário já terminou de fechar.
Antes, em tela pesada (ex.: Imóveis), clicar OK no aviso às vezes deixava a
tela sem aceitar cliques até apertar F5 (issue #124). Na tela de
Recebimentos, receber caução mostrava 2 avisos iguais seguidos — agora é um
só. Regra técnica em `src/contexts/AlertContext.tsx`.

### Campos de valor negativos (NOVO — 10/dez/2026)

Todo campo de valor (R$) que a pessoa digita segue um padrão só. A conta vem
em centavos: digitar 1-2-3-4-5 escreve R$ 123,45.

**Campos que aceitam valor negativo** (decisão do Cadu, 10/dez/2026):

| Tela | Campo | Quando fica negativo |
|---|---|---|
| Recebimento de Rescisão | Valor a Pagar | A imobiliária devolve dinheiro ao inquilino |
| Financeiro → Cauções | Valor Devolvido | Em vez de receber, o inquilino pagou a diferença |
| Configurações → Locais → Contas a Pagar | Valor | Estorno ou crédito na conta do local |
| Recebimentos | Valor de Desconto | Sempre negativo: o "-" já vem preso, digita-se só o número |

Passo a passo para deixar um valor negativo:
1. Clique no campo.
2. Digite o sinal **-** (pode ser antes ou depois do número).
3. Digite o valor. O campo mostra, por exemplo, **-R$ 150,00**, em **vermelho**.
4. Para voltar a positivo, apague o **-**.

Como aparece: valor negativo sempre com o "-" colado no R$ (**-R$ 150,00**) e
em vermelho, no campo e nas listas.

**Campos que NÃO aceitam negativo** (o "-" é ignorado ao digitar): aluguel,
vaga, IPTU/condomínio, caução e suas parcelas, comissões, renda do inquilino,
taxas fixas, valor recebido de caução e Valor a Pagar de aluguel comum.

Observação sobre a rescisão: o Valor a Pagar aparece **-R$ 5.121,36** quando é
devolução, mas o valor pago continua gravado sem sinal (é o dinheiro que saiu);
as listas mostram negativo porque o valor esperado é negativo (ver "Sinais no
Recebimento de Rescisão").

Regra técnica num lugar só: `src/lib/campoValor.ts` e o campo
`src/components/ui/campo-valor.tsx`.

### Estrutura de Navegação
```
├── Login (página pública)
├── Dashboard (página inicial após login)
├── Imóveis
│   └── Detalhes do Imóvel [id]
├── Inquilinos
│   └── Detalhes do Inquilino [id]
├── Locações
│   └── Detalhes da Locação [id]
├── Pagamentos/Recebimentos
│   └── Gerenciar Pagamento [id]
├── Financeiro
│   ├── Detalhamento de Locações
│   └── Detalhamento de Cauções (Admin only)
├── Configurações
│   ├── Configurações Gerais
│   ├── Usuários
│   └── Permissões
└── Página Pública (/locations/[id])
```

---

## 🔐 Autenticação e Gestão de Usuários

### Sistema de Autenticação

#### Login via Dropdown no Header Público

**Localização:** Header da página pública de anúncios (página inicial)

**Características:**
- ✅ Login através de dropdown no header (página `/login` foi removida)
- ✅ Campos: Usuário/Email e Senha
- ✅ Toggle para mostrar/ocultar senha
- ✅ Link "Esqueci minha senha"
- ✅ Sistema de 3 tentativas com bloqueio automático

#### Sistema de 3 Tentativas

**Regra de Bloqueio:**

1. **1ª tentativa falha:** "Senha incorreta. Você tem mais 2 tentativas."
2. **2ª tentativa falha:** "Senha incorreta. Você tem mais 1 tentativa."
3. **3ª tentativa falha:** Conta bloqueada por 30 minutos

**Mensagem de bloqueio:**
```
"Conta bloqueada temporariamente por muitas tentativas falhas. 
Tente novamente em 30 minutos."
```

**Campos no banco (`system_users`):**
- `login_attempts` (INTEGER) - Contador de tentativas
- `blocked_until` (TIMESTAMP) - Data/hora do desbloqueio

**Reset automático:**
- Tentativas resetadas para 0 após login bem-sucedido
- Bloqueio expira automaticamente após 30 minutos

### Senha Temporária e Troca Obrigatória

#### Geração de Senha Temporária

**Quando é gerada:**
1. Ao criar novo usuário
2. Ao resetar senha de usuário existente
3. Ao recuperar senha esquecida

**Características da senha temporária:**
- ✅ 12 caracteres
- ✅ Pelo menos 1 letra maiúscula
- ✅ Pelo menos 1 letra minúscula
- ✅ Pelo menos 1 número
- ✅ Caracteres embaralhados aleatoriamente

**Exemplo:** `Ab3kT9mN2pQ1`

#### Troca Obrigatória no Primeiro Login

**Fluxo:**

1. Usuário faz login com senha temporária
2. Sistema detecta `requires_password_change = true`
3. Dropdown exibe tela de troca de senha (ao invés de redirecionar)
4. Usuário cria nova senha com validação em tempo real
5. Após salvar, acessa o sistema normalmente

**Validação Visual em Tempo Real:**

Requisitos exibidos abaixo do campo de senha:

| Requisito | Não Atendido | Atendido |
|-----------|--------------|----------|
| Pelo menos 1 maiúscula | ❌ Vermelho | ✅ Verde |
| Pelo menos 1 minúscula | ❌ Vermelho | ✅ Verde |
| Pelo menos 1 número | ❌ Vermelho | ✅ Verde |
| No mínimo 6 caracteres | ❌ Vermelho | ✅ Verde |
| No máximo 12 caracteres | ❌ Vermelho | ✅ Verde |
| Senhas são idênticas | ❌ Vermelho | ✅ Verde |

**Regra de validação "Senhas idênticas":**
- Fica verde quando usuário sai do segundo campo (onBlur)
- Ou quando clica no botão "Salvar Senha"

**Campos no banco:**
- `requires_password_change` (BOOLEAN) - Se precisa trocar
- `temporary_password` (BOOLEAN) - Se senha atual é temporária

### Recuperação de Senha

**Acesso:** Link "Esqueci minha senha" no dropdown de login

**Fluxo:**

1. Usuário clica em "Esqueci minha senha"
2. Dropdown exibe tela de recuperação
3. Usuário digita seu email
4. Sistema valida se email existe
5. Gera senha temporária automaticamente
6. Envia email com instruções
7. Reseta tentativas de login e remove bloqueio
8. Marca `requires_password_change = true`

**Trava contra abuso (nov/2026):** se a pessoa já recebeu uma senha temporária
e ainda não a trocou, o sistema **não gera outra** (a tela responde igual,
para ninguém descobrir quais e-mails existem). Quem perdeu o e-mail pede ao
administrador para resetar a senha.

**Email de recuperação contém:**
- Saudação com nome do usuário
- Link: www.duvoenterprise.com.br
- Senha temporária (12 caracteres)
- Aviso sobre troca obrigatória
- Requisitos da nova senha

**Segurança:**
- Senha anterior é invalidada imediatamente
- Contador de tentativas resetado para 0
- Bloqueio removido (se existir)

### Gestão de Usuários

#### Criação de Usuário

**Campos Obrigatórios:**
- ✅ Nome Completo (mínimo 3 caracteres)
- ✅ E-mail / Usuário (único no sistema, deve conter @)
- ✅ Perfil (Admin, Corretor, Financeiro)

**Campos Opcionais:**
- Telefone (com máscara: (XX) XXXXX-XXXX ou (XX) XXXX-XXXX)

**Campo Status:**
- 🟢 Ativado (padrão)
- 🔴 Desativado

**Processo de criação:**

1. Admin preenche formulário
2. Sistema valida unicidade de email/usuário
3. Gera senha temporária automaticamente
4. Cria usuário com `requires_password_change = true`
5. Envia email de boas-vindas com senha temporária
6. Exibe toast de confirmação

**Email de boas-vindas contém:**
- Saudação com nome do usuário
- Link: www.duvoenterprise.com.br
- Senha temporária
- Aviso sobre troca obrigatória no primeiro acesso

**Validações:**

1. **Email/Usuário:**
   - Deve conter @
   - Deve ser único
   - Mensagem de erro: "O E-mail/Usuário já existe no sistema"

2. **Telefone:**
   - Máscara: (XX) XXXXX-XXXX ou (XX) XXXX-XXXX
   - Aceita apenas números
   - 10 dígitos (fixo) ou 11 dígitos (celular)
   - Mensagem de erro: "Telefone inválido. Use (XX) XXXXX-XXXX ou (XX) XXXX-XXXX"

#### Edição de Usuário

**Ação:** Clicar na linha da tabela de usuários

**Campos editáveis:**
- Nome Completo
- E-mail / Usuário
- Telefone
- Perfil
- Status (Ativado/Desativado) — o que você escolhe é o que fica salvo
- "Também é locador" (dados que saem no contrato): endereço, cidade da
  assinatura, WhatsApp, **Banco** (combo com código + nome, ex.: "0341 - Itaú
  Unibanco"), Agência, Operação, Poupança (só se a conta for poupança), Conta,
  **Chave PIX** (na mesma linha da Conta) e **Assinatura (imagem)**

**Como cadastrar a assinatura (passo a passo):**
1. Abra o usuário e marque "Também é locador".
2. Role até "Assinatura (imagem)" e clique em "Escolher arquivo".
3. Escolha uma imagem PNG ou JPG da assinatura (fundo branco ou transparente).
4. Confira a miniatura e clique em Salvar. Para trocar, use "Remover" e envie outra.
5. Essa assinatura sai no contrato e nos recibos emitidos por essa pessoa.

**Locador na locação:** em "Nova Locação" o campo "Quem é o locador?" lista os
usuários marcados como "Também é locador".

**Segurança do acesso (nov/2026):** quem é desativado ou muda de perfil perde
o acesso na hora, sem esperar o login vencer (24 h).

**Não é possível editar:**
- Senha (use "Resetar Senha" para isso)

#### Resetar Senha de Usuário

**Ação:** Clicar no ícone 🔑 (chave) na tabela de usuários

**Processo:**

1. Admin clica no ícone de resetar senha
2. Sistema gera uma senha temporária **aleatória** (10 caracteres; antes era
   sempre "mudar123")
3. Atualiza banco de dados:
   - Nova senha
   - `requires_password_change = true`
   - `temporary_password = true`
   - `login_attempts = 0`
   - `blocked_until = null`
4. Envia email informando sobre reset
5. Exibe toast: "Senha resetada com sucesso! Email enviado para [email]"

**Email de reset contém:**
- Aviso que senha foi resetada por um administrador
- Nova senha temporária
- Obrigatoriedade de troca no próximo login
- Requisitos da nova senha

#### Exclusão de Usuário

**Ação:** Clicar no ícone 🗑️ (lixeira) na tabela de usuários

**Regras:**
- Confirmação obrigatória
- Apenas Admin pode excluir usuários
- Não é possível excluir usuário ativo com permissões ativas

### Sistema de Tema por Usuário

**Campo no banco:** `theme` em `system_users`

**Valores:**
- `light` - Tema claro
- `dark` - Tema escuro

**Funcionalidade:**

1. **No Login:**
   - Sistema carrega tema salvo do usuário
   - Aplica automaticamente na interface

2. **Troca de Tema:**
   - Acesso: Menu do perfil → "Trocar Tema (Light/Dark)"
   - Menu mostra opção oposta ao tema atual:
     * Se está em Dark → "Trocar Tema (Light)"
     * Se está em Light → "Trocar Tema (Dark)"
   - Ao clicar:
     1. Atualiza tema no banco de dados
     2. Aplica mudança imediatamente
     3. Persiste na sessão local

3. **Persistência:**
   - Tema é salvo no banco de dados
   - Carregado automaticamente no próximo login
   - Compartilhado entre dispositivos

**Implementação técnica:**
- Context API para estado global
- LocalStorage para cache (evita flash)
- Classe CSS no `<html>` para aplicação global

### Tabela de Usuários

**Colunas:**
- Nome
- E-mail
- Perfil (badge: Administrador, Corretor, Financeiro)
- Status (badge com bolinha verde/vermelha)

**Status exibidos:**

| Status | Badge | Ícone | Descrição |
|--------|-------|-------|-----------|
| Bloqueado Temporariamente | 🔴 Vermelho | 🔒 | Bloqueado por tentativas (mostra tempo restante) |
| Inativo | ⚪ Cinza | 🚫 | Desativado pelo admin |
| Ativo | 🟢 Verde | ✅ | Usuário ativo |

**Ações (ícones diretos):**
- 🔑 Resetar Senha (azul)
- 🗑️ Excluir (vermelho)

**Interação:**
- Clicar na linha: abre edição
- Clicar nos ícones: executa ação específica

### Emails do Sistema

**Importante:** Atualmente os emails estão sendo simulados no console (desenvolvimento)

**Produção:**
- Serviço recomendado: **Resend**
- Plano gratuito: 3.000 emails/mês
- Após 3.000: $1 por 1.000 emails
- Integração: variável `RESEND_API_KEY`

**Tipos de email:**

1. **Boas-vindas (novo usuário)**
   - Trigger: Criação de usuário
   - Conteúdo: senha temporária + link de acesso

2. **Reset de senha (admin)**
   - Trigger: Admin resetar senha
   - Conteúdo: nova senha temporária + aviso de admin

3. **Recuperação de senha (usuário)**
   - Trigger: "Esqueci minha senha"
   - Conteúdo: senha temporária + instruções

---

## 🔐 Autenticação e Permissões

### Sistema de Autenticação

**Método de Login**
- Email + senha
- Sessão persistida via Supabase Auth
- Redirecionamento automático para login se não autenticado

**Recuperação de Senha**
- Link de recuperação enviado por email
- Configurado no Supabase Auth

### Perfis de Usuário (Roles)

#### 1. Admin (Administrador)
- **Acesso Total**: Todas as páginas e funcionalidades
- **Dados**: Visualiza e edita todos os dados do sistema
- **Configurações**: Pode alterar taxas, criar usuários, atribuir permissões
- **Financeiro**: Acesso completo aos 2 relatórios (Locações + Cauções)
- **Isenções**: Pode criar isenções de taxa por local
- **Despesas**: Gerencia despesas de locais

#### 2. Broker (Corretor)
- **Acesso**: Dashboard, Imóveis, Inquilinos, Locações, Pagamentos, Financeiro
- **Dados**: Visualiza e edita todos os dados
- **Configurações**: Apenas visualização (não pode alterar taxas ou criar usuários)
- **Financeiro**: Acesso completo aos 2 relatórios
- **Limitações**: Não pode criar/editar usuários, não pode alterar taxas

#### 3. Financial (Financeiro)
- **Acesso**: Dashboard, Financeiro (apenas aba Locações)
- **Dados**: Visualiza apenas locais permitidos em `user_location_permissions`
- **KPIs**: Calculados apenas com dados dos locais permitidos
- **Configurações**: Sem acesso
- **Restrição**: Não vê aba "Cauções", não pode criar/editar dados

#### 4. User (Futuro)
- Acesso básico para inquilinos consultarem seus pagamentos (não implementado)

### Matriz de Permissões por Página

| Página | Admin | Broker | Financial | User |
|--------|-------|--------|-----------|------|
| Dashboard | ✅ Tudo | ✅ Tudo | ✅ Filtrado | ❌ |
| Imóveis | ✅ CRUD | ✅ CRUD | ❌ | ❌ |
| Inquilinos | ✅ CRUD | ✅ CRUD | ❌ | ❌ |
| Locações | ✅ CRUD | ✅ CRUD | ❌ | ❌ |
| Pagamentos | ✅ CRUD | ✅ CRUD | ❌ | ❌ |
| Financeiro - Locações | ✅ Tudo | ✅ Tudo | ✅ Filtrado | ❌ |
| Financeiro - Cauções | ✅ Tudo | ✅ Tudo | ❌ | ❌ |
| Configurações | ✅ CRUD | 👁️ View | ❌ | ❌ |

### Permissões por Local

**Tabela**: `user_location_permissions`

**Funcionalidade**:
- Permite associar usuários `financial` a locais específicos
- Usuários só visualizam dados dos locais permitidos
- Admin/Broker veem todos os locais automaticamente
- **Financeiro sem nenhum local liberado não vê nenhum** (issue #148, 01/dez/2026):
  no Painel e na tela Financeiro os valores aparecem zerados e o filtro de
  Locais fica vazio. Para um usuário financeiro enxergar dados, libere pelo
  menos um Local em Configurações → Permissões.

**Exemplo**:
```
Usuário Financial: João
Locais Permitidos: ACÁCIAS, BAMBUÍ
Resultado: João só vê imóveis, locações e pagamentos desses 2 locais
```

---

## 🏠 Dashboard

### Objetivo
Página inicial com visão geral consolidada do negócio e métricas em tempo real.

### Layout
```
┌─────────────────────────────────────────────────────────┐
│  Bem-vindo, [Nome do Usuário]                           │
│  Seletor de Período: [Mês] [Ano]  [Filtrar]           │
├─────────────────────────────────────────────────────────┤
│  CARDS DE IMÓVEIS                                       │
│  [Total] [Disponíveis] [Alugados] [Taxa Ocupação]      │
├─────────────────────────────────────────────────────────┤
│  CARDS DE CONTRATOS                                     │
│  [Ativos] [A Vencer 30d] [Inquilinos] [Inadimplência]  │
├─────────────────────────────────────────────────────────┤
│  CARDS FINANCEIROS                                      │
│  [Atraso] [Esperada] [Bruta] [Taxas] [Líquida]        │
├─────────────────────────────────────────────────────────┤
│  GRÁFICOS                                               │
│  [Ocupação Mensal] [Receita Mensal]                    │
└─────────────────────────────────────────────────────────┘
```

### Regras de Negócio

#### 1. Seletor de Período
- **Padrão**: Mês/ano atual
- **Funcionalidade**: Filtrar dados exibidos no dashboard
- **Componentes afetados**: Todos os cards e gráficos
- **Persistência**: Não persiste entre sessões

#### 2. Cards de Visão Geral dos Imóveis

**2.1 Total de Imóveis**
- Conta todos os imóveis cadastrados no sistema
- Não considera status (ativo/inativo)
- Query: `COUNT(*) FROM properties`

**2.2 Imóveis Disponíveis**
- Imóveis sem locação ativa
- Cálculo: Total de imóveis - Imóveis com locação ativa
- Query: `properties WHERE availability = 'available'`

**2.3 Imóveis Alugados**
- Imóveis com pelo menos uma locação ativa
- Status da locação: `status = 'active'` (não usar `is_active` — ver seção 4.1)
- Query: `COUNT(DISTINCT property_id) FROM rentals WHERE status = 'active'`

**2.4 Taxa de Ocupação**
- Fórmula: `(Imóveis Alugados / Total de Imóveis) × 100`
- Exibição: Percentual com 1 casa decimal
- Indicador visual: Progress bar com cores:
  - Verde: >= 80%
  - Amarelo: 50-79%
  - Vermelho: < 50%

#### 3. Cards de Contratos e Pagamentos

**3.1 Contratos Ativos**
- Locações com `status = 'active'` (não usar `is_active` — ver seção 4.1)
- Conta apenas locações vigentes
- Query: `COUNT(*) FROM rentals WHERE status = 'active'`

**3.2 Contratos a Vencer (30 dias)**
- Locações ativas com `end_date` entre hoje e hoje + 30 dias
- Alerta para renovações necessárias
- Cor: Amarelo (alerta)
- Query: `WHERE status = 'active' AND end_date BETWEEN NOW() AND NOW() + INTERVAL '30 days'`

**3.3 Total de Inquilinos**
- Conta todos os inquilinos cadastrados
- Não considera status
- Query: `COUNT(*) FROM tenants`

**3.4 Taxa de Inadimplência**
- Fórmula: `(Pagamentos Atrasados / Total de Pagamentos do Período) × 100`
- Considera apenas pagamentos do período selecionado
- Status considerado: `overdue`
- Cor: Vermelho se > 0%

#### 4. Cards de Resumo Financeiro

**4.1 Total em Atraso**
- Soma de `expected_amount` de todos os pagamentos com status `overdue`
- Período: Todo o histórico (não filtrado por mês/ano)
- Cor: Vermelho (alerta)
- Query: `SUM(expected_amount) WHERE status = 'overdue'`

**4.2 Receita Esperada**
- Soma de `expected_amount` de todos os pagamentos do período selecionado
- Inclui todos os status: pending, paid, overdue, partial
- Cor: Azul
- Query: `SUM(expected_amount) WHERE reference_month = X AND reference_year = Y`

**4.3 Receita Bruta**
- Soma de `paid_amount` de pagamentos com status `paid` ou `partial`
- Período filtrado por mês/ano selecionado
- Cor: Verde
- Query: `SUM(paid_amount) WHERE status IN ('paid', 'partial')`

**4.4 Taxas e Contas**
- Soma de:
  - Taxa de Administração: `(Receita Bruta × percentual_taxa_admin) / 100`
  - Taxa de Gerenciamento: `(Receita Bruta × percentual_taxa_gerenciamento) / 100`
  - Despesas de Locais: Soma de `amount` da tabela `location_expenses`
- **Exceção**: Imóveis com isenção de taxa não entram no cálculo
- Cor: Laranja
- Query complexa com LEFT JOIN em `admin_fee_exempt_locations` e `management_fee_exempt_locations` (ver seção 3.2)

**4.5 Receita Líquida**
- Fórmula: `Receita Bruta - Taxas e Contas`
- Valor final após todas as deduções
- Cor: Verde escuro
- Este é o valor real disponível para repasse ao proprietário

#### 5. Gráficos Analíticos

**5.1 Gráfico de Ocupação Mensal**
- **Tipo**: Gráfico de linha
- **Eixo X**: Meses do ano selecionado (Jan a Dez)
- **Eixo Y**: Percentual de ocupação (0-100%)
- **Cálculo mensal**: `(Locações ativas no mês / Total de imóveis) × 100`
- **Cor da linha**: Azul
- **Área sob a linha**: Gradiente azul transparente

**5.2 Gráfico de Receita Mensal**
- **Tipo**: Gráfico de barras agrupadas
- **Eixo X**: Meses do ano selecionado
- **Eixo Y**: Valor em R$
- **Série 1 (Azul)**: Receita esperada
- **Série 2 (Verde)**: Receita recebida
- **Dados**: Agrupados por `reference_month` e `reference_year`
- **Legenda**: Exibida no topo

### Filtros para Financial
- Todos os dados são automaticamente filtrados pelos locais permitidos
- KPIs calculados apenas com dados dos locais autorizados
- Gráficos mostram apenas dados dos locais permitidos

---

## 📍 Locais

### Objetivo
Gerenciar cadastro de locais/endereços onde os imóveis estão localizados.

### Estrutura de Dados

**Tabela**: `locations`

**Campos**:
- `id` (UUID): Identificador único
- `name` (TEXT): Nome do local (ex: "ACÁCIAS", "BAMBUÍ")
- `address` (TEXT): Endereço completo
- `city` (TEXT): Cidade
- `state` (TEXT): Estado (sigla)
- `zip_code` (TEXT): CEP
- `created_at` (TIMESTAMP): Data de criação

### Regras de Negócio

**Cadastro**:
- Nome é obrigatório e único
- Endereço completo é obrigatório
- CEP com máscara automática (00000-000)

> ⚠️ **Corrigido em 16/set/2026**: até essa data, a exigência de nome único
> nunca foi implementada de verdade (nem na tela, nem no banco) -- o Cadu
> encontrou vários Locais duplicados em produção/DEV (ex.: "ACÁCIAS"
> cadastrado 4 vezes) enquanto configurava permissões por Local, e isso
> confunde na hora de escolher o Local certo em Permissões e Isenção de
> Taxa Admin. A tela agora bloqueia cadastrar/editar um Local com o mesmo
> nome de outro já existente (comparação ignora maiúsculas e espaços nas
> pontas). Os duplicados que já existiam no banco continuam lá -- a
> limpeza deles é manual, feita direto no Supabase, revisando cada caso
> antes de apagar (nunca automática).

> ⚠️ **Complementado em 17/set/2026 (issue #107)**: a correção acima ainda
> tinha um buraco. A conferência de "já existe" compara o nome digitado com
> a lista de Locais que a tela já tem na mão -- e essa lista começa vazia,
> só ficando completa depois que a tela termina de buscar os dados no banco.
> Quem conseguisse salvar antes disso passava batido, porque a conferência
> era feita contra uma lista vazia ("não achei nenhum igual, pode gravar").
>
> **Regra geral, válida para TODOS os cadastros do sistema**: enquanto a tela
> não conseguir conferir se o item já existe, ela não aceita a inclusão. Na
> prática, o botão de salvar nasce bloqueado, escrito "Carregando...", e só
> libera quando a lista chega do banco. Se mesmo assim alguém tentar enviar
> o formulário (apertando Enter, por exemplo), o sistema responde "Aguarde um
> instante" em vez de gravar.

### Passo a passo: cadastrar um Local sem correr risco de duplicar

1. Vá em **Configurações → Locais** e clique em **Novo Local**.
2. Repare no botão de salvar: se ele estiver cinza escrito "Carregando...",
   a tela ainda está buscando a lista de Locais que já existem. Isso dura
   um instante.
3. Quando o botão virar **Cadastrar**, pode preencher e salvar normalmente.
4. Se o nome já existir, o sistema mostra o aviso **"Já existe um Local
   chamado ..."** e não grava nada. Nesse caso, ou use outro nome, ou edite
   o Local que já existe.

**Edição**:
- Todos os campos são editáveis
- Nome deve permanecer único

**Exclusão**:
- ❌ Não permitir se houver imóveis cadastrados no local
- ✅ Permitir se não houver imóveis

**Uso no Sistema**:
- Usado como FK em `properties.location_id`
- Usado em filtros de permissões (`user_location_permissions`)
- Usado em isenções de taxa (`admin_fee_exempt_locations`, `management_fee_exempt_locations`)
- Usado em despesas (`location_expenses`)

---

## 🏢 Imóveis

### Objetivo
Gerenciar cadastro completo de imóveis disponíveis para locação.

### Layout da Página

```
┌─────────────────────────────────────────────────────────┐
│  Imóveis                                  [+ Novo]       │
├─────────────────────────────────────────────────────────┤
│  Filtros:                                               │
│  [Buscar] [Local ▼] [Tipo ▼] [Status ▼] [Limpar]      │
│  Preço: [Min] - [Max]  |  Quartos: [Min] - [Max]      │
├─────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │   [Imagem]   │  │   [Imagem]   │  │   [Imagem]   │  │
│  │  ACÁCIAS     │  │  BAMBUÍ      │  │  CEDRO       │  │
│  │  Casa 1      │  │  Apto 201    │  │  Loja 05     │  │
│  │  R$ 1.200    │  │  R$ 800      │  │  R$ 2.500    │  │
│  │  2Q · 1B     │  │  1Q · 1B     │  │  Comercial   │  │
│  │  [Editar]    │  │  [Editar]    │  │  [Editar]    │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
└─────────────────────────────────────────────────────────┘
```

### Regras de Negócio

#### 1. Cadastro de Imóveis

**1.1 Campos Obrigatórios**
- Local (location_id) - FK para tabela `locations`
- Complemento (complement) - Ex: Casa 1, Apto 201, Loja 05
- Tipo (type): 
  - `house` (Casa)
  - `apartment` (Apartamento)
  - `commercial` (Comercial)
  - `land` (Terreno)
  - `room` (Quarto/Kitnet)
- Área em m² (area)
- Quartos (bedrooms)
- Banheiros (bathrooms)
- Valor de Aluguel (rental_price)

**1.2 Campos Opcionais**
- Tem Garagem (has_garage) - Boolean
- Valor da Garagem (garage_value) - Obrigatório se `has_garage = true`
- Descrição (description) - Texto longo
- Imagens (images) - Array de URLs
- Disponibilidade (availability): 
  - `available` (Disponível)
  - `rented` (Alugado)
  - `maintenance` (Em manutenção)
- Data de Cadastro (created_at) - Preenchido automaticamente

**1.3 Validações**
- `rental_price` deve ser > 0
- Se `has_garage = true`, então `garage_value` é obrigatório e > 0
- `area` deve ser > 0
- `bedrooms` e `bathrooms` devem ser >= 0
- Pelo menos 1 imagem é recomendada (não obrigatória)
- Complemento deve ser único dentro do mesmo local

#### 2. Upload de Imagens

**2.1 Formatos Aceitos**
- JPG, JPEG, PNG, WEBP, GIF (na prática, qualquer tipo de arquivo é aceito,
  exceto extensões que podem executar código — ver validação de anexos)
- Tamanho máximo: 8MB por foto

**2.2 Armazenamento (corrigido em 16/set/2026 — bug grave de produção)**
- As fotos sobem para o Supabase Storage (bucket `uploads`, pasta
  `property-images/`) — nunca mais para o disco do servidor nem para o
  banco de dados.
- **Histórico do bug:** até 16/set/2026, a tela lia cada foto no
  navegador e gravava o arquivo inteiro (texto base64) direto na coluna
  `images` do imóvel no banco. Um imóvel com várias fotos de celular
  passava fácil de dezenas de MB nessa única coluna — e ao salvar
  QUALQUER edição desse imóvel (mesmo só a descrição), o banco tentava
  regravar a coluna inteira e travava por demorar demais ("canceling
  statement due to statement timeout"), com erro 500 na tela. Corrigido
  usando o mesmo mecanismo de upload já usado em anexos de Locação e
  Recebimentos.
- Primeira imagem = imagem principal (thumbnail/capa do anúncio).

**2.3 Visualização**
- Lightbox para visualizar imagens em tela cheia
- Navegação entre imagens (anterior/próximo)
- Download de imagens individual
- Zoom in/out

**2.4 Gerenciamento**
- Arrastar para reordenar
- Excluir imagens individualmente
- Upload de múltiplas imagens simultâneas

#### 3. Filtros de Busca

**3.1 Filtros Disponíveis**
- **Busca textual**: Busca em location.name + complement
- **Local**: Dropdown com todos os locais cadastrados
- **Tipo de imóvel**: Dropdown (Casa, Apartamento, Comercial, etc.)
- **Status**: Dropdown (Disponível, Alugado, Manutenção)
- **Faixa de preço**: Min/max (inclui valor da garagem)
- **Número de quartos**: Min/max

**3.2 Aplicação de Filtros**
- Filtros são cumulativos (AND lógico)
- Busca textual usa ILIKE (case-insensitive)
- Filtros monetários incluem valor da garagem quando `has_garage = true`
- Botão "Limpar Filtros" restaura todos os valores

#### 4. Alteração de Disponibilidade

**4.1 Status Permitidos**
- `available`: Disponível para locação
- `rented`: Alugado (atualizado automaticamente ao criar locação)
- `maintenance`: Em manutenção (manual)

**4.2 Mudança Automática**
- Ao criar locação ativa → `availability = 'rented'`
- Ao encerrar/rescindir locação → `availability = 'available'`

**4.3 Mudança Manual**
- Admin/Broker pode alterar status manualmente
- Não altera locações existentes
- Útil para marcar imóveis em manutenção

#### 5. Exclusão de Imóveis

**5.1 Validação**
- ❌ Não permitir se houver locação ativa
- ✅ Permitir se todas as locações estiverem encerradas
- Confirmação obrigatória via AlertDialog

**5.2 Cascata**
- Ao excluir imóvel:
  - Deletar locações antigas (se permitido)
  - Deletar imagens associadas do servidor
  - Deletar pagamentos associados

#### 6. Página de Detalhes do Imóvel

**URL**: `/properties/[id]`

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  [← Voltar]  ACÁCIAS - Casa 1               [Editar]    │
├─────────────────────────────────────────────────────────┤
│  ┌─────────────────┐  Informações Gerais               │
│  │                 │  Local: ACÁCIAS                    │
│  │   [Galeria de   │  Tipo: Casa                        │
│  │    Imagens]     │  Área: 120 m²                      │
│  │                 │  Quartos: 3 | Banheiros: 2         │
│  └─────────────────┘  Garagem: Sim (R$ 200,00)         │
│                       Aluguel: R$ 1.200,00              │
│                       Status: Disponível                │
├─────────────────────────────────────────────────────────┤
│  Descrição                                              │
│  Casa ampla com quintal e área de serviço...           │
├─────────────────────────────────────────────────────────┤
│  Histórico de Locações                                  │
│  [Tabela com locações antigas]                          │
└─────────────────────────────────────────────────────────┘
```

**Funcionalidades**:
- Visualizar todas as informações do imóvel
- Galeria de imagens com lightbox
- Histórico completo de locações
- Botão para editar (se Admin/Broker)
- Botão para criar nova locação (se disponível)

### Novidades do Cadastro de Imóvel (NOVO — Agosto/2026)

- **Churrasqueira** (`has_barbecue`): novo checkbox em "Diferenciais", junto
  com Móveis Planejados / Aceita Pets / Vaga de Garagem. No anúncio público,
  o bloco "Detalhes Adicionais" só mostra os itens marcados no cadastro.
- **Tipo de Anúncio** (`listing_type`): `rent` (Locação) ou `sale` (Venda).
  Quando o imóvel é cadastrado como Venda, o anúncio público e a página de
  detalhes mostram "Valor Venda" em vez de "Valor" + "/mês".
- **Reordenar fotos por arrastar**: no formulário de Novo/Editar Imóvel, a
  primeira foto da lista vira a "Capa" do anúncio; dá pra arrastar e soltar
  para reordenar.
- **Atalho de URL**: `/properties?novo=1` abre a tela de Novo Imóvel já
  aberta, sem precisar clicar no botão.
- **Link de compartilhamento com código curto** (`public_code`): a URL
  pública do imóvel (`/imovel/[código]`) usa um código curto **numérico e
  sequencial, com 4 dígitos** — ex.: `/imovel/0139` — em vez do UUID
  completo, bem mais fácil de compartilhar por WhatsApp. O código é gerado
  automaticamente no cadastro; a formatação (completar com zeros à esquerda)
  fica em `src/lib/propertyCode.ts`. A URL antiga, com o UUID, **continua
  funcionando**, para não quebrar links já compartilhados.

### Novidades do Cadastro de Imóvel (NOVO — Outubro/2026)

#### Endereço próprio para imóvel no local "Outros" (issue #34)

O local "Outros" não tem endereço (é usado para imóveis que não ficam em
nenhum condomínio cadastrado). Por isso, ao escolher "Outros", o cadastro
mostra campos para digitar o endereço do próprio imóvel.

Passo a passo:
1. Imóveis → **Novo Imóvel** (ou abra um imóvel e clique em **Editar Imóvel**).
2. Em **Local**, escolha **Outros**.
3. Aparece um quadro com **Rua, Número, Bairro, Cidade, Estado (UF) e CEP**.
   Preencha (nenhum é obrigatório, mas sem a Rua o anúncio não mostra
   endereço nenhum).
4. Salve.

No anúncio público, o endereço aparece assim: **Rua, Número, Complemento,
Bairro, Cidade, UF**. Para qualquer outro local, o endereço continua vindo
do cadastro do Local.

> Corrigido em 01/nov/2026: o anúncio (`/imovel/[código]`) nunca mostrava o
> **número** do endereço, para nenhum local. Achado no teste em produção.

#### Descrição com negrito, itálico e tamanho de letra (issue #35)

O campo **Descrição** do imóvel tem uma barrinha em cima:
- **B** = negrito, *I* = itálico;
- **P / N / G / XG** = tamanho da letra (pequeno, normal, grande, extra grande).

Passo a passo: selecione o pedaço do texto com o mouse e clique no botão.
A formatação aparece igual no anúncio público e no card do imóvel. Por
segurança, o sistema limpa qualquer código estranho colado no campo antes de
salvar e de mostrar.

---

## 👥 Inquilinos

### Objetivo
Gerenciar cadastro de inquilinos (pessoas físicas ou jurídicas) que podem alugar imóveis.

### Layout da Página

```
┌─────────────────────────────────────────────────────────┐
│  Inquilinos                               [+ Novo]       │
├─────────────────────────────────────────────────────────┤
│  Filtros:                                               │
│  [Buscar: nome, email, telefone, doc] [Status ▼]       │
├─────────────────────────────────────────────────────────┤
│  ┌──────────────────────────────────────────────────┐   │
│  │  📱 João Silva                    [Locatário]     │   │
│  │  📧 joao@email.com                                │   │
│  │  📞 (11) 98765-4321                               │   │
│  │  🆔 CPF: 123.456.789-10                           │   │
│  │  [Editar] [Excluir]                               │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

### Regras de Negócio

#### 1. Cadastro de Inquilinos

**1.1 Campos Obrigatórios**
- Nome (name) - Nome completo
- Email (email) - Formato válido
- Telefone (phone) - Formato brasileiro
- Tipo de Documento (document_type): `cpf` ou `cnpj`
- Número do Documento (document_number) - Formatado com máscara

**1.2 Campos Opcionais**
- RG
- **Profissão (occupation)** - Campo de texto livre (até 255 caracteres)
- **Estado Civil (marital_status)** - Select com opções predefinidas
- **Renda Mensal (monthly_income)** - Valor numérico com máscara R$ XX.XXX,XX
- Observações (notes) - Texto longo
- Status (status) - Padrão: `active`

**1.3 Validações**
- **Email**: Deve ser válido (formato) e único no sistema
- **Telefone**: Formato brasileiro (XX) XXXXX-XXXX
- **CPF**: 11 dígitos com validação de dígitos verificadores
- **CNPJ**: 14 dígitos com validação de dígitos verificadores
- **Documento**: Deve ser único no sistema
- **Renda Mensal**: Aceita valores decimais, máscara aplicada automaticamente

> ⚠️ **Corrigido em 17/set/2026 (issue #107)**: a conferência de e-mail
> repetido acontece meio segundo depois que você para de digitar, e ainda
> precisa consultar o banco. Antes, quem digitava o e-mail e clicava em
> salvar rápido conseguia enviar o cadastro antes dessa resposta chegar --
> a tela não tinha como saber que o e-mail já existia. Agora, enquanto a
> conferência está rodando, o botão mostra **"Verificando..."** e não aceita
> salvar; ele libera assim que a resposta chega. É a mesma regra geral dos
> outros cadastros: nada é incluído antes de o sistema conseguir conferir se
> já existe.

**Máscaras Aplicadas**:
- CPF: 000.000.000-00
- CNPJ: 00.000.000/0000-00
- Telefone: (00) 00000-0000
- **Renda Mensal: R$ XX.XXX,XX** (máscara incremental durante digitação)

#### 1.4 Novos Campos - Detalhamento

**Profissão (occupation):**
- Campo de texto livre (VARCHAR 255)
- Opcional - pode ficar vazio
- Armazenamento: string sem formatação
- Exemplos: "Engenheiro Civil", "Médico", "Professor", "Empresário"
- Útil para: análise de perfil de inquilinos, relatórios

**Estado Civil (marital_status):**
- Campo select com opções predefinidas (VARCHAR 50)
- Opcional - pode ficar vazio
- Valores aceitos no banco de dados:
  - `solteiro` - Solteiro(a)
  - `casado` - Casado(a)
  - `divorciado` - Divorciado(a)
  - `viuvo` - Viúvo(a)
  - `uniao_estavel` - União Estável
- Útil para: documentação de contratos, análise demográfica

**Renda Mensal (monthly_income):**
- Campo numérico (DECIMAL 10,2)
- Opcional - pode ficar NULL
- Armazenamento: número decimal puro (ex: 5500.00)
- Exibição: R$ 5.500,00 (com máscara monetária R$ XX.XXX,XX)
- Entrada: Máscara incremental
  - Digita "5000" → mostra "R$ 50,00"
  - Continua digitando → "50000" → mostra "R$ 500,00"
  - Continua digitando → "500000" → mostra "R$ 5.000,00"
- Útil para: análise de capacidade de pagamento, relatórios financeiros

**Regras de Negócio Importantes:**
1. **Retroatividade**: Inquilinos cadastrados antes da implementação desses campos terão valores NULL
2. **Obrigatoriedade**: Nenhum dos 3 campos é obrigatório - podem permanecer vazios
3. **Edição**: Campos podem ser preenchidos/alterados a qualquer momento via edição do inquilino
4. **Máscara Monetária**: Aplicada automaticamente em TODOS os campos de valor do sistema (não apenas renda mensal)

#### 2. Status do Inquilino

**2.1 Status Disponíveis**
- `active`: Ativo (sem locação ativa)
- `renter`: Locatário (com locação ativa)
- `inactive`: Inativo (cadastro desativado)

**2.2 Mudança Automática**
- Ao criar locação ativa → `status = 'renter'`
- Ao encerrar locação → `status = 'active'`
- Badge verde: Active
- Badge azul: Renter
- Badge cinza: Inactive

**2.3 Preservação de Status**
- Ao editar inquilino, o status original é preservado
- Status só muda por ações de locação ou manualmente pelo admin

#### 3. Filtros de Busca

**3.1 Filtros Disponíveis**
- **Busca textual**: Nome + Email + Telefone + Documento
- **Status**: Dropdown (Todos, Ativo, Locatário, Inativo)

**3.2 Aplicação**
- Case-insensitive
- Busca parcial (ILIKE)
- Remove formatação de documento para busca

#### 4. Exclusão de Inquilinos

**4.1 Validação**
- ❌ Não permitir se houver locação ativa
- ✅ Permitir se todas as locações estiverem encerradas
- Confirmação obrigatória via AlertDialog

**4.2 Cascata**
- Ao excluir inquilino:
  - Deletar locações antigas (se permitido)
  - Deletar pagamentos associados

#### 5. Página de Detalhes do Inquilino

**URL**: `/tenants/[id]`

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  [← Voltar]  João Silva                     [Editar]    │
├─────────────────────────────────────────────────────────┤
│  Informações Gerais                                     │
│  Nome: João Silva                                       │
│  Email: joao@email.com                                  │
│  Telefone: (11) 98765-4321                              │
│  CPF: 123.456.789-10                                    │
│  Status: Locatário                                      │
├─────────────────────────────────────────────────────────┤
│  Observações                                            │
│  Cliente pontual, recomendado...                        │
├─────────────────────────────────────────────────────────┤
│  Locações                                               │
│  [Tabela com locações atuais e históricas]              │
└─────────────────────────────────────────────────────────┘
```

---

### Consulta de Crédito (issue #154, desde 06/dez/2026)

Serve para ver, antes de alugar, se o candidato (CPF) ou a empresa (CNPJ) tem dívidas, protestos em cartório, cheques sem fundo ou processos, e qual o score.

**Quem pode usar:** só Carlos D'Uvo, Debora D'Uvo e Cadu. Para qualquer outra pessoa o bloco nem aparece, e o servidor também recusa. Para liberar mais alguém, é preciso incluir a pessoa na lista do banco (tabela `credit_check_authorized_users`), o que o Claude faz a pedido.

**Passo a passo:**

1. Em **Inquilinos**, abra o cadastro do candidato ou clique em **Novo Inquilino**. A consulta funciona também no Novo Inquilino, **antes de salvar**: basta digitar o CPF ou o CNPJ.
2. No topo, à direita do nome, aparece **Consulta de Crédito**.
3. Peça a autorização do candidato e marque **"Inquilino autoriza consulta de crédito"**. Sem essa marca o botão **Consultar Crédito** fica cinza (desabilitado). É uma exigência da LGPD.
4. Clique em **Consultar Crédito**. O sistema pergunta se você quer mesmo consultar, porque a consulta é paga. Clique em **Sim, consultar**.
5. O resultado abre numa janela. Ele não fica aparecendo no cadastro.
6. Depois da consulta, no lugar de "Consultar Crédito" aparece o botão **Resultado da Consulta de Crédito**. Clique nele para rever o resultado sem pagar de novo.
7. Se a consulta foi feita no Novo Inquilino, ao salvar e abrir o cadastro depois, o botão **Resultado da Consulta de Crédito** já aparece (o sistema liga a consulta ao inquilino pelo CPF/CNPJ).
8. Dentro da janela do resultado dá para ver as consultas anteriores e fazer uma **nova consulta** (com a mesma marca de autorização e a mesma confirmação).

**Como ficam os campos do cadastro:** em duas colunas alinhadas. Esquerda: Nome, CPF/CNPJ, RG, Telefone, Profissão. Direita: Consulta de Crédito, Status (só em inquilino já salvo), E-mail, Estado Civil, Renda Mensal, Sexo. Quando é CNPJ o campo RG sai e Telefone e Profissão sobem.

**Regras:**

- No cadastro de um inquilino já salvo, o documento consultado é o que está **salvo** (salve antes se mudou o CPF/CNPJ). No Novo Inquilino é o que está digitado. Se o CPF/CNPJ estiver errado (dígito verificador não confere), o sistema avisa e não consulta, então nada é cobrado.
- O mesmo CPF/CNPJ não é consultado (nem cobrado) duas vezes em menos de 24 horas, mesmo que seja em cadastros diferentes. O sistema mostra a consulta que já existe.
- Cada consulta fica guardada com data, quem consultou e a autorização do inquilino.
- Os resultados de consulta **nunca** vão para o banco de teste (DEV) na cópia semanal.

**Fornecedor:** a escolha do serviço (Serasa, Boa Vista etc.) ainda está pendente. Enquanto isso:
- no **DEV online** e nos testes automáticos o resultado é **SIMULADO**, com uma faixa amarela avisando que os dados são fictícios (documento terminado em número ímpar sai "Com restrições"; par sai "Nada consta");
- em **produção** o botão aparece, mas a consulta responde "o serviço ainda não foi configurado" e nada é cobrado.

## 🔑 Locações

### Objetivo
Gerenciar contratos de locação entre imóveis e inquilinos.

### Criar uma locação: o contrato (atualizado em 18/nov/2026)

Passo a passo para quem usa o sistema:

1. Em **Locações**, clique em **+ Nova** e preencha imóvel, inquilino, datas, dia de vencimento e caução.
2. Escolha **Quem é o Locador?** (campo obrigatório, ao lado de "Vaga de garagem"). A lista mostra só os usuários marcados como locador.
3. Clique em **Criar locação**. Antes de criar, o sistema confere se o inquilino, o imóvel e o locador têm todos os dados que o contrato usa.
4. **Se faltar algum dado:** aparece o aviso "Locação NÃO criada: faltam dados do contrato", listando o que falta. Ao fechar o aviso, **nada foi criado** (a locação não existe e o imóvel continua disponível). Complete o cadastro e tente de novo.
5. **Se estiver tudo certo:** a locação é criada e o **contrato** abre na tela, já preenchido e com a assinatura do locador.
6. O PDF é guardado sozinho nos anexos da locação; **Baixar PDF** é só para salvar uma cópia no computador. O arquivo contém só o contrato (nome: "Contrato - Nome do Inquilino").

Observações (18/nov/2026): o locador só é obrigatório ao **criar** a locação; locações antigas, sem locador, continuam podendo ser editadas. O **valor da caução** e a **data de término** também entram no contrato, então sem eles a locação não é criada (a regra antiga, de caução opcional, não vale mais).

Assinatura: cada usuário locador anexa a imagem da sua assinatura no próprio cadastro (**Escolher Arquivo**; para tirar, passe o mouse na miniatura e clique no X vermelho). Contrato e recibos usam a assinatura do primeiro locador ativo que tiver uma anexada.

**Locação com 2 inquilinos (18/nov/2026):** na tela da locação, marque **Locação com 2 inquilinos**. Aparece um combo com os inquilinos disponíveis para escolher o **2º inquilino** (obrigatório ao marcar; não pode ser o mesmo do 1º). O 2º inquilino também precisa ter todos os dados do contrato; se faltar algo, o aviso diz "2º inquilino: ..." e a locação não é criada. O contrato é igual ao de 1 inquilino, mas cita os dois como LOCATÁRIOS (texto no plural) e, no rodapé, as assinaturas dos dois ficam na mesma linha, lado a lado. Os dois inquilinos ficam como "alugado" enquanto a locação existir.

**Capa do contrato (18/nov/2026):** o contrato começa com uma capa com o logotipo (`public/contrato-logo.png`), o endereço do site e os dados do escritório (consultor, e-mail, WhatsApp, telefone, PIX e endereço, tirados do cadastro do locador). Todas as páginas do PDF são numeradas ("Página X de Y").

Lista de usuários: a coluna **Locador?** mostra V verde (é locador) ou X vermelho (não é).

Imagem de compartilhamento do site (`public/og-image.png`): é a que aparece quando o link do sistema é enviado por WhatsApp e redes sociais.

Testes automáticos: `e2e/features/19-locacao-dados-do-contrato.feature` cobre o bloqueio, o aviso, o contrato assinado, o PDF, a coluna Locador?, o combo de banco e a assinatura.

### Layout da Página

```
┌─────────────────────────────────────────────────────────┐
│  Locações                                 [+ Nova]       │
├─────────────────────────────────────────────────────────┤
│  Filtros:                                               │
│  [Buscar] [Status ▼] [Local ▼] [Mês/Ano]              │
├─────────────────────────────────────────────────────────┤
│  ┌──────────────────────────────────────────────────┐   │
│  │  🏠 ACÁCIAS - Casa 1               [Ativo]        │   │
│  │  👤 João Silva                                    │   │
│  │  📅 01/07/2025 → 31/12/2026                       │   │
│  │  💰 R$ 1.200,00/mês                               │   │
│  │  [Ver Detalhes] [Rescindir]                       │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

### Regras de Negócio

#### 1. Criação de Locação

**1.1 Campos Obrigatórios**

> ⚠️ Atualizado em 14/set/2026 (confirmado com o Cadu): a tela de criar
> locação (RentalFormDialog.tsx) só bloqueia salvar sem estes 5 campos --
> "Forma de Pagamento" listado numa versão antiga desta seção nem existe
> como campo na tela hoje (só aparece ao editar uma locação já importada
> com esse dado). "Data de Término" tinha o "*" no rótulo mas não era
> checado de verdade até essa data -- corrigido nessa mesma revisão (uma
> locação sem Data Fim ficava sem nenhum recebimento de aluguel gerado).

- Imóvel (property_id) - FK para `properties`
- Inquilino (tenant_id) - FK para `tenants`
- Data de Início (start_date)
- Data de Término (end_date)
- Dia de Vencimento (due_day) - 1 a 31

O Valor de Aluguel (monthly_rent) não é digitado nesta tela -- vem
automaticamente do imóvel selecionado (cadastro do Imóvel).

**1.2 Campos Opcionais - Garagem**
- Tem Garagem (has_garage) - Boolean
- Valor da Garagem (garage_value) - Obrigatório se `has_garage = true`

**1.3 Campos Opcionais - Pagamento**
- Código PIX (pix_code) - Chave PIX para recebimento

**1.4 Campos Opcionais - Caução**
- Valor do Caução (security_deposit) - Valor do depósito de segurança
- Número de Parcelas do Caução (deposit_installments) - Padrão: 1, Máximo: 12

**1.5 Campos Opcionais - Comissões**
- Corretor Parceiro (has_partner_broker) - Boolean
- Valor Comissão Corretor Parceiro (partner_broker_commission)
- Valor Comissão Corretor Interno (internal_broker_commission)

**1.6 Campos Opcionais - Documentação**
- Contrato PDF (contract) - Upload de arquivo PDF
- Observações (notes) - Texto longo

**1.7 Validações Críticas**
- `start_date` < `end_date` (data início antes da data fim)
- `start_date` não pode ser no passado (ao criar nova locação)
- `monthly_rent` > 0
- Se `has_garage = true`, então `garage_value` > 0
- `due_day` entre 1 e 31
- **Imóvel não pode ter locação ativa simultânea**
- **Inquilino não pode ter locação ativa simultânea**
- `security_deposit` >= 0
- `deposit_installments` >= 1 e <= 12

#### 2. Geração Automática de Pagamentos (Recebimentos)

**2.1 Trigger de Criação**
- Ao criar ou ativar locação, gerar parcelas automaticamente
- Uma parcela por mês entre `start_date` e `end_date`

**2.2 Cálculo de Parcelas**
```typescript
totalMeses = diferença em meses entre start_date e end_date + 1
valorEsperado = monthly_rent + (has_garage ? garage_value : 0)

// Primeira parcela (pode ser proporcional)
diasNoMes = total de dias no mês de início
diasUtilizados = dias desde start_date até fim do mês
valorProporcional = (valorEsperado / diasNoMes) * diasUtilizados

// ⚠️ Desde 03/out/2026: o fim do contrato segue a seção
// "🏁 Fim de Contrato" logo abaixo (parcela regular cheia + proporcional
// na data fim + recebimento de Fim de Contrato).
Para cada mês do contrato:
  criar payment com:
    - rental_id
    - reference_month = mês atual
    - reference_year = ano atual
    - due_date = dia do vencimento (due_day) do mês
    - expected_amount = valorEsperado (ou proporcional na 1ª)
    - paid_amount = 0
    - status = 'pending'
    - payment_method = método escolhido na locação
    - installment = número da parcela (1, 2, 3...)
    - total_installments = totalMeses
```

**2.3 Atualização de Pagamentos ao Editar Locação**
- **Se datas mudarem**: 
  - Recalcular parcelas (deletar antigas + criar novas)
  - Manter pagamentos já realizados (status = 'paid')
- **Se valores mudarem**: 
  - Atualizar `expected_amount` nas parcelas pendentes
- **Se método de pagamento mudar**: 
  - Atualizar `payment_method` em todas as parcelas pendentes

> **📌 Como se muda o valor do aluguel de uma locação** (confirmado no
> código em 09/set/2026 — essa regra não estava escrita em lugar nenhum)
>
> **O valor do aluguel NÃO fica na locação: ele pertence ao cadastro do
> IMÓVEL.** Na tela de Locação ele aparece só para leitura (o formulário
> mostra o valor do imóvel escolhido, sem campo para editar).
>
> ⚠️ Isso vale só para locação **ativa**. Locação **encerrada** guarda o
> próprio valor e não acompanha mais o imóvel (issue #173, ver "4.1 Status
> Disponíveis").
>
> Então, para reajustar o aluguel de uma locação em andamento, o caminho é:
>
> 1. Editar o **imóvel** e gravar o valor novo.
> 2. Abrir a **locação** daquele imóvel e clicar em salvar — **mesmo sem
>    mexer em mais nada na tela**.
>
> É o passo 2 que atualiza o dinheiro: ao salvar, o sistema compara o valor
> do imóvel com o valor gravado na locação e, se estiverem diferentes,
> ressincroniza os recebimentos (ver `rentPaymentsChanged` em
> `rentalService.update`). Sem esse segundo passo, o imóvel fica com o valor
> novo mas os recebimentos continuam cobrando o antigo.
>
> Os recebimentos **já pagos não mudam** — eles guardam o valor da época
> (snapshot). Só os pendentes/futuros passam a valer o valor novo.
>

### 🏁 Fim de Contrato — as 3 cobranças do último trecho

> Regra definida pelo Cadu em **03/out/2026** (issue #108). Substitui a regra
> antiga "a última parcela do contrato é sempre proporcional".

**Exemplo:** contrato do JD. COLOMBO APTO 10 — vencimento dia **5**, data fim
**29/09/2026**, aluguel R$ 2.800,00. Setembro tem **três** recebimentos:

| Vence | O quê | Valor |
|---|---|---|
| 05/09 | parcela regular (dia de vencimento de sempre) | R$ 2.800,00 (cheio) |
| 29/09 | **proporcional de fim de contrato** — dias depois do último vencimento até a data fim | 24 dias = R$ 2.240,00 |
| 29/09 | **Fim de Contrato** — devolução do caução corrigido + despesas + desconto | calculado na tela |

Passo a passo de como o sistema conta:

1. **Parcelas regulares:** uma por mês, sempre com o valor cheio, enquanto o
   dia de vencimento daquele mês cair até a data fim.
2. **Proporcional de fim de contrato:** conta os dias **depois** do último
   vencimento até a data fim. O dia do vencimento **não** entra (já foi coberto
   pela parcela regular): de 05/09 a 29/09 são 24 dias (06/09 a 29/09).
   Conta: aluguel ÷ 30 × dias (garagem igual, em linha própria). Vence **na
   própria data fim**. Se a data fim cair exatamente no dia de vencimento, não
   existe proporcional.
   - Se a data fim cair **antes** do dia de vencimento do mês (ex.: vencimento
     dia 20, fim 10/09), o último vencimento é o do mês anterior (20/08) e o
     proporcional conta de 21/08 a 10/09 = 21 dias.
   - **Contrato que termina antes do 1º vencimento** (regra do Cadu de
     03/dez/2026, issue #133): existe uma parcela só, que cobra **apenas os
     dias do contrato** (do início até a data fim, os dois dias inclusive) e
     vence **na data fim**. Ex.: de 20/07 a 03/08, aluguel R$ 3.000,00,
     vencimento dia 5 → 15 dias = R$ 1.500,00, vencendo 03/08. Nada vence
     depois de o inquilino sair. O Fim de Contrato continua sendo criado.
3. **Fim de Contrato:** é o "recebimento de rescisão" de quem sai no fim
   normal do contrato. Nasce **junto com a locação**, vencendo na data fim,
   com R$ 0,00 gravado. O valor da devolução do caução (só o que foi
   **efetivamente pago**, corrigido pela poupança até a data fim) é
   **recalculado toda vez que o recebimento aparece na tela** — na lista de
   Recebimentos, no Financeiro, na aba Cauções e ao abrir o recebimento —
   então está sempre atualizado. Ao abrir, ficam os campos de Despesas
   Adicionais (pintura, limpeza...) e Desconto. Locação **sem caução**
   também tem o Fim de Contrato (com R$ 0,00), para poder lançar essas
   cobranças. Não entra na base das taxas de administração.

O proporcional (2) e o Fim de Contrato (3) ficam marcados no banco com
`payments.contract_end = true` — é essa marca, e nunca o texto das
observações, que o sistema usa para saber quais recebimentos mover. Contas
em `src/lib/contractEnd.ts`; valor do caução em
`src/services/contractEndService.ts`.

#### O que acontece ao RENOVAR o contrato

Renovar é só empurrar a data fim 1 ano para a frente:

- As **parcelas regulares que já existem não mudam** — nem de mês, nem de
  valor. Atrasada continua atrasada; paga continua paga.
- O **proporcional** e o **Fim de Contrato** da data fim antiga são
  **apagados** (se ainda não foram pagos) e **criados de novo na data fim
  nova**.
- Os meses que faltam até a nova data fim são criados.
- Contratos criados pela regra antiga terminavam com a última parcela regular
  proporcional; renovando, ela volta para o valor cheio (se ainda não paga).

> ⚠️ **Bug de produção corrigido em 03/out/2026** (JD. COLOMBO APTO 10): a
> renovação passava pela sincronização da tela de *edição* de locação, que
> decidia tudo pelo mês; depois de renovar, setembro/2026 ficou sem a parcela
> de 05/09 (que estava atrasada) e outubro ficou com duas. Agora a renovação
> tem uma rotina própria (`renovarRecebimentos`, em
> `src/services/rentalUpdateService.ts`) e o recebimento foi corrigido no
> banco (`docs/tickets/PROD-fim-de-contrato-108.sql`).

#### O que acontece ao EDITAR as datas ou RESCINDIR

- **Editar data início/fim** pela tela da locação: o sistema recalcula a lista
  esperada com a mesma conta da criação; o fim de contrato antigo (não pago)
  sai e entra o da data nova; parcela paga nunca é tocada.
- **Reajustar o aluguel:** o proporcional de fim de contrato é recalculado com
  os mesmos dias sobre o valor novo; o Fim de Contrato não muda.
- **Rescisão:** antes de criar os recebimentos dela, a rescisão apaga o
  proporcional e o Fim de Contrato programados (não pagos), para não cobrar
  em dobro.

> 🔎 Ponto em aberto: a **rescisão** ainda conta o proporcional **incluindo**
> o dia do vencimento (`differenceInDays + 1` em `terminationService.ts`), e a
> **1ª parcela** também inclui o dia de início. A regra de fim de contrato
> acima **não** inclui o dia do vencimento. Confirmar com o Cadu se as três
> devem seguir a mesma contagem.

#### Contratos antigos

Locações criadas antes de 03/out/2026 não tinham o proporcional nem o Fim de
Contrato. O script `docs/tickets/PROD-fim-de-contrato-108.sql` revisa todas
as locações **ativas**: primeiro roda em simulação e mostra a lista do que
faria; depois aplica (só em recebimentos não pagos).

#### 3. Caução e Parcelamento

**3.1 Valor do Caução**
- Valor opcional definido na criação da locação
- Pode ser parcelado em até 12x
- Armazenado em tabela separada: `deposit_installments`

**3.2 Geração de Parcelas do Caução**
```typescript
Se security_deposit > 0 e deposit_installments > 0:
  valorParcela = security_deposit / deposit_installments
  
  Para cada parcela (1 até deposit_installments):
    criar deposit_installment com:
      - rental_id
      - installment_number = parcela atual (1, 2, 3...)
      - total_installments = deposit_installments
      - installment_total = security_deposit (valor total)
      - amount = valorParcela
      - payment_date = start_date + (parcela - 1) meses
      - pix_code = null (a preencher quando receber)
      - partner_commission = partner_broker_commission (se has_partner_broker)
      - internal_commission = internal_broker_commission
```

**3.3 Comissões de Caução**
- Comissões são cadastradas uma única vez no **primeiro registro** de caução
- Valores aplicam-se ao valor **total** do caução, não por parcela
- Exibidas no relatório financeiro de cauções

**3.4 Controle de Recebimento**
- Caução é considerado **recebido** quando `pix_code` está preenchido
- Admin pode editar `pix_code` inline na tabela de cauções (aba Financeiro)

#### 4. Status da Locação

**4.1 Status Disponíveis**
- `status = 'active'`: Locação ativa/vigente
- `status = 'ended'` ou `'terminated'`: Locação **Encerrada**

> 📌 **Um nome só: "Encerrada"** (pedido do Cadu, 09/dez/2026, issue #174).
> "Encerrada", "rescindida" e o antigo "Cancelada" da aba Cauções são a mesma
> situação: a locação não vale mais. `terminated` é só um nome antigo do banco
> (1 locação em PROD, de um caminho de encerrar que a tela não usa mais).
> Em todas as telas aparece **Encerrada** (etiqueta) e **Encerradas** (filtro).
> Locação **excluída** (`deleted`) é outra coisa: não aparece em tela nenhuma.

> 📸 **Locação encerrada é uma foto** (issue #173, 09/dez/2026). Ela guarda
> o valor de aluguel da época. Se depois o imóvel mudar de valor para novas
> locações, a locação encerrada continua mostrando o valor dela (combo do
> imóvel, "Valor do Aluguel" e "Valor Total"). Clicar em Editar e salvar uma
> locação encerrada não muda o aluguel dela nem a reativa. Ela só volta a
> ficar ativa se a **Data Fim** for estendida para uma data futura.
>
> Passo a passo para conferir:
> 1. Locações → filtro **Encerradas** → abra a locação.
> 2. O valor no combo do imóvel e no bloco verde é o mesmo da coluna
>    **Valor** da lista (o valor da locação), e não o valor atual do imóvel.

> ⚠️ **Corrigido em 11/set/2026** (bug reportado pelo Cadu: filtro de
> Status na tela de Locações não filtrava direito). O campo `status` é
> quem manda de verdade — a rescisão (`terminationService.ts`) só
> atualiza essa coluna. A coluna `is_active` também existe na tabela
> `rentals`, mas a rescisão NUNCA a atualiza, então ela fica travada em
> `true` para sempre depois de encerrar uma locação. Não confiar em
> `is_active` em nenhuma tela ou relatório novo — usar sempre `status`.
> O código (telas, dashboard, filtros) já foi corrigido para não depender
> mais de `is_active`.

**4.2 Mudança de Status Manual**
- Admin/Broker pode encerrar locação manualmente
- Dialog de confirmação obrigatório

**4.3 Efeitos ao Encerrar Locação**
- Imóvel: `availability = 'available'`
- Inquilino: `status = 'active'`
- Pagamentos pendentes permanecem (não são deletados)
- Data fim (`end_date`) **NÃO é alterada** (mantém data original)

#### 5. Rescisão de Contrato

> ⚠️ **Esta seção descreve o comportamento ANTERIOR à issue #49
> (agosto/2026).** As regras em vigor estão em
> [🔚 Rescisão de Contrato](#-rescisão-de-contrato), mais abaixo. Em especial:
> desde 09/dez/2026 (#175) é **um** Recebimento de Rescisão com tudo junto, a correção do
> caução incide sobre o valor **pago** (não o contratado, como diz o item
> 5.1 abaixo), e não existe mais campo de multa livre.

**5.1 Dialog de Rescisão**
- Acessível via botão "Rescindir Contrato" na lista ou detalhes
- Campos:
  - Data da Rescisão (termination_date) - Data de saída do inquilino
  - Aplicar Multa de Contrato Completo (boolean)
  - Aplicar Multa de 12 Meses (boolean)
  - Valor da Multa (penalty_amount) - Calculado automaticamente
  - Valor do Caução (deposit_amount) - Preenchido automaticamente com correção IGPM

**5.2 Cálculo Automático de Valores**

**Aluguel Proporcional**:
```typescript
diasNoMes = total de dias no mês da rescisão
diasUtilizados = dias desde início do mês até data da rescisão
valorProporcional = (monthly_rent / diasNoMes) * diasUtilizados
```

**Multa Rescisória** (texto antigo corrigido em 10/dez/2026, #182 — a conta valendo é esta):
```
Multa Proporcional ao Tempo Restante: (3 aluguéis ÷ meses totais) × meses restantes até a data fim
Multa Cláusula 12 Meses:             (3 aluguéis ÷ 12) × meses que faltam para completar 12
                                     (isento só com 12 meses completos; ver "Multa rescisória" abaixo)
Nenhuma marcada:                     multa = 0
```

**Correção do Caução (IGPM)**:
```typescript
// Buscar variação IGPM acumulada desde início do contrato
variacaoIGPM = buscar do serviço igpmService
caucaoCorrigido = security_deposit × (1 + variacaoIGPM)
```

**Valor Final da Rescisão**:
```typescript
valorFinal = aluguelProporcional + multa - caucaoCorrigido + garageValue (se houver)
```

**5.3 Processamento da Rescisão** (função `processContractTermination`)

**PASSO 1-7: Calcular e atualizar recebimento do mês da rescisão**
```typescript
1. Calcular aluguel proporcional
2. Calcular multa rescisória
3. Buscar e corrigir caução com IGPM
4. Calcular valor final (proporcional + multa - caução + garagem)
5. Criar breakdown detalhado dos valores
6. Atualizar recebimento do mês com:
   - expected_amount = valorFinal
   - payment_date = data da rescisão
   - status = recalculado (pode ficar 'paid' se valorFinal <= 0)
   - observations = breakdown em JSON
```

**PASSO 7.5: Atualizar data fim do contrato**
```typescript
// CRÍTICO: Atualizar end_date para data da rescisão
UPDATE rentals 
SET end_date = termination_date 
WHERE id = rental_id
```

> ⚠️ **Atualizado em 07/set/2026:** até essa data, a rescisão em si não
> mudava o `status` da locação nem liberava o imóvel — isso ficava a cargo
> de uma rotina automática à parte que rodava sozinha, sem avisar ninguém,
> assim que a `end_date` (que a própria rescisão acabava de colocar no
> passado) era detectada. Essa automação tinha dois efeitos ruins: escondia
> os botões de Renovar/Rescindir da tela de Locações pra qualquer contrato
> vencido (mesmo os que nunca foram rescindidos, só demoraram pra ser
> resolvidos), e liberava o imóvel como disponível antes de qualquer acerto
> de verdade ter sido feito — risco de dupla ocupação. Foi removida. Agora
> é esta própria rescisão (`processContractTermination`) que muda o
> `status` para `"ended"` e libera o imóvel, no mesmo instante em que o
> Recebimento de Rescisão é criado — ver 5.4 e 5.4.1 abaixo.

**PASSO 8: Deletar recebimentos futuros**
```typescript
// Deletar TODOS os recebimentos com vencimento >= primeiro dia do mês seguinte
cutoffDate = primeiro dia do mês seguinte à rescisão
DELETE FROM payments 
WHERE rental_id = X 
  AND due_date >= cutoffDate
```

**PASSO 9: Recalcular números de parcela**
```typescript
// Recalcular installment e total_installments de todas as parcelas restantes
totalParcelas = COUNT de parcelas restantes
Para cada parcela (ordem por due_date):
  UPDATE payments 
  SET installment = número_sequencial,
      total_installments = totalParcelas
```

**PASSO 10: Validações obrigatórias**
```typescript
// Validação 1: Garantir que parcelas futuras foram deletadas
SELECT COUNT(*) FROM payments 
WHERE rental_id = X AND due_date >= cutoffDate

Se COUNT > 0:
  THROW ERROR("Parcelas futuras não foram deletadas!")

// Validação 2: Garantir que recálculo está correto
totalEsperado = parcelas originais - parcelas deletadas
totalAtual = COUNT de parcelas restantes

Se totalAtual != totalEsperado:
  THROW ERROR("Recálculo de parcelas incorreto!")
```

**5.4 Efeitos da Rescisão**
- ✅ Recebimento do mês da rescisão atualizado com valor proporcional + multa - caução
- ✅ Data fim do contrato atualizada para data da rescisão
- ✅ `status` da locação atualizado para `"ended"` (desde 07/set/2026 — ver nota acima)
- ✅ Imóvel liberado (`properties.status = "available"`), desde 07/set/2026
- ✅ Todos os recebimentos futuros deletados
- ✅ Números de parcela recalculados (ex: 1/9, 2/9... 9/9)
- ✅ Inquilino volta para `status = 'active'`
- ✅ Locação continua `is_active = true`

**5.4.1 Locação com a Data Fim Vencida, mas Ainda Não Encerrada** (regra
nova de 07/set/2026, motivada pelo bug #79 e por um caso real do dia a dia)

É muito comum o inquilino demorar alguns dias, depois do fim do contrato,
pra confirmar se vai renovar ou desocupar de vez. Até 07/set/2026, assim
que a `end_date` passava, o sistema encerrava a locação sozinho e escondia
os botões de ação — travando a equipe bem na hora em que mais precisava
decidir o que fazer. Isso foi corrigido:

- Uma locação com `status = "active"` **não é mais encerrada sozinha**
  só porque a `end_date` passou. Ela continua "Ativa" e com todos os
  botões de ação disponíveis (Renovar Contrato, Rescisão de Contrato,
  Excluir) até alguém decidir o que fazer.
- A tela de Locações mostra um aviso visual **"Vencido"** (badge amarelo,
  no lugar de "Ativa") quando a `end_date` já passou e ninguém resolveu
  ainda — só um alerta, não trava nada.
- **O que fazer com uma locação vencida:** ou **Renovar Contrato** (o
  inquilino vai continuar), ou usar o próprio botão **Rescisão de
  Contrato** pra fechar as contas de fim de locação (devolução do caução
  corrigido pelo IGPM, cobrança de despesas de reforma, etc.) — mesmo já
  tendo passado a data fim. Não é preciso marcar nenhuma das caixinhas de
  multa nesse caso: sem inquilino ter saído antes do prazo, não há multa
  nenhuma a cobrar, e o valor já fica R$ 0,00 se nenhuma caixinha for
  marcada. A tela e o cálculo por trás são os mesmos usados pra uma
  rescisão antecipada de verdade — só muda se existe ou não multa.

**5.5 Identificação na Tela de Recebimentos (NOVO — Agosto/2026)**
- O recebimento do mês da rescisão (que pode ter valor negativo, quando a
  devolução de caução é maior que o proporcional de aluguel devido) ganhou
  uma etiqueta **"Rescisão"** no card, na tela de Recebimentos, para não ser
  confundido com um recebimento comum.
- Corrigido bug em que esse valor negativo era salvo sempre como positivo
  (a função `parseCurrency()` apagava o sinal de "-"), fazendo o
  recebimento de rescisão aparecer como um aluguel normal na lista.

#### 6. Upload de Contrato

**6.1 Formato Aceito**
- Apenas PDF
- Tamanho máximo: 10MB
- Um arquivo por locação

**6.2 Armazenamento**
- Pasta: `public/uploads/`
- Nome: `rental_[uuid].pdf`

**6.3 Funcionalidades**
- Download direto do contrato
- Disponível na página de detalhes da locação
- Substituição do arquivo (upload novo substitui antigo)

#### 7. Edição de Locação

**7.1 Campos Editáveis**
- Todos os campos exceto `property_id` e `tenant_id`
- Imóvel e inquilino **não** podem ser alterados (restrição de integridade)

**7.2 Recálculo de Pagamentos**
- **Se `start_date` ou `end_date` mudarem**:
  - Deletar pagamentos futuros (status `pending`)
  - Recriar pagamentos com novas datas
  - Manter pagamentos já realizados
- **Se `monthly_rent` ou `garage_value` mudarem**:
  - Atualizar `expected_amount` em pagamentos pendentes
  - Não altera pagamentos já pagos

**7.3 Validações na Edição**
- Mesmas validações do cadastro
- Não permitir reduzir período se houver pagamentos fora do novo período

#### 8. Exclusão de Locação

**8.1 Validação**
- ✅ Sempre permitido
- Confirmação obrigatória via AlertDialog
- Aviso se houver pagamentos realizados

**8.2 Cascata**
- Deletar pagamentos associados (todos, inclusive pagos)
- Deletar parcelas de caução
- Imóvel: `availability = 'available'`
- Inquilino: `status = 'active'`

#### 9. Página de Detalhes da Locação

**URL**: `/rentals/[id]`

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  [← Voltar]                       [Editar] [Rescindir]  │
├─────────────────────────────────────────────────────────┤
│  Informações da Locação                                 │
│  🏠 Imóvel: ACÁCIAS - Casa 1                            │
│  👤 Inquilino: João Silva                               │
│  📅 Período: 01/07/2025 → 31/12/2026 (18 meses)         │
│  💰 Valor: R$ 1.200,00/mês (Venc: dia 5)               │
│  🚗 Garagem: Sim (R$ 200,00)                            │
│  💳 Forma: PIX (chave: joao@pix.com)                    │
│  📊 Status: Ativo                                       │
├─────────────────────────────────────────────────────────┤
│  Garantia (Caução)                                      │
│  Valor Total: R$ 1.111,00 (3x de R$ 370,33)            │
│  ┌──────────────────────────────────────────────────┐   │
│  │  Parcela 1/3: R$ 370,33 - Venc: 01/07/2025       │   │
│  │  PIX: [___________]  ✅ Recebido                  │   │
│  ├──────────────────────────────────────────────────┤   │
│  │  Parcela 2/3: R$ 370,33 - Venc: 01/08/2025       │   │
│  │  PIX: [___________]  ⏳ Pendente                  │   │
│  ├──────────────────────────────────────────────────┤   │
│  │  Parcela 3/3: R$ 370,34 - Venc: 01/09/2025       │   │
│  │  PIX: [___________]  ⏳ Pendente                  │   │
│  └──────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────┤
│  Comissões                                              │
│  Corretor Parceiro: R$ 1.200,00                         │
│  Corretor Interno: R$ 600,00                            │
├─────────────────────────────────────────────────────────┤
│  Contrato                                               │
│  📄 contrato_locacao.pdf [Download]                     │
├─────────────────────────────────────────────────────────┤
│  Observações                                            │
│  Contrato renovado automaticamente...                   │
├─────────────────────────────────────────────────────────┤
│  Pagamentos (Recebimentos)                              │
│  [Tabela com todos os pagamentos da locação]            │
│  Parcela | Mês/Ano | Status | Vencimento | Valor | ...  │
└─────────────────────────────────────────────────────────┘
```

**Funcionalidades**:
- Visualizar todas as informações completas
- Detalhamento de cada parcela de caução
- Download do contrato
- Tabela completa de pagamentos
- Botões para editar e rescindir (se Admin/Broker)

---

### 📄 Contrato de locação (gerado pelo sistema)

> Novo em **15/nov/2026** (issue #125). Por enquanto só existe o modelo de
> contrato **residencial**, para inquilino **pessoa física** (CPF). O combo
> "tipo de uso do imóvel" foi descartado: o cadastro do imóvel já tem o
> "Tipo de anúncio".

**O que o contrato usa e onde cadastrar (uma vez só):**

1. **Locador** — é um usuário do sistema. Em **Configurações → Usuários**, abra o
   usuário, marque **"Também é locador"** e preencha CPF, RG, endereço, cidade da
   assinatura, dados bancários e/ou chave PIX e WhatsApp. Esses dados ficam só
   no banco de dados, nunca no código do sistema.
2. **Inquilino** — no cadastro, preencha **Sexo** (o texto muda para
   locatário/locatária), estado civil, profissão, RG, CPF e endereço completo.
3. **Imóvel e Local** — o endereço vem do Local (ou do endereço manual do imóvel,
   quando o local é "Outros"). Regras específicas do prédio/condomínio ficam em
   `locations.contract_clauses` (ainda não existe tela para cadastrar).
4. **Locação** — ao criar a locação, escolha **"Quem é o locador?"**. Se existir
   só um locador cadastrado, ele já vem escolhido. Locações antigas ficam sem
   locador até alguém escolher (o sistema não preenche sozinho).

**Como o contrato é gerado (atualizado em 18/nov/2026):**

1. O contrato é criado **uma única vez**, no momento em que a locação é criada
   (ver "Criar uma locação: o contrato" abaixo). Não existe botão para gerar
   contrato na lista de Locações.
2. Se faltar algum dado, a locação **não é criada** e o aviso lista o que falta
   (ex.: "Inquilino: sexo").
3. Com tudo preenchido, o contrato aparece na tela e o sistema **guarda o PDF
   sozinho** nos Anexos da locação (categoria Contrato). Na tela só há **Baixar
   PDF** e **Fechar**.
4. O sistema nunca gera nem guarda um segundo contrato para a mesma locação. Para
   rever o contrato depois, abra o anexo na própria locação.

**Observações:**
- Se a locação já foi rescindida, o contrato usa a data fim **original**
  (`original_end_date`), não a data da rescisão.
- A data da assinatura é a do dia em que o contrato é gerado.

### ✍️ Assinatura digital do contrato (issue #180)

> Novo em **10/dez/2026**, pedido do Cadu. Desde **15/dez/2026** o foco é a
> **Clicksign** (única que aparece na tela). **DocuSign** e **Autentique**
> continuam prontos no código e podem voltar à tela quando quisermos. A escolha
> fica em **Configurações → Assinatura** (ver lá).

**Passo a passo para mandar o contrato assinar:**

1. Crie a locação normalmente. O contrato em PDF vai sozinho para os Anexos.
2. Abra a locação (olhinho ou editar). Embaixo dos Anexos aparece o bloco
   **"Assinatura digital do contrato"**.
3. Clique em **Enviar para assinatura** (no bloco da locação **ou** direto na tela
   do contrato, o botão azul entre **Baixar PDF** e **Fechar**). A janela já
   traz o **locador** e o(s) **locatário(s)** com nome, e-mail e WhatsApp do
   cadastro. Não há mais escolha de canal nem campo de CPF: o **link para
   assinar vai por e-mail** e, quem tem celular, também recebe o **WhatsApp**.
   Para corrigir um dado do inquilino, use o link pequeno **Cadastro Inquilino**
   ao lado da lixeira (só nas linhas dos locatários).
   **Incluir testemunha** (até 2): **nome, e-mail, WhatsApp e CPF são todos
   obrigatórios**. Antes de enviar, o sistema **refaz o contrato** colocando os
   dados da(s) testemunha(s) nos espaços "1)" e "2)" e troca o PDF nos Anexos.
4. Clique em **Enviar**. O sistema cria o contrato na Clicksign e, **em seguida,
   pede para ela avisar cada pessoa** (e-mail ou WhatsApp). O bloco mostra em
   verde "Solicitação de assinatura enviada para X de Y pessoas". Se o aviso
   não sair, aparece uma mensagem em vermelho dizendo o motivo e o botão
   **Reenviar notificação** tenta de novo (sem criar outro contrato).
5. O bloco mostra a situação: **Enviado** → **Assinado parcialmente** →
   **Assinado por todos** (ou **Recusado** / **Cancelado**), e quem já assinou
   (✅), quem falta (⏳) e quem recusou (❌).
6. Quando todos assinam, a plataforma avisa o sistema sozinha e o **PDF
   assinado entra nos Anexos** como "Contrato - … - ASSINADO.pdf". O link
   **Abrir contrato assinado** aparece no bloco.
7. Se a situação não mudar sozinha, clique em **Atualizar situação** (o sistema
   pergunta direto para a plataforma).

**Regras:**
- Só aparece o botão se a locação **tem o contrato em PDF** nos anexos e se um
  administrador **escolheu a plataforma** em Configurações → Assinatura.
- Enviar e cancelar: quem pode editar locação (admin e financeiro). Ver a
  situação: quem vê locações.
- Um envio de cada vez: para mandar de novo, primeiro **Cancelar envio**.
- Cada pessoa precisa de nome e sobrenome e de um e-mail válido; o mesmo e-mail
  não pode aparecer duas vezes. Campo errado fica em vermelho e o botão Enviar
  trava até corrigir.
- O **CPF** do locador e dos inquilinos vem do cadastro e **não aparece** na
  janela. Se o do cadastro estiver com dígitos errados, ele simplesmente não é
  enviado (a Clicksign pede na hora de assinar); corrija em Cadastro Inquilino.
  Da **testemunha** o CPF é obrigatório e precisa ser válido. Se a Clicksign
  recusar algum dado, o aviso diz a pessoa e o campo.
- **Um canal por aviso (limite da Clicksign):** ela só aceita um canal para o
  pedido de assinatura. Por isso o **link vai por e-mail** e o **WhatsApp
  recebe o aviso de documento assinado**. Sem WhatsApp liberado no plano, o
  sistema envia só por e-mail e avisa isso em verde no bloco da assinatura.
- Com o **modo teste** ligado, a assinatura **não tem valor jurídico** (serve
  para testar). O bloco mostra a etiqueta "teste".
- **WhatsApp**: só funciona se o plano da Clicksign incluir o WhatsApp (plano
  **Plus** ou acima; o **Start** não tem). A assinatura em si abre por um link
  enviado pelo WhatsApp oficial da Clicksign, só para números do Brasil. Se o
  plano não tiver o recurso, a Clicksign recusa e o aviso aparece na tela; use
  o canal E-mail nesse caso.
- Quem recebe por WhatsApp sem e-mail não aparece "assinou" individualmente
  enquanto os outros não terminam: o sistema só marca quando a Clicksign
  encerra o envelope (todos assinaram).
- **Contrato sempre atualizado:** o PDF dos Anexos é só o contrato original (de
  quando a locação foi criada) e não recebe as assinaturas. No bloco da assinatura,
  o botão **Abrir contrato na Clicksign (atualizado)** abre o contrato como está
  agora na Clicksign: assinado, se já foi, ou o original enquanto faltam
  assinaturas. A Clicksign só dá links que valem 5 minutos, então o botão pede um
  link novo a cada clique (não existe link permanente pela API deles). Quando
  todos assinam, o PDF assinado também entra nos Anexos. Os contratos antigos
  continuam nos Anexos, nada é apagado.
- **Texto do e-mail ao inquilino**: o sistema manda uma mensagem pronta (saudação,
  instrução de como assinar e assinatura profissional com o **nome do locador,
  "Corretor imobiliário" e o WhatsApp do cadastro dele**). O texto fica num
  lugar só (`src/lib/assinatura/mensagem.ts`) e é o mesmo no envio e no
  "Reenviar notificação". A Clicksign aceita **só texto simples** nesse campo:
  não dá para colocar imagem/logo dentro do texto. O **logotipo e as cores** do
  e-mail se configuram no painel da Clicksign (Configurações > Personalizar;
  logo 240x120, PNG; exige plano Profissional ou acima). Mudar o formato do
  e-mail por inteiro (assunto, botão) existe na API, mas depende de liberação
  da conta pela Clicksign.
- **Link de assinatura**: a Clicksign não devolve o link de cada pessoa pela
  API, então o sistema não consegue mostrá-lo na tela. O link chega no e-mail
  ou WhatsApp de cada um; também dá para ver o contrato e os signatários no
  painel da Clicksign (sandbox.clicksign.com no modo teste).
- **Modo teste (sandbox)**: a Clicksign não documenta se o sandbox entrega de
  verdade os e-mails/WhatsApp. Se o aviso aparecer em verde no sistema e mesmo
  assim nada chegar, o envio está certo e a limitação é do sandbox; para
  conferir de ponta a ponta é preciso o plano real (o aviso também depende da
  liberação do recurso na conta: 403/503 aparecem na tela).
- Um envio continua na plataforma em que foi feito, mesmo se depois a escolha
  em Configurações mudar.

## 💰 Pagamentos/Recebimentos

### Objetivo
Gerenciar recebimento de parcelas de aluguel das locações ativas.

### Layout da Página

```
┌─────────────────────────────────────────────────────────┐
│  Pagamentos                                             │
├─────────────────────────────────────────────────────────┤
│  Filtros:                                               │
│  [Mês ▼] [Ano ▼] [Status ▼] [Local ▼] [Filtrar]       │
├─────────────────────────────────────────────────────────┤
│  ┌──────────────────────────────────────────────────┐   │
│  │  🏠 ACÁCIAS - Casa 1             Parcela 5/18     │   │
│  │  👤 João Silva                   [Pendente]       │   │
│  │  📅 Vencimento: 05/11/2025                        │   │
│  │  💰 Valor Esperado: R$ 1.200,00                   │   │
│  │  💳 Valor Pago: R$ 0,00                           │   │
│  │  [Gerenciar Pagamento]                            │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

### Estrutura de Dados

**Tabela**: `payments`

**Campos**:
- `id` (UUID): Identificador único
- `rental_id` (UUID): FK para `rentals`
- `reference_month` (INTEGER): Mês de referência (1-12)
- `reference_year` (INTEGER): Ano de referência
- `due_date` (DATE): Data de vencimento
- `expected_amount` (NUMERIC): Valor esperado
- `paid_amount` (NUMERIC): Valor pago
- `payment_date` (DATE): Data do pagamento
- `status` (TEXT): Status do pagamento
- `payment_method` (TEXT): Forma de pagamento
- `payment_code` (TEXT): Código PIX
- `receipt` (TEXT): Comprovante (path do arquivo)
- `installment` (INTEGER): Número da parcela (1, 2, 3...)
- `total_installments` (INTEGER): Total de parcelas do contrato
- `observations` (TEXT): Observações (usado em rescisões)

### Regras de Negócio

#### 1. Status do Pagamento

**1.1 Lógica de Status**
```typescript
SE paid_amount >= expected_amount:
  status = 'paid'    // Pago totalmente
  
SENÃO SE paid_amount > 0:
  status = 'partial' // Pagamento parcial
  
SENÃO SE data_atual > due_date:
  status = 'overdue' // Atrasado
  
SENÃO:
  status = 'pending' // Pendente
```

**1.2 Cores dos Status**
- `paid` (Pago): Verde
- `partial` (Parcial): Amarelo
- `overdue` (Atrasado): Vermelho
- `pending` (Pendente): Cinza

**1.3 Atualização Automática**
- Status recalculado sempre que `paid_amount` ou `due_date` mudarem
- Job diário pode atualizar status de `pending` para `overdue` (não implementado)

#### 2. Gerenciamento de Pagamentos

**2.1 Dialog "Gerenciar Pagamento"**

**URL**: `/payments/manage/[id]`

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  Gerenciar Pagamento                          [X]       │
├─────────────────────────────────────────────────────────┤
│  Informações da Locação                                 │
│  🏠 ACÁCIAS - Casa 1                                    │
│  👤 João Silva                                          │
│  📅 Referência: Novembro/2025 (Parcela 5/18)           │
├─────────────────────────────────────────────────────────┤
│  Valor Esperado: R$ 1.200,00                            │
│  Valor Pago: [___________]                              │
│  Data Pagamento: [dd/mm/aaaa]                           │
│  Código PIX: [___________]                              │
│  Comprovante: [Upload]                                  │
│  Observações: [___________]                             │
├─────────────────────────────────────────────────────────┤
│  Ações Rápidas:                                         │
│  [Marcar como Pago] [Valor Parcial] [Limpar]           │
├─────────────────────────────────────────────────────────┤
│                              [Cancelar] [Salvar]        │
└─────────────────────────────────────────────────────────┘
```

**2.2 Marcar como Pago**
- Botão de ação rápida
- Define `paid_amount` = `expected_amount`
- Define `payment_date` = data atual
- Atualiza `status` = `paid`

**2.3 Registrar Pagamento Parcial**
- Define `paid_amount` com valor < `expected_amount`
- Define `payment_date` = data do pagamento
- Atualiza `status` = `partial`

**2.4 Alterar Valor Pago**
- Permitir edição de `paid_amount`
- Recalcular status automaticamente
- Validação: `paid_amount` >= 0

**2.5 Upload de Comprovante**
- **Formatos**: JPG, PNG, PDF
- **Tamanho máximo**: 5MB
- **Armazenamento**: `public/uploads/payment_[uuid].[ext]`
- **Visualização**: Link para download + preview (se imagem)

**2.6 Código PIX**
- Campo de texto livre
- Usado como identificação do pagamento
- Editável inline na tabela de pagamentos

#### 3. Filtros de Pagamentos

**3.1 Filtros Disponíveis**
- **Mês/Ano de Referência**: Dropdown (padrão: mês atual)
- **Status**: Todos, Pago, Pendente, Atrasado, Parcial
- **Local**: Dropdown com todos os locais
- **Busca**: Imóvel ou inquilino

**3.2 Ordenação**
- Clique no cabeçalho da coluna para ordenar
- Opções: Data de vencimento, Valor esperado, Status
- Crescente/Decrescente

#### 4. Impressão de Recibo

**4.1 Componente PaymentReceipt**
- Acessível via botão "Imprimir Recibo" no card de pagamento
- Disponível apenas para pagamentos com status `paid` ou `partial`

**4.2 Dados do Recibo**
```
┌─────────────────────────────────────────────────────────┐
│                    RECIBO DE PAGAMENTO                  │
│                 Gerenciador de Locações                 │
├─────────────────────────────────────────────────────────┤
│  Nº: [ID do pagamento]                                  │
│  Data de Emissão: [Data atual]                          │
├─────────────────────────────────────────────────────────┤
│  DADOS DO IMÓVEL                                        │
│  Endereço: ACÁCIAS - Casa 1                             │
│  Complemento: Casa com quintal                          │
├─────────────────────────────────────────────────────────┤
│  DADOS DO INQUILINO                                     │
│  Nome: João Silva                                       │
│  CPF/CNPJ: 123.456.789-10                               │
├─────────────────────────────────────────────────────────┤
│  DETALHES DO PAGAMENTO                                  │
│  Período de Referência: Novembro/2025                   │
│  Data de Vencimento: 05/11/2025                         │
│  Data de Pagamento: 03/11/2025                          │
│  Valor Pago: R$ 1.200,00                                │
│  Forma de Pagamento: PIX                                │
├─────────────────────────────────────────────────────────┤
│  Observações: Pagamento realizado via PIX               │
├─────────────────────────────────────────────────────────┤
│  ___________________________                             │
│  Assinatura do Proprietário                             │
└─────────────────────────────────────────────────────────┘
```

**4.3 Geração**
- Componente React com dados formatados
- Função `window.print()` para impressão
- CSS `@media print` para otimizar layout

#### 5. Edição Inline de Código PIX

**5.1 Funcionalidade**
- Clique no ícone de lápis → Campo de input
- Editar código PIX diretamente na tabela
- Botões: Salvar / Cancelar

**5.1.1 Cada linha tem o seu Código PIX (issue #144, 29/nov/2026)**
Um recebimento pago em mais de uma vez aparece no Financeiro em **várias linhas**
(uma por pagamento). Passo a passo:
1. Clique no código PIX da linha que você quer preencher e digite.
2. Aperte Enter. Só **aquela** linha guarda o código; as outras não mudam.
3. Cada linha aceita um código diferente.
Recebimentos antigos, que tinham um código só (todas as linhas mostravam o mesmo),
continuam mostrando esse código nas linhas que você ainda não editou.

**5.2 Validação**
- Permitir qualquer string alfanumérica
- Salvar na tabela `payments` → campo `payment_code`

#### 6. Card de Pagamento

**6.1 Layout do Card**
```
┌──────────────────────────────────────────────────┐
│  🏠 ACÁCIAS                    Parcela 5/18       │
│  Casa 1                        [Status Badge]    │
│  👤 João Silva                                    │
│  📞 (11) 98765-4321                               │
│  📅 Vencimento: 05/11/2025                        │
│                                                   │
│  Valor Esperado                                   │
│  R$ 1.200,00                                      │
│                                                   │
│  [Gerenciar Pagamento] [Imprimir Recibo]         │
└──────────────────────────────────────────────────┘
```

**6.2 Informações Exibidas**
- Local e complemento do imóvel
- Número da parcela (ex: 5/18)
- Nome e telefone do inquilino
- Data de vencimento
- Valor esperado (destaque)
- Status com badge colorido
- Botões de ação

### Histórico de Pagamentos, Recibo por Entrada e Exclusão (NOVO — Agosto/2026)

- Cada pagamento (total ou parcial) registrado num recebimento vira uma
  entrada em `payments.partial_payments` (JSONB), com
  `{ amount, expected_amount, payment_date, payment_method, notes,
  attachments, registered_at }` — em vez de só sobrescrever `paid_amount`.
- A tela de "Gerenciar Pagamento" mostra esse histórico com um botão de
  recibo numerado por entrada (1, 2, 3...), permitindo emitir o recibo de
  cada pagamento separadamente.
- **Excluir um recibo/pagamento específico** do histórico: recalcula
  `paid_amount` e `status` a partir do que sobrou no histórico.
- **Cancelar o recebimento** (voltar para pendente) também limpa todo o
  histórico de `partial_payments`, não deixando entradas órfãs.
- Corrigido também um travamento da página que acontecia ao fechar diálogos
  de confirmação em sequência (ex.: confirmar exclusão de um recibo logo
  depois de outra ação) — o `AlertContext` não liberava o controle de
  scroll/pointer-events do fundo da página corretamente.

### Sincronização de Recebimentos ao Editar Locação (NOVO — Agosto/2026)

Quando o valor do aluguel de uma locação é alterado (edição da Locação), os
recebimentos futuros e vencidos são recalculados automaticamente para
refletir o novo valor:

- **Recebimentos com status `overdue` (atrasado)** também são recalculados
  — antes só os `pending` eram atualizados, então um recebimento já vencido
  continuava mostrando o valor antigo mesmo depois de o aluguel ser
  reajustado na locação.
- A correção do **valor da garagem** (`garage_value`) usada nesse
  recálculo também foi corrigida para não usar um valor desatualizado
  (parado no valor antigo do imóvel).
- A lógica de sincronização, que estava duplicada entre
  `rentalUpdateService.ts` e `paymentService.ts` (podendo gerar resultados
  diferentes dependendo de qual caminho de código rodava primeiro), foi
  unificada em `rentalUpdateService.ts`. `paymentService.ts` não sincroniza
  mais recebimentos por conta própria.
- **Recebimentos que já estavam desatualizados antes dessa correção**
  foram corrigidos manualmente via SQL direto no banco (não retroativo por
  código — é uma correção pontual dos dados já existentes).

#### Mudar o DIA DE VENCIMENTO da locação (issue #146, regra do Cadu de 3/dez/2026)

Passo a passo, como o sistema trata quando você troca o dia de vencimento na
edição da locação (sem mexer nas datas de início/fim):

1. **A data muda do mês atual em diante.** Os recebimentos em aberto (pendentes
   e atrasados) do **mês atual** e dos **meses seguintes** passam a vencer no dia
   novo. Recebimentos de **meses passados** que continuam em aberto **não mudam
   de data** (é da data deles que contam multa e juros). Pagos e parciais também
   não mudam. Mês que não tem o dia novo (31 em novembro) usa o último dia do mês.
2. **Os dias entre o vencimento antigo e o novo são acertados uma vez só**, no
   **recebimento do mês atual**. Se o do mês atual já foi pago, no **primeiro em
   aberto dos meses seguintes**. Meses atrasados antigos nunca levam esse acerto.
   A conta é aluguel ÷ 30 × dias (a garagem entra em linha separada) e a linha
   aparece no bloco **Formação de Valores**, abaixo do Aluguel:
   - **Dia mais TARDE** (ex.: 5 → 15, aluguel R$ 3.000,00): o inquilino ganhou 10
     dias, então é **cobrado**: *"Aluguel - 10 dias a mais (vencimento mudou de
     05/12 para 15/12)"* = + R$ 1.000,00.
   - **Dia mais CEDO** (ex.: 15 → 1): 14 desses dias já estavam pagos, então ele
     recebe **desconto**: *"Desconto do aluguel - 14 dias já pagos (vencimento
     mudou de 15/12 para 01/12)"* = − R$ 1.400,00 (em vermelho).
   - Mudar de ida e volta (1 → 15 → 1) se anula: o que se cobra de ida se
     devolve na volta.
3. Um recebimento que estava **atrasado** e passa a vencer depois de hoje volta
   a ficar **pendente**.
4. **O fim do contrato é refeito com o dia novo.** O último vencimento regular e
   os dias do proporcional final dependem do dia de vencimento, então o
   proporcional (e o recebimento de Fim de Contrato) pendentes são recriados. Se o
   último vencimento deixa de caber até a data fim, **a parcela cheia sai** e fica
   só o proporcional; se passa a caber, a parcela cheia **entra**.
5. Mudar o dia **junto com** data de início/fim ou valor, na mesma edição, segue a
   regra de recalcular tudo do zero (sem esse acerto de dias). Faça em duas
   edições separadas se quiser o acerto.

---

## 💰 Caução

### Tipos de Pagamento

| Tipo | Descrição |
|------|-----------|
| **À vista** | Caução pago integralmente no primeiro mês |
| **Parcelado em 2x** | Caução dividido em 2 parcelas (1º e 2º mês) |
| **Parcelado em 3x** | Caução dividido em 3 parcelas (1º, 2º e 3º mês) |

> 🔒 **Toda parcela de caução tem data de vencimento** (issue #112, 25/nov/2026). O sistema não deixa salvar uma parcela sem vencimento: a tela avisa qual parcela está sem data, e o banco de dados também barra (nunca mais aparece "/NaN" na coluna Período). Existe 1 parcela antiga em produção, anterior à trava, que ficou sem vencimento — ela aparece com "-" no Período.

> ✅ **Corrigido** (02/set/2026): dois bugs relacionados ao parcelamento do
> caução foram corrigidos no código (commits `f9d2eb5d` e `0414ca4b`) e já
> estão em produção — [issue #13](https://github.com/CaduCondo/sistemaDuvoEnterprise/issues/13)
> e [issue #14](https://github.com/CaduCondo/sistemaDuvoEnterprise/issues/14),
> ambas fechadas:
>
> 1. **Edição** de uma locação já criada não atualizava corretamente o
>    número de parcelas (só mexia nas que já existiam, sem criar as que
>    faltavam nem remover as que sobravam).
> 2. **Criação** de uma locação nova com caução em 2x ou 3x só salvava a
>    1ª parcela (as parcelas 2 e 3 eram descartadas silenciosamente,
>    porque dois pontos do código tentavam criar as parcelas na mesma
>    operação).
>
> As regras de sincronização atuais (o que acontece ao aumentar/diminuir o
> número de parcelas) estão descritas logo abaixo, em "Edição do
> parcelamento numa locação existente".

### Criação do parcelamento numa locação nova

Ao criar uma locação com "Caução Parcelado?" marcado, `rentalService.create()`
é o único ponto que cria as parcelas em `deposit_installments` — antes da
correção da issue #14, o `RentalFormDialog.tsx` também tentava criar as
parcelas certas logo em seguida, e a trava de duplicidade descartava essa
2ª tentativa por completo, sem avisar o usuário.

- **1 parcela (à vista):** cria 1 registro com o valor e vencimento
  informados.
- **2 ou 3 parcelas:** cria um registro por parcela, cada um com seu
  próprio valor e vencimento (2ª e 3ª parcelas só são criadas se tiverem
  valor preenchido no formulário).
- **Vencimento da 1ª parcela:** usa a data informada no formulário; só
  cai para a data de início do contrato como último recurso, se nenhuma
  data foi informada.
- **Código PIX preenchido na 1ª parcela:** a parcela já é criada com
  `status = "paid"` (mesmo comportamento de antes, agora sempre aplicado).
- Essa lógica fica em `buildInitialDepositInstallments()`, em
  `depositInstallmentService.ts`, e é testada isoladamente em
  `depositInstallmentService.test.ts`.

### Edição do parcelamento numa locação existente

Ao editar uma locação e mudar o número de parcelas do caução, o sistema
sincroniza a tabela `deposit_installments` para refletir a nova
configuração:

- **Aumentar o número de parcelas** (ex.: 1 → 3): as parcelas que já
  existiam são atualizadas com os novos valores/vencimentos, e as que
  faltam são criadas.
- **Diminuir o número de parcelas** (ex.: 3 → 1): as parcelas que deixam
  de existir são removidas, exceto parcelas já pagas (ver regra abaixo).
- **Parcela já paga (`status = "paid"`):** nunca tem valor ou vencimento
  sobrescritos por uma edição de locação, e nunca é excluída
  automaticamente — só é excluída manualmente pelo próprio recebimento de
  caução (Financeiro > Cauções), o que reabre a parcela para cobrança.
- **Limite para reduzir a quantidade de parcelas:** não é possível
  configurar uma quantidade de parcelas menor que a quantidade de parcelas
  já pagas (não importa qual parcela — 1ª, 2ª ou 3ª — está paga, só a
  quantidade). Por exemplo, se 2 das 3 parcelas já foram pagas, só é
  possível reduzir para 2 parcelas ou manter em 3; tentar reduzir para 1
  mostra uma mensagem explicando o motivo. Para reduzir de verdade abaixo
  disso, é preciso excluir antes o(s) recebimento(s) de caução já pago(s)
  em Financeiro > Cauções.
- Essa lógica de decisão (o que criar/atualizar/remover) fica em
  `planDepositInstallmentsSync()`, em `depositInstallmentService.ts`, e é
  testada isoladamente em `depositInstallmentService.test.ts`.

### Tabela deposit_installments

**Estrutura:** O sistema mantém um registro separado para cada parcela de caução na tabela `deposit_installments`.

**Campos principais:**
- `id` (UUID): Identificador único da parcela
- `rental_id` (UUID): Referência para a locação
- `installment_number` (INTEGER): Número da parcela (1, 2 ou 3)
- `installment_total` (INTEGER): Total de parcelas do caução
- `amount` (DECIMAL): Valor desta parcela
- `due_date` (DATE): Data de vencimento (calculada automaticamente)
- `payment_date` (DATE): Data de pagamento da parcela
- `pix_code` (TEXT): Código PIX para comprovação de pagamento
- `partner_commission` (DECIMAL): Comissão do corretor parceiro (única vez)
- `internal_commission` (DECIMAL): Comissão do corretor interno (única vez)
- `status` (TEXT): Status da parcela (`pending`, `paid`, `overdue`, `cancelled`)
  - `cancelled` é novo (01/set/2026): usado quando a locação é rescindida
    com essa parcela ainda sem pagamento — ver "Aviso quando a caução está
    pendente ou parcial" na seção Rescisão de Contrato, mais abaixo. Uma
    parcela cancelada não é cobrada do inquilino e não entra na conta da
    devolução do caução.

### Datas de Vencimento das Parcelas

**IMPORTANTE:** O sistema usa campos específicos na tabela `rentals` para determinar as datas de vencimento:

| Parcela | Campo em rentals | Descrição |
|---------|------------------|-----------|
| 1ª parcela | `deposit_payment_date` | Data de pagamento da primeira parcela (campo "Data Pagamento" no formulário) |
| 2ª parcela | `deposit_installment2_payment_date` | Data de vencimento da segunda parcela |
| 3ª parcela | `deposit_installment3_payment_date` | Data de vencimento da terceira parcela |

**Exemplo:**
- Locação criada: 01/07/2025
- Caução: R$ 1.200,00 em 3x
- Data Pagamento: 01/07/2025
- Data Vencimento 2ª Parcela: 01/08/2025
- Data Vencimento 3ª Parcela: 01/09/2025

**Resultado:**
- Parcela 1/3: R$ 400,00 - Vencimento 01/07/2025
- Parcela 2/3: R$ 400,00 - Vencimento 01/08/2025
- Parcela 3/3: R$ 400,00 - Vencimento 01/09/2025

### Cálculo das Parcelas

**Regra:** Divisão igualitária com ajuste de centavos na última parcela

**Exemplo 1 - Caução R$ 1.000,00 em 3x:**
- 1ª parcela: R$ 333,33
- 2ª parcela: R$ 333,33
- 3ª parcela: R$ 333,34 (ajuste de R$ 0,01)

**Exemplo 2 - Caução R$ 1.234,56 em 2x:**
- 1ª parcela: R$ 617,28
- 2ª parcela: R$ 617,28

### Comissões de Caução

**Importante:** As comissões são registradas UMA ÚNICA VEZ no sistema, mesmo quando o caução é parcelado.

**Campos na tabela deposit_installments:**
- `partner_commission`: Valor da comissão do corretor parceiro
- `internal_commission`: Valor da comissão do corretor interno

**Regra de negócio:**
- Valores são definidos na criação da locação
- Comissões aplicam-se ao valor **total** do caução, não por parcela
- Exibidas no relatório financeiro de cauções
- Apenas parcelas da mesma locação compartilham os mesmos valores de comissão (rowspan na tabela)

**Exemplo:**
- Caução: R$ 1.200,00 (3x de R$ 400,00)
- Comissão Parceiro: R$ 360,00 (30% do total)
- Comissão Interno: R$ 240,00 (20% do total)

**Exibição na tabela:**
```
┌─────────────────────────────────────────────────────────┐
│ Local | Inquilino | Corretor | Pg Parceiro | Pg Interno│ (Rowspan - mesclado)
│                     Parceiro    R$ 360,00    R$ 240,00 │
├─────────────────────────────────────────────────────────┤
│                     Parcela 1/3 | Data | Valor | PIX   │
│                     Parcela 2/3 | Data | Valor | PIX   │
│                     Parcela 3/3 | Data | Valor | PIX   │
└─────────────────────────────────────────────────────────┘
```

### Controle de Recebimento

**Sistema de verificação:**
- Uma parcela é considerada **recebida** quando o campo `pix_code` está preenchido
- Status `paid` indica parcela paga
- Status `pending` indica parcela não paga
- Status `overdue` indica parcela atrasada

**Código PIX:**
- Campo opcional para cada parcela
- Serve como comprovação de pagamento
- Pode ser editado inline no relatório financeiro
- Facilita rastreamento e reconciliação

### Edição Inline no Relatório Financeiro

**Admin e Broker podem editar diretamente na tabela:**

1. **Código PIX** - Clique no ícone de lápis:
   - Campo de texto livre
   - Salva em `deposit_installments.pix_code`
   - Ao preencher, linha fica verde (recebido)

2. **Comissões** - Clique no valor para editar:
   - Comissão Parceiro: `deposit_installments.partner_commission`
   - Comissão Interno: `deposit_installments.internal_commission`
   - Máscara de moeda automática
   - Atualiza KPIs em tempo real

3. **Valor da Parcela** - Editável inline:
   - Campo: `deposit_installments.amount`
   - Útil para ajustes ou correções
   - Recalcula totais automaticamente

4. **Valor Devolvido** (apenas locações encerradas):
   - Campo: `rentals.returned_deposit_amount`
   - Exibido apenas quando filtro ≠ "Ativas"
   - Mesclado (rowspan) - um valor por locação
   - Usado para registrar quanto foi efetivamente devolvido ao inquilino

5. **Data pagamento** e **PIX pagamento** da devolução (apenas locações encerradas, #185):
   - Campos: `rentals.returned_deposit_payment_date` e `rentals.returned_deposit_pix_code`
   - Mesma regra de exibição do Valor Devolvido (filtro ≠ "Ativas"), um valor por locação

### Valor Devolvido

**Funcionalidade para locações encerradas:**

Quando uma locação é encerrada (rescisão), o sistema permite registrar o valor do caução que foi devolvido ao inquilino.

**Campo:** `returned_deposit_amount` na tabela `rentals`

**Regras:**
- Visível apenas para contratos com `status != 'active'`
- Editável inline no relatório financeiro (aba Cauções)
- Valor pode ser menor que o caução original (descontos por danos, etc.)
- Exibido em vermelho na coluna "Valor Devolvido"
- Aceita valor negativo (digite o "-"): aparece como **-R$ 150,00** (desde 10/dez/2026)
- Mesclado (rowspan) - um valor único por locação

**Onde fica (desde 10/dez/2026, #185):** as três colunas da devolução ficam no **fim da tabela** (canto direito), nesta ordem: **Valor Devolvido**, **Data pagamento** e **PIX pagamento**. Antes delas vêm as colunas da rescisão (Valor Corrigido p/ Devolução, Despesas Adicionais, Valor Desconto, Valor Total).

**Passo a passo para registrar uma devolução:**
1. Abra **Financeiro** e clique na aba **Cauções**.
2. No filtro de status, escolha **Encerradas** (ou **Todas as Locações**).
3. Ache a locação e, nas últimas colunas da direita:
   - clique em **Valor Devolvido** e digite quanto foi devolvido;
   - clique em **Data pagamento** e escolha o dia em que o dinheiro foi devolvido;
   - clique em **PIX pagamento** e cole o código/comprovante do PIX da devolução.
4. Aperte **Enter** (ou clique fora do campo) para salvar. **Esc** desiste da edição.
5. A planilha do botão **Exportar Excel** também traz essas três colunas quando o filtro mostra locações encerradas.

**Exemplo de uso:**
- Caução pago: R$ 1.200,00
- Danos no imóvel: R$ 300,00
- **Valor devolvido:** R$ 900,00

### Correção por IGPM

**IMPORTANTE:** Na rescisão do contrato, o caução é corrigido pelo IGPM acumulado.

**Processo:**

1. Sistema busca o **IGPM acumulado** do período da locação
2. Aplica correção sobre o valor total do caução pago
3. **Devolução:** Valor corrigido é abatido no recebimento do último mês

**Fórmula:**
```
Caução Corrigido = Caução Original × (1 + IGPM_Acumulado/100)
```

**Exemplo:**
- Caução original: R$ 1.200,00
- IGPM acumulado no período: 8,5%
- **Caução corrigido:** R$ 1.200,00 × 1,085 = R$ 1.302,00

**Observação:** O valor corrigido pelo IGPM é usado nos cálculos de rescisão. O campo `returned_deposit_amount` serve para registrar o valor efetivamente devolvido (que pode ser diferente devido a descontos).

### Isenção de Taxa no Caução

**Regra:** Taxa administrativa **NÃO é aplicada** sobre o valor do caução

**Motivo:** Caução é uma garantia, não é receita da administradora

### Recebimentos de Caução na Tela de Recebimentos (NOVO — Agosto/2026)

**O que mudou:** além de aparecerem no relatório "Detalhamento dos Cauções"
(aba Financeiro), as parcelas de caução agora também aparecem **junto com
as parcelas de aluguel na tela Recebimentos** — antes só o aluguel aparecia
lá.

**Como diferenciar caução de aluguel na tela de Recebimentos:**
- Badge/borda na cor **indigo/roxo** com o texto **"CAUÇÃO"** no dialog de
  gerenciamento (`DepositPaymentDialog.tsx`), contra o visual padrão do
  aluguel (`ManagePaymentForm.tsx`)
- O layout e os campos são propositalmente muito parecidos com o de
  aluguel (mesmas seções de informações da locação, mesmos campos de
  valor/data/forma de pagamento/anexos) — a intenção é reduzir a curva de
  aprendizado, mantendo a cor/badge como diferenciador principal

**Histórico de pagamentos + recibo por pagamento (igual ao aluguel):**
- Cada pagamento (total ou parcial) registrado numa parcela de caução vira
  uma entrada em `deposit_installments.partial_payments` (JSONB)
- A tela de Recebimentos mostra um botão de recibo numerado por entrada do
  histórico (1, 2, 3...), igual já acontecia com aluguel
- O recibo de caução (`DepositReceipt.tsx`) segue o mesmo layout/texto do
  recibo de aluguel (`PaymentReceipt.tsx`), com as substituições
  específicas de caução:
  - Título "RECIBO DE CAUÇÃO" (em vez de "RECIBO DE ALUGUEL")
  - Indicador de parcela mostra a parcela do **caução** (ex: "1/3"), não a
    parcela do contrato de aluguel
  - Texto "Recebi de [inquilino]... proveniente ao depósito de caução
    referente ao mês de [mês/ano do vencimento da parcela]..." (sem menção a
    água/luz, que é específica do recibo de aluguel)
  - Bloco de valores mostra "Caução:" em vez de "Aluguel:"
  - Mesma assinatura, botões (Imprimir/WhatsApp/Baixar PDF/Fechar) e rodapé
    de Vencimento/Pagamento do recibo de aluguel

**Trava de edição quando a parcela está paga:**
- Quando o status da parcela de caução é `paid`, a tela abre **somente
  leitura** (campos desabilitados) — igual já acontecia no recebimento de
  aluguel
- A multa e os juros **não continuam contando** depois que a parcela foi
  paga: ficam congelados nos valores históricos (`penalty_amount` /
  `interest_amount` da parcela), em vez de recalcular com base na data
  atual
- Para alterar algo numa parcela já paga, é preciso clicar no botão
  **"Editar"** (mesmo padrão do botão "Editar" do recebimento de aluguel)

**Exclusão de pagamentos individuais ou de todos:**
- Cada entrada do histórico pode ser excluída individualmente (recalcula
  `paid_amount`/status a partir do restante do histórico)
- Também é possível excluir **todos** os recebimentos da parcela de uma vez
  (zera `partial_payments`, volta a parcela para `pending`)

---

## 🔚 Rescisão de Contrato

> Atualizado em **09/dez/2026** (issue #175, pedido do Cadu). De ago/2026 (#49)
> até 09/dez/2026 a rescisão gerava **dois** recebimentos (aluguel e Rescisão).
> Agora gera **um só**, com tudo junto e um total só.

### A regra central: um Recebimento de Rescisão só

Toda rescisão feita a partir de 09/dez/2026 gera **um** Recebimento de Rescisão
(etiqueta "Rescisão", sem número de parcela, vencendo na **data da saída**), com
estes campos, nesta ordem:

| Campo | Sinal | Entra nas taxas Adm/Ger? |
|---|---|---|
| Caução Corrigido p/ Devolução | negativo (sai da imobiliária) | **Não** |
| Despesas Adicionais | positivo (cobrado do inquilino) | **Não** |
| Aluguel - Valor Proporcional | positivo (ou negativo, se for crédito) | **Sim** |
| Vaga Garagem - Valor Proporcional | positivo (ou negativo, se for crédito) | **Sim** |
| Multa Rescisória | positivo | **Sim** |
| Valor de Desconto | negativo | **Não** |

**VALOR TOTAL** = a soma dos seis. Total negativo = a imobiliária paga o
inquilino; aparece **negativo e em vermelho** na tela, na lista e no card.

As três partes que entram nas taxas ficam gravadas em colunas próprias
(`termination_proportional_rent`, `termination_proportional_garage`,
`termination_penalty`). O sistema nunca lê o texto das linhas para decidir isso.

> ⚠️ `payment_kind` continua sendo a **única** fonte de verdade sobre o tipo de
> um recebimento (`termination` = Rescisão). Texto de observação é para o
> usuário ler, nunca para o sistema decidir regra.

### O que acontece com o recebimento do mês da saída

Exemplo do Cadu: aluguel **R$ 3.000,00**, vaga **R$ 300,00**, vencimento **dia 15**.
O aluguel que vence no dia 15 paga o período que **termina** no dia 15.

| Data da saída | Recebimento de 11/2026 | O que a Rescisão cobra |
|---|---|---|
| **Antes** do dia 15 (ex.: 10/11), mês **pendente** | É **apagado** (o aluguel não vai mais até o dia 15) | Proporcional de **26 dias** (15/10 a 10/11): R$ 2.600,00 + R$ 260,00 |
| **Antes** do dia 15, mês já **pago** ou **parcial** | **Fica** (não se apaga dinheiro recebido) | **Crédito**: proporcional − mês cheio = −R$ 400,00 e −R$ 40,00 |
| **No** dia 15 | **Fica**, cheio | Sem proporcional |
| **Depois** do dia 15 (ex.: 27/11) | **Fica**, cheio, vencendo no dia 15 | Proporcional de **12 dias** (15/11 a 27/11): R$ 1.200,00 + R$ 120,00 |

Passo a passo da contagem (regra do Cadu, 09/dez/2026):
- contar os **dias de calendário** do **último vencimento** até a **data da
  saída**, contando **só um extremo** (é a conta de subtrair as datas);
- **antes** do vencimento: último vencimento é o do mês anterior. 10/11 → de
  15/10 a 10/11 = **26 dias**; 09/11 → **25 dias**;
- **depois** do vencimento: último vencimento é o do próprio mês. 27/11 → de
  15/11 a 27/11 = **12 dias**;
- valor do dia = aluguel (ou vaga) ÷ 30.

> A regra mora só em `src/lib/rescisaoUnica.ts`. A rescisão do JD. COLOMBO
> APTO 08, gravada antes com 26 dias, ficou como está (decisão do Cadu).

Em **todos** os casos:
- a multa (cláusula do contrato) entra na Rescisão;
- o Recebimento de Rescisão nasce **sempre**, mesmo sem caução pago (linha da
  devolução zerada), para poder lançar despesas ou desconto;
- **todas as parcelas dos meses seguintes são apagadas**;
- só as parcelas de aluguel são renumeradas (a Rescisão não é parcela).

### Onde a Rescisão aparece no Financeiro

- **Locações / Recebimentos**: aparece uma linha "Rescisão" com **só** o aluguel
  e vaga proporcionais + multa (a parte que é receita). Ela conta como recebida
  (e entra nas taxas) **quando a Rescisão estiver totalmente paga**.
- **Cauções**: as colunas Caução Corrigido, Despesas, Desconto e Valor Total
  continuam iguais.
- **Painel** e gráficos seguem a mesma regra das Locações.

### Rescisões feitas antes de 09/dez/2026

Continuam como estavam: **dois** recebimentos (o de aluguel, com proporcional e
multa, que entra nas taxas; e o de Rescisão, com caução, despesas e desconto, que
não entra). Nada foi convertido.

### Trocar a data de uma rescisão já feita

> Novo em **14/nov/2026** (bug de produção LEMOS APTO 22: trocar a data duas
> vezes deixou 3 rescisões e parcelas erradas).

Passo a passo para o corretor: em **Locações**, mude o filtro para **Todos**,
ache a locação rescindida e clique de novo em **Rescisão de Contrato**,
escolhendo a data nova.

A multa "proporcional ao tempo restante" é sempre calculada sobre a **data fim original do contrato**,
guardada na primeira rescisão (coluna `rentals.original_end_date`). Sem isso, ao trocar a data a multa
saía zerada, porque a data fim da locação já tinha virado a data da saída anterior.

O sistema **desfaz a rescisão anterior por inteiro** e refaz tudo com a data
nova, usando as mesmas regras acima:

- apaga o Recebimento de Rescisão antigo (e, numa rescisão de antes de
  09/dez/2026, o recebimento de proporcional e multa que ela tinha criado);
- numa rescisão antiga, devolve a parcela que ela tinha alterado ao que era;
- recria as parcelas que a rescisão antiga tinha apagado, até o mês da data
  nova — inclusive a do próprio mês, se a saída anterior foi antes do vencimento;
- no fim fica **uma rescisão só**, com a data nova.

**Proteção:** se a rescisão antiga já tem algum recebimento **pago ou parcial**,
o sistema **não refaz** e mostra um aviso, para não apagar dinheiro já
recebido. O caução devolvido e as parcelas de caução canceladas pela rescisão
antiga não são recalculados sozinhos.

### Devolução do caução

**O valor que vale é o gravado na rescisão (issue #167, 09/dez/2026).** Quando a
rescisão é feita, o caução corrigido daquele dia fica gravado no Recebimento de
Rescisão. Ao abrir esse recebimento depois, a linha **Caução Corrigido p/
Devolução** mostra esse valor gravado (ex.: LEMOS APTO 05, **-R$ 3.059,46**), e o
`VALOR TOTAL` e o "Valor a Pagar" são calculados em cima dele. A tela **não**
recalcula mais a poupança com os índices de hoje. Se a poupança de hoje desse
outro número, a explicação do valor (o texto sublinhado "Valor Corrigido pela
Taxa da Poupança") avisa: "Valor gravado na rescisão: … Pela poupança de hoje
daria …".

Exceção: o **Fim de Contrato em aberto** (nasce com a locação, com caução zerado)
continua sendo corrigido na hora até a data fim.

- A correção incide sobre o valor **efetivamente pago**, nunca sobre o
  contratado. Caução de R$ 6.000,00 em 3x com 2 parcelas pagas devolve
  sobre R$ 4.222,22 — não sobre os R$ 6.000,00.
- Caução nunca pago: **nada a devolver**.
- A correção usa a **Taxa da Poupança**, do último pagamento até a data da
  rescisão. O detalhe mês a mês fica no tooltip da tela.
- Uma parcela marcada como paga com valor R$ 0,00 é dado inconsistente
  (defeito antigo do `markDepositInstallmentAsPaid`): vale o valor da
  parcela.
- **A tabela de índices (`POUPANCA_DATABASE` em `src/services/igpmService.ts`)
  é cadastrada à mão, mês a mês**, com o valor do dia 01 da série 195 do
  Banco Central (SGS). Ela só recebe um mês depois que ele fecha (nunca um
  índice provisório). ⚠️ Corrigido em 16/out/2026 (issue #115): a tabela
  tinha ficado parada em fevereiro/2026 por 7 meses, e todo caução
  devolvido nesse meio tempo saía **sem nenhuma correção**, em silêncio.
  Agora, quando o período da correção passa do último mês cadastrado, a
  tela avisa "⚠️ Correção até MM/YYYY (último índice cadastrado)" — tanto
  na Rescisão quanto no recebimento de Fim de Contrato. Ver se o mês mais
  recente fechou e, se sim, cadastrar o índice é tarefa de manutenção
  mensal (ainda manual; buscar automaticamente pela API do Banco Central é
  ideia futura, não decidida). **Lembrete automático (25/nov/2026):** um teste
  (`igpmService.test.ts`) fica **vermelho** no GitHub Actions quando um mês
  fechou há mais de 5 dias e a tabela ainda não tem o índice dele — a mensagem
  do erro diz exatamente o que fazer. Tabela atualizada até **outubro/2026**.

### Sinais no Recebimento de Rescisão

    Valor Total = Devolução de Caução + Despesas Adicionais + Aluguel/Vaga Proporcional + Multa + Valor Desconto

| Parcela | Sinal | Significado |
|---|---|---|
| Devolução de caução | negativo | dinheiro sai da imobiliária |
| Despesas adicionais | positivo | cobrança do inquilino (reforma, limpeza, pintura) |
| Valor de desconto | negativo | concedido ao inquilino |

**Total negativo** = a imobiliária paga o inquilino.
**Total positivo** = o inquilino paga.

Valores negativos aparecem **em vermelho** em todas as telas e listas.

Desde 10/dez/2026 o campo **Valor a Pagar** também mostra a devolução com o "-" e
em vermelho (antes ele era preenchido sozinho sem o sinal). Ao salvar, o valor
pago continua gravado sem sinal.

> **Corrigido em 09/dez/2026 (issue #170, JD. COLOMBO APTO 08):** depois de pago, o
> Recebimento de Rescisão com devolução aparecia **positivo e verde** na aba
> **Recebimentos Pagos** (ex.: R$ 5.121,36), embora a tela do recebimento mostrasse
> -R$ 5.121,36. O valor pago é gravado sem sinal (é o que saiu do caixa); agora a lista
> e o card olham o valor esperado: se ele é negativo, o pago aparece **negativo e em
> vermelho** (-R$ 5.121,36). Nada muda nos totais, nas taxas nem na aba Cauções.

### Multa rescisória

Sempre uma das duas cláusulas do contrato — proporcional ao tempo restante,
ou cláusula de 12 meses. **Não existe campo de multa livre.** Desconto,
arredondamento ou perdão da multa se fazem no campo "Valor de Desconto" do
Recebimento de Rescisão, onde ficam registrados como desconto em vez de
escondidos dentro da multa.

**Cláusula 12 Meses — passo a passo (#182, 10/dez/2026):**

1. Pegue a data de início do contrato e some 12 meses. Ex.: início 10/01/2026 → **10/01/2027**.
2. Se a data de saída for nesse dia ou depois, a cláusula fica **"Isento (após 12 meses)"** e não há multa.
3. Se for antes, conte quantos **meses inteiros** faltam da saída até essa data. Se faltar menos de 1 mês, conta como **1 mês**.
4. Multa = (3 aluguéis ÷ 12) × meses que faltam.

Exemplos: aluguel R$ 1.500,00, início 10/01/2026 — saída 10/12/2026 → falta 1 mês → **R$ 375,00**;
saída 09/01/2027 → falta menos de 1 mês → **R$ 375,00**; saída 10/01/2027 → **isento**.
Aluguel R$ 1.200,00, início 01/06/2026, saída 03/09/2026 → faltam 8 meses e 29 dias → 8 meses → **R$ 2.400,00**.

> ⚠️ **Corrigido em 10/dez/2026 (#182):** antes, qualquer saída dentro do 12º mês do contrato
> aparecia como "Isento" e a multa saía zerada (caso LEMOS APTO 04). O aviso de "Isento"
> também olhava a data de hoje, e não a data de saída escolhida. A regra mora em
> `src/lib/multaRescisoria.ts`.

### Pagamento atrasado: multa e juros (#141, 28/nov/2026)

Quando o pagamento é registrado **depois do vencimento**, a tela soma ao aluguel (com garagem):
- **Multa por atraso:** uma vez, % de Configurações > Multas e Juros sobre o valor do aluguel;
- **Juros por atraso:** % **ao dia** sobre o valor do aluguel, vezes os **dias de atraso**.

Passo a passo do exemplo: aluguel R$ 1.000,00, vencido em 10/01, pago em 20/01 (10 dias), multa
de 2% e juros de 0,1% ao dia → multa R$ 20,00 + juros R$ 10,00 → **valor a pagar R$ 1.030,00**.
As caixas "remover multa" e "remover juros" tiram só a parte marcada (só multa removida: R$ 1.010,00;
só juros removido: R$ 1.020,00; os dois: R$ 1.000,00). O **valor esperado gravado** no recebimento é
esse valor a pagar (menos o desconto, se houver).

> ⚠️ **Corrigido em 28/nov/2026:** antes, com nada removido, o valor esperado gravado ficava
> **sem o juros** (ex.: R$ 1.100,00 em vez de R$ 1.103,00), embora a tela mostrasse o total certo.

### Valor Total da Rescisão (retirado em 09/dez/2026)

> **Retirado em 09/dez/2026 (issue #168), a pedido do Cadu.** As telas mostravam,
> abaixo do `VALOR TOTAL`, um bloco "VALOR TOTAL DA RESCISÃO" com a soma de todos
> os recebimentos do mesmo vencimento e a frase "A receber / A pagar ao inquilino".
> Ele confundia os usuários e **não existe mais**: nenhuma tela mostra e nenhuma
> conta usa. Cada recebimento mostra só o seu próprio `VALOR TOTAL`.

### Recibo do Recebimento de Rescisão (#86, 28/nov/2026)

Depois que o Recebimento de Rescisão é pago, o botão **Recibo** (aba Recebimentos Pagos) abre um
recibo com **cada parte do valor em uma linha** (ex.: Aluguel Proporcional, Multa Rescisória,
Caução Corrigido p/ Devolução, Despesas Adicionais, Desconto), e não o modelo de aluguel comum.
O sistema sabe que é recibo de rescisão pelo **tipo** do recebimento (e não lendo o texto do
detalhamento, que já enganou antes).

**Atualizado em 12/dez/2026 (#190), pedido do Cadu.** Passo a passo do que o recibo mostra:

1. Título: **RECIBO DE RESCISÃO** (a janela se chama "Recibo de Rescisão"). Nada de "Recibo de
   Aluguel", "depósito de aluguel" ou "contas de água e luz".
2. **Quem pagou a quem** depende do VALOR TOTAL da rescisão:
   - **Positivo** (o inquilino deve): "**Recebi de** {inquilino} a importância de R$ ...".
     Total no fim: "Total Recebido".
   - **Negativo** (nós devolvemos ao inquilino): "**Paguei ao(à) locatário(a)** {inquilino},
     **que declara ter recebido**, a importância de R$ ...". Total no fim: "Total Pago ao
     Locatário". O valor aparece **sem o "-"** no recibo — o sentido já está no texto.
3. **Endereço do imóvel**: rua e número do Local + **complemento do imóvel da locação** (ex.:
   APTO 03) + bairro, cidade, UF e CEP.
4. "assinado entre as partes em": **data de início da locação**.
5. O botão **Recibo** do **Histórico de pagamentos** (dentro do recebimento) abre esse mesmo
   recibo de rescisão — antes ele abria o de aluguel, com "IMÓVEL NÃO INFORMADO" e "Data não
   informada".

No **Histórico de pagamentos** do recebimento, a devolução ao inquilino aparece **com o "-" e em
vermelho** (ex.: -R$ 6.154,68). No banco o valor pago continua gravado sem sinal (#170); o sinal
vem do valor total negativo.

**Testes automáticos da rescisão (15/dez/2026).** A matriz `src/lib/__tests__/rescisaoMatriz.test.ts`
confere, com valores calculados à mão, todas as combinações: saída antes / no dia / depois do
vencimento (dias de calendário, valor do dia = aluguel ÷ 30), sem multa / multa de 12 meses / multa
de contrato completo, com e sem garagem, e total positivo (o inquilino nos paga: "Recebi de",
"Total Recebido") ou negativo (nós pagamos: "Paguei ao(à) locatário(a)", "Total Pago ao Locatário").
A conta da multa de contrato completo saiu da tela e foi para `src/lib/multaRescisoria.ts` (mesma
conta de antes: 3 aluguéis ÷ meses do contrato × meses inteiros que faltam).

**Campos do recibo e como são conferidos (15/dez/2026).** Todos os campos que mudam de recibo para
recibo (nome do inquilino, valor e valor por extenso, endereço com complemento, data de início da
locação, linhas de valores, vencimento, data e hora do pagamento) são montados num lugar só,
`src/lib/reciboRescisaoModelo.ts`. O recibo recebe o recebimento em dois formatos (o da lista da tela e
o do banco); antes alguns campos só eram lidos de um deles e saíam "Data não informada". Agora os dois
formatos dão o mesmo recibo, e o teste `reciboRescisaoModelo.test.ts` confere campo a campo, com total
positivo e negativo, e garante que nenhum aviso de "dado não informado" aparece quando o dado existe.

### Acordo de parcelamento do débito (#119)

> Novo em **07/out/2026**, a pedido do Cadu (caso real: SIGNORE APTO 21).
> O inquilino pode pagar o que deve da rescisão (ou qualquer débito em
> aberto) em parcelas.

**Onde:** botão **"Parcelar débito"** na lista de Locações (ícone de aperto
de mão) e dentro de qualquer recebimento em aberto (tela de Recebimentos).
Abre um assistente em 3 passos.

**1. O que entra.** Todos os recebimentos em aberto da locação (pendente,
parcial, atrasado), já marcados — dá para desmarcar. Cada um entra pelo
**saldo** (o que falta pagar) **mais a multa e os juros por atraso até
hoje**, com os percentuais de Configurações > Multas e Juros e a mesma conta
da tela de pagamento.

    Total do acordo = recebimentos em aberto (aluguel, proporcional, multa rescisória)
                    + multa e juros por atraso de cada um
                    + Despesas Adicionais
                    − Caução corrigido
                    − Valor de Desconto

- **Despesas Adicionais, Caução corrigido e Desconto** vêm do Recebimento de
  Rescisão, como estão **salvos** nele (botão "Salvar" do bloco Formação de
  Valores). Se a tela e o banco discordarem, o sistema recusa e pede para
  salvar e abrir o acordo de novo.
- O campo **Valor de Desconto** aparece sempre, mesmo com o total da
  rescisão negativo (antes sumia — revisto aqui).
- Recebimentos com vencimento **até 31/12/2025 nunca entram**: o sistema
  não existia e esses registros não são confiáveis.
- Se o total der zero ou negativo (só a devolução do caução já cobre tudo),
  **não há o que parcelar**: o saldo é a favor do inquilino.

**2. Parcelas.** De **1 a 6**, **sem juros**. A 1ª vence na data escolhida e
as seguintes no mesmo dia dos meses seguintes (dia 31 em mês curto vira o
último dia). Os centavos que sobram da divisão vão para a última parcela.
Exemplo: R$ 6.000,00 em 3x a partir de 20/10/2026 → 2.000,00 em 20/10,
20/11 e 20/12/2026.

**3. Confirmar.** Tudo é gravado de uma vez (ou nada é gravado):

| O quê | O que acontece |
|---|---|
| Recebimentos que entraram | Status **Renegociado**. Nada é apagado. Valores **congelados** (multa, juros, caução corrigido, despesas, desconto): foram combinados. Ficam só para consulta, na aba **Renegociados** de Recebimentos. |
| Parcelas | Recebimentos novos "Acordo #N - parcela k/N", cobrados normalmente. Se uma parcela atrasar, multa e juros contam sobre **ela**. |
| Caução | O caução corrigido abatido é registrado como **devolvido** (coluna "Valor Devolvido" da aba Cauções). |

**Financeiro (aba Locações) — o mesmo dinheiro nunca conta duas vezes.**
O recebimento renegociado continua aparecendo no mês dele, com status
"Renegociado", mas o **valor esperado passa a ser só o que dele já foi pago**
(R$ 0,00 se nada foi pago); o que já foi pago continua contando como
recebido no mês em que entrou. O restante é esperado nas **parcelas**, que
aparecem nos meses delas. Taxas Adm/Ger incidem sobre o que as parcelas
recebem (o caução nunca passa por elas). O mesmo vale para o Painel.

**Desfazer o acordo.** Só enquanto nenhuma parcela tiver pagamento: abrir
uma parcela (ou um renegociado) e clicar em "Desfazer acordo". As parcelas
são apagadas e os originais voltam **exatamente** como estavam (status,
multa, juros, caução devolvido).

**Proteções:** reajuste de aluguel e troca do dia de vencimento **nunca**
mexem nas parcelas do acordo.

### Aviso quando a caução está pendente ou parcial

> Novo em **01/set/2026**, a pedido do Cadu: o corretor insistia em fechar a
> rescisão mesmo com parcelas de caução em aberto.

Ao clicar em "Confirmar Rescisão", se a locação tiver alguma parcela de
caução com status **Pendente** ou **Parcial**, aparece uma pergunta antes de
continuar:

> "A locação tem cobranças de caução com status pendente ou parcial, quer
> mesmo continuar com a rescisão?"

- **Não** → a pergunta fecha e volta para o sistema. Nada muda, nenhuma
  parcela é mexida.
- **Sim** → a rescisão segue normalmente, e as parcelas de caução que nunca
  foram pagas passam para o status **Cancelado**: elas não vão ser cobradas
  do inquilino, e (como já não valiam nada pago) também não entram na conta
  da devolução.

A devolução do caução corrigida pela poupança **já só considerava** as
parcelas com status Pago desde 28/ago/2026 (ver "Devolução do caução"
acima) — isso não mudou. A novidade é só o aviso, e o cancelamento
automático das parcelas nunca pagas para que elas parem de aparecer como
"pendentes" numa locação que já acabou.

### O que esta entrega NÃO resolve

**As rescisões anteriores a esta migração continuam no formato antigo**, com
o caução misturado, e seguem distorcendo a base das taxas. Corrigi-las é
uma migração de dados própria, ainda não feita.

---

## 📊 Financeiro

### Objetivo
Apresentar relatórios financeiros consolidados com foco em receitas, despesas e análise de cauções.

### Layout da Página

```
┌─────────────────────────────────────────────────────────┐
│  Financeiro                                             │
│  [Detalhamento de Locações] [Detalhamento de Cauções]  │
├─────────────────────────────────────────────────────────┤
│  Filtros:                                               │
│  [Mês ▼] [Ano ▼] [Local ▼] [Filtrar]                  │
├─────────────────────────────────────────────────────────┤
│  KPIs FINANCEIROS                                       │
│  [Receita Bruta] [Taxa Admin] [Taxa Ger.] [Contas] [Líquida] │
├─────────────────────────────────────────────────────────┤
│  TABELA DE DETALHAMENTO                                 │
│  [Exportar Excel] [Imprimir]                            │
│  [...dados...]                                          │
└─────────────────────────────────────────────────────────┘
```

### Regras de Negócio

#### 1. Abas do Financeiro

**1.1 Aba "Detalhamento de Locações"**
- Padrão ao abrir a página
- Disponível para: Admin, Broker, Financial
- Exibe KPIs e tabela de pagamentos
- Financial vê apenas locais permitidos
- **Filtro de mês com vários meses** (pedido do Cadu, 25/nov/2026, issue #137):
  o combo de mês tem uma caixinha (checkbox) por mês. O primeiro item é
  **"Marcar todos"** e, quando os 12 estão marcados, vira **"Desmarcar todos"**.
  Passo a passo: abra o Financeiro → escolha o **ano** → abra o combo de mês →
  marque os meses que quer (ou "Marcar todos" para o **ano completo**). Os
  cards e a tabela mostram a **soma dos meses marcados**. As regras de cálculo
  são as mesmas de sempre; só o filtro mudou. Com um mês só, o resultado é o
  mesmo de antes. Sem nenhum mês marcado, a tela mostra zeros. O Excel e os
  títulos descrevem o período (ex.: "janeiro a dezembro 2026"). Só o
  Financeiro tem esse combo; Recebimentos e Painel continuam com um mês só.
  A tela busca os recebimentos em blocos de 1.000 (o banco entrega no máximo
  1.000 linhas por vez; sem isso o ano inteiro saía menor).

**1.2 Aba "Detalhamento de Cauções"**
- Disponível apenas para: Admin, Broker
- Financial **não** tem acesso (tab oculta)
- Exibe KPIs e tabela de parcelas de caução
- Inclui edição de comissões inline

**1.3 Código PIX na tabela (edição direto na célula)** — corrigido em 27/nov/2026 (#138)
- Clique no Código PIX da linha, digite e aperte **Enter** (ou saia do campo): o código é gravado.
- Um recebimento **pago em 2 ou mais vezes** aparece em várias linhas; o clique abre o campo **só na linha clicada**
  (antes abria em todas e o campo se fechava sozinho, salvando vazio e dizendo "sucesso").
- Clicar e sair **sem digitar nada não grava e não mostra aviso**. **Esc** cancela sem gravar.
- O código é do **recebimento** (não da linha): as linhas do mesmo recebimento mostram o mesmo código.

#### 2. KPIs de Locações

> ⚠️ **LEIA ANTES DE COMPARAR OS CARDS COM A TABELA** (escrito em 25/set/2026,
> depois de um caso real em produção)
>
> Os cards de cima (Receita Bruta, Taxa Adm, Taxa Ger) mostram **só o dinheiro
> que já entrou** — recebimentos com status Pago ou Parcial. A tabela de
> baixo, "Detalhamento de Locações", mostra a coluna **Val.Esp**, que é o
> valor **esperado**, tenha sido pago ou não.
>
> Ou seja: **quando há recebimento pendente, o card e a tabela não batem — e
> isso está certo.** Eles respondem a perguntas diferentes: o card diz quanto
> entrou, a tabela diz quanto era para entrar.
>
> Exemplo real (agosto/2026): filtrando o local "Outros", a tabela mostrava
> R$ 25.086,67 esperados, mas os 7 recebimentos estavam todos **Pendentes**
> (R$ 0,00 pagos). Os cards mostravam R$ 0,00 — corretamente.
>
> **Consequência importante para as isenções:** isentar um local da Taxa de
> Gerenciamento **só muda o número do card se aquele local tiver dinheiro
> recebido no mês**. Se está tudo pendente, ele já contribuía com zero para a
> taxa, então a isenção não altera nada na tela. Isso não é defeito — foi
> exatamente o que gerou a dúvida em produção. Para conferir que a isenção
> funciona, use um local com recebimento **pago** (ex.: isentar ACÁCIAS, que
> tinha R$ 9.760,00 recebidos, derruba a Taxa Ger em R$ 292,80).
>
> **Decisão do Cadu (25/set/2026):** a taxa continua sendo cobrada **somente
> sobre o valor recebido**, nunca sobre o esperado. O que foi corrigido foi a
> tela: o card agora se chama "Receita Bruta (recebido)", mostra o esperado do
> mês logo abaixo, e os cards de taxa dizem "sobre o valor recebido".

**2.1 Receita Bruta**
- **Fórmula**: Soma de `paid_amount` dos pagamentos com status `paid` ou `partial`
- **Período**: Filtrado por mês/ano selecionado
- **Query**:
```sql
SELECT SUM(paid_amount) 
FROM payments 
WHERE reference_month = X 
  AND reference_year = Y 
  AND status IN ('paid', 'partial')
```
- **Cor**: Verde
- **Formato**: R$ 1.234,56

**2.1.1 Taxas em VALOR FECHADO a partir de jan/2027** — pedido do Cadu, 09/dez/2026 (issue #172)

A partir de janeiro de 2027 as taxas deixam de ser porcentagem: cada mês desconta um valor fechado — **R$ 10.000,00 de Taxa Adm e R$ 4.000,00 de Taxa Ger**.

Passo a passo de como fica:
1. Em **Configurações > Taxas**, preencha os dois valores (R$ 10.000,00 e R$ 4.000,00) e o mês em que começa a valer (Janeiro/2027), e salve. Enquanto os valores estiverem em R$ 0,00, nada muda.
2. No **Financeiro**, os cards Taxa Adm e Taxa Ger continuam aparecendo, agora com o título "(valor fechado)". Filtrando 1 mês, mostram 10.000 e 4.000; filtrando 2 meses, 20.000 e 8.000.
3. O valor fechado vale mesmo num mês sem recebimento e **não olha as isenções por local**.
4. A **Receita Líquida** continua descontando as duas taxas, então os R$ 14.000,00 aparecem nos cards.
5. **Meses antes do início (2026 e antes) continuam com a porcentagem** — os números do passado não mudam.
6. O **Painel inicial** e o **Histórico anual das taxas** ("Sistema hoje") seguem a mesma regra.
7. A rescisão não muda: a taxa nunca entrou nela.

**2.2 Taxa de Administração** (até dez/2026, ou enquanto a forma de cobrança for "Porcentagem")
- **Fórmula**: `Receita Bruta × (percentual_taxa_admin / 100)`
- **Percentual**: Configurável em `config` (padrão: 5%)
- **Exceção**: Imóveis cujo local está em `admin_fee_exempt_locations` não entram no cálculo (isenção por local, não por usuário — ver seção 3.2)
- **Query**:
```sql
SELECT SUM(paid_amount * (taxa_admin / 100))
FROM payments p
LEFT JOIN admin_fee_exempt_locations e ON p.rental.property.location_id = e.location_id
WHERE e.location_id IS NULL  -- Não tem isenção
```
- **Cor**: Laranja
- **Formato**: R$ 1.234,56

**2.3 Taxa de Gerenciamento** (até dez/2026, ou enquanto a forma de cobrança for "Porcentagem" — ver 2.1.1)
- **Fórmula**: `Receita Bruta × (percentual_taxa_gerenciamento / 100)`
- **Percentual**: Configurável em `config` (padrão: 3%)
- **Exceção**: Imóveis cujo local está em `management_fee_exempt_locations` não entram no cálculo — lista **separada e independente** da isenção de taxa de administração (um local pode estar isento de uma, da outra, das duas ou de nenhuma)
- **Cor**: Amarelo
- **Formato**: R$ 1.234,56

**2.4 Contas do Mês**
- **Fórmula**: Soma de `amount` da tabela `location_expenses`
- **Período**: Filtrado por `reference_month` e `reference_year`
- **Tipos de despesas**: 
  - Água
  - Luz
  - Internet
  - Manutenção
  - Condomínio
  - IPTU
  - Limpeza
  - Segurança
  - Outros
- **Query**:
```sql
SELECT SUM(amount)
FROM location_expenses
WHERE reference_month = X
  AND reference_year = Y
```
- **Cor**: Vermelho
- **Formato**: R$ 1.234,56

**2.5 Receita Líquida**
- **Fórmula**: `Receita Bruta - Taxa Admin - Taxa Gerenciamento - Contas do Mês`
- **Descrição**: Valor final disponível para repasse ao proprietário
- **Cor**: Verde escuro
- **Formato**: R$ 1.234,56

**2.x Histórico anual de pagamento das taxas** — pedido do Cadu, 06/dez/2026 (issue #156)

Serve para anotar **quanto de Taxa Adm e de Taxa Ger foi de fato pago (retirado) em cada mês** e comparar com o que o sistema calcula hoje.

Passo a passo:
1. Abra **Financeiro**, aba de recebimentos (Detalhamento de Locações).
2. Clique no card **Taxa Adm** (laranja) ou **Taxa Ger** (roxo). Abre a janela "Histórico de pagamento".
3. No combo **Ano** já vem o ano atual. Troque se quiser ver outro ano (de 2020 até 5 anos à frente).
4. Em cada mês, digite o valor pago no campo (só os números: `700000` vira `R$ 7.000,00`). Deixe em branco o mês sem pagamento.
5. A linha **TOTAL** soma os meses na hora. Clique em **Salvar**.

Ao lado de cada mês, em letra menor:
- **Sistema hoje:** quanto o sistema calcula de taxa para aquele mês **agora**, somando **todos os locais** (a mesma conta do card, sem filtro de local).
- **diferença:** "Sistema hoje" menos o valor pago. Em vermelho quando o sistema mostra menos do que foi pago; em azul quando mostra mais; "sem diferença" quando bate.
- Esse número é **vivo**: se um aluguel daquele mês for pago atrasado, ou um recebimento for corrigido, o "Sistema hoje" muda sozinho na próxima vez que a janela abrir. O valor pago que você digitou **não muda**.
- Na linha TOTAL, a diferença soma só os meses que têm valor pago preenchido.

Exemplo real: Janeiro/2026 foi pago R$ 7.000,00; o sistema hoje calcula R$ 6.113,35 → diferença **-R$ 886,65**.

Quem pode: **só a Débora e o Cadu** (pedido do Cadu, 07/dez/2026). É por pessoa, não por perfil: para os outros usuários, inclusive outros administradores, o card continua mostrando o valor, mas não é clicável. A lista fica na tabela `fee_history_authorized_users`; para liberar outra pessoa é preciso incluí-la lá.
Onde fica guardado: tabela `fee_payment_history` (uma linha por taxa/ano/mês). A tela não fala direto com essa tabela; tudo passa pela rota `/api/fee-history`, que confere o perfil no servidor. A conta do "Sistema hoje" e a dos cards moram no mesmo arquivo (`src/lib/historicoTaxas.ts`), para nunca discordarem.

#### 3. Tabela de Detalhamento de Locações

**3.1 Colunas**
| Coluna | Descrição | Editável |
|--------|-----------|----------|
| Parcela | Ex: 5/18 | Não |
| Local | Nome do local | Não |
| Complemento | Casa 1, Apto 201 | Não |
| Inquilino | Nome do inquilino | Não |
| Ano | Ano de referência | Não |
| Mês | Mês de referência | Não |
| Status | Badge colorido | Não |
| Data Venc. | dd/mm/aaaa | Não |
| Data Recebida | dd/mm/aaaa | Não |
| Valor Esperado | R$ 1.234,56 | Não |
| Valor Pago | R$ 1.234,56 (verde) | Não |
| Código PIX | Chave PIX | **Sim** |

**3.2 Linha de Totais**
- Última linha da tabela
- **Valor Esperado (Total)**: Soma de todas as colunas `expected_amount`
- **Valor Pago (Total)**: Soma de todas as colunas `paid_amount`
- Fundo cinza com texto em negrito
- Valores formatados em moeda brasileira

**3.3 Ordenação**
- Clique no cabeçalho da coluna para ordenar
- Ícones: ↕️ (neutro), ↑ (crescente), ↓ (decrescente)
- Suporta ordenação por múltiplas colunas
- Mantém linha de totais sempre no final

**3.4 Edição de Código PIX Inline**
- Clique no ícone de lápis (✏️) → Campo de input
- Editar código PIX diretamente na célula
- Botões: ✅ Salvar / ❌ Cancelar
- Salva na tabela `payments.payment_code`
- Atualização em tempo real

**3.5 Exportação para Excel**
- Botão "Exportar Excel"
- Formato: `Financeiro_Locacoes_[Mês]_[Ano].xlsx`
- Inclui todas as colunas visíveis
- Linha de totais incluída
- Valores formatados em moeda brasileira
- Headers em negrito

**3.6 Impressão**
- Botão "Imprimir"
- CSS `@media print` remove:
  - Cabeçalho do sistema
  - Menu lateral
  - Botões de ação
  - Filtros
- Tabela formatada para papel A4 paisagem
- Mantém linha de totais

#### 4. KPIs de Cauções

**4.1 Valor Bruto Esperado**
- **Fórmula**: Soma de `amount` de todas as parcelas de caução
- **Filtro**: Status de locação (Ativas/Encerradas/Todas)
- **Query**:
```sql
SELECT SUM(amount)
FROM deposit_installments di
JOIN rentals r ON di.rental_id = r.id
WHERE r.status = 'active' -- não usar `is_active`, ver seção 4.1 de "Status da Locação"
```
- **Cor**: Azul
- **Formato**: R$ 1.234,56

**4.2 Valor Bruto Recebido**
- **Fórmula**: Soma de `amount` das parcelas com `pix_code` preenchido
- **Lógica**: Considera código PIX como comprovante de pagamento
- **Query**:
```sql
SELECT SUM(amount)
FROM deposit_installments
WHERE pix_code IS NOT NULL AND pix_code != ''
```
- **Cor**: Verde
- **Formato**: R$ 1.234,56

**4.3 Comissão Total**
- **Fórmula**: Soma de `partner_commission` + `internal_commission`
- **Observação**: Valores únicos por locação (não por parcela)
- **Query**:
```sql
SELECT SUM(DISTINCT partner_commission) + SUM(DISTINCT internal_commission)
FROM deposit_installments
GROUP BY rental_id
```
- **Cor**: Laranja
- **Formato**: R$ 1.234,56

**4.4 Receita Líquida**
- **Fórmula**: `Valor Bruto Recebido - Comissão Total`
- **Descrição**: Valor líquido após deduzir comissões
- **Cor**: Verde escuro
- **Formato**: R$ 1.234,56

#### 5. Tabela de Detalhamento de Cauções

**5.1 Estrutura de Agrupamento**
```
┌─────────────────────────────────────────────────────────┐
│ Local | Compl. | Inquil. | Aluguel | Total Caução | ... │ (Rowspan)
├─────────────────────────────────────────────────────────┤
│                     Parcela 1/3 | Data | Valor | PIX   │
│                     Parcela 2/3 | Data | Valor | PIX   │
│                     Parcela 3/3 | Data | Valor | PIX   │
├─────────────────────────────────────────────────────────┤
│ Local | Compl. | Inquil. | Aluguel | Total Caução | ... │ (Rowspan)
├─────────────────────────────────────────────────────────┤
│                     Parcela 1/2 | Data | Valor | PIX   │
│                     Parcela 2/2 | Data | Valor | PIX   │
└─────────────────────────────────────────────────────────┘
```

**5.2 Colunas Agrupadas (Rowspan)**
- **Local**: Nome do local
- **Complemento**: Casa 1, Apto 201
- **Inquilino**: Nome do inquilino
- **Valor Aluguel**: Valor mensal do aluguel
- **Valor Total Caução**: Valor total do caução
- **Corretor Parceiro**: Sim/Não
- **Pg Corretagem Parceiro**: Valor (editável inline)
- **Pg Corretagem Interno**: Valor (editável inline)

**5.3 Colunas Individuais (Por Parcela)**
- **Parcela**: Ex: 1/3, 2/3, 3/3
- **Data Pagamento**: dd/mm/aaaa
- **Valor Parcela**: R$ 1.234,56
- **Código PIX**: Chave PIX (editável inline)

**5.4 Coloração de Linhas**
```typescript
SE pix_code IS NOT NULL AND pix_code != '':
  backgroundColor = 'bg-green-50' // Verde claro (paga)
SENÃO:
  backgroundColor = 'bg-red-50'   // Vermelho claro (pendente)
```

**5.5 Edição de Comissões Inline**
- Clique no ícone de lápis (✏️) → Campo de input com máscara de moeda
- Editar valores de comissão diretamente na célula
- Botões: ✅ Salvar / ❌ Cancelar
- Salva em:
  - `deposit_installments.partner_commission`
  - `deposit_installments.internal_commission`
- Validação: Valor >= 0
- Atualização em tempo real

**5.6 Edição de Código PIX Inline**
- Funcionalidade idêntica à tabela de locações
- Atualiza campo `pix_code` da tabela `deposit_installments`
- Muda cor da linha automaticamente (verde = recebido)

**5.7 Filtro de Status de Locação**
- Dropdown: **Ativas** / **Encerradas** / **Todas** (padrão: Ativas).
  Até 09/dez/2026 o segundo se chamava "Canceladas" (issue #174).
- Filtra por `rentals.status === "active"` (não por `is_active`)
- Atualiza KPIs e tabela automaticamente
- **Exceção (desde 07/set/2026, correção do bug #79):** ao processar a
  Rescisão de Contrato, o `status` da locação já vira `"ended"` (ver
  "Efeitos da Rescisão" nas Regras de Locação) no mesmo instante em que o
  Recebimento de Rescisão é criado — mas, enquanto esse recebimento ainda
  estiver **pendente** de receber, a locação continua aparecendo em
  **Ativas** também, com a etiqueta **"Encerrada · rescisão em aberto"**
  ao lado do nome do inquilino. Só sai de "Ativas" depois que esse
  recebimento for marcado como recebido. Isso evita que a rescisão suma da
  aba enquanto ainda há dinheiro a acertar.
- **Encerradas** mostra SEMPRE toda locação encerrada, com ou sem rescisão
  em aberto (issue #174 — antes, a encerrada com rescisão em aberto não
  aparecia ali, e o Cadu não achou a LEMOS APTO 05).

**5.8 Linha de Totais**
```
┌─────────────────────────────────────────────────────────┐
│ TOTAIS                                                   │
├─────────────────────────────────────────────────────────┤
│ Valor Total Caução (soma única por locação)             │
│ Comissão Parceiro (soma única por locação)              │
│ Comissão Interno (soma única por locação)               │
│ Valor Parcela (soma de todas as parcelas individuais)   │
└─────────────────────────────────────────────────────────┘
```
- Fundo cinza escuro (`bg-gray-200`)
- Texto em negrito
- Valores formatados em moeda

#### 6. Permissões por Perfil

**6.1 Usuário Financial**
- **Locações**: Visualiza apenas dados de locais permitidos (`user_location_permissions`)
- **KPIs**: Calculados apenas com dados permitidos
- **Tabelas**: Filtradas por `location_id`
- **Cauções**: **SEM ACESSO** (aba oculta)

**6.2 Usuário Admin/Broker**
- **Acesso Total**: Visualiza todos os dados sem restrição
- **Locações**: Acesso completo
- **Cauções**: Acesso completo
- **Edição**: Pode editar comissões e códigos PIX

---

## ⚙️ Configurações

### Objetivo
Centralizar configurações globais do sistema, gerenciar usuários, permissões e despesas.

### Layout da Página

```
┌─────────────────────────────────────────────────────────┐
│  Configurações                                          │
│  [Gerais] [Usuários] [Permissões] [Despesas Locais]    │
├─────────────────────────────────────────────────────────┤
│  [...conteúdo da aba selecionada...]                   │
└─────────────────────────────────────────────────────────┘
```

### Regras de Negócio

#### 1. Aba "Configurações Gerais"

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  Taxas Administrativas                                  │
│  Taxa de Administração (%): [_____] (padrão: 5%)       │
│  Taxa de Gerenciamento (%): [_____] (padrão: 3%)       │
│  [Salvar Configurações]                                 │
└─────────────────────────────────────────────────────────┘
```

**1.1 Taxa de Administração**
- **Valor padrão**: 5%
- **Aplicação**: Sobre receita bruta de locações
- **Editável**: Apenas por Admin
- **Persistência**: Tabela `config` (chave: `admin_fee_percentage`)

**1.2 Taxa de Gerenciamento**
- **Valor padrão**: 3%
- **Aplicação**: Sobre receita bruta de locações
- **Editável**: Apenas por Admin
- **Persistência**: Tabela `config` (chave: `management_fee_percentage`)

**1.2.1 Forma de cobrança: Porcentagem ou Valor fechado (#172)**
- No topo da aba de taxas ficam sempre à vista (sem botão de ligar): **Taxa de Administração (R$ por mês)**, **Taxa de Gerenciamento (R$ por mês)** e **Vale a partir de** (mês/ano).
- Com algum dos dois valores maior que zero, o valor fechado vale a partir do mês escolhido. Com os dois em R$ 0,00, tudo continua em porcentagem.
- As porcentagens continuam na tela: valem para os meses anteriores ao início do valor fechado.
- Gravado na tabela `configs`: `fee_mode` (`percentage`/`fixed`), `admin_fee_fixed_amount`, `management_fee_fixed_amount`, `fixed_fee_start`.

**1.3 Validações**
- Valores devem ser >= 0 e <= 100
- Formato: Número decimal com 2 casas

#### 1.4 Aba "Formas Pagamento"

Cadastro das formas de pagamento que aparecem nos recebimentos (PIX,
Dinheiro, Transferência, etc.). Guardado na tabela `payment_methods`.

**Campos**: Nome (obrigatório), Código (gerado sozinho a partir do nome se
ficar em branco), Ordem de exibição e Ativo (sim/não).

> ⚠️ **Corrigido em 17/set/2026 (issue #107)**: esta tela não tinha
> conferência nenhuma de repetido -- dava para cadastrar duas formas de
> pagamento "PIX", exatamente o mesmo problema dos Locais duplicados
> (#106). Agora o sistema recusa nome OU código já usados por outra forma
> de pagamento, e segue a mesma regra geral de todos os cadastros: o botão
> de salvar fica bloqueado ("Carregando...") até a lista chegar do banco,
> para a conferência nunca ser feita contra uma lista vazia.

**Passo a passo**:

1. Vá em **Configurações → Formas Pagamento** e clique em **Nova Forma**.
2. Espere o botão de salvar sair de "Carregando..." e virar **Criar**.
3. Preencha o nome. O código é preenchido sozinho, mas pode ser trocado.
4. Se o nome ou o código já existirem, aparece **"Já existe uma forma de
   pagamento com este nome ou código"** e nada é gravado.

#### 2. Aba "Usuários"

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  Usuários do Sistema                      [+ Novo]      │
├─────────────────────────────────────────────────────────┤
│  ┌──────────────────────────────────────────────────┐   │
│  │  João Silva                    [Admin]           │   │
│  │  joao@email.com                                  │   │
│  │  [Editar] [Excluir]                              │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

**2.1 Perfis (Roles)**
- `admin`: Acesso total ao sistema
- `broker`: Acesso a gestão de locações e financeiro
- `financial`: Acesso apenas a dados financeiros de locais permitidos
- `user`: Acesso básico (futuro)

**2.2 Cadastro de Usuário**
- **Email**: Único, formato válido
- **Nome completo**: Obrigatório
- **Senha**: Mínimo 6 caracteres (somente no cadastro)
- **Perfil (role)**: Obrigatório
- **Status**: Ativo/Inativo

**2.3 Validações**
- Email deve ser único no sistema
- Senha mínima de 6 caracteres
- Perfil deve ser válido (admin, broker, financial, user)

**2.4 Autenticação**
- Sistema usa Supabase Auth
- Login via email + senha
- Sessão persistida em localStorage
- Token JWT para API

**2.5 Exclusão de Usuário**
- Admin pode excluir qualquer usuário
- **Não pode excluir a si mesmo**
- Confirmação obrigatória via AlertDialog
- **Cascata**: Remover permissões associadas

**2.6 Edição de Usuário**
- Todos os campos são editáveis exceto email
- Senha só pode ser alterada pelo próprio usuário (não implementado)
- Alteração de perfil atualiza permissões automaticamente

#### 3. Aba "Permissões"

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  Gerenciar Permissões                                   │
│  Usuário: [Selecionar Usuário ▼]                       │
├─────────────────────────────────────────────────────────┤
│  Permissões de Acesso por Local                         │
│  ☐ ACÁCIAS                                              │
│  ☐ BAMBUÍ                                               │
│  ☐ CEDRO                                                │
│  [Salvar Permissões]                                    │
├─────────────────────────────────────────────────────────┤
│  Isenções de Taxa                                       │
│  ☐ ACÁCIAS                                              │
│  ☐ BAMBUÍ                                               │
│  ☐ CEDRO                                                │
│  [Salvar Isenções]                                      │
└─────────────────────────────────────────────────────────┘
```

**3.1 Permissões por Local**

**Tabela**: `user_location_permissions`

**Funcionalidade**:
- Associa usuário a locais específicos
- Apenas usuários `financial` precisam de permissões explícitas
- Admin/Broker têm acesso a todos os locais automaticamente

**Atribuição**:
1. Admin seleciona usuário no dropdown
2. Sistema carrega locais permitidos (checkboxes marcados)
3. Admin marca/desmarca locais
4. Clica em "Salvar Permissões"
5. Sistema:
   - Deleta permissões antigas do usuário
   - Insere novos registros em `user_location_permissions`

**Validação**:
- Permissões só aplicam-se a usuários `financial`
- Admin/Broker: checkboxes desabilitados (acesso total)
- Remover todas as permissões = sem acesso a nenhum dado

**Efeito no Sistema**:
- Usuário vê apenas:
  - Imóveis dos locais permitidos
  - Locações dos imóveis permitidos
  - Pagamentos das locações permitidas
  - KPIs calculados apenas com dados permitidos

**3.2 Isenções de Taxa**

> ⚠️ Corrigido em 03/set/2026: esta seção descrevia um mecanismo antigo
> (isenção por usuário, tabela `user_fee_exemptions`) que nunca chegou a
> ser usado de verdade e foi removido do banco na limpeza de 03/set/2026
> (ver `docs/tickets/PROD-remover-tabelas-funcoes-nao-usadas.sql`). O que o
> sistema usa de fato é o mecanismo abaixo.

**Tabelas**: `admin_fee_exempt_locations` e `management_fee_exempt_locations`
(duas tabelas separadas e independentes — um local pode estar isento só da
taxa de administração, só da de gerenciamento, das duas, ou de nenhuma).

**Funcionalidade**:
- A isenção é por **local** (`location_id`), não por usuário — não existe
  "isentar só para o corretor X". Quando um local está na lista, a taxa
  correspondente deixa de ser cobrada dele para **todo mundo** que olhar o
  financeiro daquele local.
- Ao calcular as taxas, o sistema ignora as receitas dos locais que estão
  em cada uma dessas duas listas.

**Onde configurar** (Configurações → aba Permissões):
1. A tela mostra dois cartões lado a lado: "Isenção de Taxa Gerenciamento" e
   "Isenção de Taxa Admin".
2. Em cada um, clique em "Gerenciar Locais Isentos".
3. Marque ou desmarque os locais na lista (um local marcado aparece com a
   etiqueta "Isento").
4. Clique em "Salvar Isenções".
5. Sistema:
   - Remove da tabela os locais que foram desmarcados
   - Insere na tabela os locais que foram marcados

**Efeito nos Cálculos**:
```typescript
Para cada pagamento ao calcular a taxa de administração:
  SE location_id do imóvel está em admin_fee_exempt_locations:
    NÃO somar para taxa de administração
  SENÃO:
    Somar normalmente

Para cada pagamento ao calcular a taxa de gerenciamento:
  SE location_id do imóvel está em management_fee_exempt_locations:
    NÃO somar para taxa de gerenciamento
  SENÃO:
    Somar normalmente
```

#### 4. Aba "Despesas de Locais"

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  Despesas de Locais                       [+ Nova]      │
│  Filtros: [Mês ▼] [Ano ▼] [Local ▼] [Tipo ▼]          │
├─────────────────────────────────────────────────────────┤
│  ┌──────────────────────────────────────────────────┐   │
│  │  ACÁCIAS                          Nov/2025        │   │
│  │  Tipo: Água                                       │   │
│  │  Valor: R$ 150,00                                 │   │
│  │  Status: Pago                                     │   │
│  │  Descrição: Conta de água                         │   │
│  │  [Editar] [Excluir]                               │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

**4.1 Tabela `location_expenses`**
- Registra despesas mensais por local
- Entra no cálculo de "Contas do Mês" no Financeiro

**4.2 Tipos de Despesas**
- `water` (Água)
- `electricity` (Luz)
- `internet` (Internet)
- `maintenance` (Manutenção)
- `condominium` (Condomínio)
- `property_tax` (IPTU)
- `cleaning` (Limpeza)
- `security` (Segurança)
- `other` (Outros)

**4.3 Cadastro de Despesa**
- **Local** (location_id): Obrigatório, FK para `locations`
- **Tipo** (type): Obrigatório, dropdown
- **Valor** (amount): Obrigatório, > 0
- **Mês de Referência** (reference_month): 1-12
- **Ano de Referência** (reference_year): Obrigatório
- **Descrição** (description): Opcional
- **Status** (status): `pending` ou `paid`

**4.4 Validações**
- Valor > 0
- Mês entre 1 e 12
- Tipo deve ser válido
- **Não permitir duplicatas** (mesmo local + tipo + mês/ano)

**4.5 Efeito no Financeiro**
- Despesas entram no cálculo de "Contas do Mês"
- Reduzem a receita líquida
- Query:
```sql
SELECT SUM(amount)
FROM location_expenses
WHERE reference_month = X
  AND reference_year = Y
  AND location_id IN (locais permitidos se Financial)
```

**4.6 Filtros**
- Mês/Ano de referência
- Local
- Tipo de despesa
- Status (pago/pendente)

#### Aba "Assinatura" (issue #180, 10/dez/2026)

Só **administrador**. Serve para escolher a plataforma de assinatura digital
dos contratos (ver "Assinatura digital do contrato" em Locações).

**Passo a passo:**

1. Na Clicksign, gere o **Access Token** da API (conta de teste = sandbox).
   A integração por API já vem no plano Start; WhatsApp só do Plus em diante.
2. No cartão da Clicksign, cole o token e clique **Salvar acesso**.
3. Clique **Testar conexão**. Verde = funcionando.
4. Copie o **Endereço do aviso automático** do cartão e cole no painel da
   plataforma (Webhooks / Connect). Se a plataforma mostrar um "segredo" do
   webhook, cole no campo de segredo e salve.
5. Em **Provedor em uso**, escolha a plataforma, deixe o **Modo teste** como
   quiser e clique **Salvar**.

**Regras de segurança:**
- O acesso digitado é guardado **criptografado** no servidor e **nunca volta
  para a tela**: depois de salvo, o campo mostra só "•••• configurado". Para
  trocar, é só digitar de novo; campo vazio mantém o que já estava.
- **Apagar acesso** tira o acesso daquela plataforma.
- O endereço do aviso automático tem uma chave secreta: aviso sem ela é
  recusado. A situação nunca é tirada só do aviso: o sistema confere na própria
  plataforma.
- O provedor **Simulado** só existe fora da produção, para os testes
  automáticos (não manda nada para ninguém).

---

## 🌐 Página Pública de Imóveis

### Objetivo
Exibir imóveis disponíveis para locação em uma página pública, permitindo que potenciais inquilinos vejam e demonstrem interesse.

### URLs

| Página | URL | O que mostra |
|---|---|---|
| Lista de anúncios | `/` | Todos os imóveis com status `available` |
| Anúncio individual | `/imovel/[código]` | Um imóvel só — é este o link que se divulga |

**Exemplo**: `https://duvoenterprise.com.br/imovel/0139`

> ⚠️ Corrigido em 23/ago/2026: esta seção documentava a rota
> `/locations/[location_id]`, que **não existe no sistema**. A lista de
> anúncios é a própria página inicial.

### Layout da Página

```
┌─────────────────────────────────────────────────────────┐
│  [Logo] ACÁCIAS - Imóveis Disponíveis                   │
│  [Compartilhar] [WhatsApp]                              │
├─────────────────────────────────────────────────────────┤
│  Filtros:                                               │
│  [Tipo ▼] [Preço Min-Max] [Quartos ▼] [Ordenar ▼]     │
│  [Modo: Grade/Lista]                                    │
├─────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐     │
│  │  [Imagem]   │  │  [Imagem]   │  │  [Imagem]   │     │
│  │  Casa 1     │  │  Casa 2     │  │  Apto 201   │     │
│  │  R$ 1.200   │  │  R$ 1.500   │  │  R$ 800     │     │
│  │  3Q · 2B    │  │  4Q · 3B    │  │  1Q · 1B    │     │
│  │  120m²      │  │  150m²      │  │  45m²       │     │
│  │  [Ver Mais] │  │  [Ver Mais] │  │  [Ver Mais] │     │
│  └─────────────┘  └─────────────┘  └─────────────┘     │
└─────────────────────────────────────────────────────────┘
```

### Regras de Negócio

#### 1. Acesso Público
- **SEM autenticação**: qualquer pessoa pode acessar, e isso vale tanto para
  a lista (`/`) quanto para o anúncio individual (`/imovel/[código]`).
- **SEM menu lateral**: layout simplificado.
- **URL compartilhável**: pode ser enviada via WhatsApp, e-mail, etc.

> ⚠️ **Onde isso é decidido no código, e a armadilha que já custou caro.**
>
> Quem libera uma página para visitante sem login é a lista `publicRoutes`,
> em `src/contexts/AuthContext.tsx`. Quem não está nessa lista é mandado para
> a home.
>
> A lista compara com `router.pathname`, que é o **padrão** da rota
> (`/imovel/[id]`), e **não** o endereço que aparece na barra do navegador
> (`/imovel/0139`). Página nova que precise ser pública tem que entrar ali
> com o padrão, do jeito que o arquivo aparece em `src/pages/`.
>
> Em 23/ago/2026 (issue #56) descobriu-se que `/imovel/[id]` nunca tinha sido
> incluída: **todo visitante sem login que abrisse um link de anúncio era
> jogado para a home**, e o imóvel nunca aparecia. Quem estava logado no
> Gerenciador não via o problema — ou seja, o único público afetado era
> exatamente o público-alvo do anúncio.
>
> Coberto agora por um cenário automático marcado com `@smoke`, em
> `e2e/features/11-anuncio-publico.feature`, que abre o link curto **sem
> sessão** e exige continuar na página do anúncio.

#### 2. Imóveis Exibidos
- **Filtro**: Apenas imóveis com `availability = 'available'`
- **Filtro**: Apenas do local especificado na URL (`location_id`)
- **Ordenação padrão**: Mais recentes primeiro

#### 3. Filtros Disponíveis

**3.1 Tipo de Imóvel**
- Dropdown: Todos, Casa, Apartamento, Comercial, Terreno, Quarto
- Filtra por `properties.type`

**3.2 Faixa de Preço**
- Input: Preço mínimo e máximo
- Filtra por `properties.rental_price` (+ `garage_value` se houver)

**3.3 Número de Quartos**
- Dropdown: Todos, 1, 2, 3, 4+
- Filtra por `properties.bedrooms`

**3.4 Ordenação**
- **Mais Recentes**: `created_at DESC`
- **Menor Preço**: `rental_price ASC`
- **Maior Preço**: `rental_price DESC`
- **Maior Área**: `area DESC`

#### 4. Modo de Visualização

**4.1 Modo Grade (Grid)**
- Cards lado a lado (3 colunas em desktop, 1 em mobile)
- Imagem principal como thumbnail
- Informações resumidas

**4.2 Modo Lista**
- Cards em lista vertical (1 por linha)
- Imagem à esquerda, informações à direita
- Mais espaço para descrição

#### 5. Card de Imóvel Público

**Layout**:
```
┌──────────────────────────────────┐
│        [Imagem Principal]        │
├──────────────────────────────────┤
│  Casa 1                          │
│  💰 R$ 1.200,00/mês              │
│  🛏️ 3 Quartos · 🚿 2 Banheiros   │
│  📐 120 m²                       │
│  🚗 Garagem: R$ 200,00           │
│  [Ver Mais Detalhes]             │
└──────────────────────────────────┘
```

**Informações Exibidas**:
- Imagem principal (primeira da galeria)
- Complemento (Casa 1, Apto 201)
- Valor do aluguel
- Número de quartos e banheiros
- Área em m²
- Valor da garagem (se houver)
- Botão para ver detalhes

#### 6. Página de Detalhes Públicos

**URL**: `/locations/[location_id]/[property_id]`

**Layout**:
```
┌─────────────────────────────────────────────────────────┐
│  [← Voltar]  ACÁCIAS - Casa 1                           │
├─────────────────────────────────────────────────────────┤
│  ┌─────────────────┐  Informações                      │
│  │                 │  💰 R$ 1.200,00/mês               │
│  │   [Galeria de   │  🚗 Garagem: R$ 200,00            │
│  │    Imagens]     │  🛏️ 3 Quartos                     │
│  │                 │  🚿 2 Banheiros                    │
│  └─────────────────┘  📐 120 m²                        │
├─────────────────────────────────────────────────────────┤
│  Descrição                                              │
│  Casa ampla com quintal e área de serviço...           │
├─────────────────────────────────────────────────────────┤
│  Demonstrar Interesse                                   │
│  Nome: [___________]                                    │
│  Email: [___________]                                   │
│  Telefone: [___________]                                │
│  Mensagem: [___________]                                │
│  [Enviar]                                               │
└─────────────────────────────────────────────────────────┘
```

**Funcionalidades**:
- Galeria de imagens com lightbox
- Todas as informações do imóvel
- Formulário de interesse (futuro)
- Botão de WhatsApp direto

#### 7. Compartilhamento

**7.1 Botões de Compartilhamento**
- **WhatsApp**: Abre WhatsApp com mensagem pré-formatada
- **Copiar Link**: Copia URL para área de transferência
- **Facebook**: Compartilha no Facebook (futuro)
- **Email**: Abre cliente de email com link (futuro)

**7.2 Mensagem Pré-formatada (WhatsApp)**
```
Olá! Tenho interesse neste imóvel:

ACÁCIAS - Casa 1
Valor: R$ 1.200,00/mês
Quartos: 3 | Banheiros: 2
Área: 120 m²

Link: https://seusite.com/locations/[id]/[property_id]
```

#### 8. Formulário de Interesse (Futuro)
- Nome completo
- Email
- Telefone
- Mensagem (opcional)
- Envio por email ou salvo no sistema

---

## 🔄 Fluxos Completos

### Fluxo 1: Criar Nova Locação com Caução Parcelado

**Cenário**: Criar locação de 12 meses com caução de R$ 1.200 parcelado em 3x

**Passo a Passo**:

1. **Admin/Broker acessa "Locações"**
2. **Clica em "+ Nova Locação"**
3. **Preenche formulário**:
   - Imóvel: ACÁCIAS - Casa 1
   - Inquilino: João Silva
   - Data Início: 01/07/2025
   - Data Fim: 30/06/2026 (12 meses)
   - Valor Aluguel: R$ 1.000,00
   - Dia Vencimento: 5
   - Garagem: Sim (R$ 200,00)
   - Método Pagamento: PIX
   - Código PIX: joao@pix.com
   - Caução: R$ 1.200,00
   - Parcelas Caução: 3x
   - Corretor Parceiro: Não
   - Comissão Interna: R$ 600,00
4. **Clica em "Salvar"**

**Sistema executa**:

```typescript
// 1. Criar registro na tabela rentals
INSERT INTO rentals (
  property_id, tenant_id, start_date, end_date,
  monthly_rent, due_day, has_garage, garage_value,
  payment_method, pix_code, security_deposit, 
  deposit_installments, internal_broker_commission,
  is_active
) VALUES (...)

// 2. Gerar 12 parcelas de aluguel
// Primeira parcela pode ser proporcional
FOR mes = 1 TO 12:
  INSERT INTO payments (
    rental_id, reference_month, reference_year,
    due_date, expected_amount, status, payment_method,
    installment, total_installments
  ) VALUES (...)

// 3. Gerar 3 parcelas de caução
FOR parcela = 1 TO 3:
  INSERT INTO deposit_installments (
    rental_id, installment_number, total_installments,
    installment_total, amount, payment_date,
    internal_commission
  ) VALUES (...)

// 4. Atualizar status do imóvel
UPDATE properties 
SET availability = 'rented' 
WHERE id = property_id

// 5. Atualizar status do inquilino
UPDATE tenants 
SET status = 'renter' 
WHERE id = tenant_id
```

**Resultado Final**:
- ✅ Locação criada com status ativo
- ✅ 12 pagamentos gerados (1/12 até 12/12)
- ✅ 3 parcelas de caução geradas (1/3, 2/3, 3/3)
- ✅ Imóvel marcado como "Alugado"
- ✅ Inquilino marcado como "Locatário"

---

### Fluxo 2: Registrar Pagamento Parcial

**Cenário**: Inquilino pagou R$ 800,00 de um aluguel de R$ 1.200,00

**Passo a Passo**:

1. **Admin/Broker acessa "Pagamentos"**
2. **Filtra por mês/ano da parcela**
3. **Localiza pagamento pendente**
4. **Clica em "Gerenciar Pagamento"**
5. **Preenche formulário**:
   - Valor Pago: R$ 800,00
   - Data Pagamento: 03/11/2025
   - Código PIX: 12345678901234567890
   - Comprovante: [upload de arquivo]
6. **Clica em "Salvar"**

**Sistema executa**:

```typescript
// 1. Atualizar pagamento
UPDATE payments SET
  paid_amount = 800.00,
  payment_date = '2025-11-03',
  payment_code = '12345678901234567890',
  receipt = 'payment_uuid.pdf',
  status = 'partial'  // Calculado: paid_amount < expected_amount
WHERE id = payment_id

// 2. Salvar comprovante
// Arquivo movido para public/uploads/payment_uuid.pdf
```

**Resultado Final**:
- ✅ Pagamento atualizado com valor parcial
- ✅ Status alterado para "Parcial" (badge amarelo)
- ✅ Comprovante salvo e disponível para download
- ✅ Saldo devedor: R$ 400,00

---

### Fluxo 3: Fazer Rescisão de Contrato no 9º Mês

> ⚠️ Exemplo antigo, de antes da #49. As regras em vigor (um Recebimento de
> Rescisão só, desde 09/dez/2026) estão em [🔚 Rescisão de Contrato](#-rescisão-de-contrato).

**Cenário**: Locação de 18 meses, rescisão no 9º mês (março/2026)

**Passo a Passo**:

1. **Admin/Broker acessa "Locações"**
2. **Localiza locação ativa**
3. **Clica em "Rescindir Contrato"**
4. **Dialog de Rescisão abre**
5. **Preenche formulário**:
   - Data Rescisão: 20/03/2026
   - Aplicar Multa: Sim (Multa 12 meses = R$ 3.600,00)
   - Sistema calcula automaticamente:
     - Aluguel Proporcional: R$ 800,00 (20 dias de março)
     - Caução Corrigido (IGPM): R$ 1.250,00
     - Valor Final: R$ 800,00 + R$ 3.600,00 - R$ 1.250,00 = **R$ 3.150,00**
6. **Clica em "Confirmar Rescisão"**

**Sistema executa** (função `processContractTermination`):

```typescript
// PASSO 1-7: Calcular e atualizar recebimento de março/2026
UPDATE payments SET
  expected_amount = 3150.00,
  payment_date = '2026-03-20',
  status = 'pending',
  observations = JSON com breakdown dos valores
WHERE rental_id = X AND reference_month = 3 AND reference_year = 2026

// PASSO 7.5: Atualizar data fim do contrato
UPDATE rentals
SET end_date = '2026-03-20'
WHERE id = rental_id

// PASSO 8: Deletar parcelas 10-18 (abril-dezembro/2026)
DELETE FROM payments
WHERE rental_id = X
  AND due_date >= '2026-04-01'

// PASSO 9: Recalcular números de parcela (1/9 até 9/9)
UPDATE payments SET
  installment = ROW_NUMBER,
  total_installments = 9
WHERE rental_id = X
ORDER BY due_date

// PASSO 9.1: Validar deleção
SELECT COUNT(*) FROM payments 
WHERE rental_id = X AND due_date >= '2026-04-01'
-- Deve retornar 0, senão THROW ERROR

// PASSO 9.2: Validar recálculo
SELECT COUNT(*) FROM payments WHERE rental_id = X
-- Deve retornar 9, senão THROW ERROR
```

**Resultado Final**:
- ✅ Parcela 9 (março/2026) atualizada com:
  - Aluguel proporcional (20 dias)
  - + Multa de R$ 3.600,00
  - - Caução corrigido de R$ 1.250,00
  - = Valor final de R$ 3.150,00
- ✅ Data fim do contrato: 20/03/2026 (era 31/12/2026)
- ✅ Parcelas 10-18 deletadas (abril-dezembro/2026)
- ✅ Todas as parcelas renumeradas: 1/9, 2/9... 9/9
- ✅ Imóvel volta para "Disponível"
- ✅ Inquilino volta para "Ativo"

---

### Fluxo 4: Gerar Relatório Financeiro Mensal

**Cenário**: Admin quer visualizar relatório de novembro/2025

**Passo a Passo**:

1. **Admin acessa "Financeiro"**
2. **Aba "Detalhamento de Locações" já selecionada**
3. **Seleciona filtros**:
   - Mês: Novembro
   - Ano: 2025
   - Local: Todos
4. **Clica em "Filtrar"**

**Sistema executa**:

```typescript
// 1. Calcular KPIs
// Receita Bruta
SELECT SUM(paid_amount) 
FROM payments 
WHERE reference_month = 11 
  AND reference_year = 2025 
  AND status IN ('paid', 'partial')
// Resultado: R$ 25.000,00

// Taxa de Administração (5%)
receitaBruta * 0.05 = R$ 1.250,00
(excluindo locais com isenção)

// Taxa de Gerenciamento (3%)
receitaBruta * 0.03 = R$ 750,00
(excluindo locais com isenção)

// Contas do Mês
SELECT SUM(amount)
FROM location_expenses
WHERE reference_month = 11
  AND reference_year = 2025
// Resultado: R$ 500,00

// Receita Líquida
25.000 - 1.250 - 750 - 500 = R$ 22.500,00

// 2. Carregar tabela de pagamentos
SELECT 
  p.*,
  prop.complement,
  loc.name as location_name,
  t.name as tenant_name
FROM payments p
JOIN rentals r ON p.rental_id = r.id
JOIN properties prop ON r.property_id = prop.id
JOIN locations loc ON prop.location_id = loc.id
JOIN tenants t ON r.tenant_id = t.id
WHERE p.reference_month = 11
  AND p.reference_year = 2025
ORDER BY p.due_date

// 3. Calcular totais da tabela
totalEsperado = SUM(expected_amount)
totalPago = SUM(paid_amount)
```

**Resultado Final**:
- ✅ KPIs exibidos no topo
- ✅ Tabela com todos os pagamentos de novembro/2025
- ✅ Linha de totais no final da tabela
- ✅ Botões de exportação e impressão disponíveis

**Ações Disponíveis**:
- **Exportar Excel**: Gera arquivo `Financeiro_Locacoes_Novembro_2025.xlsx`
- **Imprimir**: Abre dialog de impressão do navegador
- **Editar Código PIX**: Clique inline na célula

---

### Fluxo 5: Atribuir Permissões de Local para Usuário Financial

**Cenário**: Admin quer dar acesso ao usuário "Maria" apenas aos locais ACÁCIAS e BAMBUÍ

**Passo a Passo**:

1. **Admin cria usuário "Maria"**:
   - Email: maria@email.com
   - Nome: Maria Silva
   - Perfil: Financial
   - Senha: ******
2. **Admin acessa "Configurações" → "Permissões"**
3. **Seleciona usuário "Maria" no dropdown**
4. **Sistema carrega lista de todos os locais (desmarcados)**
5. **Admin marca checkboxes**:
   - ✅ ACÁCIAS
   - ✅ BAMBUÍ
   - ☐ CEDRO
   - ☐ JACARANDÁ
6. **Clica em "Salvar Permissões"**

**Sistema executa**:

```typescript
// 1. Deletar permissões antigas (se houver)
DELETE FROM user_location_permissions
WHERE user_id = maria_id

// 2. Inserir novas permissões
INSERT INTO user_location_permissions (user_id, location_id)
VALUES 
  (maria_id, acacias_id),
  (maria_id, bambui_id)
```

**Resultado Final**:
- ✅ Maria agora só vê dados de ACÁCIAS e BAMBUÍ
- ✅ Dashboard mostra apenas KPIs desses 2 locais
- ✅ Financeiro exibe apenas pagamentos desses locais
- ✅ Gráficos calculados com dados permitidos

**Teste de Acesso** (Login como Maria):
```
Dashboard:
  - Total de Imóveis: 10 (apenas ACÁCIAS + BAMBUÍ)
  - Receita Bruta: R$ 15.000 (apenas locais permitidos)

Financeiro:
  - Tabela mostra apenas pagamentos de ACÁCIAS e BAMBUÍ
  - KPIs calculados apenas com dados desses locais
```

---

## 🗄️ Estrutura do Banco de Dados

### Principais Tabelas

#### 1. `locations`
```sql
CREATE TABLE locations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT UNIQUE NOT NULL,
  address TEXT NOT NULL,
  city TEXT,
  state TEXT,
  zip_code TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

#### 2. `properties`
```sql
CREATE TABLE properties (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  location_id UUID NOT NULL REFERENCES locations(id),
  complement TEXT NOT NULL,
  type TEXT NOT NULL, -- house, apartment, commercial, land, room
  area NUMERIC NOT NULL,
  bedrooms INTEGER NOT NULL DEFAULT 0,
  bathrooms INTEGER NOT NULL DEFAULT 0,
  rental_price NUMERIC NOT NULL,
  has_garage BOOLEAN DEFAULT FALSE,
  garage_value NUMERIC,
  description TEXT,
  images TEXT[], -- Array de URLs
  availability TEXT DEFAULT 'available', -- available, rented, maintenance
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(location_id, complement)
);
```

#### 3. `tenants`
```sql
CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL,
  document_type TEXT NOT NULL, -- cpf, cnpj
  document_number TEXT UNIQUE NOT NULL,
  notes TEXT,
  status TEXT DEFAULT 'active', -- active, renter, inactive
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

#### 4. `rentals`
```sql
CREATE TABLE rentals (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  property_id UUID NOT NULL REFERENCES properties(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  monthly_rent NUMERIC NOT NULL,
  due_day INTEGER NOT NULL, -- 1-31
  has_garage BOOLEAN DEFAULT FALSE,
  garage_value NUMERIC,
  payment_method TEXT NOT NULL, -- pix, bank_transfer, credit_card, debit_card, cash
  pix_code TEXT,
  security_deposit NUMERIC DEFAULT 0,
  deposit_installments INTEGER DEFAULT 1,
  has_partner_broker BOOLEAN DEFAULT FALSE,
  partner_broker_commission NUMERIC,
  internal_broker_commission NUMERIC,
  contract TEXT, -- URL do PDF
  notes TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

#### 5. `payments`
```sql
CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  rental_id UUID NOT NULL REFERENCES rentals(id) ON DELETE CASCADE,
  reference_month INTEGER NOT NULL, -- 1-12
  reference_year INTEGER NOT NULL,
  due_date DATE NOT NULL,
  expected_amount NUMERIC NOT NULL,
  paid_amount NUMERIC DEFAULT 0,
  payment_date DATE,
  status TEXT NOT NULL, -- pending, paid, overdue, partial
  payment_method TEXT NOT NULL,
  payment_code TEXT,
  receipt TEXT, -- URL do comprovante
  installment INTEGER NOT NULL, -- Número da parcela (1, 2, 3...)
  total_installments INTEGER NOT NULL, -- Total de parcelas
  observations TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

#### 6. `deposit_installments`
```sql
CREATE TABLE deposit_installments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  rental_id UUID NOT NULL REFERENCES rentals(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL, -- 1, 2, 3...
  total_installments INTEGER NOT NULL,
  installment_total NUMERIC NOT NULL, -- Valor total do caução
  amount NUMERIC NOT NULL, -- Valor desta parcela
  payment_date DATE NOT NULL,
  pix_code TEXT,
  partner_commission NUMERIC,
  internal_commission NUMERIC,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

#### 7. `config`
```sql
CREATE TABLE config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Valores padrão
INSERT INTO config (key, value) VALUES
  ('admin_fee_percentage', '5'),
  ('management_fee_percentage', '3');
```

#### 8. `system_users`
```sql
CREATE TABLE system_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id),
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL, -- admin, broker, financial, user
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

#### 9. `user_location_permissions`
```sql
CREATE TABLE user_location_permissions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES system_users(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id, location_id)
);
```

#### 10. `admin_fee_exempt_locations` e `management_fee_exempt_locations`

> Corrigido em 03/set/2026 — a versão anterior desta seção descrevia
> `user_fee_exemptions` (isenção por usuário), um mecanismo antigo que
> nunca foi usado de verdade e foi removido do banco. O sistema usa estas
> duas tabelas (uma por local, sem usuário nenhum — ver seção 3.2).

```sql
CREATE TABLE admin_fee_exempt_locations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  location_id UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(location_id)
);

CREATE TABLE management_fee_exempt_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(location_id)
);
```

#### 11. `location_expenses`
```sql
CREATE TABLE location_expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  location_id UUID NOT NULL REFERENCES locations(id),
  type TEXT NOT NULL, -- water, electricity, internet, maintenance, condominium, property_tax, cleaning, security, other
  amount NUMERIC NOT NULL,
  reference_month INTEGER NOT NULL, -- 1-12
  reference_year INTEGER NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'pending', -- pending, paid
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

---

## 📝 Glossário de Termos

- **Locação**: Contrato de aluguel entre imóvel e inquilino
- **Parcela/Recebimento**: Pagamento mensal de aluguel
- **Caução**: Depósito de segurança pago pelo inquilino
- **Taxa de Administração**: Percentual sobre receita bruta para administração do imóvel
- **Taxa de Gerenciamento**: Percentual sobre receita bruta para gerenciamento da locação
- **Receita Bruta**: Total recebido antes de descontar taxas
- **Receita Líquida**: Total após descontar taxas e despesas
- **Inadimplência**: Pagamentos em atraso (status `overdue`)
- **Ocupação**: Percentual de imóveis alugados vs. total de imóveis
- **PIX Code**: Código/chave de pagamento PIX usado como identificação
- **Rowspan**: Técnica de agrupamento de linhas em tabelas HTML
- **Rescisão**: Encerramento antecipado de contrato de locação
- **Multa Rescisória**: Penalidade por quebra de contrato
- **IGPM**: Índice Geral de Preços do Mercado (usado para correção de caução)
- **Proporcional**: Cálculo de valor baseado em dias utilizados
- **RLS**: Row Level Security (segurança a nível de linha no Supabase)

---

## 🔧 Funcionalidades Técnicas

### Máscaras de Input
- CPF: 000.000.000-00
- CNPJ: 00.000.000/0000-00
- Telefone: (00) 00000-0000
- CEP: 00000-000
- Moeda: R$ 0.000,00

### Validações de Documento
- CPF: Validação de dígitos verificadores
- CNPJ: Validação de dígitos verificadores
- Email: Formato RFC 5322

### Upload de Arquivos
- **Imagens**: JPG, JPEG, PNG, WEBP (máx 5MB)
- **PDFs**: PDF (máx 10MB)
- **Armazenamento**: `public/uploads/`
- **Nomenclatura**: `[tipo]_[uuid].[extensão]`

### Integração com API Externa
- **IGPM Service**: Busca variação acumulada do IGPM para correção de caução
- **Endpoint**: API pública de índices econômicos
- **Uso**: Rescisão de contratos

### Responsividade
- Mobile First: Design otimizado para smartphones
- Breakpoints: sm (640px), md (768px), lg (1024px), xl (1280px)
- Tabelas: Scroll horizontal em telas pequenas — **a própria tabela rola para o lado** (a página não ganha rolagem lateral); corrigido em 25/nov/2026 (#134)
- Cards: Stack vertical em mobile, grid em desktop. Card de locação (Grade): "Valor do Aluguel" e o valor ficam em uma linha só, com os botões de ação **abaixo** do valor (#135). Em Locações, "Imóveis Vagos", "Inquilinos Disponíveis" e "Nova Locação" ficam **um embaixo do outro** no celular (#136)

### Performance
- **Paginação**: Tabelas longas (>100 itens)
- **Lazy Loading**: Imagens carregadas sob demanda
- **Cache**: Dados frequentes armazenados localmente
- **Debounce**: Busca/filtros com atraso de 300ms

---

**Versão**: 2.0  
**Data**: 2026-02-12  
**Sistema**: Gerenciador de Locações de Imóveis  
**Última Atualização**: Documentação completa com todas as telas, fluxos e regras de negócio
---

## 🗑️ Excluir uma locação

> Definido com o Cadu em **29/ago/2026**.

### A restrição de fundo

A tabela `payments` tem chave estrangeira `ON DELETE CASCADE` para `rentals`.
Apagar a locação apaga **todos** os recebimentos dela, pagos inclusive.
**Não existe** "apagar a locação e preservar o histórico" — o banco não
permite. Por isso a exclusão tem dois caminhos.

### Os dois caminhos

| Escolha | O que acontece com a locação | Recebimentos pagos/parciais | Recebimentos pendentes |
|---|---|---|---|
| **Deletar também os pagos** | apagada do banco | **apagados** (somem dos relatórios) | apagados |
| **Preservar os pagos** | recebe status `deleted` e some das telas | **intactos**, continuam no Financeiro | apagados |

Em ambos os casos os **pendentes sempre saem**: são cobrança futura de um
contrato que deixou de existir. Isso não é perguntado.

### O fluxo na tela

1. **Confirmação**: mostra quantos recebimentos pendentes e quantos
   pagos/parciais a locação tem, avisa que os pendentes serão removidos, e
   pergunta se quer prosseguir. Sim / Não.
2. **Se houver pagos**: pergunta se quer apagá-los também, explicando o
   efeito de cada resposta. Sem recebimentos pagos, este passo não aparece.

### O status `deleted`

Locação arquivada: existe no banco só para sustentar os recebimentos já
pagos, que sem ela seriam apagados pelo CASCADE. É filtrada de
`rentalService.getAll()` e não aparece em nenhuma tela de locações. Os
recebimentos dela **continuam** aparecendo no Financeiro — é justamente o
ponto.

`rentals.status` não tem restrição de valores no banco, então o status novo
não exigiu migração.

## 🕵️ Trilha de autoria — quem criou e quem alterou (issue #54)

> Regra definida em 26/nov/2026. Antes, o sistema não sabia **quem** mexeu em
> imóvel, inquilino, locação e recebimento (só **o quê** e **quando**).

**Como funciona, em linguagem simples**

1. Quando você entra no sistema, o navegador passa a mandar **o seu usuário**
   junto com cada gravação.
2. O banco de dados anota, em cada **imóvel, inquilino, locação e recebimento**:
   - **criado por** (nunca muda) e **alterado por** (o último que mexeu);
   - uma linha no **histórico de auditoria** (Configurações → Logs) para cada
     criação, alteração e exclusão, com o usuário, o dia/hora e **quais campos**
     mudaram (e os valores antigo/novo, exceto em **inquilinos**: ali só o nome
     dos campos, para não copiar dado pessoal para o histórico).
3. O histórico **não pode ser alterado nem apagado** pelas telas.
4. Alteração que só mexe na data de atualização (ou no código PIX, que a tela
   gera sozinha ao abrir o recebimento) não entra no histórico (não polui).
5. **Login e logout**: cada entrada e cada saída de verdade ficam registradas
   **uma vez**. Clicar várias vezes em "Sair" não cria várias linhas, e uma
   saída seguida de um novo login registra as duas (issue #143).
6. **Um registro por ação, com texto legível** (3/dez/2026): quem escreve o histórico
   de imóvel, inquilino, locação e recebimento é só o banco (a tela não grava um
   segundo registro da mesma ação). O texto traz o contexto e os campos em
   português. Exemplo: "Locação alterado(a) - Local: JD. COLOMBO - Complemento: APTO
   03 - Inquilino: Fulano - Campos alterados: Dia de vencimento". Contadores que o
   sistema recalcula sozinho (como o total de parcelas) não geram registro.
7. **Tela Logs**: por padrão mostra só o que **pessoas** fizeram. O que o sistema
   faz sozinho (rotinas e os testes automáticos do DEV, que criam e apagam
   milhares de registros, sem usuário) fica escondido; marque "Mostrar ações do
   sistema" para ver. Mostra os 200 mais recentes.

**Detalhes que importam**

- Alteração feita sem usuário identificado (ex.: rotina do servidor) aparece com
  "sem usuário identificado" — e não com o nome do último que mexeu.
- Isso é uma **trilha de auditoria, não uma prova de identidade**: quem tiver a
  chave pública do sistema poderia mandar um usuário falso. A proteção de
  verdade é a das issues #94/#123 (permissões no servidor).
- Os registros do banco levam `origem = banco` no detalhe, para distinguir dos
  registros que as telas já faziam (login, usuário etc.).
- Banco: migrations `20261126120000_trilha_de_autoria.sql` e
  `20261129120000_trilha_resumo_legivel.sql` (resumos, #143). **Aplicadas no DEV;
  em PRODUÇÃO ainda não** — rodar as duas, nessa ordem, antes de levar a `develop` para a `main`.
