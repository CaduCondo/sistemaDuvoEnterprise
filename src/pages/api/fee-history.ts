import type { NextApiRequest, NextApiResponse } from "next";
import { criarClienteSupabaseAdmin } from "@/lib/supabaseServidor";
import { exigirSessao } from "@/lib/apiAuth";
import { arredondarCentavos, regrasDaConfig, taxasDoSistemaPorMes, type TipoTaxa } from "@/lib/historicoTaxas";

/**
 * Histórico anual de pagamento das Taxas Adm e Ger (issue #156).
 *
 *   GET /api/fee-history?tipo=admin|management&ano=2026
 *       -> { ano, tipo, pagos: (number|null)[12], sistemaHoje: number[12] }
 *   GET /api/fee-history?verificar=1
 *       -> { permitido: boolean }  (a tela usa para deixar o card clicável ou não)
 *   PUT /api/fee-history  { tipo, ano, pagos: (number|null)[12] }
 *       -> grava os 12 meses (null = apaga o valor daquele mês)
 *
 * Só as pessoas da tabela fee_history_authorized_users (pedido do Cadu,
 * 07/dez/2026: Débora e Cadu -- por pessoa, não por perfil). Nenhuma das
 * duas tabelas tem política de RLS: só esta rota, com a chave secreta, lê e
 * grava nelas.
 *
 * "Sistema hoje" é calculado aqui, na hora, com a mesma regra dos cards
 * (src/lib/historicoTaxas.ts), considerando TODOS os locais.
 */

const TAMANHO_PAGINA = 1000;

function lerTipo(valor: unknown): TipoTaxa | null {
  return valor === "admin" || valor === "management" ? valor : null;
}

function lerAno(valor: unknown): number | null {
  const ano = Number(valor);
  return Number.isInteger(ano) && ano >= 2000 && ano <= 2100 ? ano : null;
}

async function taxasDoSistema(supabase: ReturnType<typeof criarClienteSupabaseAdmin>, ano: number, tipo: TipoTaxa) {
  const [config, isentosAdm, isentosGer] = await Promise.all([
    supabase.from("configs").select("admin_fee_percentage, management_fee_percentage, fee_mode, admin_fee_fixed_amount, management_fee_fixed_amount, fixed_fee_start").maybeSingle(),
    supabase.from("admin_fee_exempt_locations").select("location_id"),
    supabase.from("management_fee_exempt_locations").select("location_id"),
  ]);
  if (config.error) throw config.error;
  if (isentosAdm.error) throw isentosAdm.error;
  if (isentosGer.error) throw isentosGer.error;

  // O banco devolve no máximo 1.000 linhas por consulta (#137): busca em páginas.
  const recebimentos: any[] = [];
  for (let inicio = 0; ; inicio += TAMANHO_PAGINA) {
    const { data, error } = await supabase
      .from("payments")
      .select("id, paid_amount, status, payment_kind, reference_month, partial_payments, termination_proportional_rent, termination_proportional_garage, termination_penalty, rentals!payments_rental_id_fkey(properties!rentals_property_id_fkey(location_id))")
      .eq("reference_year", String(ano))
      .order("id", { ascending: true })
      .range(inicio, inicio + TAMANHO_PAGINA - 1);
    if (error) throw error;
    recebimentos.push(...(data || []));
    if (!data || data.length < TAMANHO_PAGINA) break;
  }

  // #172: meses a partir do início do valor fechado mostram o valor fechado.
  const meses = taxasDoSistemaPorMes(
    recebimentos,
    regrasDaConfig(
      config.data,
      (isentosAdm.data || []).map((e: any) => e.location_id),
      (isentosGer.data || []).map((e: any) => e.location_id)
    ),
    ano
  );
  return tipo === "admin" ? meses.adm : meses.ger;
}

async function valoresPagos(supabase: ReturnType<typeof criarClienteSupabaseAdmin>, ano: number, tipo: TipoTaxa) {
  const { data, error } = await supabase
    .from("fee_payment_history")
    .select("month, amount")
    .eq("fee_type", tipo)
    .eq("year", ano);
  if (error) throw error;
  const pagos: (number | null)[] = Array(12).fill(null);
  for (const linha of data || []) pagos[Number(linha.month) - 1] = Number(linha.amount);
  return pagos;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "PUT") {
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Método não permitido" });
  }

  const sessao = await exigirSessao(req, res);
  if (!sessao) return;
  const supabase = criarClienteSupabaseAdmin();

  const { data: autorizado, error: erroAutorizacao } = await supabase
    .from("fee_history_authorized_users")
    .select("user_id")
    .eq("user_id", sessao.userId)
    .maybeSingle();
  if (erroAutorizacao) {
    console.error("[fee-history] Erro ao conferir permissão:", erroAutorizacao.message);
    return res.status(503).json({ error: "Não foi possível confirmar o seu acesso agora. Tente de novo." });
  }
  if (req.method === "GET" && req.query.verificar) {
    return res.status(200).json({ permitido: !!autorizado });
  }
  if (!autorizado) {
    return res.status(403).json({ error: "Você não tem permissão para ver o histórico das taxas." });
  }

  const origem = req.method === "GET" ? req.query : req.body || {};
  const tipo = lerTipo(origem.tipo);
  const ano = lerAno(origem.ano);
  if (!tipo || !ano) {
    return res.status(400).json({ error: "Informe o tipo da taxa (admin ou management) e um ano válido." });
  }

  try {
    if (req.method === "PUT") {
      const pagos = origem.pagos;
      if (!Array.isArray(pagos) || pagos.length !== 12) {
        return res.status(400).json({ error: "Envie os 12 meses do ano." });
      }
      const gravar: any[] = [];
      const apagar: number[] = [];
      for (let i = 0; i < 12; i++) {
        const v = pagos[i];
        if (v === null || v === undefined || v === "") {
          apagar.push(i + 1);
          continue;
        }
        const valor = Number(v);
        if (!Number.isFinite(valor) || valor < 0 || valor > 100_000_000) {
          return res.status(400).json({ error: `Valor inválido em ${i + 1}/${ano}.` });
        }
        gravar.push({
          fee_type: tipo,
          year: ano,
          month: i + 1,
          amount: arredondarCentavos(valor),
          updated_by: sessao.userId,
          updated_at: new Date().toISOString(),
        });
      }
      if (gravar.length) {
        const { error } = await supabase.from("fee_payment_history").upsert(gravar, { onConflict: "fee_type,year,month" });
        if (error) throw error;
      }
      if (apagar.length) {
        const { error } = await supabase
          .from("fee_payment_history")
          .delete()
          .eq("fee_type", tipo)
          .eq("year", ano)
          .in("month", apagar);
        if (error) throw error;
      }
    }

    const [pagos, sistemaHoje] = await Promise.all([valoresPagos(supabase, ano, tipo), taxasDoSistema(supabase, ano, tipo)]);
    return res.status(200).json({ ano, tipo, pagos, sistemaHoje });
  } catch (erro: any) {
    console.error("[fee-history] Erro:", erro?.message);
    return res.status(500).json({ error: "Não foi possível carregar o histórico das taxas. Tente de novo." });
  }
}
