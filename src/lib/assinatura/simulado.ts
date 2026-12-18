import crypto from "crypto";
import { type ProvedorAssinatura, type SituacaoEnvelope, ErroProvedorAssinatura } from "./tipos";

/**
 * Provedor SIMULADO (issue #180) -- mesmo espírito da consulta de crédito
 * (#154): os testes automáticos e o DEV exercitam o caminho inteiro (enviar,
 * aviso automático, PDF assinado nos anexos) sem gastar nada e sem depender
 * de conta em provedor. Recusado em produção (ver escolha em `index.ts`).
 *
 * Como ele não tem servidor próprio, a situação de cada envelope simulado
 * fica guardada no próprio registro do envio (contract_signatures.provider_data)
 * e chega aqui por `estado`. O aviso automático do simulado é quem muda essa
 * situação (ex.: o teste "avisa" que todos assinaram).
 */
export function criarSimulado(estado: Record<string, SituacaoEnvelope | undefined> = {}): ProvedorAssinatura {
  return {
    nome: "simulado",
    async testarConexao() {
      return { ok: true, detalhe: "Provedor simulado: nada é enviado de verdade." };
    },
    async enviar(pedido) {
      if (!pedido.signatarios.length) throw new ErroProvedorAssinatura("Informe pelo menos uma pessoa para assinar.");
      return { envelopeId: `sim-${crypto.randomUUID()}`, documentoId: null, bruto: { simulado: true } };
    },
    async consultar(envelopeId) {
      const situacao = estado[envelopeId] || "enviado";
      return { situacao, signatarios: [], bruto: { simulado: true } };
    },
    async baixarAssinado() {
      return PDF_SIMULADO;
    },
    async cancelar() {
      /* nada a fazer */
    },
  };
}

/** PDF mínimo válido de 1 página com o texto "CONTRATO ASSINADO (SIMULADO)". */
const PDF_SIMULADO = (() => {
  const texto = "BT /F1 18 Tf 72 720 Td (CONTRATO ASSINADO - SIMULADO) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
})();
