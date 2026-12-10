import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { consoleTransport } from "@/server/adapters/email/console";
import { fileTransport } from "@/server/adapters/email/file";
import { latestEmailTo, readOutbox } from "@/server/adapters/email/outbox";
import { resendTransport } from "@/server/adapters/email/resend";

const send = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const email = {
  to: "a@x.com",
  subject: "Sign in",
  html: "<a href='https://link'>link</a>",
  text: "https://link",
};

afterEach(() => {
  vi.restoreAllMocks();
  send.mockReset();
});

describe("email adapter", () => {
  it("AUTH-AC-10: console transport logs the email and sends nothing", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    await consoleTransport.send(email);
    expect(log.mock.calls.flat().join(" ")).toContain("https://link");
  });

  it("AUTH-AC-10: file transport writes the email to the outbox", async () => {
    const dir = await mkdtemp(join(tmpdir(), "outbox-"));
    await fileTransport(dir).send(email);
    expect(await latestEmailTo(dir, "a@x.com")).toMatchObject({
      subject: "Sign in",
    });
  });

  it("file transport creates a missing dir; outbox reads oldest first", async () => {
    const dir = join(await mkdtemp(join(tmpdir(), "outbox-")), "nested");
    expect(await readOutbox(dir)).toEqual([]);
    const t = fileTransport(dir);
    await t.send({ ...email, subject: "one" });
    await t.send({ ...email, subject: "two" });
    expect((await readOutbox(dir)).map((e) => e.subject)).toEqual([
      "one",
      "two",
    ]);
    expect(await latestEmailTo(dir, "nobody@x.com")).toBeNull();
  });

  it("file outbox keeps write order for emails written in the same millisecond", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    const dir = await mkdtemp(join(tmpdir(), "outbox-"));
    const t = fileTransport(dir);
    for (let i = 0; i < 30; i++) await t.send({ ...email, subject: `m${i}` });
    const subjects = (await readOutbox(dir)).map((e) => e.subject);
    expect(subjects).toEqual(Array.from({ length: 30 }, (_, i) => `m${i}`));
    expect((await latestEmailTo(dir, "a@x.com"))?.subject).toBe("m29");
  });

  it("resend transport calls the Resend client with from/to/subject/html/text", async () => {
    send.mockResolvedValue({ data: { id: "1" }, error: null });
    await resendTransport("key").send(email);
    expect(send).toHaveBeenCalledWith({
      from: "Launchpad <noreply@example.com>",
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
  });

  it("resend transport throws on error", async () => {
    send.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(resendTransport("key").send(email)).rejects.toThrow("boom");
  });
});
