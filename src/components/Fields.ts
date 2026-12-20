/** The fields of forms, with their labels and with what is wrong with them. */
import { Array, type DateTime, Match, Option, pipe, Predicate, Redacted, String, Struct } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Amount from "#domain/Amount";
import { endonyms, Language } from "#domain/Language";
import type { Currency } from "#domain/Money";
import { noNumber, type Problem, unreadableNumber } from "#domain/Problem";
import * as Rate from "#domain/Rate";
import type { InEach } from "#domain/Translated";

import { type Enclosures, problemOf, problemOfAll } from "./Files.ts";
import * as Form from "./Form.ts";
import { Outcome, type Submission, Submit } from "./Submission.ts";
import type { Wording } from "./Words.ts";
import { type Ready, Writing } from "./Writing.ts";

/** What a form gives to whoever draws it. */
export interface Parts<Whole> {
  readonly whole: Form.Cell<Whole, Whole>;
  readonly submission: Submission;
  readonly id: (path: string) => string;
  readonly ownProblem: (path: string) => Problem | undefined;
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
  readonly files: View.Part<"input", [cell: Form.Cell<ReadonlyArray<File>, Whole>]>;
  readonly receives: View.Part<"div", [cell: Form.Cell<ReadonlyArray<File>, Whole>]>;
  readonly changes: View.Part<"button", [next: Whole]>;
}

export interface Labelled {
  readonly label: string;
  readonly hint?: string | undefined;
  /** Most people have to fill it in, even though whm cannot know that. It is not called optional then. */
  readonly isExpected?: boolean;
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

export interface Counted extends Labelled {
  /** What the number counts, which stands behind it. */
  readonly unit?: string | undefined;
  /** What it means that there is no number, such as "no limit". It stands in the empty field. */
  readonly none?: string;
}

const isBlank = (text: string): boolean => String.trim(text) === "";

/** Numbers as the reader writes them. */
const numbers = (
  show: (value: number) => string,
  read: (text: string) => Option.Option<number>,
): Form.Notation<number> => ({
  show: (value) => (globalThis.Number.isFinite(value) ? show(value) : ""),
  read: (text) => (isBlank(text) ? noNumber : Option.getOrElse(read(text), () => unreadableNumber)),
});

const optionally = <A>({ read, show }: Form.Notation<A>): Form.Notation<A | null> => ({
  show: (value) => (value === null ? "" : show(value)),
  read: (text) => (isBlank(text) ? null : read(text)),
});

/** Amounts of a currency as the reader writes them. */
export const amountsOf = ({ format }: Wording, currency: Currency): Form.Notation<number> =>
  numbers(
    (amount) => format.amount({ amount: Amount.Amount.make(amount), currency }),
    (digits) => format.parseAmount(digits, currency.decimals),
  );

const nothing = Redacted.make("");

/** Choices by the texts that stand for them in the markup. */
const keyed = <A extends string>(options: Offered<A>["options"]) =>
  Array.map(options, ({ label, value }) => ({ key: value, label, value }));

export const of = <M, Whole extends object>(h: Html.H<M>, words: Wording, form: Parts<Whole>) => {
  const { format, messages } = words;
  const { common } = messages;

  const said = (problem: Problem): string => Match.valueTags(problem, common.problem(format));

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

  const notes = (path: string, { hint }: Labelled, find = form.problem) => {
    const problem = find(path);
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
          .children(said(problem)),
    ];
  };

  const framed = <C extends View.Content<M, any>>(path: string, labelled: Labelled, isRequired: boolean, control: C) =>
    h.div
      .class("field")
      .children(
        h.label
          .attr("for", form.id(path))
          .children(
            labelled.label,
            !isRequired && labelled.isExpected !== true && h.span.class("field-optional").children(common.optional),
          ),
        control,
        ...notes(path, labelled),
      );

  /** A field with a control of its own, which is given what names it and says what is wrong with it. */
  const custom = <A, C extends View.Content<M, any>>(
    cell: Form.Cell<A, Whole>,
    blank: A,
    options: Labelled,
    control: (attributes: ReturnType<typeof described> & { readonly id: string }) => C,
  ) => {
    const isRequired = form.isRequired(cell, blank);
    const attributes = { ...described(cell.path, options, isRequired), id: form.id(cell.path) };
    return framed(cell.path, options, isRequired, control(attributes));
  };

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

  /** A text that is null as long as there is none. */
  const optionalText = ({ path, set, value }: Form.Cell<string | null, Whole>, options: Texted) =>
    text({ path, value: value ?? "", set: (typed) => set(typed === "" ? null : typed) }, options);

  const area = (
    cell: Form.Cell<string, Whole>,
    {
      control = h.textarea,
      ...options
    }: Labelled & {
      readonly rows?: number;
      /** What the text is written in, if the page has to know more about it. */
      readonly control?: Html.H<M>["textarea"];
    },
  ) => {
    const isRequired = form.isRequired(cell, "");
    return framed(
      cell.path,
      options,
      isRequired,
      form.lines(control.attrs({ ...described(cell.path, options, isRequired), rows: `${options.rows ?? 4}` }), cell),
    );
  };

  /** Where files are added. If there is room for one only, the next one takes its place. */
  const roomFor = (enclosures: Form.Cell<Enclosures, Whole>): Form.Cell<ReadonlyArray<File>, Whole> => {
    const all = Form.at(enclosures, "files");
    return enclosures.value.limits.most === 1
      ? { ...all, value: [], set: (files) => all.set(Array.takeRight(files, 1)) }
      : all;
  };

  /** The files that were chosen, with what is wrong with them, and the button for more. */
  const choosing = (
    enclosures: Form.Cell<Enclosures, Whole>,
    { hint, label }: { readonly label: string; readonly hint: string },
  ) => {
    const { files: chosen, limits } = enclosures.value;
    const all = Form.at(enclosures, "files");
    const hintId = form.id(`${all.path}-hint`);
    const tooMany = problemOfAll(chosen, limits);
    const problems = Array.map(chosen, (file) => problemOf(file, limits));
    const isWrong = tooMany !== undefined || Array.some(problems, Predicate.isNotUndefined);
    return [
      h.ul.class("files").children(
        ...Array.map(chosen, (file, index) => {
          const problem = problems[index];
          return h.li
            .key(`${index}`)
            .children(
              h.span(file.name, h.span.class("faint small").children(` ${format.fileSize(file.size)}`)),
              form
                .changes(h.button.class("button button-plain"), Form.removed(all, index))
                .attr("aria-label", common.files.remove(file.name))
                .children(common.remove),
              problem !== undefined && h.p.class("field-problem").children(said(problem)),
            );
        }),
      ),
      tooMany !== undefined && h.p.class("field-problem").children(said(tooMany)),
      h.div(
        h.label.class("button").children(
          label,
          form.files(
            h.input.class("hidden").attrs({
              accept: limits.types === null ? undefined : Array.join(limits.types, ","),
              "aria-describedby": hintId,
              "aria-invalid": isWrong ? "true" : undefined,
            }),
            roomFor(enclosures),
          ),
        ),
      ),
      h.p.class("field-hint").id(hintId).children(hint),
    ];
  };

  /** What someone writes, with files. Those can also be dropped on it, and a picture can be pasted into the text. */
  const message = (
    cell: Form.Cell<string, Whole>,
    enclosures: Form.Cell<Enclosures, Whole>,
    options: Parameters<typeof area>[1],
  ) => {
    const { megabytes, most, types } = enclosures.value.limits;
    return form.receives(h.div.class("stack"), roomFor(enclosures)).children(
      area(cell, options),
      h.div.class("field").children(
        ...choosing(enclosures, {
          label: common.files.add,
          hint: common.files.hint(format.number(most), format.fileSize(megabytes * 2 ** 20), format.list(types ?? [])),
        }),
      ),
    );
  };

  /** Nothing but files. */
  const files = (enclosures: Form.Cell<Enclosures, Whole>, options: Labelled) => {
    const { megabytes, most, types } = enclosures.value.limits;
    const largest = format.fileSize(megabytes * 2 ** 20);
    const isOne = most === 1;
    return form.receives(h.div, roomFor(enclosures)).children(
      h.fieldset.class("field").children(
        h.legend(options.label),
        ...choosing(enclosures, {
          label: isOne ? common.files.choose : common.files.add,
          hint: isOne
            ? common.files.one(largest)
            : common.files.several(format.number(most), largest, format.list(types ?? [])),
        }),
        ...notes(enclosures.path, options),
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

  /** A day, in the calendar of the browser. */
  const day = <Day extends string | null>(
    cell: Form.Cell<Day, Whole>,
    blank: Day,
    read: (typed: string) => Day,
    options: Labelled,
  ) => {
    const isRequired = form.isRequired(cell, blank);
    return framed(
      cell.path,
      options,
      isRequired,
      form.text(
        h.input.attrs({ ...described(cell.path, options, isRequired), type: "date" }),
        Form.inNotation(cell, { show: (value) => value ?? "", read }),
      ),
    );
  };

  /** A moment, on the clocks of the reader. One that cannot be read is not taken, and the last one stands again. */
  const moment = <At extends DateTime.Utc | null>(
    cell: Form.Cell<At, Whole>,
    isRequired: boolean,
    read: (typed: string) => At,
    options: Labelled,
  ) =>
    framed(
      cell.path,
      options,
      isRequired,
      form.text(
        h.input.attrs({ ...described(cell.path, options, isRequired), type: "datetime-local" }),
        Form.inNotation(cell, { show: (value) => (value === null ? "" : format.localTime(value)), read }),
      ),
    );

  /** A text that the operator writes in as many languages as wanted, first in the one that others get as well. */
  const translated = (
    cell: Form.Cell<InEach<string>, Whole>,
    {
      markdown,
      rows,
      ...options
    }: Labelled & {
      readonly rows?: number;
      /** Its marks of Markdown are drawn. These are the texts that can be put into it, besides the marks. */
      readonly markdown?: ReadonlyArray<Ready>;
    },
  ) => {
    const isRequired = form.isRequired(cell, {});
    const inLanguage = (language: Language) => {
      const each: Form.Cell<string, Whole> = {
        path: `${cell.path}.${language}`,
        value: cell.value[language] ?? "",
        // A language without a text is left out.
        set: (typed) =>
          cell.set(typed === "" ? Struct.omit(cell.value, [language]) : { ...cell.value, [language]: typed }),
      };
      const attributes = { ...described(each.path, { label: "" }, false), lang: language };
      return h.div
        .key(language)
        .class("field")
        .children(
          h.label.class("field-language").attr("for", form.id(each.path)).children(endonyms[language]),
          rows === undefined
            ? form.text(h.input.attrs({ ...attributes, type: "text" }), each)
            : markdown === undefined
              ? form.lines(h.textarea.attrs({ ...attributes, rows: `${rows}` }), each)
              : Writing(h, words, form, each, {
                  field: (control) => form.lines(control.attrs({ ...attributes, rows: `${rows}` }), each),
                  isOwn: true,
                  lang: language,
                  ready: markdown,
                }),
          ...notes(each.path, { label: "" }),
        );
    };
    /** Those that have a text already, as it is not to be seen before one opens them. */
    const others = pipe(
      Struct.keys(cell.value),
      Array.filter((language) => language !== words.house),
      Array.map((language) => endonyms[language]),
    );
    return h.fieldset.class("field").children(
      h.legend(options.label, !isRequired && h.span.class("field-optional").children(common.optional)),
      inLanguage(words.house),
      h.details(
        h.summary(common.otherLanguages, Array.isReadonlyArrayNonEmpty(others) && ` · ${format.list(others)}`),
        h.div.class("stack").children(
          Array.map(
            Array.filter(Language.literals, (language) => language !== words.house),
            inLanguage,
          ),
        ),
      ),
      ...notes(cell.path, options),
    );
  };

  /** Any number of entries that have the same fields. */
  const entries = <A, C extends View.Content<M, any>>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    {
      add,
      blank,
      entry,
      ...options
    }: Labelled & {
      /** What the button says that adds one. */
      readonly add: string;
      readonly blank: A;
      readonly entry: (cell: Form.Cell<A, Whole>) => C;
    },
  ) =>
    h.fieldset.class("field").children(
      h.legend(options.label),
      ...Array.map(Form.entriesOf(cell), (each, index) =>
        h.div
          .key(`${index}`)
          .class("entry")
          .children(
            entry(each),
            form.changes(h.button.class("button button-plain"), Form.removed(cell, index)).children(common.remove),
          ),
      ),
      h.div(form.changes(h.button.class("button"), Form.added(cell, blank)).children(add)),
      ...notes(cell.path, options, form.ownProblem),
    );

  /** The digits that an authenticator shows at the moment. */
  const code = (
    cell: Omit<Form.Cell<Redacted.Redacted, Whole>, "value"> & { readonly value: Redacted.Redacted | null },
    options: Labelled,
  ) =>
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

  /** A secret of the operator at another system. One that is stored is never shown, and stays if none is typed. */
  const secret = (
    { path, set, value }: Form.Cell<Redacted.Redacted | undefined, Whole>,
    { isStored, ...options }: Labelled & { readonly isStored: boolean },
  ) =>
    framed(
      path,
      { ...options, isExpected: true },
      !isStored,
      form.secret(
        h.input.attrs({
          ...described(path, options, !isStored),
          type: "password",
          autocomplete: "off",
          placeholder: isStored ? common.stored : undefined,
        }),
        { path, value: value ?? nothing, set: (typed) => set(Redacted.value(typed) === "" ? undefined : typed) },
      ),
    );

  /** Entries in one line, with spaces or commas between them. */
  const series = <A>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    { read, show }: Form.Notation<A>,
    options: Labelled & { readonly none?: string },
  ) => {
    const isRequired = form.isRequired(cell, []);
    return framed(
      cell.path,
      options,
      isRequired,
      form.written(
        h.input.attrs({
          ...described(cell.path, options, isRequired),
          type: "text",
          autocomplete: "off",
          placeholder: options.none,
        }),
        Form.inNotation(cell, {
          show: (values) => Array.join(Array.map(values, show), ", "),
          read: (typed) =>
            pipe(
              typed,
              String.normalize("NFKC"),
              String.split(/[\s,;、]+/),
              Array.filter(String.isNonEmpty),
              Array.map(read),
            ),
        }),
      ),
    );
  };

  /** A number in the notation of the reader, with what it counts behind it. */
  const written =
    <A>(notation: Form.Notation<A>, blank: A) =>
    (cell: Form.Cell<A, Whole>, options: Counted) => {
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
              placeholder: options.none,
            }),
            Form.inNotation(cell, notation),
          ),
          options.unit !== undefined && h.span.children(options.unit),
        ),
      );
    };

  const integers = numbers(format.number, (digits) => format.parseAmount(digits, 0));
  const rates = numbers((rate) => format.percentage(Rate.Rate.make(rate)), format.parseRate);
  const decimals = numbers(format.decimal, format.parseDecimal);
  const amounts = (currency: Currency) => amountsOf(words, currency);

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
    /** Sends the form, and says what came of it. */
    submit: (label: string, success?: string) =>
      h.div.class("stack").children(Outcome(h, words, form.submission, success), Submit(h, label, form.submission)),
    /** The end of a form that stands beside what it changes: one way on, and one back. */
    finish: (label: string, back: string) =>
      h.div
        .class("stack")
        .children(
          Outcome(h, words, form.submission),
          h.div
            .class("row")
            .children(
              Submit(h, label, form.submission),
              h.a.class("button").attr("href", back).children(common.cancel),
            ),
        ),
    code,
    cell: <K extends keyof Whole & string>(key: K) => Form.at(form.whole, key),
    custom,
    text,
    optionalText,
    area,
    message,
    files,
    lines,
    translated,
    entries,
    day: (cell: Form.Cell<string, Whole>, options: Labelled) => day(cell, "", (typed) => typed, options),
    optionalDay: (cell: Form.Cell<string | null, Whole>, options: Labelled) =>
      day<string | null>(cell, null, (typed) => (typed === "" ? null : typed), options),
    moment: (cell: Form.Cell<DateTime.Utc, Whole>, options: Labelled) =>
      moment(cell, true, (typed) => Option.getOrElse(format.parseLocalTime(typed), () => cell.value), options),
    optionalMoment: (cell: Form.Cell<DateTime.Utc | null, Whole>, options: Labelled) =>
      moment<DateTime.Utc | null>(cell, false, (typed) => Option.getOrNull(format.parseLocalTime(typed)), options),
    password,
    secret,
    series,
    /** Whole numbers in one line, with spaces or commas between them. */
    integers: (cell: Form.Cell<ReadonlyArray<number>, Whole>, options: Labelled & { readonly none?: string }) =>
      series(cell, { ...integers, show: format.decimal }, options),
    checkbox,
    integer: written(integers, noNumber),
    optionalInteger: written(optionally(integers), null),
    /** A number with any decimals, such as an exchange rate. */
    decimal: written(decimals, noNumber),
    rate: (cell: Form.Cell<number, Whole>, options: Labelled) =>
      written(rates, noNumber)(cell, { ...options, unit: "%" }),
    amount: (cell: Form.Cell<number, Whole>, currency: Currency, options: Labelled) =>
      written(amounts(currency), noNumber)(cell, { ...options, unit: currency.code }),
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
