import crypto from "crypto";
import {
  type ProvedorAssinatura,
  type PedidoEnvio,
  type SituacaoConsultada,
  type SituacaoSignatario,
  ErroProvedorAssinatura,
  fetchComTempo,
  lerResposta,
  situacaoPelasPessoas,
} from "./tipos";

/**
 * DocuSign -- eSignature REST API v2.1, autenticação OAuth 2.0 "JWT Grant"
 * (servidor fala sozinho, sem ninguém fazer login na hora) -- issue #180.
 * Documentação: https://developers.docusign.com/docs/esign-rest-api/
 *
 * Credenciais (todas tiradas do painel "Apps and Keys" da DocuSign):
 *   - integrationKey: o "Integration Key" (client id) do app
 *   - userId:         o "API Username" (GUID do usuário que envia)
 *   - accountId:      o "API Account ID"
 *   - privateKey:     a chave RSA privada gerada no app (texto PEM)
 * Na 1ª vez, o usuário precisa dar o "consentimento" (abrir um link e
 * aceitar). Sem isso a DocuSign responde "consent_required" e a tela mostra o link.
 *
 * Demo (sandbox): account-d.docusign.com | Produção: account.docusign.com.
 * O endereço da conta (base_uri) vem do /oauth/userinfo.
 */

export interface CredenciaisDocusign {
  integrationKey: string;
  userId: string;
  accountId: string;
  privateKey: string;
}

export function hostOAuthDocusign(sandbox: boolean): string {
  return sandbox ? "account-d.docusign.com" : "account.docusign.com";
}

export function linkConsentimentoDocusign(integrationKey: string, sandbox: boolean): string {
  const params = new URLSearchParams({
    response_type: "code",
    scope: "signature impersonation",
    client_id: integrationKey,
    redirect_uri: "https://www.docusign.com",
  });
  return `https://${hostOAuthDocusign(sandbox)}/oauth/auth?${params.toString()}`;
}

function base64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** Monta e assina o JWT (RS256). Exportado para teste. */
export function montarJwtDocusign(cred: CredenciaisDocusign, sandbox: boolean, agora = Math.floor(Date.now() / 1000)): string {
  const cabecalho = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corpo = base64url(
    JSON.stringify({
      iss: cred.integrationKey,
      sub: cred.userId,
      aud: hostOAuthDocusign(sandbox),
      iat: agora,
      exp: agora + 3600,
      scope: "signature impersonation",
    })
  );
  // Quem cola a chave às vezes perde as quebras de linha; tenta consertar.
  const pem = cred.privateKey.includes("\n") ? cred.privateKey : cred.privateKey.replace(/\\n/g, "\n");
  const assinatura = crypto.createSign("RSA-SHA256").update(`${cabecalho}.${corpo}`).sign(pem);
  return `${cabecalho}.${corpo}.${base64url(assinatura)}`;
}

export function criarDocusign(cred: CredenciaisDocusign, sandbox: boolean): ProvedorAssinatura {
  for (const campo of ["integrationKey", "userId", "accountId", "privateKey"] as const) {
    if (!cred?.[campo]) throw new ErroProvedorAssinatura(`Falta o campo "${campo}" da DocuSign em Configurações > Assinatura.`);
  }

  let cache: { token: string; baseUri: string; vence: number } | null = null;

  async function sessao() {
    if (cache && cache.vence > Date.now() + 60_000) return cache;
    let jwt: string;
    try {
      jwt = montarJwtDocusign(cred, sandbox);
    } catch {
      throw new ErroProvedorAssinatura("A chave privada (RSA) da DocuSign está inválida. Cole o texto completo, com BEGIN e END.");
    }
    const resp = await fetchComTempo(`https://${hostOAuthDocusign(sandbox)}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }).toString(),
    });
    const texto = await resp.text();
    let tok: any = {};
    try {
      tok = JSON.parse(texto);
    } catch {
      /* resposta não-JSON */
    }
    if (!resp.ok) {
      if (tok?.error === "consent_required") {
        throw new ErroProvedorAssinatura(
          `Falta dar o consentimento na DocuSign (só 1 vez). Abra este link logado na conta da DocuSign e aceite: ${linkConsentimentoDocusign(cred.integrationKey, sandbox)}`,
          resp.status,
          tok
        );
      }
      throw new ErroProvedorAssinatura(`DocuSign recusou o acesso: ${tok?.error_description || tok?.error || resp.status}.`, resp.status, tok);
    }
    const info = await lerResposta(
      await fetchComTempo(`https://${hostOAuthDocusign(sandbox)}/oauth/userinfo`, { headers: { Authorization: `Bearer ${tok.access_token}` } }),
      "DocuSign"
    );
    const conta = (info?.accounts || []).find((a: any) => a.account_id === cred.accountId);
    if (!conta) throw new ErroProvedorAssinatura("O API Account ID informado não pertence a este usuário da DocuSign.");
    cache = { token: tok.access_token, baseUri: `${conta.base_uri}/restapi/v2.1/accounts/${cred.accountId}`, vence: Date.now() + (Number(tok.expires_in) || 3600) * 1000 };
    return cache;
  }

  async function chamar(metodo: string, caminho: string, corpo?: unknown) {
    const s = await sessao();
    const resp = await fetchComTempo(`${s.baseUri}${caminho}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return resp;
  }

  return {
    nome: "docusign",

    async testarConexao() {
      try {
        await sessao();
        return { ok: true, detalhe: `Conectado à DocuSign (${sandbox ? "demo/sandbox" : "produção"}).` };
      } catch (e: any) {
        return { ok: false, detalhe: e?.message || String(e) };
      }
    },

    async enviar(pedido: PedidoEnvio) {
      const corpo = {
        emailSubject: pedido.titulo.slice(0, 100),
        ...(pedido.mensagem ? { emailBlurb: pedido.mensagem } : {}),
        documents: [{ documentBase64: pedido.pdf.toString("base64"), name: pedido.nomeArquivo, fileExtension: "pdf", documentId: "1" }],
        // Sem "tabs": cada pessoa escolhe onde assinar (assinatura livre).
        recipients: {
          signers: pedido.signatarios.map((s, i) => ({
            email: s.email,
            name: s.nome,
            recipientId: String(i + 1),
            routingOrder: "1",
            roleName: s.papel,
          })),
        },
        status: "sent",
      };
      const r = await lerResposta(await chamar("POST", "/envelopes", corpo), "DocuSign");
      if (!r?.envelopeId) throw new ErroProvedorAssinatura("A DocuSign não devolveu o id do envelope.", undefined, r);
      return { envelopeId: r.envelopeId, documentoId: null, bruto: r };
    },

    async consultar(envelopeId) {
      const env = await lerResposta(await chamar("GET", `/envelopes/${envelopeId}`), "DocuSign");
      const rec = await lerResposta(await chamar("GET", `/envelopes/${envelopeId}/recipients`), "DocuSign");
      return interpretarDocusign(env?.status, rec?.signers || []);
    },

    async baixarAssinado(envelopeId) {
      const resp = await chamar("GET", `/envelopes/${envelopeId}/documents/combined`);
      if (!resp.ok) throw new ErroProvedorAssinatura(`Não consegui baixar o PDF assinado da DocuSign (${resp.status}).`);
      return Buffer.from(await resp.arrayBuffer());
    },

    async cancelar(envelopeId, motivo) {
      await lerResposta(await chamar("PUT", `/envelopes/${envelopeId}`, { status: "voided", voidedReason: motivo || "Cancelado pelo sistema" }), "DocuSign");
    },
  };
}

/** Regra pura (testada): status da DocuSign -> situação. */
export function interpretarDocusign(statusEnvelope: string, signers: any[]): SituacaoConsultada {
  const signatarios = signers.map((s: any) => {
    const st = String(s?.status || "").toLowerCase();
    const situacao: SituacaoSignatario = st === "declined" ? "recusou" : st === "completed" || st === "signed" ? "assinou" : "pendente";
    return { email: String(s?.email || "").toLowerCase(), nome: s?.name, situacao };
  });
  const st = String(statusEnvelope || "").toLowerCase();
  return {
    situacao: situacaoPelasPessoas(signatarios, { cancelado: st === "voided", concluido: st === "completed" }),
    signatarios,
    bruto: { status: st },
  };
}
