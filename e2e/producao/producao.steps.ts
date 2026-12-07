/**
 * Passos e ganchos da verificação de PRODUÇÃO (issue #157).
 *
 * Arquivo separado de propósito: NÃO carrega e2e/support/world.ts nem
 * e2e/step-definitions/hooks.ts, que falam com o banco (criar usuário de
 * teste, limpar massa). Aqui não existe banco nenhum -- só o navegador
 * abrindo o site de produção. Ver o comentário em producao.feature.
 */
import { Before, After, When, Then, Given, setDefaultTimeout, setWorldConstructor, World } from '@cucumber/cucumber';
import { chromium, expect, Browser, BrowserContext, Page } from '@playwright/test';
import * as fs from 'fs';

const BASE = (process.env.PROD_BASE_URL || 'https://duvoenterprise.com.br').replace(/\/$/, '');
const PASTA_FOTOS = 'e2e/reports/screenshots';
const PASTA_VIDEOS = 'e2e/reports/videos';

setDefaultTimeout(30 * 1000);

class MundoProducao extends World {
  browser!: Browser;
  context!: BrowserContext;
  page!: Page;
  errosJs: string[] = [];
  resposta?: { status: number; corpo: string };
}
setWorldConstructor(MundoProducao);

Before(async function (this: MundoProducao) {
  // CHROMIUM_PATH: só para rodar fora do CI com um Chromium já instalado em outro lugar.
  this.browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  this.context = await this.browser.newContext({
    baseURL: BASE,
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: PASTA_VIDEOS, size: { width: 1280, height: 720 } },
  });
  this.page = await this.context.newPage();
  this.page.on('pageerror', (e) => this.errosJs.push(e.message));
});

// Mesma regra de evidência dos outros testes: foto de todo cenário, vídeo de quem falha.
After(async function (this: MundoProducao, { result, pickle }) {
  const falhou = result?.status === 'FAILED';
  if (!this.page) return; // o navegador nem abriu: o erro do Before já explica
  const nome = (pickle.name || 'cenario').normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 80);
  try {
    const foto = falhou
      ? await this.page.screenshot({ fullPage: true })
      : await this.page.screenshot({ fullPage: true, type: 'jpeg', quality: 45 });
    fs.mkdirSync(PASTA_FOTOS, { recursive: true });
    fs.writeFileSync(`${PASTA_FOTOS}/PROD-${falhou ? 'FALHOU-' : ''}${nome}.${falhou ? 'png' : 'jpg'}`, foto);
    this.attach(foto, falhou ? 'image/png' : 'image/jpeg');
  } catch {
    this.attach('⚠️ Não consegui tirar a foto final.', 'text/plain');
  }
  if (falhou) {
    this.attach(`🧪 Massa usada no cenário:\n${JSON.stringify({ site: BASE, cenario: pickle.name, observacao: 'produção: só leitura, nenhuma massa criada' }, null, 2)}`, 'text/plain');
  }
  const video = this.page.video();
  const caminho = await video?.path().catch(() => undefined);
  await this.context.close().catch(() => {});
  await this.browser.close().catch(() => {});
  if (caminho) {
    try {
      if (falhou) this.attach(fs.readFileSync(caminho), 'video/webm');
      fs.unlinkSync(caminho);
    } catch {
      /* vídeo é bônus */
    }
  }
});

When('consulto o endereço de saúde do site de produção', async function (this: MundoProducao) {
  const r = await this.page.request.get(`${BASE}/api/health`);
  this.resposta = { status: r.status(), corpo: await r.text() };
  await this.page.goto('/api/health');
});

Then('o site de produção responde que está no ar', async function (this: MundoProducao) {
  expect(this.resposta?.status, `resposta: ${this.resposta?.corpo}`).toBe(200);
  expect(JSON.parse(this.resposta!.corpo).status).toBe('ok');
});

Given('que abro a página inicial de produção', async function (this: MundoProducao) {
  // Sem esperar "networkidle" de forma obrigatória: produção mantém conexões
  // abertas (tempo real/analytics) e a rede nunca fica parada -- na 1ª rodada
  // da main (07/dez/2026) os 3 cenários estouraram os 30s só por isso. Espera
  // a página carregar e dá até 8s para a rede acalmar, sem falhar se não acalmar.
  await this.page.goto('/', { waitUntil: 'load' });
  await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
});

Then('vejo o botão {string}', async function (this: MundoProducao, nome: string) {
  await expect(this.page.getByRole('button', { name: new RegExp(nome, 'i') }).first()).toBeVisible({ timeout: 15000 });
});

Then('a página não mostrou erro de JavaScript', async function (this: MundoProducao) {
  expect(this.errosJs, `erros: ${this.errosJs.join(' | ')}`).toEqual([]);
});

Then('não vejo a faixa {string}', async function (this: MundoProducao, texto: string) {
  await expect(this.page.getByText(texto)).toHaveCount(0);
});

When('abro o formulário de login', async function (this: MundoProducao) {
  await this.page.getByRole('button', { name: /Gerenciador/i }).first().click();
});

Then('vejo o campo de senha e o botão {string}', async function (this: MundoProducao, botao: string) {
  await expect(this.page.locator('#password')).toBeVisible({ timeout: 15000 });
  await expect(this.page.getByRole('button', { name: new RegExp(`^${botao}$`, 'i') }).first()).toBeVisible();
});

When('tento abrir {string} sem estar logado', async function (this: MundoProducao, caminho: string) {
  await this.page.goto(caminho);
});

Then('sou mandado de volta para a página inicial', async function (this: MundoProducao) {
  await this.page.waitForURL((url) => !url.pathname.startsWith('/dashboard'), { timeout: 20000 });
});

// /api/users só aceita POST (responde 405 a GET, visto na 1ª rodada da main em
// 07/dez/2026). O histórico das taxas é leitura (GET) e exige sessão.
When('peço o histórico das taxas para a API de produção sem estar logado', async function (this: MundoProducao) {
  const r = await this.page.request.get(`${BASE}/api/fee-history?verificar=1`);
  this.resposta = { status: r.status(), corpo: await r.text() };
});

Then('a API recusa com {string}', async function (this: MundoProducao, _texto: string) {
  // 401 (sem sessão) ou 403 (sem permissão) -- os dois são "acesso negado".
  expect([401, 403], `status ${this.resposta?.status}: ${this.resposta?.corpo?.slice(0, 200)}`).toContain(this.resposta?.status);
});
