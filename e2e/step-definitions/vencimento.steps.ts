import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { CustomWorld } from '../support/world';

/**
 * Troca do dia de vencimento da locação (#146, regra do Cadu de 3/dez/2026).
 *
 * Os cenários dependem do "dia de hoje" (mês atual x meses passados), então o teste FIXA a data que o
 * navegador enxerga como hoje, num ano passado (2020) para a sessão de login continuar valendo.
 * Massa própria: locação/imóvel/inquilino criados pelo teste, com o selo [E2E].
 */

Given('que hoje no sistema é {string}', async function (this: CustomWorld, dataISO: string) {
  // Troca só "agora" (new Date()/Date.now()); o relógio continua andando a partir dessa data.
  await this.page.addInitScript((fixa: string) => {
    const Real = Date;
    const deslocamento = new Real(fixa + 'T12:00:00').getTime() - Real.now();
    class FakeDate extends Real {
      constructor(...args: any[]) {
        if (args.length === 0) super(Real.now() + deslocamento);
        else super(...(args as [any]));
      }
      static now() { return Real.now() + deslocamento; }
    }
    (globalThis as any).Date = FakeDate;
  }, dataISO);
});

Given(
  'que existe uma locação com aluguel de {string}, vencimento no dia {string}, de {string} até {string}',
  { timeout: 60 * 1000 },
  async function (this: CustomWorld, aluguel: string, dia: string, inicio: string, fim: string) {
    const v = parseFloat(aluguel);
    const d = parseInt(dia, 10);
    const sufixo = Date.now();
    const location = await this.createLocation({ name: `Venc E2E ${sufixo}` });
    const property = await this.createProperty({ location_id: location.id, complement: `Venc E2E ${sufixo}`, value: v, status: 'available' });
    const nome = `Venc E2E ${sufixo}`;
    const tenant = await this.createTenant({ name: nome });
    const rental = await this.createRental({
      property_id: property.id, tenant_id: tenant.id, start_date: inicio, end_date: fim,
      rent_due_day: d, rent_value: v, security_deposit: 0, deposit_installments: 0,
    });
    this.rentalId = rental.id;
    // "edito a locação" (rentals.steps.ts) abre a locação pelo nome do inquilino guardado aqui.
    this.testData = { ...this.testData, rental: { tenantName: nome }, venc: { aluguel: v, dia: d, pagamentos: {} as Record<string, string>, installment: 0 } };
  }
);

const STATUS: Record<string, string> = { pendente: 'pending', atrasado: 'overdue', pago: 'paid' };

Given(
  'o recebimento de {string} está {string} e vence em {string}',
  { timeout: 60 * 1000 },
  async function (this: CustomWorld, mes: string, status: string, vencimento: string) {
    const DatabaseHelper = (await import('../helpers/database.helper')).default;
    const v = this.testData.venc.aluguel as number;
    const [ano, mm] = mes.split('-');
    this.testData.venc.installment += 1;
    const st = STATUS[status];
    const pagamento = await DatabaseHelper.upsertPayment({
      rental_id: this.rentalId, reference_month: mm, reference_year: ano,
      due_date: vencimento, expected_amount: v, status: st,
      paid_amount: st === 'paid' ? v : 0, ...(st === 'paid' ? { payment_date: vencimento } : {}),
      installment: this.testData.venc.installment,
      breakdown: [{ description: 'Aluguel', amount: v, type: 'addition' }],
    });
    this.testData.venc.pagamentos[mes] = pagamento.id;
  }
);

// Fim de contrato como o sistema cria: proporcional final (contract_end) + Fim de Contrato (termination).
Given(
  'o contrato termina em {string} com o proporcional de {string} dias já cobrado',
  { timeout: 60 * 1000 },
  async function (this: CustomWorld, fim: string, dias: string) {
    const { supabaseAdmin } = await import('../helpers/database.helper');
    const v = this.testData.venc.aluguel as number;
    const valor = Math.round((v / 30) * parseInt(dias, 10) * 100) / 100;
    const [ano, mm] = fim.split('-');
    this.testData.venc.installment += 1;
    const { error } = await supabaseAdmin.from('payments').insert([
      {
        rental_id: this.rentalId, reference_month: mm, reference_year: ano, due_date: fim,
        expected_amount: valor, status: 'pending', paid_amount: 0, payment_kind: 'rent', contract_end: true,
        installment: this.testData.venc.installment,
        breakdown: [{ description: `Aluguel - Proporcional Fim de Contrato (${dias} dias)`, amount: valor, type: 'addition' }],
      },
      {
        rental_id: this.rentalId, reference_month: mm, reference_year: ano, due_date: fim,
        expected_amount: 0, status: 'pending', paid_amount: 0, payment_kind: 'termination', contract_end: true,
        breakdown: [{ description: 'Caução Corrigido p/ Devolução', amount: 0, type: 'deduction' }],
      },
    ]);
    if (error) throw new Error(`não consegui criar o fim de contrato do teste: ${error.message}`);
  }
);

When('altero o dia de vencimento da locação para {string}', async function (this: CustomWorld, dia: string) {
  await this.page.locator('#rental-payment-day').click();
  await this.page.getByRole('option', { name: dia, exact: true }).click();
});

async function ler(world: CustomWorld, mes: string) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const id = world.testData.venc.pagamentos[mes];
  expect(id, `o teste não criou o recebimento de ${mes}`).toBeTruthy();
  const { data } = await supabaseAdmin.from('payments').select('due_date, expected_amount, breakdown, status').eq('id', id).single();
  return data!;
}

Then('o recebimento de {string} deve passar a vencer em {string}', async function (this: CustomWorld, mes: string, dataISO: string) {
  await expect
    .poll(async () => (await ler(this, mes)).due_date, { timeout: 25000, message: `o vencimento do recebimento de ${mes} não mudou` })
    .toBe(dataISO);
});

Then('o recebimento de {string} deve continuar vencendo em {string}', async function (this: CustomWorld, mes: string, dataISO: string) {
  // Espera o sistema terminar de gravar os outros recebimentos antes de conferir que este NÃO mudou.
  await this.page.waitForTimeout(2500);
  expect((await ler(this, mes)).due_date, `o vencimento do recebimento de ${mes} não devia ter mudado`).toBe(dataISO);
});

Then('o recebimento de {string} deve ter valor esperado de {string}', async function (this: CustomWorld, mes: string, esperado: string) {
  expect(Number((await ler(this, mes)).expected_amount), `valor esperado de ${mes}`).toBeCloseTo(parseFloat(esperado), 2);
});

Then('o recebimento de {string} deve ter a linha {string} de {string}', async function (this: CustomWorld, mes: string, descricao: string, valor: string) {
  const r = await ler(this, mes);
  const linha = ((r.breakdown as any[]) || []).find((l) => String(l.description) === descricao);
  expect(linha, `não achei a linha "${descricao}" no detalhamento de ${mes}: ${JSON.stringify(r.breakdown)}`).toBeTruthy();
  expect(Number(linha.amount), `valor da linha "${descricao}"`).toBeCloseTo(parseFloat(valor), 2);
});

Then('o recebimento de {string} não deve ter nenhuma linha de mudança de vencimento', async function (this: CustomWorld, mes: string) {
  const r = await ler(this, mes);
  const ajustes = ((r.breakdown as any[]) || []).filter((l) => /vencimento mudou/.test(String(l.description)));
  expect(ajustes, `apareceu linha de mudança de vencimento em ${mes}, que não devia ter`).toHaveLength(0);
  expect(Number(r.expected_amount), `valor de ${mes} não devia ter mudado`).toBeCloseTo(this.testData.venc.aluguel, 2);
});

Then('o proporcional de fim de contrato deve passar a ser de {string}', async function (this: CustomWorld, esperado: string) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  await expect
    .poll(async () => {
      const { data } = await supabaseAdmin.from('payments').select('expected_amount')
        .eq('rental_id', this.rentalId).eq('contract_end', true).eq('payment_kind', 'rent');
      return (data || []).map((p) => Number(p.expected_amount).toFixed(2)).join(',');
    }, { timeout: 25000, message: 'o proporcional de fim de contrato não foi refeito' })
    .toBe(parseFloat(esperado).toFixed(2));
});

Then('não deve existir recebimento regular de {string}', async function (this: CustomWorld, mes: string) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const [ano, mm] = mes.split('-');
  await expect
    .poll(async () => {
      const { data } = await supabaseAdmin.from('payments').select('id')
        .eq('rental_id', this.rentalId).eq('reference_year', ano).eq('reference_month', mm).eq('contract_end', false);
      return (data || []).length;
    }, { timeout: 25000, message: `o recebimento cheio de ${mes} deveria ter saído` })
    .toBe(0);
});

/**
 * Trilha de auditoria (#143): uma ação do usuário = UM registro. Depois de trocar o dia de vencimento
 * pela tela, o log tem que ter 1 registro da locação e no máximo 1 por recebimento alterado, todos
 * escritos pelo banco (com usuário e texto legível), sem o registro repetido da tela e sem registro de
 * contador interno (total_installments).
 */
Then('o log de auditoria deve ter 1 registro da locação e no máximo 1 por recebimento, sem repetidos nem registros desnecessários', { timeout: 60 * 1000 }, async function (this: CustomWorld) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data: pagamentos } = await supabaseAdmin.from('payments').select('id').eq('rental_id', this.rentalId);
  const ids = [this.rentalId, ...(pagamentos || []).map((p) => p.id)];

  await expect
    .poll(async () => {
      const { data } = await supabaseAdmin.from('audit_logs').select('entity_id').eq('action_type', 'update').eq('entity_type', 'rental').eq('entity_id', this.rentalId);
      return (data || []).length;
    }, { timeout: 25000, message: 'o log da alteração da locação não apareceu' })
    .toBeGreaterThan(0);

  const { data: linhas } = await supabaseAdmin
    .from('audit_logs')
    .select('entity_id, entity_type, action_type, changes_summary, user_id, metadata')
    .in('entity_id', ids)
    .eq('action_type', 'update');
  const todas = linhas || [];

  const daLocacao = todas.filter((l) => l.entity_id === this.rentalId);
  expect(daLocacao, `esperava 1 registro da locação, vieram ${daLocacao.length}: ${JSON.stringify(daLocacao.map((l) => l.changes_summary))}`).toHaveLength(1);
  expect(daLocacao[0].changes_summary, 'o texto do log da locação deveria dizer qual campo mudou, em português').toContain('Dia de vencimento');
  expect(daLocacao[0].changes_summary, 'o texto do log deveria trazer o inquilino').toContain('Inquilino:');

  const porRecebimento = new Map<string, number>();
  for (const l of todas.filter((x) => x.entity_type === 'payment')) porRecebimento.set(l.entity_id, (porRecebimento.get(l.entity_id) || 0) + 1);
  for (const [id, qtd] of porRecebimento) expect(qtd, `o recebimento ${id} tem ${qtd} registros de alteração (devia ter no máximo 1)`).toBeLessThanOrEqual(1);

  const ruido = todas.filter((l) => /Número total|total_installments/i.test(String(l.changes_summary)));
  expect(ruido, 'apareceu registro de contador interno (total_installments), que é desnecessário').toHaveLength(0);
  const daTela = todas.filter((l) => (l.metadata as any)?.origem !== 'banco');
  expect(daTela, 'apareceu registro gravado pela tela, repetindo o do banco').toHaveLength(0);
});

// Fim de contrato refeito só onde mudou: nenhum recebimento da locação pode ter sido apagado (cada exclusão
// vira um registro na auditoria, e o recebimento de Fim de Contrato pode ter despesas digitadas).
Then('o log de auditoria não deve ter nenhuma exclusão de recebimento dessa locação', async function (this: CustomWorld) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data } = await supabaseAdmin.from('audit_logs').select('changes_summary')
    .eq('entity_type', 'payment').eq('action_type', 'delete').eq('old_values->>rental_id', this.rentalId);
  expect(data || [], 'apareceu exclusão de recebimento desnecessária no log').toHaveLength(0);
});
