import { When, Then, After } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { CustomWorld } from '../support/world';

/**
 * Usuários (#121): criar usuário pela tela de Configurações. O usuário de teste leva o selo
 * [E2E] no nome e um e-mail próprio; o After apaga só o que ele mesmo criou (pelo e-mail).
 */
When('crio pela tela um usuário Corretor de teste', { timeout: 60 * 1000 }, async function (this: CustomWorld) {
  const sufixo = Date.now();
  const email = `e2e-usuario-${sufixo}@teste.local`;
  const nome = `[E2E] Usuario Tela ${sufixo}`;
  this.testData = { ...this.testData, novoUsuario: { email, nome } };

  await this.page.locator('#users-add-button').click();
  const dialogo = this.page.getByRole('dialog');
  await expect(dialogo).toBeVisible({ timeout: 10000 });
  await dialogo.locator('#name').fill(nome);
  await dialogo.locator('#email').fill(email);
  await dialogo.getByRole('combobox').first().click();
  await this.page.getByRole('option', { name: 'Corretor' }).click();
  await dialogo.getByRole('button', { name: 'Criar Usuário' }).click();
  await expect(dialogo, 'o formulário de usuário não fechou depois de criar').toBeHidden({ timeout: 30000 });
});

Then('o usuário criado deve aparecer na lista de usuários', async function (this: CustomWorld) {
  await expect(this.page.getByText(this.testData.novoUsuario.email).first()).toBeVisible({ timeout: 20000 });
});

Then('o usuário criado deve estar gravado como Corretor com senha temporária protegida', async function (this: CustomWorld) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data } = await supabaseAdmin
    .from('system_users')
    .select('role, password_hash, requires_password_change')
    .eq('email', this.testData.novoUsuario.email)
    .single();
  expect(data?.role, 'perfil gravado errado').toBe('broker');
  expect(data?.requires_password_change, 'deveria exigir troca de senha no 1º acesso').toBe(true);
  expect(String(data?.password_hash), 'a senha não pode ficar em texto puro').toMatch(/^\$2[aby]\$/);
});

After(async function (this: CustomWorld) {
  const email = this.testData?.novoUsuario?.email;
  if (!email || !String(email).startsWith('e2e-usuario-')) return;
  const { supabaseAdmin } = await import('../helpers/database.helper');
  await supabaseAdmin.from('system_users').delete().eq('email', email);
});
