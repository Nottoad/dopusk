import { expect, it } from "bun:test";
import { createTestDatabase } from "@dopusk/testing";
import { createSmtpSender } from "../src/smtp";
import { parseMail, startFakeSmtp } from "../testing/index";

it("sends the profile as a MIME attachment and preserves notification rows", async () => {
  const db = await createTestDatabase();
  const smtp = await startFakeSmtp();
  try {
    await db.ownerDb
      .insertInto("notification")
      .values({ event: "grant.active", channel: "email", dedupe_key: "fixture-email" })
      .execute();
    const before = await db.ownerDb.selectFrom("notification").selectAll().execute();
    const sender = createSmtpSender({
      from: "noreply@example.com",
      smtp: { host: "127.0.0.1", port: smtp.port, security: "none" },
    });
    const profile = "[Interface]\nPrivateKey = fixture-client-key\n";
    const message = {
      to: { address: "person@example.com" },
      subject: "VPN profile",
      text: "Import the attached profile.",
      html: "<p>Import the attached profile.</p>",
      messageId: "<profile-1@example.com>",
      headers: {},
      attachments: [
        {
          filename: "vpn.conf",
          contentType: "application/octet-stream",
          content: Buffer.from(profile),
        },
      ],
    };

    await sender.send(message, new AbortController().signal);

    expect(smtp.mails).toHaveLength(1);
    const mail = parseMail(smtp.mails[0]?.data ?? "");
    expect(mail.parts.find((part) => part.contentType === "application/octet-stream")?.text).toBe(
      profile,
    );
    expect(mail.parts.find((part) => part.contentType === "text/plain")?.text).not.toContain(
      profile,
    );
    expect(mail.parts.find((part) => part.contentType === "text/html")?.text).not.toContain(
      profile,
    );
    expect(await db.ownerDb.selectFrom("notification").selectAll().execute()).toEqual(before);
  } finally {
    await smtp.stop();
    await db.stop();
  }
}, 120_000);
