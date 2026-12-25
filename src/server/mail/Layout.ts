/**
 * What a mail is made of, read from its template: a line that only has the
 * link is what the reader is to do, one that only has the items is a table,
 * and one that says a name and then an amount is a row of one.
 *
 * Only the template can say so. While it is read, a mark stands in it for each
 * fact, so that whatever somebody filled in is never more than words.
 */
import { Array, Data, Option, pipe, Predicate, String } from "effect";

import { beginningOf, lineOf } from "#domain/Markdown";
import type { Draft } from "#domain/Message";
import { accesses, figures } from "#domain/Templates";

import { byName, each, type Fact, type Facts, Items, type Row, textOf, knownFrom } from "./Facts.ts";
import { Passage } from "./Passage.ts";
import { fillBoth } from "./Template.ts";

/** What stands beside each other in a table: what something costs, the sums and days of it, or how one gets in. */
export type TableKind = "access" | "figures" | "items";

/** A part of a mail, with what it says in the plain text. */
export type Block = Data.TaggedEnum<{
  /** Paragraphs in which nothing is markup. */
  Words: { readonly text: string };
  Passage: { readonly text: string; readonly html: string };
  /** The page where the reader goes on. The text is its address. */
  Action: { readonly text: string };
  Table: { readonly text: string; readonly kind: TableKind; readonly rows: ReadonlyArray<Row> };
}>;
export const Block = Data.taggedEnum<Block>();

/** Stands on both sides of the name of a fact. No text has this character, as PostgreSQL does not take it. */
const mark = "\u0000";

/** The kind of the table to which a line belongs that has a name in front of a fact. */
const kindOf = (name: string): Option.Option<TableKind> => {
  const [variable] = String.split(name, ".");
  if (Array.some(figures, (figure) => figure === variable)) return Option.some("figures");
  return Array.some(accesses, (access) => access === variable) ? Option.some("access") : Option.none();
};

/** What a line shows that has nothing but a fact. */
const aloneOf = (name: string, fact: Fact): Block => {
  const text = textOf(fact);
  const known = knownFrom(fact);
  if (known instanceof Passage) return Block.Passage({ text, html: known.html });
  if (known instanceof Items) return Block.Table({ text, kind: "items", rows: known.rows });
  return name === "link" ? Block.Action({ text }) : Block.Words({ text });
};

const read =
  (facts: Readonly<Record<string, Fact>>) =>
  (line: string): Block => {
    // Every second part is the name of a fact.
    const parts = String.split(line, mark);
    const text = Array.join(
      Array.map(parts, (part, index) => {
        const fact = index % 2 === 0 ? undefined : facts[part];
        return fact === undefined ? part : textOf(fact);
      }),
      "",
    );
    const words = Block.Words({ text });
    const [before, name = "", after = ""] = parts;
    const fact = facts[name];
    if (fact === undefined || parts.length > 3 || String.trim(after) !== "") return words;
    if (String.trim(before) === "") return aloneOf(name, fact);
    return pipe(
      Option.all([String.match(/^(.*\S)\s*[:：]\s*$/u)(before), kindOf(name)]),
      Option.match({
        onNone: () => words,
        onSome: ([[, label = ""], kind]) =>
          Block.Table({ text, kind, rows: [{ label: String.trimStart(label), value: textOf(fact) }] }),
      }),
    );
  };

/** Puts a line to the one above it if both are of one kind. */
const together = (blocks: ReadonlyArray<Block>, next: Block): ReadonlyArray<Block> => {
  const last = blocks.at(-1);
  if (last === undefined) return [next];
  const before = Array.dropRight(blocks, 1);
  const text = `${last.text}\n${next.text}`;
  if (last._tag === "Words" && next._tag === "Words") return [...before, Block.Words({ text })];
  return last._tag === "Table" && next._tag === "Table" && last.kind === next.kind
    ? [...before, Block.Table({ ...last, text, rows: [...last.rows, ...next.rows] })]
    : [...blocks, next];
};

/** The parts of each paragraph of a filled template, from top to bottom. */
const paragraphsIn = (body: string, facts: Facts): ReadonlyArray<ReadonlyArray<Block>> => {
  const readLine = read(byName(facts));
  return Array.map(String.split(body, "\n\n"), (paragraph) =>
    Array.reduce(Array.map(String.split(paragraph, "\n"), readLine), Array.empty<Block>(), together),
  );
};

/** What a template says with a mark for every fact that there is. */
const marked = (draft: Draft, facts: Facts): string =>
  fillBoth(
    draft,
    each(facts, (fact, name) => (textOf(fact) === "" ? "" : `${mark}${name}${mark}`)),
  ).body;

export const layoutOf = (draft: Draft, facts: Facts): ReadonlyArray<Block> =>
  Array.flatten(paragraphsIn(marked(draft, facts), facts));

/** How much of a mail a list of mails shows at most. */
const longestPreview = 140;

/** What a part says where only the beginning of a mail is shown. What was ordered and how one gets in are not for there. */
const previewIn = (block: Block): string =>
  Block.$match(block, {
    Words: ({ text }) => text,
    Passage: ({ text }) => beginningOf(text, longestPreview),
    Action: () => "",
    Table: ({ kind, text }) => (kind === "figures" ? String.replaceAll("\n", " · ")(text) : ""),
  });

/**
 * What a list of mails shows beside the subject: what the mail says before it
 * leads to a page, without the greeting, which says nothing of what it is about.
 */
export const previewOf = (draft: Draft, facts: Facts): string => {
  const body = marked(draft, { ...facts, greeting: "", signature: "" });
  // After a greeting some languages go on with a small letter. What somebody filled in stays as it is, as a mark begins it.
  const paragraphs = paragraphsIn(String.capitalize(body), facts);
  const above = Array.takeWhile(paragraphs, Array.every(Predicate.not(Block.$is("Action"))));
  const said = Array.map(
    Array.flatten(Array.isReadonlyArrayNonEmpty(above) ? above : Array.take(paragraphs, 1)),
    previewIn,
  );
  return pipe(lineOf(Array.join(said, " "), longestPreview), String.replace(/\s*[:：]$/u, ""));
};
