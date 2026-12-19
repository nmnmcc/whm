/** The fields of forms, with their labels and with what is wrong with them. */
import { Array, Match, Option, pipe, Predicate, Redacted, String } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Amount from "#domain/Amount";
import type { Currency } from "#domain/Money";
import type { Problem } from "#domain/Problem";
import * as Rate from "#domain/Rate";

import * as Form from "./Form.ts";
import type { Wording } from "./Words.ts";

/** What a form gives to whoever draws it. */
export interface Parts<Whole> {
  readonly whole: Form.Cell<Whole, Whole>;
  readonly pending: boolean;
  readonly id: (path: string) => string;
  readonly problem: (path: string) => Problem | undefined;
  readonly isRequired: <A>(cell: Form.Cell<A, Whole>, blank: A) => boolean;
  readonly root: View.Part<"form", []>;
  readonly text: View.Part<"input", [cell: Form.Cell<string, Whole>]>;
  readonly lines: View.Part<"textarea", [cell: Form.Cell<string, Whole>]>;
  readonly chosen: View.Part<"select", [cell: Form.Cell<string, Whole>]>;
  readonly written: View.Part<"input", [cell: Form.Cell<string, Whole>]>;
  readonly writtenLines: View.Part<"textarea", [cell: Form.Cell<string, Whole>]>;
  readonly secret: View.Part<"input", [cell: Form.Cell<Redacted.Redacted, Whole>]>;
  readonly checked: View.Part<"input", [cell: Form.Cell<boolean, Whole>]>;
  readonly changes: View.Part<"button", [next: Whole]>;
}

export interface Labelled {
  readonly label: string;
  readonly hint?: string | undefined;
}

export interface Texted extends Labelled {
  readonly type?: "email" | "search" | "tel" | "text" | "url";
  /** What the browser may fill in, by the names of the HTML standard. */
  readonly autocomplete?: string;
}

export interface Offered<A> extends Labelled {
  readonly autocomplete?: string;
  readonly options: ReadonlyArray<{ readonly value: A; readonly label: string }>;
}

/** Stands for a number that was not filled in or cannot be read. No schema lets it pass. */
const unreadable = globalThis.Number.NaN;

/** Numbers as the reader writes them. */
const numbers = (
  show: (value: number) => string,
  read: (text: string) => Option.Option<number>,
): Form.Notation<number> => ({
  show: (value) => (globalThis.Number.isNaN(value) ? "" : show(value)),
  read: (text) => Option.getOrElse(read(text), () => unreadable),
});

const optionally = <A>({ read, show }: Form.Notation<A>): Form.Notation<A | null> => ({
  show: (value) => (value === null ? "" : show(value)),
  read: (text) => (String.trim(text) === "" ? null : read(text)),
});

const nothing = Redacted.make("");

/** Choices by the texts that stand for them in the markup. */
const keyed = <A extends string>(options: Offered<A>["options"]) =>
  Array.map(options, ({ label, value }) => ({ key: value, label, value }));

export const of = <M, Whole extends object>(h: Html.H<M>, { format, messages }: Wording, form: Parts<Whole>) => {
  const { common } = messages;

  const problemAt = (path: string): string | undefined => {
    const problem = form.problem(path);
    return problem === undefined ? undefined : Match.valueTags(problem, common.problem(format));
  };

  /** What a screen reader says of a control besides its label. */
  const described = (path: string, { hint }: Labelled, isRequired: boolean) => {
    const isWrong = form.problem(path) !== undefined;
    const notes = pipe(
      [hint !== undefined && form.id(`${path}-hint`), isWrong && form.id(`${path}-problem`)],
      Array.filter(Predicate.isString),
      Array.join(" "),
    );
    return {
      name: path,
      "aria-invalid": isWrong ? ("true" as const) : undefined,
      "aria-required": isRequired ? ("true" as const) : undefined,
      "aria-describedby": notes === "" ? undefined : notes,
    };
  };

  const notes = (path: string, { hint }: Labelled) => {
    const problem = problemAt(path);
    return [
      hint !== undefined &&
        h.p
          .class("field-hint")
          .id(form.id(`${path}-hint`))
          .children(hint),
      problem !== undefined &&
        h.p
          .class("field-problem")
          .id(form.id(`${path}-problem`))
          .children(problem),
    ];
  };

  const framed = <C extends View.Content<M>>(path: string, labelled: Labelled, isRequired: boolean, control: C) =>
    h.div
      .class("field")
      .children(
        h.label
          .attr("for", form.id(path))
          .children(labelled.label, !isRequired && h.span.class("field-optional").children(common.optional)),
        control,
        ...notes(path, labelled),
      );

  const text = (cell: Form.Cell<string, Whole>, options: Texted) => {
    const isRequired = form.isRequired(cell, "");
    return framed(
      cell.path,
      options,
      isRequired,
      form.text(
        h.input.attrs({
          ...described(cell.path, options, isRequired),
          type: options.type ?? "text",
          autocomplete: options.autocomplete ?? "off",
        }),
        cell,
      ),
    );
  };

  const area = (cell: Form.Cell<string, Whole>, options: Labelled & { readonly rows?: number }) => {
    const isRequired = form.isRequired(cell, "");
    return framed(
      cell.path,
      options,
      isRequired,
      form.lines(
        h.textarea.attrs({ ...described(cell.path, options, isRequired), rows: `${options.rows ?? 4}` }),
        cell,
      ),
    );
  };

  /** Each line is an entry of its own. */
  const lines = (cell: Form.Cell<ReadonlyArray<string>, Whole>, options: Texted & { readonly rows?: number }) => {
    const isRequired = form.isRequired(cell, []);
    return framed(
      cell.path,
      options,
      isRequired,
      form.writtenLines(
        h.textarea.attrs({
          ...described(cell.path, options, isRequired),
          rows: `${options.rows ?? 2}`,
          autocomplete: options.autocomplete ?? "off",
        }),
        Form.inNotation(cell, {
          show: Array.join("\n"),
          read: (typed) => pipe(String.split("\n")(typed), Array.map(String.trim), Array.filter(String.isNonEmpty)),
        }),
      ),
    );
  };

  /** The digits that an authenticator shows at the moment. */
  const code = (cell: Form.Cell<Redacted.Redacted | null, Whole>, options: Labelled) =>
    framed(
      cell.path,
      options,
      true,
      form.secret(
        h.input.attrs({
          ...described(cell.path, options, true),
          type: "text",
          inputmode: "numeric",
          autocomplete: "one-time-code",
        }),
        { ...cell, value: cell.value ?? nothing },
      ),
    );

  const password = (
    cell: Form.Cell<Redacted.Redacted, Whole>,
    options: Labelled & { readonly autocomplete: "current-password" | "new-password" | "off" },
  ) =>
    framed(
      cell.path,
      options,
      true,
      form.secret(
        h.input.attrs({
          ...described(cell.path, options, true),
          type: "password",
          autocomplete: options.autocomplete,
        }),
        cell,
      ),
    );

  /** A number in the notation of the reader, with what it counts behind it. */
  const written =
    <A>(notation: Form.Notation<A>, blank: A) =>
    (cell: Form.Cell<A, Whole>, options: Labelled & { readonly unit?: string | undefined }) => {
      const isRequired = form.isRequired(cell, blank);
      return framed(
        cell.path,
        options,
        isRequired,
        h.div.class("field-unit").children(
          form.written(
            h.input.attrs({
              ...described(cell.path, options, isRequired),
              type: "text",
              inputmode: "decimal",
              autocomplete: "off",
            }),
            Form.inNotation(cell, notation),
          ),
          options.unit !== undefined && h.span.children(options.unit),
        ),
      );
    };

  const integers = numbers(format.number, (digits) => format.parseAmount(digits, 0));
  const rates = numbers((rate) => format.percentage(Rate.Rate.make(rate)), format.parseRate);
  const amounts = (currency: Currency) =>
    numbers(
      (amount) => format.amount({ amount: Amount.Amount.make(amount), currency }),
      (digits) => format.parseAmount(digits, currency.decimals),
    );

  const chosen = <A>(
    cell: Form.Cell<A, Whole>,
    options: Labelled & { readonly autocomplete?: string },
    choices: ReadonlyArray<{ readonly value: A; readonly key: string; readonly label: string }>,
    isRequired: boolean,
  ) => {
    // What is not a choice was not made yet, or is none any more.
    const isChosen = Array.some(choices, ({ value }) => value === cell.value);
    const offers = isChosen ? choices : [{ key: "", label: common.choose, value: cell.value }, ...choices];
    return framed(
      cell.path,
      options,
      isRequired,
      form
        .chosen(
          h.select.attrs({
            ...described(cell.path, options, isRequired),
            ...(options.autocomplete === undefined ? {} : { autocomplete: options.autocomplete }),
          }),
          Form.inNotation(cell, {
            show: (value) =>
              pipe(
                offers,
                Array.findFirst((offer) => offer.value === value),
                Option.match({ onNone: () => "", onSome: ({ key }) => key }),
              ),
            read: (key) =>
              pipe(
                offers,
                Array.findFirst((offer) => offer.key === key),
                Option.match({ onNone: () => cell.value, onSome: ({ value }) => value }),
              ),
          }),
        )
        .children(Array.map(offers, ({ key, label }) => h.option.key(key).attr("value", key).children(label))),
    );
  };

  const checkbox = (cell: Form.Cell<boolean, Whole>, options: Labelled) =>
    h.div
      .class("field field-check")
      .children(
        form.checked(h.input.attrs(described(cell.path, options, false)), cell),
        h.label.attr("for", form.id(cell.path)).children(options.label),
        ...notes(cell.path, options),
      );

  return {
    /** The form itself, around its fields. */
    form: <C extends View.Children<M>>(...children: C) => form.root(h.form.class("form")).children(...children),
    code,
    cell: <K extends keyof Whole & string>(key: K) => Form.at(form.whole, key),
    text,
    area,
    lines,
    password,
    checkbox,
    integer: written(integers, unreadable),
    optionalInteger: written(optionally(integers), null),
    rate: (cell: Form.Cell<number, Whole>, options: Labelled) =>
      written(rates, unreadable)(cell, { ...options, unit: "%" }),
    amount: (cell: Form.Cell<number, Whole>, currency: Currency, options: Labelled) =>
      written(amounts(currency), unreadable)(cell, { ...options, unit: currency.code }),
    optionalAmount: (cell: Form.Cell<number | null, Whole>, currency: Currency, options: Labelled) =>
      written(optionally(amounts(currency)), null)(cell, { ...options, unit: currency.code }),
    /** A choice of one. */
    select: <A extends string>(cell: Form.Cell<A, Whole>, options: Offered<A>) =>
      chosen<A>(cell, options, keyed(options.options), true),
    /** A choice of one or none. */
    optionalSelect: <A extends string>(
      cell: Form.Cell<A | null, Whole>,
      { none, ...options }: Offered<A> & { readonly none?: string },
    ) =>
      chosen<A | null>(
        cell,
        options,
        [{ key: "", label: none ?? common.none, value: null }, ...keyed(options.options)],
        form.isRequired(cell, null),
      ),
    /** Any number of choices. */
    checks: <A extends string>(cell: Form.Cell<ReadonlyArray<A>, Whole>, options: Offered<A>) =>
      h.fieldset.class("field").children(
        h.legend(options.label),
        ...Array.map(options.options, ({ label, value }) => {
          const each: Form.Cell<boolean, Whole> = {
            path: `${cell.path}.${value}`,
            value: Array.contains(cell.value, value),
            set: (isChosen) =>
              cell.set(isChosen ? [...cell.value, value] : Array.filter(cell.value, (other) => other !== value)),
          };
          return h.div
            .key(value)
            .class("field-check")
            .children(form.checked(h.input, each), h.label.attr("for", form.id(each.path)).children(label));
        }),
        ...notes(cell.path, options),
      ),
  };
};

export type Fields<M, Whole extends object> = ReturnType<typeof of<M, Whole>>;
