import type { NextApiRequest, NextApiResponse } from "next";
import { exigirAdmin } from "@/lib/apiAuth";
import { lerConfig, resumoParaTela, salvarConfig } from "@/lib/assinatura/servidor";
import { ErroProvedorAssinatura } from "@/lib/assinatura";

/**
 * Configurações > Assinatura (issue #180). Só admin.
 *   GET -> provedor escolhido, modo teste, quais campos estão preenchidos
 *          (nunca o valor!) e os endereços do aviso automático.
 *   PUT { provedor, sandbox, credenciais: { clicksign: { token }, ... }, limpar: ["docusign"] }
 */
function origem(req: NextApiRequest): string {
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0] || "https";
  return `${proto}://${req.headers["x-forwarded-host"] || req.headers.host}`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "PUT") {
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Método não permitido" });
  }
  const sessao = await exigirAdmin(req, res);
  if (!sessao) return;

  try {
    if (req.method === "PUT") await salvarConfig(sessao.userId, req.body ?? {});
    return res.status(200).json(resumoParaTela(await lerConfig(), origem(req)));
  } catch (e: any) {
    if (e instanceof ErroProvedorAssinatura) return res.status(400).json({ error: e.message });
    console.error("[assinatura/configuracao]", e?.message);
    return res.status(500).json({ error: "Não foi possível salvar a configuração. Tente de novo." });
  }
}
