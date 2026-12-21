"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import {
  Select as UiSelect,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type SelectOption<V extends string> = { value: V; label: string };

/** Inline label + select, e.g. "Status [All except Closed]" on the board. */
export function Select<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: SelectOption<V>[];
  value: V;
  onChange: (value: V) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor={id} className="text-muted-foreground text-sm font-normal">
        {label}
      </Label>
      <UiSelect value={value} onValueChange={(v) => onChange(v as V)}>
        <SelectTrigger
          id={id}
          className="bg-card rounded-md px-3 text-sm data-[size=default]:h-10"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="end" className="shadow-sm">
          <SelectGroup>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </UiSelect>
    </div>
  );
}
