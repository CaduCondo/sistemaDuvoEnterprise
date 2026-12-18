/**
 * Regra de exclusão de uma locação e seus recebimentos (issue #201, 17/dez/2026).
 *
 *  - "Sim, deletar também pagos/parciais" → apaga TODOS os recebimentos, de
 *    qualquer status, e a locação some de verdade do banco.
 *  - "Não" → recebimentos PAGOS e PARCIAIS ficam intactos (o Financeiro não
 *    muda); os demais (pendente/atrasado) são apagados. Como o banco apaga os
 *    recebimentos junto com a locação (CASCADE), nesse caso a locação é só
 *    arquivada (status 'deleted').
 */
export const STATUS_EFETIVADOS = ["paid", "partial"] as const;

export function planoDeExclusao(statusDosRecebimentos: string[], apagarPagos: boolean) {
  const temEfetivados = statusDosRecebimentos.some((s) =>
    (STATUS_EFETIVADOS as readonly string[]).includes(s),
  );
  return {
    // true = delete real da locação (CASCADE leva todos os recebimentos)
    apagarLocacaoDeVerdade: apagarPagos || !temEfetivados,
    // false = só arquiva a locação, preservando pagos/parciais
    arquivarLocacao: !apagarPagos && temEfetivados,
    // status que o sistema apaga explicitamente antes de mexer na locação
    statusApagados: apagarPagos ? null : ["pending", "overdue"],
  };
}
