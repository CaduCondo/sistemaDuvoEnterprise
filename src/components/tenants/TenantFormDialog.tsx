import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import React, { useState, useEffect, useCallback, useRef, memo } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tenant } from "@/types";
import { applyCpfMask, applyCnpjMask, applyPhoneMask, applyRgMask, applyCepMask, fetchAddressByCEP, applyMoneyMask, formatMoneyForDisplay, parseMoneyMaskToNumber } from "@/lib/masks";
import { Pencil, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CreditCheckSection } from "./CreditCheckSection";

interface TenantFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenant: Partial<Tenant> | null;
  onSave: (data: Partial<Tenant>) => Promise<boolean>;
  isViewMode?: boolean;
}

interface FormState {
  name: string;
  email: string;
  phone: string;
  document: string;
  cpf: string;
  cnpj: string;
  rg: string;
  occupation: string;
  maritalStatus: string;
  gender: string;
  monthlyIncome: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  status: "active" | "rented" | "inactive";
}

const INITIAL_FORM_STATE: FormState = {
  name: "",
  email: "",
  phone: "",
  document: "",
  cpf: "",
  cnpj: "",
  rg: "",
  occupation: "",
  maritalStatus: "",
  gender: "",
  monthlyIncome: "",
  cep: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
  status: "active",
};

/** Classes fixas (o Tailwind precisa delas escritas por extenso). */
const LINHA_DA_GRADE = [
  "sm:row-start-1",
  "sm:row-start-2",
  "sm:row-start-3",
  "sm:row-start-4",
  "sm:row-start-5",
  "sm:row-start-6",
  "sm:row-start-7",
];

const PersonalDataSection = memo(function PersonalDataSection({
  formData,
  documentType,
  setDocumentType,
  isEditing,
  onFieldChange,
  onPhoneChange,
  handleCpfChange,
  handleCnpjChange,
  handleRgChange,
  onStatusChange,
  showStatus,
  occupation,
  maritalStatus,
  monthlyIncome,
  emailError,
  checkingEmail,
  creditCheckSlot,
  showCreditCheck,
}: {
  formData: FormState;
  documentType: "cpf" | "cnpj";
  setDocumentType: (type: "cpf" | "cnpj") => void;
  isEditing: boolean;
  onFieldChange: (field: keyof FormState, value: string) => void;
  onPhoneChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCpfChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCnpjChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleRgChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onStatusChange: (value: string) => void;
  showStatus: boolean;
  occupation?: string;
  maritalStatus?: string;
  monthlyIncome?: string;
  emailError?: string;
  checkingEmail?: boolean;
  /** Bloco "Consulta de Crédito" (issue #154), no topo, à direita do nome. */
  creditCheckSlot?: React.ReactNode;
  /** true quando o servidor liberou a consulta para este usuário. */
  showCreditCheck?: boolean;
}) {
  const campoNome = (
    <div className="space-y-2">
      <Label htmlFor="tenant-name" className="text-sm font-medium">
        {documentType === "cnpj" ? "Nome Fantasia *" : "Nome Completo *"}
      </Label>
      <Input
        id="tenant-name"
        value={formData.name}
        onChange={(e) => onFieldChange("name", e.target.value)}
        placeholder={documentType === "cnpj" ? "Nome Fantasia" : "Nome completo"}
        required
        disabled={!isEditing}
        className="h-11 sm:h-10 text-sm mobile-input"
      />
    </div>
  );
  const campoDocumento = (
    <div className="space-y-2">
      <Label htmlFor="tenant-document" className="text-sm font-medium">CPF/CNPJ *</Label>
      <div className="flex gap-2 mb-2">
        <Button
          id="tenant-doc-type-cpf"
          type="button"
          variant={documentType === "cpf" ? "default" : "outline"}
          size="sm"
          onClick={() => setDocumentType("cpf")}
          disabled={!isEditing}
          className="flex-1"
        >
          CPF
        </Button>
        <Button
          id="tenant-doc-type-cnpj"
          type="button"
          variant={documentType === "cnpj" ? "default" : "outline"}
          size="sm"
          onClick={() => setDocumentType("cnpj")}
          disabled={!isEditing}
          className="flex-1"
        >
          CNPJ
        </Button>
      </div>
      <Input
        id="tenant-document"
        value={documentType === "cpf" ? formData.cpf : formData.cnpj}
        onChange={documentType === "cpf" ? handleCpfChange : handleCnpjChange}
        placeholder={documentType === "cpf" ? "000.000.000-00" : "00.000.000/0000-00"}
        required
        disabled={!isEditing}
        maxLength={documentType === "cpf" ? 14 : 18}
        className="h-11 sm:h-10 text-sm mobile-input"
      />
    </div>
  );
  const campoRg = (
    <div className="space-y-2">
      <Label htmlFor="tenant-rg" className="text-sm font-medium">
        RG
      </Label>
      <Input
        id="tenant-rg"
        value={formData.rg}
        onChange={handleRgChange}
        placeholder="00.000.000-0"
        disabled={!isEditing}
        maxLength={12}
        className="h-11 sm:h-10 text-sm mobile-input"
      />
    </div>
  );
  const campoTelefone = (
    <div className="space-y-2">
      <Label htmlFor="tenant-phone" className="text-sm font-medium">Telefone *</Label>
      <Input
        id="tenant-phone"
        value={formData.phone}
        onChange={onPhoneChange}
        placeholder="(00) 00000-0000"
        required
        disabled={!isEditing}
        className="h-11 sm:h-10 text-sm mobile-input"
      />
    </div>
  );
  const campoProfissao = (
    <div className="space-y-2">
      <Label htmlFor="tenant-occupation" className="text-sm font-medium">Profissão</Label>
      <Input
        id="tenant-occupation"
        value={formData.occupation}
        onChange={(e) => onFieldChange("occupation", e.target.value)}
        placeholder="Ex: Engenheiro, Médico, etc."
        disabled={!isEditing}
        className="h-11 sm:h-10 text-sm mobile-input"
      />
    </div>
  );
  const campoStatus = (
    <div className="space-y-2">
      <Label htmlFor="tenant-status" className="text-sm font-medium">Status *</Label>
      <Select
        value={formData.status}
        onValueChange={(value) => onStatusChange(value)}
        disabled={!isEditing}
      >
        <SelectTrigger id="tenant-status" className="h-11 sm:h-10">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="active">Disponível</SelectItem>
          <SelectItem value="rented">Locatário</SelectItem>
          <SelectItem value="inactive">Inativo</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
  const campoEmail = (
    <div className="space-y-2">
      <Label htmlFor="tenant-email" className="text-sm font-medium">E-mail *</Label>
      <div className="relative">
        <Input
          id="tenant-email"
          type="email"
          value={formData.email}
          onChange={(e) => onFieldChange("email", e.target.value)}
          placeholder="email@exemplo.com"
          required
          disabled={!isEditing}
          className={`h-11 sm:h-10 text-sm mobile-input ${emailError ? "border-red-500" : ""}`}
        />
        {checkingEmail && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
        )}
      </div>
      {emailError && (
        <p className="text-sm text-red-600 font-medium">{emailError}</p>
      )}
    </div>
  );
  const campoEstadoCivil = (
    <div className="space-y-2">
      <Label htmlFor="tenant-marital-status" className="text-sm font-medium">Estado Civil</Label>
      <Select
        value={formData.maritalStatus}
        onValueChange={(value) => onFieldChange("maritalStatus", value)}
        disabled={!isEditing}
      >
        <SelectTrigger id="tenant-marital-status" className="h-11 sm:h-10">
          <SelectValue placeholder="Selecione..." />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="solteiro">Solteiro(a)</SelectItem>
          <SelectItem value="casado">Casado(a)</SelectItem>
          <SelectItem value="divorciado">Divorciado(a)</SelectItem>
          <SelectItem value="viuvo">Viúvo(a)</SelectItem>
          <SelectItem value="uniao_estavel">União Estável</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
  const campoRenda = (
    <div className="space-y-2">
      <Label htmlFor="tenant-monthly-income" className="text-sm font-medium">Renda Mensal</Label>
      <Input
        id="tenant-monthly-income"
        type="text"
        value={formData.monthlyIncome}
        onChange={(e) => {
          const masked = applyMoneyMask(e.target.value);
          onFieldChange("monthlyIncome", masked);
        }}
        placeholder="R$ 0,00"
        disabled={!isEditing}
        className="h-11 sm:h-10 text-sm mobile-input"
      />
    </div>
  );
  const campoSexo = (
    <div className="space-y-2">
      <Label htmlFor="tenant-gender" className="text-sm font-medium">Sexo (usado no contrato)</Label>
      <Select
        value={formData.gender}
        onValueChange={(value) => onFieldChange("gender", value)}
        disabled={!isEditing}
      >
        <SelectTrigger id="tenant-gender" className="h-11 sm:h-10">
          <SelectValue placeholder="Selecione..." />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="M">Masculino</SelectItem>
          <SelectItem value="F">Feminino</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );

  // Layout do Cadu (07/dez/2026, issue #154): duas colunas ALINHADAS linha a
  // linha. Esquerda: Nome, CPF/CNPJ, RG, Telefone, Profissão. Direita:
  // Consulta de Crédito, (Status), E-mail, Estado Civil, Renda, Sexo.
  // Cada coluna é uma lista: o campo que não existe (RG com CNPJ, Status no
  // Novo Inquilino, Consulta sem permissão) sai da lista e os de baixo sobem.
  const esquerda: { chave: string; campo: React.ReactNode }[] = [
    { chave: "nome", campo: campoNome },
    { chave: "documento", campo: campoDocumento },
    ...(documentType === "cnpj" ? [] : [{ chave: "rg", campo: campoRg }]),
    { chave: "telefone", campo: campoTelefone },
    { chave: "profissao", campo: campoProfissao },
  ];
  const direita: { chave: string; campo: React.ReactNode }[] = [
    ...(showStatus ? [{ chave: "status", campo: campoStatus }] : []),
    { chave: "email", campo: campoEmail },
    { chave: "estadoCivil", campo: campoEstadoCivil },
    { chave: "renda", campo: campoRenda },
    { chave: "sexo", campo: campoSexo },
  ];

  // A Consulta de Crédito é a 1ª linha da direita quando aparece; os outros
  // campos da direita começam logo abaixo dela.
  const comCredito = !!(showCreditCheck && creditCheckSlot);
  const inicioDireita = comCredito ? 1 : 0;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-x-4 sm:gap-y-4">
        {/* Sempre o MESMO elemento (só some com "hidden"): é ele quem pergunta
            ao servidor se pode aparecer, e recriá-lo apagaria o resultado. */}
        {creditCheckSlot && (
          <div key="credito" className={comCredito ? `sm:col-start-2 ${LINHA_DA_GRADE[0]}` : "hidden"}>
            {creditCheckSlot}
          </div>
        )}
        {esquerda.map((item, i) => (
          <div key={item.chave} className={`sm:col-start-1 ${LINHA_DA_GRADE[i]}`}>
            {item.campo}
          </div>
        ))}
        {direita.map((item, i) => (
          // Alinhado por baixo: o campo da direita fica na altura da caixa de
          // digitação da esquerda (ex.: E-mail ao lado do número do CPF).
          <div key={item.chave} className={`sm:col-start-2 sm:self-end ${LINHA_DA_GRADE[i + inicioDireita]}`}>
            {item.campo}
          </div>
        ))}
      </div>
    </div>
  );
});

const AddressSection = memo(function AddressSection({
  formData,
  isEditing,
  loadingCep,
  onFieldChange,
  onCepChange,
}: {
  formData: FormState;
  isEditing: boolean;
  loadingCep: boolean;
  onFieldChange: (field: keyof FormState, value: string) => void;
  onCepChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="space-y-3 pt-2 border-t">
      <h3 className="text-sm font-semibold text-muted-foreground">Endereço</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="space-y-2">
          <Label htmlFor="tenant-cep" className="text-sm font-medium">CEP</Label>
          <div className="relative">
            <Input
              id="tenant-cep"
              value={formData.cep}
              onChange={onCepChange}
              placeholder="00000-000"
              disabled={!isEditing}
              className="h-11 sm:h-10 text-sm mobile-input"
            />
            {loadingCep && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
            )}
          </div>
        </div>

        <div className="space-y-2 sm:col-span-2 lg:col-span-3">
          <Label htmlFor="tenant-street" className="text-sm font-medium">Rua/Logradouro</Label>
          <Input
            id="tenant-street"
            value={formData.street}
            onChange={(e) => onFieldChange("street", e.target.value)}
            placeholder="Rua, avenida, etc."
            disabled={!isEditing}
            className="h-11 sm:h-10 text-sm mobile-input"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="tenant-number" className="text-sm font-medium">Número</Label>
          <Input
            id="tenant-number"
            value={formData.number}
            onChange={(e) => onFieldChange("number", e.target.value)}
            placeholder="123"
            disabled={!isEditing}
            className="h-11 sm:h-10 text-sm mobile-input"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="tenant-complement" className="text-sm font-medium">Complemento</Label>
          <Input
            id="tenant-complement"
            value={formData.complement}
            onChange={(e) => onFieldChange("complement", e.target.value)}
            placeholder="Apto, casa, etc."
            disabled={!isEditing}
            className="h-11 sm:h-10 text-sm mobile-input"
          />
        </div>

        <div className="space-y-2 lg:col-span-2">
          <Label htmlFor="tenant-neighborhood" className="text-sm font-medium">Bairro</Label>
          <Input
            id="tenant-neighborhood"
            value={formData.neighborhood}
            onChange={(e) => onFieldChange("neighborhood", e.target.value)}
            placeholder="Bairro"
            disabled={!isEditing}
            className="h-11 sm:h-10 text-sm mobile-input"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="tenant-city" className="text-sm font-medium">Cidade</Label>
          <Input
            id="tenant-city"
            value={formData.city}
            onChange={(e) => onFieldChange("city", e.target.value)}
            placeholder="Cidade"
            disabled={!isEditing}
            className="h-11 sm:h-10 text-sm mobile-input"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="tenant-state" className="text-sm font-medium">Estado</Label>
          <Input
            id="tenant-state"
            value={formData.state}
            onChange={(e) => onFieldChange("state", e.target.value.toUpperCase().slice(0, 2))}
            placeholder="UF"
            maxLength={2}
            disabled={!isEditing}
            className="h-11 sm:h-10 text-sm mobile-input uppercase"
          />
        </div>
      </div>
    </div>
  );
});

export const TenantFormDialog = memo(function TenantFormDialog({
  open,
  onOpenChange,
  tenant,
  onSave,
  isViewMode = false,
}: TenantFormDialogProps) {
  const [isEditing, setIsEditing] = useState(!isViewMode);
  const [documentType, setDocumentType] = useState<"cpf" | "cnpj">("cpf");
  const [loadingCep, setLoadingCep] = useState(false);
  const [formData, setFormData] = useState<FormState>(INITIAL_FORM_STATE);
  const [emailError, setEmailError] = useState<string>("");
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [creditCheckVisible, setCreditCheckVisible] = useState(false);
  // ⚠️ 06/out/2026 (#107): a checagem de e-mail repetido dizia ter "atraso de
  // 500ms", mas o cancelamento do timer era devolvido por um handler (onde
  // não faz nada) -- cada letra digitada disparava uma consulta. A primeira
  // resposta liberava o botão Salvar com a consulta do e-mail final ainda
  // rodando, e a resposta de um e-mail pela metade podia chegar por último e
  // mostrar/esconder o aviso errado. Agora: um timer só (o anterior é
  // cancelado) e um número de checagem -- só a resposta da ÚLTIMA vale.
  const emailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emailCheckSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (emailTimerRef.current) clearTimeout(emailTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    setIsEditing(!isViewMode);
    setEmailError(""); // ✅ Limpar erro de email ao abrir dialog
    if (emailTimerRef.current) clearTimeout(emailTimerRef.current);
    emailCheckSeqRef.current++;
    setCheckingEmail(false);

    if (tenant) {
      const rawDocType = tenant.document_type || tenant.documentType;
      const docType: "cpf" | "cnpj" = (rawDocType === "cnpj") ? "cnpj" : "cpf";
      
      setFormData({
        name: tenant.name || "",
        email: tenant.email || "",
        phone: tenant.phone || "",
        document: tenant.document || "",
        cpf: tenant.cpf || (docType === "cpf" ? tenant.document : "") || "",
        cnpj: tenant.cnpj || (docType === "cnpj" ? tenant.document : "") || "",
        rg: tenant.rg || "",
        occupation: tenant.occupation || "",
        maritalStatus: tenant.marital_status || tenant.maritalStatus || "",
        gender: tenant.gender || "",
        monthlyIncome: tenant.monthly_income 
          ? formatMoneyForDisplay(tenant.monthly_income)
          : (tenant.monthlyIncome 
              ? formatMoneyForDisplay(tenant.monthlyIncome)
              : ""),
        cep: tenant.cep || "",
        street: tenant.street || "",
        number: tenant.number || "",
        complement: tenant.complement || "",
        neighborhood: tenant.neighborhood || "",
        city: tenant.city || "",
        state: tenant.state || "",
        status: tenant.status || "active",
      });
      setDocumentType(docType);
    } else {
      setFormData(INITIAL_FORM_STATE);
      setDocumentType("cpf");
    }
  }, [open, tenant, isViewMode]);

  const handleFieldChange = useCallback((field: keyof FormState, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    
    // ✅ Validação de email único
    if (field === "email") {
      setEmailError("");
      if (emailTimerRef.current) clearTimeout(emailTimerRef.current);
      const minhaChecagem = ++emailCheckSeqRef.current;
      
      // Limpar validação anterior
      if (value.trim() === "") {
        setCheckingEmail(false);
        return;
      }
      
      // Validar formato básico
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(value)) {
        setCheckingEmail(false);
        return;
      }
      
      // Verificar se email já existe (debounce de 500ms)
      setCheckingEmail(true);
      
      emailTimerRef.current = setTimeout(async () => {
        try {
          const { data: existingTenant, error: emailCheckError } = await supabase
            .from("tenants")
            .select("id, email")
            .eq("email", value)
            .maybeSingle();
          
          // Já foi digitado outro e-mail depois deste: resposta velha, descarta.
          if (minhaChecagem !== emailCheckSeqRef.current) return;

          if (emailCheckError) {
            console.error("❌ Erro ao verificar email:", emailCheckError);
            setCheckingEmail(false);
            return;
          }
          
          // Se encontrou outro inquilino com esse email (e não é o mesmo que está editando)
          if (existingTenant && existingTenant.id !== tenant?.id) {
            setEmailError("E-mail existente, informe outro e-mail");
          } else {
            setEmailError("");
          }
        } catch (error) {
          console.error("❌ Erro ao verificar email:", error);
        } finally {
          if (minhaChecagem === emailCheckSeqRef.current) setCheckingEmail(false);
        }
      }, 500);
    }
  }, [tenant?.id]);

  const handlePhoneChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = applyPhoneMask(e.target.value);
    setFormData(prev => ({ ...prev, phone: masked }));
  }, []);

  const handleCpfChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, "");
    
    // Limitar a 11 dígitos
    if (value.length > 11) {
      value = value.slice(0, 11);
    }
    
    // Formatar CPF: 000.000.000-00
    if (value.length >= 10) {
      value = value.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, "$1.$2.$3-$4");
    } else if (value.length >= 7) {
      value = value.replace(/(\d{3})(\d{3})(\d{0,3})/, "$1.$2.$3");
    } else if (value.length >= 4) {
      value = value.replace(/(\d{3})(\d{0,3})/, "$1.$2");
    }
    
    setFormData(prev => ({ ...prev, cpf: value, document: value }));
  }, []);

  const handleCnpjChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, "");
    
    // Limitar a 14 dígitos
    if (value.length > 14) {
      value = value.slice(0, 14);
    }
    
    // Formatar CNPJ: 00.000.000/0000-00
    if (value.length >= 13) {
      value = value.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, "$1.$2.$3/$4-$5");
    } else if (value.length >= 9) {
      value = value.replace(/(\d{2})(\d{3})(\d{3})(\d{0,4})/, "$1.$2.$3/$4");
    } else if (value.length >= 6) {
      value = value.replace(/(\d{2})(\d{3})(\d{0,3})/, "$1.$2.$3");
    } else if (value.length >= 3) {
      value = value.replace(/(\d{2})(\d{0,3})/, "$1.$2");
    }
    
    setFormData(prev => ({ ...prev, cnpj: value, document: value }));
  }, []);

  const handleRgChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, "");
    
    // Limitar a 9 dígitos
    if (value.length > 9) {
      value = value.slice(0, 9);
    }
    
    // Formatar RG: 00.000.000-0
    if (value.length >= 9) {
      value = value.replace(/(\d{2})(\d{3})(\d{3})(\d{0,1})/, "$1.$2.$3-$4");
    } else if (value.length >= 6) {
      value = value.replace(/(\d{2})(\d{3})(\d{0,3})/, "$1.$2.$3");
    } else if (value.length >= 3) {
      value = value.replace(/(\d{2})(\d{0,3})/, "$1.$2");
    }
    
    setFormData(prev => ({ ...prev, rg: value }));
  }, []);

  const handleCepChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = applyCepMask(e.target.value);
    setFormData(prev => ({ ...prev, cep: masked }));

    const cleanCep = masked.replace(/\D/g, "");
    if (cleanCep.length === 8) {
      setLoadingCep(true);
      try {
        const address = await fetchAddressByCEP(cleanCep);
        if (address && !address.erro) {
          setFormData(prev => ({
            ...prev,
            street: address.logradouro || "",
            neighborhood: address.bairro || "",
            city: address.localidade || "",
            state: address.uf || "",
          }));
        }
      } catch (error) {
        // Silently fail
      } finally {
        setLoadingCep(false);
      }
    }
  }, []);

  const handleStatusChange = useCallback((value: string) => {
    setFormData(prev => ({ ...prev, status: value as "active" | "rented" | "inactive" }));
  }, []);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();

    // ✅ BLOQUEAR ENVIO se houver erro de email
    if (emailError) {
      console.warn("⚠️ [TenantFormDialog] Bloqueando envio - email já existe");
      return;
    }

    // ⚠️ Adicionado em 17/set/2026 (issue #99, regra geral pedida pelo Cadu):
    // a checagem de e-mail duplicado roda com 500ms de atraso (debounce) e
    // ainda faz uma consulta no banco. Antes, o envio só era barrado quando a
    // checagem JÁ TINHA TERMINADO e achado duplicado (`emailError`) -- quem
    // digitasse o e-mail e clicasse em Salvar rápido passava direto, porque
    // nesse instante `emailError` ainda estava vazio (a resposta não tinha
    // chegado). Mesma regra do cadastro de Locais: não deixar incluir
    // enquanto não der pra confirmar que o item não é repetido.
    if (checkingEmail) {
      console.warn("⚠️ [TenantFormDialog] Bloqueando envio - checagem de e-mail em andamento");
      return;
    }

    console.log("\n🔥 ===== TenantFormDialog.handleSubmit =====");
    console.log("🔍 Modo:", tenant ? "EDITAR" : "CRIAR");

    // ✅ SIMPLIFICADO: SEMPRE enviar TODOS os campos (EDIÇÃO ou CRIAÇÃO)
    const newTenantData: any = {
      name: formData.name,
      email: formData.email,
      phone: formData.phone,
      cpf: formData.cpf,
      cnpj: formData.cnpj,
      rg: formData.rg,
      occupation: formData.occupation,
      marital_status: formData.maritalStatus,
      gender: formData.gender === "M" || formData.gender === "F" ? formData.gender : null,
      monthly_income: formData.monthlyIncome ? parseMoneyMaskToNumber(formData.monthlyIncome) : null,
      document_type: documentType,
      cep: formData.cep,
      street: formData.street,
      number: formData.number,
      complement: formData.complement,
      neighborhood: formData.neighborhood,
      city: formData.city,
      state: formData.state,
      status: formData.status,
    };

    console.log("📤 Dados que serão enviados:");
    console.log(JSON.stringify(newTenantData, null, 2));
    console.log("🔥 ===== FIM handleSubmit =====\n");

    try {
      const success = await onSave(newTenantData);
      if (success) {
        onOpenChange(false);
      }
    } catch (error: any) {
      // ✅ Tratar erro de email duplicado do backend
      if (error.message === "EMAIL_ALREADY_EXISTS") {
        setEmailError("E-mail existente, informe outro e-mail");
      }
    }
  }, [formData, documentType, onSave, onOpenChange, emailError, checkingEmail]);

  const handleEdit = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsEditing(true);
  }, []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] sm:max-h-[85vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="space-y-2 pb-3">
          <DialogTitle className="text-base sm:text-lg font-bold">
            {tenant && isViewMode && !isEditing
              ? "Visualização do Inquilino"
              : tenant && isEditing
              ? "Editar Inquilino"
              : "Novo Inquilino"}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">
            {tenant ? "Atualize as informações do inquilino" : "Preencha com os dados pessoais do novo inquilino"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <PersonalDataSection
            formData={formData}
            documentType={documentType}
            setDocumentType={setDocumentType}
            isEditing={isEditing}
            onFieldChange={handleFieldChange}
            onPhoneChange={handlePhoneChange}
            handleCpfChange={handleCpfChange}
            handleCnpjChange={handleCnpjChange}
            handleRgChange={handleRgChange}
            onStatusChange={handleStatusChange}
            showStatus={!!tenant}
            occupation={formData.occupation}
            maritalStatus={formData.maritalStatus}
            monthlyIncome={formData.monthlyIncome}
            emailError={emailError}
            checkingEmail={checkingEmail}
            showCreditCheck={creditCheckVisible}
            creditCheckSlot={
              // Inquilino salvo: consulta pelo cadastro. Novo Inquilino: pelo
              // CPF/CNPJ digitado, antes mesmo de salvar (issue #154).
              tenant?.id ? (
                <CreditCheckSection tenantId={tenant.id} onPermitidoChange={setCreditCheckVisible} />
              ) : (
                <CreditCheckSection
                  novoDocumento={{
                    tipo: documentType,
                    documento: documentType === "cnpj" ? formData.cnpj : formData.cpf,
                  }}
                  onPermitidoChange={setCreditCheckVisible}
                />
              )
            }
          />

          <AddressSection
            formData={formData}
            isEditing={isEditing}
            loadingCep={loadingCep}
            onFieldChange={handleFieldChange}
            onCepChange={handleCepChange}
          />

          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 pt-3 border-t">
            {isViewMode && !isEditing ? (
              <>
                <Button 
                  id="tenant-form-close"
                  type="button" 
                  variant="outline" 
                  onClick={() => onOpenChange(false)}
                  className="h-11 sm:h-10 touch-target"
                >
                  Fechar
                </Button>
                <Button 
                  id="tenant-form-edit"
                  type="button" 
                  onClick={handleEdit}
                  className="h-11 sm:h-10 touch-target"
                >
                  <Pencil className="h-4 w-4 mr-2" />
                  Editar
                </Button>
              </>
            ) : (
              <>
                <Button 
                  id="tenant-form-cancel"
                  type="button" 
                  variant="outline" 
                  onClick={() => onOpenChange(false)}
                  className="h-11 sm:h-10 touch-target"
                >
                  Cancelar
                </Button>
                <Button
                  id="tenant-form-submit"
                  type="submit"
                  disabled={checkingEmail}
                  className="h-11 sm:h-10 touch-target"
                >
                  {checkingEmail ? "Verificando..." : tenant ? "Atualizar" : "Criar"}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});