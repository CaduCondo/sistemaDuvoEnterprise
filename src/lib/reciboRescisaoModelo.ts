/**
 * ============================================================================
 * MODELO DO RECIBO DE RESCISÃO -- todos os campos variáveis num lugar só
 * ============================================================================
 *
 * Por que existe (pedido do CaDu, 15/dez/2026): "alguns dados do comprovante
 * não estão sendo preenchidos e isso já aconteceu outras vezes, é um erro que
 * sempre volta". A causa recorrente: o recibo recebe o recebimento em DOIS
 * formatos (lista da tela = camelCase: dueDate, paymentDate; registro do
 * banco = snake_case: due_date, payment_date) e cada campo era lido, dentro
 * do componente, de um jeito diferente -- um campo lido só num formato sai
 * "Data não informada" quando o outro formato chega.
 *
 * Agora TODO campo variável do recibo de rescisão é lido aqui, aceitando os
 * dois formatos, e o componente só desenha o que esta função devolve.
 * O teste src/lib/__tests__/reciboRescisaoModelo.test.ts confere cada campo,
 * nos dois formatos e nos dois sinais (inquilino paga / nós pagamos).
 *
 * Campos variáveis: nome do inquilino, valor e valor por extenso, endereço
 * (com complemento), data de início da locação, linhas de valores (com
 * sinal), total (com rótulo), data/hora do pagamento, vencimento, data do
 * pagamento e nome de quem assina.
 */
import {
  dataDeInicioDaLocacao,
  frasesDoReciboDeRescisao,
  itensDoReciboDeRescisao,
  montarEnderecoDoImovel,
  quemPagaNaRescisao,
  type ItemDoRecibo,
  type QuemPaga,
} from "@/lib/reciboRescisao";

/** Textos que aparecem no recibo quando um dado falta. O teste garante que não aparecem com dado presente. */
export const TEXTOS_DE_DADO_FALTANDO = [
  "LOCATÁRIO NÃO INFORMADO",
  "IMÓVEL NÃO INFORMADO",
  "ENDEREÇO DO INQUILINO NÃO INFORMADO",
  "Data não informada",
  "Data inválida",
] as const;

/** Primeiro valor preenchido (não vazio) entre os formatos camelCase / snake_case. */
export function primeiroPreenchido<T = any>(...valores: Array<T | null | undefined | "">): T | undefined {
  for (const v of valores) {
    if (v !== null && v !== undefined && v !== "") return v as T;
  }
  return undefined;
}

/** "AAAA-MM-DD" (ou ISO com hora) -> "DD/MM/AAAA". Sem data: "Data não informada". */
export function dataBR(valor: string | null | undefined): string {
  if (!valor) return "Data não informada";
  const texto = String(valor);
  const d = new Date(texto.includes("T") ? texto : `${texto}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "Data inválida";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** "R$ 1.234,56" (espaço comum, para o texto não depender do espaço especial do navegador). */
export function moedaBR(valor: number): string {
  if (!Number.isFinite(valor)) return "R$ 0,00";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
    .format(valor)
    .replace(/ /g, " ");
}

/** Valor por extenso, em minúsculas. Ex.: 1.234,56 -> "mil e duzentos e trinta e quatro reais e cinquenta e seis centavos". */
export function valorPorExtenso(valor: number): string {
  const units = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove"];
  const teens = ["dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
  const tens = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const hundreds = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

  const grupo = (n: number): string => {
    if (n === 0) return "";
    if (n === 100) return "cem";
    const h = Math.floor(n / 100);
    const t = Math.floor((n % 100) / 10);
    const u = n % 10;
    let r = "";
    if (h > 0) r += hundreds[h];
    if (t === 1) {
      if (r) r += " e ";
      r += teens[u];
    } else {
      if (t > 0) {
        if (r) r += " e ";
        r += tens[t];
      }
      if (u > 0) {
        if (r) r += " e ";
        r += units[u];
      }
    }
    return r;
  };

  // Trabalha em centavos inteiros para não errar com ponto flutuante (ex.: 0,29 * 100 = 28,999...).
  const totalCentavos = Math.round(Math.abs(valor) * 100);
  const reais = Math.floor(totalCentavos / 100);
  const centavos = totalCentavos % 100;

  const milhares = Math.floor(reais / 1000);
  const resto = reais % 1000;

  let r = "";
  if (milhares > 0) r += milhares === 1 ? "mil" : `${grupo(milhares)} mil`;
  if (resto > 0) {
    if (r) r += " e ";
    r += grupo(resto);
  }
  if (!r) r = "zero";
  r += reais === 1 ? " real" : " reais";
  if (centavos > 0) r += ` e ${grupo(centavos)}${centavos === 1 ? " centavo" : " centavos"}`;
  return r;
}

/** Endereço do imóvel para o recibo. Local "Outros" usa o endereço do inquilino. */
export function enderecoDoRecibo(p: {
  locationData?: any;
  property?: any;
  paymentProperty?: any;
  tenant?: any;
}): string {
  const { locationData, property, paymentProperty, tenant } = p;

  if (locationData?.name && String(locationData.name).toLowerCase() === "outros") {
    if (!tenant?.street) return "ENDEREÇO DO INQUILINO NÃO INFORMADO";
    let e = tenant.street;
    if (tenant.number) e += `, ${tenant.number}`;
    if (tenant.complement) e += `, ${tenant.complement}`;
    if (tenant.neighborhood) e += ` - ${tenant.neighborhood}`;
    if (tenant.city) e += `, ${tenant.city}`;
    if (tenant.state) e += ` - ${tenant.state}`;
    if (tenant.cep) e += ` - CEP ${tenant.cep}`;
    return e;
  }

  if (!locationData && !property && !paymentProperty) return "IMÓVEL NÃO INFORMADO";

  const complemento = paymentProperty?.complement || property?.complement || "";

  if (locationData) {
    return montarEnderecoDoImovel(locationData, complemento) || "IMÓVEL NÃO INFORMADO";
  }

  const location: string = paymentProperty?.location || property?.location || "";
  if (!location) return "IMÓVEL NÃO INFORMADO";

  if (location.includes("CEP") || location.includes(" - SP") || location.includes(",")) {
    if (complemento) {
      const m = location.match(/(.*,\s*\d+)(.*)$/);
      if (m) return `${m[1]}, ${complemento}${m[2]}`;
    }
    return location;
  }
  return complemento ? `${location} - ${complemento}` : location;
}

/** "SÃO PAULO, 15 DE DEZEMBRO DE 2026, 14:30" (hora real do pagamento; sem hora, 12:00). */
export function dataHoraDoPagamento(dataPagamento: string | null | undefined, hora: string | null | undefined): string {
  if (!dataPagamento) return "Data não informada";
  const d = new Date(`${String(dataPagamento).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "Data inválida";
  const extenso = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }).toUpperCase();
  return `SÃO PAULO, ${extenso}, ${hora || "12:00"}`;
}

export interface EntradaDoReciboDeRescisao {
  /** Recebimento como a tela entrega (camelCase) OU como o banco entrega (snake_case) -- aceita os dois. */
  payment: any;
  /** Registro buscado de novo no banco (snake_case), se houver. */
  paymentFromDB?: any;
  rental?: any;
  property?: any;
  tenant?: any;
  /** Local (rua, número, bairro...) já buscado. */
  locationData?: any;
  /** Nome de quem assina o recibo. */
  assinanteNome?: string | null;
}

export interface TrechoDoTexto {
  texto: string;
  negrito: boolean;
}

export interface ReciboDeRescisao {
  titulo: string;
  quemPaga: QuemPaga;
  inquilino: string;
  /** Total SEM sinal (o sentido está no texto). */
  total: number;
  totalFormatado: string;
  totalPorExtenso: string;
  endereco: string;
  inicioDaLocacao: string;
  /** Parágrafo inteiro, em trechos (o que é negrito na tela). */
  paragrafo: TrechoDoTexto[];
  paragrafoTexto: string;
  /** Linhas de valores, valor sempre positivo e o sentido em `type`. */
  itens: ItemDoRecibo[];
  rotuloDoTotal: string;
  vencimento: string;
  dataDoPagamento: string;
  dataHoraDoRodape: string;
  assinante: string;
}

/** Monta TODOS os campos do Recibo de Rescisão. */
export function montarReciboDeRescisao(e: EntradaDoReciboDeRescisao): ReciboDeRescisao {
  const p = e.payment || {};
  const db = e.paymentFromDB || {};
  const dados = e.paymentFromDB || p;

  const pago = Number(db.paid_amount || p.paid_amount || p.paidAmount || 0);
  const esperado = Number(db.expected_amount || p.expected_amount || p.expectedAmount || 0);
  const desconto = Number(db.discount_amount || p.discount_amount || p.discountAmount || 0);

  const quemPaga = quemPagaNaRescisao(pago, esperado);
  const total = Math.abs(pago);
  const frases = frasesDoReciboDeRescisao(quemPaga);

  const inquilino = p.tenant?.name || e.tenant?.name || "LOCATÁRIO NÃO INFORMADO";
  const endereco = enderecoDoRecibo({
    locationData: e.locationData,
    property: e.property,
    paymentProperty: p.property,
    tenant: e.tenant,
  });
  const inicio = dataBR(dataDeInicioDaLocacao(p.rental) || dataDeInicioDaLocacao(e.rental));

  const totalFormatado = moedaBR(total);
  const totalPorExtenso = valorPorExtenso(total);

  const paragrafo: TrechoDoTexto[] = [
    { texto: frases.antesDoNome, negrito: false },
    { texto: inquilino, negrito: true },
    { texto: `${frases.depoisDoNome} `, negrito: false },
    { texto: totalFormatado, negrito: true },
    { texto: " (", negrito: false },
    { texto: totalPorExtenso, negrito: true },
    { texto: "), referente ao acerto de valores da ", negrito: false },
    { texto: "rescisão do contrato de locação", negrito: true },
    { texto: " do imóvel situado em ", negrito: false },
    { texto: endereco, negrito: true },
    { texto: ", conforme valores discriminados abaixo, sendo este vinculado ao ", negrito: false },
    { texto: "INSTRUMENTO PARTICULAR DE CONTRATO DE LOCAÇÃO PARA FIM RESIDENCIAL", negrito: true },
    { texto: ", assinado entre as partes em ", negrito: false },
    { texto: inicio, negrito: true },
    { texto: ".", negrito: false },
  ];

  const itens = itensDoReciboDeRescisao(primeiroPreenchido(dados.breakdown, p.breakdown));
  // O desconto sempre aparece, sem duplicar quando a Formação de Valores já o tem.
  if (desconto > 0 && !itens.some((i) => i.description.toLowerCase().includes("desconto"))) {
    itens.push({ description: "Desconto Aplicado", amount: desconto, type: "deduction" });
  }

  const dataPagamento = primeiroPreenchido<string>(p.paymentDate, p.payment_date, db.payment_date);
  const hora = primeiroPreenchido<string>(db.payment_time, p.payment_time, p.paymentTime);
  const vencimentoBruto = primeiroPreenchido<string>(p.dueDate, p.due_date, db.due_date);

  return {
    titulo: "RECIBO DE RESCISÃO",
    quemPaga,
    inquilino,
    total,
    totalFormatado,
    totalPorExtenso,
    endereco,
    inicioDaLocacao: inicio,
    paragrafo,
    paragrafoTexto: paragrafo.map((t) => t.texto).join(""),
    itens,
    rotuloDoTotal: frases.rotuloDoTotal,
    vencimento: dataBR(vencimentoBruto),
    dataDoPagamento: dataBR(dataPagamento),
    dataHoraDoRodape: dataHoraDoPagamento(dataPagamento, hora),
    assinante: e.assinanteNome || "",
  };
}
