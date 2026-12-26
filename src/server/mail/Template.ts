/**
 * Fills in the templates of mails, which are written in Mustache. Those of
 * wsctl and those of the operator are the same to it. The result is plain text:
 * nothing in a template or in a fact is markup.
 */
import { Array, Effect, Option, pipe, Record, Result, Schema, String } from "effect";
import Mustache from "mustache";

import { FieldKey } from "#domain/CustomFields";
import { Refused } from "#domain/Errors";
import { Language } from "#domain/Language";
import type { Draft, Drafts } from "#domain/Message";
import { keyed, lists, type TemplateName, type Variable } from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";

/** What is said for each variable. For a list, that is what each of its entries says, and for fields what each says. */
export type Texts = Readonly<
  Record<string, string | ReadonlyArray<Readonly<Record<string, string>>> | Readonly<Record<string, string>>>
>;

const plain: Mustache.RenderOptions = { escape: (text: string) => text };

/** Fills in a template. A fact that is not there is an empty text. Each call has its own writer, as that keeps what it reads. */
export const fill = (template: string, facts: Texts): string =>
  new Mustache.Writer().render(template, facts, {}, plain);

/** Fills in what stands in one line. */
export const fillLine = (template: string, facts: Texts): string =>
  pipe(fill(template, facts), String.replaceAll(/\s+/g, " "), String.trim);

/** Fills in both parts of a mail. */
export const fillBoth = ({ subject, body }: Draft, facts: Texts): Draft => ({
  subject: fillLine(subject, facts),
  // Something that is not said leaves its empty lines behind.
  body: pipe(fill(body, facts), String.replaceAll(/\r\n?/g, "\n"), String.replaceAll(/\n{3,}/g, "\n\n"), String.trim),
});

/** The title that a text gives itself in its first line, after "# ", if it does, and what comes below. */
export const titled = (text: string): { readonly title: string | null; readonly body: string } => {
  const [, title = null, body = text] = Option.getOrElse(String.match(/^\s*# +(\S.*)\n?([^]*)$/u)(text), () => []);
  return { title, body };
};

const listed: Readonly<Record<string, ReadonlyArray<Variable>>> = lists;
const entriesOf = (name: string): ReadonlyArray<Variable> => Option.getOrElse(Record.get(listed, name), () => []);
const isKeyed = (name: string): boolean => Array.some(keyed, (variable) => variable === name);
const isKey = Schema.is(FieldKey);

/** Whether a template can name something: a variable, or a field of one that has them, such as `fields.origin`. */
const isKnown = (name: string, variables: ReadonlyArray<string>): boolean => {
  const [variable, key, ...rest] = String.split(name, ".");
  return key === undefined
    ? Array.contains(variables, name) && !isKeyed(name)
    : isKeyed(variable) && Array.contains(variables, variable) && isKey(key) && Array.isReadonlyArrayEmpty(rest);
};

/**
 * What a template says that cannot be filled in. A section says its content
 * once for each entry of a list, and there it can refer to that as well, but
 * to no list: each one within another would multiply how much is said.
 */
const mistakes = (
  spans: Mustache.TemplateSpans,
  variables: ReadonlyArray<string>,
  isInList = false,
): ReadonlyArray<Refused> =>
  Array.flatMap(spans, ([kind, name, , , inner]) => {
    if (kind === "text" || kind === "!") return [];
    if (!isKnown(name, variables)) return [new Refused({ rule: "template_variable_unknown", detail: name })];
    const isSection = kind === "#" || kind === "^";
    const entries = entriesOf(name);
    if (!isSection && Array.isReadonlyArrayNonEmpty(entries)) {
      return [new Refused({ rule: "template_list_alone", detail: name })];
    }
    if (isInList && Array.isReadonlyArrayNonEmpty(entries)) {
      return [new Refused({ rule: "template_list_in_list", detail: name })];
    }
    const isList = kind === "#" && Array.isReadonlyArrayNonEmpty(entries);
    return Array.isArray(inner)
      ? mistakes(inner, isList ? [...variables, ...entries] : variables, isInList || isList)
      : [];
  });

const read = (template: string) =>
  Result.try({
    try: () => new Mustache.Writer().parse(template),
    catch: (error) =>
      new Refused({ rule: "template_unreadable", ...(error instanceof Error ? { detail: error.message } : {}) }),
  });

const isSaid = (spans: Mustache.TemplateSpans, variable: Variable): boolean =>
  Array.some(spans, ([kind, name, , , inner]) =>
    Array.isArray(inner) ? isSaid(inner, variable) : name === variable && kind !== "text" && kind !== "!",
  );

/** Whether some words say a fact, and not only something in case that there is one. */
export const says = ({ body, subject }: Draft, variable: Variable): boolean =>
  Array.some([subject, body], (template) =>
    Result.match(read(template), { onFailure: () => false, onSuccess: (spans) => isSaid(spans, variable) }),
  );

/** Refuses a template that cannot be read, or that refers to something its message does not have. */
export const check = Effect.fn("Template.check")(function* (
  { subject, body }: Draft,
  variables: ReadonlyArray<Variable>,
) {
  const spans = [...(yield* Effect.fromResult(read(subject))), ...(yield* Effect.fromResult(read(body)))];
  yield* Option.match(Array.head(mistakes(spans, variables)), {
    onNone: () => Effect.void,
    onSome: Effect.fail,
  });
});

/** Refuses drafts if one of them cannot be used. */
export const checkAll = (drafts: Drafts, variables: ReadonlyArray<Variable>) =>
  Effect.forEach(
    Language.literals,
    (language) => {
      const draft = drafts[language];
      return draft === undefined ? Effect.void : check(draft, variables);
    },
    { discard: true },
  );

/** The template of a message: the operator's own, or else the one that wsctl has in every language. */
export const inUse = (name: TemplateName, own: Drafts, language: Language): Draft =>
  own[language] ?? catalogs[language].mail.draft[name];
