import { createServer, type Server, type Socket } from "node:net";

export interface ReceivedMail {
  readonly from: string;
  readonly recipients: readonly string[];
  readonly data: string;
  readonly authUser?: string;
  readonly authPassword?: string;
}

export interface FakeSmtpOptions {
  readonly auth?: { readonly user: string; readonly password: string };
  readonly authReply?: (command: string) => string;
  readonly rcptReply?: (recipient: string) => string;
}

export interface FakeSmtp {
  readonly port: number;
  readonly mails: ReceivedMail[];
  connections: number;
  stop: () => Promise<void>;
}

const b64 = (value: string) => Buffer.from(value, "base64").toString("utf8");

function handleConnection(socket: Socket, options: FakeSmtpOptions, state: FakeSmtp): void {
  let buffer = "";
  let mode: "command" | "data" | "auth-user" | "auth-password" = "command";
  let from = "";
  let recipients: string[] = [];
  let dataLines: string[] = [];
  let authUser: string | undefined;
  let authPassword: string | undefined;
  let pendingUser = "";

  const reply = (line: string) => socket.write(`${line}\r\n`);

  const finishAuth = (user: string, password: string) => {
    if (options.auth && user === options.auth.user && password === options.auth.password) {
      authUser = user;
      authPassword = password;
      reply("235 2.7.0 Authentication successful");
    } else {
      reply("535 5.7.8 Authentication credentials invalid");
    }
  };

  const onCommand = (line: string) => {
    const [verbRaw = "", ...rest] = line.split(" ");
    const verb = verbRaw.toUpperCase();
    switch (verb) {
      case "EHLO":
      case "HELO":
        socket.write(
          `250-localhost\r\n250-8BITMIME\r\n${options.auth ? "250 AUTH PLAIN LOGIN" : "250 SMTPUTF8"}\r\n`,
        );
        return;
      case "AUTH": {
        if (!options.auth) return reply("502 5.5.1 Authentication not enabled");
        if (options.authReply) return reply(options.authReply(line));
        if ((rest[0] ?? "").toUpperCase() === "PLAIN" && rest[1]) {
          const [, user = "", password = ""] = b64(rest[1]).split("\0");
          return finishAuth(user, password);
        }
        mode = "auth-user";
        return reply("334 VXNlcm5hbWU6");
      }
      case "MAIL":
        from = line.slice(line.indexOf(":") + 1).trim();
        recipients = [];
        return reply("250 2.1.0 Ok");
      case "RCPT":
        recipients.push(line.slice(line.indexOf(":") + 1).trim());
        if (options.rcptReply) return reply(options.rcptReply(recipients.at(-1) ?? ""));
        return reply("250 2.1.5 Ok");
      case "DATA":
        mode = "data";
        dataLines = [];
        return reply("354 End data with <CR><LF>.<CR><LF>");
      case "RSET":
      case "NOOP":
        return reply("250 2.0.0 Ok");
      case "QUIT":
        reply("221 2.0.0 Bye");
        socket.end();
        return;
      default:
        return reply("502 5.5.2 Command not recognized");
    }
  };

  const onLine = (line: string) => {
    if (mode === "data") {
      if (line === ".") {
        state.mails.push({
          from,
          recipients,
          data: dataLines.join("\r\n"),
          ...(authUser !== undefined ? { authUser } : {}),
          ...(authPassword !== undefined ? { authPassword } : {}),
        });
        mode = "command";
        return reply("250 2.0.0 Ok: queued");
      }
      dataLines.push(line.startsWith("..") ? line.slice(1) : line);
      return;
    }
    if (mode === "auth-user") {
      pendingUser = b64(line);
      mode = "auth-password";
      return reply("334 UGFzc3dvcmQ6");
    }
    if (mode === "auth-password") {
      mode = "command";
      return finishAuth(pendingUser, b64(line));
    }
    onCommand(line);
  };

  socket.setEncoding("utf8");
  socket.on("data", (chunk: string) => {
    buffer += chunk;
    let index = buffer.indexOf("\r\n");
    while (index >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      onLine(line);
      index = buffer.indexOf("\r\n");
    }
  });
  socket.on("error", () => {});
  reply("220 localhost ESMTP fake");
}

export async function startFakeSmtp(options: FakeSmtpOptions = {}): Promise<FakeSmtp> {
  const sockets = new Set<Socket>();
  const state: FakeSmtp = {
    port: 0,
    mails: [],
    connections: 0,
    stop: async () => {},
  };
  const server: Server = createServer((socket) => {
    state.connections += 1;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    handleConnection(socket, options, state);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Fake SMTP server has no TCP address");
  }
  return Object.assign(state, {
    port: address.port,
    stop: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  });
}

export interface MimePart {
  readonly contentType: string;
  readonly text: string;
}

export interface ParsedMail {
  readonly headers: Readonly<Record<string, string>>;
  readonly subject: string;
  readonly contentType: string;
  readonly parts: readonly MimePart[];
}

function splitHead(raw: string): { head: string; body: string } {
  const index = raw.indexOf("\r\n\r\n");
  return index < 0
    ? { head: raw, body: "" }
    : { head: raw.slice(0, index), body: raw.slice(index + 4) };
}

function parseHeaders(head: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of head.replace(/\r\n[ \t]+/g, " ").split("\r\n")) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    headers[name] = name in headers ? `${headers[name]}\n${value}` : value;
  }
  return headers;
}

function decodeQuotedPrintable(value: string): Buffer {
  const joined = value.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i += 1) {
    const hex = joined.slice(i + 1, i + 3);
    if (joined[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(Number.parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(joined.charCodeAt(i));
    }
  }
  return Buffer.from(bytes);
}

export function decodeEncodedWords(value: string): string {
  return value
    .replace(/(\?=)\s+(=\?)/g, "$1$2")
    .replace(/=\?utf-8\?([bq])\?([^?]*)\?=/gi, (_, kind: string, payload: string) =>
      kind.toLowerCase() === "b"
        ? Buffer.from(payload, "base64").toString("utf8")
        : decodeQuotedPrintable(payload.replace(/_/g, " ")).toString("utf8"),
    );
}

function decodeBody(body: string, encoding: string | undefined): string {
  switch ((encoding ?? "7bit").toLowerCase()) {
    case "base64":
      return Buffer.from(body.replace(/\s/g, ""), "base64").toString("utf8");
    case "quoted-printable":
      return decodeQuotedPrintable(body).toString("utf8");
    default:
      return body;
  }
}

function collectParts(headers: Record<string, string>, body: string): MimePart[] {
  const contentType = headers["content-type"] ?? "text/plain";
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];
  if (!contentType.toLowerCase().startsWith("multipart/") || boundary === undefined) {
    return [
      {
        contentType: contentType.split(";")[0]?.trim().toLowerCase() ?? "text/plain",
        text: decodeBody(body, headers["content-transfer-encoding"]),
      },
    ];
  }
  return body
    .split(`--${boundary}`)
    .slice(1)
    .filter((chunk) => !chunk.startsWith("--"))
    .flatMap((chunk) => {
      const part = splitHead(chunk.replace(/^\r\n/, ""));
      return collectParts(parseHeaders(part.head), part.body.replace(/\r\n$/, ""));
    });
}

export function parseMail(raw: string): ParsedMail {
  const { head, body } = splitHead(raw);
  const headers = parseHeaders(head);
  return {
    headers,
    subject: decodeEncodedWords(headers.subject ?? ""),
    contentType: (headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase() ?? "",
    parts: collectParts(headers, body),
  };
}
