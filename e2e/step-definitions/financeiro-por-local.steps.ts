import { Given, When, After } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { CustomWorld } from '../support/world';
import TEST_CONFIG from '../config/test.config';
import { lerPeriodo } from './financial.steps';
import { escolherMesesNoSeletor } from '../helpers/periodo.helper';

/**
 * Perfil financeiro enxerga só os Locais liberados para ele (#148). O usuário financeiro de teste
 * (financeiro@teste.com) é do próprio teste; só as permissões DELE são mexidas aqui.
 */
async function idDoFinanceiroDeTeste(): Promise<string> {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data } = await supabaseAdmin.from('system_users').select('id').eq('email', TEST_CONFIG.users.financial.email).single();
  expect(data?.id, 'não achei o usuário financeiro de teste').toBeTruthy();
  return data!.id as string;
}

Given('o usuário financeiro de teste não tem nenhum local liberado', async function (this: CustomWorld) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const id = await idDoFinanceiroDeTeste();
  await supabaseAdmin.from('user_location_permissions').delete().eq('user_id', id);
});

Given('guardo esse local como o local liberado ao financeiro', async function (this: CustomWorld) {
  this.testData = { ...this.testData, localLiberadoId: this.testData.isencao.locationId };
});

Given('o usuário financeiro de teste só tem o local guardado liberado', async function (this: CustomWorld) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const id = await idDoFinanceiroDeTeste();
  await supabaseAdmin.from('user_location_permissions').delete().eq('user_id', id);
  const { error } = await supabaseAdmin.from('user_location_permissions').insert({ user_id: id, location_id: this.testData.localLiberadoId });
  expect(error, `não consegui liberar o local ao financeiro: ${error?.message}`).toBeNull();
});

// Depois de cada cenário o financeiro de teste volta a não ter local nenhum liberado.
After({ tags: '@financeiroPorLocal' }, async function () {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const id = await idDoFinanceiroDeTeste();
  await supabaseAdmin.from('user_location_permissions').delete().eq('user_id', id);
});

When('abro o Financeiro em {string} sem filtro de local', { timeout: 60 * 1000 }, async function (this: CustomWorld, periodoBR: string) {
  const { nomeDoMes, ano } = lerPeriodo(periodoBR);
  await this.page.goto('/financial');
  await this.page.waitForLoadState('domcontentloaded');
  await expect(this.page.locator('[data-testid="kpi-receita-bruta"]'), 'a tela Financeiro não terminou de carregar').toBeVisible({ timeout: 20000 });
  await escolherMesesNoSeletor(this.page, [nomeDoMes]);
  await this.page.waitForTimeout(300);
  await this.page.locator('#period-selector-year').click();
  await this.page.getByRole('option', { name: new RegExp(`^${ano}$`) }).click();
  await this.page.waitForTimeout(1500);
});
