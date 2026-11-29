// Issue #138: edição inline do Código PIX no Financeiro.
//
// Um recebimento pago em várias partes aparece em várias LINHAS que têm o MESMO
// `id` (cada uma com `_rowKey` próprio). A edição precisa ser por linha, senão
// todas as linhas do recebimento viram campo ao mesmo tempo e brigam pelo foco.

export interface LinhaDoFinanceiro {
  id: string;
  _rowKey?: string;
}

export interface CelulaPixEmEdicao {
  /** Identifica a LINHA clicada (id + posição do pagamento parcial). */
  rowKey: string;
  /** Id do recebimento que será atualizado no banco. */
  id: string;
  /** Posição do pagamento no histórico (linhas de pagamento em partes); null = recebimento inteiro. */
  indice?: number | null;
}

/** Chave única da linha: `_rowKey` quando existe, senão o próprio id. */
export function chaveDaLinha(linha: LinhaDoFinanceiro): string {
  return linha._rowKey || linha.id;
}

/** Só a linha clicada fica em edição (e não todas que partilham o mesmo id). */
export function linhaEstaEmEdicao(celula: CelulaPixEmEdicao | null, linha: LinhaDoFinanceiro): boolean {
  return celula !== null && celula.rowKey === chaveDaLinha(linha);
}

/** Salva só se o valor mudou: clicar no campo e sair sem digitar não grava nada. */
export function deveSalvarPix(valorOriginal: string | null | undefined, valorDigitado: string | null | undefined): boolean {
  return (valorOriginal ?? "").trim() !== (valorDigitado ?? "").trim();
}

// Issue #144: cada LINHA tem o seu próprio Código PIX. Num recebimento pago em partes, o código de
// cada pagamento mora na própria entrada do histórico (`partial_payments[i].pix_code`); o campo
// `pix_code` do recebimento serve ao recebimento de 1 linha só e à linha do saldo em aberto.
// Recebimentos antigos têm um código só no recebimento (todas as linhas mostravam o mesmo): ele
// continua aparecendo nas linhas que ainda não têm código próprio, até alguém editar.

export interface EntradaComPix {
  pix_code?: string | null;
  [campo: string]: unknown;
}

/** Código a mostrar na linha: o da própria entrada; sem ele, o antigo do recebimento. */
export function pixDaEntrada(entrada: EntradaComPix | undefined, pixDoPagamento: string | null | undefined): string {
  if (entrada && entrada.pix_code !== undefined) return entrada.pix_code ?? "";
  return pixDoPagamento ?? "";
}

/**
 * Resultado de digitar `valor` numa linha. `indice` = posição da entrada no histórico, ou null
 * para a linha do recebimento inteiro (1 linha só, ou saldo em aberto).
 * Antes de mudar, "congela" nas entradas o código antigo do recebimento, para que mexer em uma
 * linha nunca altere o que as outras mostram.
 */
export function aplicarPixNaLinha(args: {
  partialPayments: EntradaComPix[];
  pixDoPagamento: string | null | undefined;
  indice: number | null;
  valor: string;
}): { partialPayments: EntradaComPix[]; pixDoPagamento: string | null } {
  const { partialPayments, pixDoPagamento, indice, valor } = args;
  const congeladas = partialPayments.map((e) =>
    e.pix_code !== undefined || !pixDoPagamento ? { ...e } : { ...e, pix_code: pixDoPagamento }
  );
  if (indice === null) {
    return { partialPayments: congeladas, pixDoPagamento: valor };
  }
  congeladas[indice] = { ...congeladas[indice], pix_code: valor };
  return { partialPayments: congeladas, pixDoPagamento: pixDoPagamento ?? null };
}
