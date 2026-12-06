import { describe, it, expect } from "vitest";
import {
  escolherProvedor,
  provedorSimulado,
  consultaRecente,
  documentoDoInquilino,
} from "../consultaCredito";

// Issue #154: consulta de crédito do inquilino.
describe("consultaCredito", () => {
  describe("escolherProvedor", () => {
    it("sem fornecedor configurado, não consulta nada", () => {
      expect(escolherProvedor({} as NodeJS.ProcessEnv)).toBeNull();
      expect(escolherProvedor({ CREDIT_CHECK_PROVIDER: "" } as NodeJS.ProcessEnv)).toBeNull();
    });

    it("usa o simulado no DEV e nos testes", () => {
      expect(escolherProvedor({ CREDIT_CHECK_PROVIDER: "simulado", VERCEL_ENV: "preview" } as NodeJS.ProcessEnv)).toBe(provedorSimulado);
      expect(escolherProvedor({ CREDIT_CHECK_PROVIDER: " Simulado " } as NodeJS.ProcessEnv)).toBe(provedorSimulado);
    });

    it("recusa o simulado em produção, mesmo configurado por engano", () => {
      expect(escolherProvedor({ CREDIT_CHECK_PROVIDER: "simulado", VERCEL_ENV: "production" } as NodeJS.ProcessEnv)).toBeNull();
    });

    it("fornecedor desconhecido não consulta", () => {
      expect(escolherProvedor({ CREDIT_CHECK_PROVIDER: "qualquer" } as NodeJS.ProcessEnv)).toBeNull();
    });
  });

  describe("provedorSimulado", () => {
    it("documento terminado em dígito par: nada consta", async () => {
      const { resultado } = await provedorSimulado.consultar("cpf", "529.982.247-24");
      expect(resultado.temRestricao).toBe(false);
      expect(resultado.score).toBe(850);
      expect(resultado.pendencias).toHaveLength(0);
      expect(resultado.observacao).toMatch(/SIMULADO/);
    });

    it("documento terminado em dígito ímpar: com restrição", async () => {
      const { resultado } = await provedorSimulado.consultar("cpf", "52998224725");
      expect(resultado.temRestricao).toBe(true);
      expect(resultado.score).toBe(310);
      expect(resultado.pendencias).toHaveLength(2);
      expect(resultado.protestos).toHaveLength(1);
    });
  });

  describe("consultaRecente", () => {
    const agora = new Date("2026-12-06T12:00:00Z");
    it("consulta de há 2 horas ainda vale", () => {
      expect(consultaRecente("2026-12-06T10:00:00Z", agora)).toBe(true);
    });
    it("consulta de ontem (mais de 24h) já não vale", () => {
      expect(consultaRecente("2026-12-05T11:59:00Z", agora)).toBe(false);
    });
    it("sem consulta anterior", () => {
      expect(consultaRecente(null, agora)).toBe(false);
      expect(consultaRecente("lixo", agora)).toBe(false);
    });
  });

  describe("documentoDoInquilino", () => {
    it("pessoa física: usa o CPF", () => {
      expect(documentoDoInquilino({ document_type: "cpf", cpf: "529.982.247-25", document: "529.982.247-25" }))
        .toEqual({ tipo: "cpf", documento: "52998224725" });
    });
    it("cadastro antigo sem tipo: trata como CPF e cai no document se faltar o cpf", () => {
      expect(documentoDoInquilino({ document_type: null, cpf: null, document: "529.982.247-25" }))
        .toEqual({ tipo: "cpf", documento: "52998224725" });
    });
    it("empresa: usa o CNPJ guardado em document", () => {
      expect(documentoDoInquilino({ document_type: "cnpj", cpf: "", document: "11.222.333/0001-81" }))
        .toEqual({ tipo: "cnpj", documento: "11222333000181" });
    });
  });
});
