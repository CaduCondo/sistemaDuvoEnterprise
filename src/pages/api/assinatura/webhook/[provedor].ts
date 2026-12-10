import type { NextApiRequest, NextApiResponse } from "next";
import { processarAviso } from "@/lib/assinatura/servidor";

/**
 * Aviso automático dos provedores de assinatura (issue #180).
 * Endereço (copiado da aba Configurações > Assinatura):
 *   POST /api/assinatura/webhook/<provedor>?chave=<chave secreta>
 * Sem login (quem chama é o provedor): a proteção é a chave da URL + o HMAC
 * do provedor (quando configurado). O corpo só diz QUAL envelope mudou; a
 * situação é sempre reconsultada no provedor -- ver src/lib/assinatura/webhook.ts.
 */
export const config = { api: { bodyParser: false } };

async function lerCorpo(req: NextApiRequest, limite = 1_000_000): Promise<Buffer> {
  const partes: Buffer[] = [];
  let total = 0;
  for await (const p of req as any) {
    const b = Buffer.isBuffer(p) ? p : Buffer.from(p);
    total += b.length;
    if (total > limite) throw new Error("corpo grande demais");
    partes.push(b);
  }
  return Buffer.concat(partes);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Alguns provedores testam o endereço com GET/HEAD ao cadastrar.
  if (req.method === "GET" || req.method === "HEAD") return res.status(200).json({ ok: true });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido" });
  }
  try {
    const corpo = await lerCorpo(req);
    const r = await processarAviso(String(req.query.provedor || ""), String(req.query.chave || ""), corpo, req.headers);
    return res.status(r.status).json({ mensagem: r.mensagem });
  } catch (e: any) {
    console.error("[assinatura/webhook]", e?.message);
    // 500 faz o provedor tentar de novo mais tarde -- é o que queremos.
    return res.status(500).json({ error: "Erro ao processar o aviso." });
  }
}
