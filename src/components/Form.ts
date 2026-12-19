/**
 * Forms that are made from the schema of what they send. The schema says what
 * is wrong with a form, here just as at the server, and a form gives away only
 * what the schema lets pass.
 *
 * A form holds the encoded side of its schema, and for numbers also the text
 * that stands in the field until it reads as one. It has no markup: `Fields`
 * draws what is common, and a page may draw any other control with the parts.
 */
import { Array, Function, Optic, Option, pipe, Record, Redacted, Result, Schema, String } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { FormFocusInvalid } from "effect/ui/kit";

import * as Problem from "#domain/Problem";

/** A part of what a form holds, and how the whole looks with another value in its place. */
export interface Cell<A, Whole> {
  /** The path to it, such as `address.lines.0`. */
  readonly path: string;
  readonly value: A;
  readonly set: (value: A) => Whole;
}

/** A field of a part that is a record. */
export const at = <A extends object, K extends keyof A & string, Whole>(
  { path, set, value }: Cell<A, Whole>,
  key: K,
): Cell<A[K], Whole> => {
  const field = Optic.id<A>().key(key);
  return {
    path: path === "" ? key : `${path}.${key}`,
    value: value[key],
    set: (next) => set(field.replace(next, value)),
  };
};

/** The entries of a part that is a list. */
export const entriesOf = <A, Whole>({
  path,
  set,
  value,
}: Cell<ReadonlyArray<A>, Whole>): ReadonlyArray<Cell<A, Whole>> =>
  Array.map(value, (entry, index) => ({
    path: `${path}.${index}`,
    value: entry,
    set: (next) => set(Array.map(value, (other, position) => (position === index ? next : other))),
  }));

export const added = <A, Whole>({ set, value }: Cell<ReadonlyArray<A>, Whole>, entry: A): Whole =>
  set([...value, entry]);

export const removed = <A, Whole>({ set, value }: Cell<ReadonlyArray<A>, Whole>, index: number): Whole =>
  set(Array.remove(value, index));

/** How a value is written as text, and read again. */
export interface Notation<A> {
  readonly show: (value: A) => string;
  readonly read: (text: string) => A;
}

export const inNotation = <A, Whole>(
  { path, set, value }: Cell<A, Whole>,
  { read, show }: Notation<A>,
): Cell<string, Whole> => ({ path, value: show(value), set: (text) => set(read(text)) });

const Root = Html.ref("Form", "form");

/** Makes the form for a schema. The name of the component is only told apart from others at run time. */
export const make = <A, Whole extends object>(name: string, input: Schema.Codec<A, Whole>) => {
  const Values: Schema.Codec<Whole> = Schema.toEncoded(input);
  const Message = UiSchema.TaggedEnum({
    Changed: { values: Values, drafts: Schema.Record(Schema.String, Schema.String) },
    Pressed: {},
  });
  const Events = UiSchema.TaggedEnum({ Submitted: { input: Schema.toType(input) } });
  const decode = Schema.decodeUnknownResult(input, { errors: "all", reportInput: true });
  const problemsOf = (values: Whole): Problem.Problems =>
    Result.match(decode(values), { onFailure: ({ issue }) => Problem.ofIssue(issue), onSuccess: () => new Map() });

  return Html.component({
    name,
    props: Schema.Struct({
      initial: Values,
      /** Nothing is sent while the last thing is on its way. */
      pending: Schema.Boolean,
    }),
    model: Schema.Struct({
      values: Values,
      /** What stands in the fields whose values are not texts. */
      drafts: Schema.Record(Schema.String, Schema.String),
      /** Nobody is told what is wrong before they tried to send the form. */
      tried: Schema.Boolean,
    }),
    message: Message,
    events: Events,
  }).make({
    init: ($) => ({ values: $.props.initial, drafts: {}, tried: false }),
    update: ($, message) =>
      Message.match(message, {
        Changed: ({ drafts, values }) => ({ ...$.model, drafts, values }),
        Pressed: () =>
          $.props.pending
            ? $.model
            : Result.match(decode($.model.values), {
                onFailure: () => $.set({ ...$.model, tried: true }).run(FormFocusInvalid.make({ ref: Root })),
                onSuccess: (decoded) => $.set({ ...$.model, tried: false }).emit(Events.Submitted({ input: decoded })),
              }),
      }),
    parts: (p, { drafts, tried, values }) => {
      const problems = tried ? problemsOf(values) : new Map<string, Problem.Problem>();
      const whole: Cell<Whole, Whole> = { path: "", value: values, set: Function.identity };
      return {
        whole,
        pending: p.props.pending,
        id: (path: string): string => p.id(path),
        /** What is wrong with a part, or with the first one within it that has something. */
        problem: (path: string): Problem.Problem | undefined =>
          problems.get(path) ??
          pipe(
            Array.fromIterable(problems),
            Array.findFirst(([within]) => String.startsWith(`${path}.`)(within)),
            Option.map(([, problem]) => problem),
            Option.getOrUndefined,
          ),
        /** Whether a part may not be left blank. The schema knows, so no page has to say it. */
        isRequired: <B>(cell: Cell<B, Whole>, blank: B): boolean => problemsOf(cell.set(blank)).has(cell.path),
        /** A form that is sent before the script runs does not put what was filled in into an address. */
        root: p.part("form", (b) =>
          b.ref(Root).attrs({ method: "post", novalidate: "" }).on("submit", Message.Pressed()),
        ),
        /** A field in which a value is written as text. */
        text: p.part("input", (b, cell: Cell<string, Whole>) =>
          b
            .attr("id", p.id(cell.path))
            .value(cell.value)
            .on("input", ({ value }) => Message.Changed({ drafts, values: cell.set(value) })),
        ),
        lines: p.part("textarea", (b, cell: Cell<string, Whole>) =>
          b
            .attr("id", p.id(cell.path))
            .value(cell.value)
            .on("input", ({ value }) => Message.Changed({ drafts, values: cell.set(value) })),
        ),
        chosen: p.part("select", (b, cell: Cell<string, Whole>) =>
          b
            .attr("id", p.id(cell.path))
            .value(cell.value)
            .on("change", ({ value }) => Message.Changed({ drafts, values: cell.set(value) })),
        ),
        /** A field in which a value is written in some notation. What does not read as one stays as it is. */
        written: p.part("input", (b, { path, set, value }: Cell<string, Whole>) =>
          b
            .attr("id", p.id(path))
            .value(Option.getOrElse(Record.get(drafts, path), () => value))
            .on("input", ({ value: text }) =>
              Message.Changed({ drafts: { ...drafts, [path]: text }, values: set(text) }),
            ),
        ),
        /** The same with more than one line. */
        writtenLines: p.part("textarea", (b, { path, set, value }: Cell<string, Whole>) =>
          b
            .attr("id", p.id(path))
            .value(Option.getOrElse(Record.get(drafts, path), () => value))
            .on("input", ({ value: text }) =>
              Message.Changed({ drafts: { ...drafts, [path]: text }, values: set(text) }),
            ),
        ),
        secret: p.part("input", (b, { path, set, value }: Cell<Redacted.Redacted, Whole>) =>
          b
            .attr("id", p.id(path))
            .value(Redacted.value(value))
            .on("input", ({ value: text }) => Message.Changed({ drafts, values: set(Redacted.make(text)) })),
        ),
        checked: p.part("input", (b, cell: Cell<boolean, Whole>) =>
          b
            .attrs({ id: p.id(cell.path), type: "checkbox" })
            .checked(cell.value)
            .on("change", ({ checked }) => Message.Changed({ drafts, values: cell.set(checked) })),
        ),
        /** A button that changes what the form holds, such as by a further entry of a list. */
        changes: p.part("button", (b, next: Whole) =>
          b.attr("type", "button").on("click", Message.Changed({ drafts: {}, values: next })),
        ),
      };
    },
  });
};
