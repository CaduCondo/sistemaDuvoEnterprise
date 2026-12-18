import type { NextApiRequest, NextApiResponse } from "next";
import { exigirSessao } from "@/lib/apiAuth";
import { hasPermission } from "@/lib/permissions";
import { criarClienteSupabaseAdmin } from "@/lib/supabaseServidor";
import { ErroProvedorAssinatura, NOME_NA_TELA } from "@/lib/assinatura";
import {
  lerConfig,
  listarEnvios,
  contratoDaLocacao,
  signatariosSugeridos,
  enviarContrato,
  atualizarEnvioPorId,
  cancelarEnvio,
  notificarEnvio,
  linkDoContrato,
  envioParaTela,
} from "@/lib/assinatura/servidor";

/**
 * Assinatura digital do contrato de UMA locação (issue #180).
 *   GET                               -> envios, se tem contrato, provedor configurado e signatários sugeridos
 *   POST { acao: "enviar", signatarios, mensagem? }
 *   POST { acao: "atualizar", envioId }   (botão "Atualizar situação")
 *   POST { acao: "notificar", envioId }   (botão "Reenviar notificação")
 *   POST { acao: "link", envioId }      ("Abrir contrato na Clicksign": link temporário, só leitura)
 *   POST { acao: "cancelar", envioId }
 * Ver: qualquer perfil que vê locações. Enviar/cancelar: quem pode editar locação.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método não permitido" });
  }
  const sessao = await exigirSessao(req, res);
  if (!sessao) return;
  if (!hasPermission(sessao.role, "canViewRentals")) return res.status(403).json({ error: "Sem permissão para ver locações." });

  const rentalId = String(req.query.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(rentalId)) return res.status(400).json({ error: "Locação inválida." });

  try {
    if (req.method === "GET") {
      const [config, envios, { locacao, contrato }, sugeridos] = await Promise.all([
        lerConfig(),
        listarEnvios(rentalId),
        contratoDaLocacao(rentalId),
        signatariosSugeridos(rentalId),
      ]);
      if (!locacao) return res.status(404).json({ error: "Locação não encontrada." });
      const anexos = Array.isArray(locacao.attachments) ? locacao.attachments : [];
      return res.status(200).json({
        provedor: config.provedor,
        provedorNome: config.provedor ? NOME_NA_TELA[config.provedor] : null,
        sandbox: config.sandbox,
        temContrato: !!contrato,
        podeEnviar: hasPermission(sessao.role, "canEditRental"),
        sugeridos,
        envios: envios.map((e: any) => ({
          ...envioParaTela(e),
          anexoAssinado: anexos.find((a: any) => a?.id === e.signed_attachment_id && a?.category === "contract_signed") || null,
        })),
      });
    }

    // Abrir o contrato na plataforma: só leitura, vale para quem vê locações.
    if (req.body?.acao === "link") {
      return res.status(200).json(await linkDoContrato(rentalId, String(req.body?.envioId || "")));
    }

    if (!hasPermission(sessao.role, "canEditRental")) return res.status(403).json({ error: "Sem permissão para enviar contrato para assinatura." });
    const acao = req.body?.acao;
    let envio: any;
    if (acao === "enviar") {
      const { data: u } = await (criarClienteSupabaseAdmin() as any).from("system_users").select("name").eq("id", sessao.userId).maybeSingle();
      envio = await enviarContrato({ rentalId, signatarios: req.body?.signatarios, mensagem: req.body?.mensagem, userId: sessao.userId, userName: u?.name ?? null });
    } else if (acao === "atualizar") {
      envio = await atualizarEnvioPorId(rentalId, String(req.body?.envioId || ""));
    } else if (acao === "notificar") {
      envio = await notificarEnvio(rentalId, String(req.body?.envioId || ""));
    } else if (acao === "cancelar") {
      envio = await cancelarEnvio(rentalId, String(req.body?.envioId || ""));
    } else {
      return res.status(400).json({ error: "Ação inválida." });
    }
    return res.status(200).json({ envio: envioParaTela(envio) });
  } catch (e: any) {
    if (e instanceof ErroProvedorAssinatura) return res.status(400).json({ error: e.message });
    console.error("[rentals/assinatura]", e?.message);
    return res.status(500).json({ error: "Não foi possível concluir. Tente de novo." });
  }
}
