import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { mascaraValor, valorDoCampo, corDoValor } from "@/lib/campoValor";

/**
 * Campo de valor (R$) padrão do sistema — 10/dez/2026.
 * Ver regras em src/lib/campoValor.ts. Com `permiteNegativo`, aceita o "-" e
 * fica vermelho quando o valor é negativo; sem ele, o "-" é ignorado.
 * `onChange` devolve o TEXTO já com máscara (use `valorDoCampo` para o número).
 */
type CampoValorProps = Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (texto: string) => void;
  permiteNegativo?: boolean;
};

export const CampoValor = React.forwardRef<HTMLInputElement, CampoValorProps>(
  ({ value, onChange, permiteNegativo = false, className, placeholder, ...props }, ref) => (
    <Input
      ref={ref}
      type="text"
      inputMode={permiteNegativo ? "text" : "decimal"}
      data-permite-negativo={permiteNegativo ? "sim" : "nao"}
      value={value}
      onChange={(e) => onChange(mascaraValor(e.target.value, permiteNegativo))}
      placeholder={placeholder ?? (permiteNegativo ? "R$ 0,00 (use - para negativo)" : "R$ 0,00")}
      className={cn(className, corDoValor(valorDoCampo(value)))}
      {...props}
    />
  )
);
CampoValor.displayName = "CampoValor";
