import { supabase } from "@/integrations/supabase/client";
import type { Rental, Attachment } from "@/types";
import { deleteDepositInstallmentsByRental, createDepositInstallments, planDepositInstallmentsSync, buildInitialDepositInstallments, type DesiredDepositInstallment } from "./depositInstallmentService";
import { getAllLocations } from "./locationService";
import { createPaymentsForRental, generateExpectedPayments } from "./paymentService";
import { logAudit } from "./auditService";
import { dataLocalISO } from "@/lib/dateLocal";
import { planoDeExclusao } from "@/lib/exclusaoLocacao";

let rentalsCache: { data: Rental[] | null; timestamp: number } = {
  data: null,
  timestamp: 0,
};

const CACHE_DURATION = 2 * 60 * 1000;

function invalidatePaymentsCache() {
  console.log("🗑️ [rentalService] Invalidating payments cache");
}

const mapRentalData = (data: any): Rental => {
  const installments = data.deposit_installments || [];
  const installment1 = installments.find((i: any) => i.installment_number === 1);
  const installment2 = installments.find((i: any) => i.installment_number === 2);
  const installment3 = installments.find((i: any) => i.installment_number === 3);

  const tenantData = Array.isArray(data.tenants) ? data.tenants[0] : data.tenants;
  const propertyData = Array.isArray(data.properties) ? data.properties[0] : data.properties;

  const rental: Rental = {
    id: data.id,
    propertyId: data.property_id,
    tenantId: data.tenant_id,
    startDate: data.start_date,
    endDate: data.end_date,
    originalEndDate: data.original_end_date ?? null,
    landlordUserId: data.landlord_user_id ?? null,
    secondTenantId: data.second_tenant_id ?? null,
    paymentDay: data.rent_due_day,
    value: Number(data.rent_value || 0),
    monthlyRent: Number(data.rent_value || 0),
    depositAmount: data.deposit_value ? Number(data.deposit_value) : 0,
    status: data.status as "active" | "ended" | "terminated",
    // ⚠️ Corrigido em 11/set/2026 (bug reportado pelo Cadu: filtro de Status
    // em Locações não filtrava direito). Antes usava a coluna `is_active`
    // do banco direto -- mas a rescisão (terminationService) só atualiza
    // `status` para "ended", nunca essa coluna, então ela ficava travada em
    // `true` para sempre depois de encerrar. Resultado: o filtro "Ativo"
    // mostrava locações encerradas, e o filtro "Encerrado" não achava
    // nenhuma. Agora `isActive` é sempre derivado de `status`, que é o
    // campo que a rescisão realmente atualiza (mesmo padrão já usado em
    // payments.tsx e usePayments.ts).
    isActive: data.status === "active",
    attachments: (data.attachments as unknown as (string | Attachment)[]) || [],
    contractAttachments: (data.contract_attachments as unknown as string[]) || [],
    hasGarage: data.has_garage || false,
    garageValue: Number(data.garage_value || 0),
    hasPartnerBroker: data.has_partner_broker || false,
    pixCode: data.pix_code || "",
    
    depositInstallments: data.deposit_installments || 0,

    property: propertyData ? {
      id: propertyData.id,
      locationId: propertyData.location_id,
      location: propertyData.locations?.name || "",
      propertyIdentifier: propertyData.property_identifier,
      complement: propertyData.complement,
      description: propertyData.description || "",
      rooms: propertyData.rooms || 0,
      bathrooms: propertyData.bathrooms || 0,
      area: propertyData.area || 0,
      value: Number(propertyData.value || 0),
      monthlyRent: Number(propertyData.value || 0),
      hasGarage: propertyData.has_garage || false,
      hasFurniture: propertyData.has_furniture || false,
      acceptsPets: propertyData.accepts_pets || false,
      status: (propertyData.status as "available" | "occupied" | "unavailable") || "available",
      images: propertyData.images || [],
      createdAt: propertyData.created_at || new Date().toISOString(),
      address: "",
      features: [],
    } : undefined,
    
    tenant: tenantData ? {
      id: tenantData.id,
      name: tenantData.name,
      phone: tenantData.phone,
      email: "",
      document: tenantData.cpf || "",
      cpf: tenantData.cpf || "",
      status: "rented",
    } : undefined,

    depositInstallment1: Number(installment1?.amount || 0),
    depositInstallment1DueDate: installment1?.due_date || null,
    depositInstallment1PaymentDate: installment1?.payment_date || null,
    depositInstallment1PixCode: installment1?.pix_code || "",
    
    depositPaymentDate: installment1?.payment_date || null,
    depositPixCode: installment1?.pix_code || "",
    depositDueDate: installment1?.due_date || null,
    
    depositInstallment2: Number(installment2?.amount || 0),
    depositInstallment2DueDate: installment2?.due_date || null,
    depositInstallment2PaymentDate: installment2?.payment_date || null,
    depositInstallment2PixCode: installment2?.pix_code || "",
    
    depositInstallment3: Number(installment3?.amount || 0),
    depositInstallment3DueDate: installment3?.due_date || null,
    depositInstallment3PaymentDate: installment3?.payment_date || null,
    depositInstallment3PixCode: installment3?.pix_code || "",
  };

  return rental;
};

export const rentalService = {
  /**
   * ATÉ 07/set/2026 esta função encerrava locações sozinha (`status: "ended"`)
   * e já liberava o imóvel (`properties.status: "available"`) assim que a
   * `end_date` passava -- sem nenhuma ação humana. Isso causava dois
   * problemas reais:
   *
   * 1. A tela de Locações escondia TODOS os botões de ação (Renovar,
   *    Rescindir, Excluir) assim que a data fim passava, então quando o
   *    inquilino demorava alguns dias pra confirmar renovação ou
   *    desocupação, ninguém conseguia mais fazer nada pela tela.
   * 2. O imóvel já aparecia como "disponível" pra um novo inquilino mesmo
   *    que o antigo ainda estivesse morando lá, sem devolver a chave e sem
   *    acertar o caução -- risco de dupla ocupação.
   *
   * Decisão (07/set/2026): parar de encerrar sozinho. Uma locação vencida
   * (data fim no passado) continua "active" -- e com todos os botões
   * disponíveis -- até alguém realmente processar isso pela tela: Renovar
   * Contrato, ou Rescisão de Contrato (que já funciona sem multa nenhuma se
   * ninguém marcar as caixinhas de multa -- serve tanto pra rescisão
   * antecipada quanto pro encerramento normal no fim do prazo). O aviso
   * visual "Vencido" na tela de Locações substitui esse encerramento
   * automático (ver getStatusBadge em rentals.tsx).
   *
   * Função mantida (sem fazer nada) só pra não quebrar as chamadas em
   * getAll()/getById() -- pode ser removida de vez numa limpeza futura.
   */
  async checkAndUpdateExpiredRentals(): Promise<void> {
    return;
  },

  async getAll(forceRefresh = false): Promise<Rental[]> {
    const now = Date.now();
    
    await rentalService.checkAndUpdateExpiredRentals();
    
    if (!forceRefresh && rentalsCache.data && (now - rentalsCache.timestamp) < CACHE_DURATION) {
      console.log("✅ [rentalService.getAll] Usando cache");
      return rentalsCache.data;
    }

    console.log("🔄 [rentalService.getAll] Buscando do banco...");
    
    const { data, error } = await supabase
      .from("rentals")
      .select(`
        id,
        property_id,
        tenant_id,
        start_date,
        end_date,
        original_end_date,
        landlord_user_id,
        rent_value,
        rent_due_day,
        deposit_value,
        status,
        is_active,
        attachments,
        contract_attachments,
        has_garage,
        garage_value,
        has_partner_broker,
        pix_code,
        deposit_installments,
        created_at,
        tenants!rentals_tenant_id_fkey(
          id, name, phone, cpf
        ),
        properties!rentals_property_id_fkey(
          id, location_id, property_identifier, complement, value,
          locations!properties_location_id_fkey(id, name)
        ),
        deposit_installments(
          id, installment_number, amount, pix_code, payment_date, due_date, 
          status, total_installments
        )
      `)
      // Locações arquivadas (status 'deleted') ficam no banco só para segurar
      // os recebimentos já pagos — o usuário mandou apagar a locação e elas
      // não devem aparecer em lugar nenhum. Ver remove().
      .neq("status", "deleted")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("❌ [rentalService.getAll] Erro:", error);
      throw error;
    }

    console.log(`✅ [rentalService.getAll] ${data?.length || 0} locações retornadas`);
    
    const mappedRentals = data?.map((rental: any) => mapRentalData(rental)) || [];
    
    rentalsCache = {
      data: mappedRentals,
      timestamp: now,
    };
    
    return mappedRentals;
  },

  invalidateCache() {
    console.log("🗑️ [rentalService] Cache invalidado");
    rentalsCache = { data: null, timestamp: 0 };
  },

  async getById(id: string): Promise<Rental> {
    console.log(`🔄 [rentalService.getById] Buscando locação ${id}...`);
    
    await rentalService.checkAndUpdateExpiredRentals();
    
    const { data, error } = await supabase
      .from("rentals")
      .select(`
        *,
        tenants!rentals_tenant_id_fkey(
          id, name, phone, cpf
        ),
        properties!rentals_property_id_fkey(
          id, location_id, property_identifier, complement, value, description, 
          rooms, bathrooms, area, has_garage, has_furniture, accepts_pets, status, 
          images, created_at,
          locations!properties_location_id_fkey(id, name)
        ),
        deposit_installments(
          id, installment_number, amount, pix_code, payment_date, due_date, 
          status, total_installments
        )
      `)
      .eq("id", id)
      .single();

    if (error) {
      console.error("❌ [rentalService.getById] Erro:", error);
      throw error;
    }

    console.log("✅ [rentalService.getById] Locação encontrada");
    
    return mapRentalData(data);
  },

  async create(rental: Partial<Rental>): Promise<Rental> {
    const dbData = {
      property_id: rental.propertyId,
      tenant_id: rental.tenantId,
      start_date: rental.startDate,
      end_date: rental.endDate,
      rent_value: rental.monthlyRent || rental.value,
      rent_due_day: rental.paymentDay,
      deposit_value: rental.depositAmount ? rental.depositAmount : null,
      status: rental.status,
      attachments: rental.attachments as any,
      contract_attachments: rental.contractAttachments,
      has_garage: rental.hasGarage,
      garage_value: rental.garageValue,
      has_partner_broker: rental.hasPartnerBroker,
      deposit_installments: rental.depositInstallments,
      landlord_user_id: rental.landlordUserId || null,
      second_tenant_id: rental.secondTenantId || null,
    };

    const { data, error } = await supabase
      .from("rentals")
      .insert([dbData as any])
      .select()
      .single();

    if (error) throw error;
    
    console.log("✅ [rentalService.create] Locação criada no banco:", {
      id: data.id,
      property_id: data.property_id,
      tenant_id: data.tenant_id,
      start_date: data.start_date,
      end_date: data.end_date,
      rent_value: data.rent_value,
      rent_due_day: data.rent_due_day,
    });

    // ✅ NOVO FORMATO: Buscar property e tenant para log
    const { data: propertyData } = await supabase
      .from("properties")
      .select(`
        complement,
        locations!properties_location_id_fkey(name)
      `)
      .eq("id", data.property_id)
      .single();

    const { data: tenantData } = await supabase
      .from("tenants")
      .select("name")
      .eq("id", data.tenant_id)
      .single();

    const locationName = (propertyData?.locations as any)?.name || "Local não informado";
    const complement = propertyData?.complement || "Sem complemento";
    const tenantName = tenantData?.name || "Inquilino não informado";

    await logAudit({
      action_type: "create",
      entity_type: "rental",
      entity_id: data.id,
      changes_summary: `Local: ${locationName} - Complemento: ${complement} - Inquilino: ${tenantName}`,
      new_values: {
        location: locationName,
        complement: complement,
        tenant: tenantName,
        start_date: data.start_date,
        end_date: data.end_date,
        rent_value: data.rent_value,
      },
    });

    if (rental.startDate && rental.endDate && rental.paymentDay) {
      console.log("🔄 [rentalService.create] Gerando recebimentos automáticos...");
      
      try {
        await createPaymentsForRental({
          rental: { id: data.id } as Rental,
          startDate: new Date(rental.startDate),
          endDate: new Date(rental.endDate),
          monthlyRent: rental.monthlyRent || rental.value || 0,
          paymentDay: rental.paymentDay,
          hasGarage: rental.hasGarage,
          garageValue: rental.garageValue,
        });
        console.log("✅ [rentalService.create] Recebimentos gerados com sucesso!");
      } catch (paymentError) {
        console.error("❌ [rentalService.create] ERRO CRÍTICO ao gerar recebimentos:", paymentError);
        throw new Error(`Falha ao criar recebimentos: ${(paymentError as any).message}`);
      }
      
      invalidatePaymentsCache();
    }

    if (rental.depositAmount && rental.depositAmount > 0) {
      console.log("🔄 [rentalService.create] Gerando parcelas de caução...");

      try {
        // ✅ CORREÇÃO (issue #14): este é o ÚNICO lugar que cria parcelas de
        // caução na criação de uma locação. Antes, o RentalFormDialog.tsx
        // também tentava criar (com os dados certos de 2ª/3ª parcela), mas
        // como essa chamada aqui já tinha criado a 1ª parcela primeiro, a
        // trava de duplicidade descartava a 2ª chamada por completo -
        // ficava só 1 parcela, mesmo quando o usuário escolhia 2 ou 3.
        const installmentsToCreate = buildInitialDepositInstallments({
          depositAmount: rental.depositAmount,
          depositInstallments: rental.depositInstallments,
          depositInstallment1: rental.depositInstallment1,
          depositInstallment1DueDate: rental.depositInstallment1DueDate,
          depositInstallment1PaymentDate: rental.depositInstallment1PaymentDate,
          depositInstallment1PixCode: rental.depositInstallment1PixCode,
          depositPaymentDate: rental.depositPaymentDate,
          depositPixCode: rental.depositPixCode,
          depositInstallment2: rental.depositInstallment2,
          depositInstallment2DueDate: rental.depositInstallment2DueDate,
          depositInstallment3: rental.depositInstallment3,
          depositInstallment3DueDate: rental.depositInstallment3DueDate,
          startDate: rental.startDate!,
        });

        await createDepositInstallments(data.id, installmentsToCreate);

        console.log("✅ [rentalService.create] Parcelas de caução criadas com sucesso!");
      } catch (depositError) {
        console.error("❌ [rentalService.create] ERRO ao criar parcelas de caução:", depositError);
      }
    }

    if (rental.tenantId) {
      await supabase
        .from("tenants")
        .update({ status: "rented" })
        .eq("id", rental.tenantId);
    }

    rentalService.invalidateCache();
    invalidatePaymentsCache();

    return rentalService.getById(data.id);
  },

  /**
   * `opcoes.skipPaymentSync`: não mexe nos recebimentos (quem chama cuida
   * deles). Usado pela RENOVAÇÃO de contrato, que tem regra própria --
   * ver rentalUpdateService.renovarRecebimentos.
   */
  async update(id: string, rental: Partial<Rental>, opcoes: { skipPaymentSync?: boolean } = {}): Promise<Rental> {
    const { data: oldRentalData, error: fetchError } = await supabase
      .from("rentals")
      .select(`
        *,
        deposit_installments(
          id, installment_number, amount, due_date, payment_date, pix_code, 
          status, total_installments
        )
      `)
      .eq("id", id)
      .single();

    if (fetchError) throw fetchError;
    
    const oldRental = mapRentalData(oldRentalData);
    
    console.log("🔍 [rentalService.update] Dados antigos:", {
      status: oldRental.status,
      endDate: oldRental.endDate,
      startDate: oldRental.startDate,
      paymentDay: oldRental.paymentDay,
    });

    const today = dataLocalISO();
    const isReactivating = 
      oldRental.status === "ended" && 
      rental.endDate && 
      rental.endDate > today;

    if (isReactivating) {
      console.log("🔄 [rentalService.update] REATIVANDO LOCAÇÃO ENCERRADA!");
      rental.status = "active";
      
      await supabase
        .from("properties")
        .update({ status: "occupied" })
        .eq("id", oldRental.propertyId);
      
      await supabase
        .from("tenants")
        .update({ status: "rented" })
        .eq("id", oldRental.tenantId);
    }

    const dbData: any = {};
    if (rental.propertyId !== undefined) dbData.property_id = rental.propertyId;
    if (rental.tenantId !== undefined) dbData.tenant_id = rental.tenantId;
    if (rental.startDate !== undefined) dbData.start_date = rental.startDate;
    if (rental.endDate !== undefined) dbData.end_date = rental.endDate;
    if (rental.value !== undefined || rental.monthlyRent !== undefined) {
      dbData.rent_value = rental.monthlyRent || rental.value;
    }
    if (rental.paymentDay !== undefined) dbData.rent_due_day = rental.paymentDay;
    if (rental.depositAmount !== undefined) dbData.deposit_value = rental.depositAmount;
    if (rental.status !== undefined) dbData.status = rental.status;
    if (rental.attachments !== undefined) dbData.attachments = rental.attachments as any;
    if (rental.contractAttachments !== undefined) dbData.contract_attachments = rental.contractAttachments;
    if (rental.hasGarage !== undefined) dbData.has_garage = rental.hasGarage;
    if (rental.garageValue !== undefined) dbData.garage_value = rental.garageValue;
    if (rental.hasPartnerBroker !== undefined) dbData.has_partner_broker = rental.hasPartnerBroker;
    if (rental.depositInstallments !== undefined) dbData.deposit_installments = rental.depositInstallments;
    if (rental.landlordUserId !== undefined) dbData.landlord_user_id = rental.landlordUserId || null;

    const { data, error } = await supabase
      .from("rentals")
      .update(dbData)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    // ✅ NOVO FORMATO: Buscar property e tenant para log
    const { data: propertyData } = await supabase
      .from("properties")
      .select(`
        complement,
        locations!properties_location_id_fkey(name)
      `)
      .eq("id", data.property_id)
      .single();

    const { data: tenantData } = await supabase
      .from("tenants")
      .select("name")
      .eq("id", data.tenant_id)
      .single();

    const locationName = (propertyData?.locations as any)?.name || "Local não informado";
    const complement = propertyData?.complement || "Sem complemento";
    const tenantName = tenantData?.name || "Inquilino não informado";

    // ✅ NOVO FORMATO: mudanças campo a campo
    const changes: string[] = [];
    if (oldRental.startDate !== data.start_date) {
      changes.push(`start_date: de=${oldRental.startDate} -> para=${data.start_date}`);
    }
    if (oldRental.endDate !== data.end_date) {
      changes.push(`end_date: de=${oldRental.endDate || 'null'} -> para=${data.end_date || 'null'}`);
    }
    if (oldRental.monthlyRent !== data.rent_value) {
      changes.push(`rent_value: de=${oldRental.monthlyRent} -> para=${data.rent_value}`);
    }
    if (oldRental.status !== data.status) {
      changes.push(`status: de=${oldRental.status} -> para=${data.status}`);
    }

    const changesSummary = changes.length > 0
      ? `Local: ${locationName} - Complemento: ${complement} - Inquilino: ${tenantName}\n${changes.join('\n')}`
      : `Local: ${locationName} - Complemento: ${complement} - Inquilino: ${tenantName}`;

    await logAudit({
      action_type: "update",
      entity_type: "rental",
      entity_id: id,
      changes_summary: changesSummary,
      old_values: {
        start_date: oldRental.startDate,
        end_date: oldRental.endDate,
        rent_value: oldRental.monthlyRent,
        status: oldRental.status,
      },
      new_values: {
        start_date: data.start_date,
        end_date: data.end_date,
        rent_value: data.rent_value,
        status: data.status,
      },
    });

    // Gerenciar parcelas de caução: cria, atualiza e remove parcelas para que
    // o banco sempre reflita a configuração atual da locação (quantidade de
    // parcelas, valores e vencimentos), inclusive quando essa configuração é
    // alterada numa edição (ex.: 1 -> 3 parcelas, ou 3 -> 1 parcela).
    //
    // IMPORTANTE: este bloco NUNCA marca uma parcela como paga nem mexe em
    // payment_date/status - isso é responsabilidade exclusiva da tela de
    // Recebimento de Caução (DepositPaymentDialog). Aqui só tratamos
    // valor, vencimento, código PIX (referência) e a sincronização de
    // quantas parcelas existem.
    const { data: existingInstallments } = await supabase
      .from("deposit_installments")
      .select("*")
      .eq("rental_id", id)
      .order("installment_number", { ascending: true });

    const depositAmount = rental.depositAmount ?? oldRental.depositAmount ?? 0;

    if (depositAmount > 0) {
      try {
        const totalInstallments = rental.depositInstallments ?? oldRental.depositInstallments ?? 1;

        const desired: Record<number, DesiredDepositInstallment> = {};

        desired[1] = {
          amount: rental.depositInstallment1 ?? oldRental.depositInstallment1 ?? depositAmount,
          due_date:
            rental.depositInstallment1DueDate ??
            rental.depositPaymentDate ??
            oldRental.depositInstallment1DueDate ??
            oldRental.depositPaymentDate ??
            rental.startDate ??
            oldRental.startDate ??
            dataLocalISO(),
          pix_code: rental.depositInstallment1PixCode ?? rental.depositPixCode ?? oldRental.depositInstallment1PixCode ?? oldRental.depositPixCode ?? null,
        };

        if (totalInstallments >= 2) {
          const installment2Amount = rental.depositInstallment2 ?? oldRental.depositInstallment2 ?? 0;
          if (installment2Amount > 0) {
            desired[2] = {
              amount: installment2Amount,
              due_date: rental.depositInstallment2DueDate ?? oldRental.depositInstallment2DueDate ?? dataLocalISO(),
              pix_code: rental.depositInstallment2PixCode ?? oldRental.depositInstallment2PixCode ?? null,
            };
          }
        }

        if (totalInstallments === 3) {
          const installment3Amount = rental.depositInstallment3 ?? oldRental.depositInstallment3 ?? 0;
          if (installment3Amount > 0) {
            desired[3] = {
              amount: installment3Amount,
              due_date: rental.depositInstallment3DueDate ?? oldRental.depositInstallment3DueDate ?? dataLocalISO(),
              pix_code: rental.depositInstallment3PixCode ?? oldRental.depositInstallment3PixCode ?? null,
            };
          }
        }

        // A decisão de o que criar/atualizar/remover (e o bloqueio quando o
        // usuário tenta reduzir abaixo da quantidade já paga) é feita por
        // uma função pura e testada isoladamente - ver
        // depositInstallmentService.test.ts.
        const plan = planDepositInstallmentsSync(totalInstallments, desired, existingInstallments || []);

        if (plan.blocked) {
          throw new Error(plan.reason);
        }

        for (const installment of plan.toCreate) {
          const { error: insertError } = await supabase.from("deposit_installments").insert({
            rental_id: id,
            installment_number: installment.installment_number,
            installment_total: totalInstallments,
            amount: installment.amount,
            due_date: installment.due_date,
            pix_code: installment.pix_code,
            status: "pending",
            paid_amount: 0,
          });
          if (insertError) throw insertError;
        }

        for (const installment of plan.toUpdate) {
          const { id: installmentId, installment_number: _installmentNumber, ...fields } = installment;
          const { error: updateError } = await supabase
            .from("deposit_installments")
            .update({ ...fields, updated_at: new Date().toISOString() })
            .eq("id", installmentId);
          if (updateError) throw updateError;
        }

        for (const installment of plan.toDelete) {
          const { error: deleteError } = await supabase.from("deposit_installments").delete().eq("id", installment.id);
          if (deleteError) throw deleteError;
        }

        if (plan.keptPaid.length > 0) {
          console.log(
            `ℹ️ [rentalService.update] ${plan.keptPaid.length} parcela(s) de caução já paga(s) preservada(s) sem alteração de valor/vencimento.`
          );
        }

        console.log("✅ [rentalService.update] Parcelas de caução sincronizadas com sucesso!");
      } catch (depositError) {
        console.error("❌ [rentalService.update] ERRO ao sincronizar parcelas de caução:", depositError);
        throw depositError;
      }
    }

    // NOVA LÓGICA UNIFICADA: Sincronizar recebimentos de aluguel se qualquer data ou valor mudou
    const rentPaymentsChanged = 
      (rental.startDate !== undefined && rental.startDate !== oldRental.startDate) ||
      (rental.endDate !== undefined && rental.endDate !== oldRental.endDate) ||
      (rental.paymentDay !== undefined && rental.paymentDay !== oldRental.paymentDay) ||
      (rental.hasGarage !== undefined && rental.hasGarage !== oldRental.hasGarage) ||
      (rental.garageValue !== undefined && rental.garageValue !== oldRental.garageValue) ||
      (rental.monthlyRent !== undefined && rental.monthlyRent !== oldRental.monthlyRent) ||
      (rental.value !== undefined && rental.value !== oldRental.monthlyRent);

    if (rentPaymentsChanged && !opcoes.skipPaymentSync) {
      console.log("🔄 [rentalService.update] Sincronizando recebimentos de aluguel...");
      
      try {
        const { rentalUpdateService } = await import("./rentalUpdateService");
        
        await rentalUpdateService.updatePaymentsOnRentalEdit(
          id,
          oldRental,
          {
            startDate: rental.startDate,
            endDate: rental.endDate,
            monthlyRent: rental.monthlyRent ?? rental.value,
            paymentDay: rental.paymentDay,
            hasGarage: rental.hasGarage,
            garageValue: rental.garageValue,
          }
        );
        
        console.log("✅ [rentalService.update] Recebimentos de aluguel sincronizados com sucesso!");
      } catch (paymentError) {
        console.error("❌ [rentalService.update] ERRO ao sincronizar recebimentos:", paymentError);
        throw paymentError;
      }
    }

    if (rental.status !== undefined && !isReactivating) {
      const tenantId = rental.tenantId || data.tenant_id;
      if (tenantId) {
        const newTenantStatus = rental.status === "active" ? "rented" : "active";
        await supabase
          .from("tenants")
          .update({ status: newTenantStatus })
          .eq("id", tenantId);
      }
    }

    rentalService.invalidateCache();
    invalidatePaymentsCache();

    return rentalService.getById(id);
  },

  /**
   * Remove uma locação.
   *
   * ⚠️ A tabela `payments` tem FK `ON DELETE CASCADE` para `rentals`: apagar a
   * locação apaga TODOS os recebimentos dela, pagos inclusive. Não existe
   * "apagar a locação e preservar o histórico" — o banco não permite.
   *
   * Por isso são dois caminhos (decisão do Cadu, 29/ago/2026):
   *
   *   deletarPagos = true  -> exclusão de verdade. A locação sai do banco e o
   *                           CASCADE leva junto todos os recebimentos. Os
   *                           valores já recebidos somem dos relatórios
   *                           daqueles meses. É o caso da locação cadastrada
   *                           por engano.
   *
   *   deletarPagos = false -> a locação recebe status 'deleted' e some das
   *                           telas, mas continua no banco. Os recebimentos
   *                           PAGOS e PARCIAIS ficam intactos (o Financeiro não
   *                           muda), e só os PENDENTES são apagados.
   *
   * Em ambos os casos os recebimentos pendentes vão embora: eles são cobrança
   * futura de um contrato que deixou de existir.
   */
  async remove(id: string, opcoes?: { deletarPagos?: boolean }): Promise<void> {
    const deletarPagos = opcoes?.deletarPagos === true;

    // ✅ Buscar dados ANTES de deletar
    const { data: rentalData } = await supabase
      .from("rentals")
      .select(`
        *,
        properties!rentals_property_id_fkey(
          complement,
          locations!properties_location_id_fkey(name)
        ),
        tenants!rentals_tenant_id_fkey(name)
      `)
      .eq("id", id)
      .single();

    const { data: paidPayments, error: paidError } = await supabase
      .from("payments")
      .select("id")
      .eq("rental_id", id)
      .in("status", ["paid", "partial"]);

    if (paidError) throw paidError;

    const temRecebimentosEfetivados = !!paidPayments && paidPayments.length > 0;
    // Regra única da exclusão (#201): ver src/lib/exclusaoLocacao.ts
    const plano = planoDeExclusao(
      temRecebimentosEfetivados ? ["paid"] : [],
      deletarPagos,
    );

    // Os pendentes sempre saem: são cobrança futura de um contrato que
    // deixou de existir. (Com "Sim" a locação inteira é apagada logo abaixo
    // e o CASCADE leva todos os recebimentos, de qualquer status.)
    const { error: deletePaymentsError } = await supabase
      .from("payments")
      .delete()
      .eq("rental_id", id)
      .in("status", plano.statusApagados ?? ["pending", "overdue"]);

    if (deletePaymentsError) {
      console.error("❌ Erro ao deletar recebimentos pendentes:", deletePaymentsError);
      throw deletePaymentsError;
    }

    if (plano.arquivarLocacao) {
      // Preservar o histórico e apagar a locação é impossível (CASCADE).
      // A locação vira 'deleted': some das telas, o dinheiro fica.
      console.log(
        `📦 Locação ${id} arquivada como 'deleted': ${paidPayments!.length} ` +
        `recebimento(s) efetivado(s) preservado(s).`
      );

      const { error: arquivarError } = await supabase
        .from("rentals")
        .update({ status: "deleted", is_active: false })
        .eq("id", id);

      if (arquivarError) throw arquivarError;
    } else {
      // Exclusão de verdade — o CASCADE leva os recebimentos restantes.
      const { error } = await supabase.from("rentals").delete().eq("id", id);
      if (error) throw error;
    }

    // ✅ NOVO FORMATO: Local + Complemento + Inquilino
    if (rentalData) {
      const locationName = (rentalData.properties as any)?.locations?.name || "Local não informado";
      const complement = (rentalData.properties as any)?.complement || "Sem complemento";
      const tenantName = (rentalData.tenants as any)?.name || "Inquilino não informado";

      await logAudit({
        action_type: "delete",
        entity_type: "rental",
        entity_id: id,
        changes_summary: `Local: ${locationName} - Complemento: ${complement} - Inquilino: ${tenantName}`,
        old_values: {
          location: locationName,
          complement: complement,
          tenant: tenantName,
          start_date: rentalData.start_date,
          end_date: rentalData.end_date,
        },
      });
    }
    
    rentalService.invalidateCache();
    invalidatePaymentsCache();
  },

  async terminateContract(id: string): Promise<void> {
    const { data: rentalData, error: fetchError } = await supabase
      .from("rentals")
      .select("tenant_id")
      .eq("id", id)
      .single();

    if (fetchError) throw fetchError;

    const { error } = await supabase
      .from("rentals")
      .update({ 
        status: "terminated", 
        end_date: new Date().toISOString() 
      })
      .eq("id", id);

    if (error) throw error;

    if (rentalData?.tenant_id) {
      await supabase
        .from("tenants")
        .update({ status: "active" })
        .eq("id", rentalData.tenant_id);
    }
    
    rentalService.invalidateCache();
  }
};

export const getAll = rentalService.getAll;
export const getById = rentalService.getById;
export const create = rentalService.create;
export const update = rentalService.update;
export const remove = rentalService.remove;
export const terminateContract = rentalService.terminateContract;