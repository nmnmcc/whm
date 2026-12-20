/** The pages of the manual about the API, made from its contract. */
import { Array, type Context, Function, Option, Order, pipe, Predicate, Record, String } from "effect";
import { HttpApi } from "effect/http-api";
import type { Markdown } from "effect/ui/html";

import { CustomerInPerson, needOfCustomer, needOfStaff, StaffInPerson } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import { code, heading, name, paragraph, strong, text } from "./Blocks.ts";
import * as Notation from "./Notation.ts";
import type { Page } from "./Page.ts";

/** Where the pages are. The guide to the API is one level above. */
const root = "docs/api/reference/";

interface Endpoint {
  readonly group: string;
  readonly path: string;
  readonly title: string;
  readonly blocks: ReadonlyArray<Markdown.Block>;
}

/** A name of the program as words, such as "Mail templates" for `mailTemplates`. */
const words = (identifier: string): string =>
  pipe(identifier, String.split(/(?=[A-Z])/), Array.map(String.toLowerCase), Array.join(" "), String.capitalize);

const permission = (needs: string) => [text("Needs the permission "), name(needs), text(".")];

/** Who may call an endpoint. */
const access = (method: string, annotations: Context.Context<never>, inPerson: string): Markdown.Block => {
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
  return paragraph(
    ...Option.getOrElse(
      Option.orElse(ofStaff, () => ofCustomer),
      () => [text("Visitors may call it.")],
    ),
    text(inPerson),
  );
};

/** The contract asks for a person where it asks for one of these, whatever else it asks for. */
const inPerson = (middlewares: Iterable<{ readonly key: string }>): string => {
  const keys = Array.map(Array.fromIterable(middlewares), ({ key }) => key);
  return Array.contains(keys, StaffInPerson.key)
    ? " A program cannot, as it takes a person who is signed in."
    : Array.contains(keys, CustomerInPerson.key)
      ? " An administrator who acts for the customer cannot."
      : "";
};

/** Something that is sent or answered, with its name above it. */
const shown = (label: string, type: Option.Option<string>, beside = ""): ReadonlyArray<Markdown.Block> =>
  Option.match(type, {
    onNone: () => [],
    onSome: (written) => [paragraph(strong(label), text(beside)), code("ts", written)],
  });

/** All that can be called, in the order of the contract. */
const endpoints = Array.empty<Endpoint>();
HttpApi.reflect(Api, {
  onGroup: Function.constVoid,
  onEndpoint: ({ endpoint, group, mergedAnnotations, successes }) => {
    const { identifier, method, middlewares, path, payload, query } = endpoint;
    endpoints.push({
      group: group.identifier,
      path,
      title: words(identifier),
      blocks: [
        heading(2, text(words(identifier))),
        code("http", `${method} ${path}`),
        access(method, mergedAnnotations, inPerson(middlewares)),
        ...shown("Query", Option.flatMap(Option.fromUndefinedOr(query), Notation.of)),
        ...Array.flatMap(Array.fromIterable(payload), ([type, { schemas }]) =>
          Array.flatMap(Array.fromIterable(schemas), (schema) =>
            shown("Body", Notation.of(schema), type === "application/json" ? "" : `, as ${type}`),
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

const sides = { staff: "Staff", customers: "Customers and visitors" };

const pageOf = (group: string, members: Array.NonEmptyReadonlyArray<Endpoint>): Page => {
  const side = String.startsWith("/api/staff/")(Array.headNonEmpty(members).path) ? "staff" : "customers";
  const title = words(String.uncapitalize(String.replace(/^staff(?=[A-Z])/, "")(group)));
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
    document: { blocks: Array.flatMap(members, ({ blocks }) => blocks) },
  };
};

export const reference: ReadonlyArray<Page> = pipe(
  endpoints,
  Array.groupBy(({ group }) => group),
  Record.toEntries,
  Array.map(([group, members]) => pageOf(group, members)),
  Array.sortBy(
    Order.mapInput(Order.flip(Order.String), ({ group }: Page) => group ?? ""),
    Order.mapInput(Order.String, ({ title }: Page) => title),
  ),
);
