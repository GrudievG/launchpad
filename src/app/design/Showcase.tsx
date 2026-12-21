"use client";

import { useState, type ReactNode } from "react";
import {
  Alert,
  Avatar,
  Button,
  ButtonLink,
  Card,
  Checkbox,
  Field,
  Markdown,
  SegmentedControl,
  Select,
  Skeleton,
  StatusBadge,
  Tooltip,
  VoteButton,
  toast,
  type BadgeStatus,
  type VoteButtonProps,
} from "@/components/primitives";

const TITLE = "Dark mode for the dashboard";
// Simulated server round trip for the failing-vote demo (not a motion value).
const FAKE_LATENCY_MS = 500;

type Size = VoteButtonProps["size"];

/** A vote button with local optimistic state, optionally failing. */
function LiveVote({
  size,
  initialCount,
  initialVoted = false,
  fails = false,
  testId,
}: {
  size: Size;
  initialCount: number;
  initialVoted?: boolean;
  fails?: boolean;
  testId?: string;
}) {
  const [voted, setVoted] = useState(initialVoted);
  const [count, setCount] = useState(initialCount);
  const [error, setError] = useState(false);

  function toggle() {
    const next = !voted;
    setError(false);
    setVoted(next);
    setCount((c) => c + (next ? 1 : -1));
    if (!fails) return;
    setTimeout(() => {
      setVoted(!next);
      setCount((c) => c + (next ? -1 : 1));
      setError(true);
      toast.error("Couldn't save your vote", "We put it back as it was.");
    }, FAKE_LATENCY_MS);
  }

  return (
    <span data-testid={testId} className="inline-flex">
      <VoteButton
        title={TITLE}
        size={size}
        count={count}
        voted={voted}
        error={error}
        onToggle={toggle}
      />
    </span>
  );
}

type VoteState = {
  id: string;
  name: string;
  note: string;
  render: (size: Size, testId: string) => ReactNode;
};

const noop = () => {};

const voteStates: VoteState[] = [
  {
    id: "default",
    name: "Default",
    note: "Not voted",
    render: (size, testId) => (
      <LiveVote size={size} initialCount={41} testId={testId} />
    ),
  },
  {
    id: "hover",
    name: "Hover",
    note: "brand-soft background (forced)",
    render: (size, testId) => (
      <span data-testid={testId} className="inline-flex">
        <VoteButton
          title={TITLE}
          size={size}
          count={41}
          voted={false}
          onToggle={noop}
          forceState="hover"
        />
      </span>
    ),
  },
  {
    id: "focus",
    name: "Focus",
    note: "Visible ring (forced)",
    render: (size, testId) => (
      <span data-testid={testId} className="inline-flex">
        <VoteButton
          title={TITLE}
          size={size}
          count={41}
          voted={false}
          onToggle={noop}
          forceState="focus"
        />
      </span>
    ),
  },
  {
    id: "voted",
    name: "Voted",
    note: "aria-pressed=true; click to unvote",
    render: (size, testId) => (
      <LiveVote size={size} initialCount={42} initialVoted testId={testId} />
    ),
  },
  {
    id: "signed-out",
    name: "Signed out",
    note: "Looks default; click goes to sign-in",
    render: (size, testId) => (
      <span data-testid={testId} className="inline-flex">
        <VoteButton
          title={TITLE}
          size={size}
          count={41}
          voted={false}
          onToggle={noop}
        />
      </span>
    ),
  },
  {
    id: "closed",
    name: "Closed / Shipped / merged",
    note: "Lock; “Voting is closed for this idea”",
    render: (size, testId) => (
      <span data-testid={testId} className="inline-flex">
        <VoteButton
          title={TITLE}
          size={size}
          count={41}
          voted={false}
          locked
          disabledReason="Voting is closed for this idea"
          onToggle={noop}
        />
      </span>
    ),
  },
  {
    id: "voted-closed",
    name: "Voted, voting closed",
    note: "Own vote kept (VOTE-EC-04): dimmed fill + lock",
    render: (size, testId) => (
      <span data-testid={testId} className="inline-flex">
        <VoteButton
          title={TITLE}
          size={size}
          count={42}
          voted
          locked
          disabledReason="Voting is closed for this idea"
          onToggle={noop}
        />
      </span>
    ),
  },
  {
    id: "banned",
    name: "Banned",
    note: "“You can't vote on this board”",
    render: (size, testId) => (
      <span data-testid={testId} className="inline-flex">
        <VoteButton
          title={TITLE}
          size={size}
          count={41}
          voted={false}
          disabledReason="You can't vote on this board"
          onToggle={noop}
        />
      </span>
    ),
  },
  {
    id: "awaiting",
    name: "Awaiting approval",
    note: "“Voting opens once approved”",
    render: (size, testId) => (
      <span data-testid={testId} className="inline-flex">
        <VoteButton
          title={TITLE}
          size={size}
          count={1}
          voted={false}
          disabledReason="Voting opens once approved"
          onToggle={noop}
        />
      </span>
    ),
  },
  {
    id: "error",
    name: "Error",
    note: "Click: optimistic, then revert + shake + toast",
    render: (size, testId) => (
      <LiveVote size={size} initialCount={41} fails testId={testId} />
    ),
  },
  {
    id: "count-9-10",
    name: "Count 9 → 10",
    note: "Click: the count rolls to two digits",
    render: (size, testId) => (
      <LiveVote size={size} initialCount={9} testId={testId} />
    ),
  },
];

const statuses: BadgeStatus[] = [
  "open",
  "under_review",
  "planned",
  "in_progress",
  "shipped",
  "closed",
  "merged",
  "awaiting",
  "hidden",
  "official",
];

const markdownSample = `Our team works **late** and the white dashboard is hard on the eyes.

- A system-aware theme
- A manual toggle in the header

See [the docs](https://example.com/docs) or \`prefers-color-scheme\`.

<script>alert("stripped")</script>`;

function Section({
  title,
  id,
  children,
}: {
  title: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      data-testid={`section-${id}`}
      className="flex flex-col gap-4 border-t pt-8"
    >
      <h2 id={`${id}-heading`} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function MotionDemo() {
  const [failNext, setFailNext] = useState(false);
  const [voted, setVoted] = useState(false);
  const [count, setCount] = useState(41);
  const [error, setError] = useState(false);

  function toggle() {
    const next = !voted;
    setError(false);
    setVoted(next);
    setCount((c) => c + (next ? 1 : -1));
    if (!failNext) return;
    setTimeout(() => {
      setVoted(!next);
      setCount((c) => c + (next ? -1 : 1));
      setError(true);
      toast.error("Couldn't save your vote", "We put it back as it was.");
    }, FAKE_LATENCY_MS);
  }

  return (
    <div data-testid="motion-demo" className="flex items-center gap-6">
      <VoteButton
        title={TITLE}
        size="lg"
        count={count}
        voted={voted}
        error={error}
        onToggle={toggle}
      />
      <Checkbox
        label="Fail the next vote"
        checked={failNext}
        onCheckedChange={setFailNext}
      />
    </div>
  );
}

/** Loading = disabled + aria-busy + spinner + "…ing" label, same width. */
function LoadingDemo() {
  const [loading, setLoading] = useState(true);
  return (
    <div className="flex flex-col gap-3">
      <div
        data-testid="loading-buttons"
        className="flex flex-wrap items-center gap-3"
      >
        <Button loading={loading} loadingLabel="Posting…">
          Post idea
        </Button>
        <Button
          variant="destructive"
          loading={loading}
          loadingLabel="Deleting…"
        >
          Delete
        </Button>
        <Button variant="secondary" loading={loading}>
          Save
        </Button>
      </div>
      <Checkbox
        label="Loading"
        checked={loading}
        onCheckedChange={setLoading}
      />
    </div>
  );
}

function FieldDemo() {
  const [title, setTitle] = useState(TITLE);
  const [details, setDetails] = useState(
    "Our team works late and the white dashboard is hard on the eyes.",
  );
  const [short, setShort] = useState("UI");
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex flex-col gap-4">
        <Field
          as="input"
          label="Title"
          name="title"
          max={120}
          value={title}
          onChange={setTitle}
        />
        <Field
          as="textarea"
          label="Details"
          name="body"
          max={5000}
          help="Markdown supported · optional"
          value={details}
          onChange={setDetails}
        />
      </div>
      <div className="flex flex-col gap-4">
        <Field
          as="input"
          label="Title"
          name="title-error"
          max={120}
          error="Use at least 3 characters."
          value={short}
          onChange={setShort}
        />
        <Field
          as="input"
          label="Your name on the board"
          name="name"
          placeholder="e.g. Maya Chen"
          help="Shown on your ideas and comments in every board — never your email."
          value=""
          onChange={noop}
        />
      </div>
    </div>
  );
}

export function Showcase() {
  const [sort, setSort] = useState<"top" | "new">("top");
  const [status, setStatus] = useState("default");
  const [official, setOfficial] = useState(false);

  return (
    <main className="mx-auto flex w-full max-w-[960px] flex-col gap-10 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-[34px] font-semibold tracking-tight">
          Primitives
        </h1>
        <p className="text-muted-foreground">
          Every primitive in every state (DESIGN.md §6–7). Not available in
          production.
        </p>
      </header>

      <Section title="Vote button" id="vote">
        <p className="text-muted-foreground text-sm">
          48×56 on lists (md), 56×64 on the post page (lg).
        </p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-5">
          {voteStates.map((s) => (
            <div
              key={s.id}
              data-testid={`vote-state-${s.id}`}
              className="flex flex-col items-center gap-3 p-2 text-center"
            >
              <div className="flex items-end gap-3">
                {s.render("md", `vote-${s.id}-md`)}
                {s.render("lg", `vote-${s.id}-lg`)}
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">{s.name}</span>
                <span className="text-muted-foreground text-xs">{s.note}</span>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Vote motion" id="motion">
        <MotionDemo />
      </Section>

      <Section title="Buttons" id="buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Post idea</Button>
          <Button variant="secondary">Cancel</Button>
          <Button variant="outline">Load more</Button>
          <ButtonLink variant="outline" href="/design#buttons">
            Show all except Closed (link)
          </ButtonLink>
          <Button variant="inverse">Continue</Button>
          <Button variant="ghost">Edit</Button>
          <Button variant="outline-destructive">Delete</Button>
          <Button variant="destructive">Delete</Button>
          <Button disabled>Post idea</Button>
          <Button size="sm">Comment</Button>
        </div>
        <LoadingDemo />
      </Section>

      <Section title="Status badges" id="badges">
        <div className="flex flex-wrap gap-2">
          {statuses.map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
        </div>
      </Section>

      <Section title="Fields" id="fields">
        <FieldDemo />
      </Section>

      <Section title="Alerts" id="alerts">
        <div className="flex flex-col gap-3">
          <Alert tone="warning">
            You&apos;re posting too fast. Your draft is saved — try again in a
            few minutes.
          </Alert>
          <Alert tone="error">
            You can&apos;t post on the Acme board. Your draft stays in this
            browser.
          </Alert>
          <Alert tone="info">
            Welcome back — posting your saved idea “{TITLE}”…
          </Alert>
          <Alert tone="warning" title="Awaiting approval">
            Only you and the Acme team can see this post. Voting and comments
            open once it&apos;s approved.
          </Alert>
        </div>
      </Section>

      <Section title="Controls" id="controls">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <SegmentedControl
            label="Sort"
            options={[
              { value: "top", label: "Top" },
              { value: "new", label: "New" },
            ]}
            value={sort}
            onChange={setSort}
          />
          <Select
            label="Status"
            value={status}
            onChange={setStatus}
            options={[
              { value: "default", label: "All except Closed" },
              { value: "all", label: "All statuses" },
              { value: "open", label: "Open" },
              { value: "planned", label: "Planned" },
              { value: "shipped", label: "Shipped" },
            ]}
          />
        </div>
        <Checkbox
          label="Post as official reply (pinned)"
          checked={official}
          onCheckedChange={setOfficial}
        />
        <div className="flex gap-3">
          <Tooltip content="Voting is closed for this idea">
            <Button variant="secondary">Hover or focus me</Button>
          </Tooltip>
        </div>
      </Section>

      <Section title="Avatars" id="avatars">
        <div className="flex items-center gap-3">
          <Avatar name="Maya Chen" size="sm" />
          <Avatar name="Maya Chen" />
          <Avatar name="Gleb" size="lg" />
          <Avatar name="Acme team" tone="inverse" />
        </div>
      </Section>

      <Section title="Skeleton" id="skeleton">
        <div className="flex flex-col gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-4">
              <Skeleton shape="block" width="3rem" height="3.5rem" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton width="40%" height="1rem" />
                <Skeleton width="85%" height="0.875rem" />
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Markdown" id="markdown">
        <Card>
          <Markdown source={markdownSample} />
        </Card>
      </Section>

      <Section title="Toasts" id="toasts">
        <div className="flex flex-wrap gap-3">
          <Button
            variant="secondary"
            onClick={() =>
              toast.error(
                "Couldn't save your vote",
                "We put it back as it was.",
              )
            }
          >
            Error toast
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast.warning(
                "Too many votes, slow down",
                "Wait a minute and try again.",
              )
            }
          >
            Warning toast
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.success("Organization name saved")}
          >
            Success toast
          </Button>
        </div>
      </Section>
    </main>
  );
}
