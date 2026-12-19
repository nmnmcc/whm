/**
 * Fills in the templates of mails, which are written in Mustache. Those of
 * whm and those of the operator are the same to it. The result is plain text:
 * nothing in a template or in a fact is markup.
 */
import { Array, Effect, HashSet, Option, Result } from "effect";
import Mustache from "mustache";

import { Refused } from "#domain/Errors";
import { Language } from "#domain/Language";
import type { Draft, Drafts } from "#domain/Message";
import type { TemplateName, Variable } from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";

export type Texts = Readonly<Record<string, string>>;

const plain: Mustache.RenderOptions = { escape: (text: string) => text };

/** Fills in a template. A fact that is not there is an empty text. Each call has its own writer, as that keeps what it reads. */
export const fill = (template: string, facts: Texts): string =>
  new Mustache.Writer().render(template, facts, {}, plain);

/** The names that a template refers to, also those that only decide whether something is said. */
const namesIn = (spans: Mustache.TemplateSpans): ReadonlyArray<string> =>
  Array.flatMap(spans, ([kind, name, , , inner]) => {
    const isName = kind === "name" || kind === "&" || kind === "#" || kind === "^" || kind === ">";
    return [...(isName ? [name] : []), ...(Array.isArray(inner) ? namesIn(inner) : [])];
  });

const read = (template: string) =>
  Result.try({
    try: () => namesIn(new Mustache.Writer().parse(template)),
    catch: (error) =>
      new Refused({ rule: "template_unreadable", ...(error instanceof Error ? { detail: error.message } : {}) }),
  });

/** Refuses a template that cannot be read, or that refers to something its message does not have. */
export const check = Effect.fn("Template.check")(function* (
  { subject, body }: Draft,
  variables: ReadonlyArray<Variable>,
) {
  const names = [...(yield* Effect.fromResult(read(subject))), ...(yield* Effect.fromResult(read(body)))];
  const known = HashSet.fromIterable<string>(variables);
  const unknown = Array.findFirst(names, (name) => !HashSet.has(known, name));
  yield* Option.match(unknown, {
    onNone: () => Effect.void,
    onSome: (detail) => Effect.fail(new Refused({ rule: "template_variable_unknown", detail })),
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

/** The template of a message: the operator's own, or else the one that whm has in every language. */
export const inUse = (name: TemplateName, own: Drafts, language: Language): Draft =>
  own[language] ?? catalogs[language].mail.draft[name];
