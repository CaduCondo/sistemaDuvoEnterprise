import { memo, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { CampoValor } from "@/components/ui/campo-valor";
import { Textarea } from "@/components/ui/textarea";

interface PaymentFormFieldsProps {
  formData: {
    payment_date: string;
    payment_method: string;
    payment_time: string;
    amount_to_pay: string;
    notes: string;
  };
  paymentHour: string;
  paymentMinute: string;
  paymentSecond: string;
  installmentInfo: string;
  isReadOnly: boolean;
  onFormDataChange: (data: any) => void;
  onPaymentHourChange: (value: string) => void;
  onPaymentMinuteChange: (value: string) => void;
  onPaymentSecondChange: (value: string) => void;
  /** Não é mais usado aqui (o campo usa CampoValor); mantido por compatibilidade. */
  formatCurrency?: (value: string) => string;
  isTerminationPayment?: boolean;
  // Na tela de rescisao o campo "Parcela" (sempre 1/1) nao informa nada, entao
  // o combo "Forma de Pagamento" ocupa esse espaco. Ver ManagePaymentForm.
  paymentMethodSlot?: ReactNode;
}

export const PaymentFormFields = memo(function PaymentFormFields({
  formData,
  paymentHour,
  paymentMinute,
  paymentSecond,
  installmentInfo,
  isReadOnly,
  onFormDataChange,
  onPaymentHourChange,
  onPaymentMinuteChange,
  onPaymentSecondChange,
  isTerminationPayment,
  paymentMethodSlot,
}: PaymentFormFieldsProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="payment_date">
            Data do Pagamento <span className="text-muted-foreground">*</span>
          </Label>
          <Input
            id="payment_date"
            type="date"
            value={formData.payment_date}
            onChange={(e) => onFormDataChange({ ...formData, payment_date: e.target.value })}
            required
            disabled={isReadOnly}
          />
        </div>

        {formData.payment_method === "pix" && (
          <div>
            <Label htmlFor="payment_time">Horário do Recebimento</Label>
            <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] gap-2 items-center">
              <Input
                id="payment_hour"
                type="text"
                inputMode="numeric"
                placeholder="HH"
                maxLength={2}
                value={paymentHour}
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, '');
                  if (value === '' || (parseInt(value) >= 0 && parseInt(value) <= 23)) {
                    onPaymentHourChange(value);
                  }
                }}
                disabled={isReadOnly}
              />
              <span className="text-2xl font-bold">:</span>
              <Input
                id="payment_minute"
                type="text"
                inputMode="numeric"
                placeholder="MM"
                maxLength={2}
                value={paymentMinute}
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, '');
                  if (value === '' || (parseInt(value) >= 0 && parseInt(value) <= 59)) {
                    onPaymentMinuteChange(value);
                  }
                }}
                disabled={isReadOnly}
              />
              <span className="text-2xl font-bold">:</span>
              <Input
                id="payment_second"
                type="text"
                inputMode="numeric"
                placeholder="SS"
                maxLength={2}
                value={paymentSecond}
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, '');
                  if (value === '' || (parseInt(value) >= 0 && parseInt(value) <= 59)) {
                    onPaymentSecondChange(value);
                  }
                }}
                disabled={isReadOnly}
              />
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="amount_to_pay">
            Valor a Pagar <span className="text-muted-foreground">*</span>
          </Label>
          {/* Campo de valor padrão (10/dez/2026): na rescisão aceita "-"
              (a imobiliária devolve dinheiro) e fica vermelho quando
              negativo; no aluguel comum o "-" é ignorado. */}
          <CampoValor
            id="amount_to_pay"
            value={formData.amount_to_pay}
            onChange={(texto) => onFormDataChange({ ...formData, amount_to_pay: texto })}
            permiteNegativo={!!isTerminationPayment}
            required
            disabled={isReadOnly}
          />
        </div>

        {/* O campo "Parcela" saiu de TODAS as telas (27/ago/2026): era um
            campo desabilitado, que so repetia a parcela ja mostrada no
            subtitulo. O combo "Forma de Pagamento" ocupa o lugar dele. */}
        {paymentMethodSlot}
      </div>

      <div>
        <Label htmlFor="notes">Observações</Label>
        <Textarea
          id="notes"
          placeholder="Observações sobre o pagamento..."
          value={formData.notes}
          onChange={(e) => onFormDataChange({ ...formData, notes: e.target.value })}
          rows={2}
          disabled={isReadOnly}
          className="resize-none"
        />
      </div>
    </div>
  );
});