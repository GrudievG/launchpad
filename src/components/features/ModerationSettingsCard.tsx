"use client";

import { useState, useTransition, type FormEvent } from "react";
import { updateModerationSettingsAction } from "@/actions/moderation";
import {
  Alert,
  Button,
  RadioCards,
  toast,
  type RadioCardOption,
} from "@/components/primitives";
import { ChipInput } from "./ChipInput";

type Mode = "auto" | "off";

const MAX_WORDS = 200;
const MAX_WORD_LENGTH = 40;

const MODES: RadioCardOption<Mode>[] = [
  {
    value: "auto",
    label: "Automatic (recommended)",
    description:
      "Publish clean posts and comments instantly. Hold anything flagged by the classifier, your blocklist, or links from accounts younger than 24 hours.",
  },
  {
    value: "off",
    label: "Off",
    description:
      "Publish everything without checks. Length limits and rate limits still apply.",
  },
];

const INTRO =
  "Checks run before anything appears on your public board. Held content waits for an Admin; nothing is deleted automatically.";

/**
 * MOD-AC-08/11: Admin/Owner edit the mode and blocklist; members see the same
 * values read-only and get no form. Only Automatic and Off are offered
 * (MOD-AC-11). Switching modes never republishes held content (MOD-EC-04).
 */
export function ModerationSettingsCard({
  orgSlug,
  editable,
  mode: savedMode,
  blocklist: savedBlocklist,
}: {
  orgSlug: string;
  editable: boolean;
  mode: Mode;
  blocklist: string[];
}) {
  if (!editable)
    return (
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground text-sm">{INTRO}</p>
        <dl className="flex flex-col gap-3 text-sm">
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Mode</dt>
            <dd>{MODES.find((m) => m.value === savedMode)?.label}</dd>
          </div>
        </dl>
        <ChipInput
          label="Blocked words"
          values={savedBlocklist}
          onChange={() => {}}
          help="Whole-word, case-insensitive. A match holds the content for review. Not used when moderation is Off."
          maxItems={MAX_WORDS}
          maxLength={MAX_WORD_LENGTH}
          readOnly
        />
      </div>
    );

  return (
    <Editor
      orgSlug={orgSlug}
      savedMode={savedMode}
      savedBlocklist={savedBlocklist}
    />
  );
}

function Editor({
  orgSlug,
  savedMode,
  savedBlocklist,
}: {
  orgSlug: string;
  savedMode: Mode;
  savedBlocklist: string[];
}) {
  const [saved, setSaved] = useState({
    mode: savedMode,
    blocklist: savedBlocklist,
  });
  const [mode, setMode] = useState<Mode>(savedMode);
  const [blocklist, setBlocklist] = useState(savedBlocklist);
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();

  const dirty =
    mode !== saved.mode ||
    blocklist.length !== saved.blocklist.length ||
    blocklist.some((w, i) => w !== saved.blocklist[i]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateModerationSettingsAction({
        orgSlug,
        mode,
        blocklist,
      });
      if (result.ok) {
        setSaved(result.data);
        setMode(result.data.mode);
        setBlocklist(result.data.blocklist);
        setError(undefined);
        toast.success("Moderation settings saved");
        return;
      }
      const { code, message, fieldErrors } = result.error;
      if (code === "invalid") {
        // Keys are "mode", "blocklist" or "blocklist.<index>": show the first.
        setError(Object.values(fieldErrors ?? {})[0] ?? "Check the settings.");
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
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <p className="text-muted-foreground text-sm">{INTRO}</p>
      <RadioCards
        label="Mode"
        options={MODES}
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(undefined);
        }}
        disabled={pending}
      />
      <Alert tone="info">
        Switching modes doesn’t publish content that is already waiting. Held
        content stays held until an Admin reviews it.
      </Alert>
      <ChipInput
        label="Blocked words"
        values={blocklist}
        onChange={(w) => {
          setBlocklist(w);
          setError(undefined);
        }}
        help="Whole-word, case-insensitive. A match holds the content for review. Not used when moderation is Off."
        maxItems={MAX_WORDS}
        maxLength={MAX_WORD_LENGTH}
        disabled={pending}
      />
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div className="border-border flex justify-end gap-2 border-t pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={pending || !dirty}
          onClick={() => {
            setMode(saved.mode);
            setBlocklist(saved.blocklist);
            setError(undefined);
          }}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          loading={pending}
          loadingLabel="Saving…"
          disabled={pending || !dirty}
        >
          Save moderation settings
        </Button>
      </div>
    </form>
  );
}
