/** The pages of the manual about the API, made from its contract. */
import { Array, Effect, Function, Option, Order, pipe, Predicate, Record, Result, Schema, String } from "effect";
import { HttpApi } from "effect/http-api";
import { type Html, Markdown, type MarkdownParser } from "effect/ui/html";

import { Icon } from "#components/Icon";
import { Api } from "#domain/api/Api";
import type { Rule } from "#domain/Errors";
import { Event, needsOfEvent } from "#domain/Hooks";
import { type Chapter, chaptersOf } from "#domain/Markdown";
import { catalogs } from "#localization/Catalogs";
import { accessOf } from "#server/http/Contract";
import { exampleOf } from "#server/http/Examples";
import { remarks } from "#server/http/Remarks";

import { code, heading, island, link, name, paragraph, strong, table, text } from "./Blocks.ts";
import * as Notation from "./Notation.ts";
import type { Page } from "./Page.ts";
import { site } from "./Project.ts";
import { saidIn } from "./Reading.ts";
import { rules } from "./Rules.ts";

/** Where the pages are. The guide to the API is one level above. */
const root = "docs/api/reference/";

interface Endpoint {
  readonly group: string;
  readonly method: string;
  readonly path: string;
  readonly title: string;
  readonly blocks: ReadonlyArray<Markdown.Block>;
}

/** A name of the program as words, such as "Mail templates" for `mailTemplates`. */
const words = (identifier: string): string =>
  pipe(identifier, String.split(/(?=[A-Z])/), Array.map(String.toLowerCase), Array.join(" "), String.capitalize);

/** So many lines are read at a glance. More are folded, so that the next call is not far. */
const glance = 14;

/** Something about a call below its name, folded if it is long. */
const folded = (label: string, kind: string, lines: number, unit: string, block: Markdown.Block): Markdown.Block =>
  island("Shape", { label, kind, size: lines > glance ? `${lines} ${unit}` : "" }, block);

const coded = (label: string, kind: string, language: string, written: string): Markdown.Block =>
  folded(label, kind, Array.length(String.split("\n")(written)), "lines", code(language, written));

/** Something that is sent or answered. */
const shown = (label: string, type: Option.Option<string>, kind = "JSON"): ReadonlyArray<Markdown.Block> =>
  Array.map(Option.toArray(type), (one) => coded(label, kind, "ts", one));

const indented = Schema.encodeOption(Schema.fromJsonString(Schema.Json, { space: 2 }));

/** An example of something that is sent or answered. */
const exemplified = (label: string, schema: Schema.Constraint): ReadonlyArray<Markdown.Block> =>
  Array.map(Option.toArray(Option.flatMap(exampleOf(schema), indented)), (example) =>
    coded(label, "an example", "json", example),
  );

/** With what a call can be refused, and what people read then. */
const refusals = (known: ReadonlyArray<Rule>): ReadonlyArray<Markdown.Block> =>
  Array.isReadonlyArrayEmpty(known)
    ? []
    : [
        folded(
          "Rules",
          "that can forbid it",
          known.length,
          "rules",
          table(
            ["Rule", "What it says"],
            Array.map(Array.sort(known, Order.String), (rule) => [name(rule), text(catalogs.en.rule[rule])]),
          ),
        ),
      ];

/** All that can be called, in the order of the contract. */
const endpoints = Effect.gen(function* () {
  const said = yield* remarks;
  const rulesOf = yield* rules;
  const found = Array.empty<Result.Result<Endpoint, MarkdownParser.ParseError>>();
  HttpApi.reflect(Api, {
    onGroup: Function.constVoid,
    onEndpoint: ({ endpoint, group, mergedAnnotations, successes }) => {
      const { identifier, method, path, payload, query } = endpoint;
      const { isOpen, words: access } = accessOf(endpoint, mergedAnnotations);
      const about = said.ofCall(group.identifier, { name: identifier, method: String.toLowerCase(method), path });
      found.push(
        Result.map(Result.all([saidIn(about), saidIn(access)]), ([description, holder]) => {
          const blocks = [
            heading(2, text(words(identifier))),
            island("Call", { method, path }),
            ...description,
            island("Access", { to: isOpen ? "all" : "some" }, ...holder),
            ...shown("Query", Option.flatMap(Option.fromUndefinedOr(query), Notation.of), "in the address"),
            ...Array.flatMap(Array.fromIterable(payload), ([type, { schemas }]) =>
              Array.flatMap(Array.fromIterable(schemas), (schema) =>
                type === "application/json"
                  ? [...shown("Body", Notation.of(schema)), ...exemplified("Body", schema)]
                  : shown("Body", Notation.of(schema), type),
              ),
            ),
            ...Array.flatMap(Array.flatten(Array.fromIterable(successes.values())), (answer) =>
              Predicate.hasProperty(answer, "contentType") && Predicate.isString(answer.contentType)
                ? [paragraph(strong("Answer"), text(", a file of the type "), name(answer.contentType))]
                : Option.match(Notation.of(answer), {
                    onNone: () => [],
                    onSome: (written) => [...shown("Answer", Option.some(written)), ...exemplified("Answer", answer)],
                  }),
            ),
            ...refusals(rulesOf(`${group.identifier}.${identifier}`)),
          ];
          return { group: group.identifier, method, path, title: words(identifier), blocks };
        }),
      );
    },
  });
  return { found: yield* Effect.fromResult(Result.all(found)), groups: said.groups };
});

const sides = { staff: "Staff", customers: "Customers and visitors" };

const pageOf = (group: string, about: string, members: Array.NonEmptyReadonlyArray<Endpoint>): Page => {
  const side = String.startsWith("/api/staff/")(Array.headNonEmpty(members).path) ? "staff" : "customers";
  const title = words(String.uncapitalize(String.replace(/^staff(?=[A-Z])/, "")(group)));
  const blocks = Array.flatMap(members, (member) => member.blocks);
  /** The calls of the page at a glance, each with the way to it. */
  const glances = Array.zipWith(
    members,
    Array.filter(Array.fromIterable(chaptersOf({ blocks }).values()), ({ level }) => level === 2),
    ({ method, path }, { id, text: label }: Chapter) => island("Call", { method, path, label, id }),
  );
  return {
    part: "api",
    group: sides[side],
    file: `${root}${side}/${group}`,
    path: `${root}${side}/${group}/`,
    title,
    description: about,
    document: { blocks: [island("Calls", {}, ...glances), ...blocks] },
  };
};

/** What wsctl sends, which is a part of the contract as well. */
const events: Page = {
  part: "api",
  group: sides.staff,
  file: `${root}staff/events`,
  path: `${root}staff/events/`,
  title: "Events",
  description: "What programs get from wsctl when something happens.",
  document: {
    blocks: [
      paragraph(
        text("A hook that leads to a program sends each event as the body of a "),
        name("POST"),
        text(". "),
        link(new URL("docs/notifications/", site).href, text("Notifications")),
        text(" says how to set one up and how to check its signature."),
      ),
      ...shown("Body", Notation.of(Event)),
      heading(2, text("Who may have what sent")),
      paragraph(
        text("The "),
        name("_tag"),
        text(
          " of the activity names the event. Whoever sets up a hook for it needs the permission to see what it tells, besides the one for settings.",
        ),
      ),
      table(
        ["Event", "Needs the permission"],
        Array.map(Record.toEntries(needsOfEvent), ([event, needs]) => [name(event), name(needs)]),
      ),
    ],
  },
};

export const reference = Effect.map(endpoints, ({ found, groups }): ReadonlyArray<Page> => {
  const pages = Array.map(Record.toEntries(Array.groupBy(found, ({ group }) => group)), ([group, members]) =>
    pageOf(group, groups[group] ?? "", members),
  );
  return pipe(
    [...pages, events],
    Array.sortBy(
      Order.mapInput(Order.flip(Order.String), ({ group }: Page) => group ?? ""),
      Order.mapInput(Order.String, ({ title }: Page) => title),
    ),
  );
});

/** What these pages have in them besides text. */
const islands = {
  Calls: Schema.Struct({}),
  Call: Schema.Struct({
    method: Schema.String,
    path: Schema.String,
    label: Schema.optionalKey(Schema.String),
    id: Schema.optionalKey(Schema.String),
  }),
  Access: Schema.Struct({ to: Schema.Literals(["some", "all"]) }),
  /** What is long has a size, and is folded. */
  Shape: Schema.Struct({ label: Schema.String, kind: Schema.String, size: Schema.String }),
};

/** The path of a call, with what is to be put in told from the rest. */
const Path = <M>(h: Html.H<M>, path: string) =>
  h.code
    .class("path-of-call")
    .children(
      ...Array.map(String.split(/(?<=\/)(?=:)|(?=\/)/)(path), (step) =>
        String.startsWith(":")(step) ? h.var(step) : step,
      ),
    );

export const views = <M>(): Markdown.Islands<M> =>
  Markdown.islandsFor(islands, {
    Calls: (h: Html.H<M>, _, content) => h.div.class("calls").children(...content),
    Call: (h: Html.H<M>, { id, label, method, path }) => {
      const shape = [h.span.class(`method method-${String.toLowerCase(method)}`).children(method), Path(h, path)];
      return id === undefined
        ? h.p.class("call").children(...shape)
        : h.a
            .class("call")
            .attr("href", `#${id}`)
            .children(...shape, h.span.class("call-label").children(label));
    },
    Access: (h: Html.H<M>, { to }, content) =>
      h.div.class("access").children(Icon(h, to === "all" ? "globe" : "key"), ...content),
    Shape: (h: Html.H<M>, { kind, label, size }, content) =>
      h.details
        .class("shape")
        .attr("open", size === "" ? "" : undefined)
        .children(
          h.summary(Icon(h, "right"), h.strong(label), kind, size !== "" && h.span.class("shape-size").children(size)),
          ...content,
        ),
  });
