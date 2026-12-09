import { supabase } from "@/integrations/supabase/client";
import { parseISO, getMonth, getYear } from "date-fns";
import { calculateCorrectedDeposit } from "./igpmService";
import { acaoNoRecebimentoDoMes, diasDoProporcional, montarRescisao } from "@/lib/rescisaoUnica";

export interface TerminationData {
  rentalId: string;
  terminationDate: string;
  penaltyAmount: number;
  depositAmount: number;
  paymentDay: number;
  monthlyRent: number;
  /**
   * Valor mensal da garagem. ⚠️ Até 24/ago/2026 este campo não existia, e a
   * garagem simplesmente não entrava na conta da rescisão — sumia da
   * cobrança em todo imóvel que tinha vaga. Ver #49 e
   * docs/tickets/rescisao-caucao.md, decisão 5.
   */
  garageValue?: number;
  /** Despesas adicionais cobradas do inquilino na rescisao. Positivo. */
  additionalExpenses?: number;
  /** Desconto concedido ao inquilino. O usuario digita so o numero; gravamos negativo. */
  discount?: number;
}

/** Dia de vencimento dentro de um mês (dia 31 em mês curto vira o último dia). */
function dataDeVencimento(ano: number, mes: number, dia: number): string {
  const ultimo = new Date(ano, mes, 0).getDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

const ehLinhaDaRescisao = (descricao: string) =>
  descricao.startsWith("Aluguel Proporcional") ||
  descricao.startsWith("Garagem Proporcional") ||
  descricao.startsWith("Multa Rescisória");

/**
 * ⚠️ 14/nov/2026 — bug de produção (LEMOS APTO 22). Quando o corretor trocava
 * a data de uma rescisão já feita, o sistema rodava a rescisão de novo SEM
 * reconhecer a anterior: os recebimentos da rescisão antiga ficavam, e nascia
 * outro conjunto para a data nova (3 rescisões e parcelas fantasmas).
 *
 * Esta função DESFAZ a rescisão anterior da locação, se houver:
 *   - apaga o Recebimento de Rescisão (caução) e os recebimentos de aluguel
 *     criados só pela rescisão (proporcional/multa sem número de parcela);
 *   - devolve a parcela que a rescisão tinha alterado ao que era: tira as
 *     linhas de proporcional e multa e volta o vencimento ao dia normal.
 * Se algum recebimento da rescisão antiga já tem pagamento, NÃO desfaz: devolve
 * erro, porque apagar dinheiro já recebido seria perder registro financeiro.
 * Devolve quantos recebimentos foram apagados (0 = não havia rescisão anterior).
 */
export async function desfazerRescisaoAnterior(
  rentalId: string,
  paymentDay: number,
  monthlyRent: number,
  garageValue: number
): Promise<number> {
  const { data: marcados, error } = await (supabase as any)
    .from("payments")
    .select("*")
    .eq("rental_id", rentalId)
    .not("termination_group_id", "is", null);
  if (error) throw error;

  // Fim de contrato programado (contract_end) tem outra rotina; não é rescisão.
  const daRescisao = (marcados || []).filter((p: any) => !p.contract_end);
  if (daRescisao.length === 0) return 0;

  const criadosPelaRescisao = daRescisao.filter(
    (p: any) => p.payment_kind === "termination" || p.installment === null || p.installment === undefined
  );
  const parcelasAlteradas = daRescisao.filter((p: any) => !criadosPelaRescisao.includes(p));

  const comPagamento = criadosPelaRescisao.filter(
    (p: any) => p.status === "paid" || p.status === "partial" || Number(p.paid_amount || 0) > 0
  );
  if (comPagamento.length > 0) {
    throw new Error(
      "Esta locação já tem uma rescisão com recebimento pago. Não dá para refazer a rescisão " +
        "sem perder o registro do pagamento — desfaça o pagamento primeiro."
    );
  }

  const ids = criadosPelaRescisao.map((p: any) => p.id);
  if (ids.length > 0) {
    const { error: erroApagar } = await (supabase as any).from("payments").delete().in("id", ids);
    if (erroApagar) throw erroApagar;
  }

  for (const parcela of parcelasAlteradas) {
    const atuais: any[] = Array.isArray(parcela.breakdown) ? parcela.breakdown : [];
    const linhas = atuais.filter((l: any) => !ehLinhaDaRescisao(String(l?.description || "")));
    const temAluguelCheio = linhas.some((l: any) => /^Aluguel/.test(String(l?.description || "")));
    if (!temAluguelCheio) {
      linhas.unshift(
        ...(garageValue > 0
          ? [
              { description: "Aluguel", amount: monthlyRent, type: "addition" },
              { description: "Garagem", amount: garageValue, type: "addition" },
            ]
          : [{ description: "Aluguel", amount: monthlyRent, type: "addition" }])
      );
    }
    const total = Math.round(linhas.reduce((soma: number, l: any) => soma + Number(l?.amount || 0), 0) * 100) / 100;
    const notas = String(parcela.notes || "");

    const { error: erroRestaurar } = await (supabase as any)
      .from("payments")
      .update({
        due_date: dataDeVencimento(Number(parcela.reference_year), Number(parcela.reference_month), paymentDay),
        expected_amount: total,
        breakdown: linhas,
        termination_group_id: null,
        notes: notas.startsWith("Rescisão de Contrato") ? null : parcela.notes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", parcela.id);
    if (erroRestaurar) throw erroRestaurar;
  }

  return ids.length;
}

/**
 * A rescisão anterior apagou as parcelas dos meses seguintes. Se a data nova é
 * MAIS TARDE, esses meses precisam voltar a existir (como parcelas normais,
 * pendentes) até o mês da nova rescisão. A numeração é refeita no fim.
 */
async function recriarParcelasAteOMes(
  rentalId: string,
  paymentDay: number,
  monthlyRent: number,
  garageValue: number,
  ano: number,
  mes: number
): Promise<void> {
  const { data: regulares, error } = await (supabase as any)
    .from("payments")
    .select("due_date, payment_kind, contract_end, termination_group_id")
    .eq("rental_id", rentalId)
    .order("due_date", { ascending: true });
  if (error) throw error;

  const parcelas = (regulares || []).filter(
    (p: any) => (p.payment_kind || "rent") === "rent" && !p.contract_end && !p.termination_group_id
  );
  if (parcelas.length === 0) return;

  const ultima = String(parcelas[parcelas.length - 1].due_date);
  let a = Number(ultima.slice(0, 4));
  let m = Number(ultima.slice(5, 7));

  const novas: any[] = [];
  for (;;) {
    m += 1;
    if (m > 12) {
      m = 1;
      a += 1;
    }
    if (a > ano || (a === ano && m > mes)) break;
    const linhas =
      garageValue > 0
        ? [
            { description: "Aluguel", amount: monthlyRent, type: "addition" },
            { description: "Garagem", amount: garageValue, type: "addition" },
          ]
        : [{ description: "Aluguel", amount: monthlyRent, type: "addition" }];
    novas.push({
      rental_id: rentalId,
      due_date: dataDeVencimento(a, m, paymentDay),
      expected_amount: monthlyRent + garageValue,
      reference_month: String(m).padStart(2, "0"),
      reference_year: String(a),
      status: "pending",
      installment: 9999, // numerado de verdade no PASSO 8
      payment_kind: "rent",
      contract_end: false,
      breakdown: linhas,
    });
  }

  if (novas.length > 0) {
    const { error: erroInserir } = await (supabase as any).from("payments").insert(novas);
    if (erroInserir) throw erroInserir;
  }
}

/**
 * Processa a rescisão de contrato.
 *
 * Desde a #175 (09/dez/2026) a rescisão gera UM Recebimento de Rescisão só
 * (caução, despesas, aluguel/vaga proporcional, multa e desconto). O que
 * acontece com o recebimento do mês está no PASSO 5; a conta, em
 * src/lib/rescisaoUnica.ts. Rescisões antigas (2 recebimentos, #49) continuam
 * sendo desfeitas por desfazerRescisaoAnterior quando a data é trocada.
 */
export async function processContractTermination(data: TerminationData): Promise<void> {
  console.log("\n".repeat(3));
  console.log("═".repeat(80));
  console.log("🚀 INICIO processContractTermination - VERSÃO COM NOVAS REGRAS DE VENCIMENTO");
  console.log("═".repeat(80));
  console.log("Dados recebidos:", JSON.stringify(data, null, 2));

  const { 
    rentalId, 
    terminationDate, 
    penaltyAmount, 
    depositAmount,
    paymentDay,
    monthlyRent,
    garageValue = 0,
    additionalExpenses = 0,
    discount = 0
  } = data;

  // ==========================================
  // PASSO 0: Tirar o fim de contrato "programado" (03/out/2026)
  //
  // Desde a regra de fim de contrato (#108), toda locação já nasce com o
  // proporcional final e o recebimento de Fim de Contrato vencendo na data
  // fim. A rescisão cria os recebimentos dela -- então os programados, se
  // ainda não foram pagos, saem antes, para não ficar cobrança em dobro.
  // ==========================================
  {
    const { apagarFimDeContratoPendente } = await import("./rentalUpdateService");
    await apagarFimDeContratoPendente(rentalId);
  }

  // ==========================================
  // PASSO 0B: Se a locação já foi rescindida, desfazer a rescisão anterior
  // (o corretor trocou a data) e refazer tudo com a data nova.
  // ==========================================
  const rescisaoAnteriorDesfeita = await desfazerRescisaoAnterior(rentalId, paymentDay, monthlyRent, garageValue);
  if (rescisaoAnteriorDesfeita > 0) {
    console.log(`  ♻️ Rescisão anterior desfeita (${rescisaoAnteriorDesfeita} recebimentos apagados). Refazendo com a data nova.`);
    const dataNova = parseISO(terminationDate);
    await recriarParcelasAteOMes(rentalId, paymentDay, monthlyRent, garageValue, getYear(dataNova), getMonth(dataNova) + 1);
  }

  // ==========================================
  // PASSO 1: Determinar o mês da rescisão
  // ==========================================
  console.log("\n📅 PASSO 1: Determinar mês da rescisão");
  
  const terminationDateObj = parseISO(terminationDate);
  const terminationMonth = getMonth(terminationDateObj) + 1; // 1-12
  const terminationYear = getYear(terminationDateObj);
  const terminationDay = terminationDateObj.getDate();
  
  console.log(`  Data de rescisão: ${terminationDate}`);
  console.log(`  Mês/Ano: ${terminationMonth}/${terminationYear}`);
  console.log(`  Dia: ${terminationDay}`);
  console.log(`  Dia de vencimento: ${paymentDay}`);

  // ==========================================
  // PASSO 4: Calcular caução corrigido
  // ==========================================
  console.log("\n💰 PASSO 4: Calcular caução corrigido pelo IGPM");
  
  // `(supabase as any)`: os tipos gerados ainda não conhecem original_end_date.
  const rentalStartDate: { data: any } = await (supabase as any)
    .from("rentals")
    .select("start_date, property_id, end_date, original_end_date")
    .eq("id", rentalId)
    .single();

  const startDate = rentalStartDate.data?.start_date || terminationDate;

  // ⚠️ A correcao incide sobre o que o inquilino EFETIVAMENTE PAGOU, e nao
  // sobre o valor contratado. Decisao 4 do ticket (docs/tickets/rescisao-caucao.md):
  // se o caucao foi contratado em 3 parcelas e so 2 foram pagas, devolve-se
  // sobre as 2. Se nao foi pago nada, nao ha o que devolver.
  const { data: parcelasCaucao, error: erroParcelas } = await supabase
    .from("deposit_installments")
    .select("paid_amount, amount, status")
    .eq("rental_id", rentalId);

  if (erroParcelas) {
    console.error("  ❌ Erro ao buscar parcelas de caucao:", erroParcelas);
    throw erroParcelas;
  }

  // ⚠️ DEFEITO CORRIGIDO EM 27/ago/2026 — a rescisao nascia ZERADA.
  //
  // Somava so `paid_amount`. Existe um defeito antigo em que a parcela de
  // caucao era marcada como PAGA sem que o valor pago fosse gravado junto
  // (markDepositInstallmentAsPaid gravava status e data, mas nao o valor) —
  // ficava "paga por R$ 0,00". Com todas as parcelas assim, a soma dava
  // zero, a devolucao dava zero, e o Recebimento de Rescisao nascia com
  // valor R$ 0,00 — foi exatamente o que o Cadu viu na tela.
  //
  // Uma parcela marcada como paga valendo zero e um dado inconsistente, nao
  // um pagamento de zero reais. Nesse caso vale o valor da propria parcela.
  //
  // A causa de raiz esta no BANCO e e corrigida pelo passo 4 do
  // docs/tickets/PROD-rescisao-49.sql (o UPDATE que preenche paid_amount das
  // parcelas pagas). Esta defesa aqui existe para que uma base que ainda nao
  // recebeu aquela correcao nao gere rescisao zerada em silencio.
  const caucaoPago = (parcelasCaucao || []).reduce((soma, parcela: any) => {
    const valorPago = Number(parcela.paid_amount || 0);
    const valorDaParcela = Number(parcela.amount || 0);

    if (parcela.status === "paid" && valorPago === 0 && valorDaParcela > 0) {
      console.warn(
        `  ⚠️ Parcela de caucao marcada como PAGA com valor R$ 0,00. ` +
        `Usando o valor da parcela (R$ ${valorDaParcela.toFixed(2)}). ` +
        `Rode o passo 4 de docs/tickets/PROD-rescisao-49.sql neste banco.`
      );
      return soma + valorDaParcela;
    }

    return soma + valorPago;
  }, 0);

  console.log(`  Caucao contratado: R$ ${depositAmount.toFixed(2)}`);
  console.log(`  Caucao efetivamente pago: R$ ${caucaoPago.toFixed(2)} (${(parcelasCaucao || []).length} parcelas)`);

  const igpmCorrection = calculateCorrectedDeposit(
    caucaoPago,
    startDate,
    terminationDate
  );

  const correctedDeposit = igpmCorrection.correctedAmount;

  console.log(`  Valor base da correcao: R$ ${caucaoPago.toFixed(2)}`);
  console.log(`  Meses ativos: ${igpmCorrection.months}`);
  console.log(`  IGPM acumulado: ${igpmCorrection.poupancaPercentage.toFixed(2)}%`);
  console.log(`  Valor corrigido: R$ ${correctedDeposit.toFixed(2)}`);

  // ==========================================
  // PASSO 4B: Cancelar parcelas de caução nunca pagas
  //
  // ⚠️ NOVO (01/set/2026): quem confirma a rescisão já foi avisado (tela
  // de confirmação em RentalTerminationDialog) de que a locação tem
  // caução pendente/parcial. Uma vez confirmado, essas parcelas nunca
  // serão cobradas nem devolvidas -- viram "cancelled" (decisão do Cadu).
  // Migration: 20260901120000_add_cancelled_status_to_deposit_installments.sql.
  // ==========================================
  const { error: erroCancelarCaucao } = await supabase
    .from("deposit_installments")
    .update({ status: "cancelled" })
    .eq("rental_id", rentalId)
    .in("status", ["pending", "partial"]);

  if (erroCancelarCaucao) {
    console.error("  ❌ Erro ao cancelar parcelas de caução não pagas:", erroCancelarCaucao);
    throw erroCancelarCaucao;
  }

  console.log("  ✅ Parcelas de caução pendentes/parciais (se houver) marcadas como canceladas.");

  // Identificador da rescisão (#49). Desde a #175 ele marca um recebimento só
  // (o de Rescisão); o "trocar a data" usa ele para achar a rescisão anterior.
  const grupoRescisao = (globalThis.crypto?.randomUUID?.() ??
    `${rentalId}-${terminationDate}-${Date.now()}`);

  // ==========================================
  // PASSO 5: O recebimento do mês e o Recebimento de Rescisão ÚNICO (#175)
  //
  // Regra do Cadu de 09/dez/2026 (exemplo: aluguel 3.000, vaga 300, vence 15):
  //   - saída ANTES do vencimento (10/11) e mês PENDENTE: o recebimento do mês
  //     é APAGADO (o aluguel não vai mais até o dia 15). A Rescisão cobra o
  //     proporcional (25 dias).
  //   - saída ANTES do vencimento e mês PAGO/PARCIAL: não se apaga dinheiro
  //     recebido. O mês fica; a Rescisão lança o proporcional menos o mês
  //     cheio, como crédito (negativo).
  //   - saída NO dia ou DEPOIS do vencimento (27/11): o recebimento do mês FICA
  //     (cobra até o dia 15). A Rescisão cobra o proporcional de 16 a 27.
  //   - Em todos: UM Recebimento de Rescisão, vencendo na data da saída, com
  //     caução, despesas, aluguel/vaga proporcional, multa e desconto. Só
  //     aluguel/vaga proporcional e multa entram nas taxas (colunas próprias).
  // A conta mora em src/lib/rescisaoUnica.ts.
  // ==========================================
  console.log("\n📝 PASSO 5: Recebimento do mês e Recebimento de Rescisão");

  const mesStr = String(terminationMonth).padStart(2, "0");
  const anoStr = String(terminationYear);
  const primeiroDiaDoMes = `${anoStr}-${mesStr}-01`;
  const ultimoDiaDoMes = `${anoStr}-${mesStr}-${String(new Date(terminationYear, terminationMonth, 0).getDate()).padStart(2, "0")}`;

  const { data: doMes, error: erroDoMes } = await (supabase as any)
    .from("payments")
    .select("*")
    .eq("rental_id", rentalId)
    .gte("due_date", primeiroDiaDoMes)
    .lte("due_date", ultimoDiaDoMes)
    .order("due_date", { ascending: true });

  if (erroDoMes) {
    console.error("  ❌ Erro ao buscar o recebimento do mês da rescisão:", erroDoMes);
    throw erroDoMes;
  }

  // Recebimento REGULAR do mês (não o de fim de contrato -- que já saiu no
  // PASSO 0 -- nem um de rescisão).
  const regularesDoMes = (doMes || []).filter(
    (p: any) => (p.payment_kind || "rent") === "rent" && !p.contract_end && !p.termination_group_id
  );
  const recebimentoDoMes: any = regularesDoMes.length > 0 ? regularesDoMes[regularesDoMes.length - 1] : null;

  const { situacao } = diasDoProporcional(terminationDate, paymentDay);
  const acao = acaoNoRecebimentoDoMes(situacao, recebimentoDoMes?.status ?? null);
  const rescisao = montarRescisao({
    caucaoCorrigido: correctedDeposit,
    despesasAdicionais: additionalExpenses,
    aluguelMensal: monthlyRent,
    garagemMensal: garageValue,
    diaVencimento: paymentDay,
    dataSaida: terminationDate,
    multa: penaltyAmount,
    desconto: discount,
    acao,
  });

  console.log(`  Saída ${situacao.toUpperCase()} do vencimento | recebimento do mês: ${recebimentoDoMes ? recebimentoDoMes.status : "não existe"} | ação: ${acao}`);

  if (acao === "apagar") {
    const { error } = await supabase.from("payments").delete().eq("id", recebimentoDoMes.id);
    if (error) {
      console.error("  ❌ Erro ao apagar o recebimento do mês:", error);
      throw error;
    }
  } else if (acao === "criar_mes_cheio") {
    // Dado antigo sem o recebimento do mês: o mês cheio continua devido até o vencimento.
    const linhas =
      garageValue > 0
        ? [
            { description: "Aluguel", amount: monthlyRent, type: "addition" },
            { description: "Garagem", amount: garageValue, type: "addition" },
          ]
        : [{ description: "Aluguel", amount: monthlyRent, type: "addition" }];
    const { error } = await (supabase as any).from("payments").insert({
      rental_id: rentalId,
      due_date: dataDeVencimento(terminationYear, terminationMonth, paymentDay),
      expected_amount: monthlyRent + garageValue,
      reference_month: mesStr,
      reference_year: anoStr,
      status: "pending",
      installment: 9999, // numerado de verdade no PASSO 8
      payment_kind: "rent",
      contract_end: false,
      breakdown: linhas,
    });
    if (error) {
      console.error("  ❌ Erro ao criar o recebimento do mês:", error);
      throw error;
    }
  }

  const totalRescisao = rescisao.total;
  {
    const { error: erroRescisao } = await (supabase as any)
      .from("payments")
      .insert({
        rental_id: rentalId,
        due_date: terminationDate,
        expected_amount: totalRescisao,
        reference_month: mesStr,
        reference_year: anoStr,
        status: "pending",
        payment_kind: "termination",
        installment: null,
        termination_group_id: grupoRescisao,
        termination_corrected_deposit: rescisao.caucao,
        termination_additional_expenses: rescisao.despesas,
        termination_discount: rescisao.desconto,
        termination_proportional_rent: rescisao.aluguelProporcional,
        termination_proportional_garage: rescisao.garagemProporcional,
        termination_penalty: rescisao.multa,
        breakdown: rescisao.breakdown,
        notes: `Rescisão de Contrato - Data de saída: ${terminationDate}. Só aluguel/vaga proporcional e multa entram nas taxas de administração e gerenciamento.`,
      });

    if (erroRescisao) {
      console.error("  ❌ Erro ao criar o Recebimento de Rescisão:", erroRescisao);
      throw erroRescisao;
    }

    // ⚠️ Trava contra o trigger antigo do banco (27/ago/2026): numa base sem
    // o passo 3 de docs/tickets/PROD-rescisao-49.sql o recebimento nascia
    // 'paid'. Devolve o status pendente -- inofensivo num banco já corrigido.
    const { error: erroStatusRescisao } = await (supabase as any)
      .from("payments")
      .update({ status: "pending" })
      .eq("termination_group_id", grupoRescisao)
      .eq("payment_kind", "termination")
      .neq("status", "pending");

    if (erroStatusRescisao) {
      console.warn("  ⚠️ Nao foi possivel reafirmar o status pendente:", erroStatusRescisao);
    }

    console.log(`  ✅ Recebimento de Rescisão criado: R$ ${totalRescisao.toFixed(2)} (base das taxas R$ ${rescisao.baseDasTaxas.toFixed(2)}, ${rescisao.dias.dias} dias)`);
  }

  // ==========================================
  // PASSO 6: Atualizar data fim do contrato
  // ==========================================
  console.log("\n📅 PASSO 6: Atualizar data fim do contrato");
  
  // ⚠️ Até 07/set/2026 quem marcava a locação como "ended" e liberava o
  // imóvel como disponível era uma rotina automática à parte
  // (rentalService.checkAndUpdateExpiredRentals), que rodava sozinha
  // sempre que a end_date ficava no passado -- o que essa própria rescisão
  // acabava de causar. Isso travava a tela (Renovar/Rescindir sumiam) e já
  // liberava o imóvel antes de qualquer acerto de verdade. Agora quem
  // encerra a locação e libera o imóvel é só esta rescisão, no momento
  // certo -- ver "Encerramento de Locações com Data Fim Vencida" no Manual.
  const { error: updateRentalError } = await supabase
    .from("rentals")
    .update({
      status: "ended",
      end_date: terminationDate,
      // Guarda a data fim que o contrato tinha antes da PRIMEIRA rescisão: a
      // multa de uma nova rescisão (troca de data) é calculada sobre ela.
      original_end_date: rentalStartDate.data?.original_end_date ?? rentalStartDate.data?.end_date ?? null,
      returned_deposit_amount: correctedDeposit, // ✅ Salvar valor devolvido
      updated_at: new Date().toISOString()
    })
    .eq("id", rentalId);

  if (updateRentalError) {
    console.error("❌ Erro ao atualizar data fim do contrato:", updateRentalError);
    throw updateRentalError;
  }

  console.log(`  ✅ Data fim atualizada para: ${terminationDate}`);
  console.log(`  ✅ Valor devolvido do caução: R$ ${correctedDeposit.toFixed(2)}`);
  console.log(`  ✅ Status da locação atualizado para: ended`);

  const propertyId = rentalStartDate.data?.property_id;
  if (propertyId) {
    const { error: updatePropertyError } = await supabase
      .from("properties")
      .update({ status: "available" })
      .eq("id", propertyId);

    if (updatePropertyError) {
      // Não interrompe a rescisão por isso -- o financeiro já foi todo
      // processado e gravado; só avisa no log pra alguém liberar manualmente.
      console.error("❌ Erro ao liberar o imóvel como disponível:", updatePropertyError);
    } else {
      console.log(`  ✅ Imóvel ${propertyId} liberado como disponível`);
    }
  }

  // ==========================================
  // PASSO 7: DELETAR pagamentos futuros
  // ==========================================
  console.log("\n🗑️ PASSO 7: DELETAR pagamentos futuros");
  
  const nextMonth = terminationMonth === 12 ? 1 : terminationMonth + 1;
  const nextYear = terminationMonth === 12 ? terminationYear + 1 : terminationYear;

  console.log(`  🎯 CRITÉRIO DE DELEÇÃO: Pagamentos a partir de ${nextMonth}/${nextYear}`);

  const cutoffDate = new Date(terminationYear, terminationMonth, 1);
  const cutoffDateStr = cutoffDate.toISOString().split("T")[0];

  const { data: paymentsToDelete, error: fetchDeleteError } = await supabase
    .from("payments")
    .select("id, due_date, reference_month, reference_year, status")
    .eq("rental_id", rentalId)
    .gte("due_date", cutoffDateStr);

  if (fetchDeleteError) {
    console.error("❌ Erro ao buscar pagamentos para deletar:", fetchDeleteError);
    throw fetchDeleteError;
  }

  console.log(`  📋 PAGAMENTOS ENCONTRADOS PARA DELETAR: ${paymentsToDelete?.length || 0}`);
  
  if (paymentsToDelete && paymentsToDelete.length > 0) {
    paymentsToDelete.forEach((p, idx) => {
      console.log(`    ${idx + 1}. Due: ${p.due_date} | Ref: ${p.reference_month}/${p.reference_year} | Status: ${p.status}`);
    });

    const idsToDelete = paymentsToDelete.map(p => p.id);
    
    console.log(`  🔥 EXECUTANDO DELEÇÃO de ${idsToDelete.length} pagamentos...`);

    const { error: deleteError } = await supabase
      .from("payments")
      .delete()
      .in("id", idsToDelete);

    if (deleteError) {
      console.error("❌ Erro ao deletar recebimentos:", deleteError);
      throw deleteError;
    }

    console.log(`  ✅ ${paymentsToDelete.length} pagamentos deletados com SUCESSO!`);
  } else {
    console.log("  ℹ️ Nenhum pagamento encontrado para deletar");
  }

  // ==========================================
  // PASSO 8: RECALCULAR números de parcelas
  // ==========================================
  console.log("\n🔢 PASSO 8: RECALCULAR números de parcelas");

  // ⚠️ 05/out/2026 (regra do Cadu): só as PARCELAS DE ALUGUEL têm número.
  // O recebimento de Rescisão (caução) e o recebimento só de proporcional e
  // multa sobre um mês já pago ficam sem número. Antes, TODOS os recebimentos
  // eram renumerados juntos -- a LEMOS APTO 05 terminou em "13/13" com o
  // caução contado como parcela 12, num contrato que acabou na 10ª parcela.
  const { data: remainingPayments, error: remainingError } = await (supabase as any)
    .from("payments")
    .select("id, due_date, installment, total_installments, payment_kind")
    .eq("rental_id", rentalId)
    .order("due_date", { ascending: true })
    .order("installment", { ascending: true });

  if (remainingError) {
    console.error("❌ Erro ao buscar pagamentos restantes:", remainingError);
    throw remainingError;
  }

  const parcelas = (remainingPayments || []).filter(
    (p: any) => (p.payment_kind || "rent") === "rent" && p.installment !== null && p.installment !== undefined
  );
  const semNumero = (remainingPayments || []).filter((p: any) => !parcelas.includes(p));

  const newTotalInstallments = parcelas.length;
  console.log(`  📊 Total de parcelas de aluguel: ${newTotalInstallments}`);

  for (let i = 0; i < parcelas.length; i++) {
    const newInstallmentNumber = i + 1;
    const payment = parcelas[i];
    if (payment.installment === newInstallmentNumber && payment.total_installments === newTotalInstallments) continue;

    const { error: updateInstallmentError } = await supabase
      .from("payments")
      .update({
        installment: newInstallmentNumber,
        total_installments: newTotalInstallments
      })
      .eq("id", payment.id);

    if (updateInstallmentError) {
      console.error(`  ❌ Erro ao atualizar parcela ${newInstallmentNumber}:`, updateInstallmentError);
      throw updateInstallmentError;
    }
  }

  if (semNumero.length > 0) {
    const { error: erroSemNumero } = await supabase
      .from("payments")
      .update({ installment: null, total_installments: null })
      .in("id", semNumero.map((p: any) => p.id));
    if (erroSemNumero) throw erroSemNumero;
  }

  console.log(`  ✅ Todos os ${newTotalInstallments} pagamentos atualizados!`);

  // ==========================================
  // RESUMO FINAL
  // ==========================================
  console.log("\n" + "═".repeat(80));
  console.log("🎉 RESUMO DA RESCISÃO");
  console.log("═".repeat(80));
  
  console.log(`✅ Recebimento do mês: ${acao}`);
  console.log(`✅ Recebimento de Rescisão (${terminationDate}): R$ ${totalRescisao.toFixed(2)} (um recebimento só, #175)`);
  
  console.log(`✅ Dias proporcionais cobrados: ${rescisao.dias.dias} dias`);
  console.log(`✅ Pagamentos deletados: ${paymentsToDelete?.length || 0}`);
  console.log(`✅ Total de parcelas recalculado: ${newTotalInstallments}`);
  console.log(`✅ Data fim do contrato: ${terminationDate}`);
  console.log("═".repeat(80));
  console.log("🏁 FIM processContractTermination");
  console.log("═".repeat(80) + "\n");
}

export async function calculateTerminationValues(rentalId: string) {
  console.log("🔍 Buscando dados da locação para rescisão:", rentalId);

  const { data: rental, error: rentalError } = await supabase
    .from("rentals")
    .select(`
      id,
      property_id,
      tenant_id,
      start_date,
      end_date,
      value,
      monthly_rent,
      deposit_amount,
      deposit_installments,
      deposit_installment1,
      deposit_installment2,
      deposit_installment3,
      has_garage,
      garage_value,
      properties!rentals_property_id_fkey (
        id,
        location_id,
        complement,
        locations!properties_location_id_fkey (
          id,
          name
        )
      ),
      tenants!rentals_tenant_id_fkey (
        id,
        name
      )
    `)
    .eq("id", rentalId)
    .single();

  if (rentalError || !rental) {
    console.error("❌ Erro ao buscar locação:", rentalError);
    throw new Error("Locação não encontrada");
  }

  const { data: payments, error: paymentsError } = await supabase
    .from("payments")
    .select("id, status, expected_amount, paid_amount, payment_date, reference_month, reference_year")
    .eq("rental_id", rentalId)
    .order("reference_year", { ascending: true })
    .order("reference_month", { ascending: true });

  if (paymentsError) {
    console.error("❌ Erro ao buscar pagamentos:", paymentsError);
    throw paymentsError;
  }
}