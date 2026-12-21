"use client";

import {
  useId,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Input as UiInput } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea as UiTextarea } from "@/components/ui/textarea";

type Shared = {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  /** Shows a mono counter "n / max" on the help row. */
  max?: number;
  help?: string;
  error?: string;
};

type InputRest = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "className" | "value" | "onChange" | "name" | "maxLength"
>;
type TextareaRest = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "className" | "value" | "onChange" | "name" | "maxLength"
>;

export type FieldProps = Shared &
  (({ as: "input" } & InputRest) | ({ as: "textarea" } & TextareaRest));

const n = (v: number) => v.toLocaleString("en-US");

const controlClass =
  "bg-card border-input rounded-md px-3 text-[15px] md:text-[15px] aria-invalid:border-destructive";

/**
 * Label above (13/500), help row below with the message left and the counter
 * right (DESIGN.md §7). Errors replace the help text, set aria-invalid and are
 * the control's description.
 */
export function Field(props: FieldProps) {
  const { label, name, value, onChange, max, help, error, id, as, ...rest } =
    props;
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const errorId = `${controlId}-error`;
  const helpId = `${controlId}-help`;
  const describedBy = error ? errorId : help ? helpId : undefined;
  const a11y = {
    id: controlId,
    name,
    value,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  } as const;

  let control;
  if (as === "textarea") {
    control = (
      <UiTextarea
        {...(rest as TextareaRest)}
        {...a11y}
        className={`${controlClass} min-h-20 py-2.5`}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  } else {
    control = (
      <UiInput
        {...(rest as InputRest)}
        {...a11y}
        className={`${controlClass} h-10`}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  const showRow = error || help || max !== undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={controlId} className="text-[13px] font-medium">
        {label}
      </Label>
      {control}
      {showRow ? (
        <div className="flex items-start justify-between gap-3 text-xs">
          {error ? (
            <p id={errorId} className="text-destructive">
              {error}
            </p>
          ) : help ? (
            <p id={helpId} className="text-muted-foreground">
              {help}
            </p>
          ) : (
            <span />
          )}
          {max !== undefined ? (
            <span className="text-muted-foreground shrink-0 font-mono tabular-nums">
              {n(value.length)} / {n(max)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
