"use client";

import { useId } from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";

export type RadioCardOption<V extends string> = {
  value: V;
  label: string;
  description: string;
};

/**
 * Radio group rendered as cards (moderation mode). The selected card gets a
 * brand border; arrow keys move the selection (radix radio group).
 */
export function RadioCards<V extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: RadioCardOption<V>[];
  value: V;
  onChange: (value: V) => void;
  disabled?: boolean;
}) {
  const groupId = useId();
  return (
    <RadioGroup
      aria-labelledby={`${groupId}-label`}
      value={value}
      onValueChange={(v) => onChange(v as V)}
      disabled={disabled}
    >
      <span id={`${groupId}-label`} className="text-[13px] font-medium">
        {label}
      </span>
      {options.map((o) => {
        const id = `${groupId}-${o.value}`;
        return (
          <Label
            key={o.value}
            htmlFor={id}
            data-checked={o.value === value ? "" : undefined}
            className="border-border bg-card data-[checked]:border-primary has-[:focus-visible]:ring-ring ease-standard flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors duration-(--dur-fast) has-[:disabled]:cursor-default has-[:focus-visible]:ring-2"
          >
            <RadioGroupItem id={id} value={o.value} className="mt-0.5" />
            <span className="flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{o.label}</span>
              <span className="text-muted-foreground text-sm font-normal">
                {o.description}
              </span>
            </span>
          </Label>
        );
      })}
    </RadioGroup>
  );
}
