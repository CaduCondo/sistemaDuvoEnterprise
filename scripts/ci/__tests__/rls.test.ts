import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { avaliarRls, problemasDaTabela } = require("../lib/rls.cjs");

const pol = (cmd: string, roles: string, qual: string | null, wc: string | null = null) => ({ nome: "x", cmd, roles, qual, with_check: wc });

describe("RLS: problemas de uma tabela", () => {
  it("tabela sem RLS", () => {
    expect(problemasDaTabela({ tabela: "a", rls: false, politicas: [] })).toEqual(["sem_rls"]);
  });
  it("RLS ligado e sem política = tudo negado = sem problema", () => {
    expect(problemasDaTabela({ tabela: "a", rls: true, politicas: [] })).toEqual([]);
  });
  it("política que exige login não é aberta", () => {
    const t = { tabela: "a", rls: true, politicas: [pol("SELECT", "{public}", "(auth.role() = 'authenticated'::text)")] };
    expect(problemasDaTabela(t)).toEqual([]);
  });
  it("SELECT true para public = leitura aberta; INSERT with_check true = escrita aberta", () => {
    const t = { tabela: "a", rls: true, politicas: [pol("SELECT", "{public}", "true"), pol("INSERT", "{anon}", null, "true")] };
    expect(problemasDaTabela(t).sort()).toEqual(["escrita_aberta", "leitura_aberta"]);
  });
  it("ALL true para public abre leitura e escrita", () => {
    const t = { tabela: "a", rls: true, politicas: [pol("ALL", "{public}", "true", "true")] };
    expect(problemasDaTabela(t).sort()).toEqual(["escrita_aberta", "leitura_aberta"]);
  });
  it("política aberta só para 'authenticated' não conta", () => {
    const t = { tabela: "a", rls: true, politicas: [pol("ALL", "{authenticated}", "true", "true")] };
    expect(problemasDaTabela(t)).toEqual([]);
  });
});

describe("RLS: comparação com a lista de exceções", () => {
  const aberta = { tabela: "antiga", rls: true, politicas: [pol("SELECT", "{public}", "true")] };
  it("exceção conhecida só avisa", () => {
    const s = avaliarRls([aberta], { antiga: ["leitura_aberta"] });
    expect(s.status).toBe("aviso");
    expect(s.numeros.falhas).toBe(0);
  });
  it("tabela nova sem RLS barra a rodada", () => {
    const s = avaliarRls([aberta, { tabela: "nova", rls: false, politicas: [] }], { antiga: ["leitura_aberta"] }, { mostrarNomes: true });
    expect(s.status).toBe("falhou");
    expect(s.detalhes[0].nome).toBe("nova");
  });
  it("por padrão não revela nome de tabela (repositório e logs são públicos)", () => {
    const s = avaliarRls([aberta], {});
    expect(s.status).toBe("falhou");
    expect(JSON.stringify(s)).not.toContain("antiga");
  });
  it("política nova aberta numa tabela conhecida barra", () => {
    const t = { tabela: "antiga", rls: true, politicas: [pol("SELECT", "{public}", "true"), pol("DELETE", "{public}", "true")] };
    expect(avaliarRls([t], { antiga: ["leitura_aberta"] }).status).toBe("falhou");
  });
  it("exceção já corrigida é apontada para sair da lista", () => {
    const s = avaliarRls([{ tabela: "antiga", rls: true, politicas: [] }], { antiga: ["leitura_aberta"] });
    expect(s.status).toBe("passou");
    expect(s.numeros.resolvidos).toBe(1);
  });
});
