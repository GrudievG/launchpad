"use client";

import { useId } from "react";
import { Checkbox as UiCheckbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export function Checkbox({
  label,
  name,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string;
  name?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <UiCheckbox
        id={id}
        name={name}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(c) => onCheckedChange(c === true)}
      />
      <Label htmlFor={id} className="text-sm font-normal">
        {label}
      </Label>
    </div>
  );
}
