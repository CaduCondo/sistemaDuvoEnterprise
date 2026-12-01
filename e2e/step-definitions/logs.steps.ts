import { Given, When, Then, After } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { CustomWorld } from '../support/world';

/**
 * Logs de auditoria (#143): logout/login gravados uma vez por gesto e tela de Logs que
 * esconde, por padrão, o que o sistema faz sozinho.
 */

When('clico em Sair várias vezes seguidas, sem esperar a tela', { timeout: 60 * 1000 }, async function (this: CustomWorld) {
  await this.page.goto('/dashboard');
  await this.page.waitForLoadState('domcontentloaded');
  const usuario = await this.page.evaluate(() => JSON.parse(localStorage.getItem('currentUser') || 'null'));
  expect(usuario?.id, 'não achei o usuário logado no navegador').toBeTruthy();
  this.testData = { ...this.testData, logUsuarioId: usuario.id, logInicio: new Date().toISOString() };

  await this.page.locator('#layout-user-menu-trigger').click();
  const sair = this.page.locator('#layout-menu-logout');
  await expect(sair, 'o item Sair não apareceu no menu').toBeVisible({ timeout: 10000 });
  // 3 cliques no MESMO instante: é a situação que gravava 3 "Logout" no print do Cadu.
  await this.page.evaluate(() => {
    const b = document.getElementById('layout-menu-logout');
    b?.click(); b?.click(); b?.click();
  });
  await this.page.waitForURL((u) => !/dashboard|payments|rentals/.test(u.pathname), { timeout: 20000 }).catch(() => {});
  await this.page.waitForTimeout(3000);
});

Then('deve existir exatamente {int} log de logout novo desse usuário', async function (this: CustomWorld, qtd: number) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { logUsuarioId, logInicio } = this.testData;
  await expect
    .poll(async () => {
      const { data } = await supabaseAdmin.from('audit_logs').select('id').eq('user_id', logUsuarioId).eq('action_type', 'logout').gte('created_at', logInicio);
      return data?.length ?? -1;
    }, { timeout: 15000, message: `esperava ${qtd} logout novo, o banco tem outro número` })
    .toBe(qtd);
  // Espera um pouco mais e confere de novo: uma gravação atrasada também seria erro.
  await this.page.waitForTimeout(2500);
  const { data } = await supabaseAdmin.from('audit_logs').select('id').eq('user_id', logUsuarioId).eq('action_type', 'logout').gte('created_at', logInicio);
  expect(data?.length, 'apareceu um logout a mais depois do primeiro').toBe(qtd);
});

Given('que existe um log de ação do sistema sem usuário', async function (this: CustomWorld) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const marca = `ZZ CLAUDE acao do sistema ${Date.now()}`;
  const { data, error } = await supabaseAdmin
    .from('audit_logs')
    .insert({ user_id: null, action_type: 'delete', entity_type: 'property', changes_summary: marca })
    .select('id')
    .single();
  expect(error, `não consegui criar o log de teste: ${error?.message}`).toBeNull();
  this.testData = { ...this.testData, logSistemaMarca: marca, logSistemaId: data!.id };
});

// Só apaga o log que ESTE teste criou (id + marca conferidos).
After(async function (this: CustomWorld) {
  const { logSistemaId, logSistemaMarca } = this.testData || {};
  if (!logSistemaId || !logSistemaMarca) return;
  const { supabaseAdmin } = await import('../helpers/database.helper');
  await supabaseAdmin.from('audit_logs').delete().eq('id', logSistemaId).eq('changes_summary', logSistemaMarca);
});

Then('não devo ver esse log de ação do sistema', async function (this: CustomWorld) {
  await expect(this.page.getByText('Logs de Auditoria').first()).toBeVisible({ timeout: 15000 });
  await this.page.waitForTimeout(1500);
  await expect(this.page.getByText(this.testData.logSistemaMarca), 'a ação do sistema apareceu mesmo sem marcar a opção').toHaveCount(0);
});

When('marco a opção de mostrar ações do sistema', async function (this: CustomWorld) {
  await this.page.locator('#logs-mostrar-sistema').check();
});

Then('devo ver esse log de ação do sistema', async function (this: CustomWorld) {
  await expect(this.page.getByText(this.testData.logSistemaMarca).first(), 'a ação do sistema não apareceu depois de marcar a opção').toBeVisible({ timeout: 15000 });
});
