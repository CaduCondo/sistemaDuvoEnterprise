import { createClient } from '@supabase/supabase-js';
import TEST_CONFIG from '../config/test.config';

/**
 * Helper de Banco de Dados
 *
 * Funções para manipular dados diretamente no banco (setup/teardown de testes),
 * usando a Service Role Key para ignorar RLS.
 *
 * IMPORTANTE: O sistema Duvo Enterprise usa autenticação 100% própria contra a
 * tabela `system_users` (ver src/services/authService.ts) — NÃO usa o Supabase
 * Auth. Por isso os usuários de teste são criados diretamente em `system_users`,
 * nunca via `supabase.auth.admin.createUser`.
 */

// #66: o client de teste não tinha NENHUM timeout de rede -- se o Supabase
// ficasse lento ou fora do ar (já aconteceu, erro 521 "Web server is down",
// ver issue #65), cada chamada travava até o Node/undici desistir sozinho,
// bem depois dos 30s que cada cenário já espera individualmente. Isso já
// consumiu o limite de 30min do job inteiro sozinho, cancelando a suíte
// completa antes de rodar os outros 134 cenários -- mascarando o resultado
// real. Este fetch customizado aborta a chamada em 15s e lança um erro
// claro, em vez de travar em silêncio.
const SUPABASE_TEST_TIMEOUT_MS = 15_000;

function fetchComTimeout(url: RequestInfo | URL, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), SUPABASE_TEST_TIMEOUT_MS);

  return fetch(url, { ...options, signal: controller.signal })
    .catch((erro) => {
      if (erro?.name === 'AbortError') {
        throw new Error(
          `Supabase não respondeu em ${SUPABASE_TEST_TIMEOUT_MS / 1000}s -- possível ` +
          'instabilidade do serviço (não é bug do teste). Ver issue #66.'
        );
      }
      throw erro;
    })
    .finally(() => clearTimeout(timeoutId));
}

// Exportado para os passos que precisam conferir o banco diretamente
// (ex.: auth-servidor.steps.ts, que confere a contagem de tentativas).
export const supabaseAdmin = createClient(
  TEST_CONFIG.supabase.url,
  TEST_CONFIG.supabase.serviceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      fetch: fetchComTimeout,
    },
  }
);

/**
 * Selo que marca TODO dado criado pela automação (issue #89).
 *
 * POR QUE EXISTE
 *
 * A limpeza antiga só apagava o que estava em `createdIds` -- uma lista em
 * memória. Ela deixava dois buracos, e os dois estavam enchendo o banco de
 * DEV de imóvel e inquilino de teste:
 *
 *   1. Registro criado PELA TELA (o cenário preenche o formulário e salva)
 *      nunca passava por este helper, então nunca entrava na lista. O
 *      cenário "Criar imóvel com sucesso" é @smoke: rodava a cada push e
 *      deixava um imóvel para trás toda vez.
 *   2. Quando o job do CI era cancelado (aconteceu muitas vezes no limite
 *      de 30min), o AfterAll nem chegava a rodar -- a rodada inteira ficava
 *      no banco.
 *
 * Com o selo no nome, a limpeza deixa de depender de memória: ela varre o
 * banco procurando o selo e apaga o que achar, mesmo de rodadas passadas
 * que morreram no meio.
 */
export const MARCA_TESTE = '[E2E]';

/** Acrescenta o selo, sem duplicar se já estiver lá. */
export function comMarcaDeTeste(valor: string): string {
  return valor.includes(MARCA_TESTE) ? valor : `${valor} ${MARCA_TESTE}`;
}

// Rastreamento de dados criados nesta execução, para limpeza ao final
const createdIds = {
  systemUsers: [] as string[],
  locations: [] as string[],
  properties: [] as string[],
  tenants: [] as string[],
  rentals: [] as string[], // deposit_installments e payments são removidos em cascata
  paymentMethods: [] as string[],
};

function track(bucket: keyof typeof createdIds, id?: string | null) {
  if (id) createdIds[bucket].push(id);
}

export class DatabaseHelper {
  // ==================== USUÁRIOS DE TESTE ====================

  /**
   * Cria (ou reaproveita) um usuário de teste em `system_users`.
   *
   * A senha é gravada em texto puro em `password_hash` DE PROPÓSITO --
   * desde 02/set/2026 (issue #67) o app grava e confere a senha como hash
   * bcrypt (ver src/lib/passwordHash.ts), mas `senhaConfere()` continua
   * aceitando texto puro como formato legado, então seedar assim aqui é
   * mais simples e o login do teste continua funcionando sem custo extra
   * de hash a cada setup.
   */
  static async ensureTestUser(userData: {
    email: string;
    username?: string;
    password: string;
    name: string;
    role: 'admin' | 'financial' | 'broker';
    theme?: 'light' | 'dark';
  }) {
    const { data: existing } = await supabaseAdmin
      .from('system_users')
      .select('id')
      .eq('email', userData.email)
      .maybeSingle();

    if (existing) {
      // Garantir que a senha/role estão como o teste espera. IMPORTANTE:
      // reseta requires_password_change/temporary_password para false — sem
      // isso, um usuário reaproveitado de uma execução anterior (ex.: que
      // passou pelo teste de "esqueci minha senha" ou de reset de admin)
      // fica preso na tela de troca de senha em TODO login subsequente,
      // porque src/components/public/PublicHeader.tsx never navega para
      // /dashboard enquanto requires_password_change for true (mostra o
      // PasswordChangeDialog em vez disso). Isso já causou uma cascata de
      // falsos negativos em quase toda a suíte (2026-08).
      // ⚠️ Corrigido em 01/set/2026: este UPDATE nunca conferia o resultado.
      // Se ele falhasse por qualquer motivo (rede instável, RLS, etc.), o
      // erro era engolido em silêncio -- o método devolvia como se tivesse
      // dado certo, mas a senha do usuário reaproveitado (ex.: admin@teste.com,
      // compartilhado por quase todo cenário de "Sistema completo") continuava
      // com o valor de uma execução anterior. Isso derrubou a suíte inteira em
      // cascata: login com a senha "certa" falhava (senha real era outra),
      // até bater 3 tentativas e bloquear a conta por 30 minutos -- ver
      // ticket "CI: 124 de 135 cenários falharam...".
      const { error: erroAoResetar } = await supabaseAdmin
        .from('system_users')
        .update({
          password_hash: userData.password,
          role: userData.role,
          active: true,
          login_attempts: 0,
          blocked_until: null,
          requires_password_change: false,
          temporary_password: false,
          ...(userData.theme ? { theme: userData.theme } : {}),
        })
        .eq('id', existing.id);

      if (erroAoResetar) {
        throw new Error(
          `Falha ao resetar usuário de teste "${userData.email}" (id ${existing.id}): ${erroAoResetar.message}. ` +
          `Sem esse reset, o login desse usuário na suíte pode estar usando uma senha de uma execução anterior.`
        );
      }

      // ⚠️ Corrigido em 02/set/2026 (issue #65, 3ª causa raiz encontrada): o
      // UPDATE acima não dava mais erro, mas isso não prova que o valor
      // gravado é o que o teste espera -- só prova que o Supabase aceitou o
      // comando. Depois do fix do bcrypt (#67), `password_hash` de um
      // usuário reaproveitado podia ter ficado como hash de uma execução
      // anterior por uma fração de segundo (réplica/latência), e um login
      // que corresse logo em seguida (com 2 workers em paralelo, ver
      // `hooks.ts`) podia ler esse valor antigo. Agora confere de verdade,
      // lendo de volta, e tenta de novo (com um pequeno atraso) antes de
      // desistir -- só passa a mensagem de erro claro se, depois das
      // tentativas, o valor gravado ainda não bater.
      const senhaFoiGravadaCorretamente = await this.confirmarSenhaGravada(
        existing.id,
        userData.password
      );

      if (!senhaFoiGravadaCorretamente) {
        throw new Error(
          `Reset da senha do usuário de teste "${userData.email}" (id ${existing.id}) não foi confirmado ` +
          `depois de várias tentativas de releitura -- o valor em \`password_hash\` não bateu com a senha ` +
          `esperada. Login desse usuário na suíte provavelmente vai falhar com "senha inválida".`
        );
      }

      return existing;
    }

    const { data, error } = await supabaseAdmin
      .from('system_users')
      .insert({
        email: userData.email,
        username: userData.username || userData.email.split('@')[0],
        name: userData.name,
        role: userData.role,
        password_hash: userData.password,
        active: true,
        requires_password_change: false,
        temporary_password: false,
        ...(userData.theme ? { theme: userData.theme } : {}),
      })
      .select()
      .single();

    if (error) {
      // Com os cenários rodando em paralelo, dois workers podem chegar
      // aqui ao mesmo tempo: os dois consultam, os dois não encontram o
      // usuário, e os dois tentam inserir. O segundo bate na restrição de
      // e-mail único e falharia — mas o usuário que ele queria JÁ EXISTE,
      // que é tudo o que este método promete. Então consulta de novo e
      // devolve o que o outro worker acabou de criar.
      const { data: criadoPorOutroWorker } = await supabaseAdmin
        .from('system_users')
        .select('id')
        .eq('email', userData.email)
        .maybeSingle();

      if (criadoPorOutroWorker) return criadoPorOutroWorker;

      throw new Error(`Falha ao criar usuário de teste: ${error.message}`);
    }
    track('systemUsers', data.id);
    return data;
  }

  /**
   * Lê `password_hash` de volta do banco e confere se bate com o texto puro
   * esperado -- tenta até 3 vezes, com um pequeno atraso entre elas, antes
   * de devolver falso. Existe só para o reset de senha de `ensureTestUser`
   * confiar de verdade no que foi gravado (ver comentário lá).
   */
  private static async confirmarSenhaGravada(
    userId: string,
    senhaEsperada: string,
    tentativas = 3,
    atrasoMs = 300
  ): Promise<boolean> {
    for (let tentativa = 1; tentativa <= tentativas; tentativa++) {
      const { data } = await supabaseAdmin
        .from('system_users')
        .select('password_hash')
        .eq('id', userId)
        .maybeSingle();

      if (data?.password_hash === senhaEsperada) return true;

      if (tentativa < tentativas) {
        await new Promise((resolve) => setTimeout(resolve, atrasoMs));
      }
    }
    return false;
  }

  /**
   * Cria (ou reaproveita) um usuário de teste com senha temporária pendente
   * (`requires_password_change: true`), para testar o fluxo de troca
   * obrigatória de senha no primeiro login (PasswordChangeDialog).
   */
  static async ensureTemporaryPasswordUser(userData: {
    email: string;
    username?: string;
    password: string;
    name: string;
    role: 'admin' | 'financial' | 'broker';
  }) {
    const { data: existing } = await supabaseAdmin
      .from('system_users')
      .select('id')
      .eq('email', userData.email)
      .maybeSingle();

    const payload = {
      email: userData.email,
      username: userData.username || userData.email.split('@')[0],
      name: userData.name,
      role: userData.role,
      password_hash: userData.password,
      active: true,
      login_attempts: 0,
      blocked_until: null,
      requires_password_change: true,
      temporary_password: true,
    };

    if (existing) {
      await supabaseAdmin.from('system_users').update(payload).eq('id', existing.id);
      return existing;
    }

    const { data, error } = await supabaseAdmin
      .from('system_users')
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar usuário com senha temporária: ${error.message}`);
    track('systemUsers', data.id);
    return data;
  }

  /**
   * Garante que os 3 usuários padrão de teste (admin/financeiro/corretor)
   * existem.
   *
   * ⚠️ Corrigido em 14/set/2026 (issue #99, causa raiz real de "Tema
   * escuro/claro consistente" que 2 tentativas anteriores não pegaram):
   * `ensureTestUser` já aceita um `theme`, mas ninguém passava esse campo
   * aqui -- então `system_users.theme` do admin nunca era resetado entre
   * execuções do CI. Layout.tsx sincroniza o tema da tela com esse valor
   * do banco logo no login (`if (authUser?.theme) setTheme(authUser.theme)`).
   * O cenário assume que a tela começa no modo CLARO e clica em "alternar
   * pra escuro" -- mas se uma execução anterior tivesse falhado bem no
   * meio (depois de alternar pra escuro, antes de voltar pro claro), o
   * banco ficava com theme='dark' de vez, e a execução seguinte começava
   * do escuro: o clique em "alternar pra escuro" na verdade voltava pro
   * claro, o oposto do esperado -- por isso a asserção sempre falhava,
   * mesmo com a checagem de classe do `<html>` já corrigida antes. Forçar
   * 'light' aqui, a cada execução, garante um ponto de partida sempre
   * conhecido.
   */
  static async ensureDefaultTestUsers() {
    await this.ensureTestUser({ ...TEST_CONFIG.users.admin, role: 'admin', theme: 'light' });
    await this.ensureTestUser({ ...TEST_CONFIG.users.financial, role: 'financial', theme: 'light' });
    await this.ensureTestUser({ ...TEST_CONFIG.users.broker, role: 'broker', theme: 'light' });
  }

  // ==================== LOCALIZAÇÕES ====================

  static async createLocation(overrides: Partial<{
    name: string; city: string; state: string; neighborhood: string;
    street: string; number: string; zip_code: string;
  }> = {}) {
    const suffix = Date.now().toString().slice(-6);
    const { data, error } = await supabaseAdmin
      .from('locations')
      .insert({
        name: comMarcaDeTeste(overrides.name || `Localização Teste ${suffix}`),
        city: overrides.city || 'São Paulo',
        state: overrides.state || 'SP',
        neighborhood: overrides.neighborhood || 'Centro',
        // Endereço completo: o contrato de locação exige (sem isso a locação
        // nova pela tela não é criada).
        street: overrides.street || 'Rua dos Testes',
        number: overrides.number || '100',
        zip_code: overrides.zip_code || '01000-000',
        is_active: true,
      })
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar localização: ${error.message}`);
    track('locations', data.id);
    return data;
  }

  static async findLocationByName(name: string) {
    const { data } = await supabaseAdmin.from('locations').select('*').ilike('name', `%${name}%`).limit(1).maybeSingle();
    return data;
  }

  /**
   * Issue #34: "Outros" é um local coringa de verdade do sistema (ver
   * PaymentReceipt.tsx e propertyService.ts -- o match é por nome exato,
   * case-insensitive), não um fixture de teste. Por isso NÃO usa
   * `comMarcaDeTeste` (o nome tem que ficar exatamente "Outros") e não é
   * rastreado para exclusão ao final: já deve existir em qualquer ambiente
   * real, e se não existir, criar um é só garantir que o ambiente de teste
   * tem o mesmo local que produção.
   */
  static async findOrCreateOutrosLocation() {
    const existing = await this.findLocationByName('outros');
    if (existing) return existing;

    const { data, error } = await supabaseAdmin
      .from('locations')
      .insert({ name: 'Outros', city: '', state: '', neighborhood: '', is_active: true })
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar localização "Outros": ${error.message}`);
    return data;
  }

  /**
   * ⚠️ Criado em 25/set/2026 (issue #110): fixa os percentuais de taxa antes
   * do cenário rodar. Sem isto, um cenário que espera "3% de R$ 1.000 = R$ 30"
   * depende do que estiver gravado em `config` no banco de DEV -- que qualquer
   * um pode ter mudado pela tela de Configurações. O teste passaria ou
   * falharia por motivo que não tem nada a ver com o que ele quer provar.
   */
  static async setFeePercentages(adminPercentage: number, managementPercentage: number) {
    // ⚠️ 29/set/2026: a tabela se chama `configs` (plural). Escrito no
    // singular, o Supabase respondia "nenhuma linha" -- e os dois cenários de
    // isenção morriam com "Não achei nenhuma linha em `config`" (CI run #86).
    // Ver src/services/configService.ts, que sempre usou `configs`.
    const { data: existing } = await supabaseAdmin
      .from('configs')
      .select('id')
      .limit(1)
      .maybeSingle();

    // Banco de teste recém-criado pode não ter a linha de configuração ainda.
    // Criar é melhor que abortar: todo campo é opcional menos os percentuais.
    if (!existing) {
      const { error: erroDeCriacao } = await supabaseAdmin
        .from('configs')
        .insert({
          company_name: 'Config E2E',
          admin_fee_percentage: adminPercentage,
          management_fee_percentage: managementPercentage,
        });
      if (erroDeCriacao) {
        throw new Error(
          `Não havia linha em \`configs\` e não consegui criar uma: ${erroDeCriacao.message}`
        );
      }
      return;
    }

    const { error } = await supabaseAdmin
      .from('configs')
      .update({
        admin_fee_percentage: adminPercentage,
        management_fee_percentage: managementPercentage,
      })
      .eq('id', existing.id);

    if (error) throw new Error(`Falha ao ajustar percentuais de taxa: ${error.message}`);
  }

  // ==================== FORMAS DE PAGAMENTO ====================

  /**
   * ⚠️ Criado em 17/set/2026 (issue #99, regra geral pedida pelo Cadu): a
   * tela de Formas de Pagamento não tinha nenhuma checagem de nome repetido
   * -- dava pra cadastrar duas "PIX", mesmo problema dos Locais duplicados
   * (issue #106). Helper para o cenário conseguir criar a PRIMEIRA forma de
   * pagamento direto no banco (com marca de teste e limpeza automática) e
   * depois tentar repetir o nome pela tela.
   */
  static async createPaymentMethod(overrides: Partial<{
    name: string; code: string; active: boolean; display_order: number;
  }> = {}) {
    const suffix = Date.now().toString().slice(-6);
    const nome = comMarcaDeTeste(overrides.name || `Forma Teste ${suffix}`);
    const { data, error } = await supabaseAdmin
      .from('payment_methods')
      .insert({
        name: nome,
        code: overrides.code || `teste_${suffix}`,
        active: overrides.active ?? true,
        display_order: overrides.display_order ?? 99,
      })
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar forma de pagamento: ${error.message}`);
    track('paymentMethods', data.id);
    return data;
  }

  // ==================== IMÓVEIS ====================

  static async createProperty(overrides: Partial<{
    location_id: string; property_identifier: string; complement: string;
    value: number; status: string; rooms: number; bathrooms: number; area: number;
    has_garage: boolean;
    // Issue #34: endereço manual, só usado quando o local é "Outros"
    manual_street: string; manual_number: string; manual_neighborhood: string;
    manual_city: string; manual_state: string; manual_zip_code: string;
  }> = {}) {
    let locationId = overrides.location_id;
    if (!locationId) {
      const location = await this.createLocation();
      locationId = location.id;
    }

    const suffix = Date.now().toString().slice(-6);
    const { data, error } = await supabaseAdmin
      .from('properties')
      .insert({
        location_id: locationId,
        property_identifier: overrides.property_identifier || `IMO-${suffix}`,
        complement: comMarcaDeTeste(overrides.complement || 'Casa Teste'),
        value: overrides.value ?? 1000,
        status: overrides.status || 'available',
        rooms: overrides.rooms ?? 2,
        bathrooms: overrides.bathrooms ?? 1,
        area: overrides.area ?? 60,
        has_garage: overrides.has_garage ?? false,
        manual_street: overrides.manual_street,
        manual_number: overrides.manual_number,
        manual_neighborhood: overrides.manual_neighborhood,
        manual_city: overrides.manual_city,
        manual_state: overrides.manual_state,
        manual_zip_code: overrides.manual_zip_code,
      })
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar imóvel: ${error.message}`);
    track('properties', data.id);
    return data;
  }

  static async findPropertyByIdentifier(identifier: string) {
    const { data } = await supabaseAdmin.from('properties').select('*').eq('property_identifier', identifier).maybeSingle();
    return data;
  }

  /**
   * ⚠️ Criado em 15/set/2026 (issue #99, confirmado pelo CI run
   * 34928289217): cenários que criam a locação PELA TELA (não via
   * `createRental`) nunca tinham como preencher `this.rentalId` -- e
   * passos como "no banco de dados a parcela 1 deve ter:" dependem dele,
   * explodindo com "invalid input syntax for type uuid: undefined". Como
   * o Cucumber roda os cenários um de cada vez (nunca em paralelo nesta
   * suíte), a locação criada por último no banco É a que acabou de ser
   * salva pela tela.
   */
  /**
   * `filtro` (07/dez/2026, issue #160): o cenário que cria a locação PELA TELA
   * pode pedir "a mais recente DESTE inquilino, criada depois de X". Sem isso,
   * se o salvamento ainda não tinha terminado, vinha a locação de um cenário
   * anterior (sem caução) e o passo seguinte acusava "achei 0 parcelas".
   */
  static async getMostRecentRental(filtro: { tenantId?: string; desde?: string } = {}) {
    let consulta = supabaseAdmin.from('rentals').select('*');
    if (filtro.tenantId) consulta = consulta.eq('tenant_id', filtro.tenantId);
    if (filtro.desde) consulta = consulta.gte('created_at', filtro.desde);
    const { data, error } = await consulta
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`Falha ao buscar a locação mais recente: ${error.message}`);
    return data;
  }

  static async findPropertyByComplement(complement: string) {
    const { data } = await supabaseAdmin.from('properties').select('*').ilike('complement', `%${complement}%`).limit(1).maybeSingle();
    return data;
  }

  static async updateProperty(id: string, updates: Record<string, any>) {
    const { data, error } = await supabaseAdmin.from('properties').update(updates).eq('id', id).select().single();
    if (error) throw new Error(`Falha ao atualizar imóvel: ${error.message}`);
    return data;
  }

  /** Remove um imóvel específico por id (ex.: limpeza de imóvel criado via UI). */
  static async deleteProperty(id: string) {
    await supabaseAdmin.from('properties').delete().eq('id', id);
  }

  // ==================== INQUILINOS ====================

  static async createTenant(overrides: Partial<{
    name: string; document: string; document_type: string; cpf: string;
    phone: string; email: string; status: string;
    /**
     * Por padrão o inquilino de teste já vem com TODOS os dados que o
     * contrato de locação exige (sexo, estado civil, profissão, RG, endereço).
     * `semDadosDoContrato: true` cria sem eles -- para os testes que querem
     * ver o sistema recusar/avisar o que falta.
     */
    semDadosDoContrato: boolean;
    gender: string; marital_status: string; occupation: string; rg: string;
    street: string; number: string; neighborhood: string; city: string; state: string; zip_code: string;
  }> = {}) {
    const suffix = Date.now().toString().slice(-6);
    const comDados = !overrides.semDadosDoContrato;
    const dadosDoContrato = comDados
      ? {
          gender: overrides.gender ?? 'M',
          marital_status: overrides.marital_status ?? 'solteiro',
          occupation: overrides.occupation ?? 'Analista de Testes',
          rg: overrides.rg ?? '12.345.678-9',
          street: overrides.street ?? 'Rua dos Inquilinos',
          number: overrides.number ?? '200',
          neighborhood: overrides.neighborhood ?? 'Centro',
          city: overrides.city ?? 'São Paulo',
          state: overrides.state ?? 'SP',
          zip_code: overrides.zip_code ?? '01001-000',
        }
      : {};
    const { data, error } = await supabaseAdmin
      .from('tenants')
      .insert({
        name: comMarcaDeTeste(overrides.name || `Inquilino Teste ${suffix}`),
        document: overrides.document || `${suffix}00000`,
        document_type: overrides.document_type || 'cpf',
        cpf: overrides.cpf ?? (comDados ? `${suffix.slice(0, 3)}.${suffix.slice(3, 6)}.000-00` : undefined),
        ...dadosDoContrato,
        phone: overrides.phone || '11999990000',
        email: overrides.email || `inquilino${suffix}@teste.com`,
        status: overrides.status || 'active',
      })
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar inquilino: ${error.message}`);
    track('tenants', data.id);
    return data;
  }

  static async findTenantByName(name: string) {
    const { data } = await supabaseAdmin.from('tenants').select('*').ilike('name', `%${name}%`).limit(1).maybeSingle();
    return data;
  }

  /** Remove um inquilino específico por id (ex.: limpeza de inquilino criado via UI). */
  static async deleteTenant(id: string) {
    await supabaseAdmin.from('tenants').delete().eq('id', id);
  }

  // ==================== LOCAÇÕES ====================

  static async createRental(overrides: Partial<{
    property_id: string; tenant_id: string; start_date: string; end_date: string;
    rent_due_day: number; rent_value: number; monthly_rent: number; security_deposit: number;
    deposit_installments: number; has_garage: boolean; garage_value: number;
    has_partner_broker: boolean; partner_broker_value: number; status: string;
    // aliases aceitos para conveniência dos step definitions:
    deposit_payment_date: string;
    deposit_installment2_payment_date: string;
    deposit_installment3_payment_date: string;
  }> = {}) {
    let propertyId = overrides.property_id;
    let tenantId = overrides.tenant_id;

    if (!propertyId) {
      const property = await this.createProperty({ status: 'available' });
      propertyId = property.id;
    }
    if (!tenantId) {
      const tenant = await this.createTenant();
      tenantId = tenant.id;
    }

    const rentValue = overrides.rent_value ?? overrides.monthly_rent ?? 1000;

    const { data, error } = await supabaseAdmin
      .from('rentals')
      .insert({
        property_id: propertyId,
        tenant_id: tenantId,
        start_date: overrides.start_date || '2026-01-01',
        end_date: overrides.end_date || '2026-12-31',
        rent_due_day: overrides.rent_due_day ?? 10,
        rent_value: rentValue,
        security_deposit: overrides.security_deposit ?? rentValue,
        deposit_installments: overrides.deposit_installments ?? 1,
        has_garage: overrides.has_garage ?? false,
        garage_value: overrides.garage_value,
        has_partner_broker: overrides.has_partner_broker ?? false,
        partner_broker_value: overrides.partner_broker_value,
        status: overrides.status || 'active',
        is_active: (overrides.status || 'active') === 'active',
      })
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar locação: ${error.message}`);
    track('rentals', data.id);

    // Marcar imóvel como ocupado quando a locação é ativa (espelha o trigger real)
    if ((overrides.status || 'active') === 'active') {
      await this.updateProperty(propertyId, { status: 'occupied' });
    }

    // Criar parcelas de caução na tabela filha `deposit_installments`.
    //
    // ⚠️ Corrigido em 10/set/2026 (issue #98): a regra documentada em
    // docs/REGRAS_DE_NEGOCIO.md ("Divisão igualitária com ajuste de centavos
    // na última parcela") não estava sendo seguida aqui -- toda parcela
    // recebia o MESMO valor arredondado, então R$1000 em 3x virava
    // 333,33 + 333,33 + 333,33 = 999,99 (faltava 1 centavo). A ÚLTIMA
    // parcela precisa absorver a sobra do arredondamento.
    const totalInstallments = overrides.deposit_installments ?? 1;
    const totalDeposit = overrides.security_deposit ?? rentValue;
    const installmentAmountBase = Math.round((totalDeposit / totalInstallments) * 100) / 100;
    const somaDasAnteriores = Math.round(installmentAmountBase * (totalInstallments - 1) * 100) / 100;
    const ultimaParcelaAmount = Math.round((totalDeposit - somaDasAnteriores) * 100) / 100;
    const firstDueDate = overrides.deposit_payment_date || overrides.start_date || '2026-01-01';

    for (let n = 1; n <= totalInstallments; n++) {
      let dueDate = firstDueDate;
      if (n === 2) dueDate = overrides.deposit_installment2_payment_date || firstDueDate;
      if (n === 3) dueDate = overrides.deposit_installment3_payment_date || firstDueDate;

      await this.createDepositInstallment({
        rental_id: data.id,
        installment_number: n,
        installment_total: totalInstallments,
        amount: n === totalInstallments ? ultimaParcelaAmount : installmentAmountBase,
        due_date: dueDate,
      });
    }

    return data;
  }

  static async getRental(id: string) {
    const { data, error } = await supabaseAdmin.from('rentals').select('*').eq('id', id).single();
    if (error) throw new Error(`Falha ao buscar locação: ${error.message}`);
    return data;
  }

  static async updateRental(id: string, updates: Record<string, any>) {
    const { data, error } = await supabaseAdmin.from('rentals').update(updates).eq('id', id).select().single();
    if (error) throw new Error(`Falha ao atualizar locação: ${error.message}`);
    return data;
  }

  // ==================== PARCELAS DE CAUÇÃO ====================

  static async createDepositInstallment(overrides: {
    rental_id: string; installment_number: number; installment_total: number;
    amount: number; due_date: string; status?: string; pix_code?: string;
    partner_commission?: number; internal_commission?: number;
  }) {
    const { data, error } = await supabaseAdmin
      .from('deposit_installments')
      .insert({
        rental_id: overrides.rental_id,
        installment_number: overrides.installment_number,
        installment_total: overrides.installment_total,
        amount: overrides.amount,
        due_date: overrides.due_date,
        status: overrides.status || 'pending',
        pix_code: overrides.pix_code,
        partner_commission: overrides.partner_commission,
        internal_commission: overrides.internal_commission,
      })
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar parcela de caução: ${error.message}`);
    return data;
  }

  static async getDepositInstallments(rentalId: string) {
    const { data, error } = await supabaseAdmin
      .from('deposit_installments')
      .select('*')
      .eq('rental_id', rentalId)
      .order('installment_number', { ascending: true });
    if (error) throw new Error(`Falha ao buscar parcelas de caução: ${error.message}`);
    return data || [];
  }

  /**
   * ⚠️ Renomeado e corrigido em 10/set/2026 (issue #98): chamava-se
   * `getAllDepositInstallments` e buscava a tabela `deposit_installments`
   * INTEIRA, sem filtro nenhum. Os cenários de KPI usavam isso para marcar
   * parcelas como "paid" -- só que, com o banco de DEV cheio de sobras de
   * outros testes (issue #89), as parcelas marcadas eram de QUALQUER
   * locação, nunca as que o próprio cenário tinha acabado de criar. Isso
   * corrompia dado de outros cenários/rodadas e nunca testava o que o
   * cenário dizia testar.
   *
   * Agora exige a lista de rental_id do próprio cenário.
   */
  /**
   * Soma os 3 números-base que a tela Financeiro > Cauções mostra nos KPIs,
   * hoje, para as locações ATIVAS (o filtro padrão da tela) -- espelhando
   * exatamente a conta de DepositInstallmentsTable.tsx (issue #98):
   *   - Esperados: soma de `amount` de toda parcela de locação ativa
   *   - Recebidos: soma de `amount` só das parcelas com pix_code preenchido
   *   - Comissão: soma de partner_commission + internal_commission
   *
   * Usado para checar KPIs por DIFERENÇA (antes/depois) em vez de valor
   * absoluto -- o banco de DEV tem outras dezenas de locações além das do
   * cenário, então nenhum KPI vai bater com um número fixo isolado.
   */
  static async getActiveDepositKpiTotals() {
    const { data, error } = await supabaseAdmin
      .from('deposit_installments')
      .select('amount, pix_code, partner_commission, internal_commission, rental:rentals!rental_id(status)');
    if (error) throw new Error(`Falha ao somar KPIs de caução: ${error.message}`);

    let esperados = 0;
    let recebidos = 0;
    let comissao = 0;
    for (const inst of (data || []) as any[]) {
      if (inst.rental?.status !== 'active') continue;
      esperados += Number(inst.amount || 0);
      if (inst.pix_code && String(inst.pix_code).trim() !== '') {
        recebidos += Number(inst.amount || 0);
      }
      comissao += Number(inst.partner_commission || 0) + Number(inst.internal_commission || 0);
    }
    return { esperados, recebidos, comissao, liquida: recebidos - comissao };
  }

  static async getDepositInstallmentsByRentals(rentalIds: string[]) {
    if (rentalIds.length === 0) return [];
    const { data, error } = await supabaseAdmin
      .from('deposit_installments')
      .select('*')
      .in('rental_id', rentalIds)
      .order('due_date', { ascending: true });
    if (error) throw new Error(`Falha ao buscar parcelas de caução: ${error.message}`);
    return data || [];
  }

  static async updateDepositInstallment(id: string, updates: Record<string, any>) {
    const { data, error } = await supabaseAdmin
      .from('deposit_installments')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(`Falha ao atualizar parcela de caução: ${error.message}`);
    return data;
  }

  // ==================== PAGAMENTOS ====================

  static async getPaymentsByRental(rentalId: string) {
    const { data, error } = await supabaseAdmin
      .from('payments')
      .select('*')
      .eq('rental_id', rentalId)
      .order('due_date', { ascending: true });
    if (error) throw new Error(`Falha ao buscar pagamentos: ${error.message}`);
    return data || [];
  }

  static async updatePayment(id: string, updates: Record<string, any>) {
    const { data, error } = await supabaseAdmin.from('payments').update(updates).eq('id', id).select().single();
    if (error) throw new Error(`Falha ao atualizar pagamento: ${error.message}`);
    return data;
  }

  /**
   * Cria (ou atualiza, se já existir para o mesmo mês/ano de referência) um
   * pagamento de uma locação. Útil em cenários de BDD que partem de um
   * pagamento já existente com status/valor específicos
   * (ex.: "o pagamento de Janeiro/2026 está 'Pago' com valor de 'X'").
   */
  /**
   * `breakdown` e a composicao do recebimento (Aluguel, Garagem, ...). E dela
   * que a tela monta o bloco "Formacao de Valores": um recebimento gravado sem
   * ela abre com o bloco vazio, o que nao acontece com nenhum recebimento
   * criado pelo sistema de verdade.
   */
  static async upsertPayment(overrides: {
    rental_id: string; reference_month: string; reference_year: string;
    due_date: string; expected_amount: number; status: string;
    paid_amount?: number; payment_date?: string;
    breakdown?: Array<{ description: string; amount: number; type: string }>;
    /** Número da parcela -- todo recebimento mensal criado pelo sistema tem um. */
    installment?: number;
    /** Recebimento pago em várias partes (1 linha por entrada no Financeiro). */
    partial_payments?: Array<Record<string, unknown>>;
    pix_code?: string | null;
  }) {
    const { data: existing } = await supabaseAdmin
      .from('payments')
      .select('id')
      .eq('rental_id', overrides.rental_id)
      .eq('reference_month', overrides.reference_month)
      .eq('reference_year', overrides.reference_year)
      .maybeSingle();

    const payload = {
      rental_id: overrides.rental_id,
      reference_month: overrides.reference_month,
      reference_year: overrides.reference_year,
      due_date: overrides.due_date,
      expected_amount: overrides.expected_amount,
      status: overrides.status,
      paid_amount: overrides.paid_amount,
      payment_date: overrides.payment_date,
      ...(overrides.breakdown ? { breakdown: overrides.breakdown } : {}),
      ...(overrides.installment ? { installment: overrides.installment } : {}),
      ...(overrides.partial_payments ? { partial_payments: overrides.partial_payments } : {}),
      ...(overrides.pix_code !== undefined ? { pix_code: overrides.pix_code } : {}),
    };

    if (existing) {
      const { data, error } = await supabaseAdmin.from('payments').update(payload).eq('id', existing.id).select().single();
      if (error) throw new Error(`Falha ao atualizar pagamento: ${error.message}`);
      return data;
    }

    const { data, error } = await supabaseAdmin.from('payments').insert(payload).select().single();
    if (error) throw new Error(`Falha ao criar pagamento: ${error.message}`);
    return data;
  }

  /**
   * Cria diretamente um "Recebimento de Rescisão" (payment_kind='termination'),
   * exatamente como terminationService.ts grava na aba Cauções (#49) — usado
   * por cenários que testam a EXIBIÇÃO desse recebimento (colunas, cor) sem
   * precisar rodar uma rescisão inteira pela tela.
   */
  static async createTerminationPayment(overrides: {
    rental_id: string; due_date: string; reference_month: string; reference_year: string;
    termination_corrected_deposit?: number; termination_additional_expenses?: number;
    termination_discount?: number; expected_amount?: number; status?: string;
    notes?: string; breakdown?: any[];
  }) {
    const correctedDeposit = overrides.termination_corrected_deposit ?? 0;
    const additionalExpenses = overrides.termination_additional_expenses ?? 0;
    const discount = overrides.termination_discount ?? 0;
    const expectedAmount = overrides.expected_amount ??
      Math.round((correctedDeposit + additionalExpenses + discount) * 100) / 100;

    const { data, error } = await supabaseAdmin
      .from('payments')
      .insert({
        rental_id: overrides.rental_id,
        due_date: overrides.due_date,
        reference_month: overrides.reference_month,
        reference_year: overrides.reference_year,
        expected_amount: expectedAmount,
        status: overrides.status || 'pending',
        payment_kind: 'termination',
        termination_corrected_deposit: correctedDeposit,
        termination_additional_expenses: additionalExpenses,
        termination_discount: discount,
        breakdown: overrides.breakdown || [],
        notes: overrides.notes ||
          `Recebimento de Rescisão - Rescisão de Contrato - Data de saída: ${overrides.due_date}.`,
      })
      .select()
      .single();

    if (error) throw new Error(`Falha ao criar Recebimento de Rescisão: ${error.message}`);
    return data;
  }

  /**
   * Insere um recebimento exatamente com os campos informados (sem o "um por
   * mês" do upsertPayment) -- o acordo de parcelamento (#119) junta, por
   * exemplo, o aluguel e o proporcional + multa da rescisão do MESMO mês.
   * A limpeza é pela locação (cleanupAllTestData apaga os recebimentos dela).
   */
  static async insertPayment(payload: Record<string, any>) {
    const { data, error } = await supabaseAdmin.from('payments').insert(payload).select().single();
    if (error) throw new Error(`Falha ao criar recebimento: ${error.message}`);
    return data;
  }

  /** Acordos de parcelamento de uma locação (#119), do mais novo ao mais antigo. */
  static async getAgreementsByRental(rentalId: string) {
    const { data, error } = await supabaseAdmin
      .from('payment_agreements')
      .select('*')
      .eq('rental_id', rentalId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(`Falha ao buscar acordos: ${error.message}`);
    return data || [];
  }

  static async getPaymentById(id: string) {
    const { data, error } = await supabaseAdmin.from('payments').select('*').eq('id', id).single();
    if (error) throw new Error(`Falha ao buscar pagamento: ${error.message}`);
    return data;
  }

  /**
   * Lê a configuração da empresa (tabela `configs`, sempre 1 linha só —
   * ver src/services/configService.ts/getConfig()). Criado em 14/set/2026
   * (issue #99, decisão #1 do Cadu) para o cenário "Taxa de administração
   * aparece corretamente no Dashboard Financeiro" poder conferir o
   * percentual REAL configurado (`admin_fee_percentage`), em vez de supor
   * um valor fixo — o percentual é configurável em Configurações e hoje
   * está em 5%, não nos "10%" que o cenário antigo assumia.
   */
  static async getCompanyConfig() {
    const { data, error } = await supabaseAdmin.from('configs').select('*').limit(1).maybeSingle();
    if (error) throw new Error(`Falha ao buscar configuração da empresa: ${error.message}`);
    return data;
  }

  // ==================== ESTATÍSTICAS ====================

  static getTestDataStats() {
    const stats = {
      users: createdIds.systemUsers.length,
      locations: createdIds.locations.length,
      properties: createdIds.properties.length,
      tenants: createdIds.tenants.length,
      rentals: createdIds.rentals.length,
      total:
        createdIds.systemUsers.length +
        createdIds.locations.length +
        createdIds.properties.length +
        createdIds.tenants.length +
        createdIds.rentals.length,
    };
    return stats;
  }

  // ==================== LIMPEZA ====================

  /** Remove todos os dados criados nesta execução (ordem respeita FKs). */
  static async cleanupAllTestData() {
    console.log('\n🧹 Limpando dados de teste...\n');

    for (const id of createdIds.rentals) {
      await supabaseAdmin.from('deposit_installments').delete().eq('rental_id', id);
      await supabaseAdmin.from('payments').delete().eq('rental_id', id);
      await supabaseAdmin.from('rentals').delete().eq('id', id);
    }
    for (const id of createdIds.tenants) {
      await supabaseAdmin.from('tenants').delete().eq('id', id);
    }
    for (const id of createdIds.properties) {
      await supabaseAdmin.from('properties').delete().eq('id', id);
    }
    for (const id of createdIds.locations) {
      await supabaseAdmin.from('locations').delete().eq('id', id);
    }
    for (const id of createdIds.paymentMethods) {
      await supabaseAdmin.from('payment_methods').delete().eq('id', id);
    }
    // Usuários de teste (admin/financeiro/corretor) são fixos e reaproveitados
    // entre execuções — não são removidos aqui de propósito.

    createdIds.rentals = [];
    createdIds.tenants = [];
    createdIds.properties = [];
    createdIds.locations = [];
    createdIds.paymentMethods = [];

    // Segunda passada: varre o banco pelo selo, pegando o que a lista em
    // memória não alcança -- ver o comentário de MARCA_TESTE.
    await this.limparPeloSeloDeTeste();

    console.log('✅ Limpeza concluída!\n');
  }

  /**
   * Apaga TODO registro que carregue o selo de teste, venha ele de onde vier:
   * criado pela tela, ou sobrado de uma rodada que foi cancelada no meio.
   *
   * Roda no começo E no fim da rodada (ver hooks.ts). No começo é o que
   * limpa a sujeira acumulada; no fim é o que impede a rodada de sujar.
   *
   * A ordem importa: locação depende de imóvel e inquilino, então some
   * primeiro. Os recebimentos e parcelas de caução vão junto com a locação.
   */
  static async limparPeloSeloDeTeste() {
    const selo = `%${MARCA_TESTE}%`;
    let total = 0;

    const contar = (lista: unknown[] | null) => {
      const n = lista?.length ?? 0;
      total += n;
      return n;
    };

    // 1) Locações de inquilinos selados (leva junto parcelas e recebimentos).
    const { data: inquilinosSelados } = await supabaseAdmin
      .from('tenants')
      .select('id')
      .like('name', selo);

    for (const inquilino of inquilinosSelados ?? []) {
      const { data: locacoes } = await supabaseAdmin
        .from('rentals')
        .select('id')
        .eq('tenant_id', inquilino.id);

      for (const locacao of locacoes ?? []) {
        await supabaseAdmin.from('deposit_installments').delete().eq('rental_id', locacao.id);
        await supabaseAdmin.from('payments').delete().eq('rental_id', locacao.id);
        await supabaseAdmin.from('rentals').delete().eq('id', locacao.id);
      }
    }

    // 2) Imóveis selados: as locações deles já sumiram acima quando o
    //    inquilino era de teste; aqui garantimos o resto.
    const { data: imoveisSelados } = await supabaseAdmin
      .from('properties')
      .select('id')
      .like('complement', selo);

    for (const imovel of imoveisSelados ?? []) {
      const { data: locacoes } = await supabaseAdmin
        .from('rentals')
        .select('id')
        .eq('property_id', imovel.id);

      for (const locacao of locacoes ?? []) {
        await supabaseAdmin.from('deposit_installments').delete().eq('rental_id', locacao.id);
        await supabaseAdmin.from('payments').delete().eq('rental_id', locacao.id);
        await supabaseAdmin.from('rentals').delete().eq('id', locacao.id);
      }
    }

    const { data: imoveisApagados } = await supabaseAdmin
      .from('properties').delete().like('complement', selo).select('id');
    console.log(`   • imóveis: ${contar(imoveisApagados)}`);

    const { data: inquilinosApagados } = await supabaseAdmin
      .from('tenants').delete().like('name', selo).select('id');
    console.log(`   • inquilinos: ${contar(inquilinosApagados)}`);

    // ⚠️ Adicionado em 25/set/2026 (issue #110): as ISENÇÕES de taxa por local
    // são configuração GLOBAL do sistema. Um cenário que isenta um local de
    // teste e não limpa deixa essa isenção valendo para as rodadas seguintes,
    // distorcendo silenciosamente os valores de Taxa Adm/Ger de outros
    // cenários -- e ainda travaria a exclusão do próprio local (chave
    // estrangeira). Some ANTES de apagar os locais.
    const { data: locaisSelados } = await supabaseAdmin
      .from('locations')
      .select('id')
      .like('name', selo);

    const idsSelados = (locaisSelados ?? []).map((l: any) => l.id);
    if (idsSelados.length > 0) {
      const { data: isencoesGer } = await supabaseAdmin
        .from('management_fee_exempt_locations')
        .delete()
        .in('location_id', idsSelados)
        .select('location_id');
      console.log(`   • isenções de taxa de gerenciamento: ${contar(isencoesGer)}`);

      const { data: isencoesAdm } = await supabaseAdmin
        .from('admin_fee_exempt_locations')
        .delete()
        .in('location_id', idsSelados)
        .select('location_id');
      console.log(`   • isenções de taxa de administração: ${contar(isencoesAdm)}`);
    }

    const { data: locaisApagados } = await supabaseAdmin
      .from('locations').delete().like('name', selo).select('id');
    console.log(`   • localizações: ${contar(locaisApagados)}`);

    const { data: formasApagadas } = await supabaseAdmin
      .from('payment_methods').delete().like('name', selo).select('id');
    console.log(`   • formas de pagamento: ${contar(formasApagadas)}`);

    if (total > 0) {
      console.log(`   ↳ ${total} registro(s) com o selo ${MARCA_TESTE} removidos.`);
    }

    return total;
  }

  /**
   * Limpeza FINAL da rodada, rodada UMA vez, depois que todos os cenários
   * terminaram (passo do CI "Limpar sobras da rodada", 27/dez/2026).
   *
   * Pega o que o selo [E2E] não alcança:
   *   - usuários descartáveis que os cenários criam (e-mail com "e2e" no
   *     domínio @teste.*), quando o cenário morreu antes de apagá-los;
   *   - registros de auditoria (audit_logs) gerados pelos usuários de teste
   *     (os 3 fixos e os descartáveis) -- só eles usam essas contas;
   *   - consultas de crédito feitas por essas contas.
   *
   * Por que só no fim e não no começo de cada worker: com 2 workers em
   * paralelo, uma limpeza de auditoria no começo apagaria o log que o outro
   * worker acabou de gerar e vai conferir.
   *
   * Nunca toca em usuário real: só e-mails de teste conhecidos.
   */
  static async limparRestosDaRodada(desde?: string) {
    let total = await this.limparPeloSeloDeTeste();

    const { data: contas } = await supabaseAdmin
      .from('system_users')
      .select('id, email')
      .or('email.ilike.%e2e%@teste.%,email.in.(admin@teste.com,financeiro@teste.com,gestao@teste.com)');
    const ids = (contas ?? []).map((c: any) => c.id);

    if (ids.length > 0) {
      const { data: logs } = await supabaseAdmin
        .from('audit_logs').delete().in('user_id', ids).select('id');
      console.log(`   • registros de auditoria das contas de teste: ${logs?.length ?? 0}`);
      total += logs?.length ?? 0;

      const { data: consultas } = await supabaseAdmin
        .from('credit_checks').delete().in('requested_by', ids).select('id');
      console.log(`   • consultas de crédito das contas de teste: ${consultas?.length ?? 0}`);
      total += consultas?.length ?? 0;

      // Liberações dadas às contas de teste (ex.: ver o histórico das taxas).
      // Ficam durante a rodada de propósito (cenários em paralelo) e saem no fim.
      for (const tabela of ['fee_history_authorized_users', 'credit_check_authorized_users']) {
        const { data: lib } = await supabaseAdmin.from(tabela).delete().in('user_id', ids).select('user_id');
        console.log(`   • ${tabela}: ${lib?.length ?? 0}`);
        total += lib?.length ?? 0;
      }
    }

    if (desde) total += await this.limparRastroDaJanelaDaRodada(desde);

    // Só os descartáveis (os 3 fixos ficam: os próximos cenários usam).
    const descartaveis = (contas ?? [])
      .filter((c: any) => /e2e/i.test(c.email) && !/^(admin|financeiro|gestao)@teste\.com$/.test(c.email))
      .map((c: any) => c.id);
    if (descartaveis.length > 0) {
      const { data: usuarios } = await supabaseAdmin
        .from('system_users').delete().in('id', descartaveis).select('id');
      console.log(`   • usuários descartáveis de teste: ${usuarios?.length ?? 0}`);
      total += usuarios?.length ?? 0;
    }

    console.log(`   ↳ limpeza final: ${total} registro(s) removidos.`);
    return total;
  }

  /**
   * Rastro que não tem dono de teste identificável, mas só nasceu DURANTE a
   * rodada (a partir de `desde`, ISO) -- medido no CI de 27/dez/2026:
   *
   *   - audit_logs SEM usuário: os gatilhos do banco gravam "criou/apagou
   *     imóvel, inquilino, pagamento..." quando o teste (chave de serviço,
   *     sem usuário) cria e apaga massa. Foram +1.514 linhas numa rodada.
   *     Pessoa de verdade sempre deixa o usuário no log, então só caem os
   *     logs de ações automáticas feitas dentro da janela.
   *   - arquivos no Storage (anexo de locação, assinatura, foto de imóvel)
   *     enviados pelos cenários e que ficaram órfãos.
   *
   * Só vale para o banco de DEV (o CLI recusa outro) e só para o que nasceu
   * depois de `desde`; nada anterior é tocado.
   */
  static async limparRastroDaJanelaDaRodada(desde: string) {
    let total = 0;

    const { data: logs } = await supabaseAdmin
      .from('audit_logs').delete().is('user_id', null).gte('created_at', desde).select('id');
    console.log(`   • registros de auditoria automáticos da rodada: ${logs?.length ?? 0}`);
    total += logs?.length ?? 0;

    const pastas = ['rental-attachments', 'payment-attachments', 'deposit-attachments', 'property-images', 'user-signatures'];
    const limite = new Date(desde).getTime();
    let arquivos = 0;
    for (const pasta of pastas) {
      const { data: itens } = await supabaseAdmin.storage.from('uploads').list(pasta, { limit: 1000 });
      const novos = (itens ?? [])
        .filter((i: any) => i.id && i.created_at && new Date(i.created_at).getTime() >= limite)
        .map((i: any) => `${pasta}/${i.name}`);
      if (novos.length > 0) {
        await supabaseAdmin.storage.from('uploads').remove(novos);
        arquivos += novos.length;
      }
    }
    console.log(`   • arquivos de teste no Storage: ${arquivos}`);
    return total + arquivos;
  }
}

export default DatabaseHelper;
