/**
 * Mail that people send to the departments. The mail server passes each
 * message on, or wsctl finds it in a mailbox, and it becomes an answer in a
 * ticket or a ticket of its own.
 *
 * Whoever sends it is believed to be who the message says. That is for the
 * mail server to check, before it passes a message on. For an administrator
 * that is not enough, whose answer goes to the customer: see `Notices`.
 */
import {
  Array,
  Cause,
  Data,
  Effect,
  Option,
  pipe,
  Predicate,
  Ref,
  Runtime,
  Schema,
  Stream,
  String,
  Struct,
} from "effect";
import { CliError } from "effect/cli";
import { Base64 } from "effect/encoding";
import PostalMime, { addressParser, type Email as Mail } from "postal-mime";

import { isOver, permissionsAt } from "#domain/ContactRights";
import type {
  AdminId,
  ContactId,
  CustomerId,
  DepartmentId,
  IncomingMailId,
  MailAccountId,
  TicketId,
} from "#domain/Ids";
import type { TicketFromMail } from "#domain/Incoming";
import type { Language } from "#domain/Language";
import { grants } from "#domain/Permission";
import type { Settings } from "#domain/Settings";
import { maxAttachments, taggedNumber, type TicketNumber, withoutTags } from "#domain/Support";
import { Email } from "#domain/Text";
import { normalized } from "#domain/Unicode";
import { type IgnoredMail, RefusedMail } from "#domain/Vocabulary";
import { catalogs } from "#localization/Catalogs";
import { accepted, languageFor } from "#localization/Negotiation";

import { actingAdmin, Actor, inPerson } from "./Actor.ts";
import { cleanName, isAccepted, largest, type StoredFile, type Upload, withFiles } from "./Attachments.ts";
import * as Colleagues from "./Colleagues.ts";
import * as Contacts from "./Contacts.ts";
import { Database, type Failure, type Writer } from "./database/Database.ts";
import * as Incoming from "./Incoming.ts";
import * as Jobs from "./Jobs.ts";
import { refuse as forbid } from "./Ledger.ts";
import { isReached, proof } from "./Logins.ts";
import * as Notices from "./mail/Notices.ts";
import { answerIn, isForward } from "./mail/Quoted.ts";
import * as Returns from "./mail/Returns.ts";
import { Account, audit, Office, office, operation, withAccount } from "./Operation.ts";
import * as Reach from "./Reach.ts";
import * as Support from "./Support.ts";

/** The exit codes that tell a mail server why a message is never accepted (`sysexits.h`). */
const exitCodes: Readonly<Record<RefusedMail, number>> = {
  unreadable: 65,
  too_large: 65,
  no_sender: 65,
  empty: 65,
  no_department: 67,
  customers_only: 77,
  replies_only: 77,
  ticket_closed: 77,
};

/** The message is not accepted, however often it comes. The mail server gives it back to its sender. */
export class Undeliverable extends Schema.TaggedError<Undeliverable, { readonly brand: unique symbol }>()(
  "Undeliverable",
  { reason: RefusedMail },
) {
  override readonly [Runtime.errorExitCode] = exitCodes[this.reason];
  /** It stands in the mail that the sender gets back. Nobody knows the language of that yet. */
  override readonly [CliError.userMessage] = catalogs.en.mail.refusal[this.reason];
}

/** Something is broken here and not in the message. The mail server keeps it and tries again later. */
export class Postponed extends Schema.TaggedError<Postponed, { readonly brand: unique symbol }>()("Postponed", {}) {
  override readonly [Runtime.errorExitCode] = 75;
  override readonly [CliError.userMessage] = "This message could not be taken in for now.";
}

/** The message does not become part of a ticket, so that everything is undone but its entry in the log. */
class Unfiled extends Data.TaggedError("Unfiled")<{
  readonly verdict: Extract<Incoming.Verdict, { readonly outcome: "ignored" | "refused" }>;
}> {}

const ignore = (reason: IgnoredMail, filter: string | null = null) =>
  new Unfiled({ verdict: { outcome: "ignored", reason, filter } });

const refuse = (reason: RefusedMail, ticketId: TicketId | null = null) =>
  new Unfiled({ verdict: { outcome: "refused", reason, ticketId } });

/** In bytes. */
export const largestMessage = 32 * 1024 * 1024;
/** How much is read of a larger one, to say what it was. */
export const beginning = 64 * 1024;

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
  pipe(text, String.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " "), cut(longestSubject), normalized("NFC"), String.trim);

const inLines = (text: string): string =>
  pipe(
    text,
    String.replace(/\r\n?/g, "\n"),
    String.replace(/[^\P{Cc}\n\t]/gu, ""),
    cut(longestMessage),
    normalized("NFC"),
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

/** Where a message was delivered to first, and then to whom it was written. */
const recipientsOf = (mail: Mail): ReadonlyArray<Email> =>
  Array.flatMap(["delivered-to", "x-original-to", "envelope-to", "to", "cc"], (name) => addressesIn(mail, name));

interface Department {
  readonly id: DepartmentId;
  /** At which of its addresses the mail arrived. */
  readonly address: Email;
  readonly customersOnly: boolean;
  readonly opensByMail: boolean;
}

/** The department that a mail was written to first, at any of its addresses. */
const departmentOf = (
  mail: Mail,
  departments: ReadonlyArray<
    Omit<Department, "address"> & { readonly addresses: ReadonlyArray<{ readonly address: Email }> }
  >,
) =>
  Array.findFirst(recipientsOf(mail), (address) =>
    Option.map(
      Array.findFirst(departments, ({ addresses }) => Array.some(addresses, (own) => own.address === address)),
      (found): Department => ({ ...found, address }),
    ),
  );

/** The headers that name the mails before a message, where anyone can write anything. */
const relativesOf = (mail: Mail): ReadonlyArray<string> =>
  Array.flatMap(["in-reply-to", "references"], (name) => writtenIn(mail, name));

/** What a message says of itself, as far as it says anything. */
const arrivalOf = Effect.fnUntraced(function* (mail: Mail, department: Option.Option<Department>) {
  const plain = inLines(mail.text ?? "");
  const recipient = Option.orElse(
    Option.map(department, ({ address }) => address),
    () => Array.head(recipientsOf(mail)),
  );
  return {
    sender: Option.getOrNull(Option.flatMap(Option.fromNullishOr(mail.from?.address), isEmail)),
    senderName: inOneLine(mail.from?.name ?? ""),
    recipient: Option.getOrNull(recipient),
    departmentId: Option.getOrNull(Option.map(department, Struct.get("id"))),
    subject: inOneLine(mail.subject ?? ""),
    message: plain === "" ? inLines(yield* textOf(mail.html ?? "")) : plain,
    answers: yield* Returns.answered(relativesOf(mail)),
  } satisfies Incoming.Arrival;
});

/** What a message says, as far as it matters for a ticket. */
interface Letter {
  readonly from: Email;
  readonly name: string;
  /** Whether a mail server says that the sender is forged. */
  readonly isDoubtful: boolean;
  /** Whether the last mail server says that the sender is genuine. */
  readonly isGenuine: boolean;
  readonly number: Option.Option<TicketNumber>;
  /** The ticket that its headers name. They stay when someone writes another subject. */
  readonly thread: Option.Option<TicketId>;
  /** What shows that its sender got a notice for staff. */
  readonly marks: ReadonlyArray<Notices.Mark>;
  readonly subject: string;
  readonly message: string;
  /** What its sender has written or enclosed, if it is more than a quotation. */
  readonly answer: Option.Option<string>;
  /** Who else was written to, apart from wsctl itself. */
  readonly others: ReadonlyArray<Email>;
  /** The languages that its sender reads or writes. */
  readonly languages: ReadonlyArray<string>;
}

const firstWithText = (texts: ReadonlyArray<string>) => Array.findFirst(texts, String.isNonEmpty);

/** Mail servers note what they have found out about a sender. That one has proved it can be forged as well. */
const isDoubtful = (mail: Mail): boolean =>
  Array.some(headersOf(mail, "authentication-results"), (value) => /\bdmarc\s*=\s*fail\b/u.test(value));

/** The server of the operator writes its note above all others. That one below says so can be made up by the sender. */
const isGenuine = (mail: Mail): boolean =>
  Option.exists(Array.head(headersOf(mail, "authentication-results")), (value) => /\bdmarc\s*=\s*pass\b/u.test(value));

/** The question in a mail. What is missing is taken from the rest, which speaks the language of the sender. */
const questionIn = (asked: string, text: string, answer: Option.Option<string> = Option.none(), names = "") =>
  Option.all({
    subject: firstWithText([asked, inOneLine(String.replace(/\n[^]*$/u, "")(text)), names]),
    message: firstWithText([Option.getOrElse(answer, () => ""), text, asked]),
  });

const letterOf = Effect.fnUntraced(function* (
  mail: Mail,
  { message: text, sender: from, senderName, subject: given }: Incoming.Arrival,
  files: ReadonlyArray<Upload>,
  own: Own,
) {
  if (Predicate.isNull(from)) return yield* refuse("no_sender");
  const names = inOneLine(
    Array.join(
      Array.map(files, ({ name }) => cleanName(name)),
      ", ",
    ),
  );
  const asked = withoutTags(given);
  const isPassedOn = isForward(given);
  const answer = firstWithText([
    isPassedOn ? text : Option.getOrElse(answerIn(text, [own.name, ...own.addresses]), () => ""),
    names,
  ]);
  const relatives = relativesOf(mail);
  const texts = questionIn(asked, text, answer, names);
  if (Option.isNone(texts)) return yield* refuse("empty");
  return {
    from,
    name: senderName === "" ? from : senderName,
    isDoubtful: isDoubtful(mail),
    isGenuine: isGenuine(mail),
    number: taggedNumber(given),
    thread: Notices.threadIn(relatives),
    // Whoever passes a notice on does not write to the customer.
    marks: isPassedOn ? [] : Notices.marksIn(relatives),
    ...texts.value,
    answer,
    others: Array.difference(addressesIn(mail, "cc"), [from, ...own.addresses]),
    languages: accepted(
      Array.join(
        Array.flatMap(["accept-language", "content-language"], (name) => headersOf(mail, name)),
        ",",
      ),
    ),
  } satisfies Letter;
});

/** Under what people know wsctl: the name of the company, and the addresses from which it and the departments write. */
interface Own {
  readonly name: string;
  readonly addresses: ReadonlyArray<Email>;
}

interface Sender {
  readonly customerId: CustomerId;
  readonly contactId: ContactId | null;
  readonly language: Language;
  /** What of the account they get to, if that is not all of it. */
  readonly limit: typeof Reach.OnlyWebsite.Service;
  /** Whether the address is that of somebody who signs in there, and not only written down in the account. */
  readonly isProven: boolean;
}

/**
 * As whom someone can write: for their own accounts, and for those whose
 * owners let them ask for support. They are known by the address that stands
 * in an account, and by the one with which they sign in.
 */
const sendersFrom = Effect.fnUntraced(function* (email: Email) {
  const { read } = yield* Database;
  const { now, today } = yield* Office;
  const isOpen = { status: { ne: "closed" } } as const;
  const own = yield* read.query.customers.findMany({
    where: { ...isOpen, OR: [{ email }, { owner: { email } }] },
    columns: { id: true, language: true },
    with: { owner: proof },
    orderBy: { id: "asc" },
  });
  const others = yield* read.query.contacts.findMany({
    where: { customer: isOpen, OR: [{ email }, { user: { email } }] },
    columns: { id: true, customerId: true, language: true, rights: true, grants: true },
    with: { user: proof },
    orderBy: { id: "asc" },
  });
  return [
    ...Array.map(own, ({ id, language, owner }): Sender => ({
      customerId: id,
      contactId: null,
      language,
      limit: null,
      isProven: isReached(email, owner),
    })),
    ...pipe(
      others,
      Array.filter(
        (contact) => Array.contains(permissionsAt(contact, now), "support") && !isOver(contact.rights, today),
      ),
      Array.map(({ customerId, id, language, rights, user }): Sender => ({
        customerId,
        contactId: id,
        language,
        limit: Reach.limitOf(id, rights),
        isProven: isReached(email, user),
      })),
    ),
  ];
});

/** The ticket that a message answers. What looks like a number may be a part of the subject, so that the thread counts then. */
const ticketOf = Effect.fnUntraced(function* ({ number, thread }: Letter) {
  const numbered = Option.isNone(number) ? undefined : yield* Support.findNamed({ number: number.value });
  if (numbered !== undefined || Option.isNone(thread)) return Option.fromUndefinedOr(numbered);
  return Option.fromUndefinedOr(yield* Support.findNamed({ id: thread.value }));
});

/** Who the sender of a message is in a ticket, if they have a part in it. */
const partIn = Effect.fnUntraced(function* (
  { copies, customerId, guestEmail, number }: Support.Ticket,
  { from, isDoubtful: isForged }: Letter,
  senders: ReadonlyArray<Sender>,
): Effect.fn.Return<Option.Option<Support.Author>, never, Database> {
  if (isForged) return Option.none();
  const sender = yield* Effect.findFirst(senders, (each) =>
    each.customerId === customerId
      ? Effect.provideService(Reach.holds(customerId, "ticket", { number }), Reach.OnlyWebsite, each.limit)
      : Effect.succeed(false),
  );
  if (Option.isSome(sender)) return Option.some({ author: "customer", contactId: sender.value.contactId });
  if (guestEmail === from) return Option.some({ author: "guest", sender: null });
  return Array.some(copies, ({ email }) => email === from)
    ? Option.some({ author: "guest", sender: from })
    : Option.none();
});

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
  const named = { id: { in: Array.map(genuine, Struct.get("ticketId")) } };
  const tickets = yield* read.query.tickets.findMany({
    columns: { id: true, number: true },
    where: { OR: [named, { aliases: named }], departmentId: department.value.id },
    with: { aliases: { columns: { id: true, number: true } } },
  });
  return pipe(
    genuine,
    Array.findFirst(({ ticketId }) =>
      Array.findFirst(tickets, (ticket) => {
        const names = [ticket, ...ticket.aliases];
        return (
          Array.some(names, ({ id }) => id === ticketId) &&
          Option.match(number, {
            onNone: () => true,
            onSome: (value) => Array.some(names, (name) => name.number === value),
          })
        );
      }),
    ),
    Option.map(({ id: ticketId }) => ({ adminId: admin.id, ticketId })),
  );
});

/** Puts what an administrator has written into the ticket, unless somebody else works on it by now, whose work they do not see. */
const answerAs = (adminId: AdminId, ticketId: TicketId, message: string, files: ReadonlyArray<StoredFile>) =>
  Support.answerByMail(ticketId, message, files).pipe(
    Effect.provideService(Actor, inPerson(adminId)),
    Effect.map((replyId) => Option.some({ outcome: "answered", ticketId, replyId } satisfies Incoming.Verdict)),
    Effect.catchTag("NotFound", () => Effect.succeedNone),
  );

const inAccount = (customerId: CustomerId | null) =>
  Predicate.isNull(customerId) ? <A, E, R>(effect: Effect.Effect<A, E, R>) => effect : withAccount(customerId);

/** Puts a letter into the ticket that it answers, or into a new one. */
const file = Effect.fnUntraced(function* (
  arrival: Incoming.Arrival,
  letter: Letter,
  department: Option.Option<Department>,
  own: Own,
  files: ReadonlyArray<StoredFile>,
) {
  const { settings } = yield* Office;
  const { from, languages, message, name, subject } = letter;
  const colleague = yield* colleagueOf(letter, department);
  if (Option.isSome(colleague)) {
    const { adminId, ticketId } = colleague.value;
    // Nothing but the notice would go to the customer.
    if (Option.isNone(letter.answer)) return yield* refuse("empty", ticketId);
    const answer = yield* answerAs(adminId, ticketId, letter.answer.value, files);
    if (Option.isSome(answer)) return answer.value;
  }
  if (Array.contains(own.addresses, from)) return yield* ignore("own");
  const filter = yield* Incoming.filterFor({ ...arrival, sender: from });
  if (Option.isSome(filter)) return yield* ignore("filtered", filter.value.value);
  if (yield* Incoming.sendsMany(from)) return yield* ignore("too_many");
  const senders = letter.isDoubtful ? [] : yield* sendersFrom(from);
  // Whoever writes under the address of a customer would have the answers sent to themselves.
  const copies = settings.copiesByMail && letter.isGenuine ? letter.others : [];
  const ticket = yield* ticketOf(letter);
  if (Option.isSome(ticket)) {
    const { customerId, id: ticketId, state } = ticket.value;
    const author = yield* partIn(ticket.value, letter, senders);
    if (Option.isNone(author)) {
      const replyId = yield* Support.hold(ticketId, from, { message }, files);
      return { outcome: "held", ticketId, replyId } satisfies Incoming.Verdict;
    }
    if (state.meaning === "done" && !settings.reopenByMail) return yield* refuse("ticket_closed", ticketId);
    const replyId = yield* inAccount(customerId)(
      Support.receive(ticket.value, author.value, { message }, files, copies),
    );
    return { outcome: "answered", ticketId, replyId } satisfies Incoming.Verdict;
  }
  if (Option.isNone(department)) return yield* refuse("no_department");
  const question = { departmentId: department.value.id, subject, message };
  if (!department.value.opensByMail) return yield* refuse("replies_only");
  if (!Array.isReadonlyArrayNonEmpty(senders) && department.value.customersOnly) return yield* refuse("customers_only");
  // Nothing says for which of several accounts someone writes. It is asked for the one that they have had the longest.
  // Others can write any address into their account, and do not get to read what is sent from there.
  const sender = Array.findFirst(senders, ({ isProven }) => isProven);
  const opened = yield* Option.match(sender, {
    onNone: () =>
      Support.begin(
        { guestName: name, guestEmail: from, language: languageFor(languages, settings.language) },
        { author: "guest", sender: null },
        { ...question, copies },
        files,
      ),
    onSome: (who) =>
      withAccount(who.customerId)(
        Support.begin(who, { author: "customer", contactId: who.contactId }, { ...question, copies }, files),
      ),
  });
  return { outcome: "opened", ticketId: opened.id, replyId: opened.replyId } satisfies Incoming.Verdict;
});

/** The account asks, or one of its contacts for it. */
const byCustomer = (contactId: ContactId | null) =>
  Effect.map(Support.ownerOf(contactId), (owner) => ({ owner, author: { author: "customer", contactId } as const }));

/** Whose ticket a mail becomes that staff have read, who its author is, and whether they need copies to take part. */
const askerOf = Effect.fnUntraced(function* (sender: Email, name: string, keepsSender: boolean) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const able = Array.findFirst(yield* sendersFrom(sender), ({ customerId }) => customerId === customer.id);
  if (Option.isSome(able)) return { ...(yield* byCustomer(able.value.contactId)), copies: [] };
  const before = yield* read.query.contacts.findFirst({
    where: { customerId: customer.id, email: sender },
    columns: { id: true },
  });
  const contactId =
    before === undefined && keepsSender
      ? yield* Contacts.add({
          ...Contacts.unknown,
          name,
          email: sender,
          language: customer.language,
          rights: null,
        })
      : (before?.id ?? null);
  return contactId === null
    ? { owner: yield* Support.ownerOf(null), author: { author: "guest", sender } as const, copies: [sender] }
    : { ...(yield* byCustomer(contactId)), copies: [sender] };
});

/**
 * Makes a ticket of a mail that nobody got to read, for whoever staff say that it is from. All goes on as if it had come
 * through, so that what a stranger has written stays plain text. Its files are not there any more.
 */
export const openFrom = Effect.fn("Inbound.openFrom")(function* (id: IncomingMailId, input: TicketFromMail) {
  const { asker, assigneeId, departmentId, priority } = input;
  const { settings } = yield* Office;
  const { message, sender, senderName, subject } = yield* Incoming.takeUp(id);
  const question = questionIn(withoutTags(subject), message);
  if (Predicate.isNull(sender) || Option.isNone(question)) return yield* forbid("mail_incomplete");
  if (Predicate.isNotNull(assigneeId)) yield* Colleagues.requireAble(assigneeId, "Ticket");
  const name = senderName === "" ? sender : senderName;
  const begun = (owner: Support.Owner, author: Support.Author, copies: ReadonlyArray<Email>) =>
    Support.begin(owner, author, { ...question.value, departmentId, priority, assigneeId, copies }, []).pipe(
      Effect.provideService(Actor, { _tag: "Mail" }),
    );
  const opened = yield* asker._tag === "Guest"
    ? begun({ guestName: name, guestEmail: sender, language: settings.language }, { author: "guest", sender: null }, [])
    : withAccount(asker.id)(
        Effect.flatMap(askerOf(sender, name, asker.keepsSender), ({ author, copies, owner }) =>
          begun(owner, author, copies),
        ),
      );
  const { id: ticketId, number, replyId } = opened;
  yield* Incoming.opened(id, { ticketId, replyId });
  if (Predicate.isNotNull(assigneeId) && (yield* actingAdmin) !== assigneeId) {
    yield* Support.tellAssignee(ticketId, assigneeId);
  }
  yield* audit(
    { _tag: "TicketMailAdmitted", ...Support.referenceOf(opened), sender },
    asker._tag === "Guest" ? null : asker.id,
  );
  return { id: ticketId, number };
});

/** The mailbox in which wsctl has found a message. */
export interface Origin {
  readonly accountId: MailAccountId;
  /** Everything that arrives there is for one department, whatever address it was written to. */
  readonly departmentId: DepartmentId;
  readonly address: Email;
  /** What is written down together with what became of the message. */
  readonly alongside: Effect.Effect<unknown, Failure, Writer>;
}

/** What a sender is told by mail. Of the rest there is no sender, or the message was not for anybody here. */
const worthAnAnswer: ReadonlyArray<RefusedMail> = [
  "too_large",
  "empty",
  "customers_only",
  "replies_only",
  "ticket_closed",
];
/** Somebody can write under the address of another, who shall not get any number of mails for that. */
const mostAnswers = 3;

/** Tells the sender of a message from a mailbox that nobody reads it, as a mail server would do. */
const giveBack = Effect.fnUntraced(function* ({ sender, subject }: Incoming.Arrival, reason: RefusedMail) {
  if (Predicate.isNull(sender) || !Array.contains(worthAnAnswer, reason)) return;
  if ((yield* Incoming.refusedToday(sender)) >= mostAnswers) return;
  yield* Jobs.mail({ _tag: "Addresses", customerId: null, to: [sender] }, { _tag: "MailRefused", subject, reason });
});

const nothing = { sender: null, senderName: "", recipient: null, subject: "", message: "", answers: null };

/** Reads a message and files it, unless it is of no use. The log has it in any case. */
const take = Effect.fn("Inbound.take")(function* (bytes: Uint8Array, isWhole: boolean, origin: Origin | null) {
  const { settings } = yield* office;
  const { read } = yield* Database;
  const departments = yield* read.query.departments.findMany({
    columns: { id: true, customersOnly: true, opensByMail: true },
    with: { addresses: { columns: { address: true } } },
  });
  const accounts = yield* read.query.mailAccounts.findMany({ columns: { address: true } });
  // What wsctl sends to a department comes back if the department has no other mailbox.
  const own: Own = {
    name: settings.companyName,
    addresses: Array.flatMap(
      [
        settings.companyEmail,
        ...Array.map(
          [...Array.flatMap(departments, ({ addresses }) => addresses), ...accounts],
          ({ address }) => address,
        ),
      ],
      (address) => Array.fromNullishOr(address),
    ),
  };
  const record = (arrival: Incoming.Arrival, verdict: Incoming.Verdict) =>
    Effect.andThen(
      Incoming.record(arrival, verdict, origin?.accountId ?? null),
      Predicate.isNull(origin) ? Effect.void : origin.alongside,
    );
  /** Enters a message in the log that has no other place. */
  const enter = (arrival: Incoming.Arrival, { verdict }: Unfiled, isTrusted: boolean) =>
    operation(
      Effect.gen(function* () {
        if (Predicate.isNotNull(origin) && isTrusted && verdict.outcome === "refused") {
          yield* giveBack(arrival, verdict.reason);
        }
        yield* record(arrival, verdict);
        return verdict;
      }),
    );

  const parsed = yield* Effect.option(parse(bytes));
  if (Option.isNone(parsed)) {
    const departmentId = origin?.departmentId ?? null;
    return yield* enter({ ...nothing, departmentId }, refuse("unreadable"), false);
  }
  const mail = parsed.value;
  const department = Predicate.isNull(origin)
    ? departmentOf(mail, departments)
    : pipe(
        Array.findFirst(departments, ({ id }) => id === origin.departmentId),
        Option.map((found): Department => ({ ...found, address: origin.address })),
      );
  const arrival = yield* arrivalOf(mail, department);
  /** Notes that a mail came back. One that nobody here has sent is ignored as whatever else a program writes. */
  const noteReturned = Effect.fnUntraced(function* (returned: Returns.Returned) {
    const { verdict } = (yield* Returns.note(returned)) ? ignore("returned") : ignore("automatic");
    yield* record(arrival, verdict);
    return verdict;
  });
  const filing = Effect.gen(function* () {
    const returned = Returns.returnedIn(mail);
    if (Option.isSome(returned)) return yield* operation(noteReturned(returned.value));
    if (isAutomatic(mail)) return yield* ignore("automatic");
    if (!isWhole) return yield* refuse("too_large");
    const uploads = uploadsOf(mail, settings);
    const letter = yield* letterOf(mail, arrival, uploads, own);
    return yield* withFiles(
      uploads,
      (files) =>
        operation(Effect.tap(file(arrival, letter, department, own, files), (verdict) => record(arrival, verdict))),
      "attachments",
    );
  });
  return yield* Effect.catchTag(filing, "Unfiled", (unfiled) => enter(arrival, unfiled, !isDoubtful(mail)));
});

/** Takes in a message of RFC 5322 for the departments. */
export const receive = Effect.fn("Inbound.receive")(
  <E, R>(content: Stream.Stream<Uint8Array, E, R>) =>
    Effect.gen(function* () {
      const isCut = yield* Ref.make(false);
      const bytes = yield* Stream.mkUint8Array(
        Stream.limitBytes(content, largestMessage, () => Stream.fromEffectDrain(Ref.set(isCut, true))),
      );
      const verdict = yield* (yield* Ref.get(isCut))
        ? take(bytes.subarray(0, beginning), false, null)
        : take(bytes, true, null);
      return verdict.outcome === "refused" ? yield* new Undeliverable({ reason: verdict.reason }) : undefined;
    }),
  Effect.provideService(Actor, { _tag: "Mail" }),
);

/** Takes in a message that was in a mailbox, or the beginning of one that is too large. */
export const takeFrom = Effect.fn("Inbound.takeFrom")(
  (origin: Origin, bytes: Uint8Array, isWhole: boolean) => take(bytes, isWhole, origin),
  Effect.provideService(Actor, { _tag: "Mail" }),
);

/**
 * Tells the mail server in its terms what went wrong, even if it was that the database could not be reached. A mail
 * server that gives up puts all that a program has said into its answer to the sender, so what is broken is only said
 * to whoever asks for it.
 */
export const forMailServers = <A, E, R>(receiving: Effect.Effect<A, E, R>) =>
  Effect.catchCause(receiving, (cause): Effect.Effect<never, Postponed | Undeliverable> => {
    const refusal = Option.filter(Cause.findErrorOption(cause), Schema.is(Undeliverable));
    return Option.isSome(refusal)
      ? Effect.fail(refusal.value)
      : Effect.andThen(Effect.logDebug("A mail could not be filed.", cause), Effect.fail(new Postponed()));
  });
