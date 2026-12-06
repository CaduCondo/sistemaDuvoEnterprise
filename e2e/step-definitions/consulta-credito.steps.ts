import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { CustomWorld } from '../support/world';
import DatabaseHelper, { supabaseAdmin } from '../helpers/database.helper';
import TEST_CONFIG from '../config/test.config';

/**
 * Consulta de crédito do inquilino (issue #154) -- feature 20-consulta-credito.
 *
 * Cada cenário cria o próprio inquilino (com selo [E2E], apagado pela limpeza
 * geral; as consultas somem junto, em cascata). O fornecedor é o SIMULADO:
 * nenhum teste gasta consulta paga.
 */

function endereco(caminho: string): string {
  return `${TEST_CONFIG.baseUrl.replace(/\/$/, '')}${caminho}`;
}

async function idDoUsuario(email: string): Promise<string> {
  const { data, error } = await supabaseAdmin.from('system_users').select('id').eq('email', email).maybeSingle();
  if (error || !data) throw new Error(`Usuário de teste ${email} não encontrado: ${error?.message ?? ''}`);
  return data.id;
}

/**
 * Libera o usuário de TESTE (nunca um usuário real) na lista de quem pode
 * consultar. Não é desfeito no fim de propósito: os cenários rodam em
 * paralelo e tirar a liberação no meio de outro cenário o derrubaria.
 */
Given('que o usuário de teste {string} está liberado para consultar crédito', async function (this: CustomWorld, papel: string) {
  if (papel !== 'admin') throw new Error(`Só o usuário de teste admin é usado aqui, não "${papel}"`);
  const userId = await idDoUsuario(TEST_CONFIG.users.admin.email);
  const { error } = await supabaseAdmin
    .from('credit_check_authorized_users')
    .upsert({ user_id: userId }, { onConflict: 'user_id' });
  if (error) throw new Error(`Não consegui liberar o usuário de teste: ${error.message}`);
});

Given('existe um inquilino de teste com CPF {string}', async function (this: CustomWorld, cpf: string) {
  const inquilino = await DatabaseHelper.createTenant({
    name: `Inquilino Credito ${Date.now()}`,
    document_type: 'cpf',
    cpf,
    document: cpf,
  });
  this.testData.inquilinoCredito = inquilino;
});

Given('existe um inquilino de teste com CNPJ {string}', async function (this: CustomWorld, cnpj: string) {
  const inquilino = await DatabaseHelper.createTenant({
    name: `Empresa Credito ${Date.now()}`,
    document_type: 'cnpj',
    cpf: '',
    document: cnpj,
  });
  this.testData.inquilinoCredito = inquilino;
});

async function pedirConsulta(world: CustomWorld, metodo: 'GET' | 'POST', consentimento?: boolean) {
  const id = world.testData.inquilinoCredito?.id;
  expect(id, 'o cenário não criou o inquilino de teste').toBeTruthy();
  const resposta = await fetch(endereco(`/api/tenants/${id}/credit-check`), {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      ...(world.testData.tokenAtual ? { Authorization: `Bearer ${world.testData.tokenAtual}` } : {}),
    },
    ...(metodo === 'POST' ? { body: JSON.stringify({ consentimento }) } : {}),
  });
  world.testData.respostaCredito = { status: resposta.status, corpo: await resposta.json().catch(() => ({})) };
}

When('eu pedir a consulta de crédito do inquilino de teste com autorização', async function (this: CustomWorld) {
  await pedirConsulta(this, 'POST', true);
});

When('eu pedir a consulta de crédito do inquilino de teste sem autorização', async function (this: CustomWorld) {
  await pedirConsulta(this, 'POST', false);
});

When('eu pedir o histórico de consultas de crédito do inquilino de teste', async function (this: CustomWorld) {
  await pedirConsulta(this, 'GET');
});

Then('a consulta de crédito deve responder {int}', async function (this: CustomWorld, status: number) {
  const r = this.testData.respostaCredito;
  expect(r?.status, `resposta: ${JSON.stringify(r?.corpo)}`).toBe(status);
});

Then('a consulta salva deve dizer {string} com score {int}', async function (this: CustomWorld, situacao: string, score: number) {
  const resultado = this.testData.respostaCredito?.corpo?.consulta?.resultado;
  expect(resultado, 'a resposta não trouxe a consulta').toBeTruthy();
  expect(resultado.temRestricao ? 'Com restrições' : 'Nada consta').toBe(situacao);
  expect(resultado.score).toBe(score);
});

async function consultasSalvas(world: CustomWorld) {
  const { data, error } = await supabaseAdmin
    .from('credit_checks')
    .select('id, consent_confirmed, requested_by, provider')
    .eq('tenant_id', world.testData.inquilinoCredito.id);
  if (error) throw new Error(error.message);
  return data ?? [];
}

Then('a consulta deve ficar registrada no banco com a autorização do inquilino', async function (this: CustomWorld) {
  const linhas = await consultasSalvas(this);
  expect(linhas).toHaveLength(1);
  expect(linhas[0].consent_confirmed).toBe(true);
  expect(linhas[0].provider).toBe('simulado');
  expect(linhas[0].requested_by).toBe(await idDoUsuario(TEST_CONFIG.users.admin.email));
});

Then('nenhuma consulta de crédito deve ter sido salva para o inquilino de teste', async function (this: CustomWorld) {
  expect(await consultasSalvas(this)).toHaveLength(0);
});

Then('deve existir só {int} consulta de crédito salva para o inquilino de teste', async function (this: CustomWorld, n: number) {
  expect(await consultasSalvas(this)).toHaveLength(n);
});

// ------------------------------------------------------------------ tela

When('abro o cadastro do inquilino de teste', async function (this: CustomWorld) {
  const nome: string = this.testData.inquilinoCredito.name;
  await this.page.locator('#tenant-filters-search').fill(nome);
  await this.page.getByText(nome, { exact: false }).first().click();
  await expect(this.page.locator('#credit-check-section')).toBeVisible({ timeout: 15000 });
});

Then('o botão {string} deve estar desabilitado', async function (this: CustomWorld, rotulo: string) {
  const botao = this.page.locator('#credit-check-button');
  await expect(botao).toHaveText(new RegExp(rotulo, 'i'));
  await expect(botao).toBeDisabled();
});

When('marco {string}', async function (this: CustomWorld, rotulo: string) {
  await this.page.getByLabel(rotulo).first().click();
});

When('clico em {string} e confirmo a consulta', async function (this: CustomWorld, rotulo: string) {
  const botao = this.page.locator('#credit-check-button');
  await expect(botao).toHaveText(new RegExp(rotulo, 'i'));
  await expect(botao).toBeEnabled();
  await botao.click();
  await expect(this.page.getByText('Confirmar consulta de crédito')).toBeVisible();
  await this.page.locator('#credit-check-confirm').click();
});

Then('devo ver o resultado da consulta com a situação {string}', async function (this: CustomWorld, situacao: string) {
  await expect(this.page.locator('#credit-check-status')).toHaveText(situacao, { timeout: 15000 });
});

Then(
  'ao fechar o resultado o cadastro mostra o botão {string} no lugar de {string}',
  async function (this: CustomWorld, novo: string, antigo: string) {
    await this.page.keyboard.press('Escape');
    await expect(this.page.locator('#credit-check-result-button')).toHaveText(new RegExp(novo, 'i'));
    await expect(this.page.locator('#credit-check-section').getByRole('button', { name: new RegExp(`^${antigo}$`, 'i') })).toHaveCount(0);
  }
);
