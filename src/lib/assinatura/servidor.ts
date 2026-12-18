import crypto from "crypto";
import { criarClienteSupabaseAdmin } from "../supabaseServidor";
import { criptografar, descriptografar, iguaisSeguro } from "./cripto";
import {
  criarProvedor,
  credenciaisCompletas,
  ehProvedor,
  emProducao,
  CAMPOS_CREDENCIAIS,
  PROVEDORES,
  PROVEDORES_NA_TELA,
  situacaoFinal,
  ErroProvedorAssinatura,
  type ConfigAssinatura,
  type CredenciaisAssinatura,
  type NomeProvedor,
  type Signatario,
  type SituacaoEnvelope,
} from "./index";
import { celularNacional } from "./tipos";
import { montarMensagemAssinatura, remetenteDosSignatarios } from "./mensagem";
import { cpfValido } from "../documentoFiscal";
import { hmacConfere, idsDoAviso, situacaoSimuladaDoAviso } from "./webhook";

/**
 * Assinatura digital (issue #180) -- a parte do SERVIDOR que as rotas usam.
 * Toda regra mora aqui uma vez só; as rotas em src/pages/api só leem o pedido.
 */

const BUCKET = "uploads";
const db = () => criarClienteSupabaseAdmin() as any;

// ---------------------------------------------------------------- configuração

interface LinhaConfig {
  provider: NomeProvedor | null;
  sandbox: boolean;
  webhook_key: string;
  credentials_encrypted: string | null;
}

export interface ConfigCompleta extends ConfigAssinatura {
  webhookKey: string;
  /** true se existe credencial gravada mas a chave da Vercel não abre (chave trocada). */
  credenciaisIlegiveis: boolean;
}

export async function lerConfig(): Promise<ConfigCompleta> {
  const { data, error } = await db()
    .from("signature_settings")
    .select("provider, sandbox, webhook_key, credentials_encrypted")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const linha: LinhaConfig = data || { provider: null, sandbox: true, webhook_key: "", credentials_encrypted: null };
  const aberto = descriptografar(linha.credentials_encrypted);
  let credenciais: CredenciaisAssinatura = {};
  try {
    credenciais = aberto ? JSON.parse(aberto) : {};
  } catch {
    credenciais = {};
  }
  return {
    provedor: linha.provider,
    sandbox: linha.sandbox !== false,
    webhookKey: linha.webhook_key,
    credenciais,
    credenciaisIlegiveis: !!linha.credentials_encrypted && aberto === null,
  };
}

/** O que a tela pode ver: NUNCA o valor das credenciais, só se estão preenchidas. */
export function resumoParaTela(config: ConfigCompleta, origem: string) {
  const preenchidos: Record<string, Record<string, boolean>> = {};
  for (const p of Object.keys(CAMPOS_CREDENCIAIS) as (keyof typeof CAMPOS_CREDENCIAIS)[]) {
    preenchidos[p] = {};
    for (const f of CAMPOS_CREDENCIAIS[p]) preenchidos[p][f.campo] = !!(config.credenciais as any)?.[p]?.[f.campo];
  }
  const webhooks: Record<string, string> = {};
  for (const p of PROVEDORES) webhooks[p] = `${origem}/api/assinatura/webhook/${p}?chave=${config.webhookKey}`;
  return {
    provedor: config.provedor,
    sandbox: config.sandbox,
    preenchidos,
    completos: Object.fromEntries(PROVEDORES.map((p) => [p, credenciaisCompletas(p, config.credenciais)])),
    credenciaisIlegiveis: config.credenciaisIlegiveis,
    webhooks,
    simuladoPermitido: !emProducao(),
    provedoresNaTela: PROVEDORES_NA_TELA,
  };
}

/**
 * Grava a configuração. Credenciais: campo com texto = troca; campo ausente
 * ou vazio = mantém o que já estava; `limpar` = apaga aquele provedor.
 */
export async function salvarConfig(
  userId: string,
  pedido: { provedor?: unknown; sandbox?: unknown; credenciais?: unknown; limpar?: unknown }
) {
  const atual = await lerConfig();
  const provedor = pedido.provedor === null || pedido.provedor === "" ? null : pedido.provedor;
  if (provedor !== null && !ehProvedor(provedor)) throw new ErroProvedorAssinatura("Provedor inválido.");
  if (provedor === "simulado" && emProducao()) throw new ErroProvedorAssinatura("O provedor simulado não pode ser usado em produção.");

  const novas: CredenciaisAssinatura = atual.credenciaisIlegiveis ? {} : JSON.parse(JSON.stringify(atual.credenciais || {}));
  const recebidas = (pedido.credenciais && typeof pedido.credenciais === "object" ? pedido.credenciais : {}) as Record<string, Record<string, unknown>>;
  for (const p of Object.keys(CAMPOS_CREDENCIAIS) as (keyof typeof CAMPOS_CREDENCIAIS)[]) {
    for (const f of CAMPOS_CREDENCIAIS[p]) {
      const v = recebidas?.[p]?.[f.campo];
      if (typeof v === "string" && v.trim()) {
        if (v.length > 10_000) throw new ErroProvedorAssinatura(`Campo "${f.rotulo}" grande demais.`);
        (novas as any)[p] = { ...((novas as any)[p] || {}), [f.campo]: f.multilinha ? v.trim() : v.trim() };
      }
    }
  }
  if (Array.isArray(pedido.limpar)) {
    for (const p of pedido.limpar) if (typeof p === "string" && p in CAMPOS_CREDENCIAIS) delete (novas as any)[p];
  }

  const { error } = await db()
    .from("signature_settings")
    .upsert({
      id: 1,
      provider: provedor,
      sandbox: pedido.sandbox !== false,
      credentials_encrypted: criptografar(JSON.stringify(novas)),
      updated_at: new Date().toISOString(),
      updated_by: userId,
    });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- envios

export const CAMPOS_ENVIO =
  "id, rental_id, provider, sandbox, envelope_id, document_id, status, signers, signed_attachment_id, error_message, sent_by_name, created_at, updated_at, provider_data";

export function envioParaTela(l: any) {
  return {
    id: l.id,
    provedor: l.provider,
    sandbox: l.sandbox,
    situacao: l.status as SituacaoEnvelope,
    signatarios: l.signers,
    anexoAssinadoId: l.signed_attachment_id,
    erro: l.error_message,
    notificacao: l.provider_data?.notificacao ?? null,
    enviadoPor: l.sent_by_name,
    criadoEm: l.created_at,
    atualizadoEm: l.updated_at,
  };
}

export async function listarEnvios(rentalId: string) {
  const { data, error } = await db()
    .from("contract_signatures")
    .select(CAMPOS_ENVIO)
    .eq("rental_id", rentalId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

/** Contrato mais recente nos anexos da locação (categoria "contract"). */
export async function contratoDaLocacao(rentalId: string) {
  const { data, error } = await db().from("rentals").select("id, attachments").eq("id", rentalId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { locacao: null, contrato: null };
  const lista = Array.isArray(data.attachments) ? data.attachments : [];
  const contratos = lista.filter((a: any) => a?.category === "contract" && String(a?.name || a?.url || "").toLowerCase().includes(".pdf"));
  return { locacao: data, contrato: contratos[contratos.length - 1] || null };
}

/** Quem assina, sugerido pelo cadastro: locador + inquilino(s). A tela pode ajustar. */
export async function signatariosSugeridos(rentalId: string): Promise<Signatario[]> {
  const { data: loc, error } = await db()
    .from("rentals")
    .select("tenant_id, second_tenant_id, landlord_user_id")
    .eq("id", rentalId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!loc) return [];
  const lista: Signatario[] = [];
  if (loc.landlord_user_id) {
    const { data: u } = await db().from("system_users").select("name, email, cpf, phone, landlord_whatsapp").eq("id", loc.landlord_user_id).maybeSingle();
    if (u) lista.push({ nome: u.name || "", email: u.email || "", telefone: u.landlord_whatsapp || u.phone || null, canal: "email", cpf: u.cpf || null, papel: "locador" });
  }
  for (const id of [loc.tenant_id, loc.second_tenant_id].filter(Boolean)) {
    const { data: t } = await db().from("tenants").select("id, name, email, phone, cpf, document, document_type").eq("id", id).maybeSingle();
    if (t) lista.push({ nome: t.name || "", email: t.email || "", telefone: t.phone || null, canal: "email", cpf: t.document_type === "cnpj" ? null : t.cpf || t.document || null, papel: "locatario", tenantId: t.id });
  }
  return lista;
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Confere a lista que veio da tela (nome com 2 palavras, e-mail válido, papel conhecido). */
export function validarSignatarios(entrada: unknown): Signatario[] {
  if (!Array.isArray(entrada) || entrada.length === 0) throw new ErroProvedorAssinatura("Informe pelo menos uma pessoa para assinar.");
  if (entrada.length > 10) throw new ErroProvedorAssinatura("No máximo 10 pessoas por contrato.");
  const vistos = new Set<string>();
  return entrada.map((s: any, i: number) => {
    const nome = String(s?.nome || "").trim().replace(/\s+/g, " ");
    const email = String(s?.email || "").trim().toLowerCase();
    const papel = ["locador", "locatario", "testemunha"].includes(s?.papel) ? s.papel : null;
    const canal = s?.canal === "whatsapp" ? "whatsapp" : "email";
    const celular = celularNacional(s?.telefone);
    if (nome.split(" ").length < 2) throw new ErroProvedorAssinatura(`Pessoa ${i + 1}: informe nome e sobrenome.`);
    if (canal === "email" && !EMAIL_OK.test(email)) throw new ErroProvedorAssinatura(`${nome}: e-mail inválido ou vazio. Corrija no cadastro ou digite aqui.`);
    if (email && !EMAIL_OK.test(email)) throw new ErroProvedorAssinatura(`${nome}: e-mail inválido.`);
    if (canal === "whatsapp" && !celular) throw new ErroProvedorAssinatura(`${nome}: celular inválido. Informe DDD + número para enviar pelo WhatsApp.`);
    if (!papel) throw new ErroProvedorAssinatura(`${nome}: papel inválido.`);
    const chave = email || `tel:${celular}`;
    if (vistos.has(chave)) throw new ErroProvedorAssinatura(`${email ? `O e-mail ${email}` : `O celular de ${nome}`} aparece duas vezes.`);
    vistos.add(chave);
    // Testemunha: nome, e-mail, WhatsApp e CPF são obrigatórios (os dados entram no contrato).
    // Locador e inquilinos: o CPF vem do cadastro e a tela nem mostra o campo; se o do cadastro
    // estiver com dígitos errados, ele simplesmente não é enviado (a Clicksign recusaria o envio
    // inteiro com "documentation inválido", visto no DEV em 15/dez/2026).
    const cpfBruto = String(s?.cpf || "").replace(/\D/g, "");
    if (papel === "testemunha") {
      if (!celular) throw new ErroProvedorAssinatura(`${nome} (testemunha): informe o WhatsApp com DDD.`);
      if (!cpfValido(cpfBruto)) throw new ErroProvedorAssinatura(`${nome} (testemunha): informe um CPF válido.`);
      if (!EMAIL_OK.test(email)) throw new ErroProvedorAssinatura(`${nome} (testemunha): informe o e-mail.`);
    }
    const cpf = cpfBruto && cpfValido(cpfBruto) ? cpfBruto : "";
    return { nome: nome.slice(0, 120), email, telefone: celular, canal, cpf: cpf || null, papel };
  });
}

/** Caminho no bucket a partir da URL pública -- só aceita arquivo do NOSSO bucket. */
export function caminhoNoBucket(url: string, baseSupabase = process.env.NEXT_PUBLIC_SUPABASE_URL || ""): string | null {
  const prefixo = `${baseSupabase.replace(/\/$/, "")}/storage/v1/object/public/${BUCKET}/`;
  if (!baseSupabase || !url.startsWith(prefixo)) return null;
  const caminho = decodeURIComponent(url.slice(prefixo.length).split("?")[0]);
  return caminho.includes("..") ? null : caminho;
}

export async function enviarContrato(params: { rentalId: string; signatarios: unknown; userId: string; userName: string | null; mensagem?: unknown }) {
  const config = await lerConfig();
  if (!config.provedor) throw new ErroProvedorAssinatura("Nenhum provedor de assinatura escolhido. Configure em Configurações > Assinatura.");
  if (config.credenciaisIlegiveis) throw new ErroProvedorAssinatura("As credenciais gravadas não puderam ser abertas. Digite o token de novo em Configurações > Assinatura.");
  const signatarios = validarSignatarios(params.signatarios);

  const { locacao, contrato } = await contratoDaLocacao(params.rentalId);
  if (!locacao) throw new ErroProvedorAssinatura("Locação não encontrada.");
  if (!contrato) throw new ErroProvedorAssinatura("Esta locação ainda não tem o contrato em PDF nos anexos.");

  const emAndamento = (await listarEnvios(params.rentalId)).find((e: any) => e.status === "enviado" || e.status === "parcial");
  if (emAndamento) throw new ErroProvedorAssinatura("Já existe um envio em andamento. Cancele o anterior antes de enviar de novo.");

  const caminho = caminhoNoBucket(String(contrato.url || ""));
  if (!caminho) throw new ErroProvedorAssinatura("O contrato dos anexos não está no armazenamento do sistema (anexo antigo). Gere/anexe o PDF de novo.");
  const { data: arquivo, error: eBaixar } = await db().storage.from(BUCKET).download(caminho);
  if (eBaixar || !arquivo) throw new ErroProvedorAssinatura("Não consegui abrir o PDF do contrato nos anexos.");
  const pdf = Buffer.from(await arquivo.arrayBuffer());

  const provedor = criarProvedor(config);
  const nomeArquivo = String(contrato.name || "contrato.pdf");
  const r = await provedor.enviar({
    titulo: nomeArquivo.replace(/\.pdf$/i, ""),
    nomeArquivo,
    pdf,
    signatarios,
    mensagem: typeof params.mensagem === "string" && params.mensagem.trim() ? params.mensagem.slice(0, 1500) : montarMensagemAssinatura(remetenteDosSignatarios(signatarios)),
  });

  const { data, error } = await db()
    .from("contract_signatures")
    .insert({
      rental_id: params.rentalId,
      provider: provedor.nome,
      sandbox: config.sandbox,
      envelope_id: r.envelopeId,
      document_id: r.documentoId ?? null,
      status: "enviado",
      signers: signatarios.map((s) => ({ ...s, situacao: "pendente" })),
      source_attachment_id: contrato.id ?? null,
      provider_data: provedor.nome === "simulado" ? { situacao: "enviado" } : { notificacao: r.notificacao ?? null },
      // Aviso que não saiu fica visível na tela (e o botão "Reenviar notificação" resolve).
      error_message: r.notificacao && !r.notificacao.ok ? r.notificacao.mensagem : null,
      sent_by: params.userId,
      sent_by_name: params.userName,
    })
    .select(CAMPOS_ENVIO)
    .single();
  if (error) {
    // Foi para o provedor mas não gravou aqui: avisa com o id para não se perder.
    throw new ErroProvedorAssinatura(`O contrato foi enviado (id ${r.envelopeId} no provedor), mas não consegui gravar no sistema: ${error.message}`);
  }
  return data;
}

async function lerEnvio(id: string, rentalId?: string) {
  let q = db().from("contract_signatures").select(CAMPOS_ENVIO).eq("id", id);
  if (rentalId) q = q.eq("rental_id", rentalId);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

function provedorDoEnvio(config: ConfigCompleta, envio: any) {
  return criarProvedor(
    // O envio continua no provedor/ambiente em que foi feito, mesmo que a escolha tenha mudado depois.
    { ...config, sandbox: envio.sandbox },
    { provedor: envio.provider, estadoSimulado: { [envio.envelope_id]: envio.provider_data?.situacao } }
  );
}

/**
 * Reconsulta o provedor e grava a situação. Se todos assinaram, baixa o PDF
 * assinado e coloca nos anexos da locação -- UMA vez só (a "reserva" em
 * signed_attachment_id impede duplicar quando o aviso e o botão chegam juntos).
 */
export async function atualizarEnvio(envio: any) {
  if (situacaoFinal(envio.status) && (envio.status !== "assinado" || envio.signed_attachment_id)) return envio;
  const config = await lerConfig();
  const provedor = provedorDoEnvio(config, envio);
  const r = await provedor.consultar(envio.envelope_id, envio.document_id);

  const porEmail = new Map(r.signatarios.map((s) => [s.email, s.situacao]));
  const signers = (Array.isArray(envio.signers) ? envio.signers : []).map((s: any) => ({
    ...s,
    situacao: r.situacao === "assinado" ? "assinou" : porEmail.get(String(s.email).toLowerCase()) || s.situacao || "pendente",
  }));
  await db()
    .from("contract_signatures")
    .update({ status: r.situacao, signers, updated_at: new Date().toISOString(), error_message: null })
    .eq("id", envio.id);

  if (r.situacao === "assinado") await guardarAssinado(envio, provedor);
  return lerEnvio(envio.id);
}

async function guardarAssinado(envio: any, provedor: ReturnType<typeof criarProvedor>) {
  const anexoId = crypto.randomUUID();
  const { data: reservado } = await db()
    .from("contract_signatures")
    .update({ signed_attachment_id: anexoId })
    .eq("id", envio.id)
    .is("signed_attachment_id", null)
    .select("id");
  if (!reservado?.length) return; // outro pedido já está cuidando disso

  try {
    const pdf = await provedor.baixarAssinado(envio.envelope_id, envio.document_id);
    const caminho = `rental-attachments/${Date.now()}_assinado_${anexoId.slice(0, 8)}.pdf`;
    const { error: eUp } = await db().storage.from(BUCKET).upload(caminho, pdf, { contentType: "application/pdf", upsert: false });
    if (eUp) throw new Error(eUp.message);
    const { data: pub } = db().storage.from(BUCKET).getPublicUrl(caminho);

    const { data: loc, error: eLoc } = await db().from("rentals").select("attachments").eq("id", envio.rental_id).single();
    if (eLoc) throw new Error(eLoc.message);
    const lista = Array.isArray(loc?.attachments) ? loc.attachments : [];
    const original = lista.find((a: any) => a?.category === "contract");
    const nome = String(original?.name || "Contrato.pdf").replace(/\.pdf$/i, "") + " - ASSINADO.pdf";
    const novo = { id: anexoId, name: nome, url: pub.publicUrl, type: "application/pdf", uploadedAt: new Date().toISOString(), category: "contract_signed" };
    const { error: eGravar } = await db().from("rentals").update({ attachments: [...lista, novo] }).eq("id", envio.rental_id);
    if (eGravar) throw new Error(eGravar.message);
  } catch (e: any) {
    // Desfaz a reserva para a próxima tentativa (botão ou novo aviso) tentar de novo.
    await db()
      .from("contract_signatures")
      .update({ signed_attachment_id: null, error_message: `Assinado, mas não consegui guardar o PDF: ${e?.message || e}` })
      .eq("id", envio.id);
  }
}

export async function atualizarEnvioPorId(rentalId: string, envioId: string) {
  const envio = await lerEnvio(envioId, rentalId);
  if (!envio) throw new ErroProvedorAssinatura("Envio não encontrado.");
  return atualizarEnvio(envio);
}

/** "Abrir contrato na Clicksign": link temporário do contrato como está agora (assinado, se já foi). */
export async function linkDoContrato(rentalId: string, envioId: string) {
  const envio = await lerEnvio(envioId, rentalId);
  if (!envio) throw new ErroProvedorAssinatura("Envio não encontrado.");
  if (!envio.envelope_id) throw new ErroProvedorAssinatura("Este envio não tem contrato na plataforma.");
  const config = await lerConfig();
  const provedor = provedorDoEnvio(config, envio);
  if (!provedor.linkAtual) throw new ErroProvedorAssinatura("Esta plataforma não oferece o link do contrato.");
  return provedor.linkAtual(envio.envelope_id, envio.document_id);
}

/** Botão "Reenviar notificação": dispara de novo o aviso (e-mail/WhatsApp) de um envio em andamento. */
export async function notificarEnvio(rentalId: string, envioId: string) {
  const envio = await lerEnvio(envioId, rentalId);
  if (!envio) throw new ErroProvedorAssinatura("Envio não encontrado.");
  if (envio.status !== "enviado" && envio.status !== "parcial") throw new ErroProvedorAssinatura("Só dá para reenviar a notificação de um envio em andamento.");
  const config = await lerConfig();
  const provedor = provedorDoEnvio(config, envio);
  if (!provedor.notificar) throw new ErroProvedorAssinatura("Este provedor avisa as pessoas sozinho; não precisa reenviar.");
  const n = await provedor.notificar(envio.envelope_id, montarMensagemAssinatura(remetenteDosSignatarios(Array.isArray(envio.signers) ? envio.signers : [])));
  await db()
    .from("contract_signatures")
    .update({
      provider_data: { ...(envio.provider_data || {}), notificacao: n },
      error_message: n.ok ? null : n.mensagem,
      updated_at: new Date().toISOString(),
    })
    .eq("id", envio.id);
  return lerEnvio(envio.id);
}

export async function cancelarEnvio(rentalId: string, envioId: string) {
  const envio = await lerEnvio(envioId, rentalId);
  if (!envio) throw new ErroProvedorAssinatura("Envio não encontrado.");
  if (situacaoFinal(envio.status)) throw new ErroProvedorAssinatura("Este envio já terminou e não pode ser cancelado.");
  const config = await lerConfig();
  await provedorDoEnvio(config, envio).cancelar(envio.envelope_id, "Cancelado no sistema D'Uvo Enterprise");
  await db()
    .from("contract_signatures")
    .update({ status: "cancelado", updated_at: new Date().toISOString(), provider_data: { ...(envio.provider_data || {}), situacao: "cancelado" } })
    .eq("id", envio.id);
  return lerEnvio(envio.id);
}

/** Aviso automático. Devolve o código HTTP para a rota responder. */
export async function processarAviso(
  provedor: string,
  chave: string,
  corpoBruto: Buffer,
  cabecalhos: Record<string, string | string[] | undefined>
): Promise<{ status: number; mensagem: string }> {
  if (!ehProvedor(provedor)) return { status: 404, mensagem: "Provedor desconhecido" };
  const config = await lerConfig();
  if (!config.webhookKey || !chave || !iguaisSeguro(chave, config.webhookKey)) return { status: 401, mensagem: "Chave inválida" };
  if (provedor === "simulado" && emProducao()) return { status: 404, mensagem: "Indisponível" };
  const segredo = provedor === "simulado" ? null : (config.credenciais as any)?.[provedor]?.hmacSecret;
  if (!hmacConfere(provedor, corpoBruto, cabecalhos, segredo)) return { status: 401, mensagem: "Assinatura HMAC inválida" };

  let corpo: any = {};
  try {
    corpo = JSON.parse(corpoBruto.toString("utf8") || "{}");
  } catch {
    return { status: 400, mensagem: "Corpo inválido" };
  }
  const ids = idsDoAviso(provedor, corpo);
  if (!ids.length) return { status: 200, mensagem: "Sem envelope citado (ignorado)" };

  const lista = `(${ids.map((i) => `"${i.replace(/"/g, "")}"`).join(",")})`;
  const { data: envios, error } = await db()
    .from("contract_signatures")
    .select(CAMPOS_ENVIO)
    .eq("provider", provedor)
    .or(`envelope_id.in.${lista},document_id.in.${lista}`);
  if (error) throw new Error(error.message);
  if (!envios?.length) return { status: 200, mensagem: "Envelope não é deste sistema (ignorado)" };

  for (const envio of envios) {
    if (provedor === "simulado") {
      const s = situacaoSimuladaDoAviso(corpo);
      if (s) {
        envio.provider_data = { ...(envio.provider_data || {}), situacao: s };
        await db().from("contract_signatures").update({ provider_data: envio.provider_data }).eq("id", envio.id);
      }
    }
    await atualizarEnvio(envio);
  }
  return { status: 200, mensagem: "ok" };
}
