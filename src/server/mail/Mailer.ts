/** Hands mails to a mail server. */
import { Array, Config, Context, Effect, Layer, Option, Redacted, Schema, String } from "effect";
import { createTransport } from "nodemailer";
import type * as SmtpTransport from "nodemailer/lib/smtp-transport";

import type { Language } from "#domain/Language";
import type { Rendition } from "#domain/Templates";
import { Email } from "#domain/Text";

import { ModuleError } from "../modules/ModuleError.ts";
import type { Enclosure } from "./Enclosures.ts";

export interface Letter extends Rendition {
  /** Stays the same when the letter is sent again, so that programs can tell that they have it. */
  readonly id: string;
  /** Letters of one conversation have the same. */
  readonly thread: string | null;
  readonly sender: string;
  readonly to: { readonly address: Email; readonly name: string | null };
  readonly replyTo: Email | null;
  readonly language: Language;
  /** What programs call for a reader who wants no more letters of this kind. */
  readonly unsubscribe: URL | null;
  readonly enclosures: ReadonlyArray<Enclosure>;
}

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

const explain = (error: unknown): ModuleError =>
  Option.match(Schema.decodeUnknownOption(Failure)(error), {
    onNone: () => new ModuleError({ reason: "Unreachable", detail: "The mail server cannot be spoken to." }),
    onSome: (failure) =>
      new ModuleError({
        reason: isFinal(failure) ? "Refused" : "Unreachable",
        detail: failure.response ?? failure.message,
      }),
  });

const usualPort = { implicit: 465, starttls: 587, none: 25 };

const server = Config.all({
  host: Config.NonEmptyString("WHM_SMTP_HOST"),
  port: Config.option(Config.Port("WHM_SMTP_PORT")),
  tls: Config.Literals(["implicit", "starttls", "none"], "WHM_SMTP_TLS").pipe(Config.withDefault("starttls")),
  user: Config.option(Config.NonEmptyString("WHM_SMTP_USER")),
  password: Config.option(Config.Redacted("WHM_SMTP_PASSWORD")),
  from: Config.schema(Email, "WHM_MAIL_FROM"),
});

const overSmtp = Effect.gen(function* () {
  const { host, port, tls, user, password, from } = yield* server;
  const auth = Option.map(Option.all({ user, password }), (login) => ({
    user: login.user,
    pass: Redacted.value(login.password),
  }));
  const options: SmtpTransport.Options = {
    host,
    port: Option.getOrElse(port, () => usualPort[tls]),
    secure: tls === "implicit",
    requireTLS: tls === "starttls",
    ignoreTLS: tls === "none",
    ...Option.match(auth, { onNone: () => ({}), onSome: (login) => ({ auth: login }) }),
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 60_000,
    // A letter has only what is handed over with it.
    disableFileAccess: true,
    disableUrlAccess: true,
  };
  const transport = createTransport(options);
  const domain = String.replace(/^.*@/, "")(from);
  const nameOf = (id: string) => `<${id}@${domain}>`;

  return Mailer.of({
    send: Effect.fn("Mailer.send")((letter) =>
      Effect.tryPromise({
        try: () =>
          transport.sendMail({
            messageId: nameOf(letter.id),
            ...(letter.thread === null
              ? {}
              : { inReplyTo: nameOf(letter.thread), references: [nameOf(letter.thread)] }),
            from: { name: letter.sender, address: from },
            to: { name: letter.to.name ?? "", address: letter.to.address },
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
          }),
        catch: explain,
      }).pipe(Effect.asVoid),
    ),
  });
});

/** Only says what it would send. Links in letters let people in, so the log has them only if it is to have details. */
const toLog = Effect.gen(function* () {
  yield* Effect.logWarning("Mails are only logged and not sent, because WHM_SMTP_HOST is not set.");
  return Mailer.of({
    send: ({ to, subject, text }) =>
      Effect.andThen(Effect.logInfo("A mail", { to: to.address, subject }), Effect.logDebug(text)),
  });
});

/**
 * `WHM_SMTP_HOST` is the mail server, and `WHM_MAIL_FROM` the address from
 * which it sends. `WHM_SMTP_TLS` is `starttls`, unless it is `implicit` or
 * `none`, and `WHM_SMTP_PORT` the usual port for that. `WHM_SMTP_USER` and
 * `WHM_SMTP_PASSWORD` are for a server that wants them.
 */
export class Mailer extends Context.Service<
  Mailer,
  { readonly send: (letter: Letter) => Effect.Effect<void, ModuleError> }
>()("whm/server/mail/Mailer") {
  static readonly layer = Layer.effect(
    this,
    Effect.flatMap(Config.option(Config.NonEmptyString("WHM_SMTP_HOST")), (host) =>
      Option.isSome(host) ? overSmtp : toLog,
    ),
  );
}
