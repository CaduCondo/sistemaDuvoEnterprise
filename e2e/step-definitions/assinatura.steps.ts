import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { CustomWorld } from '../support/world';
import DatabaseHelper, { supabaseAdmin } from '../helpers/database.helper';
import TEST_CONFIG from '../config/test.config';

/**
 * Assinatura digital do contrato (issue #180) -- feature 23-assinatura-digital.
 *
 * Os testes não mexem na escolha de provedor de Configurações > Assinatura
 * (é do Cadu). Cada cenário cria a própria locação [E2E] e, quando precisa,
 * o próprio envio com provedor "simulado" -- apagado junto com a locação
 * (ON DELETE CASCADE) pela limpeza geral.
 */

const endereco = (caminho: string) => `${TEST_CONFIG.baseUrl.replace(/\/$/, '')}${caminho}`;

async function chamar(world: CustomWorld, caminho: string, init: RequestInit = {}) {
  const resposta = await fetch(endereco(caminho), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(world.testData.tokenAtual ? { Authorization: `Bearer ${world.testData.tokenAtual}` } : {}),
      ...(init.headers || {}),
    },
  });
  world.testData.respostaAssinatura = { status: resposta.status, corpo: await resposta.json().catch(() => ({})) };
}

async function chaveDoAviso(): Promise<string> {
  const { data, error } = await supabaseAdmin.from('signature_settings').select('webhook_key').eq('id', 1).single();
  if (error || !data?.webhook_key) throw new Error(`Sem chave do aviso automático no banco: ${error?.message ?? ''}`);
  return data.webhook_key;
}

Then('devo ver o cartão da {string}', async function (this: CustomWorld, nome: string) {
  // A aba em si é aberta pelo passo comum de locations.steps.ts.
  await this.page.locator('#assinatura-settings').waitFor({ state: 'visible', timeout: 15000 });
  await expect(this.page.locator('#assinatura-card-clicksign')).toContainText(nome);
  // DocuSign e Autentique estão prontos no código, mas escondidos da tela.
  await expect(this.page.locator('#assinatura-card-docusign')).toHaveCount(0);
  await expect(this.page.locator('#assinatura-card-autentique')).toHaveCount(0);
});

Then('a configuração de assinatura vinda do servidor não traz nenhum token', async function (this: CustomWorld) {
  const r = await this.page.evaluate(async () => {
    const token = (() => { try { return JSON.parse(localStorage.getItem('auth_session') || '{}')?.token; } catch { return null; } })();
    const resp = await fetch('/api/assinatura/configuracao', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: resp.status, corpo: await resp.json().catch(() => ({})) };
  });
  // A resposta só pode ter "preenchido sim/não" -- nenhum valor de credencial.
  expect(r.status, JSON.stringify(r.corpo)).toBe(200);
  {
    for (const campos of Object.values(r.corpo.preenchidos || {})) {
      for (const v of Object.values(campos as Record<string, unknown>)) expect(typeof v).toBe('boolean');
    }
    expect(JSON.stringify(r.corpo)).not.toMatch(/token"\s*:\s*"/i);
  }
  await this.page.locator('#assinatura-card-clicksign').scrollIntoViewIfNeeded();
});

When('eu pedir a configuração de assinatura', async function (this: CustomWorld) {
  await chamar(this, '/api/assinatura/configuracao');
});

Then('a assinatura deve responder {int}', function (this: CustomWorld, status: number) {
  const r = this.testData.respostaAssinatura;
  expect(r?.status, `resposta: ${JSON.stringify(r?.corpo)}`).toBe(status);
});

When('o provedor {string} avisar sem a chave secreta', async function (this: CustomWorld, provedor: string) {
  await chamar(this, `/api/assinatura/webhook/${provedor}?chave=errada`, { method: 'POST', body: JSON.stringify({ envelopeId: 'x', situacao: 'assinado' }) });
});

Given('existe uma locação de teste sem contrato nos anexos', async function (this: CustomWorld) {
  this.testData.locacaoAssinatura = await DatabaseHelper.createRental();
});

When('eu pedir a situação da assinatura da locação de teste', async function (this: CustomWorld) {
  await chamar(this, `/api/rentals/${this.testData.locacaoAssinatura.id}/assinatura`);
});

Then('a resposta deve dizer que a locação não tem contrato', function (this: CustomWorld) {
  expect(this.testData.respostaAssinatura.corpo.temContrato).toBe(false);
});

Given('existe uma locação de teste com um envio simulado para assinatura', async function (this: CustomWorld) {
  const locacao = await DatabaseHelper.createRental();
  const envelopeId = `sim-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await supabaseAdmin
    .from('rentals')
    .update({ attachments: [{ id: crypto.randomUUID(), name: 'Contrato - E2E.pdf', url: 'https://exemplo.invalid/c.pdf', type: 'application/pdf', category: 'contract', uploadedAt: new Date().toISOString() }] })
    .eq('id', locacao.id);
  const { data, error } = await supabaseAdmin
    .from('contract_signatures')
    .insert({
      rental_id: locacao.id,
      provider: 'simulado',
      sandbox: true,
      envelope_id: envelopeId,
      status: 'enviado',
      signers: [{ nome: 'Inquilino E2E', email: 'inquilino.e2e@teste.com', papel: 'locatario', situacao: 'pendente' }],
      provider_data: { situacao: 'enviado' },
    })
    .select('id')
    .single();
  if (error) throw new Error(`Não consegui criar o envio simulado: ${error.message}`);
  this.testData.locacaoAssinatura = locacao;
  this.testData.envioAssinatura = { id: data.id, envelopeId };
});

When('o provedor simulado avisar que todos assinaram', async function (this: CustomWorld) {
  const chave = await chaveDoAviso();
  await chamar(this, `/api/assinatura/webhook/simulado?chave=${chave}`, {
    method: 'POST',
    body: JSON.stringify({ envelopeId: this.testData.envioAssinatura.envelopeId, situacao: 'assinado' }),
  });
});

Then('o envio deve estar com a situação {string}', async function (this: CustomWorld, situacao: string) {
  const { data } = await supabaseAdmin.from('contract_signatures').select('status, signed_attachment_id, error_message').eq('id', this.testData.envioAssinatura.id).single();
  expect(data?.status, `erro gravado: ${data?.error_message}`).toBe(situacao);
});

Then('a locação deve ter {int} anexo {string}', async function (this: CustomWorld, qtd: number, _rotulo: string) {
  const { data } = await supabaseAdmin.from('rentals').select('attachments').eq('id', this.testData.locacaoAssinatura.id).single();
  const assinados = (data?.attachments || []).filter((a: any) => a?.category === 'contract_signed');
  expect(assinados.length).toBe(qtd);
  this.testData.anexoAssinado = assinados[0];
});

Then('a situação da assinatura na tela da API deve trazer o link do contrato assinado', async function (this: CustomWorld) {
  await chamar(this, `/api/rentals/${this.testData.locacaoAssinatura.id}/assinatura`);
  const envio = this.testData.respostaAssinatura.corpo.envios?.[0];
  expect(envio?.situacao).toBe('assinado');
  expect(envio?.anexoAssinado?.url).toBe(this.testData.anexoAssinado.url);
});
