// Refaz o contrato com as testemunhas da assinatura digital e troca o PDF nos
// anexos da locação (categoria "contract"). Só roda quando há testemunhas;
// sem elas o contrato original segue como está.
import { supabase } from "@/integrations/supabase/client";
import { uploadAttachment } from "@/lib/uploadAttachment";
import { carregarContratoDaLocacao, nomeArquivoContrato } from "@/lib/contrato/carregarContrato";
import { gerarPdfDeHtml } from "@/lib/contrato/pdfContrato";
import type { Attachment } from "@/types";
import type { TestemunhaContrato } from "@/lib/contrato/contratoResidencial";
import { cpfFormatado } from "@/lib/assinatura/tipos";
import { celularBonito } from "@/lib/assinatura/mensagem";

const db = supabase as any;

/** Dados da testemunha como saem escritos no contrato (CPF 000.000.000-00, celular (11) 98765-4321). */
export function testemunhaParaContrato(t: { nome: string; email?: string | null; telefone?: string | null; cpf?: string | null }): TestemunhaContrato {
  return {
    nome: t.nome.trim(),
    cpf: cpfFormatado(t.cpf) || t.cpf || null,
    email: t.email || null,
    whatsapp: celularBonito(t.telefone) || t.telefone || null,
  };
}

export async function regravarContratoComTestemunhas(rentalId: string, testemunhas: TestemunhaContrato[]): Promise<Attachment> {
  const { resultado, nomeInquilino } = await carregarContratoDaLocacao(db, rentalId, testemunhas.slice(0, 2));
  if (!resultado.html || resultado.faltando.length > 0) {
    throw new Error("Não consegui refazer o contrato com as testemunhas: faltam dados no cadastro.");
  }
  const nome = nomeArquivoContrato(nomeInquilino);
  const blob = await gerarPdfDeHtml(resultado.html, nome);
  const url = await uploadAttachment(new File([blob], nome, { type: "application/pdf" }), "rental-attachments");

  const { data: atual, error } = await db.from("rentals").select("attachments").eq("id", rentalId).single();
  if (error) throw error;
  const lista: any[] = Array.isArray(atual?.attachments) ? atual.attachments : [];
  const novo = { id: crypto.randomUUID(), name: nome, url, type: "application/pdf", uploadedAt: new Date().toISOString(), category: "contract" };
  // O contrato novo substitui o anterior (o arquivo antigo fica no armazenamento, sem uso).
  const semContrato = lista.filter((a) => a?.category !== "contract");
  const { error: eGravar } = await db.from("rentals").update({ attachments: [...semContrato, novo] }).eq("id", rentalId);
  if (eGravar) throw eGravar;
  return novo as Attachment;
}
