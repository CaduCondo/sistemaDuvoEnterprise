import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { CustomWorld } from '../support/world';

/**
 * Troca do dia de vencimento da locação (#146): o recebimento muda de data e, quando o novo dia é
 * mais tarde, cobra os dias de diferença. Massa própria, mês isolado (janeiro/2030).
 */
async function criarLocacaoComRecebimento(world: CustomWorld, dia: string, valor: string, ano: number) {
  const DatabaseHelper = (await import('../helpers/database.helper')).default;
  const v = parseFloat(valor);
  const d = parseInt(dia, 10);
  const sufixo = Date.now();
  const location = await world.createLocation({ name: `Venc E2E ${sufixo}` });
  const property = await world.createProperty({ location_id: location.id, complement: `Venc E2E ${sufixo}`, value: v, status: 'available' });
  const nome = `Venc E2E ${sufixo}`;
  const tenant = await world.createTenant({ name: nome });
  const rental = await world.createRental({
    property_id: property.id, tenant_id: tenant.id, start_date: `${ano}-01-01`, end_date: `${ano}-12-31`,
    rent_due_day: d, rent_value: v, security_deposit: 0, deposit_installments: 0,
  });
  const pagamento = await DatabaseHelper.upsertPayment({
    rental_id: rental.id, reference_month: '01', reference_year: String(ano),
    due_date: `${ano}-01-${String(d).padStart(2, '0')}`,
    expected_amount: v, status: 'pending', paid_amount: 0, installment: 1,
    breakdown: [{ description: 'Aluguel', amount: v, type: 'addition' }],
  });
  world.rentalId = rental.id;
  // "edito a locação" (rentals.steps.ts) abre a locação pelo nome do inquilino guardado aqui.
  world.testData = { ...world.testData, rental: { tenantName: nome }, venc: { paymentId: pagamento.id, aluguel: v, dia: d, ano } };
}

Given(
  'que existe uma locação com vencimento no dia {string} e um recebimento pendente de {string} em janeiro de 2030',
  { timeout: 60 * 1000 },
  async function (this: CustomWorld, dia: string, valor: string) {
    await criarLocacaoComRecebimento(this, dia, valor, 2030);
  }
);

// Recebimento com a data JÁ VENCIDA (antes de hoje): é o 2º cenário do Cadu (data nova antes de hoje).
Given(
  'que existe uma locação com vencimento no dia {string} e um recebimento já vencido de {string} em janeiro de 2020',
  { timeout: 60 * 1000 },
  async function (this: CustomWorld, dia: string, valor: string) {
    await criarLocacaoComRecebimento(this, dia, valor, 2020);
  }
);

When('altero o dia de vencimento da locação para {string}', async function (this: CustomWorld, dia: string) {
  await this.page.locator('#rental-payment-day').click();
  await this.page.getByRole('option', { name: dia, exact: true }).click();
});

async function lerRecebimento(world: CustomWorld) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data } = await supabaseAdmin.from('payments').select('due_date, expected_amount, breakdown, status').eq('id', world.testData.venc.paymentId).single();
  return data!;
}

Then('o recebimento deve passar a vencer em {string}', async function (this: CustomWorld, dataISO: string) {
  await expect
    .poll(async () => (await lerRecebimento(this)).due_date, { timeout: 25000, message: 'o vencimento do recebimento não mudou' })
    .toBe(dataISO);
});

Then('o valor esperado do recebimento deve ser {string}', async function (this: CustomWorld, esperado: string) {
  const r = await lerRecebimento(this);
  expect(Number(r.expected_amount), 'o valor esperado do recebimento não é o combinado').toBeCloseTo(parseFloat(esperado), 2);
});

Then('o detalhamento do recebimento deve ter o ajuste {string} de {string}', async function (this: CustomWorld, trecho: string, valor: string) {
  const r = await lerRecebimento(this);
  const linha = (r.breakdown as any[] || []).find((l) => String(l.description).includes(trecho));
  expect(linha, `não achei no detalhamento uma linha com "${trecho}"`).toBeTruthy();
  expect(Number(linha.amount)).toBeCloseTo(parseFloat(valor), 2);
});

Then('o detalhamento do recebimento não deve ter nenhum ajuste de vencimento', async function (this: CustomWorld) {
  const r = await lerRecebimento(this);
  const ajustes = (r.breakdown as any[] || []).filter((l) => String(l.description).includes('Ajuste do novo vencimento'));
  expect(ajustes, 'apareceu um ajuste de vencimento que não devia existir').toHaveLength(0);
});

// Caso real do Cadu (DEV, J. Colombo apto 03): havia um recebimento velho ainda em aberto e a cobrança
// dos dias foi parar nele, em vez de ir para o próximo a vencer.
Given('que essa locação tem um recebimento antigo em aberto de {string} em fevereiro de 2025 e um recebimento já pago em dezembro de 2029', { timeout: 60 * 1000 }, async function (this: CustomWorld, valor: string) {
  const DatabaseHelper = (await import('../helpers/database.helper')).default;
  const v = parseFloat(valor);
  const dia = String(this.testData.venc.dia).padStart(2, '0');
  const antigo = await DatabaseHelper.upsertPayment({
    rental_id: this.rentalId, reference_month: '02', reference_year: '2025',
    due_date: `2025-02-${dia}`, expected_amount: v, status: 'pending', paid_amount: 0, installment: 1,
    breakdown: [{ description: 'Aluguel', amount: v, type: 'addition' }],
  });
  // O último recebimento pago vem ANTES do recebimento de jan/2030: é a partir dele que se escolhe o alvo.
  await DatabaseHelper.upsertPayment({
    rental_id: this.rentalId, reference_month: '12', reference_year: '2029',
    due_date: `2029-12-${dia}`, expected_amount: v, status: 'paid', paid_amount: v, payment_date: `2029-12-${dia}`, installment: 2,
    breakdown: [{ description: 'Aluguel', amount: v, type: 'addition' }],
  });
  this.testData.venc.antigoId = antigo.id;
});

Then('o recebimento antigo em aberto deve continuar sem nenhum ajuste, com o valor {string}', async function (this: CustomWorld, esperado: string) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data } = await supabaseAdmin.from('payments').select('expected_amount, breakdown').eq('id', this.testData.venc.antigoId).single();
  expect(Number(data!.expected_amount), 'o recebimento antigo recebeu a cobrança que era do próximo a vencer').toBeCloseTo(parseFloat(esperado), 2);
  const ajustes = ((data!.breakdown as any[]) || []).filter((l) => String(l.description).includes('Ajuste do novo vencimento'));
  expect(ajustes, 'apareceu ajuste de vencimento no recebimento antigo').toHaveLength(0);
});
