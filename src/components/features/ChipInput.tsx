"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/primitives";
import { addChip, removeChip } from "./chip-input-state";

/**
 * Word list editor. Enter (or a comma) adds a chip, each chip's × is a real
 * button, and Backspace on an empty input removes the last chip. Limits show
 * as a counter; a refused word shows its message under the box.
 */
export function ChipInput({
  label,
  values,
  onChange,
  help,
  maxItems,
  maxLength,
  disabled,
  readOnly,
  placeholder = "Add a word or phrase, press Enter",
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  help: string;
  maxItems: number;
  maxLength: number;
  /** Disabled while saving: chips and × stay rendered so nothing shifts. */
  disabled?: boolean;
  /** Members: chips only, no × and no input. */
  readOnly?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | undefined>();

  function commit() {
    if (draft.trim() === "") return;
    const r = addChip(values, draft, { maxItems, maxLength });
    setError(r.error);
    if (r.error) return; // keep the text so it can be fixed
    setDraft("");
    if (r.values !== values) onChange(r.values);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault(); // Enter must not submit the surrounding form
      commit();
    } else if (e.key === "Backspace" && draft === "" && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  }

  const describedBy = error ? `${id}-error` : `${id}-help`;
  return (
    <div className="flex flex-col gap-1.5">
      {readOnly ? (
        <span id={`${id}-label`} className="text-[13px] font-medium">
          {label}
        </span>
      ) : (
        <label htmlFor={id} className="text-[13px] font-medium">
          {label}
        </label>
      )}
      <div
        role={readOnly ? "group" : undefined}
        aria-labelledby={readOnly ? `${id}-label` : undefined}
        className="border-input bg-card focus-within:ring-ring flex min-h-11 flex-wrap items-center gap-2 rounded-md border p-2 focus-within:ring-2"
      >
        {values.map((word) => (
          <span
            key={word}
            className="bg-muted inline-flex items-center gap-1 rounded-full py-1 pr-1.5 pl-3 text-sm"
          >
            {word}
            {readOnly ? null : (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setError(undefined);
                  onChange(removeChip(values, word));
                }}
                aria-label={`Remove ${word}`}
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex size-5 items-center justify-center rounded-full outline-none focus-visible:ring-2 disabled:opacity-50"
              >
                <Icon name="x" size={12} />
              </button>
            )}
          </span>
        ))}
        {readOnly ? null : (
          <input
            id={id}
            value={draft}
            disabled={disabled}
            placeholder={values.length === 0 ? placeholder : "Add another"}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            autoComplete="off"
            onChange={(e) => {
              setDraft(e.target.value);
              setError(undefined);
            }}
            onKeyDown={onKeyDown}
            className="placeholder:text-muted-foreground min-w-40 flex-1 bg-transparent px-1 text-[15px] outline-none"
          />
        )}
      </div>
      <div className="flex items-start justify-between gap-3 text-xs">
        {error ? (
          <p id={`${id}-error`} role="alert" className="text-destructive">
            {error}
          </p>
        ) : (
          <p id={`${id}-help`} className="text-muted-foreground">
            {help}
          </p>
        )}
        <span className="text-muted-foreground shrink-0 font-mono tabular-nums">
          {values.length} / {maxItems}
        </span>
      </div>
    </div>
  );
}
