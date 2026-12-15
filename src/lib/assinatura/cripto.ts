import crypto from "crypto";

/**
 * Criptografia das credenciais dos provedores de assinatura (issue #180).
 *
 * Decisão do Cadu (10/dez/2026): o token é digitado na aba Configurações >
 * Assinatura. Para não ficar "em texto puro" no banco, ele é guardado com
 * AES-256-GCM (padrão de mercado; o GCM também detecta adulteração).
 *
 * A chave NÃO fica no banco nem no código: vem da variável de ambiente
 * SIGNATURE_ENCRYPTION_KEY (ou, se ela não existir, do segredo da sessão já
 * configurado na Vercel). Quem só tem acesso ao banco não consegue ler o token.
 * Se a chave mudar um dia, o sistema avisa e é só digitar o token de novo.
 */

function chave(env: NodeJS.ProcessEnv = process.env): Buffer {
  const segredo = env.SIGNATURE_ENCRYPTION_KEY || env.AUTH_SESSION_SECRET || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!segredo) throw new Error("Servidor sem chave para criptografar as credenciais de assinatura.");
  // Rótulo fixo: a mesma senha-mãe gera uma chave diferente da usada na sessão.
  return crypto.createHash("sha256").update(`assinatura-digital:v1:${segredo}`).digest();
}

/** Texto -> "v1.<iv>.<tag>.<dados>" (base64). */
export function criptografar(texto: string, env?: NodeJS.ProcessEnv): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", chave(env), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), dados.toString("base64")].join(".");
}

/** Devolve null se não der para abrir (chave trocada ou dado adulterado). */
export function descriptografar(pacote: string | null | undefined, env?: NodeJS.ProcessEnv): string | null {
  if (!pacote) return null;
  const [versao, iv, tag, dados] = pacote.split(".");
  if (versao !== "v1" || !iv || !tag || !dados) return null;
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", chave(env), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Comparação em tempo constante (não deixa "adivinhar" a chave pelo tempo de resposta). */
export function iguaisSeguro(a: string, b: string): boolean {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}
