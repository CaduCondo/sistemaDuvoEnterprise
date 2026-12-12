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
 * Autentique -- API v2, GraphQL (não tem versão REST) -- issue #180.
 * Documentação: https://docs.autentique.com.br/api
 *
 * - Um endereço só: POST https://api.autentique.com.br/v2/graphql
 * - Autenticação: `Authorization: Bearer <token>` (gerado no painel).
 * - Sandbox NÃO é outro endereço: é o argumento `sandbox: true` na criação do
 *   documento (não gasta a franquia; a Autentique apaga depois de alguns dias).
 * - O PDF vai por upload "multipart" (graphql-multipart-request-spec):
 *   partes `operations`, `map` e `file`.
 */

export interface CredenciaisAutentique {
  token: string;
}

export const URL_AUTENTIQUE = "https://api.autentique.com.br/v2/graphql";

const MUTACAO_CRIAR = (sandbox: boolean) => `
mutation CriarDocumento($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!) {
  createDocument(sandbox: ${sandbox ? "true" : "false"}, document: $document, signers: $signers, file: $file) {
    id
    name
    signatures { public_id name email action { name } }
  }
}`;

// O id vai escrito direto na consulta (com JSON.stringify para escapar), em
// vez de variável: assim não dependemos do nome do tipo do id no esquema deles.
const CONSULTA_DOCUMENTO = (id: string) => `
query Documento {
  document(id: ${JSON.stringify(id)}) {
    id
    name
    files { original signed }
    signatures {
      public_id name email
      action { name }
      signed { created_at }
      rejected { created_at reason }
    }
  }
}`;

export function criarAutentique(cred: CredenciaisAutentique, sandbox: boolean): ProvedorAssinatura {
  if (!cred?.token) throw new ErroProvedorAssinatura("Falta o token da Autentique em Configurações > Assinatura.");
  const auth = { Authorization: `Bearer ${cred.token}` };

  async function graphql(query: string, variables?: Record<string, unknown>) {
    const resp = await fetchComTempo(URL_AUTENTIQUE, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    const corpo = await lerResposta(resp, "Autentique");
    if (corpo?.errors?.length) {
      throw new ErroProvedorAssinatura(`Autentique: ${corpo.errors[0]?.message || "erro na consulta"}.`, resp.status, corpo);
    }
    return corpo?.data;
  }

  return {
    nome: "autentique",

    async testarConexao() {
      try {
        const d = await graphql("query { me { id name email } }");
        return { ok: true, detalhe: `Conectado à Autentique como ${d?.me?.name || d?.me?.email || "usuário"}${sandbox ? " (modo teste)" : ""}.` };
      } catch (e: any) {
        return { ok: false, detalhe: e?.message || String(e) };
      }
    },

    async enviar(pedido: PedidoEnvio) {
      const operations = {
        query: MUTACAO_CRIAR(sandbox),
        variables: {
          document: { name: pedido.titulo, ...(pedido.mensagem ? { message: pedido.mensagem } : {}), refusable: true, locale: { country: "BR", language: "pt-BR" } },
          signers: pedido.signatarios.map((s) => ({
            email: s.email,
            action: s.papel === "testemunha" ? "SIGN_AS_A_WITNESS" : "SIGN",
          })),
          file: null,
        },
      };
      const form = new FormData();
      form.append("operations", JSON.stringify(operations));
      form.append("map", JSON.stringify({ file: ["variables.file"] }));
      form.append("file", new Blob([new Uint8Array(pedido.pdf)], { type: "application/pdf" }), pedido.nomeArquivo);

      const resp = await fetchComTempo(URL_AUTENTIQUE, { method: "POST", headers: auth, body: form }, 60_000);
      const corpo = await lerResposta(resp, "Autentique");
      if (corpo?.errors?.length) {
        throw new ErroProvedorAssinatura(`Autentique: ${corpo.errors[0]?.message || "erro ao criar o documento"}.`, resp.status, corpo);
      }
      const id = corpo?.data?.createDocument?.id;
      if (!id) throw new ErroProvedorAssinatura("A Autentique não devolveu o id do documento.", undefined, corpo);
      return { envelopeId: String(id), documentoId: null, bruto: corpo?.data?.createDocument };
    },

    async consultar(envelopeId) {
      const d = await graphql(CONSULTA_DOCUMENTO(envelopeId));
      if (!d?.document) return { situacao: "cancelado", signatarios: [], bruto: d };
      return interpretarAutentique(d.document);
    },

    async baixarAssinado(envelopeId) {
      const d = await graphql(CONSULTA_DOCUMENTO(envelopeId));
      const url = d?.document?.files?.signed;
      if (!url) throw new ErroProvedorAssinatura("A Autentique ainda não liberou o PDF assinado.");
      let resp = await fetchComTempo(url, {}, 60_000);
      if (resp.status === 401 || resp.status === 403) resp = await fetchComTempo(url, { headers: auth }, 60_000);
      if (!resp.ok) throw new ErroProvedorAssinatura(`Não consegui baixar o PDF assinado da Autentique (${resp.status}).`);
      return Buffer.from(await resp.arrayBuffer());
    },

    async cancelar(envelopeId) {
      // A Autentique não tem "cancelar": o caminho é excluir o documento.
      await graphql(`mutation Excluir { deleteDocument(id: ${JSON.stringify(envelopeId)}) }`);
    },
  };
}

/**
 * Regra pura (testada). Na lista de assinaturas a Autentique também coloca o
 * dono da conta, sem ação -- ele não conta (só quem tem `action`).
 */
export function interpretarAutentique(doc: any): SituacaoConsultada {
  const sigs = (Array.isArray(doc?.signatures) ? doc.signatures : []).filter((s: any) => s?.action?.name);
  const signatarios = sigs.map((s: any) => {
    const situacao: SituacaoSignatario = s?.rejected ? "recusou" : s?.signed ? "assinou" : "pendente";
    return { email: String(s?.email || "").toLowerCase(), nome: s?.name, situacao };
  });
  return {
    situacao: situacaoPelasPessoas(signatarios, { concluido: signatarios.length > 0 && signatarios.every((p: any) => p.situacao === "assinou") }),
    signatarios,
    bruto: { files: doc?.files },
  };
}
