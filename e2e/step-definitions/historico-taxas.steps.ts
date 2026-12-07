import { After, Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { CustomWorld } from '../support/world';
import { supabaseAdmin } from '../helpers/database.helper';
import { lerPeriodo } from './financial.steps';
import TEST_CONFIG from '../config/test.config';

/**
 * Histórico anual de pagamento das Taxas Adm e Ger (issue #156).
 *
 * Os cenários usam SÓ o ano de 2030 (ano isolado dos testes, sem dado real):
 * antes e depois de cada cenário as linhas de 2030 do histórico são apagadas,
 * então o teste cria e limpa a própria massa.
 */

const ANO_DE_TESTE = 2030;
const CARD: Record<string, string> = { 'taxa adm': 'card-taxa-adm', 'taxa ger': 'card-taxa-ger' };

async function limparAnoDeTeste() {
  const { error } = await supabaseAdmin.from('fee_payment_history').delete().eq('year', ANO_DE_TESTE);
  if (error) throw new Error(`Não consegui limpar o histórico de ${ANO_DE_TESTE}: ${error.message}`);
}

After({ tags: '@historicoTaxas' }, async function () {
  await limparAnoDeTeste();
});

/**
 * Só pessoas liberadas abrem o histórico (pedido do Cadu, 07/dez/2026). Libera
 * o usuário de TESTE admin (nunca um real). Não é desfeito no fim de propósito:
 * os cenários rodam em paralelo (mesmo padrão da consulta de crédito).
 */
Given('que o usuário de teste {string} está liberado para ver o histórico das taxas', async function (this: CustomWorld, papel: string) {
  if (papel !== 'admin') throw new Error(`Só o usuário de teste admin é liberado aqui, não "${papel}"`);
  const { data, error } = await supabaseAdmin.from('system_users').select('id').eq('email', TEST_CONFIG.users.admin.email).maybeSingle();
  if (error || !data) throw new Error(`Usuário de teste admin não encontrado: ${error?.message ?? ''}`);
  const { error: erro } = await supabaseAdmin
    .from('fee_history_authorized_users')
    .upsert({ user_id: data.id }, { onConflict: 'user_id' });
  if (erro) throw new Error(`Não consegui liberar o usuário de teste: ${erro.message}`);
});

Then('clicar no card {string} não abre o histórico', async function (this: CustomWorld, card: string) {
  const testId = CARD[card.trim().toLowerCase()];
  const alvo = this.page.locator(`[data-testid="${testId}"]`);
  await expect(alvo).toBeVisible({ timeout: 30000 });
  // Dá tempo de a tela perguntar ao servidor se a pessoa pode ver.
  await this.page.waitForTimeout(3000);
  await alvo.click();
  await this.page.waitForTimeout(1000);
  await expect(this.page.locator('[data-testid="historico-taxa-dialog"]')).toHaveCount(0);
});

Then('a rota do histórico das taxas deve recusar esse usuário', async function (this: CustomWorld) {
  const resposta = await this.page.evaluate(async () => {
    const token = JSON.parse(localStorage.getItem('auth_session') || '{}')?.token;
    const r = await fetch('/api/fee-history?tipo=admin&ano=2030', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return r.status;
  });
  expect([401, 403]).toContain(resposta);
});

function numeroDoMes(nome: string): number {
  return lerPeriodo(`${nome}/${ANO_DE_TESTE}`).mes;
}

/** "R$ 1.234,56" / "-R$ 886,65" -> número */
function lerDinheiro(texto: string): number {
  const negativo = /-\s*R?\$?\s*\d/.test(texto.trim());
  const valor = parseFloat(texto.replace(/[^\d,]/g, '').replace(',', '.') || '0');
  return negativo ? -valor : valor;
}

async function abrirHistorico(world: CustomWorld, card: string, ano: string) {
  const testId = CARD[card.trim().toLowerCase()];
  if (!testId) throw new Error(`Card "${card}" desconhecido. Conhecidos: ${Object.keys(CARD).join(', ')}.`);
  if (Number(ano) !== ANO_DE_TESTE) throw new Error(`Os cenários do histórico só podem usar ${ANO_DE_TESTE}.`);

  const page = world.page;
  if (!page.url().includes('/financial')) {
    await page.goto('/financial');
  }
  // O card só fica clicável depois que o servidor confirma a liberação.
  await expect(page.locator(`[data-testid="${testId}"]`)).toHaveAttribute('data-historico-liberado', 'sim', { timeout: 30000 });
  await page.locator(`[data-testid="${testId}"]`).click();
  const dialogo = page.locator('[data-testid="historico-taxa-dialog"]');
  await expect(dialogo).toBeVisible();
  await page.locator('[data-testid="historico-taxa-ano"]').click();
  await page.getByRole('option', { name: ano, exact: true }).click();
  await expect(page.locator('[data-testid="historico-taxa-ano"]')).toHaveText(ano);
  // Espera os valores DO ANO ESCOLHIDO chegarem (o ano atual carrega primeiro ao abrir).
  await expect(page.locator('[data-testid="historico-taxa-tabela"]')).toHaveAttribute('data-ano-carregado', ano, { timeout: 30000 });
  await expect(page.locator('[data-testid="historico-taxa-mes-1"]')).toBeEnabled();
}

When(
  'abro o histórico da {string} no ano {string}',
  { timeout: 90 * 1000 },
  async function (this: CustomWorld, card: string, ano: string) {
    await limparAnoDeTeste();
    await abrirHistorico(this, card, ano);
  }
);

When(
  'fecho e abro de novo o histórico da {string} no ano {string}',
  { timeout: 90 * 1000 },
  async function (this: CustomWorld, card: string, ano: string) {
    // Fecha pelo botão "Fechar" (o Esc logo depois do aviso de sucesso pode
    // cair no aviso que está terminando de fechar, e não na janela).
    const dialogo = this.page.locator('[data-testid="historico-taxa-dialog"]');
    await dialogo.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(dialogo).toBeHidden({ timeout: 10000 });
    await abrirHistorico(this, card, ano);
  }
);

Then('a janela do histórico mostra o ano atual e os 12 meses', async function (this: CustomWorld) {
  await expect(this.page.locator('[data-testid="historico-taxa-ano"]')).toHaveText(String(new Date().getFullYear()));
  for (let mes = 1; mes <= 12; mes++) {
    await expect(this.page.locator(`[data-testid="historico-taxa-mes-${mes}"]`)).toBeVisible();
  }
  await expect(this.page.locator('[data-testid="historico-taxa-total"]')).toBeVisible();
});

When('clico no card {string} do Financeiro', { timeout: 60 * 1000 }, async function (this: CustomWorld, card: string) {
  const testId = CARD[card.trim().toLowerCase()];
  // O card só fica clicável depois que o servidor confirma a liberação.
  await expect(this.page.locator(`[data-testid="${testId}"]`)).toHaveAttribute('data-historico-liberado', 'sim', { timeout: 30000 });
  await this.page.locator(`[data-testid="${testId}"]`).click();
  await expect(this.page.locator('[data-testid="historico-taxa-dialog"]')).toBeVisible();
});

Then('o título do histórico deve ser {string}', async function (this: CustomWorld, titulo: string) {
  await expect(this.page.locator('[data-testid="historico-taxa-dialog"]').getByRole('heading')).toHaveText(titulo);
});

When('preencho {string} do histórico com {string}', async function (this: CustomWorld, mes: string, valor: string) {
  // O campo formata enquanto digita (só números -> "R$ 7.000,00").
  await this.page.locator(`[data-testid="historico-taxa-mes-${numeroDoMes(mes)}"]`).fill(valor.replace(/\D/g, ''));
});

When('salvo o histórico', { timeout: 60 * 1000 }, async function (this: CustomWorld) {
  const salvar = this.page.locator('[data-testid="historico-taxa-salvar"]');
  await salvar.click();
  // Ao salvar aparece o aviso "Sucesso!" por cima da janela: fecha no OK.
  const aviso = this.page.getByRole('alertdialog').filter({ hasText: 'Sucesso' });
  await expect(aviso).toBeVisible({ timeout: 30000 });
  await aviso.getByRole('button', { name: 'OK' }).click();
  await expect(aviso).toBeHidden();
  await expect(salvar).toBeDisabled();
});

Then('{string} do histórico deve mostrar {string}', async function (this: CustomWorld, mes: string, esperado: string) {
  await expect(this.page.locator(`[data-testid="historico-taxa-mes-${numeroDoMes(mes)}"]`)).toHaveValue(esperado);
});

Then('o total do histórico deve mostrar {string}', async function (this: CustomWorld, esperado: string) {
  await expect(this.page.locator('[data-testid="historico-taxa-total"]')).toHaveText(esperado);
});

Then(
  'ao lado de {string} a diferença deve ser o "Sistema hoje" menos o valor pago',
  async function (this: CustomWorld, mes: string) {
    const n = numeroDoMes(mes);
    const campo = this.page.locator(`[data-testid="historico-taxa-mes-${n}"]`);
    const pago = lerDinheiro(await campo.inputValue());
    const texto = (await this.page.locator(`[data-testid="historico-taxa-info-${n}"]`).textContent()) || '';
    const sistema = texto.match(/Sistema hoje:\s*(-?R\$\s*[\d.,]+)/);
    expect(sistema, `não achei "Sistema hoje" em: ${texto}`).not.toBeNull();
    const esperado = Math.round((lerDinheiro(sistema![1]) - pago) * 100) / 100;
    if (Math.abs(esperado) < 0.01) {
      expect(texto).toContain('sem diferença');
    } else {
      const dif = texto.match(/diferença\s*\+?(-?R\$\s*[\d.,]+)/);
      expect(dif, `não achei a diferença em: ${texto}`).not.toBeNull();
      expect(lerDinheiro(dif![1])).toBeCloseTo(esperado, 2);
    }
  }
);
