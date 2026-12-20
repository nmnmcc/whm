/**
 * Mail that people send to the departments. The mail server passes each
 * message on, and it becomes an answer in a ticket or a ticket of its own.
 *
 * Whoever sends it is believed to be who the message says. That is for the
 * mail server to check, before it passes a message on. For an administrator
 * that is not enough, whose answer goes to the customer: see `Notices`.
 */
import { Array, Cause, Effect, Option, pipe, Predicate, Runtime, Schema, Stream, String, Struct } from "effect";
import { CliError } from "effect/cli";
import { Base64 } from "effect/encoding";
import PostalMime, { addressParser, type Email as Mail } from "postal-mime";

import { grants } from "#domain/Access";
import type { ContactId, CustomerId, DepartmentId, TicketId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Settings } from "#domain/Settings";
import { maxAttachments, taggedNumber, type TicketNumber, withoutTags } from "#domain/Support";
import { Email } from "#domain/Text";
import { accepted, languageFor } from "#localization/Negotiation";

import { Actor } from "./Actor.ts";
import { cleanName, isAccepted, largest, type StoredFile, type Upload, withFiles } from "./Attachments.ts";
import { Database } from "./database/Database.ts";
import * as Notices from "./mail/Notices.ts";
import { answerIn, isForward } from "./mail/Quoted.ts";
import { Office, office, operation, withAccount } from "./Operation.ts";
import * as Support from "./Support.ts";

/** Why a message can never be accepted, what its sender is told, and the exit code for the mail server (`sysexits.h`). */
const reasons = {
  unreadable: { exitCode: 65, text: "This message cannot be read." },
  tooLarge: { exitCode: 65, text: "This message is too large." },
  noSender: { exitCode: 65, text: "This message does not say who sent it." },
  empty: { exitCode: 65, text: "This message is empty." },
  noDepartment: { exitCode: 67, text: "Nobody here has this address." },
  customersOnly: { exitCode: 77, text: "This address only takes messages from customers." },
};

/** The message is not accepted, however often it comes. The mail server gives it back to its sender. */
export class Undeliverable extends Schema.TaggedError<Undeliverable, { readonly brand: unique symbol }>()(
  "Undeliverable",
  { reason: Schema.Literals(Struct.keys(reasons)) },
) {
  override readonly [Runtime.errorExitCode] = reasons[this.reason].exitCode;
  /** It stands in the mail that the sender gets back. */
  override readonly [CliError.userMessage] = reasons[this.reason].text;
}

/** Something is broken here and not in the message. The mail server keeps it and tries again later. */
export class Postponed extends Schema.TaggedError<Postponed, { readonly brand: unique symbol }>()("Postponed", {}) {
  override readonly [Runtime.errorExitCode] = 75;
  override readonly [CliError.userMessage] = "This message could not be taken in for now.";
}

/** The message is of no use here, and nobody waits for an answer to it. */
class Ignored extends Schema.TaggedError<Ignored, { readonly brand: unique symbol }>()("Ignored", {
  reason: Schema.String,
}) {}

const largestMessage = "32 MiB";

const refuse = (reason: Undeliverable["reason"]) => new Undeliverable({ reason });

const parse = (bytes: Uint8Array | string) =>
  Effect.tryPromise({ try: () => PostalMime.parse(bytes), catch: () => refuse("unreadable") });

/** What each header with a name says. */
const writtenIn = ({ headers }: Mail, name: string): ReadonlyArray<string> =>
  Array.map(
    Array.filter(headers, ({ key }) => key === name),
    Struct.get("value"),
  );

/** The same for those in which it does not matter whether letters are large. */
const headersOf = (mail: Mail, name: string): ReadonlyArray<string> =>
  Array.map(writtenIn(mail, name), (value) => pipe(value, String.trim, String.toLowerCase));

const isEmail = Schema.decodeOption(Email);

const addressesIn = (mail: Mail, name: string): ReadonlyArray<Email> =>
  pipe(
    headersOf(mail, name),
    Array.flatMap((value) => addressParser(value, { flatten: true })),
    Array.flatMap(({ address = "" }) => Array.fromOption(isEmail(address))),
  );

/** The words with which programs mark what they send to many. */
const bulk = ["auto_reply", "bulk", "junk", "list"];

/** Whether a program wrote the message. To answer one is how two programs begin to write to each other without end. */
const isAutomatic = (mail: Mail): boolean =>
  Array.some(headersOf(mail, "auto-submitted"), (value) => !/^no\b/u.test(value)) ||
  Array.some(headersOf(mail, "precedence"), (value) => Array.contains(bulk, value)) ||
  Array.contains(headersOf(mail, "return-path"), "<>") ||
  Array.some(headersOf(mail, "content-type"), String.startsWith("multipart/report"));

const longestSubject = 250;
const longestMessage = 100_000;
/** HTML says less with more letters. */
const longestHtml = 1_000_000;

/** Cuts a text that is too long, but no character in half. */
const cut = (length: number) => (text: string) => String.toWellFormed(String.takeLeft(length)(text));

const inOneLine = (text: string): string =>
  pipe(
    text,
    String.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " "),
    cut(longestSubject),
    String.normalize("NFC"),
    String.trim,
  );

const inLines = (text: string): string =>
  pipe(
    text,
    String.replace(/\r\n?/g, "\n"),
    String.replace(/[^\P{Cc}\n\t]/gu, ""),
    cut(longestMessage),
    String.normalize("NFC"),
    String.trim,
  );

/**
 * The text of an HTML document. The parser of messages writes it wherever a
 * message has plain text besides, so that the document is put into such one.
 */
const textOf = (html: string) =>
  Effect.map(
    parse(
      Array.join(
        [
          "Content-Type: multipart/mixed; boundary=_",
          "",
          "--_",
          "Content-Type: text/plain",
          "",
          "",
          "--_",
          "Content-Type: text/html; charset=utf-8",
          "Content-Transfer-Encoding: base64",
          "",
          Base64.encode(cut(longestHtml)(html)),
          "--_--",
          "",
        ],
        "\r\n",
      ),
    ),
    ({ text = "" }) => text,
  );

/** The files that the operator accepts. The rest of the message is worth reading without the others. */
const uploadsOf = ({ attachments }: Mail, settings: Settings): ReadonlyArray<Upload> =>
  pipe(
    attachments,
    Array.flatMap(({ content, filename }) =>
      Predicate.isNull(filename) || Predicate.isString(content)
        ? []
        : [{ name: filename, bytes: content instanceof Uint8Array ? content : new Uint8Array(content) }],
    ),
    Array.filter(({ bytes, name }) => isAccepted(name, settings) && bytes.length <= Number(largest(settings))),
    Array.take(maxAttachments),
    Array.map(({ bytes, name }) => ({ name, content: Stream.succeed(bytes) })),
  );

/** What a message says, as far as it matters for a ticket. */
interface Letter {
  readonly from: Email;
  readonly name: string;
  /** Where it was delivered to first, and then to whom it was written. */
  readonly to: ReadonlyArray<Email>;
  readonly number: Option.Option<TicketNumber>;
  /** The ticket that its headers name. They stay when someone writes another subject. */
  readonly thread: Option.Option<TicketId>;
  /** What shows that its sender got a notice for staff. */
  readonly marks: ReadonlyArray<Notices.Mark>;
  readonly subject: string;
  readonly message: string;
  /** What its sender has written or enclosed, if it is more than a quotation. */
  readonly answer: Option.Option<string>;
  /** The languages that its sender reads or writes. */
  readonly languages: ReadonlyArray<string>;
}

const firstWithText = (texts: ReadonlyArray<string>) => Array.findFirst(texts, String.isNonEmpty);

const letterOf = Effect.fnUntraced(function* (
  mail: Mail,
  files: ReadonlyArray<Upload>,
  /** The names and addresses under which people know whm. */
  own: ReadonlyArray<string>,
) {
  const from = Option.flatMap(Option.fromNullishOr(mail.from?.address), isEmail);
  if (Option.isNone(from)) return yield* refuse("noSender");
  const plain = inLines(mail.text ?? "");
  const text = plain === "" ? inLines(yield* textOf(mail.html ?? "")) : plain;
  const names = inOneLine(
    Array.join(
      Array.map(files, ({ name }) => cleanName(name)),
      ", ",
    ),
  );
  const given = inOneLine(mail.subject ?? "");
  const asked = withoutTags(given);
  const isPassedOn = isForward(given);
  const answer = firstWithText([isPassedOn ? text : Option.getOrElse(answerIn(text, own), () => ""), names]);
  const relatives = Array.flatMap(["in-reply-to", "references"], (name) => writtenIn(mail, name));
  // What is missing is taken from the rest, which speaks the language of the sender.
  const texts = Option.all({
    subject: firstWithText([asked, inOneLine(String.replace(/\n[^]*$/u, "")(text)), names]),
    message: firstWithText([Option.getOrElse(answer, () => ""), text, asked]),
  });
  if (Option.isNone(texts)) return yield* refuse("empty");
  return {
    from: from.value,
    name: Option.getOrElse(firstWithText([inOneLine(mail.from?.name ?? "")]), () => from.value),
    to: Array.flatMap(["delivered-to", "x-original-to", "envelope-to", "to", "cc"], (name) => addressesIn(mail, name)),
    number: taggedNumber(given),
    thread: Notices.threadIn(relatives),
    // Whoever passes a notice on does not write to the customer.
    marks: isPassedOn ? [] : Notices.marksIn(relatives),
    ...texts.value,
    answer,
    languages: Array.flatMap(["accept-language", "content-language"], (name) =>
      Array.flatMap(headersOf(mail, name), accepted),
    ),
  } satisfies Letter;
});

interface Sender {
  readonly customerId: CustomerId;
  readonly contactId: ContactId | null;
  readonly language: Language;
}

/** The account for which someone can write: their own, or one whose owner lets them ask for support. */
const senderOf = Effect.fnUntraced(function* (email: Email) {
  const { read } = yield* Database;
  const customer = yield* read.query.customers.findFirst({
    where: { email, status: { ne: "closed" } },
    columns: { id: true, language: true },
  });
  if (customer !== undefined) {
    return Option.some<Sender>({ customerId: customer.id, contactId: null, language: customer.language });
  }
  const contact = yield* read.query.contacts.findFirst({
    where: { email, customer: { status: { ne: "closed" } } },
    columns: { id: true, customerId: true, language: true, permissions: true },
  });
  return contact !== undefined && Array.contains(contact.permissions, "support")
    ? Option.some<Sender>({ customerId: contact.customerId, contactId: contact.id, language: contact.language })
    : Option.none<Sender>();
});

/**
 * The ticket that a message answers, and who its sender is in it. Whoever has
 * no part in the ticket cannot add to it, even if they know its number.
 */
const answered = Effect.fnUntraced(function* ({ from, number, thread }: Letter, sender: Option.Option<Sender>) {
  const named = Option.orElse(
    Option.map(number, (value) => ({ number: value })),
    () => Option.map(thread, (id) => ({ id })),
  );
  if (Option.isNone(named)) return Option.none();
  const { read } = yield* Database;
  const ticket = yield* read.query.tickets.findFirst({ where: named.value });
  if (ticket === undefined) return Option.none();
  const authorIn = (author: Support.Author) => Option.some({ ticket, author });
  if (Option.isSome(sender) && sender.value.customerId === ticket.customerId) {
    return authorIn({ author: "customer", contactId: sender.value.contactId });
  }
  if (ticket.guestEmail === from) return authorIn({ author: "guest", sender: null });
  return Array.contains(ticket.copies, from) ? authorIn({ author: "guest", sender: from }) : Option.none();
});

type Department = { readonly id: DepartmentId; readonly email: Email | null; readonly customersOnly: boolean };

const departmentOf = ({ to }: Letter, departments: ReadonlyArray<Department>) =>
  Array.findFirst(to, (address) => Array.findFirst(departments, ({ email }) => email === address));

/**
 * The administrator who answers a notice, and the ticket that it was about. It
 * is an answer if it goes to where the ticket belongs. One notice can quote
 * another, so a number in the subject decides between them.
 */
const colleagueOf = Effect.fnUntraced(function* (
  { from, marks, number }: Letter,
  department: Option.Option<Department>,
) {
  const { now } = yield* Office;
  const { read } = yield* Database;
  const genuine = yield* Effect.filter(marks, (mark) => Notices.isGenuine(mark, from, now));
  if (Array.isReadonlyArrayEmpty(genuine) || Option.isNone(department)) return Option.none();
  const admin = yield* read.query.admins.findFirst({ where: { email: from, disabled: false }, with: { role: true } });
  if (admin === undefined || !grants(admin.role.permissions, "support")) return Option.none();
  const tickets = yield* read.query.tickets.findMany({
    columns: { id: true, number: true },
    where: { id: { in: Array.map(genuine, Struct.get("ticketId")) }, departmentId: department.value.id },
  });
  return pipe(
    genuine,
    Array.findFirst(({ ticketId }) =>
      Array.findFirst(
        tickets,
        (ticket) => ticket.id === ticketId && Option.getOrElse(number, () => ticket.number) === ticket.number,
      ),
    ),
    Option.map(({ id: ticketId }) => ({ adminId: admin.id, ticketId })),
  );
});

/** Puts a letter into the ticket that it answers, or into a new one. */
const file = Effect.fnUntraced(function* (
  letter: Letter,
  departments: ReadonlyArray<Department>,
  /** The addresses from which whm and the departments write. */
  own: ReadonlyArray<Email | null>,
  files: ReadonlyArray<StoredFile>,
) {
  const { settings } = yield* Office;
  const { from, languages, message, name, subject } = letter;
  const department = departmentOf(letter, departments);
  const colleague = yield* colleagueOf(letter, department);
  if (Option.isSome(colleague)) {
    const { adminId: id, ticketId } = colleague.value;
    // Nothing but the notice would go to the customer.
    if (Option.isNone(letter.answer)) return yield* refuse("empty");
    const isFiled = yield* Support.answer(ticketId, { message: letter.answer.value }, files).pipe(
      Effect.provideService(Actor, { _tag: "Admin", id, ip: "" }),
      Effect.as(true),
      // It is given to somebody else by now, whose work they do not see.
      Effect.catchTag("NotFound", () => Effect.succeed(false)),
    );
    if (isFiled) return undefined;
  }
  if (Array.contains(own, from)) return yield* new Ignored({ reason: "It comes from here." });
  const sender = yield* senderOf(from);
  const answer = yield* answered(letter, sender);
  if (Option.isSome(answer)) {
    const { author, ticket } = answer.value;
    const adding = Support.receive(ticket, author, { message }, files);
    return yield* Predicate.isNull(ticket.customerId) ? adding : withAccount(ticket.customerId)(adding);
  }
  if (Option.isNone(department)) return yield* refuse("noDepartment");
  const question = { departmentId: department.value.id, priority: "medium", subject, message } as const;
  if (Option.isSome(sender)) {
    const { contactId, customerId } = sender.value;
    return yield* withAccount(customerId)(
      Support.begin(sender.value, { author: "customer", contactId }, question, files),
    );
  }
  if (department.value.customersOnly) return yield* refuse("customersOnly");
  const guest = { guestName: name, guestEmail: from, language: languageFor(languages, settings.language) };
  return yield* Support.begin(guest, { author: "guest", sender: null }, question, files);
});

/** Reads a message and files it, unless a program wrote it. */
const read = Effect.fnUntraced(function* (bytes: Uint8Array) {
  const mail = yield* parse(bytes);
  if (isAutomatic(mail)) return yield* new Ignored({ reason: "A program wrote it." });
  const { settings } = yield* office;
  const database = yield* Database;
  const uploads = uploadsOf(mail, settings);
  const departments = yield* database.read.query.departments.findMany({
    where: { email: { isNotNull: true } },
    columns: { id: true, email: true, customersOnly: true },
  });
  // What whm sends to a department comes back if the department has no other mailbox.
  const own = [settings.companyEmail, ...Array.map(departments, ({ email }) => email)];
  const letter = yield* letterOf(mail, uploads, [settings.companyName, ...Array.filter(own, Predicate.isNotNull)]);
  return yield* Effect.asVoid(withFiles(uploads, (files) => operation(file(letter, departments, own, files))));
});

/** Takes in a message of RFC 5322 for the departments. */
export const receive = Effect.fn("Inbound.receive")(<E, R>(content: Stream.Stream<Uint8Array, E, R>) =>
  content.pipe(
    (stream) => Stream.limitBytes<E | Undeliverable, R>(stream, largestMessage, () => Stream.fail(refuse("tooLarge"))),
    Stream.mkUint8Array,
    Effect.flatMap(read),
    Effect.catchIf(Schema.is(Ignored), ({ reason }) => Effect.logInfo("A mail was ignored.", { reason })),
    Effect.provideService(Actor, { _tag: "Mail" }),
  ),
);

/** Tells the mail server in its terms what went wrong, even if it was that the database could not be reached. */
export const forMailServers = <A, E, R>(receiving: Effect.Effect<A, E, R>) =>
  Effect.catchCause(receiving, (cause): Effect.Effect<never, Postponed | Undeliverable> => {
    if (Cause.hasInterruptsOnly(cause)) return Effect.interrupt;
    const refusal = Option.filter(Cause.findErrorOption(cause), Schema.is(Undeliverable));
    return Option.isSome(refusal)
      ? Effect.fail(refusal.value)
      : Effect.andThen(Effect.logError("A mail could not be filed.", cause), Effect.fail(new Postponed()));
  });
