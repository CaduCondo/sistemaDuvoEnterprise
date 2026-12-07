/**
 * Evidência de cada cenário, tirada NO PASSO DE VALIDAÇÃO (issue #159).
 *
 * Regra do Cadu (07/dez/2026): "a evidência é o momento em que se prova que
 * a finalidade do teste, do título, do cenário, está sendo provada na
 * imagem". Antes a foto era tirada no fim do cenário, sempre da tela -- e em
 * 77 dos 252 cenários a validação é feita direto no banco de dados (ex.: "a
 * parcela 1 tem status pending"), então a foto mostrava só o painel inicial.
 *
 * Agora, logo depois do ÚLTIMO passo de validação ("Então"/"E" do fim):
 *  - validação NA TELA  -> foto da tela naquele instante;
 *  - validação NOS DADOS -> "ficha de conferência": uma imagem com o que foi
 *    conferido e os dados lidos do banco naquele instante (locação,
 *    recebimentos, parcelas de caução) e as respostas do servidor guardadas
 *    pelo cenário. Se a tela também estiver mostrando algo do cenário (não é
 *    só o painel inicial), a foto dela vai junto.
 *
 * Cada evidência é anexada com a legenda "📷 Evidência do passo: <passo>" --
 * é por ela que o relatório (scripts/ci/lib/relatorioCucumber.cjs) sabe em
 * qual passo mostrar a imagem.
 */
import type { Pickle, PickleStep } from '@cucumber/messages';
import { CustomWorld } from '../support/world';
import DatabaseHelper from './database.helper';
import { tipoDaValidacao } from './classificarPassos';

export const LEGENDA_EVIDENCIA = '📷 Evidência do passo: ';

/** O último passo "Então/E" do cenário -- é nele que a evidência é tirada. */
export function ultimoPassoDeValidacao(pickle: Pickle): PickleStep | undefined {
  const validacoes = pickle.steps.filter((s) => String(s.type) === 'Outcome');
  return validacoes[validacoes.length - 1];
}

/**
 * A tela só serve de prova se mostra algo do cenário. O painel inicial logo
 * depois do login não prova nada -- a não ser que o cenário seja sobre ele.
 */
function telaMostraAlgoDoCenario(world: CustomWorld, pickle: Pickle): boolean {
  if (!world.page || world.page.isClosed()) return false;
  let caminho = '';
  try {
    caminho = new URL(world.page.url()).pathname;
  } catch {
    return false;
  }
  if (!caminho || world.page.url() === 'about:blank') return false;
  if (caminho === '/dashboard' || caminho === '/') {
    const textos = pickle.steps.map((s) => s.text).join(' ');
    return /dashboard|painel|kpi|indicador/i.test(textos);
  }
  return true;
}

function escapar(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const SEGREDO = /token|senha|password|secret|chave|key|jwt|cookie|hash/i;

/** Dado guardado pelo cenário -> texto curto e seguro (sem segredos, sem objetos de tela). */
function resumirValor(v: any, profundidade = 0): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'function') return null;
  if (typeof v !== 'object') return String(v).slice(0, 200);
  if (Buffer.isBuffer(v)) return `(arquivo de ${v.length} bytes)`;
  const tipo = v.constructor?.name;
  if (tipo && tipo !== 'Object' && tipo !== 'Array') return null; // Locator, Page, Response...
  if (profundidade > 2) return null;
  try {
    const json = JSON.stringify(v, (k, x) => (k && SEGREDO.test(k) ? '***' : x));
    return json && json.length > 600 ? json.slice(0, 600) + '…' : json;
  } catch {
    return null;
  }
}

type Tabela = { titulo: string; colunas: string[]; linhas: any[] };

const COLUNAS = {
  rentals: ['status', 'is_active', 'start_date', 'end_date', 'rent_value', 'rent_due_day', 'deposit_value', 'returned_deposit_amount', 'has_partner_broker', 'partner_broker_value'],
  payments: ['reference_month', 'reference_year', 'due_date', 'expected_amount', 'paid_amount', 'status', 'payment_kind', 'late_fee', 'interest', 'discount_amount', 'pix_code', 'payment_date'],
  deposit_installments: ['installment_number', 'installment_total', 'amount', 'due_date', 'status', 'paid_amount', 'pix_code', 'partner_commission', 'internal_commission'],
};

/** Só as colunas que têm algum valor (deixa a ficha legível). */
function colunasComValor(colunas: string[], linhas: any[]) {
  return colunas.filter((c) => linhas.some((l) => l[c] !== null && l[c] !== undefined && l[c] !== ''));
}

async function lerDadosDoBanco(world: CustomWorld): Promise<Tabela[]> {
  const tabelas: Tabela[] = [];
  const rentalId = world.rentalId || world.testData?.rentalId || world.testData?.locacaoAtivaId;
  if (!rentalId) return tabelas;
  try {
    const locacao = await DatabaseHelper.getRental(String(rentalId));
    if (locacao) tabelas.push({ titulo: 'Locação', colunas: colunasComValor(COLUNAS.rentals, [locacao]), linhas: [locacao] });
  } catch {
    /* locação já apagada pelo cenário -- segue sem ela */
  }
  try {
    const recebimentos = (await DatabaseHelper.getPaymentsByRental(String(rentalId))).slice(0, 40);
    if (recebimentos.length) {
      tabelas.push({ titulo: 'Recebimentos', colunas: colunasComValor(COLUNAS.payments, recebimentos), linhas: recebimentos });
    }
  } catch {
    /* sem recebimentos */
  }
  try {
    const parcelas = await DatabaseHelper.getDepositInstallments(String(rentalId));
    if (parcelas.length) {
      tabelas.push({ titulo: 'Parcelas de caução', colunas: colunasComValor(COLUNAS.deposit_installments, parcelas), linhas: parcelas });
    }
  } catch {
    /* sem caução */
  }
  return tabelas;
}

function htmlDaFicha(pickle: Pickle, ate: PickleStep, tabelas: Tabela[], dadosDoCenario: [string, string][]) {
  const passos: string[] = [];
  for (const s of pickle.steps) {
    if (String(s.type) === 'Outcome') {
      const tabela = s.argument?.dataTable?.rows
        ?.map((r) => `<div class="dt">${r.cells.map((c) => escapar(c.value)).join(' | ')}</div>`)
        .join('') || '';
      passos.push(`<li>✅ ${escapar(s.text)}${tabela}</li>`);
    }
    if (s.id === ate.id) break;
  }
  const blocos = tabelas
    .map(
      (t) => `<h3>${escapar(t.titulo)}</h3><table><tr>${t.colunas.map((c) => `<th>${escapar(c)}</th>`).join('')}</tr>${t.linhas
        .map((l) => `<tr>${t.colunas.map((c) => `<td>${escapar(l[c] ?? '')}</td>`).join('')}</tr>`)
        .join('')}</table>`
    )
    .join('');
  const dados = dadosDoCenario.length
    ? `<h3>Dados e respostas guardados pelo cenário</h3><table>${dadosDoCenario
        .map(([k, v]) => `<tr><th>${escapar(k)}</th><td class="mono">${escapar(v)}</td></tr>`)
        .join('')}</table>`
    : '';
  const quando = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font-family:Arial,Helvetica,sans-serif;margin:0;padding:24px;background:#f5f7fb;color:#1f2937;width:1100px}
    .card{background:#fff;border:1px solid #d1d5db;border-radius:10px;padding:20px}
    h1{font-size:18px;margin:0 0 4px} h2{font-size:15px;margin:0 0 14px;color:#374151;font-weight:normal}
    h3{font-size:14px;margin:18px 0 6px;color:#1e40af}
    .selo{display:inline-block;background:#dcfce7;color:#166534;border-radius:6px;padding:3px 8px;font-size:12px;font-weight:bold}
    ul{margin:6px 0 0 0;padding-left:18px} li{margin:4px 0;font-size:14px}
    .dt{font-family:monospace;font-size:12px;color:#4b5563;margin-left:18px}
    table{border-collapse:collapse;font-size:12px;width:100%} th,td{border:1px solid #e5e7eb;padding:4px 6px;text-align:left;vertical-align:top}
    th{background:#f3f4f6} .mono{font-family:monospace;word-break:break-all}
    .rodape{margin-top:14px;font-size:11px;color:#6b7280}
  </style></head><body><div class="card">
    <span class="selo">CONFERÊNCIA NOS DADOS</span>
    <h1>${escapar(pickle.name)}</h1>
    <h2>Esta validação é feita direto no banco de dados / na resposta do servidor (não numa tela). Abaixo, o que foi conferido e os dados lidos naquele instante.</h2>
    <h3>O que foi conferido</h3><ul>${passos.join('')}</ul>
    ${blocos}${dados}
    <div class="rodape">Gerado pelo teste automático em ${escapar(quando)} (horário de Brasília).</div>
  </div></body></html>`;
}

async function fotoDaFicha(world: CustomWorld, html: string): Promise<Buffer | null> {
  if (!world.context) return null;
  const pagina = await world.context.newPage();
  try {
    await pagina.setViewportSize({ width: 1150, height: 200 });
    await pagina.setContent(html, { waitUntil: 'domcontentloaded' });
    return await pagina.screenshot({ fullPage: true, type: 'jpeg', quality: 70 });
  } finally {
    await pagina.close().catch(() => {});
  }
}

/** Tira e anexa a evidência do passo de validação (cenário que passou). */
export async function evidenciarValidacao(world: CustomWorld, pickle: Pickle, passo: PickleStep) {
  const tipo = tipoDaValidacao(passo.text);
  const legenda = `${LEGENDA_EVIDENCIA}${passo.text}`;
  const telaServe = telaMostraAlgoDoCenario(world, pickle);

  // Foto da tela: sempre que a validação é na tela; e também na validação de
  // dados quando a tela está mostrando algo do próprio cenário.
  if (tipo === 'tela' || telaServe) {
    const foto = await world.page.screenshot({ fullPage: true, type: 'jpeg', quality: 45 });
    world.attach(foto, 'image/jpeg');
    world.attach(`${legenda} — tela no momento da validação.`, 'text/plain');
  }

  if (tipo === 'dados') {
    const tabelas = await lerDadosDoBanco(world);
    const dados: [string, string][] = [];
    for (const [k, v] of Object.entries(world.testData || {})) {
      if (k === 'scenarioName' || SEGREDO.test(k)) continue;
      const texto = resumirValor(v);
      if (texto !== null && texto !== '') dados.push([k, texto]);
      if (dados.length >= 25) break;
    }
    const ficha = await fotoDaFicha(world, htmlDaFicha(pickle, passo, tabelas, dados));
    if (ficha) {
      world.attach(ficha, 'image/jpeg');
      world.attach(`${legenda} — conferência nos dados (banco / servidor).`, 'text/plain');
    }
  }
}
