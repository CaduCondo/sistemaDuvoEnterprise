import { When, Then, After } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { CustomWorld } from '../support/world';

/**
 * Formas de Pagamento (#121): criar, editar e excluir pela tela de Configurações.
 * O nome leva o selo [E2E] (a limpeza geral também varre por ele); o After apaga pelo código.
 */
When('crio pela tela a forma de pagamento de teste', { timeout: 60 * 1000 }, async function (this: CustomWorld) {
  const sufixo = Date.now();
  const nome = `[E2E] Forma Tela ${sufixo}`;
  this.testData = { ...this.testData, formaTela: { nome, nomeNovo: `[E2E] Forma Editada ${sufixo}` } };
  await this.page.getByRole('button', { name: 'Nova Forma' }).click();
  await this.page.locator('#paymentMethodName').fill(nome);
  await this.page.getByRole('button', { name: 'Criar', exact: true }).click();
});

function linhaDaForma(world: CustomWorld, nome: string) {
  return world.page.locator('div.border.rounded-lg.p-3').filter({ hasText: nome }).first();
}

Then('a forma de pagamento criada deve estar na lista e gravada no banco', async function (this: CustomWorld) {
  const { nome } = this.testData.formaTela;
  await expect(linhaDaForma(this, nome), 'a forma criada não apareceu na lista').toBeVisible({ timeout: 15000 });
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data } = await supabaseAdmin.from('payment_methods').select('id, active').eq('name', nome).single();
  expect(data?.id, 'a forma não foi gravada no banco').toBeTruthy();
  expect(data?.active, 'deveria nascer ativa').toBe(true);
  this.testData.formaTela.id = data!.id;
});

When('troco pela tela o nome da forma de pagamento criada', { timeout: 60 * 1000 }, async function (this: CustomWorld) {
  const { nome, nomeNovo } = this.testData.formaTela;
  await linhaDaForma(this, nome).getByRole('button').first().click();
  await this.page.locator('#paymentMethodName').fill(nomeNovo);
  await this.page.getByRole('button', { name: 'Atualizar' }).click();
});

Then('a forma de pagamento deve aparecer com o nome novo e sem o nome antigo', async function (this: CustomWorld) {
  const { nome, nomeNovo } = this.testData.formaTela;
  await expect(linhaDaForma(this, nomeNovo), 'o nome novo não apareceu').toBeVisible({ timeout: 15000 });
  await expect(this.page.getByText(nome, { exact: true }), 'o nome antigo continuou na lista').toHaveCount(0);
});

When('excluo pela tela a forma de pagamento criada', { timeout: 60 * 1000 }, async function (this: CustomWorld) {
  const { nomeNovo } = this.testData.formaTela;
  await linhaDaForma(this, nomeNovo).getByRole('button').last().click();
  const dialogo = this.page.getByRole('alertdialog');
  await expect(dialogo, 'o aviso de excluir não abriu').toBeVisible({ timeout: 10000 });
  await dialogo.getByRole('button', { name: 'Excluir', exact: true }).click();
});

Then('a forma de pagamento criada não deve mais existir', async function (this: CustomWorld) {
  const { nomeNovo, id } = this.testData.formaTela;
  await expect(this.page.getByText(nomeNovo, { exact: true }), 'a forma excluída continuou na lista').toHaveCount(0, { timeout: 15000 });
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data } = await supabaseAdmin.from('payment_methods').select('id').eq('id', id);
  expect(data?.length, 'a forma continuou no banco depois de excluída').toBe(0);
});

After(async function (this: CustomWorld) {
  const id = this.testData?.formaTela?.id;
  if (!id) return;
  const { supabaseAdmin } = await import('../helpers/database.helper');
  await supabaseAdmin.from('payment_methods').delete().eq('id', id);
});
