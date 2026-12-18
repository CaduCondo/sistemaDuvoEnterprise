import { describe, it, expect, vi, afterEach } from "vitest";
import crypto from "crypto";
import { situacaoPelasPessoas, cpfFormatado, celularNacional, PROVEDORES_NA_TELA, criarProvedor, credenciaisCompletas, ErroProvedorAssinatura } from "../assinatura";
import { criptografar, descriptografar } from "../assinatura/cripto";
import { hmacConfere, idsDoAviso, situacaoSimuladaDoAviso } from "../assinatura/webhook";
import { montarMensagemAssinatura, remetenteDosSignatarios, celularBonito } from "../assinatura/mensagem";
import { criarClicksign, interpretarClicksign, traduzirErroSignatario } from "../assinatura/clicksign";
import { interpretarAutentique, criarAutentique } from "../assinatura/autentique";
import { interpretarDocusign, montarJwtDocusign } from "../assinatura/docusign";

// Issue #180: assinatura digital do contrato de locação.

const env = { SIGNATURE_ENCRYPTION_KEY: "chave-de-teste" } as unknown as NodeJS.ProcessEnv;

afterEach(() => vi.unstubAllGlobals());

describe("situação do envelope", () => {
  it("ninguém assinou -> enviado; um assinou -> parcial; todos -> assinado", () => {
    expect(situacaoPelasPessoas([{ situacao: "pendente" }, { situacao: "pendente" }])).toBe("enviado");
    expect(situacaoPelasPessoas([{ situacao: "assinou" }, { situacao: "pendente" }])).toBe("parcial");
    expect(situacaoPelasPessoas([{ situacao: "assinou" }, { situacao: "assinou" }])).toBe("assinado");
  });
  it("recusa vale mais que assinatura; cancelado vale mais que tudo", () => {
    expect(situacaoPelasPessoas([{ situacao: "assinou" }, { situacao: "recusou" }])).toBe("recusado");
    expect(situacaoPelasPessoas([{ situacao: "assinou" }], { cancelado: true })).toBe("cancelado");
  });
  it("CPF formatado para a Clicksign", () => {
    expect(cpfFormatado("52998224724")).toBe("529.982.247-24");
    expect(cpfFormatado("123")).toBeNull();
    expect(cpfFormatado(null)).toBeNull();
  });
});

describe("criptografia das credenciais", () => {
  it("guarda e abre o mesmo texto, sem deixar o token legível", () => {
    const pacote = criptografar('{"token":"segredo-123"}', env);
    expect(pacote).not.toContain("segredo-123");
    expect(descriptografar(pacote, env)).toBe('{"token":"segredo-123"}');
  });
  it("com outra chave (ou adulterado) não abre", () => {
    const pacote = criptografar("abc", env);
    expect(descriptografar(pacote, { SIGNATURE_ENCRYPTION_KEY: "outra" } as any)).toBeNull();
    expect(descriptografar(pacote.slice(0, -2) + "xx", env)).toBeNull();
    expect(descriptografar("lixo", env)).toBeNull();
  });
});

describe("escolha do provedor", () => {
  it("sem provedor escolhido, explica onde configurar", () => {
    expect(() => criarProvedor({ provedor: null, sandbox: true, credenciais: {} })).toThrow(/Configurações > Assinatura/);
  });
  it("simulado é recusado em produção", () => {
    expect(() => criarProvedor({ provedor: "simulado", sandbox: true, credenciais: {} }, { env: { VERCEL_ENV: "production" } as any })).toThrow(ErroProvedorAssinatura);
    expect(criarProvedor({ provedor: "simulado", sandbox: true, credenciais: {} }, { env: { VERCEL_ENV: "preview" } as any }).nome).toBe("simulado");
  });
  it("credenciais completas por provedor (HMAC é opcional)", () => {
    expect(credenciaisCompletas("clicksign", { clicksign: { token: "x" } })).toBe(true);
    expect(credenciaisCompletas("clicksign", {})).toBe(false);
    expect(credenciaisCompletas("docusign", { docusign: { integrationKey: "a", userId: "b", accountId: "c" } })).toBe(false);
  });
  it("sem token, nem cria o provedor", () => {
    expect(() => criarProvedor({ provedor: "autentique", sandbox: true, credenciais: {} })).toThrow(/token da Autentique/);
  });
});

describe("aviso automático (webhook)", () => {
  const corpo = Buffer.from('{"a":1}');
  const h = (s: string, enc: "hex" | "base64") => crypto.createHmac("sha256", s).update(corpo).digest(enc);

  it("Clicksign: Content-Hmac sha256=<hex>", () => {
    expect(hmacConfere("clicksign", corpo, { "content-hmac": `sha256=${h("s", "hex")}` }, "s")).toBe(true);
    expect(hmacConfere("clicksign", corpo, { "content-hmac": "sha256=errado" }, "s")).toBe(false);
  });
  it("Autentique: x-autentique-signature <hex>", () => {
    expect(hmacConfere("autentique", corpo, { "x-autentique-signature": h("s", "hex") }, "s")).toBe(true);
    expect(hmacConfere("autentique", corpo, {}, "s")).toBe(false);
  });
  it("DocuSign: X-DocuSign-Signature-N <base64>, basta uma bater", () => {
    expect(hmacConfere("docusign", corpo, { "x-docusign-signature-2": h("s", "base64") }, "s")).toBe(true);
    expect(hmacConfere("docusign", corpo, { "x-docusign-signature-1": "x" }, "s")).toBe(false);
  });
  it("sem segredo HMAC configurado, só a chave da URL protege", () => {
    expect(hmacConfere("clicksign", corpo, {}, null)).toBe(true);
  });
  it("acha os ids citados no aviso de cada provedor", () => {
    expect(idsDoAviso("clicksign", { document: { key: "doc1" } })).toEqual(["doc1"]);
    expect(idsDoAviso("docusign", { event: "envelope-completed", data: { envelopeId: "env1" } })).toEqual(["env1"]);
    expect(idsDoAviso("autentique", { event: { type: "document.finished", data: { id: "d9" } } })).toEqual(["d9"]);
    expect(idsDoAviso("simulado", {})).toEqual([]);
  });
  it("simulado só aceita situações conhecidas", () => {
    expect(situacaoSimuladaDoAviso({ situacao: "assinado" })).toBe("assinado");
    expect(situacaoSimuladaDoAviso({ situacao: "qualquer" })).toBeNull();
  });
});

describe("Clicksign", () => {
  it("envia nos 5 passos: envelope, documento, signatário, 2 requisitos e ativa", async () => {
    const chamadas: { metodo: string; url: string; corpo: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      chamadas.push({ metodo: init.method, url, corpo: init.body ? JSON.parse(init.body) : null });
      expect(init.headers.Authorization).toBe("tok");
      const id = url.endsWith("/envelopes") ? "env1" : url.endsWith("/documents") ? "doc1" : url.endsWith("/signers") ? "sig1" : "x";
      return new Response(JSON.stringify({ data: { id } }), { status: 201 });
    }));
    const p = criarClicksign({ token: "tok" }, true);
    const r = await p.enviar({
      titulo: "Contrato - Fulano",
      nomeArquivo: "c.pdf",
      pdf: Buffer.from("%PDF"),
      signatarios: [{ nome: "Fulano de Tal", email: "f@x.com", cpf: "52998224724", papel: "locatario" }],
    });
    expect(r).toMatchObject({ envelopeId: "env1", documentoId: "doc1" });
    expect(chamadas.map((c) => `${c.metodo} ${c.url.replace("https://sandbox.clicksign.com/api/v3", "")}`)).toEqual([
      "POST /envelopes",
      "POST /envelopes/env1/documents",
      "POST /envelopes/env1/signers",
      "POST /envelopes/env1/requirements",
      "POST /envelopes/env1/requirements",
      "PATCH /envelopes/env1",
      "POST /envelopes/env1/notifications",
    ]);
    expect(chamadas[6].corpo).toEqual({ data: { type: "notifications" } });
    expect(chamadas[1].corpo.data.attributes.content_base64).toMatch(/^data:application\/pdf;base64,/);
    expect(chamadas[2].corpo.data.attributes.documentation).toBe("529.982.247-24");
    expect(chamadas[3].corpo.data.attributes).toEqual({ action: "agree", role: "lessee" });
    expect(chamadas[4].corpo.data.attributes).toEqual({ action: "provide_evidence", auth: "email" });
    expect(chamadas[5].corpo.data.attributes.status).toBe("running");
  });

  it("aviso às pessoas: resumo parcial vira ok:false dizendo quantas foram avisadas", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/notifications")) {
        return new Response(JSON.stringify({ data: { attributes: { summary: [{ signer_id: "a", notified: true }, { signer_id: "b", notified: false }] } } }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: { id: "i" } }), { status: 201 });
    }));
    const r = await criarClicksign({ token: "t" }, true).enviar({
      titulo: "C", nomeArquivo: "c.pdf", pdf: Buffer.from("%PDF"),
      signatarios: [{ nome: "Maria Silva", email: "m@x.com", papel: "locatario" }],
    });
    expect(r.notificacao).toMatchObject({ ok: false, notificados: 1, total: 2 });
    expect(r.notificacao!.mensagem).toMatch(/1 de 2/);
  });

  it("aviso às pessoas: todos avisados = ok:true", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/notifications")) {
        return new Response(JSON.stringify({ data: { attributes: { summary: [{ signer_id: "a", notified: true }] } } }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: { id: "i" } }), { status: 201 });
    }));
    const r = await criarClicksign({ token: "t" }, true).enviar({
      titulo: "C", nomeArquivo: "c.pdf", pdf: Buffer.from("%PDF"),
      signatarios: [{ nome: "Maria Silva", email: "m@x.com", papel: "locatario" }],
    });
    expect(r.notificacao?.ok).toBe(true);
  });

  it("aviso às pessoas: erro 403 não derruba o envio e explica que NÃO saiu", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/notifications")) return new Response("{}", { status: 403 });
      return new Response(JSON.stringify({ data: { id: "i" } }), { status: 201 });
    }));
    const r = await criarClicksign({ token: "t" }, true).enviar({
      titulo: "C", nomeArquivo: "c.pdf", pdf: Buffer.from("%PDF"),
      signatarios: [{ nome: "Maria Silva", email: "m@x.com", papel: "locatario" }],
    });
    expect(r.envelopeId).toBe("i");
    expect(r.notificacao?.ok).toBe(false);
    expect(r.notificacao?.mensagem).toMatch(/NÃO saiu/);
  });

  it("reenviar notificação chama POST /envelopes/{id}/notifications", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ data: { attributes: { summary: [{ notified: true }] } } }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const r = await criarClicksign({ token: "t" }, true).notificar!("env9");
    const [url, init] = f.mock.calls[0] as unknown as [string, any];
    expect(url).toBe("https://sandbox.clicksign.com/api/v3/envelopes/env9/notifications");
    expect(init.method).toBe("POST");
    expect(r.ok).toBe(true);
  });

  it("mensagem do e-mail: assinatura com nome, cargo e celular do locador, num lugar só", () => {
    const rem = remetenteDosSignatarios([
      { nome: "Maria Silva", papel: "locatario", telefone: "11911112222" },
      { nome: "Carlos D'Uvo", papel: "locador", telefone: "+55 (21) 98765-4321" },
    ]);
    const m = montarMensagemAssinatura(rem);
    expect(m).toContain("Carlos D'Uvo\nCorretor imobiliário\nWhatsApp: (21) 98765-4321");
    expect(m).not.toMatch(/<|>/);
    expect(montarMensagemAssinatura(null)).not.toContain("WhatsApp");
    expect(celularBonito("123")).toBeNull();
  });

  it("a mensagem vai no aviso (campo message) e no reenvio", async () => {
    const corpos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      if (url.endsWith("/notifications")) corpos.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ data: { id: "i", attributes: { summary: [{ notified: true }] } } }), { status: 201 });
    }));
    const p = criarClicksign({ token: "t" }, true);
    await p.enviar({ titulo: "C", nomeArquivo: "c.pdf", pdf: Buffer.from("%PDF"), mensagem: "Olá TESTE", signatarios: [{ nome: "Maria Silva", email: "m@x.com", papel: "locatario" }] });
    await p.notificar!("i", "Outra");
    expect(corpos[0].data.attributes).toEqual({ message: "Olá TESTE" });
    expect(corpos[1].data.attributes).toEqual({ message: "Outra" });
  });

  it("link por e-mail e WhatsApp no aviso do documento assinado; sem WhatsApp no plano tenta de novo só com e-mail", async () => {
    const signers: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      if (url.endsWith("/signers")) {
        const c = JSON.parse(init.body).data.attributes.communicate_events;
        signers.push(c);
        if (c.document_signed === "whatsapp") return new Response(JSON.stringify({ errors: [{ detail: "whatsapp nao habilitado" }] }), { status: 422 });
      }
      return new Response(JSON.stringify({ data: { id: "i", attributes: { summary: [{ notified: true }] } } }), { status: 201 });
    }));
    const r = await criarClicksign({ token: "t" }, true).enviar({
      titulo: "C", nomeArquivo: "c.pdf", pdf: Buffer.from("%PDF"),
      signatarios: [{ nome: "Maria Silva", email: "m@x.com", telefone: "11987654321", papel: "locatario" }],
    });
    expect(signers[0]).toEqual({ signature_request: "email", signature_reminder: "email", document_signed: "whatsapp" });
    expect(signers[1]).toEqual({ signature_request: "email", signature_reminder: "email", document_signed: "email" });
    expect(r.notificacao?.mensagem).toMatch(/WhatsApp não foi usado para Maria Silva/);
  });

  it("contrato com testemunhas: dados entram nos espaços 1) e 2); sem testemunha ficam em branco", async () => {
    const { gerarContratoResidencial } = await import("../contrato/contratoResidencial");
    const L = { nome: "Carlos D'Uvo", cpf: "529.982.247-25", rg: "1", endereco: "Rua A, 1", cidade: "São Paulo", banco: "B", agencia: "1", operacao: "013", conta: "1", pix: "p", whatsapp: "11987654321" };
    const T = { nome: "Maria Silva", sexo: "F" as const, estadoCivil: "solteiro", profissao: "x", rg: "2", cpf: "529.982.247-25", tipoDocumento: "cpf", endereco: "Rua B, 2" };
    const base = {
      locador: L, locatario: T, locatario2: { ...T, nome: "Joana Souza" },
      imovel: { endereco: "Rua C, 3", cidadeUf: "São Paulo/SP", quartos: 1, banheiros: 1 },
      locacao: { inicio: "2027-01-01", termino: "2028-01-01", aluguel: 2500, diaVencimento: 5, primeiroVencimento: "2027-01-05", caucao: 2500, parcelasCaucao: 1 },
      dataAssinatura: "2026-12-16",
    };
    const sem = gerarContratoResidencial(base as any);
    expect(sem.html).toContain("1) Nome / CPF");
    expect(sem.html).toContain("2) Nome / CPF");
    const com = gerarContratoResidencial({
      ...base,
      testemunhas: [
        { nome: "Joao Souza", cpf: "529.982.247-25", email: "j@x.com", whatsapp: "(11) 98765-4321" },
        { nome: "Ana Lima", cpf: "111.444.777-35", email: "a@x.com", whatsapp: "(21) 91234-5678" },
      ],
    } as any);
    expect(com.html).toContain("<b>Joao Souza</b> / CPF: 529.982.247-25");
    expect(com.html).toContain("E-mail: a@x.com");
    expect(com.html).toContain("WhatsApp: (21) 91234-5678");
    expect(com.html).not.toContain("Nome / CPF");
  });

  it("link do contrato: devolve o assinado quando existe, senão o original", async () => {
    let docs: any = { links: { files: { original: "https://x/orig.pdf" } } };
    const f = vi.fn(async () => new Response(JSON.stringify({ data: docs }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const p = criarClicksign({ token: "t" }, true);
    expect(await p.linkAtual!("e1", "d1")).toEqual({ url: "https://x/orig.pdf", assinado: false });
    docs = { links: { files: { original: "https://x/orig.pdf", signed: "https://x/ass.pdf" } } };
    expect(await p.linkAtual!("e1", "d1")).toEqual({ url: "https://x/ass.pdf", assinado: true });
    const [url] = f.mock.calls[0] as unknown as [string];
    expect(url).toBe("https://sandbox.clicksign.com/api/v3/envelopes/e1/documents/d1");
    await expect(p.linkAtual!("e1", null)).rejects.toThrow(/id do documento/);
  });

  it("envio por WhatsApp: celular sem +55, canal whatsapp e token pelo WhatsApp", async () => {
    const chamadas: { url: string; corpo: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      chamadas.push({ url, corpo: init.body ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ data: { id: "i" } }), { status: 201 });
    }));
    await criarClicksign({ token: "tok" }, true).enviar({
      titulo: "C",
      nomeArquivo: "c.pdf",
      pdf: Buffer.from("%PDF"),
      signatarios: [{ nome: "Maria Silva", email: "", telefone: "+55 (11) 98765-4321", canal: "whatsapp", papel: "locatario" }],
    });
    const signer = chamadas.find((c) => c.url.endsWith("/signers"))!.corpo.data.attributes;
    expect(signer.phone_number).toBe("11987654321");
    expect(signer.email).toBeUndefined();
    expect(signer.communicate_events).toEqual({ signature_request: "whatsapp", signature_reminder: "none", document_signed: "whatsapp" });
    const reqs = chamadas.filter((c) => c.url.endsWith("/requirements")).map((c) => c.corpo.data.attributes);
    expect(reqs[1]).toEqual({ action: "provide_evidence", auth: "whatsapp" });
  });

  it("WhatsApp sem celular válido não envia nada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: { id: "i" } }), { status: 201 })));
    await expect(
      criarClicksign({ token: "tok" }, true).enviar({
        titulo: "C", nomeArquivo: "c.pdf", pdf: Buffer.from("%PDF"),
        signatarios: [{ nome: "Maria Silva", email: "m@x.com", telefone: "123", canal: "whatsapp", papel: "locatario" }],
      })
    ).rejects.toThrow(/celular/);
  });

  it("produção usa app.clicksign.com", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    await criarClicksign({ token: "t" }, false).testarConexao();
    expect(String((f.mock.calls[0] as any[])[0])).toMatch(/^https:\/\/app\.clicksign\.com\/api\/v3/);
  });

  it("422 em documentation: diz QUAL pessoa e QUAL campo (CPF) está errado", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/signers")) {
        return new Response(JSON.stringify({ errors: [{ detail: "documentation - inválido", source: { pointer: "/data/attributes/documentation" } }] }), { status: 422 });
      }
      return new Response(JSON.stringify({ data: { id: "i" } }), { status: 201 });
    }));
    await expect(
      criarClicksign({ token: "t" }, true).enviar({
        titulo: "C", nomeArquivo: "c.pdf", pdf: Buffer.from("%PDF"),
        signatarios: [{ nome: "Debora Pires", email: "d@x.com", cpf: "52998224724", canal: "email", papel: "locatario" }],
      })
    ).rejects.toThrow(/Debora Pires: a Clicksign recusou o campo CPF/);
  });

  it("traduz o campo mesmo quando a Clicksign só manda o texto do detalhe", () => {
    expect(traduzirErroSignatario({ message: "x", detalhe: { errors: [{ detail: "phone_number - inválido" }] } })).toMatch(/celular/);
    expect(traduzirErroSignatario({ message: "erro 422: algo", detalhe: {} })).toMatch(/Confira nome, CPF, e-mail e celular/);
  });

  it("sem CPF: não manda documentation e marca has_documentation=false", async () => {
    const corpos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
      if (url.endsWith("/signers")) corpos.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ data: { id: "i" } }), { status: 201 });
    }));
    await criarClicksign({ token: "t" }, true).enviar({
      titulo: "C", nomeArquivo: "c.pdf", pdf: Buffer.from("%PDF"),
      signatarios: [{ nome: "Maria Silva", email: "m@x.com", cpf: null, canal: "email", papel: "locatario" }],
    });
    expect(corpos[0].data.attributes.has_documentation).toBe(false);
    expect(corpos[0].data.attributes).not.toHaveProperty("documentation");
  });

  it("503 explica que o recurso de envelopes pode não estar ativado", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const r = await criarClicksign({ token: "t" }, true).testarConexao();
    expect(r.ok).toBe(false);
    expect(r.detalhe).toMatch(/ativado.*ajuda@clicksign\.com/);
  });

  it("modo teste usa o sandbox e o token vai no cabeçalho, sem Bearer e fora da URL", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    await criarClicksign({ token: "TOKEN-X" }, true).testarConexao();
    const [url, init] = f.mock.calls[0] as unknown as [string, any];
    expect(url.startsWith("https://sandbox.clicksign.com/api/v3/envelopes")).toBe(true);
    expect(url).not.toContain("TOKEN-X");
    expect(init.headers.Authorization).toBe("TOKEN-X");
  });

  it("token recusado vira mensagem simples", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    const r = await criarClicksign({ token: "t" }, true).testarConexao();
    expect(r.ok).toBe(false);
    expect(r.detalhe).toMatch(/recusou o acesso/);
  });

  it("interpreta eventos: 1 de 2 assinou = parcial; envelope closed = assinado", () => {
    const signers = [{ attributes: { email: "a@x.com" } }, { attributes: { email: "b@x.com" } }];
    const ev = [{ attributes: { name: "sign", data: { signer: { email: "A@x.com" } } } }];
    expect(interpretarClicksign("running", signers, ev).situacao).toBe("parcial");
    expect(interpretarClicksign("closed", signers, []).situacao).toBe("assinado");
    expect(interpretarClicksign("running", signers, [{ attributes: { name: "refusal", data: { user: { email: "b@x.com" } } } }]).situacao).toBe("recusado");
  });
});

describe("Autentique", () => {
  it("envia por upload multipart com sandbox: true", async () => {
    let form: FormData | null = null;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: any) => {
      form = init.body;
      expect(init.headers.Authorization).toBe("Bearer tk");
      return new Response(JSON.stringify({ data: { createDocument: { id: "doc-a" } } }), { status: 200 });
    }));
    const r = await criarAutentique({ token: "tk" }, true).enviar({
      titulo: "Contrato",
      nomeArquivo: "c.pdf",
      pdf: Buffer.from("%PDF"),
      signatarios: [{ nome: "T", email: "t@x.com", papel: "testemunha" }],
    });
    expect(r.envelopeId).toBe("doc-a");
    const ops = JSON.parse(String(form!.get("operations")));
    expect(ops.query).toMatch(/sandbox: true/);
    expect(ops.variables.signers[0]).toEqual({ email: "t@x.com", action: "SIGN_AS_A_WITNESS" });
    expect(JSON.parse(String(form!.get("map")))).toEqual({ file: ["variables.file"] });
    expect(form!.get("file")).toBeTruthy();
  });

  it("erro GraphQL vira mensagem", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ errors: [{ message: "unauthenticated" }] }), { status: 200 })));
    const r = await criarAutentique({ token: "tk" }, true).testarConexao();
    expect(r).toMatchObject({ ok: false });
    expect(r.detalhe).toMatch(/unauthenticated/);
  });

  it("ignora o dono da conta (sem ação) e soma assinaturas", () => {
    const doc = {
      signatures: [
        { email: "dono@x.com", action: null },
        { email: "a@x.com", action: { name: "SIGN" }, signed: { created_at: "x" } },
        { email: "b@x.com", action: { name: "SIGN" } },
      ],
    };
    expect(interpretarAutentique(doc).situacao).toBe("parcial");
    doc.signatures[2] = { ...doc.signatures[2], signed: { created_at: "y" } } as any;
    expect(interpretarAutentique(doc).situacao).toBe("assinado");
    expect(interpretarAutentique({ signatures: [{ email: "a", action: { name: "SIGN" }, rejected: {} }] }).situacao).toBe("recusado");
  });
});

describe("DocuSign", () => {
  it("JWT RS256 com os campos do JWT Grant, conferível com a chave pública", () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
    const jwt = montarJwtDocusign({ integrationKey: "ik", userId: "uid", accountId: "acc", privateKey: pem }, true, 1000);
    const [h, c, s] = jwt.split(".");
    const corpo = JSON.parse(Buffer.from(c, "base64url").toString());
    expect(corpo).toEqual({ iss: "ik", sub: "uid", aud: "account-d.docusign.com", iat: 1000, exp: 4600, scope: "signature impersonation" });
    expect(crypto.createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
  });

  it("interpreta status: completed, voided, declined", () => {
    expect(interpretarDocusign("completed", [{ email: "a", status: "completed" }]).situacao).toBe("assinado");
    expect(interpretarDocusign("sent", [{ email: "a", status: "completed" }, { email: "b", status: "sent" }]).situacao).toBe("parcial");
    expect(interpretarDocusign("voided", []).situacao).toBe("cancelado");
    expect(interpretarDocusign("declined", [{ email: "a", status: "declined" }]).situacao).toBe("recusado");
  });
});

describe("regras do servidor", async () => {
  const { caminhoNoBucket, validarSignatarios } = await import("../assinatura/servidor");

  it("só aceita PDF do nosso bucket (não baixa endereço qualquer)", () => {
    const base = "https://abc.supabase.co";
    expect(caminhoNoBucket(`${base}/storage/v1/object/public/uploads/rental-attachments/1_x.pdf`, base)).toBe("rental-attachments/1_x.pdf");
    expect(caminhoNoBucket("https://malicioso.com/x.pdf", base)).toBeNull();
    expect(caminhoNoBucket(`${base}/storage/v1/object/public/uploads/../segredo`, base)).toBeNull();
    expect(caminhoNoBucket("/uploads/antigo.pdf", base)).toBeNull();
  });

  it("celular brasileiro: aceita com ou sem +55, recusa o que não é celular", () => {
    expect(celularNacional("+55 (11) 98765-4321")).toBe("11987654321");
    expect(celularNacional("1132165498")).toBe("1132165498");
    expect(celularNacional("98765")).toBeNull();
    expect(celularNacional(null)).toBeNull();
  });

  it("hoje só a Clicksign aparece na tela; os outros continuam prontos no código", () => {
    expect(PROVEDORES_NA_TELA).toEqual(["clicksign"]);
  });

  it("WhatsApp: e-mail é opcional, mas o celular é obrigatório", () => {
    const ok = validarSignatarios([{ nome: "Maria Silva", email: "", telefone: "(11) 98765-4321", canal: "whatsapp", papel: "locatario" }]);
    expect(ok[0]).toMatchObject({ canal: "whatsapp", telefone: "11987654321", email: "" });
    expect(() => validarSignatarios([{ nome: "Maria Silva", email: "m@x.com", telefone: "", canal: "whatsapp", papel: "locatario" }])).toThrow(/celular inválido/);
    expect(() => validarSignatarios([{ nome: "Maria Silva", email: "", canal: "email", papel: "locatario" }])).toThrow(/e-mail inválido/);
  });

  it("locador/inquilino: CPF do cadastro com dígitos errados NÃO trava o envio, só não é enviado", () => {
    expect(validarSignatarios([{ nome: "Debora Pires", email: "d@x.com", cpf: "322.194.553-81", papel: "locatario" }])[0].cpf).toBeNull();
    expect(validarSignatarios([{ nome: "Debora Pires", email: "d@x.com", cpf: "", papel: "locatario" }])[0].cpf).toBeNull();
    expect(validarSignatarios([{ nome: "Debora Pires", email: "d@x.com", cpf: "529.982.247-25", papel: "locatario" }])[0].cpf).toBe("52998224725");
  });

  it("testemunha: nome, e-mail, WhatsApp e CPF válidos são obrigatórios", () => {
    const base = { nome: "Joao Souza", email: "j@x.com", telefone: "(11) 98765-4321", cpf: "529.982.247-25", papel: "testemunha" as const };
    expect(validarSignatarios([base])[0]).toMatchObject({ papel: "testemunha", cpf: "52998224725", telefone: "11987654321" });
    expect(() => validarSignatarios([{ ...base, telefone: "" }])).toThrow(/testemunha.*WhatsApp/);
    expect(() => validarSignatarios([{ ...base, cpf: "" }])).toThrow(/testemunha.*CPF válido/);
    expect(() => validarSignatarios([{ ...base, cpf: "529.982.247-24" }])).toThrow(/CPF válido/);
    expect(() => validarSignatarios([{ ...base, email: "" }])).toThrow(/e-mail/);
  });

  it("confere quem assina: nome e sobrenome, e-mail, sem repetir", () => {
    const ok = validarSignatarios([{ nome: " Maria  Silva ", email: "M@X.com", cpf: "529.982.247-25", papel: "locatario" }]);
    expect(ok).toEqual([{ nome: "Maria Silva", email: "m@x.com", telefone: null, canal: "email", cpf: "52998224725", papel: "locatario" }]);
    expect(() => validarSignatarios([])).toThrow(/pelo menos uma/);
    expect(() => validarSignatarios([{ nome: "Maria", email: "m@x.com", papel: "locador" }])).toThrow(/nome e sobrenome/);
    expect(() => validarSignatarios([{ nome: "Maria Silva", email: "", papel: "locador" }])).toThrow(/e-mail inválido/);
    expect(() =>
      validarSignatarios([
        { nome: "A B", email: "a@x.com", papel: "locador" },
        { nome: "C D", email: "A@x.com", papel: "testemunha" },
      ])
    ).toThrow(/duas vezes/);
  });
});
