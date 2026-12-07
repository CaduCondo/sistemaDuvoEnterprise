import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { tagsAfetadas, expressoesSanity } = require("../lib/telasAfetadas.cjs");

describe("sanity: telas afetadas por um pacote (#157)", () => {
  it("mexer na tela de Recebimentos escolhe @pagamentos", () => {
    expect(tagsAfetadas(["src/pages/payments.tsx"])).toEqual(["@pagamentos"]);
  });

  it("mexer na conta da rescisão escolhe @rescisao", () => {
    expect(tagsAfetadas(["src/lib/totalDaRescisao.ts"])).toEqual(["@rescisao"]);
  });

  it("junta as telas de vários arquivos, sem repetir", () => {
    expect(
      tagsAfetadas(["src/pages/tenants.tsx", "src/components/tenants/Form.tsx", "src/pages/properties.tsx"])
    ).toEqual(["@imoveis", "@inquilinos"]);
  });

  it("documentação, workflow e script de CI não escolhem tela nenhuma", () => {
    expect(
      tagsAfetadas(["docs/REGRAS_DE_NEGOCIO.md", ".github/workflows/smoke.yml", "scripts/ci/telas-afetadas.js"])
    ).toEqual([]);
  });

  it("arquivo geral (Layout) não escolhe tela: quem cobre é a rodada inteira", () => {
    expect(tagsAfetadas(["src/components/Layout.tsx", "package.json"])).toEqual([]);
  });

  it("monta as expressões do Cucumber para o sanity e para o restante", () => {
    expect(expressoesSanity(["@caucoes", "@pagamentos"])).toEqual({
      sanity: "@sistemaCompleto and (@caucoes or @pagamentos)",
      restante: "@sistemaCompleto and not (@caucoes or @pagamentos)",
    });
  });

  it("sem tela afetada, não há sanity e o restante é tudo", () => {
    expect(expressoesSanity([])).toEqual({ sanity: "", restante: "@sistemaCompleto" });
  });
});
