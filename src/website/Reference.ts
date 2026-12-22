/** The pages of the manual about the API, made from its contract. */
import { Icon } from "@nmnmcc/material/Icon";
import { Array, type Context, Function, Option, Order, pipe, Predicate, Record, Schema, String } from "effect";
import { HttpApi } from "effect/http-api";
import { type Html, Markdown } from "effect/ui/html";

import { Confirmed, CustomerInPerson, needOfCustomer, needOfStaff, StaffInPerson } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { Event, needsOfEvent } from "#domain/Hooks";

import { code, heading, island, link, name, paragraph, strong, table, text } from "./Blocks.ts";
import * as Notation from "./Notation.ts";
import { type Page, type Section, sectionsOf } from "./Page.ts";
import { site } from "./Project.ts";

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

const permission = (needs: string) => [text("Needs the permission "), name(needs), text(".")];

/** Who may call an endpoint. */
const access = (method: string, annotations: Context.Context<never>, besides: string): Markdown.Block => {
  const ofStaff = Option.map(needOfStaff(method, annotations), (needs) =>
    needs === "any"
      ? [text("Every administrator may call it.")]
      : needs === "self"
        ? [text("Every administrator may call it, even one who still has to set up two-step sign-in.")]
        : Array.length(needs) === 1
          ? Array.flatMap(needs, permission)
          : [
              text("Needs one of the permissions "),
              ...pipe(Array.map(needs, name), Array.intersperse(text(", "))),
              text("."),
            ],
  );
  const ofCustomer = Option.map(needOfCustomer(method, annotations), (needs) =>
    needs === "any"
      ? [text("Everyone who is signed in to the account may call it.")]
      : needs === "self"
        ? [text("Everyone who is signed in may call it, whether or not they have chosen an account.")]
        : needs === "owner"
          ? [text("Only the owner of the account may call it.")]
          : permission(needs),
  );
  const closed = Option.orElse(ofStaff, () => ofCustomer);
  return island(
    "Access",
    { to: Option.isSome(closed) ? "some" : "all" },
    paragraph(...Option.getOrElse(closed, () => [text("Visitors may call it.")]), text(besides)),
  );
};

/** What the contract asks for besides a permission. */
const conditions = [
  [StaffInPerson, " A program cannot, as it takes a person who is signed in."],
  [CustomerInPerson, " An administrator who acts for the customer cannot."],
  [Confirmed, " Somebody who is signed in first confirms that it is them."],
] as const;

const conditionsOf = (middlewares: Iterable<{ readonly key: string }>): string => {
  const keys = Array.map(Array.fromIterable(middlewares), ({ key }) => key);
  return pipe(
    conditions,
    Array.filter(([{ key }]) => Array.contains(keys, key)),
    Array.map(([, sentence]) => sentence),
    Array.join(""),
  );
};

/** So many lines are read at a glance. More are folded, so that the next call is not far. */
const glance = 14;

/** Something that is sent or answered, below its name. */
const shown = (label: string, type: Option.Option<string>, kind = "JSON"): ReadonlyArray<Markdown.Block> =>
  Option.match(type, {
    onNone: () => [],
    onSome: (written) => [
      island("Shape", { label, kind, lines: `${Array.length(String.split("\n")(written))}` }, code("ts", written)),
    ],
  });

/** All that can be called, in the order of the contract. */
const endpoints = Array.empty<Endpoint>();
HttpApi.reflect(Api, {
  onGroup: Function.constVoid,
  onEndpoint: ({ endpoint, group, mergedAnnotations, successes }) => {
    const { identifier, method, middlewares, path, payload, query } = endpoint;
    endpoints.push({
      group: group.identifier,
      method,
      path,
      title: words(identifier),
      blocks: [
        heading(2, text(words(identifier))),
        island("Call", { method, path }),
        access(method, mergedAnnotations, conditionsOf(middlewares)),
        ...shown("Query", Option.flatMap(Option.fromUndefinedOr(query), Notation.of), "in the address"),
        ...Array.flatMap(Array.fromIterable(payload), ([type, { schemas }]) =>
          Array.flatMap(Array.fromIterable(schemas), (schema) =>
            shown("Body", Notation.of(schema), type === "application/json" ? "JSON" : type),
          ),
        ),
        ...Array.flatMap(Array.flatten(Array.fromIterable(successes.values())), (answer) =>
          Predicate.hasProperty(answer, "contentType") && Predicate.isString(answer.contentType)
            ? [paragraph(strong("Answer"), text(", a file of the type "), name(answer.contentType))]
            : shown("Answer", Notation.of(answer)),
        ),
      ],
    });
  },
});

/** How many calls there are. */
export const calls = endpoints.length;

const sides = { staff: "Staff", customers: "Customers and visitors" };

const pageOf = (group: string, members: Array.NonEmptyReadonlyArray<Endpoint>): Page => {
  const side = String.startsWith("/api/staff/")(Array.headNonEmpty(members).path) ? "staff" : "customers";
  const title = words(String.uncapitalize(String.replace(/^staff(?=[A-Z])/, "")(group)));
  const blocks = Array.flatMap(members, (member) => member.blocks);
  /** The calls of the page at a glance, each with the way to it. */
  const glances = Array.zipWith(
    members,
    Array.filter(Array.fromIterable(sectionsOf({ blocks }).values()), ({ level }) => level === 2),
    ({ method, path }, { id, text: label }: Section) => island("Call", { method, path, label, id }),
  );
  return {
    part: "api",
    group: sides[side],
    file: `${root}${side}/${group}`,
    path: `${root}${side}/${group}/`,
    title,
    description: String.capitalize(
      Array.join(
        Array.map(members, (one) => String.uncapitalize(one.title)),
        ", ",
      ),
    ),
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

const groups: ReadonlyArray<Page> = pipe(
  endpoints,
  Array.groupBy(({ group }) => group),
  Record.toEntries,
  Array.map(([group, members]) => pageOf(group, members)),
);

export const reference: ReadonlyArray<Page> = pipe(
  [...groups, events],
  Array.sortBy(
    Order.mapInput(Order.flip(Order.String), ({ group }: Page) => group ?? ""),
    Order.mapInput(Order.String, ({ title }: Page) => title),
  ),
);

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
  Shape: Schema.Struct({ label: Schema.String, kind: Schema.String, lines: Schema.FiniteFromString }),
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
      h.div.class("access").children(Icon(h, to === "all" ? "public" : "key"), ...content),
    Shape: (h: Html.H<M>, { kind, label, lines }, content) => {
      const isFolded = lines > glance;
      return h.details
        .class("shape")
        .attr("open", isFolded ? undefined : "")
        .children(
          h.summary(
            Icon(h, "chevron_right"),
            h.strong(label),
            kind,
            isFolded && h.span.class("shape-size").children(`${lines} lines`),
          ),
          ...content,
        );
    },
  });
