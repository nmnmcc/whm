/**
 * Writes the messages of whm in the language of whoever gets them, and sends
 * them. Everyone gets a mail of their own, and the log says at once who has
 * got theirs. If the mail server does not take all of them, only the others
 * are sent when the job is done again.
 */
import { Array, Context, DateTime, Effect, Layer, pipe, Predicate, Redacted, Result } from "effect";
import { Base64Url } from "effect/encoding";

import type { Refused } from "#domain/Errors";
import type { Job } from "#domain/Job";
import { type Drafts, kinds, type Message } from "#domain/Message";
import { find, type Found } from "#domain/Translated";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { exclusively } from "./Lease.ts";
import { Enclosures } from "./mail/Enclosures.ts";
import { compose } from "./mail/Letter.ts";
import { Mailer } from "./mail/Mailer.ts";
import * as Notices from "./mail/Notices.ts";
import { type Reader, readersOf } from "./mail/Readers.ts";
import { type Subject, subjectOf } from "./mail/Subjects.ts";
import { inUse } from "./mail/Template.ts";
import { outgoing } from "./MailAccounts.ts";
import type { Http } from "./modules/Http.ts";
import { ModuleError } from "./modules/ModuleError.ts";
import { inquiry, Office } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";
import { type Site, unsubscribeCall, unsubscribePage } from "./Site.ts";
import { wordingFor } from "./Wording.ts";

/** A message and who is to get it. */
export type Mail = Pick<Extract<Job, { readonly _tag: "Mail" }>, "id" | "message" | "recipient">;

/** Where someone ends the news and offers without signing in: a page for people, and the same for their programs. */
const unsubscribing = Effect.fnUntraced(function* (message: Message, { customerId }: Reader) {
  if (message._tag !== "Custom" || !message.isMarketing || customerId === null) return { page: null, call: null };
  const vault = yield* Vault;
  const token = Base64Url.encode(yield* vault.seal("unsubscribe", Redacted.make(customerId)));
  return yield* Effect.all({ page: unsubscribePage(token), call: unsubscribeCall(token) });
});

/** The words for a reader. Those for one occasion may not be there in their language. */
const draftFor = Effect.fnUntraced(function* (message: Message, { drafts }: Subject, own: Drafts, { reads }: Reader) {
  const { settings } = yield* Office;
  const { language } = reads;
  if (Predicate.isNotUndefined(drafts)) {
    const found = find(drafts, [language, settings.language]);
    if (Predicate.isNotUndefined(found)) return found;
  }
  return message._tag === "Custom"
    ? yield* Effect.die("A message without words.")
    : ({ language, text: inUse(message._tag, own, language) } satisfies Found<unknown>);
});

/**
 * Whether an answer by mail gets to the side that wrote. That of a mail which
 * waits in a ticket has no part there, so it would get to somebody else.
 */
const isAnswerable = ({ message }: Mail, { ticket }: Subject): boolean =>
  ticket !== undefined && ticket.department.email !== null && message._tag !== "StaffHeldMail";

/**
 * The ID of a mail, and the conversation that it belongs to. An answer of
 * staff is known by the ID, which is among the references as well: some mail
 * servers give a mail an ID of their own.
 */
const namesOf = Effect.fnUntraced(function* (mail: Mail, subject: Subject, { address }: Reader) {
  const { id, message } = mail;
  const { ticket } = subject;
  const usual = `${id}.${Base64Url.encode(address)}`;
  if (ticket === undefined) return { id: usual, references: [] };
  const thread = Notices.threadOf(ticket.id);
  if (kinds[message._tag] !== "staff" || !isAnswerable(mail, subject)) return { id: usual, references: [thread] };
  const own = yield* Notices.idOf(ticket.id, id, address);
  return { id: own, references: [thread, `answer.${own}`] };
});

/**
 * The way that all mails take. That of an account may be closed for now. This
 * is not about the mail, which goes once somebody has opened it again.
 */
const closed = (detail: string) => Effect.succeed(Result.fail(new ModuleError({ reason: "Unreachable", detail })));
const way = outgoing.pipe(
  Effect.map(Result.succeed),
  Effect.catchTags({
    ModuleError: ({ detail }) => closed(detail),
    Refused: () => closed("The consent for the mail account is being renewed."),
    NotFound: () => closed("The mail account has been removed."),
  }),
);
type Way = Effect.Success<typeof way>;

/** Writes the mail of one reader and sends it. The log has it before anything else can happen. */
const sendTo = Effect.fn("Postman.sendTo")(function* (
  mail: Mail,
  subject: Subject,
  own: Drafts,
  reader: Reader,
  taken: Way,
) {
  const { transaction } = yield* Database;
  const { settings } = yield* Office;
  const mailer = yield* Mailer;
  const enclosuresOf = yield* Enclosures;
  const { id, message, recipient } = mail;
  const { ticket } = subject;
  const { language, text: draft } = yield* draftFor(message, subject, own, reader);
  const wording = wordingFor({ ...reader.reads, language }, settings);
  const unsubscribe = yield* unsubscribing(message, reader);
  const { rendition, record } = compose(
    {
      message: message._tag,
      draft,
      facts: subject.facts(wording, reader),
      reader: reader.name,
      ticket: ticket?.number,
      isAnswerable: isAnswerable(mail, subject),
      unsubscribe: unsubscribe.page?.href ?? null,
    },
    wording,
    settings,
  );
  const letter = {
    ...rendition,
    ...(yield* namesOf(mail, subject, reader)),
    sender: settings.companyName,
    to: reader,
    replyTo: ticket?.department.email ?? settings.companyEmail,
    language,
    unsubscribe: unsubscribe.call,
    enclosures: yield* enclosuresOf(message),
  };
  const isHeldBack = !settings.sendMails;
  const result = isHeldBack
    ? Result.void
    : yield* Effect.result(Effect.flatMap(Effect.fromResult(taken), (route) => mailer.send(route, letter)));
  const outcome = {
    sentAt: isHeldBack || Result.isFailure(result) ? null : yield* DateTime.now,
    error: Result.isFailure(result) ? result.failure.detail : null,
  };
  const customerId = recipient._tag === "Addresses" ? recipient.customerId : reader.customerId;
  const entry = { language, subject: record.subject, body: record.text, ...outcome };
  yield* transaction(
    Writer.use((writer) =>
      writer
        .insert(tables.emailLogs)
        .values({
          ...entry,
          customerId,
          isOwn: customerId !== null && reader.customerId === customerId,
          mailId: id,
          message: message._tag,
          recipient: reader.address,
        })
        .onConflictDoUpdate({ target: [tables.emailLogs.mailId, tables.emailLogs.recipient], set: entry }),
    ),
  );
  return Result.mapError(result, ({ reason, detail }) => ({ reason, detail: `${reader.address}: ${detail}` }));
}, Effect.uninterruptible);

const deliver = Effect.fn("Postman.deliver")(function* (mail: Mail) {
  const { id, message, recipient } = mail;
  const { read } = yield* Database;
  const template = yield* read.query.emailTemplates.findFirst({ where: { message: message._tag } });
  if (template?.disabled === true) return undefined;
  const subject: Subject = yield* subjectOf(message);
  const readers = yield* readersOf(recipient, message, subject.ticket);
  const done = yield* read.query.emailLogs.findMany({
    columns: { recipient: true },
    where: { mailId: id, error: { isNull: true } },
  });
  const taken = yield* way;
  const results = yield* Effect.forEach(
    Array.filter(readers, ({ address }) => !Array.some(done, (sent) => sent.recipient === address)),
    (reader) => sendTo(mail, subject, template?.drafts ?? {}, reader, taken),
  );
  const failures = Array.getFailures(results);
  if (Array.isArrayEmpty(failures)) return undefined;
  return yield* new ModuleError({
    // Whoever was refused is asked again with the others, which does no harm.
    reason: Array.some(failures, ({ reason }) => reason === "Unreachable") ? "Unreachable" : "Refused",
    detail: pipe(
      failures,
      Array.map(({ detail }) => detail),
      Array.join("\n"),
    ),
  });
});

export class Postman extends Context.Service<
  Postman,
  { readonly deliver: (mail: Mail) => Effect.Effect<void, ModuleError | Refused> }
>()("whm/server/Postman") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const context = yield* Effect.context<Database | Http | Mailer | Site | Vault>();
      return Postman.of({
        deliver: (mail) =>
          inquiry(deliver(mail)).pipe(
            // What the message is about does not exist any more, or nobody who could read it.
            Effect.catchTag("NotFound", () => Effect.void),
            exclusively(`mail:${mail.id}`),
            Effect.provideContext(context),
          ),
      });
    }),
  );
}
