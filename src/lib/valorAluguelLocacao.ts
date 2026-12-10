/**
 * Qual valor de aluguel a tela de Locação usa (issue #173, Cadu 09/dez/2026).
 *
 * - Locação NOVA: o valor do imóvel escolhido (cadastro do imóvel).
 * - Locação ATIVA: também o valor do imóvel. É assim que se reajusta o
 *   aluguel hoje (docs/REGRAS_DE_NEGOCIO.md, "Como se muda o valor do aluguel
 *   de uma locação": edita o imóvel e salva a locação).
 * - Locação ENCERRADA: o valor gravado NA LOCAÇÃO. Ela é uma foto do momento
 *   em que foi encerrada; mudar o valor do imóvel para novas locações não
 *   pode mudar o que ela mostra nem o que ela grava.
 *
 * Se na edição trocarem o imóvel (hoje o combo fica travado), vale o valor
 * do imóvel novo, porque o valor gravado era de outro imóvel.
 */
export interface LocacaoParaValor {
  propertyId?: string;
  status?: string;
  monthlyRent?: number;
  value?: number;
}

export interface ImovelParaValor {
  id?: string;
  value?: number;
  monthlyRent?: number;
}

/** Locação que não está mais valendo ("ended" ou o antigo "terminated"). */
export function locacaoEncerrada(locacao?: { status?: string } | null): boolean {
  return !!locacao && !!locacao.status && locacao.status !== "active";
}

export function valorBaseDoAluguel(
  locacao: LocacaoParaValor | null | undefined,
  imovel: ImovelParaValor | null | undefined
): number {
  const valorDoImovel = Number(imovel?.value || imovel?.monthlyRent || 0);
  if (!locacao || !locacaoEncerrada(locacao)) return valorDoImovel;
  if (imovel?.id && locacao.propertyId && imovel.id !== locacao.propertyId) return valorDoImovel;
  const valorGravado = Number(locacao.monthlyRent || locacao.value || 0);
  return valorGravado > 0 ? valorGravado : valorDoImovel;
}
