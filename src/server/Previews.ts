/** How the words of a mail would look before anybody gets it: with made-up facts, or with those of a mail that went out. */
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Record, Schema, String, Struct } from "effect";

import type { EmailLogId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { isAnswerable, isOpen, letsIn, type Purpose, Topic } from "#domain/Message";
import { companyCountry } from "#domain/Settings";
import {
  type Attempt,
  type Known,
  keyed,
  lists,
  type Specimen,
  type TemplateName,
  type Variable,
  variablesOf,
} from "#domain/Templates";

import * as CustomFields from "./CustomFields.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { each, isList, textOf } from "./mail/Facts.ts";
import { usualPages } from "./mail/Foot.ts";
import { compose } from "./mail/Letter.ts";
import * as Samples from "./mail/Samples.ts";
import { check } from "./mail/Template.ts";
import { sendTrial, whoAsks } from "./mail/Trial.ts";
import { outgoing } from "./MailAccounts.ts";
import { asked, first, Office } from "./Operation.ts";
import * as Postman from "./Postman.ts";
import * as Sight from "./Sight.ts";
import { Site } from "./Site.ts";
import * as Templates from "./Templates.ts";
import { wordingFor } from "./Wording.ts";

const { customers, emailLogs } = tables;

/** So many are offered. */
const offered = 10;

const isTopic = Schema.is(Topic);

/** The mails of the log that say what words are for, among those that whoever acts may read. */
const sentFor = Effect.fnUntraced(function* (purpose: Purpose) {
  const isSeen = yield* Sight.ofMails;
  return and(
    isTopic(purpose)
      ? and(eq(emailLogs.message, "Custom"), sql`${emailLogs.content} -> 'about' ->> '_tag' = ${purpose}`)
      : eq(emailLogs.message, purpose),
    eq(emailLogs.isOwn, true),
    isNotNull(emailLogs.content),
    isNotNull(emailLogs.sentAt),
    isSeen(emailLogs),
  );
});

/** The last mails to customers with whose facts words can be tried. */
export const specimens = Effect.fn("Previews.specimens")(function* (purpose: Purpose) {
  // What let somebody in is not kept.
  if (!isTopic(purpose) && letsIn(purpose)) return [];
  const { read } = yield* Database;
  const found = yield* (
    read
      .select({ id: emailLogs.id, mailId: emailLogs.mailId, customer: customers.name, subject: emailLogs.subject })
      .from(emailLogs)
      .innerJoin(customers, eq(customers.id, emailLogs.customerId))
      .where(yield* sentFor(purpose))
      .orderBy(desc(emailLogs.sentAt), desc(emailLogs.id))
      // One mail can have gone to several people of an account.
      .limit(3 * offered)
  );
  return Array.map(
    Array.take(
      Array.dedupeWith(found, (one, other) => one.mailId === other.mailId),
      offered,
    ),
    Struct.omit(["mailId"]),
  ) satisfies ReadonlyArray<Specimen>;
});

/** Words with the facts of a mail that went out, as they are now, for its owner. */
const asSent = Effect.fnUntraced(function* (id: EmailLogId, { draft, language, purpose }: Omit<Attempt, "specimen">) {
  const { read } = yield* Database;
  const { content, customerId } = yield* asked(
    first(
      read
        .select({ content: emailLogs.content, customerId: emailLogs.customerId })
        .from(emailLogs)
        .where(and(eq(emailLogs.id, id), yield* sentFor(purpose))),
    ),
  );
  if (content === null || customerId === null || !isOpen(content)) return yield* refuse("mail_for_one_person");
  const recipient = { _tag: "Again", customerId, to: { _tag: "Owner" }, language } as const;
  const found = yield* Postman.inOtherWords({ recipient, message: content }, { [language]: draft });
  return Option.isSome(found) ? found.value : yield* refuse("mail_without_reader");
});

/** Who reads words that are only tried. */
interface Reader {
  readonly name: string;
  readonly timeZone: string | null;
}

const madeUp = Effect.fnUntraced(function* ({ draft, language, purpose }: Omit<Attempt, "specimen">, reader: Reader) {
  const { settings } = yield* Office;
  const { url } = yield* Site;
  const isAboutTicket = Array.contains(variablesOf(purpose), "ticket");
  const wording = wordingFor({ language, region: companyCountry(settings), timeZone: reader.timeZone }, settings);
  return compose(
    {
      purpose,
      draft,
      facts: yield* Samples.facts(wording),
      reader: reader.name,
      ticket: isAboutTicket ? Samples.ticketNumber : undefined,
      isAnswerable: isAboutTicket && isAnswerable(purpose),
      foot: yield* usualPages({ isOwner: true, isCustomer: true }),
    },
    wording,
    settings,
    url,
  );
});

/** Somebody made up, who reads a language. */
const somebody = Effect.fnUntraced(function* ({ language }: Pick<Attempt, "language">) {
  const { settings } = yield* Office;
  const { messages } = wordingFor({ language, region: null, timeZone: null }, settings);
  return { name: messages.mail.sample.name, timeZone: null };
});

const written = Effect.fnUntraced(function* ({ specimen, ...words }: Attempt, reader: Reader) {
  yield* check(words.draft, variablesOf(words.purpose));
  return yield* specimen === null ? madeUp(words, reader) : asSent(specimen, words);
});

/** What words would look like. */
export const preview = Effect.fn("Previews.preview")(function* (words: Attempt) {
  const { rendition } = yield* written(words, yield* somebody(words));
  return rendition;
});

/** What a mail of wsctl looks like, in the words that it has at the moment. */
export const sample = Effect.fn("Previews.sample")(function* (purpose: TemplateName, language: Language) {
  const { drafts } = yield* Templates.view(purpose);
  const { rendition } = yield* madeUp({ purpose, language, draft: drafts[language] }, yield* somebody({ language }));
  return rendition;
});

/** Sends words to the administrator who asks for that. */
export const sendTest = Effect.fn("Previews.sendTest")(function* (words: Attempt) {
  const admin = yield* whoAsks;
  const { rendition } = yield* written(words, admin);
  yield* sendTrial(yield* outgoing, admin, words.language, rendition);
});

const entriesOf: Readonly<Record<string, ReadonlyArray<Variable>>> = lists;

/** What words can say, and what that is at the moment. */
export const known = Effect.fn("Previews.known")(function* (words: Omit<Attempt, "draft">) {
  const { settings } = yield* Office;
  const { format } = wordingFor({ language: words.language, region: null, timeZone: null }, settings);
  const { facts } = yield* written({ ...words, draft: { subject: "", body: "" } }, yield* somebody(words));
  const texts = each(facts, textOf);
  const variables = variablesOf(words.purpose);
  const own = Array.contains(variables, "fields")
    ? yield* CustomFields.askedFields({ _tag: "Customers" }, "customer")
    : [];
  const filled = texts["fields"];
  return [
    ...Array.map(
      Array.filter(variables, (variable) => !Array.contains(keyed, variable)),
      (name): Known => {
        const told = texts[name] ?? "";
        if (Predicate.isString(told)) return { name, label: null, value: told };
        // Of each entry of a list, what it is called comes first.
        const [called = ""] = entriesOf[name] ?? [];
        const entries = isList(told) ? Array.map(told, (entry) => entry[called] ?? "") : [];
        return { name, label: null, value: format.list(Array.filter(entries, String.isNonEmpty)) };
      },
    ),
    // Passwords are never in a mail.
    ...Array.map(
      Array.filter(own, ({ shape }) => shape._tag !== "Password"),
      ({ key, name }): Known => ({
        name: `fields.${key}`,
        label: name,
        value: Predicate.isReadonlyObject(filled)
          ? Option.getOrElse(Option.filter(Record.get(filled, key), Predicate.isString), () => "")
          : "",
      }),
    ),
  ];
});
