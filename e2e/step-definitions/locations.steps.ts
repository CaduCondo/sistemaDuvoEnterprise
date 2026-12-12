// ⚠️ 17/set/2026: o `Then` faltava neste import e derrubou a rodada #77
// inteira ("ReferenceError: Then is not defined") -- o Cucumber nem chegou a
// carregar os cenários, os dois jobs morreram em menos de 2 minutos e nenhum
// teste rodou. Toda vez que este arquivo ganhar um passo "Então", o `Then`
// precisa estar aqui.
import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { CustomWorld } from '../support/world';

/**
 * Step definitions da aba "Locais" em Configurações (feature 13-locais-crud).
 * Seletores baseados em src/pages/settings.tsx.
 */

Given('que existe um local {string}', async function (this: CustomWorld, nome: string) {
  const location = await this.createLocation({ name: nome });
  // ⚠️ createLocation (database.helper.ts) selo o nome com " [E2E]"
  // (comMarcaDeTeste) -- guardamos o nome REAL gravado no banco, não o
  // literal do Gherkin, para o passo de preencher o formulário reusar o
  // valor exato que já existe (ver "preencho o nome do local com o mesmo
  // nome que já existe", abaixo).
  this.testData.nomeLocalCriado = location.name;
  // O id é usado por cenários que precisam criar algo DENTRO deste local
  // (ex.: "que existe um imóvel nesse local", em properties.steps.ts).
  this.testData.idLocalCriado = location.id;
});

// ⚠️ Corrigido em 17/set/2026 (CI run #74, issue #99): lido settings.tsx --
// `handleLocationSubmit` compara o nome novo contra o array `locations` (já
// carregado em memória) para bloquear duplicado. Esse array só é preenchido
// depois que a página busca os locais no banco -- um `waitForTimeout(300)`
// fixo não garante que essa busca já terminou. Se o cenário tenta cadastrar
// o nome duplicado ANTES da lista carregar, `locations` ainda está vazio,
// `jaExiste` dá falso, e o sistema cria o local (mensagem de sucesso) em vez
// de bloquear -- exatamente o sintoma visto no CI ("Já existe um Local
// chamado" nunca aparece). Se um local foi criado por um passo anterior
// (`que existe um local`), espera ele aparecer na lista de verdade antes de
// seguir.
When('abro a aba {string} das Configurações', async function (this: CustomWorld, aba: string) {
  await this.page.goto('/settings');
  await this.page.waitForLoadState('domcontentloaded');
  const tab = this.page.getByRole('tab', { name: new RegExp(aba, 'i') });
  await tab.waitFor({ state: 'visible', timeout: 10000 });
  await tab.click();
  await this.page.waitForTimeout(300);

  if (/locais/i.test(aba) && this.testData.nomeLocalCriado) {
    await expect(
      this.page.getByText(this.testData.nomeLocalCriado, { exact: false }).first(),
      `a lista de Locais não terminou de carregar -- não achei "${this.testData.nomeLocalCriado}" na tela`
    ).toBeVisible({ timeout: 10000 });
  }

  // Mesma espera para Formas de Pagamento (17/set/2026) -- a checagem de
  // repetido também compara contra a lista já carregada.
  if (/pagamento/i.test(aba) && this.testData.nomeFormaPagamentoCriada) {
    await expect(
      this.page.getByText(this.testData.nomeFormaPagamentoCriada, { exact: false }).first(),
      `a lista de Formas de Pagamento não terminou de carregar -- não achei "${this.testData.nomeFormaPagamentoCriada}" na tela`
    ).toBeVisible({ timeout: 10000 });
  }
});

When('preencho o nome do local com o mesmo nome que já existe', async function (this: CustomWorld) {
  const nome = this.testData.nomeLocalCriado;
  if (!nome) {
    throw new Error('Nenhum local foi criado antes deste passo (testData.nomeLocalCriado vazio).');
  }
  await this.page.locator('#locationName').fill(nome);
});

/**
 * ⚠️ Criado em 17/set/2026 (issue #99): regra geral pedida pelo Cadu a partir
 * da #106 -- nenhum cadastro do sistema pode aceitar item repetido, e nenhum
 * pode aceitar a inclusão antes de conseguir CONFERIR se é repetido. A tela de
 * Formas de Pagamento não tinha checagem nenhuma (dava pra ter duas "PIX").
 */
Given('que existe uma forma de pagamento {string}', async function (this: CustomWorld, nome: string) {
  const DatabaseHelper = (await import('../helpers/database.helper')).default;
  const forma = await DatabaseHelper.createPaymentMethod({ name: nome });
  // Guarda o nome REAL gravado (com o selo " [E2E]") -- mesmo motivo
  // explicado no "que existe um local {string}", lá em cima.
  this.testData.nomeFormaPagamentoCriada = forma.name;
});

When('preencho o nome da forma de pagamento com o mesmo nome que já existe', async function (this: CustomWorld) {
  const nome = this.testData.nomeFormaPagamentoCriada;
  if (!nome) {
    throw new Error('Nenhuma forma de pagamento foi criada antes deste passo (testData.nomeFormaPagamentoCriada vazio).');
  }
  await this.page.locator('#paymentMethodName').fill(nome);
});

/**
 * O botão de salvar nasce bloqueado ("Carregando...") e só libera quando a
 * lista chega do banco -- é isso que impede a checagem de repetido de rodar
 * contra uma lista vazia. Conferir que ele LIBERA é o que prova que a trava
 * não ficou presa (um botão eternamente bloqueado também seria defeito).
 */
Then('o botão de salvar do cadastro deve estar liberado', async function (this: CustomWorld) {
  const botao = this.page.locator('#settings-location-submit');
  await expect(botao, 'o botão de salvar do cadastro de Locais não apareceu').toBeVisible({ timeout: 10000 });
  await expect(botao, 'o botão de salvar continuou bloqueado mesmo depois da lista carregar').toBeEnabled({ timeout: 15000 });
});

/**
 * ================= Contas a Pagar por Local (feature 17) =================
 * Passos do fluxo "Contas a Pagar" aberto a partir da linha de um Local na
 * aba "Locais" de Configurações (LocationExpensesDialog.tsx).
 */

/**
 * O botão "Contas a Pagar" de cada linha tem id dinâmico
 * (`settings-location-expenses-${location.id}`, settings.tsx) -- usa o id
 * guardado por "que existe um local {string}" (testData.idLocalCriado).
 */
When('abro as Contas a Pagar do local', async function (this: CustomWorld) {
  const id = this.testData.idLocalCriado;
  if (!id) {
    throw new Error('Nenhum local foi criado antes deste passo (testData.idLocalCriado vazio).');
  }
  const botao = this.page.locator(`#settings-location-expenses-${id}`);
  await expect(botao, 'não encontrei o botão "Contas a Pagar" deste local na lista').toBeVisible({ timeout: 10000 });
  await botao.click();
  await this.page.waitForTimeout(500);
});

/**
 * Preenche o diálogo "Inclusão de Conta a Pagar" -- Tipo, Valor e Descrição.
 * Mês e Ano ficam de propósito no valor padrão (ambos nascem no mês/ano
 * ATUAL, LocationExpensesDialog.tsx linhas 147-148) -- é exatamente o fluxo
 * que expôs o bug de mês/fuso horário (ver 17-contas-a-pagar-local.feature).
 * Os <Select> do Tipo/Mês/Ano não têm id (só o Valor, #expense-value); o
 * Tipo é o 1º combobox do diálogo, na ordem em que aparece no JSX.
 */
When('preencho a conta a pagar com tipo {string}, valor {string} e descrição {string}', async function (
  this: CustomWorld,
  tipo: string,
  valor: string,
  descricao: string
) {
  const dialog = this.page.getByRole('dialog').filter({ hasText: 'Inclusão de Conta a Pagar' });
  await expect(dialog, 'o diálogo "Inclusão de Conta a Pagar" não abriu').toBeVisible({ timeout: 10000 });

  await dialog.getByRole('combobox').first().click();
  await this.page.waitForTimeout(300);
  await this.page.getByRole('option', { name: new RegExp(tipo, 'i') }).click();

  await dialog.locator('#expense-value').fill(valor);
  await dialog.getByPlaceholder('Ex: Conta de luz do mês').fill(descricao);
});

/**
 * ⚠️ Criado em 08/out/2026 (bug reportado pelo Cadu, prints anexados):
 * depois de "Adicionar", a conta precisa aparecer na lista JÁ ABERTA, sem
 * precisar trocar o filtro de mês/ano -- é esse o sintoma que expôs o bug
 * de fuso horário em handleSave (LocationExpensesDialog.tsx). A lista fica
 * visível no mesmo diálogo (o "Adicionar" só fecha o diálogo de FORMULÁRIO,
 * não o de detalhamento).
 */
Then('devo ver a conta {string} na lista de Contas a Pagar, no mês atual', async function (
  this: CustomWorld,
  descricao: string
) {
  const linha = this.page.locator('tbody tr').filter({ hasText: descricao });
  await expect(
    linha,
    `não encontrei a conta "${descricao}" na lista -- ela devia aparecer no mês/ano já selecionado no filtro (o mesmo mês/ano usado ao cadastrar), sem precisar trocar o filtro`
  ).toBeVisible({ timeout: 10000 });
});

/**
 * ================= Exclusão de Local (feature 13) =================
 * ⚠️ Criado em 08/out/2026 (bug reportado pelo Cadu): acha a linha do Local
 * criado por "que existe um local {string}" pelo nome, clica no botão de
 * excluir (ícone Trash2, sem id -- settings.tsx não dá id a ele) e confirma
 * no AlertDialog "Confirmar Exclusão" (id="settings-location-delete-dialog").
 */
When('excluo o local da lista', async function (this: CustomWorld) {
  const nome = this.testData.nomeLocalCriado;
  if (!nome) {
    throw new Error('Nenhum local foi criado antes deste passo (testData.nomeLocalCriado vazio).');
  }
  const linha = this.page.locator('tbody tr').filter({ hasText: nome }).first();
  await expect(linha, `não encontrei a linha do local "${nome}" na lista`).toBeVisible({ timeout: 10000 });
  await linha.getByRole('button').last().click();

  const dialog = this.page.locator('#settings-location-delete-dialog');
  await expect(dialog, 'o diálogo "Confirmar Exclusão" não abriu').toBeVisible({ timeout: 10000 });
  await dialog.getByRole('button', { name: 'Excluir' }).click();
});

Then('o local não deve mais aparecer na lista de Locais', async function (this: CustomWorld) {
  const nome = this.testData.nomeLocalCriado;
  if (!nome) {
    throw new Error('Nenhum local foi criado antes deste passo (testData.nomeLocalCriado vazio).');
  }
  // A lista só reflete a exclusão depois do refetch que settings.tsx dispara
  // 500ms após o sucesso (confirmDeleteLocation) -- esperar sumir em vez de
  // conferir na hora.
  await expect(
    this.page.locator('tbody tr').filter({ hasText: nome }),
    `o local "${nome}" ainda aparece na lista depois de excluído -- exclusão não removeu de verdade (ver bug de RLS/08-out-2026)`
  ).toHaveCount(0, { timeout: 10000 });
});

/**
 * ⚠️ Criado em 08/out/2026 (bug do cabeçalho duplicado, ver
 * LocationExpensesDialog.tsx e 17-contas-a-pagar-local.feature). Conta
 * quantos elementos com esse texto de título estão VISÍVEIS na tela (o
 * bloco de impressão, quando o bug volta, some do `display:none` normal
 * mas aparece fora do `@media print` -- `isVisible`/`locator` do Playwright
 * considera visibilidade real de tela, não CSS de impressão).
 */
Then('devo ver só 1 cabeçalho {string} na tela', async function (this: CustomWorld, textoTitulo: string) {
  const titulos = this.page.locator(`text=${textoTitulo}`);
  const total = await titulos.count();
  let visiveis = 0;
  for (let i = 0; i < total; i++) {
    if (await titulos.nth(i).isVisible()) visiveis++;
  }
  expect(
    visiveis,
    `esperava 1 cabeçalho visível com "${textoTitulo}" na tela, encontrei ${visiveis} -- cabeçalho de impressão duplicado de novo?`
  ).toBe(1);
});

/**
 * Campos de valor negativos (10/dez/2026): conta do local com valor negativo
 * (estorno/crédito) é aceita e aparece com "-" e em vermelho na lista.
 */
Then('a conta {string} aparece na lista com o valor {string} em vermelho', async function (
  this: CustomWorld,
  descricao: string,
  valor: string
) {
  const linha = this.page.locator('tbody tr').filter({ hasText: descricao });
  await expect(linha, `não encontrei a conta "${descricao}" na lista`).toBeVisible({ timeout: 10000 });
  const celula = linha.locator('td').filter({ hasText: valor }).first();
  await expect(celula, `a conta "${descricao}" deveria mostrar "${valor}"`).toBeVisible();
  await expect(celula, `o valor negativo "${valor}" deveria estar em vermelho`).toHaveClass(/text-red-600/);
});
