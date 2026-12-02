import { describe, expect, test } from "vitest";
import { locaisVisiveis, podeVerLocal } from "../permissoesLocal";

// Issue #148: financeiro SEM nenhum local liberado via TODOS os locais no Financeiro.
describe("locais que o perfil pode ver (#148)", () => {
  test("admin e corretor veem todos os locais (sem restrição)", () => {
    expect(locaisVisiveis("admin", [])).toBeNull();
    expect(locaisVisiveis("broker", ["a"])).toBeNull();
  });

  test("financeiro vê só os locais liberados", () => {
    expect(locaisVisiveis("financial", ["a", "b"])).toEqual(["a", "b"]);
    expect(podeVerLocal(locaisVisiveis("financial", ["a"]), "a")).toBe(true);
    expect(podeVerLocal(locaisVisiveis("financial", ["a"]), "b")).toBe(false);
  });

  test("financeiro SEM nenhum local liberado não vê nenhum (o defeito mostrava todos)", () => {
    const restricao = locaisVisiveis("financial", []);
    expect(restricao).toEqual([]);
    expect(podeVerLocal(restricao, "a")).toBe(false);
  });

  test("sem restrição, qualquer local é visível; local desconhecido não passa para o financeiro", () => {
    expect(podeVerLocal(null, "qualquer")).toBe(true);
    expect(podeVerLocal(["a"], undefined)).toBe(false);
    expect(podeVerLocal(["a"], null)).toBe(false);
  });
});
