"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button, Input, toast } from "@/components/primitives";
import { createOrgAction } from "@/actions/org";
import { slugFormatError, suggestSlug } from "@/lib/suggest-slug";

type FieldErrors = { name?: string; slug?: string };

/**
 * Create-org form (ORG-AC-01). The slug follows the name until the user edits
 * it; the client only hints at the format (ORG-EC-03). Reserved, profanity,
 * "Slug taken" and name errors come back from the server as field errors.
 * On success the action redirects to /admin/<slug> (ORG-AC-02).
 */
export function CreateOrgForm() {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, startTransition] = useTransition();

  const formatHint = slug ? slugFormatError(slug) : null;

  function onNameChange(value: string) {
    setName(value);
    setErrors((e) => ({ ...e, name: undefined }));
    if (!slugEdited) setSlug(suggestSlug(value));
  }

  function onSlugChange(value: string) {
    setSlug(value);
    setSlugEdited(true);
    setErrors((e) => ({ ...e, slug: undefined }));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      // A successful call redirects and never returns here.
      const result = await createOrgAction({ name, slug });
      if (result.ok) return;
      const { code, message, fieldErrors } = result.error;
      if (fieldErrors) {
        setErrors({ name: fieldErrors.name, slug: fieldErrors.slug });
        return;
      }
      setErrors({});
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
        error={errors.name}
        disabled={pending}
        onChange={(e) => onNameChange(e.target.value)}
      />
      <Input
        label="Address"
        name="slug"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        value={slug}
        error={errors.slug ?? formatHint ?? undefined}
        hint={slug ? `Your board will live at /${slug}` : undefined}
        disabled={pending}
        onChange={(e) => onSlugChange(e.target.value)}
      />
      <Button type="submit" loading={pending} disabled={pending}>
        Create organization
      </Button>
    </form>
  );
}
