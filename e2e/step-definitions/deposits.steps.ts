import { Given, When, Then } from "@cucumber/cucumber";
import { expect } from "@playwright/test";
import * as os from "os";
import * as path from "path";
import * as XLSX from "xlsx";
import { CustomWorld } from "../support/world";
import { abrirRecebimentosDoInquilino } from "./termination.steps";

/**
 * Step Definitions da feature 10-caucoes.feature.
 *
 * ⚠️ O estado (locação atual, parcelas) fica em `this` (World), não em
 * variáveis de módulo — variáveis de módulo vazam entre cenários porque o
 * arquivo é carregado uma única vez pelo processo do Cucumber.
 */

Given("que existe uma locação com caução em 3x", async function (this: CustomWorld) {
  const rental = await this.createRental({
    property_id: this.propertyId,
    tenant_id: this.tenantId,
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    rent_value: 1000,
    security_deposit: 1200,
    deposit_installments: 3,
    deposit_payment_date: "2026-01-01",
    deposit_installment2_payment_date: "2026-02-01",
    deposit_installment3_payment_date: "2026-03-01",
  });

  this.rentalId = rental.id;
  this.testData.depositInstallments = await this.getDepositInstallments(this.rentalId);
});

Given("a locação tem corretor parceiro", async function (this: CustomWorld) {
  await this.updateRental(this.rentalId!, {
    has_partner_broker: true,
    partner_broker_value: 300,
  });
});

Given("que existe uma locação encerrada", async function (this: CustomWorld) {
  const rental = await this.createRental({
    property_id: this.propertyId,
    tenant_id: this.tenantId,
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    rent_value: 1000,
    security_deposit: 1200,
    deposit_installments: 1,
  });

  this.rentalId = rental.id;
  await this.updateRental(this.rentalId, { status: "terminated" });
});

Given("a locação tinha caução de {float}", async function (this: CustomWorld, amount: number) {
  const rental = await this.getRental(this.rentalId!);
  expect(Number(rental.security_deposit)).toBe(amount);
});

Given("que existem locações ativas e encerradas com caução", async function (this: CustomWorld) {
  await this.createRental({
    property_id: this.propertyId,
    tenant_id: this.tenantId,
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    rent_value: 1000,
    security_deposit: 1000,
    status: "active",
  });

  const cancelledProperty = await this.createProperty({
    location_id: this.locationId,
    complement: "Casa 2",
    value: 1000,
  });

  await this.createRental({
    property_id: cancelledProperty.id,
    tenant_id: this.tenantId,
    start_date: "2026-01-01",
    end_date: "2026-06-30",
    rent_value: 1000,
    security_deposit: 1000,
    status: "terminated",
  });
});

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98).
 *
 * Este é o preparo do cenário "KPIs do relatório de cauções", que confere
 * KPIs por VALOR ABSOLUTO ("vejo KPI Cauções Esperados = 1200.00"). Isso só
 * poderia funcionar se o banco não tivesse MAIS NENHUMA locação além das
 * criadas aqui -- o que nunca é verdade em DEV (dezenas de locações de outros
 * cenários/rodadas convivem no mesmo banco). Por isso:
 *
 * 1) Tira uma "foto" dos totais ANTES de criar qualquer coisa. Desde
 *    18/set/2026 essa foto é lida DA TELA (fotografarKpisDaTela, logo
 *    abaixo), não do banco -- ver o comentário lá para o porquê.
 * 2) Guarda os rental_id criados AQUI, para os passos seguintes (que
 *    marcam parcela como paga / atribuem comissão) mexerem SÓ nelas --
 *    antes usavam getAllDepositInstallments(), que pegava parcela de
 *    QUALQUER locação do banco.
 * 3) O passo "Então vejo KPI ..." (mais abaixo) compara o valor da tela
 *    contra FOTO + CONTRIBUIÇÃO ESPERADA, não contra o número fixo do
 *    Gherkin sozinho.
 */
/**
 * Lê os 4 KPIs direto DA TELA do relatório de cauções e devolve os números.
 *
 * ⚠️ Criado em 18/set/2026 (issue #99, CI run #80): a foto anterior vinha do
 * BANCO (`getActiveDepositKpiTotals`, que soma só locações ativas), mas a
 * comparação era feita contra o número da TELA -- e a tela, sem filtro
 * escolhido, mostra mais que só as ativas. Dava diferença de dezenas de
 * milhares de reais (no run #78: foto R$ 244.750,01, tela R$ 330.150,01) e o
 * cenário nunca poderia passar. Comparar tela com tela elimina o problema:
 * o que importa é a VARIAÇÃO que o cenário provoca, medida do mesmo jeito.
 */
async function fotografarKpisDaTela(world: CustomWorld) {
  await world.page.goto("/financial");
  await world.page.waitForLoadState("domcontentloaded");
  await world.page.getByRole("tab", { name: /parcelas de caução|cauções/i }).first().click();
  await expect(
    world.page.locator('[data-testid="kpi-caucoes-esperados"]').first(),
    'o relatório de cauções não carregou para tirar a foto dos KPIs'
  ).toBeVisible({ timeout: 20000 });

  const ler = async (testId: string) => {
    const texto = (await world.page.locator(`[data-testid="${testId}"]`).first().textContent()) ?? "";
    // "R$ 330.150,01" -> 330150.01
    const limpo = texto.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
    const numero = parseFloat(limpo);
    return Number.isFinite(numero) ? numero : 0;
  };

  return {
    esperados: await ler("kpi-caucoes-esperados"),
    recebidos: await ler("kpi-caucoes-recebidos"),
    comissao: await ler("kpi-comissoes-pagas"),
    liquida: await ler("kpi-receita-liquida"),
  };
}

Given("que existem {int} locações com caução", { timeout: 90 * 1000 }, async function (this: CustomWorld, count: number) {
  this.testData.kpiBaseline = await fotografarKpisDaTela(this);

  const rentaisDoCenario: string[] = [];
  for (let i = 0; i < count; i++) {
    const property = await this.createProperty({
      location_id: this.locationId,
      complement: `Casa ${i + 1}`,
      value: 1000,
    });

    const rental = await this.createRental({
      property_id: property.id,
      tenant_id: this.tenantId,
      start_date: "2026-01-01",
      end_date: "2026-12-31",
      rent_value: 1000,
      security_deposit: 400,
      deposit_installments: 1,
    });
    rentaisDoCenario.push(rental.id);
  }
  this.testData.rentaisDoCenarioKpi = rentaisDoCenario;
});

Given("que existem locações com caução", async function (this: CustomWorld) {
  for (let i = 0; i < 2; i++) {
    const property = await this.createProperty({
      location_id: this.locationId,
      complement: `Casa Export ${i + 1}`,
      value: 1000,
    });

    await this.createRental({
      property_id: property.id,
      tenant_id: this.tenantId,
      start_date: "2026-01-01",
      end_date: "2026-12-31",
      rent_value: 1000,
      security_deposit: 400,
      deposit_installments: 1,
    });
  }
});

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98): usava getAllDepositInstallments()
 * -- a tabela inteira, sem filtro -- e marcava como "paid" as N primeiras
 * parcelas que viessem, de QUALQUER locação do banco. Em DEV, isso quase
 * sempre acertava parcelas de OUTRO cenário ou sobra antiga, nunca as das
 * locações que "que existem N locações com caução" acabou de criar. Agora
 * busca só entre os rental_id guardados por aquele passo.
 */
Given("{int} parcelas foram recebidas \\(total R$ {float})", async function (this: CustomWorld, count: number, total: number) {
  const rentaisDoCenario = this.testData.rentaisDoCenarioKpi;
  if (!rentaisDoCenario) {
    throw new Error('Rode "que existem N locações com caução" antes deste passo.');
  }
  const installments = await this.getDepositInstallmentsByRentals(rentaisDoCenario);
  expect(installments.length, "as locações do cenário não têm parcela nenhuma").toBeGreaterThanOrEqual(count);

  for (let i = 0; i < count; i++) {
    await this.updateDepositInstallment(installments[i].id, {
      pix_code: `PIX${i + 1}`,
      status: "paid",
    });
  }
});

Given("{int} parcela está pendente \\(R$ {float})", async function (this: CustomWorld, count: number, amount: number) {
  const rentaisDoCenario = this.testData.rentaisDoCenarioKpi;
  if (!rentaisDoCenario) {
    throw new Error('Rode "que existem N locações com caução" antes deste passo.');
  }
  const installments = await this.getDepositInstallmentsByRentals(rentaisDoCenario);
  const pending = installments.filter((i: any) => i.status === "pending");
  expect(pending.length).toBeGreaterThanOrEqual(count);
});

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98): só guardava o valor numa
 * variável e nunca aplicava comissão em NENHUMA parcela -- o KPI "Comissões
 * Pagas" nunca poderia bater com o valor esperado porque nada tinha sido
 * escrito no banco. Agora distribui a comissão entre as parcelas PENDENTES
 * das locações do cenário (as que "1 parcela está pendente" deixou de fora).
 */
Given("comissão total é R$ {float}", async function (this: CustomWorld, amount: number) {
  const rentaisDoCenario = this.testData.rentaisDoCenarioKpi;
  if (!rentaisDoCenario) {
    throw new Error('Rode "que existem N locações com caução" antes deste passo.');
  }
  const installments = await this.getDepositInstallmentsByRentals(rentaisDoCenario);
  const pendentes = installments.filter((i: any) => i.status === "pending");
  expect(pendentes.length, "não há parcela pendente para aplicar a comissão").toBeGreaterThan(0);

  // Toda a comissão na primeira parcela pendente (o KPI só soma o total, não
  // importa como está distribuído entre as parcelas).
  await this.updateDepositInstallment(pendentes[0].id, { internal_commission: amount });
  this.totalCommission = amount;
});

Given("a locação tem comissão parceiro {float}", async function (this: CustomWorld, amount: number) {
  const installments = this.testData.depositInstallments;
  for (const installment of installments) {
    await this.updateDepositInstallment(installment.id, { partner_commission: amount });
  }
  this.testData.depositInstallments = await this.getDepositInstallments(this.rentalId!);
});

Given("a locação tem comissão interno {float}", async function (this: CustomWorld, amount: number) {
  const installments = this.testData.depositInstallments;
  for (const installment of installments) {
    await this.updateDepositInstallment(installment.id, { internal_commission: amount });
  }
  this.testData.depositInstallments = await this.getDepositInstallments(this.rentalId!);
});

Given("a parcela {int} foi recebida \\(tem pix_code)", async function (this: CustomWorld, number: number) {
  const installments = this.testData.depositInstallments;
  await this.updateDepositInstallment(installments[number - 1].id, {
    pix_code: "00020126580014br.gov.bcb.pix",
    status: "paid",
  });
  this.testData.depositInstallments = await this.getDepositInstallments(this.rentalId!);
});

Given("as parcelas {int} e {int} estão pendentes", async function (this: CustomWorld, n1: number, n2: number) {
  const installments = this.testData.depositInstallments;
  expect(installments[n1 - 1].status).toBe("pending");
  expect(installments[n2 - 1].status).toBe("pending");
});

When("crio uma locação com:", async function (this: CustomWorld, dataTable: any) {
  const data = dataTable.rowsHash();

  const toISO = (br?: string) => (br ? br.split("/").reverse().join("-") : undefined);

  const rental = await this.createRental({
    property_id: this.propertyId,
    tenant_id: this.tenantId,
    start_date: toISO(data.data_início) || "2026-01-01",
    end_date: toISO(data.data_fim) || "2026-12-31",
    rent_value: parseFloat(data.aluguel),
    security_deposit: parseFloat(data.caução),
    deposit_installments: parseInt(data.parcelas_caução, 10),
    deposit_payment_date: toISO(data.data_início),
    deposit_installment2_payment_date: toISO(data.data_venc_2),
    deposit_installment3_payment_date: toISO(data.data_venc_3),
  });

  this.rentalId = rental.id;
  this.testData.depositInstallments = await this.getDepositInstallments(this.rentalId);
});

// ==========================================================================
// issue #33 -- mesma causa raiz do travamento já corrigida em Locação
// (commits b6011d5e e f0a1490d) e guardada por um cenário equivalente no
// cadastro de Inquilino (ver "A tela continua respondendo depois de fechar
// a mensagem de sucesso" em 6-inquilinos-crud.feature). O
// DepositPaymentDialog (Registrar Recebimento de Caução) tinha o mesmo
// padrão: fechar o diálogo de pagamento no mesmo instante em que o aviso de
// sucesso termina de fechar confunde o Radix e trava a página (precisa F5).
// Corrigido junto com a issue -- este passo abre o diálogo de verdade pela
// tela (os outros passos deste arquivo registram o pagamento direto no
// banco, então não passavam por aqui) para o cenário de smoke conseguir
// pegar essa classe de bug se ela voltar.
// ==========================================================================

When("abro o recebimento pendente da parcela {int} de caução", async function (this: CustomWorld, numero: number) {
  const installment = this.testData.depositInstallments?.[numero - 1];
  if (!installment) {
    throw new Error(`parcela ${numero} de caução não foi encontrada no preparo do cenário`);
  }

  // ⚠️ CI run #112 (28/out/2026): "existe um inquilino {string}" (usado no
  // Contexto desta feature, ver rentals.steps.ts) só grava
  // this.testData.tenant.name -- NÃO grava this.tenantName, que é de quem
  // abrirRecebimentosDoInquilino() depende (ver termination.steps.ts).
  // Outro passo com texto quase igual ("que existe um inquilino {string}
  // sem dados opcionais", em common.steps.ts) grava os dois campos; esta
  // feature usa o que só grava um. Preenchendo aqui em vez de mexer no
  // passo compartilhado, que outros cenários já usam do jeito que está.
  if (!this.tenantName) {
    this.tenantName = this.testData.tenant?.name;
  }
  if (!this.tenantName) {
    throw new Error(
      "não sei o nome do inquilino deste cenário (nem this.tenantName nem this.testData.tenant.name foram preenchidos no preparo)"
    );
  }

  await abrirRecebimentosDoInquilino(this, installment);

  const linha = this.page
    .locator("tbody tr")
    .filter({ hasText: this.tenantName! })
    .filter({ hasText: /caução/i })
    .first();

  await expect(
    linha,
    `não achei na tela a parcela de caução pendente de ${this.tenantName}`
  ).toBeVisible({ timeout: 15000 });

  await linha.click();

  await expect(
    this.page.getByText("Registrar Recebimento de Caução"),
    "o diálogo de recebimento de caução não abriu"
  ).toBeVisible({ timeout: 15000 });
});

When("preencho a data do recebimento com hoje", async function (this: CustomWorld) {
  const hoje = new Date().toISOString().slice(0, 10);
  await this.page.locator("#paymentDate").fill(hoje);
});

When("marco a parcela {int} como recebida:", async function (this: CustomWorld, number: number, dataTable: any) {
  const data = dataTable.rowsHash();
  const installments = this.testData.depositInstallments;

  await this.updateDepositInstallment(installments[number - 1].id, {
    pix_code: data.pix_code,
    payment_date: data.data_pagamento.split("/").reverse().join("-"),
    status: "paid",
  });

  this.testData.depositInstallments = await this.getDepositInstallments(this.rentalId!);
});

// ⚠️ Corrigido em 17/set/2026 (issue #99, CI run #79): depois de clicar na
// aba, o passo esperava 500ms fixos e seguia. O relatório do Financeiro
// carrega os dados por busca no banco -- no CI, meio segundo não basta.
// Espera o CONTEÚDO aparecer, não um tempo fixo.
//
// ⚠️ 2ª correção em 18/set/2026 (CI run #80): a 1ª versão desta espera
// aguardava "#financial-export-button" -- e esse botão NÃO existe na aba de
// Cauções (ele pertence a outra aba do Financeiro). Resultado: derrubei de
// uma vez os 10 cenários deste arquivo, que antes passavam. Erro meu, achado
// no log real. Agora a espera é pelo KPI "Cauções Esperados", que o próprio
// log do CI mostra existir nesta tela (data-testid="kpi-caucoes-esperados").
When("acesso o relatório financeiro de cauções", { timeout: 40 * 1000 }, async function (this: CustomWorld) {
  await this.page.goto("/financial");
  await this.page.waitForLoadState("domcontentloaded");
  await this.page.getByRole("tab", { name: /parcelas de caução|cauções/i }).first().click();

  await expect(
    this.page.locator('[data-testid="kpi-caucoes-esperados"]').first(),
    'o relatório de cauções não terminou de carregar (o KPI "Cauções Esperados" nunca apareceu)'
  ).toBeVisible({ timeout: 20000 });
});

/**
 * Fotografa os números da tela ANTES de mexer neles (issue #76).
 *
 * "os KPIs são recalculados" e "o total de cauções é recalculado" não têm como
 * conferir um valor absoluto: o relatório mostra as cauções de TODAS as
 * locações do banco, não só as do cenário. O que dá para exigir com segurança
 * é que o número tenha MUDADO depois da edição -- e isso só funciona se
 * guardarmos o valor anterior aqui, antes do clique.
 */
async function fotografarNumerosDaTela(world: CustomWorld) {
  const ler = async (testId: string) => {
    const el = world.page.locator(`[data-testid="${testId}"]`).first();
    return (await el.textContent().catch(() => null))?.trim() ?? null;
  };

  world.testData.numerosAntes = {
    esperados: await ler("kpi-caucoes-esperados"),
    recebidos: await ler("kpi-caucoes-recebidos"),
    comissoes: await ler("kpi-comissoes-pagas"),
    liquida: await ler("kpi-receita-liquida"),
    linhaTotal: await ler("deposits-total-row"),
  };
}

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98 -- regressão do meu próprio commit
 * c0982688/4bee941f): os ganchos `edit-amount-N`/`edit-returned-deposit`/etc.
 * não são únicos na tela -- o banco de DEV tem mais de 100 locações de teste
 * acumuladas (issue #89), e TODAS têm uma "parcela 1". `.first()` ou o
 * seletor puro pegava a linha de QUALQUER locação, não a do cenário --
 * corrompendo silenciosamente valores de outras locações.
 *
 * Correção: toda ação de edição agora parte da LINHA da locação do próprio
 * cenário (`tr[data-rental="${this.rentalId}"]`), usando os atributos
 * data-rental/data-installment que a tabela já expõe.
 */
function linhaDaLocacaoDoCenario(world: CustomWorld) {
  if (!world.rentalId) {
    throw new Error(
      'Nenhuma locação foi criada neste cenário (this.rentalId vazio) -- ' +
        'o passo "Dado que existe uma locação..." precisa rodar antes deste.'
    );
  }
  return world.page.locator(`tr[data-rental="${world.rentalId}"]`);
}

When("clico para editar comissão parceiro", async function (this: CustomWorld) {
  await fotografarNumerosDaTela(this);
  await linhaDaLocacaoDoCenario(this).locator('[data-testid="edit-partner-commission"]').first().click();
});

When("clico para editar comissão interno", async function (this: CustomWorld) {
  await fotografarNumerosDaTela(this);
  await linhaDaLocacaoDoCenario(this).locator('[data-testid="edit-internal-commission"]').first().click();
});

When("clico para editar valor da parcela {int}", async function (this: CustomWorld, number: number) {
  await fotografarNumerosDaTela(this);
  await linhaDaLocacaoDoCenario(this).locator(`[data-testid="edit-amount-${number}"]`).click();
});

When("clico para editar valor devolvido", async function (this: CustomWorld) {
  await linhaDaLocacaoDoCenario(this).locator('[data-testid="edit-returned-deposit"]').click();
});

/**
 * ⚠️ Corrigido em 12/set/2026 (issue #99, cluster "bug no teste").
 *
 * Este campo tem máscara de dinheiro que trata os dígitos digitados como
 * CENTAVOS (formatCurrencyInput, em src/lib/masks.ts:
 * `parseFloat(numeros) / 100`) -- é o mesmo tipo de máscara usada em vários
 * campos de valor do sistema. `.fill("360")` virava R$ 3,60 (360 centavos),
 * não R$ 360,00 -- por isso as asserções batiam sempre 100x menor que o
 * esperado (ex.: "Expected: 360, Received: 3.6"). Precisa mandar o valor em
 * centavos: 360.00 -> "36000".
 *
 * ⚠️ 2º ajuste em 13/set/2026 (issue #99): esse fix sozinho NÃO resolveu --
 * confirmado no CI (run 34766136643), o resultado mudou de "3.6" para "0",
 * ou seja, o valor salvo no banco continua errado. Causa exata ainda não
 * confirmada (não vou arriscar mais um palpite às cegas outra vez), mas
 * duas coisas SUSPEITAS foram corrigidas agora, que já valem por si:
 *
 * 1) `input[type="text"]:visible` procurava em TODA a página, sem
 *    escopo -- o mesmo tipo de bug de seletor ambíguo já documentado (e já
 *    corrigido) em outros passos deste arquivo (ver `linhaDaLocacaoDoCenario`
 *    acima). Escopado agora pela linha da locação do cenário.
 * 2) Faltava conferir, logo depois de digitar, se o campo realmente ficou
 *    com o valor certo ANTES de mandar salvar -- sem isso, se a digitação
 *    caiu no campo errado, o erro só aparecia (confuso) no passo de
 *    conferência final, longe da causa. Agora, se a digitação não "pegar",
 *    o teste já falha aqui, apontando exatamente para a causa raiz real do
 *    "salva 0" na próxima rodada do CI.
 */
When("altero o valor para {float}", async function (this: CustomWorld, value: number) {
  const centavos = Math.round(value * 100).toString();
  const input = linhaDaLocacaoDoCenario(this).locator('input[type="text"]:visible').first();
  await input.fill(centavos);

  const esperado = value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  await expect(
    input,
    `depois de digitar "${centavos}", o campo deveria mostrar "R$ ${esperado}" -- se não mostra, a digitação caiu no campo errado`
  ).toHaveValue(new RegExp(esperado.replace(".", "\\.")));
});

When("salvo a alteração", async function (this: CustomWorld) {
  await this.page.keyboard.press("Enter");
  await this.page.waitForTimeout(500);
});

When("seleciono filtro {string}", async function (this: CustomWorld, filter: string) {
  const select = this.page.locator('[data-testid="status-filter"], [id*="status-filter"]').first();
  await select.click();
  await this.page.getByRole("option", { name: new RegExp(filter, "i") }).click();
  await this.page.waitForTimeout(500);
});

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98).
 *
 * "clico novamente" procurava `th.sorted, [aria-sort]` -- nenhuma das duas
 * coisas existe na tela (a coluna ordenada não recebe classe nem atributo
 * nenhum, só o ÍCONE de seta muda dentro do cabeçalho). O seletor nunca
 * encontrava nada e o passo estourava os 20s de timeout.
 *
 * Correção: "clico para ordenar por X" guarda o cabeçalho clicado; "clico
 * novamente" reusa o MESMO cabeçalho, em vez de adivinhar um seletor novo.
 * Clica no botão de dentro do cabeçalho (não no <th> inteiro) -- o alvo real
 * do onClick de ordenação.
 */
When("clico para ordenar por {string}", async function (this: CustomWorld, column: string) {
  const cabecalho = this.page.getByRole("columnheader", { name: new RegExp(column, "i") });
  this.testData.colunaOrdenada = cabecalho;
  await cabecalho.getByRole("button").click();
});

When("clico novamente", async function (this: CustomWorld) {
  const cabecalho = this.testData.colunaOrdenada;
  if (!cabecalho) {
    throw new Error('Nenhuma coluna foi ordenada ainda -- rode "clico para ordenar por ..." antes deste passo.');
  }
  await cabecalho.getByRole("button").click();
});

Then("o sistema cria {int} parcela\\(s) de caução", async function (this: CustomWorld, count: number) {
  expect(this.testData.depositInstallments.length).toBe(count);
});

Then("o sistema cria {int} parcela de caução", async function (this: CustomWorld, count: number) {
  expect(this.testData.depositInstallments.length).toBe(count);
});

Then("o sistema cria {int} parcelas de caução", async function (this: CustomWorld, count: number) {
  expect(this.testData.depositInstallments.length).toBe(count);
});

/**
 * ⚠️ Corrigido em 14/set/2026 (issue #99): este passo é reusado tanto logo
 * após CRIAR a locação (onde `this.testData.depositInstallments` já está
 * fresco) quanto no cenário "Editar valor da parcela inline" -- que EDITA
 * o valor pela tela DEPOIS que essa lista já tinha sido guardada. Como
 * nada recarregava a lista após "salvo a alteração", o passo comparava
 * contra o valor ANTIGO (o de antes da edição), nunca contra o que foi
 * de fato salvo -- o cenário não tinha como passar. Agora busca sempre o
 * valor atual do banco.
 */
Then("a parcela {int} tem valor {float}", async function (this: CustomWorld, number: number, value: number) {
  const installments = await this.getDepositInstallments(this.rentalId!);
  expect(Number(installments[number - 1].amount)).toBeCloseTo(value, 2);
});

Then("a parcela {int} tem vencimento {string}", async function (this: CustomWorld, number: number, date: string) {
  const expectedDate = date.split("/").reverse().join("-");
  expect(this.testData.depositInstallments[number - 1].due_date).toBe(expectedDate);
});

Then("a parcela {int} tem status {string}", async function (this: CustomWorld, number: number, status: string) {
  expect(this.testData.depositInstallments[number - 1].status).toBe(status);
});

Then("a parcela {int} tem pix_code preenchido", async function (this: CustomWorld, number: number) {
  expect(this.testData.depositInstallments[number - 1].pix_code).toBeTruthy();
});

Then("a linha da parcela {int} fica verde na tabela", async function (this: CustomWorld, number: number) {
  const parcela = this.testData.depositInstallments[number - 1];

  // Até aqui o cenário só mexeu no banco: a tela ainda não foi aberta. A tabela
  // de cauções fica em Financeiro > aba "Cauções".
  await this.page.goto("/financial");
  await this.page.waitForLoadState("domcontentloaded");
  await this.page.locator("#financial-tab-deposits").click();
  await expect(
    this.page.getByRole("columnheader").first(),
    'a tabela da aba "Cauções" não apareceu'
  ).toBeVisible({ timeout: 20000 });

  // O verde fica em cada célula (bg-green-50 quando a parcela tem código PIX),
  // não na linha inteira. A linha é achada pelo código PIX, que é único.
  const linha = this.page
    .locator("tbody tr")
    .filter({ hasText: parcela.pix_code })
    .first();
  await expect(
    linha,
    `não achei na tabela de cauções a parcela ${number} (PIX ${parcela.pix_code})`
  ).toBeVisible({ timeout: 15000 });
  await expect(linha.locator("td.bg-green-50").first()).toBeVisible();
});

Then("todas as parcelas mostram comissão parceiro {float}", async function (this: CustomWorld, amount: number) {
  const installments = await this.getDepositInstallments(this.rentalId!);
  for (const installment of installments) {
    expect(Number(installment.partner_commission)).toBe(amount);
  }
});

Then("todas as parcelas mostram comissão interno {float}", async function (this: CustomWorld, amount: number) {
  const installments = await this.getDepositInstallments(this.rentalId!);
  for (const installment of installments) {
    expect(Number(installment.internal_commission)).toBe(amount);
  }
});

/**
 * ⚠️ Consertado em 10/set/2026 (issue #76 -- falsos positivos).
 *
 * Os dois passos abaixo eram só um `waitForTimeout(500)`: passavam SEMPRE,
 * mesmo que a tela não recalculasse nada. Agora exigem que o número tenha de
 * fato mudado em relação à foto tirada antes da edição
 * (ver fotografarNumerosDaTela).
 */
Then("os KPIs são recalculados", async function (this: CustomWorld) {
  const antes = this.testData.numerosAntes;
  if (!antes) {
    throw new Error(
      'Nenhuma foto dos KPIs foi tirada antes da edição -- o passo "clico para editar ..." precisa rodar antes deste.'
    );
  }

  // "Comissões Pagas" e "Receita Líquida" são os dois KPIs que dependem das
  // comissões; alterar uma comissão TEM que mexer nos dois.
  await expect(
    this.page.locator('[data-testid="kpi-comissoes-pagas"]'),
    `o KPI "Comissões Pagas" continuou em ${antes.comissoes} depois de salvar a comissão -- a tela não recalculou`
  ).not.toHaveText(antes.comissoes ?? "", { timeout: 10000 });

  await expect(
    this.page.locator('[data-testid="kpi-receita-liquida"]'),
    `o KPI "Receita Líquida" continuou em ${antes.liquida} -- ele desconta as comissões, então tinha que mudar junto`
  ).not.toHaveText(antes.liquida ?? "", { timeout: 10000 });
});

Then("o total de cauções é recalculado", async function (this: CustomWorld) {
  const antes = this.testData.numerosAntes;
  if (!antes) {
    throw new Error(
      'Nenhuma foto dos totais foi tirada antes da edição -- o passo "clico para editar valor da parcela N" precisa rodar antes deste.'
    );
  }

  // O KPI "Cauções Esperados" é a soma do valor de todas as parcelas visíveis;
  // mudar o valor de uma parcela obriga ele a mudar.
  await expect(
    this.page.locator('[data-testid="kpi-caucoes-esperados"]'),
    `o KPI "Cauções Esperados" continuou em ${antes.esperados} depois de mudar o valor da parcela -- a soma não foi refeita`
  ).not.toHaveText(antes.esperados ?? "", { timeout: 10000 });

  // E a linha de TOTAL do rodapé da tabela tem que acompanhar.
  await expect(
    this.page.locator('[data-testid="deposits-total-row"]'),
    "a linha de TOTAL do rodapé da tabela não mudou depois da edição"
  ).not.toHaveText(antes.linhaTotal ?? "", { timeout: 10000 });
});

Then("o valor devolvido é {float}", async function (this: CustomWorld, amount: number) {
  const rental = await this.getRental(this.rentalId!);
  expect(Number(rental.returned_deposit_amount)).toBe(amount);
});

/**
 * ⚠️ Corrigido em 14/set/2026 (issue #99): `[data-testid="returned-deposit-
 * amount"]` nunca existiu na tela -- o único gancho real dessa célula é
 * `edit-returned-deposit` (DepositInstallmentsTable.tsx), e a cor vermelha
 * é aplicada no <td> pai (`text-red-600`), não num elemento próprio. O
 * passo procurava um elemento fantasma e o Playwright ficava girando até
 * estourar o timeout. Agora escopa pela linha da locação do cenário e
 * confere a classe no <td> ancestral do gancho real.
 */
Then("o valor aparece em vermelho", async function (this: CustomWorld) {
  const gancho = linhaDaLocacaoDoCenario(this).locator('[data-testid="edit-returned-deposit"]').first();
  const celula = gancho.locator("xpath=ancestor::td[1]");
  await expect(
    celula,
    'a célula "Valor Devolvido" da locação do cenário não está com a cor vermelha esperada'
  ).toHaveClass(/text-red-600/);
});

Then("vejo apenas parcelas de locações ativas", async function (this: CustomWorld) {
  const rows = await this.page.locator('tr[data-rental-status="active"]').count();
  expect(rows).toBeGreaterThan(0);

  // #174: em "Ativas" só pode haver locação encerrada se a rescisão dela estiver em aberto -- e aí
  // ela vem marcada "Encerrada · rescisão em aberto". As do cenário não têm rescisão.
  const inactiveRows = await this.page
    .locator('tr[data-rental-status="ended"][data-rescisao-aberta="false"], tr[data-rental-status="terminated"][data-rescisao-aberta="false"]')
    .count();
  expect(inactiveRows, 'locação encerrada SEM rescisão em aberto apareceu em "Ativas" (#174)').toBe(0);
});

Then("não vejo a coluna {string}", async function (this: CustomWorld, columnName: string) {
  const column = this.page.getByRole("columnheader", { name: new RegExp(columnName, "i") });
  await expect(column).not.toBeVisible();
});

Then("vejo apenas parcelas de locações encerradas", async function (this: CustomWorld) {
  // #174: "encerrada" = qualquer status diferente de "active" ("ended" ou o antigo "terminated").
  const rows = await this.page.locator('tr[data-rental-status="ended"], tr[data-rental-status="terminated"]').count();
  expect(rows).toBeGreaterThan(0);

  const activeRows = await this.page.locator('tr[data-rental-status="active"]').count();
  expect(activeRows).toBe(0);
});

Then("vejo a coluna {string}", async function (this: CustomWorld, columnName: string) {
  const column = this.page.getByRole("columnheader", { name: new RegExp(columnName, "i") });
  await expect(column).toBeVisible();
});

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98).
 *
 * Comparava o KPI direto contra o número do Gherkin ("= 1200.00"), que só
 * poderia bater se o banco não tivesse NENHUMA outra locação -- nunca é o
 * caso em DEV. Agora soma a FOTO tirada antes de criar a massa do cenário
 * (kpiBaseline, ver "que existem N locações com caução") com a contribuição
 * que o Gherkin diz que o cenário adiciona, e compara com isso.
 *
 * Sem foto guardada (outro uso futuro desta step), cai no comportamento
 * antigo -- compara direto.
 */
const CHAVE_KPI_PARA_BASELINE: Record<string, keyof { esperados: number; recebidos: number; comissao: number; liquida: number }> = {
  "caucoes-esperados": "esperados",
  "caucoes-recebidos": "recebidos",
  "comissoes-pagas": "comissao",
  "receita-liquida": "liquida",
};

Then("vejo KPI {string} = {float}", async function (this: CustomWorld, kpiName: string, value: number) {
  const testId = `kpi-${kpiName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "-")}`;
  const kpi = this.page.locator(`[data-testid="${testId}"]`);

  const baseline = this.testData.kpiBaseline;
  const chave = CHAVE_KPI_PARA_BASELINE[testId.replace("kpi-", "")];
  const alvo = baseline && chave ? baseline[chave] + value : value;

  // ⚠️ Corrigido em 18/set/2026 (issue #99, CI run #82): a comparação usava
  // `alvo.toFixed(2)` -- ou seja, procurava o texto "339150.01" dentro de uma
  // tela que escreve "R$ 339.150,01". Formato brasileiro: ponto separa
  // milhar e vírgula separa centavos. Com qualquer valor acima de mil, esse
  // passo NUNCA poderia passar, mesmo com a conta certíssima. No run #82 o
  // sistema mostrou exatamente o valor esperado e o teste reprovou só pelo
  // formato. Agora compara no formato que a tela usa.
  const alvoFormatado = alvo.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  await expect(
    kpi,
    `o KPI "${kpiName}" deveria mostrar R$ ${alvoFormatado} (base R$ ${(baseline?.[chave] ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} + cenário R$ ${value.toFixed(2)})`
  ).toContainText(alvoFormatado, { timeout: 10000 });
});

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98): `[data-testid="commission-cell"]`
 * nunca existiu na tela -- o passo esperava 20s por um elemento fantasma.
 * Agora usa a MESMA linha da locação do cenário e olha o rowSpan real da
 * célula "Valor Parceiro" (a que de fato mescla por locação).
 */
Then("vejo as comissões mescladas \\(rowspan) nas {int} parcelas", async function (this: CustomWorld, count: number) {
  const commissionCell = linhaDaLocacaoDoCenario(this).locator('[data-testid="edit-partner-commission"]').first();
  const rowspan = await commissionCell.locator("xpath=ancestor::td[1]").getAttribute("rowspan");
  expect(parseInt(rowspan || "0", 10)).toBe(count);
});

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98): `[data-testid="total-commissions"]`
 * também nunca existiu -- não há, hoje, uma célula única somando comissão
 * parceiro + interno na tela. Em vez de inventar um elemento novo na
 * interface só para o teste, o passo soma as duas parcelas mescladas que
 * JÁ aparecem na linha da locação (Valor Parceiro + Valor Corretor).
 */
Then("o valor total de comissões é {float}", async function (this: CustomWorld, amount: number) {
  const installments = await this.getDepositInstallments(this.rentalId!);
  expect(installments.length, "a locação do cenário não tem parcela nenhuma").toBeGreaterThan(0);
  const total = Number(installments[0].partner_commission || 0) + Number(installments[0].internal_commission || 0);
  expect(total).toBeCloseTo(amount, 2);
});

/**
 * ⚠️ Corrigido em 10/set/2026 (issue #98 -- duplo defeito):
 * 1) A cor fica na CÉLULA (bg-green-50/bg-red-50), não na linha <tr> --
 *    o <tr> nunca teve essa classe, então o passo nunca poderia passar de
 *    verdade.
 * 2) `tr[data-installment="N"]` sem escopo de locação casava com a parcela N
 *    de QUALQUER locação do banco (mais de 100 hoje) -- ambíguo.
 * Agora escopa pela locação do cenário e confere a célula "Parcela", que é
 * a que carrega a cor.
 */
/**
 * ⚠️ Corrigido em 14/set/2026 (issue #99): `row.locator("td").first()`
 * pegava a célula ERRADA sempre que a parcela era a 1ª linha do grupo da
 * locação (rowSpan) -- nesse caso a 1ª <td> de verdade renderizada é
 * "Local" (mesclada, sem cor nenhuma), porque as colunas mescladas
 * (Local/Complemento/Inquilino/Valor Aluguel/.../Valor Corretor) só
 * aparecem no `<tr>` da 1ª parcela do grupo, ANTES das colunas coloridas
 * (Parcela/Status/Data Vencimento/Data Pagamento/Valor/PIX). Para a
 * parcela 1 (sempre a 1ª linha do grupo) o `.first()` nunca podia bater
 * com `bg-green-50`/`bg-red-50` -- só funcionava, por coincidência, nas
 * parcelas 2/3 (onde as colunas mescladas não se repetem e a 1ª <td> real
 * já é "Parcela", que É colorida). Corrigido para procurar qualquer
 * célula colorida dentro da linha, em vez de confiar na posição.
 */
Then("a linha da parcela {int} tem fundo verde", async function (this: CustomWorld, number: number) {
  const row = this.page.locator(
    `tr[data-rental="${this.rentalId}"][data-installment="${number}"]`
  );
  const celulasVerdes = row.locator("td.bg-green-50");
  await expect(
    celulasVerdes.first(),
    `a parcela ${number} da locação do cenário não está com fundo verde -- deveria ter pix_code preenchido`
  ).toBeVisible();
  expect(await celulasVerdes.count(), `esperava várias colunas coloridas de verde na parcela ${number}, achei só ${await celulasVerdes.count()}`).toBeGreaterThan(0);
});

Then("as linhas das parcelas {int} e {int} têm fundo vermelho", async function (this: CustomWorld, n1: number, n2: number) {
  const row1 = this.page.locator(`tr[data-rental="${this.rentalId}"][data-installment="${n1}"]`);
  const row2 = this.page.locator(`tr[data-rental="${this.rentalId}"][data-installment="${n2}"]`);

  await expect(row1.locator("td.bg-red-50").first(), `a parcela ${n1} deveria estar com fundo vermelho (pendente)`).toBeVisible();
  await expect(row2.locator("td.bg-red-50").first(), `a parcela ${n2} deveria estar com fundo vermelho (pendente)`).toBeVisible();
});

/**
 * ⚠️ Consertado em 10/set/2026 (issue #98 -- falso positivo).
 *
 * `[cells] === [cells].sort()` é verdade também quando `cells` está VAZIO --
 * e o gancho `location-name` nunca existiu na tela, então SEMPRE vinha vazio.
 * O cenário passava mesmo que a ordenação estivesse quebrada. Duas correções:
 * (1) o gancho agora existe de verdade na tabela; (2) o passo exige pelo
 * menos 2 linhas para a comparação significar alguma coisa.
 */
Then("as locações são ordenadas alfabeticamente", async function (this: CustomWorld) {
  const cells = await this.page.locator('td[data-testid="location-name"]').allTextContents();
  expect(cells.length, "não há linhas suficientes na tabela para provar que a ordenação funciona").toBeGreaterThan(1);
  const sorted = [...cells].sort((a, b) => a.localeCompare(b, "pt-BR"));
  expect(cells).toEqual(sorted);
});

Then("a ordem é invertida", async function (this: CustomWorld) {
  const cells = await this.page.locator('td[data-testid="location-name"]').allTextContents();
  expect(cells.length, "não há linhas suficientes na tabela para provar que a ordenação inverteu").toBeGreaterThan(1);
  const sorted = [...cells].sort((a, b) => a.localeCompare(b, "pt-BR")).reverse();
  expect(cells).toEqual(sorted);
});

Then("um arquivo XLSX é baixado", async function (this: CustomWorld) {
  const download = await this.page.waitForEvent("download");
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);

  // Guarda o arquivo em disco para os dois passos seguintes conseguirem ABRIR
  // a planilha (issue #76): antes eles não conferiam nada.
  const destino = path.join(
    os.tmpdir(),
    `e2e-caucoes-${Date.now()}-${download.suggestedFilename()}`
  );
  await download.saveAs(destino);
  this.testData.xlsxBaixado = destino;
});

/** Abre a planilha baixada e devolve as linhas como objetos. */
function lerPlanilhaBaixada(world: CustomWorld): Record<string, unknown>[] {
  const caminho = world.testData.xlsxBaixado;
  if (!caminho) {
    throw new Error('Nenhuma planilha foi guardada -- o passo "um arquivo XLSX é baixado" precisa rodar antes deste.');
  }
  const wb = XLSX.readFile(caminho);
  const aba = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(aba, { defval: "" });
}

Then("o arquivo contém todas as parcelas visíveis", async function (this: CustomWorld) {
  const linhas = lerPlanilhaBaixada(this);
  // A última linha é o TOTAL (ver o passo seguinte); as demais são parcelas.
  const parcelas = linhas.filter((l) => String(l["Local"]).trim() !== "TOTAL");

  const naTela = await this.page.locator("tbody tr[data-installment]").count();
  const visiveisNaTela = naTela > 0
    ? naTela
    // Fallback: a tabela agrupa por locação; se o atributo não existir, conta
    // as linhas que não são a de TOTAL.
    : (await this.page.locator("tbody tr").count()) - 1;

  expect(
    parcelas.length,
    `a planilha veio com ${parcelas.length} parcela(s), mas a tela mostrava ${visiveisNaTela}. ` +
      "Isso costuma significar que a exportação ignorou o filtro da tela."
  ).toBe(visiveisNaTela);

  // E cada parcela exportada precisa ter os campos que dão sentido à planilha.
  for (const linha of parcelas) {
    expect(String(linha["Parcela"])).toMatch(/^\d+\/\d+$/);
    expect(linha["Inquilino"]).toBeTruthy();
  }
});

Then("o arquivo contém a linha de totais", async function (this: CustomWorld) {
  const linhas = lerPlanilhaBaixada(this);
  const total = linhas[linhas.length - 1];

  expect(
    String(total?.["Local"]).trim(),
    "a última linha da planilha não é a linha de TOTAL"
  ).toBe("TOTAL");

  // O total do valor das parcelas tem que bater com a soma das linhas acima.
  const parcelas = linhas.slice(0, -1);
  const somaEsperada = parcelas.reduce((soma, l) => soma + Number(l["Valor Parcela"] || 0), 0);
  expect(
    Number(total["Valor Parcela"]),
    "o TOTAL da coluna 'Valor Parcela' não bate com a soma das parcelas da própria planilha"
  ).toBeCloseTo(somaEsperada, 2);
});


// Issue #174: locação encerrada com Recebimento de Rescisão em aberto.
Given("que existe uma locação encerrada com o Recebimento de Rescisão em aberto", async function (this: CustomWorld) {
  const rental = await this.createRental({
    property_id: this.propertyId,
    tenant_id: this.tenantId,
    start_date: "2026-01-01",
    end_date: "2026-11-30",
    rent_value: 1000,
    security_deposit: 1000,
    deposit_installments: 1,
  });
  this.rentalId = rental.id;
  await this.updateRental(rental.id, { status: "ended" });

  const { supabaseAdmin } = await import("../helpers/database.helper");
  const { error } = await supabaseAdmin.from("payments").insert({
    rental_id: rental.id,
    due_date: "2026-11-30",
    reference_month: 11,
    reference_year: 2026,
    expected_amount: -1000,
    paid_amount: 0,
    status: "pending",
    payment_kind: "termination",
    termination_corrected_deposit: -1000,
    termination_additional_expenses: 0,
    termination_discount: 0,
    breakdown: [{ description: "Caução Corrigido p/ Devolução", amount: 1000, type: "deduction" }],
  });
  if (error) throw error;
});

Then("vejo a locação encerrada do cenário na aba Cauções", async function (this: CustomWorld) {
  await expect(
    this.page.locator(`tr[data-rental="${this.rentalId}"]`).first(),
    'a locação encerrada não aparece no filtro "Encerradas" da aba Cauções (#174)'
  ).toBeVisible({ timeout: 15000 });
});

Then("vejo a locação encerrada do cenário na aba Cauções marcada {string}", async function (this: CustomWorld, etiqueta: string) {
  const linha = this.page.locator(`tr[data-rental="${this.rentalId}"]`).first();
  await expect(linha, 'a locação encerrada com rescisão em aberto sumiu do filtro "Ativas" (#79)').toBeVisible({ timeout: 15000 });
  await expect(linha.getByTestId("badge-locacao-encerrada")).toHaveText(etiqueta);
});

/* ------------------------------------------------------------------ */
/* #185 (10/dez/2026): Valor Devolvido, Data pagamento e PIX pagamento  */
/* no canto direito da tabela de cauções.                               */
/* ------------------------------------------------------------------ */

Then(
  "as últimas colunas da tabela de cauções são {string}, {string} e {string}",
  async function (this: CustomWorld, c1: string, c2: string, c3: string) {
    const cabecalhos = this.page.locator("table thead th");
    await expect(cabecalhos.last()).toBeVisible({ timeout: 15000 });
    const textos = (await cabecalhos.allTextContents()).map((t) => t.trim());
    expect(textos.slice(-3), `colunas da tabela: ${textos.join(" | ")}`).toEqual([c1, c2, c3]);
  }
);

When("informo a data de pagamento da devolução {string}", async function (this: CustomWorld, dataISO: string) {
  const linha = linhaDaLocacaoDoCenario(this);
  await linha.locator('[data-testid="edit-returned-deposit-date"]').click();
  const campo = linha.locator('[data-testid="input-returned-deposit-date"]');
  await campo.fill(dataISO);
  await campo.press("Enter");
  await expect(campo).toHaveCount(0, { timeout: 10000 });
});

When("informo o PIX de pagamento da devolução {string}", async function (this: CustomWorld, pix: string) {
  const linha = linhaDaLocacaoDoCenario(this);
  await linha.locator('[data-testid="edit-returned-deposit-pix"]').click();
  const campo = linha.locator('[data-testid="input-returned-deposit-pix"]');
  await campo.fill(pix);
  await campo.press("Enter");
  await expect(campo).toHaveCount(0, { timeout: 10000 });
});

Then(
  "a locação guarda a devolução paga em {string} pelo PIX {string}",
  async function (this: CustomWorld, dataISO: string, pix: string) {
    await expect
      .poll(async () => {
        const r = await this.getRental(this.rentalId!);
        return `${r.returned_deposit_payment_date} | ${r.returned_deposit_pix_code}`;
      }, { timeout: 10000 })
      .toBe(`${dataISO} | ${pix}`);
  }
);

Then(
  "depois de recarregar a aba Cauções a linha da locação mostra {string} e {string}",
  async function (this: CustomWorld, dataTela: string, pix: string) {
    // Abre a tela do zero (aba e filtro voltam ao padrão "Ativas").
    await this.page.goto("/financial");
    await this.page.waitForLoadState("domcontentloaded");
    await this.page.getByRole("tab", { name: /parcelas de caução|cauções/i }).first().click();
    await expect(this.page.locator('[data-testid="kpi-caucoes-esperados"]').first()).toBeVisible({ timeout: 20000 });
    const select = this.page.locator('[data-testid="status-filter"], [id*="status-filter"]').first();
    await select.click();
    await this.page.getByRole("option", { name: /^Encerradas$/i }).click();
    const linha = linhaDaLocacaoDoCenario(this);
    await expect(linha.locator('[data-testid="edit-returned-deposit-date"]')).toHaveText(dataTela, { timeout: 15000 });
    await expect(linha.locator('[data-testid="edit-returned-deposit-pix"]')).toHaveText(pix);
  }
);

/**
 * Campos de valor negativos (10/dez/2026): o "Valor Devolvido" aceita o "-".
 * Antes a máscara jogava o sinal fora e não dava para gravar negativo.
 * Digita o "-" e os centavos tecla a tecla, como o usuário faz.
 */
When("altero o valor para o negativo {float}", async function (this: CustomWorld, value: number) {
  const centavos = Math.round(value * 100).toString();
  const input = linhaDaLocacaoDoCenario(this).locator('input[type="text"]:visible').first();
  await input.fill("");
  await input.pressSequentially(`-${centavos}`, { delay: 60 });

  const esperado = value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  await expect(input, `o campo deveria mostrar "-R$ ${esperado}" depois de digitar "-${centavos}"`).toHaveValue(`-R$ ${esperado}`);
});

Then("a coluna Valor Devolvido mostra {string}", async function (this: CustomWorld, texto: string) {
  const gancho = linhaDaLocacaoDoCenario(this).locator('[data-testid="edit-returned-deposit"]').first();
  await expect(gancho, `a coluna Valor Devolvido deveria mostrar "${texto}"`).toHaveText(texto, { timeout: 10000 });
});
