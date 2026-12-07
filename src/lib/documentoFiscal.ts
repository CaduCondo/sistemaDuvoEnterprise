/**
 * CPF e CNPJ: limpar e conferir o dígito verificador.
 *
 * Criado para a consulta de crédito (issue #154): a consulta é PAGA, então
 * um documento digitado errado tem que ser barrado ANTES de chamar o
 * fornecedor -- senão a família paga por uma consulta que não traz nada.
 */

export type TipoDocumento = "cpf" | "cnpj";

/** Só os dígitos: "123.456.789-09" -> "12345678909". */
export function somenteDigitos(valor: string | null | undefined): string {
  return String(valor ?? "").replace(/\D/g, "");
}

/** Todos os dígitos iguais (000.000.000-00, 111...) passam na conta, mas não existem. */
function todosIguais(digitos: string): boolean {
  return /^(\d)\1+$/.test(digitos);
}

export function cpfValido(valor: string | null | undefined): boolean {
  const d = somenteDigitos(valor);
  if (d.length !== 11 || todosIguais(d)) return false;

  const digito = (ate: number) => {
    let soma = 0;
    for (let i = 0; i < ate; i++) soma += Number(d[i]) * (ate + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };

  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

export function cnpjValido(valor: string | null | undefined): boolean {
  const d = somenteDigitos(valor);
  if (d.length !== 14 || todosIguais(d)) return false;

  const digito = (tamanho: number) => {
    const pesos = tamanho === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((acc, peso, i) => acc + Number(d[i]) * peso, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  return digito(12) === Number(d[12]) && digito(13) === Number(d[13]);
}

export function documentoValido(tipo: TipoDocumento, valor: string | null | undefined): boolean {
  return tipo === "cnpj" ? cnpjValido(valor) : cpfValido(valor);
}

/**
 * Mostra só o começo e o fim do documento ("123.***.***-09"), para listas e
 * registros onde o número inteiro não precisa aparecer.
 */
export function mascararDocumento(tipo: TipoDocumento, valor: string | null | undefined): string {
  const d = somenteDigitos(valor);
  if (tipo === "cnpj" && d.length === 14) return `${d.slice(0, 2)}.***.***/****-${d.slice(12)}`;
  if (tipo === "cpf" && d.length === 11) return `${d.slice(0, 3)}.***.***-${d.slice(9)}`;
  return "***";
}
