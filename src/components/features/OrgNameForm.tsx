"use client";

import { useState, useTransition, type FormEvent } from "react";
import { renameOrgAction } from "@/actions/org";
import { Button, Input, toast } from "@/components/primitives";

/**
 * ORG-AC-10: Admin/Owner edit the org name. There is no slug or logo field
 * (ORG-AC-07). The server trims and checks 1–80 chars; its `name` error shows
 * under the input, anything else as a toast.
 */
export function OrgNameForm({
  orgSlug,
  initialName,
}: {
  orgSlug: string;
  initialName: string;
}) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await renameOrgAction({ orgSlug, name });
      if (result.ok) {
        setName(result.data.name);
        setError(undefined);
        toast.success("Organization name saved");
        return;
      }
      const { code, message, fieldErrors } = result.error;
      if (code === "invalid" && fieldErrors?.name) {
        setError(fieldErrors.name);
        return;
      }
      setError(undefined);
      toast.error(
        code === "forbidden" || code === "rate_limited"
          ? message
          : "Something went wrong. Please try again.",
      );
    });
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-3">
      <Input
        label="Organization name"
        name="name"
        autoComplete="organization"
        required
        maxLength={80}
        value={name}
        error={error}
        disabled={pending}
        onChange={(e) => {
          setName(e.target.value);
          setError(undefined);
        }}
      />
      <Button type="submit" loading={pending} disabled={pending}>
        Save
      </Button>
    </form>
  );
}
