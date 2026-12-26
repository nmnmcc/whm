/**
 * The text of a mail, taken apart for whoever changes what stands in it: values below each other, each with its name,
 * the page to which the mail leads, and the paragraphs around them. What is kept and sent is the text. Taking it apart
 * and putting it together again changes nothing of what the mail says.
 */
import { Array, Option, pipe, Schema, String } from "effect";

import { type Language, naming } from "./Language.ts";
import { isKnown, lists, type Variable } from "./Templates.ts";

/** What stands between a name and the value behind it. An address has a colon as well, and no name. */
const named = /^\s*(\S(?:[^:：]{0,58}[^:：\s])?)\s*[:：](?!\/\/)\s*(\S.*)$/u;

/** A line of a mail that says a name and then a value. */
export interface NamedLine {
  readonly name: string;
  readonly value: string;
  /** Whether the value is nothing but facts. Another one may be the rest of a sentence, unless it stands among such. */
  readonly isSure: boolean;
}

/** What a line names. The pattern finds the facts in it, which have no colon of the line in them. */
export const namedLine = (line: string, fact: RegExp): Option.Option<NamedLine> =>
  pipe(
    String.match(named)(line),
    Option.flatMap(([, name = "", value = ""]) => {
      const words = String.replaceAll(fact, "")(value);
      const isSure = !/[\p{L}\p{N}]/u.test(words) && Option.contains(String.search(fact)(value), 0);
      // A sentence that has ended before is no part of a name, and neither is a fact.
      const isName = !/[.!?]\s|[。！？]/u.test(name) && String.replaceAll(fact, "")(name) === name;
      return isName ? Option.some({ name, value, isSure }) : Option.none();
    }),
  );

/** The title that a text gives itself in its first line, after "# ", if it does, and what comes below. */
export const titled = (text: string): { readonly title: string | null; readonly body: string } => {
  const [, title = null, body = text] = Option.getOrElse(String.match(/^\s*# +(\S.*)\n?([^]*)$/u)(text), () => []);
  return { title, body };
};

/** Says something only if there is a fact for it. */
export const given = (variable: string, text: string): string => `{{#${variable}}}\n${text}\n{{/${variable}}}`;

/** A value with its name. */
export const NamedValue = Schema.Struct({
  name: Schema.String,
  value: Schema.String,
  /** The variable without which it is left out. */
  needs: Schema.NullOr(Schema.String),
});
export type NamedValue = typeof NamedValue.Type;

export const Section = Schema.TaggedUnion({
  Values: { values: Schema.Array(NamedValue) },
  /** Paragraphs, and whatever else a template can say. */
  Text: { text: Schema.String },
  /** The page to which the mail leads. */
  Link: {},
});
export type Section = typeof Section.Type;

export interface MailText {
  /** What stands above it, if that is not its subject. */
  readonly title: string;
  readonly sections: ReadonlyArray<Section>;
}

const tag = /\{\{[^{}]*\}\}/gu;
const link = "{{link}}";

/** What is only said with a fact stands in one line, so that each line is one value. */
const folded = String.replaceAll(/^\{\{#([\w.]+)\}\}\n(.+)\n\{\{\/\1\}\}$/gmu, "{{#$1}}$2{{/$1}}");

const valueIn = (line: string) => {
  const [, needs = null, inner = line] = Option.getOrElse(
    String.match(/^\{\{#([\w.]+)\}\}(.*)\{\{\/\1\}\}$/u)(line),
    () => [],
  );
  return pipe(
    namedLine(inner, tag),
    // What is said of each entry of a list is not one value.
    Option.filter(() => needs === null || !(needs in lists)),
    Option.map(({ isSure, name, value }) => ({ isSure, value: { name, value, needs } })),
  );
};

/** How many parts of a template begin in a text that do not end there. */
const openIn = (text: string): number => {
  const beginnings = Array.fromIterable(String.matchAll(/\{\{[#^]/gu)(text)).length;
  return beginnings - Array.fromIterable(String.matchAll(/\{\{\//gu)(text)).length;
};

const sectionOf = (paragraph: string): Section => {
  if (paragraph === link || paragraph === given("link", link)) return Section.cases.Link.make({});
  const lines = Option.all(Array.map(String.split("\n")(folded(paragraph)), valueIn));
  return Option.match(
    Option.filter(
      lines,
      Array.some(({ isSure }) => isSure),
    ),
    {
      onNone: () => Section.cases.Text.make({ text: paragraph }),
      onSome: (found) => Section.cases.Values.make({ values: Array.map(found, ({ value }) => value) }),
    },
  );
};

export const takenApart = (text: string): MailText => {
  const { body, title } = titled(String.replaceAll(/\r\n?/gu, "\n")(text));
  const paragraphs = Array.filter(String.split(/\n{2,}/u)(String.trim(body)), String.isNonEmpty);
  const { sections } = Array.reduce(
    paragraphs,
    { open: 0, sections: Array.empty<Section>() },
    ({ open, sections: before }, paragraph) => {
      const opened = open + openIn(paragraph);
      // What goes on over several paragraphs stays in one piece.
      const next = open === 0 && opened === 0 ? sectionOf(paragraph) : Section.cases.Text.make({ text: paragraph });
      const last = before.at(-1);
      return {
        open: opened,
        sections:
          last?._tag === "Text" && next._tag === "Text"
            ? [...Array.dropRight(before, 1), Section.cases.Text.make({ text: `${last.text}\n\n${next.text}` })]
            : [...before, next],
      };
    },
  );
  return { title: title ?? "", sections };
};

/** The variable without which a value is left out: that which it says first, once it does not say the other any more. */
const needOf = ({ needs, value }: NamedValue): string | null => {
  if (needs === null) return null;
  const said = Array.map(
    Array.fromIterable(String.matchAll(/\{\{[#^]?([\w.]+)\}\}/gu)(value)),
    ([, name = ""]) => name,
  );
  return Array.isReadonlyArrayEmpty(said) || Array.contains(said, needs) ? needs : (said[0] ?? null);
};

/** The text that a mail in a language has with these parts. What is not filled in yet is left out. */
export const putTogether = ({ sections, title }: MailText, language: Language): string => {
  const item = naming(language);
  const lineOf = (entry: NamedValue) => {
    const line = item(String.trim(entry.name), String.trim(entry.value));
    const needs = needOf(entry);
    return needs === null ? line : given(needs, line);
  };
  const said = Array.map(
    sections,
    Section.match({
      Values: ({ values }) =>
        Array.join(
          Array.map(
            Array.filter(values, ({ name, value }) => String.trim(name) !== "" && String.trim(value) !== ""),
            lineOf,
          ),
          "\n",
        ),
      Text: ({ text }) => String.trim(text),
      Link: () => link,
    }),
  );
  const head = String.trim(title);
  return Array.join(Array.filter([head === "" ? "" : `# ${head}`, ...said], String.isNonEmpty), "\n\n");
};

const listed: Readonly<Record<string, ReadonlyArray<Variable>>> = lists;

/** The first variable that a text names and that its mail does not have. */
export const unknownIn = (text: string, variables: ReadonlyArray<Variable>): Option.Option<string> => {
  const names = Array.map(
    Array.fromIterable(String.matchAll(/\{\{[#^/]?\s*([\w.]+)\s*\}\}/gu)(text)),
    ([, name = ""]) => name,
  );
  // What an entry of a list has is known where the list is said.
  const known = [...variables, ...Array.flatMap(names, (name) => listed[name] ?? [])];
  return Array.findFirst(names, (name) => !isKnown(name, known));
};
