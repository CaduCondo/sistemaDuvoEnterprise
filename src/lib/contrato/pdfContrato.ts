// Estilo e geração do PDF do contrato (roda no navegador, via html2pdf).
// Usado pela tela do contrato (ContratoLocacaoDialog) e pelo envio para
// assinatura, que refaz o PDF quando há testemunhas.

export const ESTILO_CONTRATO = `
  .contrato { font-family: "Times New Roman", serif; font-size: 12pt; line-height: 1.45; color: #000; text-align: justify; }
  .contrato h1 { font-size: 14pt; text-align: center; margin: 0 0 14px; }
  .contrato h3 { font-size: 12pt; margin: 14px 0 4px; }
  .contrato p { margin: 0 0 6px; }
  .contrato .resumo { border: 1px solid #000; padding: 8px 10px; margin-bottom: 12px; }
  .contrato .data-assinatura { margin-top: 18px; text-align: right; }
  .contrato .assinaturas { display: flex; gap: 40px; margin-top: 36px; align-items: flex-end; break-inside: avoid; page-break-inside: avoid; }
  .contrato .assinaturas.topo { align-items: flex-start; margin-top: 84px; }
  .contrato .assinatura { flex: 1; text-align: center; font-size: 11pt; }
  .contrato .linha { border-top: 1px solid #000; margin-bottom: 4px; }
  .contrato .testemunhas { margin-top: 18px; break-inside: avoid; page-break-inside: avoid; }
  .contrato .testemunha-contato { font-size: 9.5pt; }
  .contrato .capa { display: flex; flex-direction: column; justify-content: space-between; align-items: center; aspect-ratio: 180 / 255; text-align: center; page-break-after: always; break-after: page; }
  .contrato .capa-titulo { font-family: Arial, Helvetica, sans-serif; font-weight: bold; font-size: 15pt; }
  .contrato .capa-meio { display: flex; flex-direction: column; align-items: center; gap: 28px; }
  .contrato .capa-logo { width: 75%; max-width: 520px; height: auto; }
  .contrato .capa-site { font-family: Arial, Helvetica, sans-serif; font-size: 22pt; color: #1f2f6b; }
  .contrato .capa-rodape { font-family: Arial, Helvetica, sans-serif; font-size: 9.5pt; line-height: 1.5; text-align: center; }
  .contrato .testemunhas .assinaturas { margin-top: 64px; }
`;

/** Transforma o contrato (elemento já na tela) em PDF. A capa é a página 1 e não leva número. */
export async function gerarPdfDeElemento(el: HTMLElement, nomeArquivo: string): Promise<Blob> {
  const html2pdf = (await import("html2pdf.js")).default;
  const opt: any = {
    margin: [15, 15, 15, 15],
    filename: nomeArquivo,
    // Páginas viram imagem JPEG dentro do PDF. Com scale 2 / qualidade 0.98 cada contrato
    // pesava ~5,4 MB (dez/2026: 1,25 GB só de contratos no Storage de DEV e saída de dados
    // estourada). 1.5 / 0.8 mantém o texto nítido e deixa o arquivo em ~1 MB.
    image: { type: "jpeg", quality: 0.8 },
    html2canvas: { scale: 1.5, useCORS: true },
    jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    pagebreak: { mode: ["css", "legacy"] },
  };
  const pdf: any = await html2pdf().set(opt).from(el).toPdf().get("pdf");
  const total = pdf.internal.getNumberOfPages();
  const largura = pdf.internal.pageSize.getWidth();
  const altura = pdf.internal.pageSize.getHeight();
  pdf.setFont("times", "normal");
  pdf.setFontSize(9);
  for (let i = 2; i <= total; i++) {
    pdf.setPage(i);
    pdf.text(`Página ${i - 1} de ${total - 1}`, largura / 2, altura - 7, { align: "center" });
  }
  return pdf.output("blob") as Blob;
}

/** Mesma coisa, mas a partir do HTML: monta o contrato fora da tela (com a mesma largura da tela do contrato). */
export async function gerarPdfDeHtml(html: string, nomeArquivo: string): Promise<Blob> {
  const caixa = document.createElement("div");
  caixa.style.cssText = "position:fixed;left:-10000px;top:0;width:798px;background:#fff;";
  caixa.innerHTML = `<style>${ESTILO_CONTRATO}</style><div class="contrato">${html}</div>`;
  document.body.appendChild(caixa);
  try {
    const imagens = Array.from(caixa.querySelectorAll("img"));
    await Promise.all(
      imagens.map((img) => (img.complete ? Promise.resolve() : new Promise<void>((ok) => { img.onload = () => ok(); img.onerror = () => ok(); })))
    );
    return await gerarPdfDeElemento(caixa.querySelector(".contrato") as HTMLElement, nomeArquivo);
  } finally {
    document.body.removeChild(caixa);
  }
}
