import crypto from "crypto";
import type { NomeProvedor, SituacaoEnvelope } from "./tipos";
import { iguaisSeguro } from "./cripto";

/**
 * Aviso automático (webhook) dos provedores -- regras puras (issue #180).
 *
 * Segurança em 2 camadas:
 *  1. O endereço do aviso leva uma chave secreta (?chave=...) gerada pelo
 *     sistema e mostrada só para o admin na aba Assinatura. Sem ela: 401.
 *  2. Se o admin colou o segredo HMAC do provedor, a assinatura do aviso
 *     também é conferida (cada provedor manda num cabeçalho diferente).
 * E o corpo do aviso NUNCA é usado como verdade: ele só diz "qual envelope
 * mudou"; a situação é reconsultada no próprio provedor.
 */

export function hmacConfere(
  provedor: NomeProvedor,
  corpoBruto: Buffer,
  cabecalhos: Record<string, string | string[] | undefined>,
  segredo?: string | null
): boolean {
  if (!segredo) return true; // camada 2 é opcional
  const ler = (n: string) => {
    const v = cabecalhos[n.toLowerCase()];
    return Array.isArray(v) ? v[0] : v || "";
  };
  const hmac = crypto.createHmac("sha256", segredo).update(corpoBruto);
  switch (provedor) {
    case "clicksign":
      return iguaisSeguro(ler("content-hmac"), `sha256=${hmac.digest("hex")}`);
    case "autentique":
      return iguaisSeguro(ler("x-autentique-signature"), hmac.digest("hex"));
    case "docusign": {
      const esperado = hmac.digest("base64");
      // A DocuSign pode mandar várias (uma por chave ativa): basta uma bater.
      return [1, 2, 3, 4, 5].some((i) => iguaisSeguro(ler(`x-docusign-signature-${i}`), esperado));
    }
    default:
      return true;
  }
}

/** Ids que o aviso cita (envelope/documento) -- para achar o envio no banco. */
export function idsDoAviso(provedor: NomeProvedor, corpo: any): string[] {
  const c: unknown[] = [];
  switch (provedor) {
    case "clicksign":
      c.push(corpo?.document?.key, corpo?.envelope?.id, corpo?.envelope?.key, corpo?.event?.data?.envelope?.id, corpo?.event?.data?.document?.key);
      break;
    case "docusign":
      c.push(corpo?.data?.envelopeId, corpo?.envelopeId, corpo?.EnvelopeStatus?.EnvelopeID);
      break;
    case "autentique": {
      const d = corpo?.event?.data;
      c.push(d?.id, d?.document?.id, d?.document, corpo?.document?.id);
      break;
    }
    case "simulado":
      c.push(corpo?.envelopeId);
      break;
  }
  return [...new Set(c.filter((x): x is string => typeof x === "string" && x.length > 0))];
}

/** Só o simulado aceita a situação vinda no aviso (é assim que o teste "assina"). */
export function situacaoSimuladaDoAviso(corpo: any): SituacaoEnvelope | null {
  const s = corpo?.situacao;
  return ["enviado", "parcial", "assinado", "recusado", "cancelado"].includes(s) ? s : null;
}
