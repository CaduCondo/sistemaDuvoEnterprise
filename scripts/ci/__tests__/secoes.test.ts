import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { montarQuadro, temFalha, resumoMd, blocoHtml } = require("../lib/secoes.cjs");

const sec = (secao: string, status: string, extra = {}) => ({ secao, titulo: secao, status, resumo: "r", ...extra });

describe("quadro de seções do relatório", () => {
  it("seção fixa que não gerou resultado aparece cinza, nunca some", () => {
    const q = montarQuadro([], {});
    const lint = q.linhas.find((l: { id: string }) => l.id === "qualidade-lint");
    expect(lint.status).toBe("nao-rodou");
  });
  it("seções planejadas vão numa linha só, e carga/stress avisam que não se aplicam a PROD", () => {
    const q = montarQuadro([], { ambiente: "PROD" });
    expect(q.planejadas.some((p: string) => p.includes("Carga") && p.includes("não se aplica a PROD"))).toBe(true);
    expect(q.linhas.some((l: { id: string }) => l.id === "carga")).toBe(false);
  });
  it("a mesma seção em DEV e PROD vira duas linhas com o ambiente no título", () => {
    const q = montarQuadro([sec("seguranca-rls", "passou", { ambiente: "DEV" }), sec("seguranca-rls", "aviso", { ambiente: "PROD" })], {});
    const rls = q.linhas.filter((l: { id: string }) => l.id === "seguranca-rls");
    expect(rls.map((l: { titulo: string }) => l.titulo)).toEqual(["Segurança — banco (RLS) (DEV)", "Segurança — banco (RLS) (PROD)"]);
  });
  it("detecta falha em qualquer seção", () => {
    expect(temFalha([sec("a", "passou"), sec("b", "falhou")])).toBe(true);
    expect(temFalha([sec("a", "aviso"), sec("b", "nao-rodou")])).toBe(false);
  });
  it("gera Markdown e HTML sem quebrar com texto especial", () => {
    const q = montarQuadro([sec("qualidade-lint", "aviso", { resumo: "<b>5</b> avisos" })], {});
    expect(resumoMd(q)).toContain("⚠️");
    expect(blocoHtml(q)).toContain("&lt;b&gt;5&lt;/b&gt;");
  });
});
