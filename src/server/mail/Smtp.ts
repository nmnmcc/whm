/** Hands mails to a mail server. */
import { Array, Config, Context, Effect, Layer, Option, Schema, String } from "effect";
import { createTransport } from "nodemailer";
import type * as SmtpTransport from "nodemailer/lib/smtp-transport";

import { usualPorts } from "#domain/MailAccounts";
import type { Email } from "#domain/Text";

import { ModuleError } from "../modules/ModuleError.ts";
import * as Variables from "../Variables.ts";
import { authOf, explainedBy, type Login, patience } from "./Login.ts";
import { type Letter, Mailer, named, type Route } from "./Mailer.ts";

const Failure = Schema.Struct({
  code: Schema.optional(Schema.String),
  command: Schema.optional(Schema.String),
  responseCode: Schema.optional(Schema.Int),
  response: Schema.optional(Schema.String),
  message: Schema.String,
});

/**
 * Whether the mail server does not take this letter, now or later. Whatever
 * else goes wrong is not about the letter: a wrong password, for example, or
 * a sender who is not accepted. Once that is put right, the letter can go.
 */
const isFinal = ({ code, command, responseCode }: typeof Failure.Type): boolean =>
  (code === "EENVELOPE" || code === "EMESSAGE") &&
  command !== "MAIL FROM" &&
  (responseCode === undefined || (responseCode >= 500 && responseCode !== 503));

const explain = (isRefusal: (failure: typeof Failure.Type) => boolean) =>
  explainedBy(
    Failure,
    (failure) =>
      new ModuleError({
        reason: isRefusal(failure) ? "Refused" : "Unreachable",
        detail: failure.response ?? failure.message,
      }),
  );

const transportOf = (login: Login) => {
  const { encryption, hostname, port } = login;
  const options: SmtpTransport.Options = {
    host: hostname,
    port,
    secure: encryption === "implicit",
    requireTLS: encryption === "starttls",
    ignoreTLS: encryption === "none",
    ...authOf(login),
    ...patience,
    // A letter has only what is handed over with it.
    disableFileAccess: true,
    disableUrlAccess: true,
  };
  return createTransport(options);
};

const mailOf = (from: Email, letter: Letter) => {
  const domain = String.replace(/^.*@/, "")(from);
  const nameOf = (id: string) => `<${id}@${domain}>`;
  return {
    messageId: nameOf(letter.id),
    ...Option.match(Array.head(letter.references), {
      onNone: () => ({}),
      onSome: (thread) => ({ inReplyTo: nameOf(thread), references: Array.map(letter.references, nameOf) }),
    }),
    from: { name: letter.from.name, address: letter.from.address ?? from },
    to: { name: letter.to.name ?? "", address: letter.to.address },
    cc: [...letter.copies],
    envelope: { from, to: letter.recipient },
    ...(letter.replyTo === null ? {} : { replyTo: letter.replyTo }),
    subject: letter.subject,
    text: letter.text,
    html: letter.html,
    attachments: Array.map(letter.enclosures, ({ name, type, content }) => ({
      filename: name,
      contentType: type,
      content: Buffer.from(content),
    })),
    headers: {
      "Auto-Submitted": "auto-generated",
      "Content-Language": letter.language,
      ...(letter.unsubscribe === null
        ? {}
        : {
            "List-Unsubscribe": `<${letter.unsubscribe.href}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          }),
    },
  };
};

const sendOn = ({ from, login }: Route, letter: Letter) =>
  Effect.tryPromise({ try: () => transportOf(login).sendMail(mailOf(from, letter)), catch: explain(isFinal) }).pipe(
    Effect.asVoid,
  );

/** Only says what it would send. Links and codes in letters let people in, so the log has them only with the details. */
const toLog = ({ recipient, subject, text }: Letter) =>
  Effect.andThen(Effect.logInfo("A mail", { to: recipient }), Effect.logDebug(`${subject}\n\n${text}`));

/** The way to the mail server that the environment names, if it names one. */
export const routeOfEnvironment = Effect.gen(function* () {
  const host = yield* Variables.smtpHost.config;
  if (Option.isNone(host)) return null;
  const { encryption, from, password, port, user } = yield* Config.all({
    port: Variables.smtpPort.config,
    encryption: Variables.smtpEncryption.config,
    user: Variables.smtpUser.config,
    password: Variables.smtpPassword.config,
    from: Variables.mailFrom.config,
  });
  return {
    from,
    login: {
      hostname: host.value,
      encryption,
      port: Option.getOrElse(port, () => usualPorts.smtp[encryption]),
      as: Option.getOrNull(
        Option.map(Option.all({ user, password }), (login) => ({
          user: login.user,
          proof: { _tag: "Password" as const, secret: login.password },
        })),
      ),
    },
  } satisfies Route;
});

/**
 * `WSCTL_SMTP_HOST` is the mail server, and `WSCTL_MAIL_FROM` the address from
 * which it sends. `WSCTL_SMTP_TLS` is `starttls`, unless it is `implicit` or
 * `none`, and `WSCTL_SMTP_PORT` the usual port for that. `WSCTL_SMTP_USER` and
 * `WSCTL_SMTP_PASSWORD` are for a server that wants them.
 */
export const layer = Layer.effect(
  Mailer,
  Effect.gen(function* () {
    const usual = yield* routeOfEnvironment;
    return Mailer.of({
      usual: usual === null ? null : named(usual),
      send: Effect.fn("Mailer.send")((route, letter) => {
        const taken = route ?? usual;
        return taken === null ? toLog(letter) : sendOn(taken, letter);
      }),
      check: Effect.fn("Mailer.check")(({ login }) =>
        Effect.tryPromise({
          try: () => transportOf(login).verify(),
          catch: explain(({ code }) => code === "EAUTH"),
        }).pipe(Effect.asVoid),
      ),
    });
  }),
);

/** The same for a program that has mails to send, whose log says from the start if none of them will leave. */
export const outgoing = Layer.tap(layer, (context) =>
  Context.get(context, Mailer).usual === null
    ? Effect.logWarning(
        "WSCTL_SMTP_HOST is not set. As long as no mail account is there to send them, mails are only logged.",
      )
    : Effect.void,
);
