"use client";

import { RadioGroup } from "radix-ui";

export type SegmentedOption<V extends string> = { value: V; label: string };

/**
 * Muted track; the selected segment is card + shadow-xs (DESIGN.md §7).
 * Radio-group semantics: one tab stop, arrow keys move the selection.
 */
export function SegmentedControl<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: SegmentedOption<V>[];
  value: V;
  onChange: (value: V) => void;
}) {
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value}
      onValueChange={(v) => onChange(v as V)}
      orientation="horizontal"
      className="bg-muted inline-flex h-10 items-center gap-0.5 rounded-md p-1"
    >
      {options.map((o) => (
        <RadioGroup.Item
          key={o.value}
          value={o.value}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring data-[state=checked]:bg-card data-[state=checked]:text-foreground ease-standard inline-flex h-8 items-center rounded-sm px-3 text-sm font-medium transition-colors duration-(--dur-fast) outline-none focus-visible:ring-2 data-[state=checked]:shadow-xs"
        >
          {o.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
