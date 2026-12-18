import { escolherMesesNoSeletor } from '../helpers/periodo.helper';
import { Given, When, Then } from '@cucumber/cucumber';
import { expect, Locator, Page } from '@playwright/test';
import { CustomWorld } from '../support/world';
import DatabaseHelper from '../helpers/database.helper';

/**
 * Steps da feature 12-rescisao-caucao.feature (issue #49 e as rodadas 2 e 3
 * de padronização das telas).
 *
 * COMO ESTES CENÁRIOS FUNCIONAM
 *
 * O setup (Dado) vai direto no banco via DatabaseHelper/CustomWorld — montar
 * locação, inquilino e histórico de parcelas de caução pela tela levaria
 * minutos por cenário e testaria cadastro, que não é o assunto aqui.
 *
 * A AÇÃO da rescisão é SEMPRE feita pela TELA de verdade (Playwright). Os
 * defeitos reais desta funcionalidade só apareciam no caminho até o banco —
 * constraints, o trigger validate_payment_status que cravava 'paid' por cima
 * do 'pending' — e nenhum deles apareceria chamando
 * processContractTermination() direto.
 *
 * As verificações de CÁLCULO leem o BANCO (DatabaseHelper): a tela já mostrou
 * valor diferente do gravado nesta funcionalidade. As de EXIBIÇÃO (etiqueta,
 * cor, coluna, aba, linha) leem a TELA, porque aí o assunto É a tela.
 *
 * ⚠️ A MULTA NÃO É MAIS DIGITADA. O campo livre `#termination-penalty-amount`
 * foi removido em 28/ago/2026 (rodada 2, item D1). A multa vem de uma das duas
 * caixas de seleção do diálogo de rescisão, e o valor é calculado pelo próprio
 * diálogo a partir do contrato (RentalTerminationDialog.tsx):
 *
 *   #termination-apply-full-penalty      "Multa Proporcional ao Tempo Restante"
 *                                        (3 aluguéis ÷ meses totais) × meses restantes
 *   #termination-apply-12months-penalty  "Multa Cláusula 12 Meses"
 *                                        (3 aluguéis ÷ 12) × meses até completar 12
 *
 * ⚠️ A caixa da cláusula de 12 meses fica DESABILITADA quando a locação já
 * passou do 12º mês contado a partir de HOJE (não da data da saída) — é assim
 * que o diálogo calcula `currentMonth`. Com a locação de teste começando em
 * 01/06/2026, isso só acontece a partir de 01/06/2027. Se o cenário da
 * cláusula de 12 meses começar a falhar dizendo que a caixa está desabilitada,
 * é isto: mova a data de início da locação de teste para mais perto de hoje.
 */

// ============================================================================
// Utilidades
// ============================================================================

const MESES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

/** Rótulo da cláusula no Gherkin -> id da caixa de seleção no diálogo. */
const CAIXA_POR_CLAUSULA: Record<string, string> = {
  'Multa Proporcional ao Tempo Restante': '#termination-apply-full-penalty',
  'Multa Cláusula 12 Meses': '#termination-apply-12months-penalty',
};

/** "03/09/2026" -> "2026-09-03" */
function paraISO(dataBR: string): string {
  const [dia, mes, ano] = dataBR.split('/');
  return `${ano}-${mes}-${dia}`;
}

/** "1.750,00" ou "-200,00" -> 1750 / -200 */
function paraNumero(valor: string): number {
  return Number(String(valor).replace(/\./g, '').replace(',', '.'));
}

/** 4250 -> "4.250,00" (sem "R$", para casar com o texto da célula) */
export function formatarValorBR(valor: number): string {
  return Math.abs(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** O breakdown vem como JSON (string) ou array, dependendo do driver. */
function linhasDoBreakdown(breakdown: any): any[] {
  if (typeof breakdown === 'string') {
    try { return JSON.parse(breakdown); } catch { return []; }
  }
  return Array.isArray(breakdown) ? breakdown : [];
}

function escapeRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Lê o número de um texto de moeda exibido na tela: "- R$ 2.000,00" -> -2000 */
function extrairNumeroExibido(texto: string): number {
  const negativo = texto.trim().startsWith('-');
  const digitos = texto.replace(/[^\d,]/g, '').replace(',', '.');
  const valor = parseFloat(digitos || '0');
  return negativo ? -valor : valor;
}

/**
 * Posição (0-based) de uma coluna pelo texto do cabeçalho da tabela.
 *
 * Duas armadilhas, as duas vistas de verdade na execução de 30/ago/2026:
 *
 * 1. A tabela pode ainda não estar na tela. Antes, a função lia os cabeçalhos
 *    na hora e falhava com "Cabeçalhos vistos: []" -- que parece defeito de
 *    tela, mas era só pressa. Agora ela espera o primeiro cabeçalho aparecer.
 *
 * 2. Um nome pode ser começo de outro. A aba Cauções tem "Valor Total Caução"
 *    E "Valor Total": procurando por pedaço, "Valor Total" achava a coluna
 *    "Valor Total Caução" (e o teste comparava 500,00 com R$ 6.000,00).
 *    Agora o nome exato ganha; só se não houver exato é que vale o pedaço.
 */
async function indiceDaColuna(page: Page, nomeDaColuna: string): Promise<number> {
  await expect(
    page.getByRole('columnheader').first(),
    'a tabela não apareceu na tela'
  ).toBeVisible({ timeout: 15000 });

  const cabecalhos = (await page.getByRole('columnheader').allTextContents()).map((t) => t.trim());
  const procurado = nomeDaColuna.trim();

  const exato = cabecalhos.findIndex((texto) => texto === procurado);
  const indice = exato !== -1 ? exato : cabecalhos.findIndex((texto) => texto.includes(procurado));

  if (indice === -1) {
    throw new Error(
      `Coluna "${nomeDaColuna}" não encontrada na tabela. Cabeçalhos vistos: [${cabecalhos.join(' | ')}]`
    );
  }
  return indice;
}

/**
 * Normaliza o rótulo de uma linha da "Formação de Valores" para o nome que os
 * tickets usam, tirando o que é decoração:
 *
 *   "Aluguel Proporcional *"      -> "Aluguel Proporcional"  (o "*" é a chamada da legenda)
 *   "Aluguel Mês 9/2026"          -> "Aluguel"               (o mês fica no rótulo gravado)
 *   "Garagem - Parcela 3/12"      -> "Garagem"
 *   "Garagem (16 dias)"           -> "Garagem"
 */
function rotuloNormalizado(linha: string): string {
  return linha
    .trim()
    .replace(/\s*\*+$/, '')
    .replace(/\s*-\s*Parcela\s+\d+\/\d+/i, '')
    .replace(/\s+Mês\s+\d{1,2}\/\d{4}$/i, '')
    .replace(/\s*\(\s*\d+\s*dias?\s*\)$/i, '')
    .trim();
}

/**
 * Vocabulário das linhas da "Formação de Valores". Serve para separar as
 * linhas da conta do resto do texto do bloco (legenda do proporcional,
 * subtítulos, bloco de atraso) sem depender da estrutura do HTML.
 */
const LINHAS_CONHECIDAS = [
  'Aluguel',
  'Aluguel Proporcional',
  'Garagem',
  'Garagem Proporcional',
  'Multa Rescisória',
  'Valor de Desconto',
  'Valor Desconto',
  'Despesas Adicionais',
  'Caução Corrigido p/ Devolução',
  // Rescisão única (#175)
  'Aluguel - Valor Proporcional',
  'Vaga Garagem - Valor Proporcional',
];

// ---------------------------------------------------------------------------
// Navegação
// ---------------------------------------------------------------------------

/**
 * O seletor de período (mês/ano) não tem id — é o PeriodSelector, usado na
 * página de Recebimentos e na aba Locações do Financeiro. Localizamos o
 * combobox pelo próprio conteúdo (um nome de mês ou "Todos os meses"), que é
 * mais estável do que contar comboboxes na página.
 */

function seletorDeAno(page: Page): Locator {
  return page.getByRole('combobox').filter({ hasText: /^\s*(20\d{2}|Todos os anos)\s*$/ }).first();
}

/** Aba Locações do Financeiro: o seletor NÃO tem a opção "todos" (showAllOption=false). */
export async function selecionarPeriodo(page: Page, mes: string, ano: string) {
  const nomeDoMes = MESES_PT[Number(mes) - 1];

  // #137: no Financeiro o mês virou combo de checkboxes; a ajuda atende os dois formatos.
  await escolherMesesNoSeletor(page, [nomeDoMes]);
  await page.waitForTimeout(600);

  await seletorDeAno(page).click();
  await page.getByRole('option', { name: new RegExp(`^${ano}$`) }).click();
  await page.waitForTimeout(1200);
}

async function abrirAbaFinanceiro(world: CustomWorld, nomeDaAba: string) {
  const page = world.page;

  await page.goto('/financial');
  await page.waitForLoadState('domcontentloaded');

  const aba = page.getByRole('tab', { name: new RegExp(escapeRegex(nomeDaAba), 'i') });
  await aba.click();

  // A aba troca na hora, mas a tabela dela vem do banco. Sem esperar por ela,
  // o passo seguinte lia uma tela ainda vazia.
  await expect(
    page.getByRole('columnheader').first(),
    `a tabela da aba "${nomeDaAba}" não apareceu`
  ).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(500);

  // O período só existe (e só importa) na aba Locações; a aba Cauções lista
  // todas as parcelas de caução, sem filtro de mês.
  const periodo = world.testData.periodoRescisao;
  if (/loca/i.test(nomeDaAba) && periodo) {
    await selecionarPeriodo(page, periodo.mes, periodo.ano);
  }
}

/**
 * A lista de Recebimentos só existe depois que a busca no banco termina:
 * enquanto ela não termina a tela mostra "Carregando recebimentos..." e as abas
 * nem são desenhadas. Esperar a aba aparecer é, portanto, esperar a lista.
 */
export async function esperarListaDeRecebimentos(page: Page) {
  await expect(
    page.locator('#payments-tab-pending'),
    'a lista de Recebimentos não terminou de carregar'
  ).toBeVisible({ timeout: 30000 });
}

/**
 * Página de Recebimentos, no mês do recebimento procurado e já filtrada pelo
 * inquilino do cenário.
 *
 * POR QUE O MÊS, E NÃO "Todos os meses"
 *
 * Com "Todos os meses" a busca vai ao banco SEM filtro de data, e o Supabase
 * devolve no máximo 1.000 linhas, das mais recentes para as mais antigas. Numa
 * base com contratos até 2028, os recebimentos de 09/2026 ficam fora desse
 * corte: a tela mostrava as parcelas de caução da locação de teste (que vêm de
 * outra consulta, curta) e nenhum recebimento de aluguel. Foi isso que derrubou
 * 6 cenários em 30/ago/2026 -- e a mensagem "não achei na tela o recebimento"
 * parecia defeito de tela, quando era só a lista cortada.
 *
 * Filtrando pelo mês, a conta é feita no banco e voltam poucas linhas.
 */
export async function abrirRecebimentosDoInquilino(world: CustomWorld, pagamento?: any) {
  const page = world.page;

  await page.goto('/payments');
  await page.waitForLoadState('domcontentloaded');

  // ATENÇÃO: não mexer no filtro antes da primeira carga acabar. A tela nasce
  // filtrada no mês de hoje e, se um segundo pedido chega enquanto o primeiro
  // está em andamento, ele entra na fila -- mexer antes só atrasa.
  await esperarListaDeRecebimentos(page);

  // ⚠️ 06/out/2026: a tela não tem mais "Todos os meses" (pedido do Cadu).
  // Sem um recebimento específico, usa o mês da rescisão do cenário.
  const vencimento: string | undefined = pagamento?.due_date || world.testData?.dataRescisao;
  if (vencimento) {
    const [ano, mes] = vencimento.split('-');
    await selecionarPeriodo(page, mes, ano);
  }
  await esperarListaDeRecebimentos(page);

  await page.locator('#payments-search-input').fill(world.tenantName!);
  await page.waitForTimeout(1200);
}

/** A linha da tabela de Recebimentos correspondente a UM recebimento do banco. */
function linhaDoRecebimento(world: CustomWorld, pagamento: any): Locator {
  return world.page
    .locator('tbody tr')
    .filter({ hasText: world.tenantName! })
    .filter({ hasText: formatarValorBR(Number(pagamento.expected_amount)) })
    .first();
}

/**
 * Abre a tela "Registrar Recebimento..." de um recebimento específico.
 *
 * ATENÇÃO AO "ABRIU" vs "CARREGOU". A tela aparece na hora e SÓ DEPOIS busca os
 * dados no banco. Enquanto a busca não volta, ela fica com os cartões em "Não
 * informado", o aluguel em R$ 0,00 e a "Formação de Valores" vazia -- e o
 * título "Formação de Valores" já está lá. Esperar por esse título, como era
 * feito antes, dava a tela por pronta cedo demais, e o cenário reclamava que a
 * composição estava vazia como se fosse defeito da tela.
 *
 * O que prova que os dados chegaram é o NOME DO INQUILINO dentro do diálogo.
 */
export async function abrirRecebimento(world: CustomWorld, pagamento: any) {
  await abrirRecebimentosDoInquilino(world, pagamento);

  const linha = linhaDoRecebimento(world, pagamento);
  await expect(
    linha,
    `não achei na tela o recebimento de R$ ${formatarValorBR(Number(pagamento.expected_amount))} de ${world.tenantName}`
  ).toBeVisible({ timeout: 15000 });

  const dialogo = world.page.locator('#payments-manage-dialog');

  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    await linha.click();
    await expect(dialogo).toBeVisible({ timeout: 15000 });

    const carregou = await dialogo
      .getByText(world.tenantName!, { exact: false })
      .first()
      .waitFor({ state: 'visible', timeout: 20000 })
      .then(() => true)
      .catch(() => false);

    if (carregou) {
      world.testData.recebimentoAberto = pagamento;
      return;
    }

    // Fecha e tenta de novo uma vez: já foi visto o diálogo abrir sem que a
    // busca dos dados voltasse.
    if (tentativa === 1) {
      await world.page.keyboard.press('Escape');
      await world.page.waitForTimeout(1500);
    }
  }

  const textoDoDialogo = await dialogo.innerText().catch(() => '(não consegui ler)');
  throw new Error(
    `a tela do recebimento abriu, mas os dados nunca chegaram (o nome "${world.tenantName}" ` +
      `não apareceu dentro dela).\n\nTexto da tela:\n${textoDoDialogo}\n\n` +
      `Erros do navegador:\n${world.errosDoNavegador.join('\n') || '(nenhum)'}`
  );
}

// ---------------------------------------------------------------------------
// Leitura do banco
// ---------------------------------------------------------------------------

async function pagamentosDaLocacao(world: CustomWorld) {
  return DatabaseHelper.getPaymentsByRental(world.rentalId!);
}

/** O Recebimento de Rescisão (payment_kind='termination') da locação. */
async function recebimentoDeRescisao(world: CustomWorld) {
  const todos = await pagamentosDaLocacao(world);
  const rescisoes = todos.filter((p: any) => p.payment_kind === 'termination');

  expect(
    rescisoes.length,
    `esperava 1 Recebimento de Rescisão, encontrei ${rescisoes.length}`
  ).toBe(1);

  return rescisoes[0];
}

// ============================================================================
// SETUP (Dado) — direto no banco
// ============================================================================

Given('existe uma locação de teste com:', async function (this: CustomWorld, dataTable: any) {
  const dados = dataTable.rowsHash();

  const aluguel = paraNumero(dados['aluguel']);
  const garagem = dados['garagem'] ? paraNumero(dados['garagem']) : 0;
  const diaVencimento = Number(dados['dia_vencimento']);
  const caucao = dados['caução'] ? paraNumero(dados['caução']) : aluguel;
  const parcelasCaucao = dados['parcelas_caução'] ? Number(dados['parcelas_caução']) : 1;

  // Nome único: a ação da rescisão acha a locação pela tela buscando o nome do
  // inquilino — sem um nome único por execução, dois cenários rodando em
  // paralelo esbarrariam na locação um do outro.
  const nomeInquilino = `Rescisao E2E ${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const inquilino = await this.createTenant({ name: nomeInquilino });

  const locacao = await this.createRental({
    tenant_id: inquilino.id,
    start_date: paraISO(dados['data_início']),
    end_date: paraISO(dados['data_fim']),
    rent_due_day: diaVencimento,
    rent_value: aluguel,
    has_garage: garagem > 0,
    garage_value: garagem > 0 ? garagem : undefined,
    security_deposit: caucao,
    deposit_installments: parcelasCaucao,
  });

  this.rentalId = locacao.id;
  this.tenantId = inquilino.id;
  this.tenantName = nomeInquilino;
  this.testData.aluguel = aluguel;
  this.testData.garagem = garagem;
  this.testData.diaVencimento = diaVencimento;
  this.testData.caucao = caucao;
  this.testData.parcelasCaucao = parcelasCaucao;
  this.testData.dataInicio = paraISO(dados['data_início']);
});

Given('que o inquilino pagou todas as parcelas de caução', async function (this: CustomWorld) {
  const parcelas = await this.getDepositInstallments(this.rentalId!);

  for (const parcela of parcelas) {
    await this.updateDepositInstallment(parcela.id, {
      status: 'paid',
      paid_amount: parcela.amount,
      // Depois do início do contrato e antes de qualquer data de saída usada
      // nos cenários — é dessa data que a correção da poupança parte na tela.
      payment_date: '2026-07-15',
    });
  }
});

Given('que as parcelas de caução estão assim:', async function (this: CustomWorld, dataTable: any) {
  const linhas = dataTable.hashes();
  const parcelas = await this.getDepositInstallments(this.rentalId!);

  for (const linha of linhas) {
    const numero = Number(linha['parcela']);
    const valor = paraNumero(linha['valor']);
    const paga = /pag/i.test(linha['situação']);

    const parcela = parcelas.find((p: any) => p.installment_number === numero);
    expect(parcela, `parcela ${numero} de caução não existe na locação de teste`).toBeTruthy();

    await this.updateDepositInstallment(parcela.id, {
      amount: valor,
      status: paga ? 'paid' : 'pending',
      paid_amount: paga ? valor : null,
      payment_date: paga ? '2026-07-15' : null,
    });
  }
});

Given('que o inquilino não pagou nenhuma parcela de caução', async function (this: CustomWorld) {
  // As parcelas nascem 'pending' com paid_amount nulo em createRental — nada a
  // fazer. O step existe para o cenário dizer, em voz alta, de onde parte.
  const parcelas = await this.getDepositInstallments(this.rentalId!);
  const pagas = parcelas.filter((p: any) => p.status === 'paid');
  expect(pagas.length, 'a locação de teste nasceu com parcela de caução paga').toBe(0);
});

Given('existem recebimentos de aluguel pendentes nos meses:', async function (this: CustomWorld, dataTable: any) {
  const linhas = dataTable.hashes();
  const valorMensal = this.testData.aluguel + this.testData.garagem;
  const dia = String(this.testData.diaVencimento).padStart(2, '0');

  let parcela = 1;
  for (const linha of linhas) {
    await this.upsertPayment({
      rental_id: this.rentalId!,
      reference_month: linha['mês'],
      reference_year: linha['ano'],
      due_date: `${linha['ano']}-${linha['mês']}-${dia}`,
      expected_amount: valorMensal,
      status: 'pending',
      // Recebimento mensal de verdade sempre tem número de parcela; sem ele a
      // rescisão (05/out/2026) não o trata como parcela de aluguel.
      installment: parcela++,
    });
  }
});

Given(
  'que o recebimento de aluguel de {string} está {string} com valor de {string}',
  async function (this: CustomWorld, periodo: string, situacao: string, valorTexto: string) {
    const [mes, ano] = periodo.split('/');
    const valor = paraNumero(valorTexto);
    const pago = /pag/i.test(situacao);
    // "parcial": metade paga (05/out/2026 — a rescisão trata PARCIAL como
    // PENDENTE: a cobrança da rescisão é somada no próprio recebimento).
    const parcial = /parcial/i.test(situacao);
    const dia = String(this.testData.diaVencimento).padStart(2, '0');

    // A mesma composição que paymentService.createPaymentsForRental grava num
    // recebimento mensal comum. Sem ela a tela abre a "Formação de Valores"
    // vazia -- o que não acontece com nenhum recebimento criado pelo sistema.
    const composicao = [
      { description: 'Aluguel', amount: Number(this.testData.aluguel), type: 'addition' },
    ];
    if (Number(this.testData.garagem) > 0) {
      composicao.push({ description: 'Garagem', amount: Number(this.testData.garagem), type: 'addition' });
    }

    const pagamento = await this.upsertPayment({
      rental_id: this.rentalId!,
      reference_month: mes,
      reference_year: ano,
      due_date: `${ano}-${mes}-${dia}`,
      expected_amount: valor,
      status: pago ? 'paid' : parcial ? 'partial' : 'pending',
      paid_amount: pago ? valor : parcial ? Math.round(valor * 50) / 100 : undefined,
      payment_date: pago || parcial ? `${ano}-${mes}-${dia}` : undefined,
      breakdown: composicao,
      // Todo recebimento mensal criado pelo sistema tem número de parcela.
      installment: 1,
    });

    this.testData.recebimentoDoMes = pagamento;
  }
);

Given('um Recebimento de Rescisão com:', async function (this: CustomWorld, dataTable: any) {
  const dados = dataTable.rowsHash();

  const pagamento = await this.createTerminationPayment({
    rental_id: this.rentalId!,
    due_date: '2026-09-03',
    reference_month: '09',
    reference_year: '2026',
    termination_corrected_deposit: paraNumero(dados['valor_corrigido']),
    termination_additional_expenses: paraNumero(dados['despesas_adicionais']),
    termination_discount: paraNumero(dados['valor_desconto']),
  });

  this.testData.terminationPaymentId = pagamento.id;
});

Given('que estou preenchendo o Recebimento de Rescisão', async function (this: CustomWorld) {
  const pagamento = await this.createTerminationPayment({
    rental_id: this.rentalId!,
    due_date: '2026-09-03',
    reference_month: '09',
    reference_year: '2026',
    // (Até 07/out/2026 o campo "Valor de Desconto" sumia com total negativo
    // -- rodada 3, item 6. Revisto na #119: agora aparece sempre.)
    //   -1.000,00 (devolução) + 2.000,00 (despesas) = +1.000,00
    termination_corrected_deposit: -1000,
    termination_additional_expenses: 2000,
    breakdown: [
      { description: 'Caução Corrigido p/ Devolução', amount: -1000, type: 'deduction' },
      { description: 'Despesas Adicionais', amount: 2000, type: 'addition' },
    ],
    // Mesmo texto que terminationService grava, para a tela abrir igual à real.
    notes: 'Recebimento de Rescisão - Data de saída: 2026-09-03. Devolução de caução, despesas adicionais e desconto.',
  });

  this.testData.terminationPaymentId = pagamento.id;

  await abrirRecebimento(this, pagamento);

  await expect(
    this.page.locator('#breakdown-discount-termination'),
    'o campo "Valor de Desconto" do Recebimento de Rescisão não está na tela'
  ).toBeVisible({ timeout: 10000 });
});

// ============================================================================
// AÇÃO — a rescisão é sempre feita pela TELA
// ============================================================================

/** Abre o diálogo "Rescisão de Contrato" da locação do cenário. */
async function abrirDialogoDeRescisao(world: CustomWorld) {
  const page = world.page;

  await page.goto('/rentals');
  await page.waitForLoadState('domcontentloaded');

  // Busca pelo nome do inquilino (único por execução) para não depender de
  // paginação nem esbarrar na locação de outro cenário.
  await page.locator('#rentals-search-input').fill(world.tenantName!);
  await page.waitForTimeout(1000);

  const botao = page.locator(`#rentals-terminate-${world.rentalId}`);
  if (!(await botao.isVisible().catch(() => false))) {
    // Locação já rescindida some do filtro "Ativo" (trocar a data de uma
    // rescisão que já foi feita): muda o filtro para "Todos".
    await page.locator('#rentals-status-filter').click();
    await page.getByRole('option', { name: 'Todas', exact: true }).click();
    await page.waitForTimeout(1000);
  }

  await botao.click();
  await expect(page.locator('#termination-date')).toBeVisible({ timeout: 15000 });
}

When('eu abrir o diálogo de rescisão da locação', async function (this: CustomWorld) {
  await abrirDialogoDeRescisao(this);
});

/**
 * Preenche a data de saída, marca a cláusula de multa e clica em "Confirmar
 * Rescisão" — mas NÃO espera o diálogo fechar, porque a partir de 01/set/2026
 * um clique aqui pode abrir o AVISO de caução pendente/parcial em vez de
 * seguir direto (ver RentalTerminationDialog.handleConfirm). Quem chama esta
 * função decide o que fazer depois: os cenários que não são sobre o aviso
 * usam `eu registrar a rescisão em...`, que responde "Sim" sozinho e espera
 * fechar; os cenários SOBRE o aviso usam
 * `eu preencher e confirmar a data de saída...` e continuam o resto na mão.
 */
async function preencherEClicarConfirmar(world: CustomWorld, dataSaidaBR: string, clausula: string) {
  const page = world.page;
  const iso = paraISO(dataSaidaBR);
  const [ano, mes] = iso.split('-');

  world.testData.dataRescisao = iso;
  world.testData.periodoRescisao = { mes, ano };
  world.testData.clausula = clausula;

  const seletorDaCaixa = CAIXA_POR_CLAUSULA[clausula];
  if (!seletorDaCaixa) {
    throw new Error(
      `Cláusula desconhecida: "${clausula}". As duas do contrato são: ${Object.keys(CAIXA_POR_CLAUSULA).join(' | ')}`
    );
  }

  // O diálogo já pode estar aberto (cenários que chamam "eu abrir o diálogo
  // de rescisão da locação" antes) — só abre de novo se precisar.
  if (!(await page.locator('#termination-date').isVisible().catch(() => false))) {
    await abrirDialogoDeRescisao(world);
  }

  await page.locator('#termination-date').fill(iso);
  await page.waitForTimeout(500);

  const caixa = page.locator(seletorDaCaixa);
  await expect(
    caixa,
    `a caixa "${clausula}" está desabilitada — ver o aviso sobre o 12º mês no topo deste arquivo`
  ).toBeEnabled();

  await caixa.click();
  await expect(caixa).toHaveAttribute('aria-checked', 'true');

  // O valor da multa é calculado num useEffect: só depois dele o diálogo
  // mostra a linha "Valor da Multa". Confirmar antes disso gravaria multa 0.
  await expect(
    page.getByText(/Valor da Multa/i).first(),
    `a cláusula "${clausula}" não produziu multa nenhuma nesta locação`
  ).toBeVisible({ timeout: 10000 });

  await page.locator('#termination-confirm').click();
}

When(
  /^eu registrar a rescisão em "([^"]+)" com a cláusula "([^"]+)"$/,
  async function (this: CustomWorld, dataSaidaBR: string, clausula: string) {
    await preencherEClicarConfirmar(this, dataSaidaBR, clausula);

    // A maioria dos cenários desta feature não é sobre o aviso de caução
    // pendente — se ele aparecer (a locação de teste tem parcela não paga),
    // respondemos "Sim" sozinhos para não quebrar cenários que não têm nada
    // a ver com isso.
    const aviso = this.page.locator('#termination-deposit-warning-dialog');
    const apareceu = await aviso.isVisible({ timeout: 3000 }).catch(() => false);
    if (apareceu) {
      await this.page.locator('#termination-deposit-warning-yes').click();
    }

    // A rescisão faz várias escritas em sequência (deleta, cria, renumera);
    // o diálogo só fecha quando tudo passou.
    await expect(this.page.locator('#termination-date')).toBeHidden({ timeout: 45000 });
    await this.page.waitForTimeout(2000);
  }
);

When(
  /^eu preencher e confirmar a data de saída "([^"]+)" com a cláusula "([^"]+)"$/,
  async function (this: CustomWorld, dataSaidaBR: string, clausula: string) {
    await preencherEClicarConfirmar(this, dataSaidaBR, clausula);
  }
);

// ============================================================================
// FIM NATURAL DO CONTRATO -- rescisão SEM multa (issue #91, 07/set/2026)
//
// O inquilino ficou até a data fim, então não há multa a cobrar. O
// fechamento das contas usa o mesmo botão "Rescisão de Contrato", só que
// sem marcar nenhuma caixinha de multa. É ESTA rescisão que encerra a
// locação e libera o imóvel -- antes isso era feito por um serviço
// automático, só pela data, sem ninguém conferir.
// ============================================================================

When(
  /^eu registrar a rescisão em "([^"]+)" sem marcar nenhuma cláusula de multa$/,
  async function (this: CustomWorld, dataSaidaBR: string) {
    const iso = paraISO(dataSaidaBR);
    const [ano, mes] = iso.split('-');

    this.testData.dataRescisao = iso;
    this.testData.periodoRescisao = { mes, ano };
    this.testData.clausula = null;

    if (!(await this.page.locator('#termination-date').isVisible().catch(() => false))) {
      await abrirDialogoDeRescisao(this);
    }

    await this.page.locator('#termination-date').fill(iso);
    await this.page.waitForTimeout(500);

    // Nenhuma caixinha de multa é marcada de propósito -- é isso que faz a
    // multa sair R$ 0,00, sem precisar de tela nova nem de cálculo novo.
    for (const seletor of Object.values(CAIXA_POR_CLAUSULA)) {
      const caixa = this.page.locator(seletor);
      if (await caixa.isVisible().catch(() => false)) {
        await expect(
          caixa,
          `a caixinha ${seletor} veio marcada sozinha -- a rescisão sem multa depende de todas estarem desmarcadas`
        ).toHaveAttribute('aria-checked', 'false');
      }
    }

    await this.page.locator('#termination-confirm').click();

    const aviso = this.page.locator('#termination-deposit-warning-dialog');
    if (await aviso.isVisible({ timeout: 3000 }).catch(() => false)) {
      await this.page.locator('#termination-deposit-warning-yes').click();
    }

    await expect(this.page.locator('#termination-date')).toBeHidden({ timeout: 45000 });
    await this.page.waitForTimeout(2000);
  }
);


Then('o status da locação no banco deve ser {string}', async function (this: CustomWorld, statusEsperado: string) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data: rental } = await supabaseAdmin.from('rentals').select('status').eq('id', this.rentalId!).single();

  expect(
    rental?.status,
    'a rescisão deveria encerrar a locação na hora -- essa responsabilidade saiu do serviço automático e passou a ser dela (issue #91)'
  ).toBe(statusEsperado);
});

Then('o imóvel da locação deve ficar com status {string}', async function (this: CustomWorld, statusEsperado: string) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { data: rental } = await supabaseAdmin
    .from('rentals')
    .select('property_id')
    .eq('id', this.rentalId!)
    .single();

  const { data: property } = await supabaseAdmin
    .from('properties')
    .select('status')
    .eq('id', rental!.property_id)
    .single();

  expect(
    property?.status,
    'o imóvel deveria ser liberado no momento da rescisão -- é o que substituiu o antigo serviço automático (issue #91)'
  ).toBe(statusEsperado);
});

Then('devo ver a pergunta {string}', async function (this: CustomWorld, pergunta: string) {
  await expect(
    this.page.locator('#termination-deposit-warning-dialog'),
    'o aviso de caução pendente/parcial não apareceu'
  ).toBeVisible({ timeout: 10000 });

  await expect(this.page.getByText(pergunta, { exact: false })).toBeVisible();
});

When('eu responder {string} ao aviso de caução pendente', async function (this: CustomWorld, resposta: string) {
  const aviso = this.page.locator('#termination-deposit-warning-dialog');
  await expect(aviso, 'o aviso de caução pendente/parcial não está na tela').toBeVisible({ timeout: 10000 });

  if (/^sim$/i.test(resposta)) {
    await this.page.locator('#termination-deposit-warning-yes').click();
    // Mesma espera do fluxo normal: a rescisão só termina quando o diálogo
    // principal fecha.
    await expect(this.page.locator('#termination-date')).toBeHidden({ timeout: 45000 });
    await this.page.waitForTimeout(2000);
  } else if (/^não$/i.test(resposta)) {
    await this.page.locator('#termination-deposit-warning-no').click();
    await expect(aviso, 'o aviso de caução pendente continua na tela depois do "Não"').toBeHidden({ timeout: 10000 });
  } else {
    throw new Error(`Resposta desconhecida ao aviso de caução pendente: "${resposta}" (esperado "Sim" ou "Não")`);
  }
});

When('eu gravar um Recebimento de Rescisão de valor 0,00 direto no banco', async function (this: CustomWorld) {
  const pagamento = await this.createTerminationPayment({
    rental_id: this.rentalId!,
    due_date: '2026-09-03',
    reference_month: '09',
    reference_year: '2026',
    termination_corrected_deposit: 0,
    termination_additional_expenses: 0,
    termination_discount: 0,
    expected_amount: 0,
  });

  this.testData.terminationPaymentId = pagamento.id;
});

When('eu abrir a aba {string} sem ter rescindido a locação', async function (this: CustomWorld, aba: string) {
  await abrirAbaFinanceiro(this, aba);
});

When('eu abrir a aba {string}', async function (this: CustomWorld, aba: string) {
  await abrirAbaFinanceiro(this, aba);
});

When('eu abrir o Recebimento de Rescisão', async function (this: CustomWorld) {
  const rescisao = await recebimentoDeRescisao(this);
  await abrirRecebimento(this, rescisao);
});


When('eu abrir o recebimento de aluguel de {string}', async function (this: CustomWorld, periodo: string) {
  const [mes, ano] = periodo.split('/');
  const todos = await pagamentosDaLocacao(this);
  const doMes = todos.filter(
    (p: any) => p.reference_month === mes && p.reference_year === ano && (p.payment_kind ?? 'rent') !== 'termination'
  );

  expect(doMes.length, `esperava 1 recebimento de aluguel em ${periodo}, encontrei ${doMes.length}`).toBe(1);
  await abrirRecebimento(this, doMes[0]);
});

When('eu digitar {string} no campo {string}', async function (this: CustomWorld, valor: string, campo: string) {
  const seletorPorCampo: Record<string, string> = {
    'Valor de Desconto': '#breakdown-discount-termination',
    'Despesas Adicionais': '#breakdown-repair-expenses',
  };

  const seletor = seletorPorCampo[campo];
  if (!seletor) {
    throw new Error(`Campo desconhecido no Recebimento de Rescisão: "${campo}"`);
  }

  // Os dois campos são "de dinheiro": aceitam só dígitos e vão preenchendo da
  // direita para a esquerda (digitar 2-0-0-0-0 escreve R$ 200,00). Por isso o
  // valor do cenário vira dígitos e é DIGITADO tecla a tecla -- colar o texto
  // de uma vez não aciona a máscara do mesmo jeito, e o campo ficava vazio.
  const digitos = valor.replace(/\D/g, '');
  const campoNaTela = this.page.locator(seletor);

  await campoNaTela.click();
  await campoNaTela.press('End');

  // Zera uma tecla de cada vez, e espera depois. Limpar tudo de uma vez
  // (Control+a e Backspace) deixava a tela re-desenhando, e a PRIMEIRA tecla
  // digitada em seguida se perdia: digitar 2-0-0-0-0 acabava em "R$ 0,00",
  // porque só os quatro zeros entravam.
  for (let i = 0; i < 20; i++) {
    await campoNaTela.press('Backspace');
  }
  await this.page.waitForTimeout(400);

  await campoNaTela.pressSequentially(digitos, { delay: 120 });

  this.testData.ultimoValorDigitado = valor;

  // Confere que a máscara entendeu antes de esperar o salvamento. O "-" do
  // desconto vem preso no campo: o usuário nunca digita o sinal.
  const esperadoNaTela = paraNumero(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  await expect(
    campoNaTela,
    `o campo "${campo}" não recebeu o valor digitado`
  ).toHaveValue(new RegExp(`R\\$\\s?${esperadoNaTela.replace(/[.]/g, '\\.')}$`), { timeout: 10000 });

  // Os dois campos salvam sozinhos ~1,5s depois de parar de digitar (ver
  // ManagePaymentForm.handleSaveExpensesAndDiscount) — não há botão próprio.
  await this.page.waitForTimeout(4000);
});

// ============================================================================
// VERIFICAÇÕES DE CÁLCULO — leem o BANCO
// ============================================================================






Then('não deve sobrar nenhuma parcela de aluguel com vencimento depois de {string}', async function (
  this: CustomWorld,
  dataBR: string
) {
  const limite = paraISO(dataBR);
  const todos = await pagamentosDaLocacao(this);
  const depois = todos.filter((p: any) => p.due_date > limite);

  expect(
    depois.length,
    `sobraram: [${depois.map((p: any) => `${p.due_date} (${p.payment_kind ?? 'rent'})`).join(', ')}]`
  ).toBe(0);
});

Then('a última parcela de aluguel deve ser a do mês da rescisão', async function (this: CustomWorld) {
  const todos = await pagamentosDaLocacao(this); // já vem ordenado por due_date asc
  const alugueis = todos.filter((p: any) => (p.payment_kind ?? 'rent') !== 'termination');
  const ultima = alugueis[alugueis.length - 1];

  expect(ultima, 'nenhuma parcela de aluguel encontrada').toBeTruthy();

  const { mes, ano } = this.testData.periodoRescisao;
  expect(ultima.reference_month).toBe(mes);
  expect(ultima.reference_year).toBe(ano);
});


Then(/^o Valor Corrigido p\/ Devolução deve ser calculado sobre ([\d.,]+)$/, async function (
  this: CustomWorld,
  valorTexto: string
) {
  const base = paraNumero(valorTexto);
  const rescisao = await recebimentoDeRescisao(this);
  const devolvido = Math.abs(Number(rescisao.termination_corrected_deposit || 0));

  // Corrigido pela poupança: nunca é menor que o que entrou, e não explode.
  // A conta mês a mês é do igpmService; o que este cenário protege é a BASE.
  expect(devolvido, `devolução gravada: ${devolvido}`).toBeGreaterThanOrEqual(base);
  expect(devolvido, `devolução gravada: ${devolvido}`).toBeLessThan(base * 1.5);
});

Then(/^não deve ser calculado sobre os ([\d.,]+) contratados$/, async function (
  this: CustomWorld,
  valorTexto: string
) {
  const contratado = paraNumero(valorTexto);
  const rescisao = await recebimentoDeRescisao(this);
  const devolvido = Math.abs(Number(rescisao.termination_corrected_deposit || 0));

  expect(
    devolvido,
    `devolveria ${devolvido} sobre um caução contratado de ${contratado} — está corrigindo o valor contratado`
  ).toBeLessThan(contratado);
});

Then('não deve haver nada a devolver de caução', async function (this: CustomWorld) {
  const todos = await pagamentosDaLocacao(this);
  const rescisoes = todos.filter((p: any) => p.payment_kind === 'termination');

  // ⚠️ 05/out/2026 (regra do Cadu): o Recebimento de Rescisão nasce SEMPRE,
  // mesmo sem caução pago -- com a linha da devolução zerada -- para poder
  // lançar despesas ou desconto. O que não pode é devolver dinheiro.
  expect(rescisoes.length, 'o Recebimento de Rescisão não foi criado (ele nasce mesmo zerado)').toBe(1);
  for (const rescisao of rescisoes) {
    expect(
      Math.abs(Number(rescisao.termination_corrected_deposit || 0)),
      'nasceu devolução de caução numa locação em que nada foi pago'
    ).toBeCloseTo(0, 2);
  }

  const locacao = await this.getRental(this.rentalId!);
  expect(Number(locacao.returned_deposit_amount || 0)).toBeCloseTo(0, 2);
});

Then('o Recebimento de Rescisão deve estar com status {string}', async function (
  this: CustomWorld,
  status: string
) {
  const rescisao = await recebimentoDeRescisao(this);
  expect(
    rescisao.status,
    'quem decide se o recebimento foi quitado é a aplicação, não o trigger do banco'
  ).toBe(status);
});

Then('esse recebimento deve estar com status {string}', async function (this: CustomWorld, status: string) {
  const pagamento = await this.getPaymentById(this.testData.terminationPaymentId);
  expect(
    pagamento.status,
    'o trigger validate_payment_status cravou o status por cima do que a aplicação gravou (ver passo 3 do PROD-rescisao-49.sql)'
  ).toBe(status);
});

// ⚠️ 05/out/2026 (regra do Cadu, cenário 2): o recebimento PENDENTE do mês
// não é mais apagado e recriado -- o proporcional e a multa entram nele, e ele
// continua sendo a última parcela do contrato.

// ⚠️ 05/out/2026 — bug de produção (LEMOS APTO 05): o recebimento do mês já
// estava PAGO e a rescisão criou OUTRO cobrando o aluguel cheio do mesmo mês.
// O cenário antigo não pegou porque só olhava o recebimento do proporcional.
Then('não deve existir outro recebimento cobrando o aluguel cheio do mês', async function (this: CustomWorld) {
  const antigo = this.testData.recebimentoDoMes;
  const todos = await pagamentosDaLocacao(this);
  const [ano, mes] = String(antigo.due_date).split('-');
  const doMes = todos.filter(
    (p: any) =>
      p.id !== antigo.id &&
      (p.payment_kind ?? 'rent') === 'rent' &&
      String(p.due_date).startsWith(`${ano}-${mes}`) &&
      (p.breakdown || []).some((l: any) => /^Aluguel( M[eê]s|$)/.test(String(l.description)))
  );
  expect(
    doMes.length,
    `cobrou o aluguel cheio do mês de novo: [${doMes.map((p: any) => `${p.due_date} R$ ${p.expected_amount}`).join(', ')}]`
  ).toBe(0);
});

// ============================================================================
// Os 6 casos da rescisão (regra do Cadu, 05/out/2026): o que é atualizado,
// o que é criado, e o vencimento de tudo = a data da rescisão.
// ============================================================================





Then('a última parcela de aluguel deve ser o recebimento do mês, como {string}', async function (
  this: CustomWorld,
  esperado: string
) {
  // esperado = "N/N": o recebimento do mês fecha a numeração (ex.: 10/10).
  const antigo = this.testData.recebimentoDoMes;
  const todos = await pagamentosDaLocacao(this);
  const atual = todos.find((p: any) => p.id === antigo.id);
  const parcelas = todos.filter((p: any) => (p.payment_kind ?? 'rent') === 'rent' && p.installment != null);
  expect(atual.installment, 'o recebimento do mês ficou sem número de parcela').not.toBeNull();
  expect(atual.installment, 'o recebimento do mês não é a última parcela').toBe(parcelas.length);
  expect(atual.total_installments).toBe(parcelas.length);
  if (esperado !== 'N/N') {
    expect(`${atual.installment}/${atual.total_installments}`).toBe(esperado);
  }
});



// ============================================================================
// VERIFICAÇÕES DE EXIBIÇÃO — leem a TELA
// ============================================================================


Then('deve existir um Recebimento de Rescisão na aba {string}', async function (this: CustomWorld, aba: string) {
  const rescisao = await recebimentoDeRescisao(this);
  await abrirAbaFinanceiro(this, aba);

  // Na aba Cauções o Recebimento de Rescisão aparece como as 4 colunas da
  // rescisão, mescladas por locação (não como uma linha de recebimento).
  const linha = this.page.locator('tr').filter({ hasText: this.tenantName! }).first();

  await expect(linha, `a locação de teste não aparece na aba "${aba}"`).toBeVisible({ timeout: 15000 });

  const indice = await indiceDaColuna(this.page, 'Valor Corrigido p/ Devolução');
  const celula = linha.locator('td').nth(indice);
  const exibido = extrairNumeroExibido((await celula.textContent()) || '');

  expect(exibido).toBeCloseTo(Number(rescisao.termination_corrected_deposit), 2);
});

Then('a devolução do caução NÃO deve aparecer na aba {string}', async function (this: CustomWorld, aba: string) {
  const rescisao = await recebimentoDeRescisao(this);
  await abrirAbaFinanceiro(this, aba);

  const valorDaRescisao = formatarValorBR(Number(rescisao.expected_amount));
  const devolucao = formatarValorBR(Number(rescisao.termination_corrected_deposit));

  const linhas = this.page.locator('tr').filter({ hasText: this.tenantName! });
  const quantas = await linhas.count();

  for (let i = 0; i < quantas; i++) {
    const texto = (await linhas.nth(i).textContent()) || '';
    expect(
      texto.includes(valorDaRescisao) || texto.includes(devolucao),
      `a aba "${aba}" está mostrando a devolução do caução: "${texto.trim()}"`
    ).toBe(false);
  }
});

Then('devo ver as duas cláusulas de multa', async function (this: CustomWorld) {
  await expect(this.page.locator('#termination-apply-full-penalty')).toBeVisible();
  await expect(this.page.locator('#termination-apply-12months-penalty')).toBeVisible();
  await expect(this.page.getByText('Multa Proporcional ao Tempo Restante')).toBeVisible();
  await expect(this.page.getByText('Multa Cláusula 12 Meses')).toBeVisible();
});

Then('não deve existir campo para digitar o valor da multa', async function (this: CustomWorld) {
  const dialogo = this.page.getByRole('dialog').filter({ hasText: 'Rescisão de Contrato' }).first();

  // O campo removido em 28/ago/2026 (rodada 2, D1).
  await expect(dialogo.locator('#termination-penalty-amount')).toHaveCount(0);

  // E nenhum outro campo digitável além da data da saída: as duas cláusulas
  // são caixas de seleção, e a multa sai do contrato.
  await expect(
    dialogo.locator('input:not([type="date"]):not([type="checkbox"])'),
    'apareceu um campo digitável no diálogo de rescisão além da data da saída'
  ).toHaveCount(0);
});

Then('na página de Recebimentos o Recebimento de Rescisão deve ter a etiqueta {string}', async function (
  this: CustomWorld,
  etiqueta: string
) {
  const rescisao = await recebimentoDeRescisao(this);
  await abrirRecebimentosDoInquilino(this, rescisao);

  const linha = linhaDoRecebimento(this, rescisao);
  await expect(linha, 'o Recebimento de Rescisão não aparece na página de Recebimentos').toBeVisible({
    timeout: 15000,
  });

  await expect(
    linha.getByText(etiqueta, { exact: true }),
    `o Recebimento de Rescisão (R$ ${formatarValorBR(Number(rescisao.expected_amount))}) está sem a etiqueta "${etiqueta}"`
  ).toBeVisible();
});


Then('a {string} deve mostrar, nesta ordem:', async function (this: CustomWorld, bloco: string, dataTable: any) {
  const esperado = dataTable.hashes().map((linha: any) => linha['linha']);

  const dialogo = this.page.locator('#payments-manage-dialog');
  await expect(dialogo).toBeVisible({ timeout: 10000 });

  // Lemos o texto do bloco em vez de caçar a estrutura do HTML: o que o
  // cenário protege é a COMPOSIÇÃO das linhas, e o texto é justamente o que o
  // Cadu confere na tela. O bloco vai do título até o VALOR TOTAL.
  const textoDoDialogo = await dialogo.innerText();
  const inicio = textoDoDialogo.indexOf(bloco);
  expect(inicio, `o bloco "${bloco}" não está na tela`).toBeGreaterThanOrEqual(0);

  const fim = textoDoDialogo.indexOf('VALOR TOTAL', inicio);
  const trecho = textoDoDialogo.slice(inicio, fim === -1 ? undefined : fim);

  const encontradas = trecho
    .split('\n')
    .map((l) => rotuloNormalizado(l))
    .filter((l) => LINHAS_CONHECIDAS.includes(l));

  expect(
    encontradas,
    `bloco "${bloco}" na tela:\n${trecho.trim()}`
  ).toEqual(esperado);
});

// "devo ver as colunas:" já existe em common.steps.ts (usada também por
// 5-imoveis-crud.feature e 6-inquilinos-crud.feature) — reaproveitada aqui sem
// redefinir, para não duplicar o step nem gerar ambiguidade no Cucumber.

// As 4 colunas que o cenário confere — mesma lista literal da tabela do
// Gherkin. Mantida fixa aqui (em vez de capturada do step anterior) porque
// "devo ver as colunas:" é genérico e compartilhado com outras features, e não
// deve carregar estado específico da rescisão.
const COLUNAS_RESCISAO = [
  'Valor Corrigido p/ Devolução',
  'Despesas Adicionais',
  'Valor Desconto',
  'Valor Total',
];

Then('as quatro devem estar vazias', async function (this: CustomWorld) {
  const linha = this.page.locator('tr').filter({ hasText: this.tenantName! }).first();
  await expect(linha).toBeVisible({ timeout: 15000 });

  for (const coluna of COLUNAS_RESCISAO) {
    const indice = await indiceDaColuna(this.page, coluna);
    const celula = linha.locator('td').nth(indice);
    const texto = ((await celula.textContent()) || '').trim();

    expect(['-', '', 'R$ 0,00'], `coluna "${coluna}" mostrou "${texto}"`).toContain(texto);
  }
});

Then(/^a coluna "([^"]+)" deve mostrar (-?[\d.,]+)$/, async function (
  this: CustomWorld,
  coluna: string,
  valorTexto: string
) {
  const esperado = paraNumero(valorTexto);
  const indice = await indiceDaColuna(this.page, coluna);
  const linha = this.page.locator('tr').filter({ hasText: this.tenantName! }).first();
  const celula = linha.locator('td').nth(indice);

  const texto = (await celula.textContent()) || '';
  expect(extrairNumeroExibido(texto), `a coluna "${coluna}" mostrou "${texto.trim()}"`).toBeCloseTo(esperado, 2);

  this.testData.celulaValorTotal = celula;
});

Then(/^o valor deve estar em vermelho: (\S+)$/, async function (this: CustomWorld, vermelhoTexto: string) {
  const esperaVermelho = vermelhoTexto.toLowerCase() === 'sim';
  const celula: Locator = this.testData.celulaValorTotal;

  if (!celula) {
    throw new Error('Célula de "Valor Total" ainda não localizada — o step da coluna roda antes deste.');
  }

  const classe = (await celula.getAttribute('class')) || '';
  const estaVermelho = /text-red-(500|600|700)/.test(classe);

  expect(estaVermelho, `classe da célula: "${classe}"`).toBe(esperaVermelho);
});

Then(/^o sistema deve registrar o valor como (-?[\d.,]+)$/, async function (
  this: CustomWorld,
  valorTexto: string
) {
  const esperado = paraNumero(valorTexto);
  const pagamento = await this.getPaymentById(this.testData.terminationPaymentId);

  // Num Recebimento de Rescisão o desconto vai para `termination_discount`;
  // num recebimento comum, para `discount_amount` (coluna genérica, também
  // usada no abatimento de atraso). Aceitamos as duas para que o cenário fale
  // de REGRA (grava negativo sem o usuário digitar o sinal) e não de coluna.
  //
  // Vale a que tiver valor: `??` só pula null, então `discount_amount = 0`
  // (que é como a coluna genérica fica numa rescisão) escondia o -200,00
  // gravado em `termination_discount`.
  const gravado =
    Number(pagamento.termination_discount || 0) || Number(pagamento.discount_amount || 0);
  expect(gravado).toBeCloseTo(esperado, 2);
});

Then('eu não devo precisar digitar o sinal de menos', async function (this: CustomWorld) {
  expect(this.testData.ultimoValorDigitado).not.toContain('-');
});

// ============================================================================
// Aviso de caução pendente antes de confirmar (01/set/2026)
// ============================================================================

Then('a locação não deve ter sido rescindida', async function (this: CustomWorld) {
  const todos = await pagamentosDaLocacao(this);
  const temRescisao = todos.some((p: any) => p.payment_kind === 'termination');

  expect(
    temRescisao,
    'existe um Recebimento de Rescisão -- a rescisão foi aplicada mesmo respondendo "Não" ao aviso'
  ).toBe(false);
});

Then('a locação deve estar rescindida', async function (this: CustomWorld) {
  // recebimentoDeRescisao() já falha se não houver exatamente 1 Recebimento
  // de Rescisão -- é a prova de que a rescisão foi mesmo aplicada.
  await recebimentoDeRescisao(this);
});

Then('as parcelas de caução pendentes devem continuar pendentes', async function (this: CustomWorld) {
  const parcelas = await this.getDepositInstallments(this.rentalId!);
  const canceladas = parcelas.filter((p: any) => p.status === 'cancelled');

  expect(
    canceladas.length,
    'parcelas de caução foram canceladas mesmo respondendo "Não" ao aviso'
  ).toBe(0);

  const pendentes = parcelas.filter((p: any) => p.status === 'pending');
  expect(pendentes.length, 'a locação de teste deveria ter parcelas pendentes').toBeGreaterThan(0);
});

Then(/^as parcelas de caução pendentes\/parciais devem estar canceladas$/, async function (this: CustomWorld) {
  const parcelas = await this.getDepositInstallments(this.rentalId!);
  const naoPagas = parcelas.filter((p: any) => p.installment_number !== 1);

  expect(naoPagas.length, 'a locação de teste deveria ter parcelas de caução não pagas').toBeGreaterThan(0);

  for (const parcela of naoPagas) {
    expect(
      parcela.status,
      `parcela ${parcela.installment_number} deveria estar cancelada depois da rescisão, está "${parcela.status}"`
    ).toBe('cancelled');
  }
});

Then('a parcela de caução paga deve continuar paga', async function (this: CustomWorld) {
  const parcelas = await this.getDepositInstallments(this.rentalId!);
  const parcelaPaga = parcelas.find((p: any) => p.installment_number === 1);

  expect(parcelaPaga, 'parcela 1 de caução não existe na locação de teste').toBeTruthy();
  expect(parcelaPaga.status, 'a rescisão mexeu numa parcela de caução que já estava paga').toBe('paid');
});

// ============================================================================
// Regras de 14/nov/2026 (LEMOS APTO 22): três situações de data e trocar a
// data de uma rescisão já feita.
// ============================================================================



When(
  /^eu registrar de novo a rescisão em "([^"]+)" com a cláusula "([^"]+)"$/,
  async function (this: CustomWorld, dataSaidaBR: string, clausula: string) {
    // Locação já rescindida: reabre o diálogo (o filtro "Ativo" não a mostra).
    await abrirDialogoDeRescisao(this);
    await preencherEClicarConfirmar(this, dataSaidaBR, clausula);

    const aviso = this.page.locator('#termination-deposit-warning-dialog');
    if (await aviso.isVisible({ timeout: 3000 }).catch(() => false)) {
      await this.page.locator('#termination-deposit-warning-yes').click();
    }
    await expect(this.page.locator('#termination-date')).toBeHidden({ timeout: 45000 });
    await this.page.waitForTimeout(2000);
  }
);

Then('só deve existir a rescisão da data {string}', async function (this: CustomWorld, dataBR: string) {
  const iso = paraISO(dataBR);
  const todos = await pagamentosDaLocacao(this);
  const daRescisao = todos.filter((p: any) => !!p.termination_group_id && !p.contract_end);
  const grupos = new Set(daRescisao.map((p: any) => p.termination_group_id));
  expect(
    grupos.size,
    `sobrou rescisão antiga: grupos=${grupos.size} [${daRescisao.map((p: any) => `${p.due_date} ${p.payment_kind} R$ ${p.expected_amount}`).join(', ')}]`
  ).toBe(1);

  const rescisoes = todos.filter((p: any) => p.payment_kind === 'termination' && !p.contract_end);
  expect(rescisoes.length, 'deve existir 1 Recebimento de Rescisão só').toBe(1);
  expect(String(rescisoes[0].due_date)).toBe(iso);
});


/**
 * #168: o bloco "VALOR TOTAL DA RESCISÃO" saiu das telas (confundia os usuários).
 * Espera a Formação de Valores aparecer antes de conferir, para não passar só
 * porque a tela ainda não tinha carregado.
 */
Then('não devo ver o bloco {string}', async function (this: CustomWorld, titulo: string) {
  await expect(
    this.page.getByText('Caução Corrigido p/ Devolução').first(),
    'a Formação de Valores do Recebimento de Rescisão não carregou'
  ).toBeVisible({ timeout: 15000 });
  await expect(this.page.getByText(titulo, { exact: true }), `o bloco "${titulo}" ainda aparece na tela`).toHaveCount(0);
});

/**
 * #167: preparo — troca o caução gravado no Recebimento de Rescisão DO CENÁRIO
 * (dado criado pelo próprio teste) por um valor que a poupança nunca daria,
 * para provar que a tela mostra o gravado e não o recalculado.
 */
When('o caução gravado no Recebimento de Rescisão for {string}', async function (this: CustomWorld, valorBR: string) {
  const valor = Number(valorBR.replace(/\./g, '').replace(',', '.'));
  const rescisao = await recebimentoDeRescisao(this);
  const despesas = Number(rescisao.termination_additional_expenses || 0);
  const desconto = Number(rescisao.termination_discount || 0);
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ termination_corrected_deposit: -valor, expected_amount: -valor + despesas + desconto })
    .eq('id', rescisao.id);
  expect(error, `não consegui gravar o caução do Recebimento de Rescisão: ${error?.message}`).toBeNull();
});

Then('a linha {string} deve mostrar {string}', async function (this: CustomWorld, rotulo: string, valor: string) {
  const linha = this.page.locator('div.flex.justify-between.items-start', { hasText: rotulo }).first();
  await expect(linha, `a linha "${rotulo}" não apareceu`).toBeVisible({ timeout: 15000 });
  const texto = ((await linha.textContent()) || '').replace(/\s+/g, ' ');
  expect(texto, `a linha "${rotulo}" deveria mostrar ${valor}`).toContain(valor);
});

// ============================================================================
// RECIBO DO RECEBIMENTO DE RESCISÃO (#86)
// ============================================================================

/**
 * Marca o Recebimento de Rescisão do cenário como PAGO (direto no banco, é o preparo) e
 * abre o recibo dele pela tela de Recebimentos (aba "Recebimentos Pagos").
 */
When('abro o recibo do Recebimento de Rescisão depois de pago', { timeout: 90 * 1000 }, async function (this: CustomWorld) {
  const rescisao = await recebimentoDeRescisao(this);
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const hoje = new Date().toISOString().slice(0, 10);
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ status: 'paid', paid_amount: rescisao.expected_amount, payment_date: hoje })
    .eq('id', rescisao.id);
  expect(error, 'não consegui marcar a rescisão do cenário como paga').toBeNull();
  this.testData.rescisaoDoRecibo = { ...rescisao, status: 'paid' };

  await abrirRecebimentosDoInquilino(this, rescisao);
  await this.page.locator('#payments-tab-paid').click();
  await this.page.waitForTimeout(800);

  const linha = this.page.locator('tbody tr').filter({ hasText: this.tenantName! }).filter({ hasText: /Rescisão/ });
  await expect(linha.first(), 'não achei a linha do Recebimento de Rescisão pago na aba "Recebimentos Pagos"').toBeVisible({ timeout: 20000 });
  await linha.first().locator('[title^="Recibo"]').first().click();
  await expect(this.page.locator('#receipt-content'), 'o recibo da rescisão não abriu').toBeVisible({ timeout: 15000 });
});

/**
 * O recibo tem que listar CADA parte do valor que está gravada no detalhamento do
 * Recebimento de Rescisão (descrição + valor), em vez do modelo de aluguel comum.
 * A lista esperada vem do BANCO -- não é copiada do código.
 */
Then('o recibo deve listar cada parte do valor da rescisão gravada no banco', async function (this: CustomWorld) {
  const rescisao = this.testData.rescisaoDoRecibo;
  const partes = (Array.isArray(rescisao.breakdown) ? rescisao.breakdown : []).filter((i: any) => Math.abs(Number(i.amount)) > 0.009);
  expect(partes.length, 'o Recebimento de Rescisão do cenário não tem partes com valor para conferir').toBeGreaterThan(0);

  const recibo = this.page.locator('#receipt-content');
  for (const parte of partes) {
    const linha = recibo.locator('div.flex.justify-between').filter({ hasText: `${parte.description}:` }).first();
    await expect(
      linha,
      `o recibo da rescisão não lista "${parte.description}" (parece o modelo de aluguel comum). Recibo:\n${(await recibo.innerText()).replace(/\s+/g, ' ')}`
    ).toBeVisible({ timeout: 10000 });
    await expect(linha, `a linha "${parte.description}" do recibo não mostra ${formatarValorBR(Number(parte.amount))}`)
      .toContainText(formatarValorBR(Number(parte.amount)));
  }
});

// ============================================================================
// DEVOLUÇÃO PAGA APARECE NEGATIVA NA LISTA (#170)
// ============================================================================

/**
 * Marca o Recebimento de Rescisão como pago do jeito que a tela grava hoje em produção:
 * esperado NEGATIVO (devolução) e valor pago SEM sinal (o que saiu de fato).
 */
When('o Recebimento de Rescisão for pago como devolução ao inquilino', async function (this: CustomWorld) {
  const rescisao = await recebimentoDeRescisao(this);
  const esperado = Number(rescisao.expected_amount);
  expect(esperado, 'o Recebimento de Rescisão do cenário deveria ser uma devolução (valor negativo)').toBeLessThan(0);
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ status: 'paid', paid_amount: Math.abs(esperado), payment_date: rescisao.due_date })
    .eq('id', rescisao.id);
  expect(error, 'não consegui marcar a rescisão do cenário como paga').toBeNull();
  this.testData.rescisaoDevolvida = rescisao;
});

Then('na aba {string} o valor da rescisão aparece negativo e em vermelho', async function (this: CustomWorld, aba: string) {
  const rescisao = this.testData.rescisaoDevolvida;
  await abrirRecebimentosDoInquilino(this, rescisao);
  expect(aba).toBe('Recebimentos Pagos');
  await this.page.locator('#payments-tab-paid').click();
  await this.page.waitForTimeout(800);

  const linha = this.page.locator('tbody tr').filter({ hasText: this.tenantName! }).filter({ hasText: /Rescisão/ }).first();
  await expect(linha, 'não achei a linha do Recebimento de Rescisão pago').toBeVisible({ timeout: 20000 });

  const valorAbs = formatarValorBR(Math.abs(Number(rescisao.expected_amount)));
  const valor = linha.locator('span.font-bold').filter({ hasText: valorAbs }).first();
  await expect(valor, `a linha não mostra o valor ${valorAbs}`).toBeVisible();
  const texto = ((await valor.textContent()) || '').replace(/\s+/g, ' ');
  expect(texto, `a devolução deveria aparecer NEGATIVA, mas a linha mostrou "${texto}"`).toMatch(/-/);
  const classe = (await valor.getAttribute('class')) || '';
  expect(classe, `a devolução deveria estar em vermelho; classe: "${classe}"`).toMatch(/text-red-(500|600|700)/);
});

// ============================================================================
// HISTÓRICO E RECIBO DA RESCISÃO COM DEVOLUÇÃO (#190)
// ============================================================================

/**
 * Preparo (direto no banco): igual ao que a tela grava ao confirmar uma
 * devolução -- esperado NEGATIVO, pago SEM sinal e um registro no histórico
 * (partial_payments) com o valor SEM sinal (#170).
 */
When('o Recebimento de Rescisão for pago como devolução ao inquilino, com o pagamento no histórico', async function (
  this: CustomWorld
) {
  const rescisao = await recebimentoDeRescisao(this);
  const esperado = Number(rescisao.expected_amount);
  expect(esperado, 'o Recebimento de Rescisão do cenário deveria ser uma devolução (valor negativo)').toBeLessThan(0);
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const entrada = {
    amount: Math.abs(esperado),
    payment_date: rescisao.due_date,
    payment_time: '10:00:00',
    payment_method: 'pix',
    notes: '',
    attachments: [],
  };
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ status: 'paid', paid_amount: Math.abs(esperado), payment_date: rescisao.due_date, partial_payments: [entrada] })
    .eq('id', rescisao.id);
  expect(error, `não consegui marcar a rescisão do cenário como paga: ${error?.message}`).toBeNull();
  this.testData.rescisaoDevolvida = rescisao;
});

When('eu abrir o Recebimento de Rescisão pago', { timeout: 90 * 1000 }, async function (this: CustomWorld) {
  const rescisao = this.testData.rescisaoDevolvida;
  await abrirRecebimentosDoInquilino(this, rescisao);
  await this.page.locator('#payments-tab-paid').click();
  await this.page.waitForTimeout(800);
  const linha = this.page.locator('tbody tr').filter({ hasText: this.tenantName! }).filter({ hasText: /Rescisão/ }).first();
  await expect(linha, 'não achei a linha do Recebimento de Rescisão pago').toBeVisible({ timeout: 20000 });
  await linha.click();
  const dialogo = this.page.locator('#payments-manage-dialog');
  await expect(dialogo).toBeVisible({ timeout: 15000 });
  await expect(dialogo.getByText('Histórico de pagamentos parciais'), 'o histórico de pagamentos não apareceu').toBeVisible({
    timeout: 20000,
  });
});

Then('o histórico de pagamentos mostra a devolução com o sinal "-" e em vermelho', async function (this: CustomWorld) {
  const rescisao = this.testData.rescisaoDevolvida;
  const valor = this.page.locator('#payments-manage-dialog [data-testid="historico-parcial-valor"]').first();
  await expect(valor).toBeVisible({ timeout: 10000 });
  const esperado = `-R$ ${formatarValorBR(Math.abs(Number(rescisao.expected_amount)))}`;
  await expect(valor, `o histórico deveria mostrar ${esperado}`).toHaveText(esperado);
  await expect(valor, 'a devolução no histórico deveria estar em vermelho').toHaveClass(/text-red-600/);
});

When('eu abrir o recibo desse pagamento no histórico', async function (this: CustomWorld) {
  await this.page.locator('#payments-manage-dialog').getByRole('button', { name: 'Recibo', exact: true }).first().click();
  await expect(this.page.locator('#receipt-content'), 'o recibo do histórico não abriu').toBeVisible({ timeout: 15000 });
});

Then('o recibo se chama "RECIBO DE RESCISÃO" e diz que nós pagamos e o inquilino recebeu', async function (this: CustomWorld) {
  const recibo = this.page.locator('#receipt-content');
  await expect(recibo.locator('h1')).toHaveText('RECIBO DE RESCISÃO');
  const texto = this.page.locator('#recibo-rescisao-texto');
  await expect(texto).toContainText('Paguei ao(à) locatário(a)');
  await expect(texto).toContainText(this.tenantName!);
  await expect(texto).toContainText('que declara ter recebido');
  const inteiro = (await recibo.innerText()).replace(/\s+/g, ' ');
  expect(inteiro, 'o recibo de rescisão não pode falar de depósito de aluguel').not.toMatch(/dep[oó]sito de aluguel/i);
  expect(inteiro, 'o recibo de rescisão não pode começar com "Recebi"').not.toMatch(/Recebi d/);
  // O valor aparece SEM sinal (regra do Cadu): o sentido está no texto.
  const valorAbs = formatarValorBR(Math.abs(Number(this.testData.rescisaoDevolvida.expected_amount)));
  await expect(texto).toContainText(`R$ ${valorAbs}`);
  expect(inteiro).not.toContain(`-R$ ${valorAbs}`);
  expect(inteiro).not.toContain(`- R$ ${valorAbs}`);
});

Then('o recibo mostra o endereço com o complemento do imóvel e a data de início da locação', async function (this: CustomWorld) {
  const { supabaseAdmin } = await import('../helpers/database.helper');
  const rescisao = this.testData.rescisaoDevolvida;
  const { data: locacao, error } = await supabaseAdmin
    .from('rentals')
    .select('start_date, properties(complement, locations(street, number))')
    .eq('id', rescisao.rental_id)
    .single();
  expect(error, `não consegui ler a locação do cenário: ${error?.message}`).toBeNull();
  const imovel: any = (locacao as any).properties;
  const texto = this.page.locator('#recibo-rescisao-texto');
  await expect(texto).not.toContainText('NÃO INFORMADO');
  await expect(texto).not.toContainText('Data não informada');
  const [ano, mes, dia] = String((locacao as any).start_date).split('-');
  await expect(texto).toContainText(`${dia}/${mes}/${ano}`);
  if (imovel?.locations?.street) {
    const inicio = `${imovel.locations.street}${imovel.locations.number ? `, ${imovel.locations.number}` : ''}`;
    await expect(texto).toContainText(imovel.complement ? `${inicio}, ${imovel.complement}` : inicio);
  }
});

// ============================================================================
// RESCISÃO EM UM RECEBIMENTO SÓ (#175, regra do Cadu de 09/dez/2026)
// ============================================================================

Then('deve existir um único Recebimento de Rescisão, vencendo na data da rescisão, sem número de parcela', async function (
  this: CustomWorld
) {
  const todos = await pagamentosDaLocacao(this);
  const alugueisDaRescisao = todos.filter(
    (p: any) => !!p.termination_group_id && (p.payment_kind ?? 'rent') !== 'termination'
  );
  expect(
    alugueisDaRescisao.length,
    `a rescisão ainda criou/alterou recebimento de aluguel: [${alugueisDaRescisao.map((p: any) => `${p.due_date} R$ ${p.expected_amount}`).join(', ')}]`
  ).toBe(0);
  const rescisao = await recebimentoDeRescisao(this);
  expect(String(rescisao.due_date), 'vencimento do Recebimento de Rescisão').toBe(this.testData.dataRescisao);
  expect(rescisao.installment, 'o Recebimento de Rescisão não é parcela de aluguel').toBeNull();
});

Then(/^o Recebimento de Rescisão deve detalhar "([^"]+)" com (-?[\d.,]+)$/, async function (
  this: CustomWorld,
  rotulo: string,
  valorTexto: string
) {
  const esperado = paraNumero(valorTexto.replace(/^-/, '')) * (valorTexto.startsWith('-') ? -1 : 1);
  const rescisao = await recebimentoDeRescisao(this);
  const linhas = linhasDoBreakdown(rescisao.breakdown);
  const linha = linhas.find((l: any) => rotuloNormalizado(l.description || '') === rotulo);
  expect(linha, `linha "${rotulo}" não está no Recebimento de Rescisão. Linhas: [${linhas.map((l: any) => l.description).join(' | ')}]`).toBeTruthy();
  expect(Number(linha.amount)).toBeCloseTo(esperado, 2);
});

Then('o Recebimento de Rescisão não deve ter linha de {string}', async function (this: CustomWorld, rotulo: string) {
  const rescisao = await recebimentoDeRescisao(this);
  const linhas = linhasDoBreakdown(rescisao.breakdown).map((l: any) => rotuloNormalizado(l.description || ''));
  expect(linhas, `linhas: [${linhas.join(' | ')}]`).not.toContain(rotulo);
});

/** Soma das 3 colunas que entram nas taxas (aluguel/vaga proporcional + multa). */
function parteNasTaxas(rescisao: any): number {
  return (
    Number(rescisao.termination_proportional_rent || 0) +
    Number(rescisao.termination_proportional_garage || 0) +
    Number(rescisao.termination_penalty || 0)
  );
}

Then(/^a parte do Recebimento de Rescisão que entra nas taxas deve ser (-?[\d.,]+)$/, async function (
  this: CustomWorld,
  valorTexto: string
) {
  const esperado = paraNumero(valorTexto.replace(/^-/, '')) * (valorTexto.startsWith('-') ? -1 : 1);
  const rescisao = await recebimentoDeRescisao(this);
  expect(rescisao.termination_penalty, 'a Rescisão não gravou as colunas da parte que entra nas taxas (#175)').not.toBeUndefined();
  expect(parteNasTaxas(rescisao)).toBeCloseTo(esperado, 2);
});

Then('caução, despesas e desconto não devem entrar nessa parte', async function (this: CustomWorld) {
  const rescisao = await recebimentoDeRescisao(this);
  const linhas = linhasDoBreakdown(rescisao.breakdown);
  const somaDasLinhasDeReceita = linhas
    .filter((l: any) => /^(Aluguel - Valor Proporcional|Vaga Garagem - Valor Proporcional|Multa Rescisória)/.test(String(l.description)))
    .reduce((s: number, l: any) => s + Number(l.amount || 0), 0);
  // A parte nas taxas é exatamente aluguel + vaga + multa...
  expect(parteNasTaxas(rescisao)).toBeCloseTo(somaDasLinhasDeReceita, 2);
  // ...e o caução (negativo) está no total, mas fora dela.
  expect(Number(rescisao.termination_corrected_deposit)).toBeLessThan(0);
  expect(Number(rescisao.expected_amount)).toBeCloseTo(
    parteNasTaxas(rescisao) +
      Number(rescisao.termination_corrected_deposit || 0) +
      Number(rescisao.termination_additional_expenses || 0) +
      Number(rescisao.termination_discount || 0),
    2
  );
});

Then('o recebimento de aluguel do mês não deve existir mais', async function (this: CustomWorld) {
  const antigo = this.testData.recebimentoDoMes;
  expect(antigo, 'o cenário não criou o recebimento do mês').toBeTruthy();
  const todos = await pagamentosDaLocacao(this);
  const [ano, mes] = String(antigo.due_date).split('-');
  const doMes = todos.filter(
    (p: any) => (p.payment_kind ?? 'rent') === 'rent' && p.reference_month === mes && p.reference_year === ano
  );
  expect(
    doMes.length,
    `o recebimento de aluguel de ${mes}/${ano} devia ter sido apagado (saída antes do vencimento): [${doMes.map((p: any) => `${p.due_date} ${p.status} R$ ${p.expected_amount}`).join(', ')}]`
  ).toBe(0);
});

Then('o recebimento do mês deve continuar {string}, intocado', async function (this: CustomWorld, situacao: string) {
  const antigo = this.testData.recebimentoDoMes;
  expect(antigo, 'o cenário não criou o recebimento do mês').toBeTruthy();
  const todos = await pagamentosDaLocacao(this);
  const atual = todos.find((p: any) => p.id === antigo.id);
  expect(atual, 'o recebimento do mês sumiu').toBeTruthy();
  const status = /parcial/i.test(situacao) ? 'partial' : /pag/i.test(situacao) ? 'paid' : 'pending';
  expect(atual.status).toBe(status);
  expect(Number(atual.expected_amount)).toBeCloseTo(Number(antigo.expected_amount), 2);
  expect(String(atual.due_date), 'o vencimento do recebimento do mês não pode mudar').toBe(String(antigo.due_date));
  expect(atual.termination_group_id, 'o recebimento do mês não pode ficar ligado à rescisão').toBeNull();
  const linhas = linhasDoBreakdown(atual.breakdown).map((l: any) => String(l.description || ''));
  expect(linhas.some((l: string) => /Proporcional|Multa Rescis/.test(l)), `linhas: ${linhas.join(' | ')}`).toBe(false);
});

Then('o Recebimento de Rescisão deve estar no mês da rescisão', async function (this: CustomWorld) {
  const rescisao = await recebimentoDeRescisao(this);
  const { mes, ano } = this.testData.periodoRescisao;
  expect(rescisao.reference_month).toBe(mes);
  expect(rescisao.reference_year).toBe(ano);
});

Then('a parte de aluguel da rescisão deve aparecer na aba {string}', async function (this: CustomWorld, aba: string) {
  const rescisao = await recebimentoDeRescisao(this);
  const valor = formatarValorBR(parteNasTaxas(rescisao));
  await abrirAbaFinanceiro(this, aba);
  const linha = this.page.locator('tr').filter({ hasText: this.tenantName! }).filter({ hasText: valor });
  await expect(linha.first(), `a aba "${aba}" não mostra a parte de aluguel da rescisão (R$ ${valor})`).toBeVisible({ timeout: 15000 });
});

Then('a parcela do mês NÃO deve ter a etiqueta {string}', async function (this: CustomWorld, etiqueta: string) {
  const antigo = this.testData.recebimentoDoMes;
  if (!(await this.page.locator('#payments-search-input').isVisible().catch(() => false))) {
    await abrirRecebimentosDoInquilino(this, antigo);
  }
  const linha = linhaDoRecebimento(this, antigo);
  await expect(linha, 'a parcela do mês não aparece na página de Recebimentos').toBeVisible({ timeout: 15000 });
  await expect(
    linha.getByText(etiqueta, { exact: true }),
    `a parcela do mês (R$ ${formatarValorBR(Number(antigo.expected_amount))}) está com a etiqueta "${etiqueta}", que é do Recebimento de Rescisão`
  ).toHaveCount(0);
});

Then('deve existir a parcela de aluguel de {string}, cheia e pendente, vencendo no dia normal', async function (
  this: CustomWorld,
  periodo: string
) {
  const [mes, ano] = periodo.split('/');
  const todos = await pagamentosDaLocacao(this);
  const doMes = todos.filter(
    (p: any) => (p.payment_kind ?? 'rent') === 'rent' && p.reference_month === mes && p.reference_year === ano
  );
  expect(doMes.length, `esperava 1 parcela de ${periodo}, achei ${doMes.length}`).toBe(1);
  const parcela = doMes[0];
  const dia = String(this.testData.diaVencimento).padStart(2, '0');
  expect(parcela.status).toBe('pending');
  expect(String(parcela.due_date)).toBe(`${ano}-${mes}-${dia}`);
  expect(Number(parcela.expected_amount)).toBeCloseTo(Number(this.testData.aluguel) + Number(this.testData.garagem || 0), 2);
  expect(parcela.termination_group_id).toBeNull();
});

// ============================================================================
// CAMPOS DE VALOR NEGATIVOS (10/dez/2026, pedido do Cadu)
// ============================================================================

/**
 * O Valor a Pagar da rescisão é preenchido sozinho com o total. Quando o total
 * é uma devolução ao inquilino (negativo), o "-" sumia: a máscara antiga só
 * lia dígitos e o campo mostrava R$ 5.121,36 em preto. Agora tem que vir
 * "-R$ 5.121,36" e em vermelho (src/lib/campoValor.ts).
 */
Then('o campo "Valor a Pagar" mostra a devolução com o sinal "-" e em vermelho', async function (this: CustomWorld) {
  const rescisao = await recebimentoDeRescisao(this);
  const esperado = Number(rescisao.expected_amount);
  expect(esperado, 'o Recebimento de Rescisão do cenário deveria ser uma devolução (valor negativo)').toBeLessThan(0);

  // O campo mostra o total da "Formação de Valores" da tela, que pode somar
  // multa/juros por atraso (#141) ao valor gravado -- por isso confere o
  // formato com o "-" (o bug era o sinal sumir), não o número exato do banco
  // (CI do PR 188: banco -1.962,76, tela -1.708,77 com juros do atraso).
  const campo = this.page.locator('#amount_to_pay');
  await expect(
    campo,
    'o Valor a Pagar da devolução deveria vir preenchido com o "-" colado no R$ (ex.: -R$ 1.708,77)'
  ).toHaveValue(/^-R\$ \d{1,3}(\.\d{3})*,\d{2}$/, { timeout: 15000 });
  await expect(campo, 'o Valor a Pagar negativo deveria estar em vermelho').toHaveClass(/text-red-600/);
});
