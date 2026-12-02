import { When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import * as os from 'os';
import * as path from 'path';
import * as XLSX from 'xlsx';
import type { CustomWorld } from '../support/world';

/**
 * Exportar Excel do Financeiro (#121): a planilha tem que bater com o que a tela mostra
 * (uma linha por pagamento, valores e códigos PIX de cada linha, e só o que o filtro deixa ver).
 */
When('clico em Exportar Excel do Financeiro e guardo a planilha', { timeout: 60 * 1000 }, async function (this: CustomWorld) {
  const botao = this.page.locator('#financial-export-button');
  await expect(botao, 'o botão Exportar Excel não apareceu no Financeiro').toBeVisible({ timeout: 20000 });
  // O download começa ao clicar: espera o evento JUNTO com o clique para não perdê-lo.
  const [download] = await Promise.all([this.page.waitForEvent('download', { timeout: 30000 }), botao.click()]);
  expect(download.suggestedFilename()).toMatch(/^Financeiro_.*\.xlsx$/);
  const destino = path.join(os.tmpdir(), `e2e-financeiro-${Date.now()}-${download.suggestedFilename()}`);
  await download.saveAs(destino);
  this.testData.financeiroXlsx = destino;
});

function linhasDoInquilino(world: CustomWorld): Record<string, unknown>[] {
  const wb = XLSX.readFile(world.testData.financeiroXlsx);
  const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  // O nome gravado leva o selo [E2E] na frente: compara por trecho, como a tela faz.
  return linhas.filter((l) => String(l['Inquilino']).includes(world.testData.pix.inquilino));
}

Then('a planilha deve ter {int} linhas desse recebimento com os valores pagos {string}', async function (this: CustomWorld, qtd: number, valores: string) {
  const linhas = linhasDoInquilino(this);
  const nomes = [...new Set(XLSX.utils.sheet_to_json<Record<string, unknown>>(XLSX.readFile(this.testData.financeiroXlsx).Sheets[XLSX.readFile(this.testData.financeiroXlsx).SheetNames[0]], { defval: '' }).map((l) => String(l['Inquilino'])))];
  expect(linhas, `a planilha deveria ter ${qtd} linhas desse recebimento (inquilinos na planilha: ${nomes.join(' | ')})`).toHaveLength(qtd);
  const pagos = linhas.map((l) => Number(l['Valor Pago']).toFixed(2)).join(',');
  expect(pagos, 'os valores pagos da planilha não batem com os pagamentos feitos').toBe(valores);
  for (const l of linhas) expect(String(l['Status']), 'status errado na planilha').toBe('Pago');
});

Then('a planilha deve mostrar o Código PIX {string} na {int}ª linha desse recebimento', async function (this: CustomWorld, pix: string, posicao: number) {
  const linhas = linhasDoInquilino(this);
  expect(String(linhas[posicao - 1]?.['Código PIX']), `o código PIX da linha ${posicao} na planilha`).toBe(pix);
});

Then('a planilha não deve ter linhas de outros inquilinos', async function (this: CustomWorld) {
  const wb = XLSX.readFile(this.testData.financeiroXlsx);
  const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  const outros = linhas.filter((l) => !String(l['Inquilino']).includes(this.testData.pix.inquilino) && String(l['Inquilino']).trim() !== '');
  expect(outros.length, 'a planilha trouxe linhas de fora do filtro da tela').toBe(0);
});
