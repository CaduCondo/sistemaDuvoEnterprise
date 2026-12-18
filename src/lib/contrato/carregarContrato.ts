// Carrega a locação no banco e monta o contrato (usado pela tela do contrato e
// pelo envio para assinatura, que refaz o contrato com as testemunhas).
import { montarContrato, type SaidaContrato } from "@/lib/contrato/montarContrato";
import type { TestemunhaContrato } from "@/lib/contrato/contratoResidencial";

export async function carregarContratoDaLocacao(db: any, rentalId: string, testemunhas?: TestemunhaContrato[] | null): Promise<SaidaContrato> {
  const { data: loc, error: e1 } = await db.from("rentals").select("*").eq("id", rentalId).single();
  if (e1 || !loc) throw new Error("Não consegui abrir a locação.");

  const [pagamentoR, caucaoR] = await Promise.all([
    db.from("payments").select("due_date").eq("rental_id", rentalId).eq("payment_kind", "rent").order("due_date", { ascending: true }).limit(1),
    db.from("deposit_installments").select("id").eq("rental_id", rentalId),
  ]);
  const parcelasCaucao = (caucaoR.data || []).length || Number(loc.deposit_installments || 1) || 1;

  return montarContrato(db, {
    tenantId: loc.tenant_id,
    tenant2Id: loc.second_tenant_id ?? null,
    propertyId: loc.property_id,
    landlordUserId: loc.landlord_user_id,
    temGaragem: !!loc.has_garage,
    testemunhas: testemunhas ?? null,
    locacao: {
      inicio: loc.start_date,
      termino: loc.original_end_date || loc.end_date,
      aluguel: Number(loc.rent_value),
      garagem: loc.has_garage ? Number(loc.garage_value || 0) : 0,
      diaVencimento: loc.rent_due_day,
      primeiroVencimento: pagamentoR.data?.[0]?.due_date || null,
      caucao: Number(loc.deposit_value || 0),
      parcelasCaucao,
    },
  });
}

export function nomeArquivoContrato(nomeInquilino: string): string {
  return `Contrato - ${String(nomeInquilino).replace(/[\\/:*?"<>|]/g, "")}.pdf`;
}
