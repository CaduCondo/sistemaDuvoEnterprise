import { When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { CustomWorld } from '../support/world';

/** #145: a página declara português e pede para o navegador não traduzir. */
When('abro a página inicial do sistema', async function (this: CustomWorld) {
  await this.page.goto('/');
  await this.page.waitForLoadState('domcontentloaded');
});

Then('o idioma declarado da página deve ser {string}', async function (this: CustomWorld, idioma: string) {
  const lang = await this.page.locator('html').getAttribute('lang');
  expect(lang, 'a página declara outro idioma: o navegador pode oferecer tradução e trocar os textos').toBe(idioma);
});

Then('a página deve pedir para o navegador não traduzir', async function (this: CustomWorld) {
  expect(await this.page.locator('html').getAttribute('translate'), 'falta translate="no" na página').toBe('no');
  await expect(this.page.locator('meta[name="google"][content="notranslate"]'), 'falta a meta notranslate').toHaveCount(1);
});
