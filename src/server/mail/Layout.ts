/**
 * What a mail is made of, read from its template. A first line that begins
 * with "# " is its title. A line that only has the link is what the reader is
 * to do, one that only has the code stands large, one that only has the items
 * is a table, and one that says a name and then a fact is a row of a record.
 * What somebody has written stands below the lines that say who it was.
 *
 * Only the template can say so. While it is read, a mark stands in it for each
 * fact, so that whatever somebody filled in is never more than words.
 */
import { Array, Data, Option, pipe, Predicate, String } from "effect";

import { type NamedLine, namedLine } from "#domain/MailText";
import { beginningOf, lineOf } from "#domain/Markdown";
import type { Draft } from "#domain/Message";
import { accesses, pages } from "#domain/Templates";

import { byName, each, type Fact, type Facts, isAddress, Items, knownFrom, type Row, textOf } from "./Facts.ts";
import { Passage } from "./Passage.ts";
import { fillBoth } from "./Template.ts";

/**
 * How a value of a record looks: as it is, in signs that cannot be mixed up, as something that the reader will not
 * like, or as a way to a page. A total stands large below what it is the sum of.
 */
export type Look = "bad" | "exact" | "page" | "plain" | "total";

export interface Line extends Row {
  readonly look: Look;
  /** The name and the value as the plain text has them. */
  readonly text: string;
}

/** What somebody has written, and what its marks of Markdown make of it. Without HTML nothing in it is markup. */
export interface Written {
  readonly text: string;
  readonly html: string | null;
}

/** A part of a mail, with what it says in the plain text. */
export type Block = Data.TaggedEnum<{
  /** Paragraphs in which nothing is markup. */
  Words: { readonly text: string };
  Passage: Written;
  /** What a person has written, and the words above it that say who and when. */
  Said: { readonly text: string; readonly by: string; readonly message: Written };
  Code: { readonly text: string };
  /** The page where the reader goes on. The text is its address. */
  Action: { readonly text: string };
  /** What something costs, line by line, and all of it. */
  Costs: { readonly text: string; readonly rows: ReadonlyArray<Row>; readonly total: Line | null };
  /** Values below each other, each beside its name. */
  Values: { readonly text: string; readonly rows: ReadonlyArray<Line> };
}>;
export const Block = Data.taggedEnum<Block>();

/** Stands on both sides of the name of a fact. No text has this character, as PostgreSQL does not take it. */
const mark = "\u0000";

const lookOf = (name: string): Look => {
  // A field is named after its variable and a dot.
  const [variable] = String.split(name, ".");
  const isOneOf = Array.some<string>((one) => one === variable);
  if (isOneOf(accesses)) return "exact";
  if (isOneOf(pages)) return "page";
  return variable === "suspendOn" ? "bad" : variable === "total" ? "total" : "plain";
};

const factIn = new RegExp(`${mark}[^${mark}]*${mark}`, "gu");

/** What a line shows that has nothing but a fact. */
const aloneOf = (name: string, fact: Fact): Block => {
  const text = textOf(fact);
  const known = knownFrom(fact);
  if (known instanceof Passage) return Block.Passage({ text, html: known.html });
  if (known instanceof Items) {
    return known.kind === "costs"
      ? Block.Costs({ text, rows: known.rows, total: null })
      : Block.Values({
          text,
          rows: Array.zipWith(known.rows, String.split(text, "\n"), (row, line) => ({
            ...row,
            text: line,
            look: "plain",
          })),
        });
  }
  if (name === "message") return Block.Passage({ text, html: null });
  if (name === "link") return Block.Action({ text });
  return name === "code" ? Block.Code({ text }) : Block.Words({ text });
};

type ByName = Readonly<Record<string, Fact>>;

/** The parts of a line. Every second one is the name of a fact. */
const partsIn = String.split(mark);

const shownIn = (facts: ByName, line: string): string =>
  Array.join(
    Array.map(partsIn(line), (part, index) => {
      const fact = index % 2 === 0 ? undefined : facts[part];
      return fact === undefined ? part : textOf(fact);
    }),
    "",
  );

const named = (facts: ByName, line: string, { name: label, value }: NamedLine): Block => {
  const [, first] = partsIn(value);
  const text = shownIn(facts, line);
  const look = first === undefined ? "plain" : lookOf(first);
  return Block.Values({ text, rows: [{ label, value: String.trim(shownIn(facts, value)), text, look }] });
};

const read =
  (facts: ByName) =>
  (line: string): Block => {
    const [before, name = "", after, ...rest] = partsIn(String.trim(line));
    const fact = facts[name];
    if (fact !== undefined && before === "" && after === "" && rest.length === 0) return aloneOf(name, fact);
    return Option.match(
      Option.filter(namedLine(line, factIn), ({ isSure }) => isSure),
      { onNone: () => Block.Words({ text: shownIn(facts, line) }), onSome: (found) => named(facts, line, found) },
    );
  };

/** Puts a line to the one above it if both are of one kind. */
const together = (blocks: ReadonlyArray<Block>, next: Block): ReadonlyArray<Block> => {
  const last = blocks.at(-1);
  if (last === undefined) return [next];
  const before = Array.dropRight(blocks, 1);
  const text = `${last.text}\n${next.text}`;
  if (last._tag === "Words" && next._tag === "Words") return [...before, Block.Words({ text })];
  if (next._tag !== "Values") return [...blocks, next];
  if (last._tag === "Values") return [...before, Block.Values({ text, rows: [...last.rows, ...next.rows] })];
  const [first, ...others] = next.rows;
  return last._tag === "Costs" && last.total === null && first?.look === "total" && others.length === 0
    ? [...before, Block.Costs({ ...last, text, total: first })]
    : [...blocks, next];
};

/** The parts of a paragraph, from top to bottom. What names a value among others that do is one of them. */
const blocksOf =
  (facts: ByName) =>
  (paragraph: string): ReadonlyArray<Block> => {
    const lines = String.split(paragraph, "\n");
    const known = Array.map(lines, read(facts));
    const isRecord = Array.some(known, Block.$is("Values"));
    const blocks = Array.reduce(
      Array.zipWith(lines, known, (line, block) =>
        isRecord && block._tag === "Words"
          ? Option.match(namedLine(line, factIn), {
              onNone: () => block,
              onSome: (found) => named(facts, line, found),
            })
          : block,
      ),
      Array.empty<Block>(),
      together,
    );
    const [by, message, ...others] = blocks;
    return by?._tag === "Words" && message?._tag === "Passage" && others.length === 0
      ? [Block.Said({ by: by.text, message, text: `${by.text}\n${message.text}` })]
      : blocks;
  };

/** The parts of each paragraph of a filled template. */
const paragraphsIn = (body: string, facts: Facts): ReadonlyArray<ReadonlyArray<Block>> =>
  Array.map(String.split(body, "\n\n"), blocksOf(byName(facts)));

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

/**
 * What a part says where only the beginning of a mail is shown. What was ordered and how one gets in are not for there,
 * and what the title says already is not said again.
 */
const previewIn =
  (title: string) =>
  (block: Block): string =>
    Block.$match(block, {
      Words: ({ text }) =>
        Array.join(
          Array.filter(String.split(text, "\n"), (line) => !isAddress(line)),
          " ",
        ),
      Passage: ({ text }) => beginningOf(text, longestPreview),
      Said: ({ message }) => beginningOf(message.text, longestPreview),
      Code: () => "",
      Action: () => "",
      Costs: () => "",
      Values: ({ rows }) =>
        pipe(
          rows,
          Array.filter(({ look, value }) => look !== "exact" && look !== "page" && !String.includes(value)(title)),
          Array.map(({ text }) => text),
          Array.join(" · "),
        ),
    });

/**
 * What a list of mails shows beside the subject: what the mail says before it
 * leads to a page, without the greeting, which says nothing of what it is about.
 */
export const previewOf = (draft: Draft, facts: Facts, title: string): string => {
  const body = marked(draft, { ...facts, greeting: "", signature: "" });
  // After a greeting some languages go on with a small letter. What somebody filled in stays as it is, as a mark begins it.
  const paragraphs = paragraphsIn(String.capitalize(body), facts);
  const above = Array.takeWhile(paragraphs, Array.every(Predicate.not(Block.$is("Action"))));
  const said = Array.map(
    Array.flatten(Array.isReadonlyArrayNonEmpty(above) ? above : Array.take(paragraphs, 1)),
    previewIn(title),
  );
  const line = Array.reduce(Array.filter(said, String.isNonEmpty), "", (before, next) =>
    before === "" ? next : `${before}${/[.!?。！？]$/u.test(before) ? " " : " · "}${next}`,
  );
  return pipe(lineOf(line, longestPreview), String.replace(/\s*[:：]$/u, ""));
};
