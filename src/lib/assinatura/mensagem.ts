// Texto do aviso de assinatura (e-mail que a Clicksign manda ao inquilino).
// A mensagem é montada AQUI, num lugar só, e usada no envio e no "Reenviar
// notificação". A Clicksign só aceita texto simples nesse campo (sem HTML,
// sem imagem): logo e cores do e-mail ficam no painel deles (Configurações >
// Personalizar, plano Profissional ou acima).
import { celularNacional, type Signatario } from "./tipos";

/** (11) 98765-4321 a partir de qualquer formato; null se não for celular válido. */
export function celularBonito(tel?: string | null): string | null {
  const d = celularNacional(tel);
  if (!d) return null;
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}

export interface Remetente {
  nome: string;
  celular?: string | null;
}

/** O remetente é o locador do envio (nome e celular do cadastro dele). */
export function remetenteDosSignatarios(signatarios: Pick<Signatario, "nome" | "telefone" | "papel">[]): Remetente | null {
  const l = signatarios.find((s) => s.papel === "locador");
  return l ? { nome: l.nome, celular: l.telefone ?? null } : null;
}

/** Limite do campo `message` que usamos com segurança (a Clicksign não documenta um teto menor). */
const LIMITE = 1500;

export function montarMensagemAssinatura(remetente: Remetente | null): string {
  const linhas = [
    "Olá!",
    "",
    "Segue o contrato de locação para a sua assinatura digital. É só clicar no botão deste e-mail, conferir o documento e assinar. Leva poucos minutos e pode ser feito pelo celular.",
    "",
    "Qualquer dúvida, fale comigo.",
    "",
    "Atenciosamente,",
  ];
  if (remetente?.nome) {
    linhas.push("", remetente.nome, "Locador e administrador");
    const cel = celularBonito(remetente.celular);
    if (cel) linhas.push(`WhatsApp: ${cel}`);
  }
  linhas.push("D'Uvo Enterprise");
  return linhas.join("\n").slice(0, LIMITE);
}
