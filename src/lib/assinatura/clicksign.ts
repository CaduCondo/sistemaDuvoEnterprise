import {
  type ProvedorAssinatura,
  type PedidoEnvio,
  type SituacaoConsultada,
  type ResultadoNotificacao,
  type SituacaoSignatario,
  type PapelSignatario,
  ErroProvedorAssinatura,
  fetchComTempo,
  lerResposta,
  cpfFormatado,
  celularNacional,
  situacaoPelasPessoas,
} from "./tipos";

/**
 * Clicksign -- API v3 (envelopes), REST no padrão JSON:API (issue #180).
 * Documentação: https://developers.clicksign.com
 *
 * Fluxo de envio (5 passos, todos no mesmo envelope):
 *   1. POST /envelopes                         cria o envelope (rascunho)
 *   2. POST /envelopes/{id}/documents          sobe o PDF (base64)
 *   3. POST /envelopes/{id}/signers            1 vez por pessoa
 *   4. POST /envelopes/{id}/requirements       2 por pessoa: qualificação (papel) e autenticação (e-mail ou WhatsApp)
 *   5. PATCH /envelopes/{id} status=running    ativa (NÃO avisa ninguém)
 *   6. POST /envelopes/{id}/notifications      avisa cada pessoa por e-mail ou WhatsApp (conforme `signature_request`)
 *
 * Autenticação: cabeçalho `Authorization: <token>` (sem "Bearer").
 * Sandbox: sandbox.clicksign.com  |  Produção: app.clicksign.com
 */

export interface CredenciaisClicksign {
  token: string;
}

const PAPEL_CLICKSIGN: Record<PapelSignatario, string> = {
  locador: "lessor",
  locatario: "lessee",
  testemunha: "witness",
};

export function hostClicksign(sandbox: boolean): string {
  return sandbox ? "https://sandbox.clicksign.com/api/v3" : "https://app.clicksign.com/api/v3";
}

export function criarClicksign(cred: CredenciaisClicksign, sandbox: boolean): ProvedorAssinatura {
  const base = hostClicksign(sandbox);
  if (!cred?.token) throw new ErroProvedorAssinatura("Falta o token da Clicksign em Configurações > Assinatura.");

  async function chamar(metodo: string, caminho: string, corpo?: unknown) {
    const resp = await fetchComTempo(`${base}${caminho}`, {
      method: metodo,
      headers: {
        Authorization: cred.token,
        "Content-Type": "application/vnd.api+json",
        Accept: "application/vnd.api+json",
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    if (resp.status === 503) {
      // A própria Clicksign documenta: 503 costuma ser o recurso "envelopes" ainda não ativado na conta.
      throw new ErroProvedorAssinatura(
        "A Clicksign respondeu 503: o recurso de envelopes (API v3) pode não estar ativado nesta conta. Peça a ativação para ajuda@clicksign.com.",
        503
      );
    }
    return lerResposta(resp, "Clicksign");
  }

  /** Dispara a solicitação de assinatura para todos do envelope (POST /envelopes/{id}/notifications). */
  async function notificarEnvelope(envelopeId: string, mensagem?: string): Promise<ResultadoNotificacao> {
    try {
      const r = await chamar("POST", `/envelopes/${envelopeId}/notifications`, { data: { type: "notifications", ...(mensagem ? { attributes: { message: mensagem } } : {}) } });
      const resumo: any[] = r?.data?.attributes?.summary || [];
      const total = resumo.length;
      const notificados = resumo.filter((x) => x?.notified).length;
      if (total && notificados < total) {
        return { ok: false, notificados, total, mensagem: `A Clicksign avisou ${notificados} de ${total} pessoas. Use "Reenviar notificação" ou confira os dados de quem faltou.` };
      }
      return { ok: true, notificados, total, mensagem: total ? `Solicitação de assinatura enviada para ${notificados} de ${total} pessoas.` : "Solicitação de assinatura enviada." };
    } catch (e: any) {
      const motivo = e?.message || String(e);
      const semLiberacao = e instanceof ErroProvedorAssinatura && (e.status === 403 || e.status === 503);
      return {
        ok: false,
        mensagem: `O contrato foi criado na Clicksign, mas o aviso às pessoas NÃO saiu: ${motivo}${semLiberacao ? " Pode ser recurso de notificação não liberado nesta conta: peça a ativação para ajuda@clicksign.com." : ""}`,
      };
    }
  }

  /** Cria o signatário e, se a Clicksign recusar (422), diz QUAL pessoa e QUAL campo está errado. */
  async function criarSignatario(envelopeId: string, pessoa: { nome: string }, corpo: unknown) {
    try {
      return await chamar("POST", `/envelopes/${envelopeId}/signers`, corpo);
    } catch (e: any) {
      if (e instanceof ErroProvedorAssinatura && e.status === 422) throw new ErroProvedorAssinatura(`${pessoa.nome}: ${traduzirErroSignatario(e)}`, 422, e.detalhe);
      throw e;
    }
  }

  return {
    nome: "clicksign",

    async testarConexao() {
      try {
        await chamar("GET", "/envelopes?page[size]=1");
        return { ok: true, detalhe: `Conectado à Clicksign (${sandbox ? "sandbox" : "produção"}).` };
      } catch (e: any) {
        return { ok: false, detalhe: e?.message || String(e) };
      }
    },

    async enviar(pedido: PedidoEnvio) {
      const env = await chamar("POST", "/envelopes", {
        data: {
          type: "envelopes",
          attributes: {
            name: pedido.titulo.slice(0, 100),
            locale: "pt-BR",
            auto_close: true,
            remind_interval: 3,
            block_after_refusal: true,
            default_subject: "Contrato de locação para assinar",
            default_message: pedido.mensagem || undefined,
          },
        },
      });
      const envelopeId: string = env?.data?.id;
      if (!envelopeId) throw new ErroProvedorAssinatura("A Clicksign não devolveu o id do envelope.", undefined, env);

      const doc = await chamar("POST", `/envelopes/${envelopeId}/documents`, {
        data: {
          type: "documents",
          attributes: {
            filename: pedido.nomeArquivo,
            content_base64: `data:application/pdf;base64,${pedido.pdf.toString("base64")}`,
          },
        },
      });
      const documentoId: string = doc?.data?.id;
      if (!documentoId) throw new ErroProvedorAssinatura("A Clicksign não devolveu o id do documento.", undefined, doc);

      const semWhatsApp: string[] = [];
      for (const s of pedido.signatarios) {
        const cpf = cpfFormatado(s.cpf);
        const celular = celularNacional(s.telefone);
        const temEmail = !!s.email;
        // A Clicksign aceita UM canal por tipo de aviso. Regra do sistema (16/dez/2026): o link
        // para assinar vai por e-mail e o WhatsApp recebe o aviso do documento assinado.
        // Sem e-mail (ou canal whatsapp pedido) o link vai pelo WhatsApp.
        const porWhats = s.canal === "whatsapp" || !temEmail;
        if (porWhats && !celular) throw new ErroProvedorAssinatura(`${s.nome}: informe o celular com DDD para enviar pelo WhatsApp.`);
        const corpoSignatario = (usaWhatsApp: boolean) => ({
          data: {
            type: "signers",
            attributes: {
              name: s.nome,
              ...(temEmail ? { email: s.email } : {}),
              ...(celular ? { phone_number: celular } : {}),
              // Sem CPF (ex.: testemunha sem cadastro) a Clicksign pede na hora de assinar.
              has_documentation: !!cpf,
              ...(cpf ? { documentation: cpf } : {}),
              refusable: true,
              communicate_events: {
                // WhatsApp precisa do recurso liberado no plano (Plus ou acima). Sem
                // liberação a Clicksign recusa aqui; nos casos "extra" tentamos de novo sem ele.
                signature_request: porWhats ? "whatsapp" : "email",
                // Lembrete só existe por e-mail; sem e-mail, desliga.
                signature_reminder: temEmail ? "email" : "none",
                document_signed: !temEmail ? "whatsapp" : celular && usaWhatsApp ? "whatsapp" : "email",
              },
            },
          },
        });
        let sig: any;
        if (!porWhats && celular) {
          try {
            sig = await criarSignatario(envelopeId, s, corpoSignatario(true));
          } catch (e: any) {
            if (!(e instanceof ErroProvedorAssinatura) || (e.status !== 422 && e.status !== 403)) throw e;
            semWhatsApp.push(s.nome);
            sig = await criarSignatario(envelopeId, s, corpoSignatario(false));
          }
        } else {
          sig = await criarSignatario(envelopeId, s, corpoSignatario(false));
        }
        const signerId: string = sig?.data?.id;
        const rel = {
          document: { data: { type: "documents", id: documentoId } },
          signer: { data: { type: "signers", id: signerId } },
        };
        await chamar("POST", `/envelopes/${envelopeId}/requirements`, {
          data: { type: "requirements", attributes: { action: "agree", role: PAPEL_CLICKSIGN[s.papel] }, relationships: rel },
        });
        // O "token" de segurança vai pelo mesmo canal escolhido (e-mail ou WhatsApp).
        await chamar("POST", `/envelopes/${envelopeId}/requirements`, {
          data: { type: "requirements", attributes: { action: "provide_evidence", auth: porWhats ? "whatsapp" : "email" }, relationships: rel },
        });
      }

      await chamar("PATCH", `/envelopes/${envelopeId}`, {
        data: { id: envelopeId, type: "envelopes", attributes: { status: "running" } },
      });

      // Passo 7 do guia da Clicksign: ATIVAR NÃO AVISA ninguém. Sem esta chamada o envelope
      // fica "em andamento" e nenhum e-mail/WhatsApp sai (foi o que aconteceu no 1º teste, 16/dez/2026).
      // Se falhar aqui o envelope já existe; guardamos o motivo e a tela oferece "Reenviar notificação".
      const notificacao = await notificarEnvelope(envelopeId, pedido.mensagem);
      if (semWhatsApp.length > 0) {
        notificacao.mensagem += ` O WhatsApp não foi usado para ${semWhatsApp.join(", ")} (o plano da Clicksign não libera WhatsApp ou o número foi recusado); o link foi só por e-mail.`;
      }

      return { envelopeId, documentoId, notificacao, bruto: { envelope: env?.data, documento: doc?.data } };
    },

    async consultar(envelopeId, documentoId) {
      const env = await chamar("GET", `/envelopes/${envelopeId}`);
      const statusEnv = String(env?.data?.attributes?.status || "");
      const sig = await chamar("GET", `/envelopes/${envelopeId}/signers`);
      let eventos: any[] = [];
      if (documentoId) {
        const ev = await chamar("GET", `/envelopes/${envelopeId}/documents/${documentoId}/events`).catch(() => null);
        eventos = Array.isArray(ev?.data) ? ev.data : [];
      }
      return interpretarClicksign(statusEnv, sig?.data || [], eventos);
    },

    async baixarAssinado(envelopeId, documentoId) {
      if (!documentoId) throw new ErroProvedorAssinatura("Falta o id do documento da Clicksign.");
      const doc = await chamar("GET", `/envelopes/${envelopeId}/documents/${documentoId}`);
      const url = doc?.data?.links?.files?.signed;
      if (!url) throw new ErroProvedorAssinatura("A Clicksign ainda não liberou o PDF assinado.");
      // O link vale só 5 minutos: baixar na hora.
      const resp = await fetchComTempo(url, {}, 60_000);
      if (!resp.ok) throw new ErroProvedorAssinatura(`Não consegui baixar o PDF assinado da Clicksign (${resp.status}).`);
      return Buffer.from(await resp.arrayBuffer());
    },

    async linkAtual(envelopeId, documentoId) {
      if (!documentoId) throw new ErroProvedorAssinatura("Falta o id do documento da Clicksign.");
      const doc = await chamar("GET", `/envelopes/${envelopeId}/documents/${documentoId}`);
      const arquivos = doc?.data?.links?.files || {};
      const url = arquivos.signed || arquivos.original;
      if (!url) throw new ErroProvedorAssinatura("A Clicksign não devolveu o link do contrato.");
      return { url, assinado: !!arquivos.signed };
    },

    async notificar(envelopeId, mensagem) {
      return notificarEnvelope(envelopeId, mensagem);
    },

    async cancelar(envelopeId, _motivo) {
      // Na v3 quem é cancelado é o documento do envelope.
      const docs = await chamar("GET", `/envelopes/${envelopeId}/documents`);
      for (const d of docs?.data || []) {
        if (d?.attributes?.status === "running") {
          await chamar("PATCH", `/envelopes/${envelopeId}/documents/${d.id}`, {
            data: { id: d.id, type: "documents", attributes: { status: "canceled" } },
          });
        }
      }
    },
  };
}

/**
 * Regra pura (testada): status do envelope + eventos do documento -> situação.
 * A Clicksign não informa a situação por pessoa no cadastro do signatário;
 * ela aparece nos eventos "sign" / "refusal" (e-mail em data.signer ou data.user).
 */
export function interpretarClicksign(statusEnvelope: string, signers: any[], eventos: any[]): SituacaoConsultada {
  const assinaram = new Set<string>();
  const recusaram = new Set<string>();
  let cancelado = statusEnvelope === "canceled";
  for (const ev of eventos) {
    const nome = ev?.attributes?.name;
    const d = ev?.attributes?.data || {};
    const email = String(d?.signer?.email || d?.user?.email || "").toLowerCase();
    if (nome === "sign" && email) assinaram.add(email);
    if (nome === "refusal" && email) recusaram.add(email);
    if (nome === "cancel") cancelado = true;
  }
  const signatarios = signers.map((s: any) => {
    const email = String(s?.attributes?.email || "").toLowerCase();
    const situacao: SituacaoSignatario = recusaram.has(email) ? "recusou" : assinaram.has(email) || statusEnvelope === "closed" ? "assinou" : "pendente";
    return { email, nome: s?.attributes?.name, situacao };
  });
  return {
    situacao: situacaoPelasPessoas(signatarios, { cancelado, concluido: statusEnvelope === "closed" }),
    signatarios,
    bruto: { statusEnvelope },
  };
}

const CAMPO_NA_TELA: Record<string, string> = {
  documentation: "CPF",
  birthday: "data de nascimento",
  phone_number: "celular",
  email: "e-mail",
  name: "nome",
};

/** Transforma o erro 422 da Clicksign em texto claro, dizendo qual campo está errado. */
export function traduzirErroSignatario(e: { message: string; detalhe?: unknown }): string {
  const erros: any[] = (e.detalhe as any)?.errors || [];
  const campos = new Set<string>();
  for (const er of erros) {
    const ponteiro = String(er?.source?.pointer || "").split("/").pop() || "";
    const detalhe = String(er?.detail || er?.title || "");
    const achado = Object.keys(CAMPO_NA_TELA).find((c) => ponteiro === c || detalhe.toLowerCase().startsWith(c));
    if (achado) campos.add(CAMPO_NA_TELA[achado]);
  }
  if (!campos.size) return `a Clicksign recusou os dados desta pessoa (${e.message}). Confira nome, CPF, e-mail e celular.`;
  const lista = [...campos].join(" e ");
  return `a Clicksign recusou o campo ${lista}. Corrija ${lista === "CPF" ? "o CPF" : `esse dado`} no cadastro ou na janela de envio.`;
}
