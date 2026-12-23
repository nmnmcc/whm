/** The fields of forms, with their labels and with what is wrong with them. */
import { Button } from "@nmnmcc/material/Button";
import { Checkbox } from "@nmnmcc/material/Checkbox";
import { Icon } from "@nmnmcc/material/Icon";
import { IconButton } from "@nmnmcc/material/IconButton";
import { RadioGroup } from "@nmnmcc/material/Radio";
import { Ripple } from "@nmnmcc/material/Ripple";
import { SegmentedButton } from "@nmnmcc/material/SegmentedButton";
import { TextField, type TextFieldOptions } from "@nmnmcc/material/TextField";
import { Array, type DateTime, Match, Option, pipe, Predicate, Redacted, String, Struct } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Amount from "#domain/Amount";
import type { FileLimits } from "#domain/Files";
import { endonyms, Language } from "#domain/Language";
import type { Currency } from "#domain/Money";
import { strengthOf } from "#domain/Password";
import { noNumber, type Problem, unreadableNumber } from "#domain/Problem";
import * as Rate from "#domain/Rate";
import type { InEach } from "#domain/Translated";

import { Choice, type Offer } from "./Choice.ts";
import { type Enclosures, problemOf, problemOfAll } from "./Files.ts";
import * as Form from "./Form.ts";
import { RadioColumn } from "./RadioColumn.ts";
import { Secret } from "./Secret.ts";
import { Finish, Outcome, type Submission, Submit } from "./Submission.ts";
import { Unfold } from "./Unfold.ts";
import type { Wording } from "./Words.ts";
import { type Ready, Writing } from "./Writing.ts";

/** What a form gives to whoever draws it. */
export interface Parts<Whole> {
  readonly whole: Form.Cell<Whole, Whole>;
  readonly known: Whole;
  readonly unsaved: number;
  readonly submission: Submission;
  readonly wasTried: boolean;
  readonly maySend: boolean;
  readonly isRecord: boolean;
  readonly id: (path: string) => string;
  readonly ownProblem: (path: string) => Problem | undefined;
  readonly problem: (path: string) => Problem | undefined;
  readonly isRequired: <A>(cell: Form.Cell<A, Whole>, blank: A) => boolean;
  readonly refuses: (path: string, blank: unknown) => boolean;
  readonly root: View.Part<"form", []>;
  readonly control: Form.Within<Whole>;
  readonly draft: (cell: Form.Cell<string, Whole>) => string;
  readonly lines: View.Part<"textarea", [cell: Form.Cell<string, Whole>]>;
  readonly written: View.Part<"input", [cell: Form.Cell<string, Whole>]>;
  readonly files: View.Part<"input", [cell: Form.Cell<ReadonlyArray<File>, Whole>]>;
  readonly receives: View.Part<"div", [cell: Form.Cell<ReadonlyArray<File>, Whole>]>;
  readonly changes: View.Part<"button", [next: Whole]>;
}

export interface Labelled {
  readonly label: string;
  readonly hint?: string | undefined;
  /**
   * It is refused when it is blank, because of something that the schema of the form does not know or finds only once
   * the rest is right, such as what the operator demands. What the schema itself refuses need not be said.
   */
  readonly isDemanded?: boolean;
}

/** The first field of a part, which also tells what is wrong with the part as a whole. */
interface Leading extends Labelled {
  readonly wrong?: Problem | undefined;
}

export interface Texted extends Labelled {
  readonly type?: "email" | "search" | "tel" | "text" | "time" | "url";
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

const missing: Problem = { _tag: "Missing" };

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

/** The key of the choice of none. An empty one would stand for a choice that was not made yet. */
const noChoice = "-";

/** Choices by the texts that stand for them in the markup. */
const keyed = <A extends string>(options: Offered<A>["options"]) =>
  Array.map(options, ({ label, value }) => ({ key: value, label, value }));

export const of = <M, Whole extends object>(h: Html.H<M>, words: Wording, form: Parts<Whole>) => {
  const { format, messages } = words;
  const { common } = messages;

  const said = (problem: Problem | undefined): string | undefined =>
    problem === undefined ? undefined : Match.valueTags(problem, common.problem(format));

  /** What every field says of itself, whatever it looks like. */
  const about = (
    path: string,
    { hint, isDemanded = false, label, wrong }: Leading,
    isRequired: boolean,
    isEmpty = false,
  ) => ({
    label,
    hint,
    problem: said(form.problem(path) ?? wrong ?? (isDemanded && isEmpty && form.wasTried ? missing : undefined)),
    isRequired: isRequired || isDemanded,
  });

  type Typed = Pick<
    TextFieldOptions<Form.Change<Whole>>,
    "autocomplete" | "inputMode" | "leading" | "multiline" | "placeholder" | "rows" | "suffix" | "type"
  >;

  /** A field in which one types. */
  const typed = (
    path: string,
    labelled: Leading,
    isNeeded: boolean,
    value: string,
    look: Typed,
    change: (text: string, tell: Form.Tell<Whole>) => Form.Change<Whole>,
  ) =>
    form.control(h, path, (within, tell) => {
      const { hint, isRequired, label, problem } = about(path, labelled, isNeeded, isBlank(value));
      return TextField(within, {
        ...look,
        key: path,
        name: path,
        style: "outlined",
        fullWidth: true,
        label,
        required: isRequired,
        supportingText: hint,
        error: problem !== undefined,
        errorText: problem,
        errorIconLabel: common.error,
        autocomplete: look.autocomplete ?? "off",
        value,
        onUpdate: (text) => change(text, tell),
      });
    });

  /** A field whose value is the text itself. */
  const plainly = (cell: Form.Cell<string, Whole>, options: Leading, isRequired: boolean, look: Typed) =>
    typed(cell.path, options, isRequired, cell.value, look, (text, tell) => tell(cell.set(text)));

  /** A field in which a value stands in some notation. What does not read as one stays as it is. */
  const inNotation = <A>(
    cell: Form.Cell<A, Whole>,
    notation: Form.Notation<A>,
    options: Labelled,
    isRequired: boolean,
    look: Typed,
  ) => {
    const { path, set, value } = Form.inNotation(cell, notation);
    return typed(path, options, isRequired, form.draft({ path, set, value }), look, (next, tell) =>
      tell(set(next), { [path]: next }),
    );
  };

  /** Something that has a look of its own, with what it is called above it and whether it has to be there. */
  const grouped = <C extends View.Children<M>>(path: string, options: Labelled, isNeeded: boolean, ...children: C) => {
    const problem = said(form.ownProblem(path));
    return h.fieldset
      .class("group")
      .children(
        h.legend(options.label, isNeeded && "*"),
        options.hint !== undefined && h.p.class("group-hint").children(options.hint),
        ...children,
        problem !== undefined && h.p.class("group-problem").attr("role", "alert").children(problem),
      );
  };

  /** Several fields that belong together. */
  const group = <C extends View.Children<M>>(path: string, options: Labelled, ...children: C) =>
    grouped(path, options, false, ...children);

  const text = (cell: Form.Cell<string, Whole>, options: Texted) =>
    plainly(cell, options, form.isRequired(cell, ""), {
      type: options.type ?? "text",
      autocomplete: options.autocomplete,
    });

  /** A text that is null as long as there is none. */
  const optionalText = ({ path, set, value }: Form.Cell<string | null, Whole>, options: Texted) =>
    text({ path, value: value ?? "", set: (next) => set(next === "" ? null : next) }, options);

  const area = (cell: Form.Cell<string, Whole>, options: Labelled & { readonly rows?: number }) =>
    plainly(cell, options, form.isRequired(cell, ""), { multiline: true, rows: options.rows ?? 4 });

  /** A button that changes what the form holds, such as by a further entry of a list. */
  const changes = (label: string, next: Whole, icon?: string) =>
    form.changes(Button(h, { label, icon, color: icon === undefined ? "text" : "tonal" }), next);

  /** The same without words, beside what it changes. */
  const changesBeside = (icon: string, label: string, next: Whole, isPossible = true) =>
    form.changes(IconButton(h, { icon, ariaLabel: label, softDisabled: !isPossible }), next);

  /** A sheet to write on. What is above it has its label, and knows where the cursor is. */
  const sheet = (
    cell: Form.Cell<string, Whole>,
    options: Leading & { readonly rows?: number },
    control: Html.H<M>["textarea"],
  ) => {
    const { hint, isRequired, problem } = about(cell.path, options, form.isRequired(cell, ""), isBlank(cell.value));
    const note = problem ?? hint;
    const noteId = form.id(`${cell.path}-note`);
    return h.div
      .class("writing")
      .attr("data-wrong", problem === undefined ? undefined : "")
      .children(
        form.lines(
          control.attrs({
            name: cell.path,
            required: isRequired ? "" : undefined,
            "aria-invalid": problem === undefined ? undefined : "true",
            "aria-describedby": note === undefined ? undefined : noteId,
            rows: `${options.rows ?? 6}`,
          }),
          cell,
        ),
        note !== undefined &&
          h.p
            .class(problem === undefined ? "group-hint" : "group-problem")
            .id(noteId)
            .children(note),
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
    const { files: added, limits } = enclosures.value;
    const chosen = Form.at(enclosures, "files");
    const hintId = form.id(`${chosen.path}-hint`);
    const tooMany = said(problemOfAll(added, limits));
    const problems = Array.map(added, (file) => said(problemOf(file, limits)));
    const isWrong = tooMany !== undefined || Array.some(problems, Predicate.isNotUndefined);
    return h.div.class("stack").children(
      h.ul.class("files").children(
        ...Array.map(added, (file, index) =>
          h.li
            .key(`${index}`)
            .attr("data-wrong", problems[index] === undefined ? undefined : "")
            .children(
              Icon(h, "attach_file"),
              h.span.class("files-name").children(file.name),
              h.span.class("faint").children(problems[index] ?? format.fileSize(file.size)),
              changesBeside("close", common.files.remove(file.name), Form.removed(chosen, index)),
            ),
        ),
      ),
      tooMany !== undefined && h.p.class("group-problem").children(tooMany),
      h.div.class("row").children(
        h.label.class("attach md-interactive md-focus-ring-within").children(
          Ripple(h),
          Icon(h, "attach_file"),
          h.span(label),
          form.files(
            h.input.class("hidden").attrs({
              accept: limits.types === null ? undefined : Array.join(limits.types, ","),
              "aria-describedby": hintId,
              "aria-invalid": isWrong ? "true" : undefined,
            }),
            roomFor(enclosures),
          ),
        ),
        h.p.class("group-hint").id(hintId).children(hint),
      ),
    );
  };

  /** How many files can be sent, and of which kind. */
  const roomIn = ({ megabytes, most, types }: FileLimits): string => {
    const largest = format.fileSize(megabytes * 2 ** 20);
    return most === 1
      ? common.files.one(largest)
      : common.files.hint(format.number(most), largest, format.list(types ?? []));
  };

  /**
   * A text with the marks of Markdown, with buttons for them and for texts
   * that are ready. If it can have files, those can also be dropped on it, and
   * a picture can be pasted into the text.
   */
  const writing = (
    cell: Form.Cell<string, Whole>,
    {
      enclosures,
      isOwn,
      lang,
      ready = [],
      ...options
    }: Leading & {
      readonly rows?: number;
      /** Whether it is a text of the operator, whose links can be followed. */
      readonly isOwn: boolean;
      readonly lang?: Language | undefined;
      readonly ready?: ReadonlyArray<Ready>;
      readonly enclosures?: Form.Cell<Enclosures, Whole>;
    },
  ) => {
    const { isRequired, label } = about(cell.path, options, form.isRequired(cell, ""));
    const sheets = Writing(h, words, form, cell, {
      label: isRequired ? `${label}*` : label,
      isOwn,
      lang,
      ready,
      field: (control) => sheet(cell, options, control),
    });
    return enclosures === undefined
      ? sheets
      : form.receives(h.div.class("stack"), roomFor(enclosures)).children(
          sheets,
          choosing(enclosures, {
            label: common.files.add,
            hint: `${roomIn(enclosures.value.limits)} ${common.files.drop}`,
          }),
        );
  };

  /** Nothing but files, with a name if they are not a part of something that has one. */
  const files = (enclosures: Form.Cell<Enclosures, Whole>, options?: Labelled) => {
    const { limits } = enclosures.value;
    const room = choosing(enclosures, {
      label: limits.most === 1 ? common.files.choose : common.files.add,
      hint: roomIn(limits),
    });
    return form
      .receives(h.div, roomFor(enclosures))
      .children(
        options === undefined
          ? room
          : grouped(enclosures.path, options, form.isRequired(Form.at(enclosures, "files"), []), room),
      );
  };

  /** Each line is an entry of its own. */
  const lines = (cell: Form.Cell<ReadonlyArray<string>, Whole>, options: Texted & { readonly rows?: number }) =>
    inNotation(
      cell,
      {
        show: Array.join("\n"),
        read: (written) => pipe(String.split("\n")(written), Array.map(String.trim), Array.filter(String.isNonEmpty)),
      },
      options,
      form.isRequired(cell, []),
      { multiline: true, rows: options.rows ?? 2, autocomplete: options.autocomplete },
    );

  /** A day, in the calendar of the browser. */
  const day = <Day extends string | null>(
    cell: Form.Cell<Day, Whole>,
    blank: Day,
    read: (text: string) => Day,
    options: Labelled,
  ) =>
    plainly(Form.inNotation(cell, { show: (value) => value ?? "", read }), options, form.isRequired(cell, blank), {
      type: "date",
    });

  /** A moment, on the clocks of the reader. One that cannot be read is not taken, and the last one stands again. */
  const moment = <At extends DateTime.Utc | null>(
    cell: Form.Cell<At, Whole>,
    read: (text: string) => At,
    options: Labelled,
  ) =>
    plainly(
      Form.inNotation(cell, { show: (value) => (value === null ? "" : format.localTime(value)), read }),
      options,
      form.refuses(cell.path, null),
      { type: "datetime-local" },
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
    const inLanguage = (language: Language, labelled: Leading) => {
      const each: Form.Cell<string, Whole> = {
        path: `${cell.path}.${language}`,
        value: cell.value[language] ?? "",
        // A language without a text is left out.
        set: (next) =>
          cell.set(next === "" ? Struct.omit(cell.value, [language]) : { ...cell.value, [language]: next }),
      };
      return h.div
        .key(language)
        .attr("lang", language)
        .children(
          rows !== undefined && markdown !== undefined
            ? writing(each, { ...labelled, rows, isOwn: true, lang: language, ready: markdown })
            : plainly(each, labelled, false, rows === undefined ? { type: "text" } : { multiline: true, rows }),
        );
    };
    /** Those that have a text already, as it is not to be seen before one opens them. */
    const others = pipe(
      Struct.keys(cell.value),
      Array.filter((language) => language !== words.house),
      Array.map((language) => endonyms[language]),
    );
    return h.div.class("translated").children(
      inLanguage(words.house, {
        ...options,
        // It may be blank as soon as another language has a text.
        isDemanded: form.isRequired(cell, Struct.omit(cell.value, [words.house])),
        wrong: form.ownProblem(cell.path),
      }),
      Unfold(
        h,
        h.span
          .class("with-icon")
          .children(
            Icon(h, "translate"),
            h.span(common.otherLanguages, Array.isReadonlyArrayNonEmpty(others) && ` · ${format.list(others)}`),
          ),
        h.div.class("stack").children(
          Array.map(
            Array.filter(Language.literals, (language) => language !== words.house),
            (language) => inLanguage(language, { label: endonyms[language] }),
          ),
        ),
      ),
    );
  };

  /** Any number of entries that have the same fields, and below them what adds one. */
  const added = <A, C extends View.Content<M, any>, D extends View.Children<M>[number]>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    {
      entry,
      isOrdered,
      ...options
    }: Labelled & {
      readonly entry: (cell: Form.Cell<A, Whole>) => C;
      /** Whether it matters which of them comes first. */
      readonly isOrdered?: boolean;
    },
    adding: D,
  ) =>
    grouped(
      cell.path,
      options,
      form.isRequired(cell, []),
      ...Array.map(Form.entriesOf(cell), (each, index) =>
        h.div
          .key(`${index}`)
          .class("entry")
          .children(
            h.div.class("entry-fields").children(entry(each)),
            h.div
              .class("entry-changes")
              .children(
                isOrdered === true && [
                  changesBeside("arrow_upward", common.moveUp, Form.moved(cell, index, -1), index > 0),
                  changesBeside(
                    "arrow_downward",
                    common.moveDown,
                    Form.moved(cell, index, 1),
                    index < cell.value.length - 1,
                  ),
                ],
                changesBeside("delete", common.remove, Form.removed(cell, index)),
              ),
          ),
      ),
      adding,
    );

  /** Entries of which a button adds a blank one, in an order that can be changed. */
  const entries = <A, C extends View.Content<M, any>>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    {
      add,
      blank,
      ...options
    }: Parameters<typeof added<A, C, null>>[1] & {
      /** What the button says that adds one. */
      readonly add: string;
      readonly blank: A;
    },
  ) => added(cell, options, h.div(changes(add, Form.added(cell, blank), "add")));

  /** What nobody shall read over the shoulder. Whoever types it can have a look. */
  const hidden = (
    { path, set, value }: Form.Cell<Redacted.Redacted, Whole>,
    options: Labelled,
    isRequired: boolean,
    look: { readonly autocomplete: string; readonly hasDigits?: boolean },
  ) =>
    form.control(h, path, (within, tell) =>
      Secret(within, {
        props: { ...about(path, options, isRequired, Redacted.value(value) === ""), name: path, value, ...look },
        onEmit: { Typed: ({ value: next }) => tell(set(next)) },
      }),
    );

  /** The digits that an authenticator shows at the moment. */
  const code = (
    given: Omit<Form.Cell<Redacted.Redacted, Whole>, "value"> & { readonly value: Redacted.Redacted | null },
    options: Labelled,
  ) => {
    const cell = { ...given, value: given.value ?? nothing };
    return hidden(cell, options, form.isRequired(cell, nothing), { autocomplete: "one-time-code", hasDigits: true });
  };

  const password = (
    cell: Form.Cell<Redacted.Redacted, Whole>,
    options: Labelled & { readonly autocomplete: "current-password" | "new-password" | "off" },
  ) => hidden(cell, options, form.isRequired(cell, nothing), { autocomplete: options.autocomplete });

  /** A password that someone chooses for themselves, with how hard it is to guess. */
  const newPassword = (cell: Form.Cell<Redacted.Redacted, Whole>, label: string) => {
    const { hint, strength } = messages.entrance.choose;
    const chosen = Redacted.value(cell.value);
    return h.div.class("stack").children(
      password(cell, { label, hint: hint(format.number(words.passwordLength)), autocomplete: "new-password" }),
      h.p
        .class("group-hint")
        .attr("role", "status")
        .children(chosen.length >= words.passwordLength && strength[strengthOf(chosen)]),
    );
  };

  /** A secret at another system. One that is stored is never shown, and stays if none is typed. */
  const secret = (
    cell: Form.Cell<Redacted.Redacted | undefined, Whole>,
    { isStored, ...options }: Labelled & { readonly isStored: boolean },
  ) =>
    hidden(
      {
        path: cell.path,
        value: cell.value ?? nothing,
        set: (next) => cell.set(Redacted.value(next) === "" ? undefined : next),
      },
      {
        ...options,
        hint: options.hint ?? (isStored ? common.stored : undefined),
        isDemanded: !isStored && options.isDemanded === true,
      },
      !isStored && form.isRequired(cell, undefined),
      { autocomplete: "off" },
    );

  /**
   * A secret of several lines, such as a key. It can be seen while it is
   * pasted, as a key is not typed, and is never shown once it is stored.
   */
  const secretArea = (
    { path, set, value }: Form.Cell<Redacted.Redacted | undefined, Whole>,
    { isStored, ...options }: Labelled & { readonly isStored: boolean },
  ) =>
    plainly(
      {
        path,
        value: value === undefined ? "" : Redacted.value(value),
        set: (next) => set(String.trim(next) === "" ? undefined : Redacted.make(next)),
      },
      { ...options, hint: options.hint ?? (isStored ? common.stored : undefined) },
      !isStored,
      { multiline: true, rows: 4, autocomplete: "off" },
    );

  /** Entries in one line, with spaces or commas between them. */
  const series = <A>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    { read, show }: Form.Notation<A>,
    { none, unit, ...options }: Counted,
  ) =>
    inNotation(
      cell,
      {
        show: (values) => Array.join(Array.map(values, show), ", "),
        read: (line) =>
          pipe(
            line,
            String.normalize("NFKC"),
            String.split(/[\s,;、]+/),
            Array.filter(String.isNonEmpty),
            Array.map(read),
          ),
      },
      { ...options, hint: options.hint ?? (Array.isReadonlyArrayEmpty(cell.value) ? none : undefined) },
      form.isRequired(cell, []),
      { type: "text", placeholder: none, suffix: unit },
    );

  /** A number in the notation of the reader, with what it counts behind it. */
  const written =
    <A>(notation: Form.Notation<A>, blank: A) =>
    (cell: Form.Cell<A, Whole>, { none, unit, ...options }: Counted) =>
      inNotation(
        cell,
        notation,
        { ...options, hint: options.hint ?? (cell.value === blank ? none : undefined) },
        form.isRequired(cell, blank),
        { type: "text", inputMode: "decimal", placeholder: none, suffix: unit },
      );

  // Without separators of thousands, as people type a number and as fields of amounts write theirs: a port or the
  // number of a client at an accountant's is no amount.
  const integers = numbers(format.decimal, (digits) => format.parseAmount(digits, 0));
  const rates = numbers((rate) => format.percentage(Rate.Rate.make(rate)), format.parseRate);
  const decimals = numbers(format.decimal, format.parseDecimal);
  const amounts = (currency: Currency) => amountsOf(words, currency);

  const chosen = <A>(
    cell: Form.Cell<A, Whole>,
    options: Labelled & { readonly autocomplete?: string },
    choices: ReadonlyArray<{ readonly value: A; readonly key: string; readonly label: string }>,
    isRequired: boolean,
  ) =>
    form.control(h, cell.path, (within, tell) =>
      Choice(within, {
        props: {
          ...about(cell.path, options, isRequired),
          options: Array.map(choices, ({ key, label }) => ({ value: key, label })),
          value: pipe(
            choices,
            Array.findFirst(({ value }) => value === cell.value),
            // What is not a choice was not made yet, or is none any more.
            Option.match({ onNone: () => null, onSome: ({ key }) => key }),
          ),
          autocomplete: options.autocomplete,
        },
        onEmit: {
          Picked: ({ value: picked }) =>
            pipe(
              choices,
              Array.findFirst(({ key }) => key === picked),
              Option.match({ onNone: () => undefined, onSome: ({ value }) => tell(cell.set(value)) }),
            ),
          Typed: () => undefined,
        },
      }),
    );

  /** Where the form keeps what somebody types to find something. It is no value, as nothing was chosen yet. */
  const searchOf = ({ path }: Form.Cell<string, Whole>) => `${path}-search`;

  /** What somebody types to find something for a field, for whoever looks for it. */
  const looking = (cell: Form.Cell<string, Whole>): string =>
    form.draft({ path: searchOf(cell), value: "", set: () => form.whole.value });

  /** A choice among so many that the server has to look for them. */
  const lookup = (
    cell: Form.Cell<string, Whole>,
    options: Labelled & {
      readonly found: ReadonlyArray<Offer>;
      /** What stands there as long as nothing was found. */
      readonly empty: string;
    },
  ) =>
    form.control(h, cell.path, (within, tell) =>
      Choice(within, {
        props: {
          ...about(cell.path, options, form.isRequired(cell, "")),
          options: options.found,
          value: cell.value === "" ? null : cell.value,
          empty: options.empty,
        },
        onEmit: {
          Picked: ({ value }) => tell(cell.set(value), { [searchOf(cell)]: "" }),
          Typed: (typing) => tell(form.whole.value, { [searchOf(cell)]: typing.text }),
        },
      }),
    );

  const checkbox = (cell: Form.Cell<boolean, Whole>, options: Labelled) => {
    const { hint, isRequired, label, problem } = about(cell.path, options, form.isRequired(cell, false));
    const note = problem ?? hint;
    return h.div.class("check").children(
      form.control(h, cell.path, (within, tell) =>
        Checkbox(within, {
          checked: cell.value,
          label: isRequired ? `${label}*` : label,
          required: isRequired,
          error: problem !== undefined,
          name: cell.path,
          onToggle: (isChecked) => tell(cell.set(isChecked)),
        }),
      ),
      note !== undefined &&
        h.p
          .class(problem === undefined ? "group-hint" : "group-problem")
          .attr("role", problem === undefined ? undefined : "alert")
          .children(note),
    );
  };

  /** A control that a page draws itself. It learns what each part of what it changes has to say of itself. */
  const drawn = <A>(
    { path }: Form.Cell<A, Whole>,
    draw: (
      within: Html.H<Form.Change<Whole>>,
      tell: Form.Tell<Whole>,
      sayOf: (part: string) => { readonly isRequired: boolean; readonly problem: string | null },
    ) => ReturnType<Form.Draw<Whole>>,
  ) =>
    form.control(h, path === "" ? "whole" : path, (within, tell) =>
      draw(within, tell, (part) => {
        const whole = path === "" ? part : `${path}.${part}`;
        return { isRequired: form.refuses(whole, ""), problem: said(form.problem(whole)) ?? null };
      }),
    );

  /** The form with the choice that a control names. */
  const choose = <A extends string | null>(
    cell: Form.Cell<A, Whole>,
    options: Offered<A & {}>["options"],
    picked: string | undefined,
  ): Whole =>
    pipe(
      options,
      Array.findFirst(({ value }) => value === picked),
      Option.match({ onNone: () => cell.set(cell.value), onSome: ({ value }) => cell.set(value) }),
    );

  /** Something that can be done without. Whoever switches it on sees what it needs. */
  const switched = <A, C extends View.Content<M, any>>(
    { path, set, value }: Form.Cell<A | null, Whole>,
    { start, ...options }: Labelled & { readonly start: A },
    needs: (cell: Form.Cell<A, Whole>) => C,
  ) =>
    h.div.children(
      checkbox({ path: `${path}-isOn`, value: value !== null, set: (isOn) => set(isOn ? start : null) }, options),
      value !== null && h.div.class("switched-needs").children(needs({ path, value, set })),
    );

  /** A choice of one among few, all of which are seen, as the fields below depend on it. It is demanded if none is made at first. */
  const radios = <A extends string | null>(
    cell: Form.Cell<A, Whole>,
    {
      hint,
      isColumn = false,
      isDemanded = false,
      label,
      options,
    }: Labelled & {
      /** They stand below each other, as befits names that are long, or that need a line about them. */
      readonly isColumn?: boolean;
      readonly options: ReadonlyArray<Offered<A & {}>["options"][number] & { readonly about?: string }>;
    },
  ) => {
    const problem = said(form.problem(cell.path));
    return h.div.class("group").children(
      h.p
        .class("group-label")
        .attr("aria-hidden", "true")
        .children(label, isDemanded && "*"),
      form.control(h, cell.path, (within, tell) => {
        const onPick = (picked: string | undefined) => tell(choose(cell, options, picked));
        const { value } = cell;
        const hasProblem = problem !== undefined;
        return isColumn
          ? RadioColumn(within, { label, options, value, isRequired: isDemanded, hasProblem, onPick })
          : RadioGroup(within, {
              label,
              orientation: "horizontal",
              items: options,
              value,
              required: isDemanded,
              error: hasProblem,
              onPick,
            });
      }),
      hint !== undefined && h.p.class("group-hint").children(hint),
      problem !== undefined && h.p.class("group-problem").attr("role", "alert").children(problem),
    );
  };

  /** The same with a choice of none, which stands last. */
  const optionalRadios = <A extends string>(
    { path, set, value }: Form.Cell<A | null, Whole>,
    { none, options, ...labelled }: Offered<A> & { readonly none: string },
  ) =>
    radios<string>(
      {
        path,
        value: value ?? noChoice,
        set: (key) =>
          set(
            pipe(
              options,
              Array.findFirst((option) => option.value === key),
              Option.match({ onNone: () => null, onSome: Struct.get("value") }),
            ),
          ),
      },
      { ...labelled, isColumn: true, options: [...options, { value: noChoice, label: none }] },
    );

  /** The same in one button, for two or three short names. */
  const segments = <A extends string>(cell: Form.Cell<A, Whole>, { hint, label, options }: Offered<A>) =>
    h.div.class("group").children(
      h.p.class("group-label").attr("aria-hidden", "true").children(label),
      form.control(h, cell.path, (within, tell) =>
        SegmentedButton(within, {
          ariaLabel: label,
          required: true,
          segments: options,
          value: [cell.value],
          onChange: ([picked]) => tell(choose(cell, options, picked)),
        }),
      ),
      hint !== undefined && h.p.class("group-hint").children(hint),
    );

  const around =
    (look: string) =>
    <C extends View.Children<M>>(...children: C) => {
      const root = form.root(h.form.class(look));
      if (form.maySend) return root.children(...children);
      // What exists is worth a look all the same. The form takes the focus, so that a keyboard scrolls what it shows.
      return form.isRecord
        ? root.attr("tabindex", "0").children(
            h.fieldset
              .class(look)
              .attr("disabled", "")
              .children(...children),
          )
        : root.attr("hidden", "");
    };

  return {
    /** Whether whoever looks may send the form, or only sees what it holds. */
    maySend: form.maySend,
    /** The form itself, around its fields. */
    form: around("form"),
    /** A long form, around the sections that it has. */
    sections: around("stack stack-l"),
    /** A form whose groups are cards, beside each other where there is room. */
    sheet: around("form form-sheet"),
    /** A form with something beside its fields, or below them in a narrow window, such as what it comes to. */
    beside: around("form-beside"),
    /** Sends the form, and says what went wrong. */
    submit: (label: string, color?: "filled" | "tonal" | "outlined") =>
      h.div.class("stack").children(Outcome(h, words, form.submission), Submit(h, label, form.submission, color)),
    /** The end of a form that changes what is there: it says how much is not saved yet, and stays in view as long as something is. */
    save: () => {
      const { known, submission, unsaved } = form;
      const isBehind = form.isRecord && unsaved > 0;
      return h.div
        .class("stack", isBehind && "unsaved")
        .children(
          Outcome(h, words, submission),
          h.div
            .class("row")
            .children(
              isBehind && h.span.attr("role", "status").children(common.unsaved(format.count(unsaved))),
              isBehind && form.changes(Button(h, { label: common.undo, color: "text" }), known),
              Submit(h, common.save, submission),
            ),
        );
    },
    /** The end of a form that stands beside what it changes: one way on, and one back. */
    finish: (label: string, back: string) =>
      h.div
        .class("stack")
        .children(Outcome(h, words, form.submission), Finish(h, words, back, Submit(h, label, form.submission), label)),
    code,
    cell: <K extends keyof Whole & string>(key: K) => Form.at(form.whole, key),
    changes,
    changesBeside,
    group,
    /** Controls that a page draws itself, all of which change one and the same list. */
    composed: <A, C extends View.Children<M>>(
      cell: Form.Cell<ReadonlyArray<A>, Whole>,
      options: Labelled,
      ...children: C
    ) => grouped(cell.path, options, form.isRequired(cell, []), ...children),
    text,
    optionalText,
    area,
    files,
    writing,
    lines,
    translated,
    added,
    entries,
    day: (cell: Form.Cell<string, Whole>, options: Labelled) => day(cell, "", (next) => next, options),
    optionalDay: (cell: Form.Cell<string | null, Whole>, options: Labelled) =>
      day<string | null>(cell, null, (next) => (next === "" ? null : next), options),
    moment: (cell: Form.Cell<DateTime.Utc, Whole>, options: Labelled) =>
      moment(cell, (next) => Option.getOrElse(format.parseLocalTime(next), () => cell.value), options),
    optionalMoment: (cell: Form.Cell<DateTime.Utc | null, Whole>, options: Labelled) =>
      moment<DateTime.Utc | null>(cell, (next) => Option.getOrNull(format.parseLocalTime(next)), options),
    newPassword,
    password,
    secret,
    secretArea,
    series,
    /** Whole numbers in one line, with spaces or commas between them. */
    integers: (cell: Form.Cell<ReadonlyArray<number>, Whole>, options: Counted) =>
      series(cell, { ...integers, show: format.decimal }, options),
    checkbox,
    drawn,
    switched,
    radios,
    optionalRadios,
    segments,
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
      chosen<A>(cell, options, keyed(options.options), form.refuses(cell.path, "")),
    /** A choice of one or none. */
    optionalSelect: <A extends string>(
      cell: Form.Cell<A | null, Whole>,
      { none, ...options }: Offered<A> & { readonly none?: string },
    ) =>
      chosen<A | null>(
        cell,
        options,
        [{ key: noChoice, label: none ?? common.none, value: null }, ...keyed(options.options)],
        form.isRequired(cell, null),
      ),
    looking,
    lookup,
    /** Any number of choices. */
    checks: <A extends string>(cell: Form.Cell<ReadonlyArray<A>, Whole>, options: Offered<A>) =>
      grouped(
        cell.path,
        options,
        form.isRequired(cell, []),
        ...Array.map(options.options, ({ label, value }) =>
          form.control(h, `${cell.path}.${value}`, (within, tell) =>
            Checkbox(within, {
              checked: Array.contains(cell.value, value),
              label,
              name: `${cell.path}.${value}`,
              onToggle: (isChosen) =>
                tell(
                  cell.set(isChosen ? [...cell.value, value] : Array.filter(cell.value, (other) => other !== value)),
                ),
            }),
          ),
        ),
      ),
  };
};

export type Fields<M, Whole extends object> = ReturnType<typeof of<M, Whole>>;
