// Issue #86: recibo próprio do Recebimento de Rescisão.
//
// REGRA: o TIPO gravado (payment_kind = 'termination') SEMPRE vale -- o texto do
// detalhamento sozinho já enganou (ex.: "Caução Corrigido p/ Devolução" do Fim de Contrato
// não batia com "Devolução de Caução"). Como o recebimento de ALUGUEL da rescisão (tipo
// 'rent', com "Aluguel Proporcional" e "Multa Rescisória") sempre foi reconhecido pelo texto,
// o texto continua valendo para ele e para registros antigos sem tipo. Acordo nunca é rescisão.

export interface ItemDoRecibo {
  description: string;
  amount: number; // sempre positivo; o sentido está em `type`
  type: "addition" | "deduction";
}

const TEXTOS_ANTIGOS_DE_RESCISAO = [
  "Multa Rescisória",
  "Devolução de Caução",
  "Aluguel Proporcional",
  "terminationFee",
  "depositRefund",
  "proportionalRent",
];

export function ehRecebimentoDeRescisao(paymentKind: string | null | undefined, breakdown: unknown): boolean {
  if (paymentKind === "termination") return true;
  if (paymentKind === "agreement") return false;
  if (!breakdown) return false;
  let texto = "";
  try {
    texto = JSON.stringify(breakdown);
  } catch {
    return false;
  }
  return TEXTOS_ANTIGOS_DE_RESCISAO.some((t) => texto.includes(t));
}

/** Itens (com valor) que o recibo da rescisão lista, em valor absoluto. */
export function itensDoReciboDeRescisao(breakdown: unknown): ItemDoRecibo[] {
  let dados: unknown = breakdown;
  if (typeof dados === "string") {
    try {
      dados = JSON.parse(dados);
    } catch {
      return [];
    }
  }
  if (!dados) return [];

  if (Array.isArray(dados)) {
    const itens: ItemDoRecibo[] = [];
    for (const bruto of dados as any[]) {
      const valor = Number(bruto?.amount ?? 0);
      if (!Number.isFinite(valor) || Math.abs(valor) <= 0) continue;
      itens.push({
        description: String(bruto?.description ?? ""),
        amount: Math.abs(valor),
        type: bruto?.type === "deduction" ? "deduction" : "addition",
      });
    }
    return itens;
  }

  // Formato antigo (objeto com propriedades).
  const o = dados as Record<string, unknown>;
  const itens: ItemDoRecibo[] = [];
  const proporcional = Number(o.proportionalRent || 0);
  const multa = Number(o.terminationFee || 0);
  const devolucao = Number(o.depositRefund || 0);
  const despesas = Number(o.additionalExpenses || 0);
  if (proporcional > 0) itens.push({ description: "Aluguel Proporcional", amount: proporcional, type: "addition" });
  if (multa > 0) itens.push({ description: "Multa Rescisória", amount: multa, type: "addition" });
  if (devolucao !== 0) itens.push({ description: "Devolução de Caução", amount: Math.abs(devolucao), type: devolucao < 0 ? "deduction" : "addition" });
  if (despesas > 0) itens.push({ description: "Despesas Adicionais", amount: despesas, type: "addition" });
  return itens;
}

// ---------------------------------------------------------------------------
// Issue #190 (12/dez/2026, pedido do Cadu): o recibo da rescisão precisa dizer
// QUEM pagou a quem. Valor total positivo = o inquilino pagou a imobiliária
// ("Recebi de..."). Valor total negativo = a imobiliária devolveu dinheiro ao
// inquilino (o texto muda; o valor aparece sem sinal no recibo).
// O valor pago é gravado SEM sinal (convenção da #170): o sentido vem do valor
// esperado negativo -- mesma regra de src/lib/valorPago.ts.
// ---------------------------------------------------------------------------

export type QuemPaga = "inquilino" | "imobiliaria";

export function quemPagaNaRescisao(
  paidAmount: number | null | undefined,
  expectedAmount: number | null | undefined,
): QuemPaga {
  const pago = Number(paidAmount) || 0;
  const esperado = Number(expectedAmount) || 0;
  return pago < 0 || esperado < 0 ? "imobiliaria" : "inquilino";
}

/**
 * Frases do Recibo de Rescisão conforme quem paga a quem (#190). A tela só
 * monta o resto do texto; a parte que muda com o sinal mora aqui, testada.
 */
export function frasesDoReciboDeRescisao(quemPaga: QuemPaga): {
  /** Texto antes e depois do nome do inquilino (o nome vai em negrito na tela). */
  antesDoNome: string;
  depoisDoNome: string;
  rotuloDoTotal: string;
} {
  return quemPaga === "imobiliaria"
    ? {
        antesDoNome: "Paguei ao(à) locatário(a) ",
        depoisDoNome: ", que declara ter recebido, a importância de",
        rotuloDoTotal: "Total Pago ao Locatário:",
      }
    : {
        antesDoNome: "Recebi de ",
        depoisDoNome: " a importância de",
        rotuloDoTotal: "Total Recebido:",
      };
}

// A tela de Recebimentos entrega a locação/imóvel com nomes "startDate" e
// "locationId"; a tela de gerenciar o recebimento entrega o registro do banco
// ("start_date", "location_id", "locations" embutido). Antes o recibo só lia o
// primeiro formato e saía "IMÓVEL NÃO INFORMADO" / "Data não informada".

export function dataDeInicioDaLocacao(rental: any): string | null {
  return rental?.start_date || rental?.startDate || null;
}

export function idDoLocalDoImovel(property: any): string | null {
  return property?.locationId || property?.location_id || property?.locations?.id || null;
}

/** "Rua, número, complemento - bairro, cidade - UF - CEP". Null sem rua. */
export function montarEnderecoDoImovel(local: any, complemento: string | null | undefined): string | null {
  const rua = String(local?.street || "").trim();
  if (!rua) return null;
  let endereco = rua;
  if (local?.number) endereco += `, ${local.number}`;
  if (complemento) endereco += `, ${complemento}`;
  if (local?.neighborhood) endereco += ` - ${local.neighborhood}`;
  if (local?.city) endereco += `, ${local.city}`;
  if (local?.state) endereco += ` - ${local.state}`;
  if (local?.zip_code) endereco += ` - CEP ${local.zip_code}`;
  return endereco;
}
