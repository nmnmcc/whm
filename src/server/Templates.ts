/** The words of the mails, which operators replace by their own in any language. */
import { eq, sql } from "drizzle-orm";
import { Array, Effect, Option, Record } from "effect";

import type { WelcomeTemplateId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { type Draft, type Drafts, kinds, type MessageName } from "#domain/Message";
import {
  type Attempt,
  type TemplateEntry,
  TemplateName,
  type TemplateView,
  variablesOf,
  type WelcomeTemplateInput,
} from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { compose } from "./mail/Letter.ts";
import * as Samples from "./mail/Samples.ts";
import { check, checkAll, inUse } from "./mail/Template.ts";
import { sendTrial, whoAsks } from "./mail/Trial.ts";
import { outgoing } from "./MailAccounts.ts";
import { asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import { wordingFor } from "./Wording.ts";

const { emailTemplates, welcomeTemplates } = tables;

interface Own {
  readonly disabled: boolean;
  readonly drafts: Drafts;
}
const unchanged: Own = { disabled: false, drafts: {} };

const entryOf = (message: TemplateName, { disabled, drafts }: Own): TemplateEntry => ({
  message,
  kind: kinds[message],
  replaced: Array.filter(Language.literals, (language) => drafts[language] !== undefined),
  disabled,
});

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const changed = yield* read.query.emailTemplates.findMany();
  return Array.map(TemplateName.literals, (name) =>
    entryOf(name, Array.findFirst(changed, ({ message }) => message === name).pipe(Option.getOrElse(() => unchanged))),
  );
});

/** The words of a message as they are used now, in every language. */
export const view = Effect.fn("Templates.view")(function* (message: TemplateName) {
  const { read } = yield* Database;
  const own = (yield* read.query.emailTemplates.findFirst({ where: { message } })) ?? unchanged;
  return {
    ...entryOf(message, own),
    variables: variablesOf(message),
    drafts: Record.map(catalogs, (_, language) => inUse(message, own.drafts, language)),
  } satisfies TemplateView;
});

const auditTemplate = Effect.fnUntraced(function* (message: TemplateName) {
  const { messages } = yield* officeWording;
  yield* audit({ _tag: "RecordSaved", record: "template", name: messages.mail.title[message] });
});

/** Replaces the words of a message in one language. */
export const save = Effect.fn("Templates.save")(function* (message: TemplateName, language: Language, draft: Draft) {
  const writer = yield* Writer;
  yield* check(draft, variablesOf(message));
  yield* writer
    .insert(emailTemplates)
    .values({ message, drafts: { [language]: draft } })
    .onConflictDoUpdate({
      target: emailTemplates.message,
      set: { drafts: sql`${emailTemplates.drafts} || excluded.drafts` },
    });
  yield* auditTemplate(message);
});

/** Goes back to the words of whm. */
export const reset = Effect.fn("Templates.reset")(function* (message: TemplateName, language: Language) {
  const writer = yield* Writer;
  yield* writer
    .update(emailTemplates)
    .set({ drafts: sql`${emailTemplates.drafts} - ${language}::text` })
    .where(eq(emailTemplates.message, message));
  yield* auditTemplate(message);
});

/** Has a message sent, or not any more. */
export const mark = Effect.fn("Templates.mark")(function* (message: TemplateName, disabled: boolean) {
  const writer = yield* Writer;
  yield* writer
    .insert(emailTemplates)
    .values({ message, disabled })
    .onConflictDoUpdate({ target: emailTemplates.message, set: { disabled } });
  yield* auditTemplate(message);
});

const attempt = Effect.fnUntraced(function* (
  message: MessageName,
  { draft, language }: Attempt,
  reader: { readonly name: string; readonly timeZone: string | null },
) {
  const { settings } = yield* Office;
  const variables = variablesOf(message);
  yield* check(draft, variables);
  const wording = wordingFor({ language, region: settings.companyCountry, timeZone: reader.timeZone }, settings);
  return compose(
    {
      message,
      draft,
      facts: yield* Samples.facts(wording),
      reader: reader.name,
      ticket: Array.contains(variables, "ticket") ? Samples.ticketNumber : undefined,
      isAnswerable: Array.contains(variables, "ticket"),
      unsubscribe: null,
    },
    wording,
    settings,
  ).rendition;
});

/** What words for a message would look like, with made-up facts. */
export const preview = Effect.fn("Templates.preview")(function* (message: MessageName, words: Attempt) {
  const { settings } = yield* Office;
  const { messages } = wordingFor({ language: words.language, region: null, timeZone: null }, settings);
  return yield* attempt(message, words, { name: messages.mail.sample.name, timeZone: null });
});

/** Sends words for a message, with made-up facts, to the administrator who asks for that. */
export const sendTest = Effect.fn("Templates.sendTest")(function* (message: MessageName, words: Attempt) {
  const admin = yield* whoAsks;
  yield* sendTrial(yield* outgoing, admin, words.language, yield* attempt(message, words, admin));
});

/** The welcomes that products can have instead of the usual one. */
export const welcomes = Database.use(({ read }) => read.query.welcomeTemplates.findMany({ orderBy: { name: "asc" } }));

const checkWelcome = ({ drafts }: WelcomeTemplateInput) => checkAll(drafts, variablesOf("ServiceWelcome"));

export const addWelcome = Effect.fn("Templates.addWelcome")(function* (input: WelcomeTemplateInput) {
  const writer = yield* Writer;
  yield* checkWelcome(input);
  const { id } = yield* known(
    first(writer.insert(welcomeTemplates).values(input).returning({ id: welcomeTemplates.id })),
  );
  yield* audit({ _tag: "RecordSaved", record: "template", name: input.name });
  return id;
});

export const editWelcome = Effect.fn("Templates.editWelcome")(function* (
  id: WelcomeTemplateId,
  input: WelcomeTemplateInput,
) {
  const writer = yield* Writer;
  yield* checkWelcome(input);
  yield* asked(
    first(
      writer
        .update(welcomeTemplates)
        .set(input)
        .where(eq(welcomeTemplates.id, id))
        .returning({ id: welcomeTemplates.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "template", name: input.name });
});

/** Removes a welcome that no product has. */
export const removeWelcome = Effect.fn("Templates.removeWelcome")(function* (id: WelcomeTemplateId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(
      writer.delete(welcomeTemplates).where(eq(welcomeTemplates.id, id)).returning({ name: welcomeTemplates.name }),
    ),
  );
  yield* audit({ _tag: "RecordDeleted", record: "template", name });
});
