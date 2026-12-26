/**
 * The templates of the mails. Those of wsctl have words that operators replace
 * in any language, and they can have others of their own.
 */
import { and, count, desc, eq, gte, inArray, isNull, max, notInArray, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Equal, Function, Option, Record, Schema, String, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { TemplateId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { type Draft, type Drafts, isAnswerable, kinds, letsIn, type MessageName, type Topic } from "#domain/Message";
import { companyCountry } from "#domain/Settings";
import { maxAttachments } from "#domain/Support";
import {
  type Attempt,
  type Beginning,
  countedDays,
  type Lately,
  type DeliveryInput,
  facts,
  type OwnTemplateEdit,
  type OwnTemplateInput,
  type OwnTemplateView,
  type TemplateEntry,
  type TemplateKey,
  TemplateName,
  type TemplatesChange,
  type TemplateVersion,
  type TemplateView,
  usualDelivery,
  variablesOf,
} from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";

import { actingAdmin } from "./Actor.ts";
import type { StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given } from "./database/Search.ts";
import { refuse } from "./Ledger.ts";
import { usualPages } from "./mail/Foot.ts";
import { compose } from "./mail/Letter.ts";
import * as Samples from "./mail/Samples.ts";
import { check, checkAll, inUse } from "./mail/Template.ts";
import { sendTrial, whoAsks } from "./mail/Trial.ts";
import { outgoing } from "./MailAccounts.ts";
import { asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import { Site } from "./Site.ts";
import { wordingFor } from "./Wording.ts";

const { emailLogs, mailTemplates, templateFiles, templateVersions } = tables;

type Row = typeof mailTemplates.$inferSelect;
const unchanged: Pick<Row, "delivery" | "disabled" | "drafts"> = {
  delivery: usualDelivery,
  disabled: false,
  drafts: {},
};

const files = { columns: { id: true, name: true, size: true }, orderBy: { id: "asc" } } as const;

const originalOf = (message: TemplateName, language: Language): Draft => catalogs[language].mail.draft[message];

const unused: Lately = { sent: 0, lastAt: null };

/** How many mails went out lately, by what is said to tell them apart. */
const sentLately = Effect.fnUntraced(function* <Key extends typeof emailLogs.message | typeof emailLogs.templateId>(
  key: Key,
  which: SQL | undefined,
) {
  const { read } = yield* Database;
  const from = DateTime.subtract(yield* DateTime.now, { days: countedDays });
  const counted = yield* read
    .select({ key, sent: count(), lastAt: max(emailLogs.sentAt) })
    .from(emailLogs)
    .where(and(which, gte(emailLogs.sentAt, from)))
    .groupBy(key);
  return (wanted: MessageName | TemplateId): Lately =>
    Option.match(
      Array.findFirst(counted, (one) => one.key === wanted),
      { onNone: () => unused, onSome: Struct.pick(["sent", "lastAt"]) },
    );
});

/** What there is to say of messages in a list: which words wsctl has changed since, and how many mails went out. */
const entries = Effect.fnUntraced(function* (messages: ReadonlyArray<TemplateName>) {
  const { read } = yield* Database;
  const changed = yield* read
    .select()
    .from(mailTemplates)
    .where(inArray(mailTemplates.message, [...messages]));
  const looked = yield* read
    .selectDistinctOn(
      [templateVersions.templateId, templateVersions.language],
      Struct.pick(templateVersions, ["templateId", "language", "original"]),
    )
    .from(templateVersions)
    .where(
      inArray(
        templateVersions.templateId,
        Array.map(changed, ({ id }) => id),
      ),
    )
    .orderBy(templateVersions.templateId, templateVersions.language, desc(templateVersions.id));
  // What a template of the operator said in its place counts there.
  const lately = yield* sentLately(
    emailLogs.message,
    and(inArray(emailLogs.message, [...messages]), isNull(emailLogs.templateId)),
  );
  return Array.map(messages, (message): TemplateEntry => {
    const template = Array.findFirst(changed, (one) => one.message === message);
    const { disabled, drafts } = Option.getOrElse(template, () => unchanged);
    const replaced = Array.filter(Language.literals, (language) => drafts[language] !== undefined);
    const isBehind = (language: Language) =>
      Array.some(
        looked,
        ({ original, ...one }) =>
          one.language === language &&
          Option.exists(template, ({ id }) => id === one.templateId) &&
          original !== null &&
          !Equal.equals(original, originalOf(message, language)),
      );
    return {
      message,
      kind: kinds[message],
      replaced,
      behind: Array.filter(replaced, isBehind),
      disabled,
      lately: lately(message),
    };
  });
});

/** The messages of wsctl. */
export const list = entries(TemplateName.literals);

/** The words of a message as they are used now, in every language. */
export const view = Effect.fn("Templates.view")(function* (message: TemplateName) {
  const { read } = yield* Database;
  const changed = yield* read.query.mailTemplates.findFirst({ where: { message }, with: { files } });
  const { delivery, drafts } = changed ?? unchanged;
  return {
    ...(yield* known(first(entries([message])))),
    variables: variablesOf(message),
    drafts: Record.map(catalogs, (_, language) => inUse(message, drafts, language)),
    originals: Record.map(catalogs, (_, language) => originalOf(message, language)),
    delivery,
    files: changed?.files ?? [],
  } satisfies TemplateView;
});

/**
 * The messages of wsctl whose words can begin a mail about a topic: they say
 * nothing that the topic lacks, are not for staff, and let nobody in.
 */
export const beginnings = Effect.fn("Templates.beginnings")(function* (topic: Topic) {
  const variables = variablesOf(topic);
  const fitting = Array.filter(
    TemplateName.literals,
    (name) =>
      kinds[name] !== "staff" &&
      !letsIn(name) &&
      Array.every(facts[name], (variable) => Array.contains(variables, variable)),
  );
  return yield* Effect.forEach(fitting, (name) =>
    Effect.map(view(name), ({ drafts, message }): Beginning => ({ message, drafts })),
  );
});

const titleOf = (message: TemplateName) => Effect.map(officeWording, ({ messages }) => messages.mail.title[message]);

const auditTemplate = (name: string) => audit({ _tag: "RecordSaved", record: "template", name });

/**
 * Keeps the words of a template from now on, in the languages in which they are others than before. Those of a message
 * are kept as well if wsctl says something else than when somebody last looked at them, as somebody has just done so.
 */
const keepVersions = Effect.fnUntraced(function* (
  templateId: TemplateId,
  drafts: Drafts,
  originalIn: (language: Language) => Draft | null,
) {
  const writer = yield* Writer;
  const adminId = yield* actingAdmin;
  yield* Effect.forEach(
    Array.filter(Language.literals, (language) => drafts[language] !== undefined),
    Effect.fnUntraced(function* (language) {
      const draft = drafts[language];
      const original = originalIn(language);
      const last = yield* writer.query.templateVersions.findFirst({
        where: { templateId, language },
        columns: { draft: true, original: true },
        orderBy: { id: "desc" },
      });
      if (draft === undefined || Equal.equals(last, { draft, original })) return;
      yield* writer.insert(templateVersions).values({ templateId, language, draft, original, adminId });
    }),
    { discard: true },
  );
});

/** Replaces the words of a message in one language. */
export const save = Effect.fn("Templates.save")(function* (message: TemplateName, language: Language, draft: Draft) {
  const writer = yield* Writer;
  yield* check(draft, variablesOf(message));
  const { id } = yield* known(
    first(
      writer
        .insert(mailTemplates)
        .values({ message, drafts: { [language]: draft } })
        .onConflictDoUpdate({
          target: mailTemplates.message,
          set: { drafts: sql`${mailTemplates.drafts} || excluded.drafts` },
        })
        .returning({ id: mailTemplates.id }),
    ),
  );
  yield* keepVersions(id, { [language]: draft }, (each) => originalOf(message, each));
  yield* auditTemplate(yield* titleOf(message));
});

/** Goes back to the words of wsctl. */
export const reset = Effect.fn("Templates.reset")(function* (message: TemplateName, language: Language) {
  const writer = yield* Writer;
  yield* writer
    .update(mailTemplates)
    .set({ drafts: sql`${mailTemplates.drafts} - ${language}::text` })
    .where(eq(mailTemplates.message, message));
  yield* auditTemplate(yield* titleOf(message));
});

/** Has a message sent, or not any more. */
const mark = Effect.fn("Templates.mark")(function* (message: TemplateName, disabled: boolean) {
  const writer = yield* Writer;
  yield* writer
    .insert(mailTemplates)
    .values({ message, disabled })
    .onConflictDoUpdate({ target: mailTemplates.message, set: { disabled } });
  yield* auditTemplate(yield* titleOf(message));
});

/** Has messages sent or not, or say again in every language what wsctl says. */
export const change = Effect.fn("Templates.change")(function* ({ change: wanted, messages }: TemplatesChange) {
  const writer = yield* Writer;
  if (wanted !== "restore") {
    yield* Effect.forEach(messages, (message) => mark(message, wanted === "off"), { discard: true });
    return;
  }
  const isChanged = and(inArray(mailTemplates.message, [...messages]), sql`${mailTemplates.drafts} <> '{}'`);
  const restored = yield* writer
    .update(mailTemplates)
    .set({ drafts: {} })
    .where(isChanged)
    .returning({ message: mailTemplates.message });
  yield* Effect.forEach(
    Array.flatMap(restored, ({ message }) => Array.fromNullishOr(message)),
    (message) => Effect.flatMap(titleOf(message), auditTemplate),
    { discard: true },
  );
});

/** A template of the operator's own. */
const ownRecord = Effect.fnUntraced(function* (id: TemplateId) {
  const { read } = yield* Database;
  const { name, topic } = yield* asked(read.query.mailTemplates.findFirst({ where: { id } }));
  if (name === null || topic === null) return yield* new NotFound();
  return { id, name, topic };
});

const isMessage = Schema.is(TemplateName);

/** The record of a template, and what it is called. That of a message is only there once something about it is changed. */
const recordOf = Effect.fnUntraced(function* (template: TemplateKey) {
  if (!isMessage(template)) return yield* ownRecord(template);
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(mailTemplates)
        .values({ message: template })
        .onConflictDoUpdate({ target: mailTemplates.message, set: { message: template } })
        .returning({ id: mailTemplates.id }),
    ),
  );
  return { id, name: yield* titleOf(template) };
});

/** Decides who sends the mails of a template, who gets them besides, and which files go along. */
export const deliver = Effect.fn("Templates.deliver")(function* (
  template: TemplateKey,
  { files: kept, ...delivery }: DeliveryInput,
  added: ReadonlyArray<StoredFile>,
) {
  const writer = yield* Writer;
  const { id, name } = yield* recordOf(template);
  yield* writer.update(mailTemplates).set({ delivery }).where(eq(mailTemplates.id, id));
  yield* writer
    .delete(templateFiles)
    .where(and(eq(templateFiles.templateId, id), notInArray(templateFiles.id, [...kept])));
  if (Array.isReadonlyArrayNonEmpty(added)) {
    yield* writer.insert(templateFiles).values(Array.map(added, (file) => ({ ...file, templateId: id })));
  }
  const all = yield* writer.$count(templateFiles, eq(templateFiles.templateId, id));
  if (all > maxAttachments) return yield* refuse("attachments_too_many");
  return yield* auditTemplate(name);
});

/** The templates that say something, in any language. */
export const saying = Effect.fn("Templates.saying")(function* (text: string) {
  const { read } = yield* Database;
  const kept = yield* read.query.mailTemplates.findMany({ columns: { id: true, message: true, drafts: true } });
  const wanted = String.toLowerCase(text);
  const isSaid = (draftIn: (language: Language) => Draft | undefined) =>
    Array.some(Language.literals, (language) => {
      const { body = "", subject = "" } = draftIn(language) ?? {};
      return String.includes(wanted)(String.toLowerCase(`${subject}\n${body}`));
    });
  const messages = Array.filter(TemplateName.literals, (name) => {
    const { drafts } = Array.findFirst(kept, ({ message }) => message === name).pipe(Option.getOrElse(() => unchanged));
    return isSaid((language) => inUse(name, drafts, language));
  });
  const ownOnes = Array.filter(
    kept,
    ({ drafts, message }) => message === null && isSaid((language) => drafts[language]),
  );
  return [...messages, ...Array.map(ownOnes, ({ id }): TemplateKey => id)];
});

/** How many of the versions of a template are shown. */
const shownVersions = 100;

/** What a template has said in each language, the newest first. */
export const versions = Effect.fn("Templates.versions")(function* (template: TemplateKey) {
  const { read } = yield* Database;
  const isMeant = isMessage(template) ? { message: template } : { id: template };
  const found = yield* read.query.mailTemplates.findFirst({ where: isMeant, columns: { id: true } });
  if (found === undefined) return isMessage(template) ? [] : yield* new NotFound();
  const kept = yield* read.query.templateVersions.findMany({
    where: { templateId: found.id },
    columns: { id: true, language: true, draft: true, createdAt: true },
    with: { admin: { columns: { name: true } } },
    orderBy: { id: "desc" },
    limit: shownVersions,
  });
  return Array.map(kept, ({ admin, ...version }): TemplateVersion => ({ ...version, admin: admin?.name ?? null }));
});

const attempt = Effect.fnUntraced(function* (
  { draft, language, purpose }: Attempt,
  reader: { readonly name: string; readonly timeZone: string | null },
) {
  const { settings } = yield* Office;
  const { url } = yield* Site;
  const variables = variablesOf(purpose);
  yield* check(draft, variables);
  const wording = wordingFor({ language, region: companyCountry(settings), timeZone: reader.timeZone }, settings);
  return compose(
    {
      purpose,
      draft,
      facts: yield* Samples.facts(wording),
      reader: reader.name,
      ticket: Array.contains(variables, "ticket") ? Samples.ticketNumber : undefined,
      isAnswerable: Array.contains(variables, "ticket") && isAnswerable(purpose),
      foot: yield* usualPages({ isOwner: true, isCustomer: true }),
    },
    wording,
    settings,
    url,
  ).rendition;
});

/** What words would look like, with made-up facts. */
export const preview = Effect.fn("Templates.preview")(function* (words: Attempt) {
  const { settings } = yield* Office;
  const { messages } = wordingFor({ language: words.language, region: null, timeZone: null }, settings);
  return yield* attempt(words, { name: messages.mail.sample.name, timeZone: null });
});

/** Sends words, with made-up facts, to the administrator who asks for that. */
export const sendTest = Effect.fn("Templates.sendTest")(function* (words: Attempt) {
  const admin = yield* whoAsks;
  yield* sendTrial(yield* outgoing, admin, words.language, yield* attempt(words, admin));
});

/** The products that use a template of the operator's own. */
const used = { columns: { id: true, name: true }, orderBy: { position: "asc" } } as const;

const owned = Effect.fnUntraced(function* (wanted: { readonly id?: TemplateId; readonly topic?: Topic | undefined }) {
  const { read } = yield* Database;
  const found = yield* read.query.mailTemplates.findMany({
    where: { id: given(wanted.id), name: { isNotNull: true }, topic: given(wanted.topic) },
    with: { files, welcomes: used, farewells: used },
    orderBy: { name: "asc" },
  });
  const ids = Array.map(found, ({ id }) => id);
  const lately = yield* sentLately(emailLogs.templateId, inArray(emailLogs.templateId, ids));
  return Array.flatMap(
    found,
    ({ delivery, drafts, farewells, files: along, id, name, topic, welcomes }): ReadonlyArray<OwnTemplateView> =>
      name === null || topic === null
        ? []
        : [
            {
              id,
              name,
              topic,
              drafts,
              delivery,
              files: along,
              lately: lately(id),
              products: [
                ...Array.map(welcomes, (product) => ({ ...product, use: "welcome" as const })),
                ...Array.map(farewells, (product) => ({ ...product, use: "farewell" as const })),
              ],
            },
          ],
  );
});

/** The templates of the operator's own, or only those about one topic. */
export const own = Effect.fn("Templates.own")((topic?: Topic) => owned({ topic }));

export const viewOwn = Effect.fn("Templates.viewOwn")((id: TemplateId) => asked(first(owned({ id }))));

/** Makes sure that a template of the operator's own is about a topic. */
export const ownTemplate = Effect.fn("Templates.ownTemplate")(function* (id: TemplateId, topic: Topic) {
  const found = yield* ownRecord(id);
  yield* found.topic === topic ? Effect.void : new NotFound();
});

export const add = Effect.fn("Templates.add")(function* (input: OwnTemplateInput) {
  const writer = yield* Writer;
  yield* checkAll(input.drafts, variablesOf(input.topic));
  const { id } = yield* known(first(writer.insert(mailTemplates).values(input).returning({ id: mailTemplates.id })));
  yield* keepVersions(id, input.drafts, Function.constNull);
  yield* auditTemplate(input.name);
  return id;
});

export const edit = Effect.fn("Templates.edit")(function* (id: TemplateId, input: OwnTemplateEdit) {
  const writer = yield* Writer;
  const { topic } = yield* ownRecord(id);
  yield* checkAll(input.drafts, variablesOf(topic));
  yield* writer.update(mailTemplates).set(input).where(eq(mailTemplates.id, id));
  yield* keepVersions(id, input.drafts, Function.constNull);
  yield* auditTemplate(input.name);
});

/** Removes a template with which no product welcomes anybody. */
export const remove = Effect.fn("Templates.remove")(function* (id: TemplateId) {
  const writer = yield* Writer;
  const { name } = yield* ownRecord(id);
  yield* writer.delete(mailTemplates).where(eq(mailTemplates.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "template", name });
});
