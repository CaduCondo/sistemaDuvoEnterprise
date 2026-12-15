import type { NextApiRequest, NextApiResponse } from "next";
import { exigirAdmin } from "@/lib/apiAuth";
import { lerConfig } from "@/lib/assinatura/servidor";
import { criarProvedor, ehProvedor } from "@/lib/assinatura";

/** Botão "Testar conexão" (issue #180). POST { provedor } -- só admin. Usa as credenciais JÁ SALVAS. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido" });
  }
  const sessao = await exigirAdmin(req, res);
  if (!sessao) return;

  const provedor = req.body?.provedor;
  if (!ehProvedor(provedor)) return res.status(400).json({ error: "Provedor inválido." });
  try {
    const config = await lerConfig();
    const r = await criarProvedor(config, { provedor }).testarConexao();
    return res.status(200).json(r);
  } catch (e: any) {
    return res.status(200).json({ ok: false, detalhe: e?.message || "Erro ao testar." });
  }
}
