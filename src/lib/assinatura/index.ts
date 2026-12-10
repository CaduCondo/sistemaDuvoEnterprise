import { criarClicksign, type CredenciaisClicksign } from "./clicksign";
import { criarDocusign, type CredenciaisDocusign } from "./docusign";
import { criarAutentique, type CredenciaisAutentique } from "./autentique";
import { criarSimulado } from "./simulado";
import { type NomeProvedor, type ProvedorAssinatura, type SituacaoEnvelope, ErroProvedorAssinatura, PROVEDORES } from "./tipos";

export * from "./tipos";

/**
 * Credenciais de cada provedor (já abertas, só no servidor). `hmacSecret` é
 * opcional: o segredo que o provedor usa para assinar o aviso automático.
 */
export interface CredenciaisAssinatura {
  clicksign?: Partial<CredenciaisClicksign> & { hmacSecret?: string };
  docusign?: Partial<CredenciaisDocusign> & { hmacSecret?: string };
  autentique?: Partial<CredenciaisAutentique> & { hmacSecret?: string };
}

export interface ConfigAssinatura {
  provedor: NomeProvedor | null;
  sandbox: boolean;
  credenciais: CredenciaisAssinatura;
}

/** Campos de cada provedor na tela (todos guardados criptografados). */
export const CAMPOS_CREDENCIAIS: Record<Exclude<NomeProvedor, "simulado">, { campo: string; rotulo: string; multilinha?: boolean; opcional?: boolean }[]> = {
  clicksign: [
    { campo: "token", rotulo: "Access Token" },
    { campo: "hmacSecret", rotulo: "HMAC SHA256 Secret do webhook", opcional: true },
  ],
  docusign: [
    { campo: "integrationKey", rotulo: "Integration Key" },
    { campo: "userId", rotulo: "API Username (User ID)" },
    { campo: "accountId", rotulo: "API Account ID" },
    { campo: "privateKey", rotulo: "Chave privada RSA", multilinha: true },
    { campo: "hmacSecret", rotulo: "Chave HMAC do Connect", opcional: true },
  ],
  autentique: [
    { campo: "token", rotulo: "Token da API" },
    { campo: "hmacSecret", rotulo: "Segredo do webhook", opcional: true },
  ],
};

export function ehProvedor(v: unknown): v is NomeProvedor {
  return typeof v === "string" && (PROVEDORES as string[]).includes(v);
}

/** Produção = Vercel production. O simulado nunca roda lá (dado inventado não pode virar contrato). */
export function emProducao(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === "production";
}

/**
 * Monta o provedor escolhido. `estadoSimulado` só serve para o simulado
 * (situação guardada no próprio registro do envio).
 */
export function criarProvedor(
  config: ConfigAssinatura,
  opcoes: { env?: NodeJS.ProcessEnv; estadoSimulado?: Record<string, SituacaoEnvelope | undefined>; provedor?: NomeProvedor } = {}
): ProvedorAssinatura {
  const nome = opcoes.provedor ?? config.provedor;
  if (!nome) throw new ErroProvedorAssinatura("Nenhum provedor de assinatura escolhido. Configure em Configurações > Assinatura.");
  const c = config.credenciais || {};
  switch (nome) {
    case "clicksign":
      return criarClicksign(c.clicksign as CredenciaisClicksign, config.sandbox);
    case "docusign":
      return criarDocusign(c.docusign as CredenciaisDocusign, config.sandbox);
    case "autentique":
      return criarAutentique(c.autentique as CredenciaisAutentique, config.sandbox);
    case "simulado":
      if (emProducao(opcoes.env)) throw new ErroProvedorAssinatura("O provedor simulado não pode ser usado em produção.");
      return criarSimulado(opcoes.estadoSimulado);
  }
}

/** Quais campos obrigatórios estão preenchidos (para a tela mostrar "configurado"). */
export function credenciaisCompletas(nome: NomeProvedor, c: CredenciaisAssinatura): boolean {
  if (nome === "simulado") return true;
  return CAMPOS_CREDENCIAIS[nome].filter((f) => !f.opcional).every((f) => !!(c as any)?.[nome]?.[f.campo]);
}
