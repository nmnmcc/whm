/**
 * The templates of the mails. Those of wsctl have words that operators replace
 * in any language, and they can have others of their own.
 */
import { and, eq, notInArray, sql } from "drizzle-orm";
import { Array, Effect, Option, Record, Schema } from "effect";

import { NotFound } from "#domain/Errors";
import type { TemplateId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { type Draft, isAnswerable, kinds, Message, type Topic } from "#domain/Message";
import { companyCountry } from "#domain/Settings";
import { maxAttachments } from "#domain/Support";
import {
  type Attempt,
  type Beginning,
  type DeliveryInput,
  facts,
  type OwnTemplateEdit,
  type OwnTemplateInput,
  type OwnTemplateView,
  type TemplateEntry,
  type TemplateKey,
  TemplateName,
  type TemplateView,
  usualDelivery,
  variablesOf,
} from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";

import type { StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given } from "./database/Search.ts";
import { refuse } from "./Ledger.ts";
import { compose } from "./mail/Letter.ts";
import * as Samples from "./mail/Samples.ts";
import { check, checkAll, inUse } from "./mail/Template.ts";
import { sendTrial, whoAsks } from "./mail/Trial.ts";
import { outgoing } from "./MailAccounts.ts";
import { asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import { Site } from "./Site.ts";
import { wordingFor } from "./Wording.ts";

const { mailTemplates, templateFiles } = tables;

type Row = typeof mailTemplates.$inferSelect;
const unchanged: Pick<Row, "delivery" | "disabled" | "drafts"> = {
  delivery: usualDelivery,
  disabled: false,
  drafts: {},
};

const files = { columns: { id: true, name: true, size: true }, orderBy: { id: "asc" } } as const;

const entryOf = (message: TemplateName, { disabled, drafts }: Pick<Row, "disabled" | "drafts">): TemplateEntry => ({
  message,
  kind: kinds[message],
  replaced: Array.filter(Language.literals, (language) => drafts[language] !== undefined),
  disabled,
});

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const changed = yield* read.query.mailTemplates.findMany({ where: { message: { isNotNull: true } } });
  return Array.map(TemplateName.literals, (name) =>
    entryOf(name, Array.findFirst(changed, ({ message }) => message === name).pipe(Option.getOrElse(() => unchanged))),
  );
});

/** The words of a message as they are used now, in every language. */
export const view = Effect.fn("Templates.view")(function* (message: TemplateName) {
  const { read } = yield* Database;
  const changed = yield* read.query.mailTemplates.findFirst({ where: { message }, with: { files } });
  const { delivery, ...own } = changed ?? unchanged;
  return {
    ...entryOf(message, own),
    variables: variablesOf(message),
    drafts: Record.map(catalogs, (_, language) => inUse(message, own.drafts, language)),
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
      !("link" in Message.cases[name].fields) &&
      Array.every(facts[name], (variable) => Array.contains(variables, variable)),
  );
  return yield* Effect.forEach(fitting, (name) =>
    Effect.map(view(name), ({ drafts, message }): Beginning => ({ message, drafts })),
  );
});

const titleOf = (message: TemplateName) => Effect.map(officeWording, ({ messages }) => messages.mail.title[message]);

const auditTemplate = (name: string) => audit({ _tag: "RecordSaved", record: "template", name });

/** Replaces the words of a message in one language. */
export const save = Effect.fn("Templates.save")(function* (message: TemplateName, language: Language, draft: Draft) {
  const writer = yield* Writer;
  yield* check(draft, variablesOf(message));
  yield* writer
    .insert(mailTemplates)
    .values({ message, drafts: { [language]: draft } })
    .onConflictDoUpdate({
      target: mailTemplates.message,
      set: { drafts: sql`${mailTemplates.drafts} || excluded.drafts` },
    });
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
export const mark = Effect.fn("Templates.mark")(function* (message: TemplateName, disabled: boolean) {
  const writer = yield* Writer;
  yield* writer
    .insert(mailTemplates)
    .values({ message, disabled })
    .onConflictDoUpdate({ target: mailTemplates.message, set: { disabled } });
  yield* auditTemplate(yield* titleOf(message));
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
      unsubscribe: null,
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

const owned = Effect.fnUntraced(function* (wanted: { readonly id?: TemplateId; readonly topic?: Topic | undefined }) {
  const { read } = yield* Database;
  const found = yield* read.query.mailTemplates.findMany({
    where: { id: given(wanted.id), name: { isNotNull: true }, topic: given(wanted.topic) },
    with: { files },
    orderBy: { name: "asc" },
  });
  return Array.flatMap(found, ({ delivery, drafts, files: along, id, name, topic }): ReadonlyArray<OwnTemplateView> =>
    name === null || topic === null ? [] : [{ id, name, topic, drafts, delivery, files: along }],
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
  yield* auditTemplate(input.name);
  return id;
});

export const edit = Effect.fn("Templates.edit")(function* (id: TemplateId, input: OwnTemplateEdit) {
  const writer = yield* Writer;
  const { topic } = yield* ownRecord(id);
  yield* checkAll(input.drafts, variablesOf(topic));
  yield* writer.update(mailTemplates).set(input).where(eq(mailTemplates.id, id));
  yield* auditTemplate(input.name);
});

/** Removes a template with which no product welcomes anybody. */
export const remove = Effect.fn("Templates.remove")(function* (id: TemplateId) {
  const writer = yield* Writer;
  const { name } = yield* ownRecord(id);
  yield* writer.delete(mailTemplates).where(eq(mailTemplates.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "template", name });
});
