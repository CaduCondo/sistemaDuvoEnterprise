import { After, Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { CustomWorld } from '../support/world';
import { supabaseAdmin } from '../helpers/database.helper';
import { lerPeriodo } from './financial.steps';

/**
 * #172 -- Taxas Adm e Ger em valor fechado mensal (a partir de jan/2027).
 *
 * A configuração das taxas é UMA linha global (tabela configs). Para não
 * deixar o banco de DEV diferente do que estava, cada cenário guarda os campos
 * das taxas antes de mexer e o After abaixo devolve exatamente o que era.
 */

const CAMPOS = 'id, admin_fee_percentage, management_fee_percentage, fee_mode, admin_fee_fixed_amount, management_fee_fixed_amount, fixed_fee_start';

async function guardarConfiguracao(world: CustomWorld) {
  if (world.testData?.taxasOriginais) return;
  const { data, error } = await supabaseAdmin.from('configs').select(CAMPOS).limit(1).maybeSingle();
  if (error) throw new Error(`Não consegui ler a configuração das taxas: ${error.message}`);
  if (!data) throw new Error('Não há linha em configs para guardar.');
  world.testData = { ...world.testData, taxasOriginais: data };
}

After({ tags: '@taxaValorFechado' }, async function (this: CustomWorld) {
  const original = this.testData?.taxasOriginais;
  if (!original) return;
  const { id, ...campos } = original;
  const { error } = await supabaseAdmin.from('configs').update(campos).eq('id', id);
  if (error) console.error(`[#172] Falha ao devolver a configuração das taxas: ${error.message}`);
});

Given('que guardei a configuração das taxas', async function (this: CustomWorld) {
  await guardarConfiguracao(this);
});

Given(
  'que as taxas estão em valor fechado de {string} na Adm e {string} na Ger a partir de {string}',
  async function (this: CustomWorld, adm: string, ger: string, periodoBR: string) {
    await guardarConfiguracao(this);
    const { mes, ano } = lerPeriodo(periodoBR);
    const { error } = await supabaseAdmin
      .from('configs')
      .update({
        fee_mode: 'fixed',
        admin_fee_fixed_amount: parseFloat(adm),
        management_fee_fixed_amount: parseFloat(ger),
        fixed_fee_start: `${ano}-${String(mes).padStart(2, '0')}-01`,
      })
      .eq('id', this.testData.taxasOriginais.id);
    if (error) throw new Error(`Não consegui gravar o valor fechado: ${error.message}`);
  }
);

When('abro Configurações na aba de taxas', async function (this: CustomWorld) {
  await this.page.goto('/settings');
  await this.page.waitForLoadState('domcontentloaded');
  await this.page.locator('#settings-tab-admin-fees').click();
  await expect(this.page.locator('#settings-fee-mode-fixed')).toBeVisible({ timeout: 15000 });
  // Só mexe depois que a tela terminou de ler a configuração do banco; senão
  // a leitura chega depois e desfaz a escolha (CI do PR 177).
  await expect(this.page.locator('#settings-fees-form')).toHaveAttribute('data-config-carregada', 'sim', { timeout: 15000 });
});

When(
  'escolho {string} com Adm {string}, Ger {string} a partir de {string}',
  async function (this: CustomWorld, modo: string, adm: string, ger: string, inicio: string) {
    expect(modo).toBe('Valor fechado');
    await this.page.locator('#settings-fee-mode-fixed').click();
    // O campo de dinheiro é digitado em centavos (máscara): "1000000" = R$ 10.000,00.
    await this.page.locator('#adminFeeFixed').fill(adm);
    await this.page.locator('#managementFeeFixed').fill(ger);
    await this.page.locator('#fixedFeeStart').fill(inicio);
  }
);

When('salvo as taxas', async function (this: CustomWorld) {
  await this.page.locator('#settings-fees-save').click();
  const alerta = this.page.getByRole('alertdialog');
  await expect(alerta, 'o aviso de configurações salvas não apareceu').toBeVisible({ timeout: 15000 });
  await expect(alerta).toContainText('Configurações salvas');
  await alerta.getByRole('button', { name: /^OK$/i }).click();
});

Then(
  'a configuração das taxas no banco deve ser valor fechado de {string} e {string} a partir de {string}',
  async function (this: CustomWorld, adm: string, ger: string, inicio: string) {
    const { data, error } = await supabaseAdmin.from('configs').select(CAMPOS).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    expect(data?.fee_mode).toBe('fixed');
    expect(Number(data?.admin_fee_fixed_amount)).toBeCloseTo(parseFloat(adm), 2);
    expect(Number(data?.management_fee_fixed_amount)).toBeCloseTo(parseFloat(ger), 2);
    expect(String(data?.fixed_fee_start)).toBe(inicio);
  }
);
