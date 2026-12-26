/** The fields of forms, with their labels and with what is wrong with them. */
import { Array, type DateTime, identity, Match, Option, pipe, Predicate, Redacted, String, Struct } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Amount from "#domain/Amount";
import type { FileLimits } from "#domain/Files";
import { endonyms, Language } from "#domain/Language";
import { finerDecimals, thousandths, UnitPrice } from "#domain/Metering";
import type { Currency } from "#domain/Money";
import { strengthOf } from "#domain/Password";
import { noNumber, type Problem, unreadableNumber } from "#domain/Problem";
import * as Rate from "#domain/Rate";
import type { InEach } from "#domain/Translated";
import { normalized } from "#domain/Unicode";

import { Button, IconButton, type Look } from "./Button.ts";
import {
  type About,
  BareCheck,
  BareSwitch,
  Check,
  Field,
  FieldSet,
  Note,
  noteOf,
  Radios,
  saying,
  Segments,
  SelectField,
  Several,
  Switch,
  TextArea,
  TextField,
} from "./Control.ts";
import { Digits } from "./Digits.ts";
import { explain } from "./Failure.ts";
import { type Enclosures, problemOf, problemOfAll } from "./Files.ts";
import * as Form from "./Form.ts";
import { Icon, type IconName } from "./Icon.ts";
import { Lookup, type Offer } from "./Lookup.ts";
import { Secret } from "./Secret.ts";
import { Finish, Outcome, type Submission, Submit } from "./Submission.ts";
import { Unfold } from "./Unfold.ts";
import type { Wording } from "./Words.ts";
import { type Ready, type Tools, Writing } from "./Writing.ts";

/** A text that stands as it is. */
const plain: Form.Notation<string> = { read: identity, show: identity };

/** What a form gives to whoever draws it. */
export interface Parts<Whole> {
  readonly whole: Form.Cell<Whole, Whole>;
  readonly known: Whole;
  readonly unsaved: number;
  readonly submission: Submission;
  readonly blamed: string | null;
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
  readonly sends: View.Part<"button", [next: Whole]>;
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
  /** Why what it holds will be refused, if the page knows that before the form is sent. */
  readonly refused?: string | undefined;
}

/** How a text of several lines is written. Without rows it is a single line. */
interface Lines {
  readonly rows?: number | undefined;
  /** Its marks of Markdown are drawn. These are the texts that can be put into it, besides the marks. */
  readonly markdown?: ReadonlyArray<Ready> | undefined;
}

/** The first field of a part, which also tells what is wrong with the part as a whole. */
interface Leading extends Labelled {
  readonly wrong?: Problem | undefined;
}

export interface Texted extends Leading {
  readonly type?: "email" | "search" | "tel" | "text" | "time" | "url";
  /** What the browser may fill in, by the names of the HTML standard. */
  readonly autocomplete?: string;
  /** What stands behind each of them, such as the domain after a name below it. */
  readonly unit?: string;
  /** What it means that there is no text, such as the usual name. It stands in the empty field. */
  readonly none?: string;
}

export interface Offered<A> extends Labelled {
  readonly autocomplete?: string;
  readonly options: ReadonlyArray<{
    readonly value: A;
    readonly label: string;
    /** It is there, and cannot be chosen now. Only a list says that. */
    readonly isOff?: boolean;
  }>;
}

/** A choice that says more than its name. */
interface Told<A> {
  readonly value: A;
  readonly label: string;
  readonly about?: string;
  /** What stands at the end of its line, such as what it costs. */
  readonly end?: string;
  /** It is there, and cannot be chosen now. */
  readonly isOff?: boolean;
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
    (typed) => format.parseAmount(typed, currency.decimals),
  );

const nothing = Redacted.make("");

/** The key of the choice of none. An empty one would stand for a choice that was not made yet. */
const noChoice = "-";

/** Choices by the texts that stand for them in the markup. */
const keyed = <A extends string>(options: Offered<A>["options"]) =>
  Array.map(options, ({ isOff, label, value }) => ({ key: value, label, value, isOff }));

/**
 * How a long form stands on its page: its short fields two and two, or each field in a row of its own like a list, with
 * its name before it, switches in place of boxes to tick, and at the end in which form or range it is.
 */
export type Sheet = "pairs" | "rows";

export const of = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  form: Parts<Whole>,
  sheetLook: Sheet = "pairs",
) => {
  const { format, messages } = words;
  const { common } = messages;

  const said = (problem: Problem | undefined): string | undefined =>
    problem === undefined ? undefined : Match.valueTags(problem, common.problem(format));

  /** What went wrong when it was sent, unless a field says it. */
  const outcome = form.blamed === null ? Outcome(h, words, form.submission) : null;
  const saidBy = (path: string): string | undefined =>
    path === form.blamed && form.submission._tag === "Failed" ? explain(form.submission.failure, words) : undefined;

  /** What every field says of itself, whatever it looks like. */
  const about = (
    path: string,
    { hint, isDemanded = false, label, refused, wrong }: Leading,
    isRequired: boolean,
    isEmpty: boolean,
  ): About => ({
    id: form.id(path),
    label,
    hint,
    problem:
      saidBy(path) ??
      said(form.problem(path) ?? wrong ?? (isDemanded && isEmpty && form.wasTried ? missing : undefined)) ??
      refused,
    isRequired: isRequired || isDemanded,
  });

  interface Typed {
    readonly type?: Parameters<typeof TextField>[2]["type"];
    readonly inputMode?: "decimal" | undefined;
    readonly autocomplete?: string | undefined;
    readonly placeholder?: string | undefined;
    readonly unit?: string | undefined;
    readonly lang?: Language | undefined;
    readonly icon?: IconName | undefined;
    /** It has several lines. */
    readonly rows?: number;
  }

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
      const { rows, ...line } = look;
      const written = {
        ...about(path, labelled, isNeeded, isBlank(value)),
        name: path,
        value,
        onUpdate: (text: string) => change(text, tell),
      };
      return rows === undefined
        ? TextField(within, words, { ...written, ...line })
        : TextArea(within, words, { ...written, rows, ...Struct.pick(look, ["autocomplete", "lang", "placeholder"]) });
    });

  /** A field whose value is the text itself. */
  const plainly = (cell: Form.Cell<string, Whole>, options: Leading, isRequired: boolean, look: Typed) =>
    typed(cell.path, options, isRequired, cell.value, look, (text, tell) => tell(cell.set(text)));

  /** A field in which a value stands in some notation. What does not read as one stays as it is. */
  const inNotation = <A>(
    cell: Form.Cell<A, Whole>,
    notation: Form.Notation<A>,
    options: Leading,
    isRequired: boolean,
    look: Typed,
  ) => {
    const { path, set, value } = Form.inNotation(cell, notation);
    return typed(path, options, isRequired, form.draft({ path, set, value }), look, (next, tell) =>
      tell(set(next), { [path]: next }),
    );
  };

  /** Something that has a look of its own, with what it is called above it and whether it can be left out. */
  const grouped = <C extends View.Children<M>>(path: string, options: Labelled, isNeeded: boolean, ...children: C) =>
    FieldSet(
      h,
      words,
      {
        id: form.id(path),
        label: options.label,
        hint: options.hint,
        problem: said(form.ownProblem(path)),
        isRequired: isNeeded,
      },
      ...children,
    );

  /** Several fields that belong together. Each of them says whether it can be left out. */
  const group = <C extends View.Children<M>>(path: string, options: Labelled, ...children: C) =>
    grouped(path, options, true, ...children);

  const text = (cell: Form.Cell<string, Whole>, options: Texted) =>
    plainly(cell, options, form.isRequired(cell, ""), {
      type: options.type ?? "text",
      icon: options.type === "search" ? "search" : undefined,
      placeholder: options.none,
      ...Struct.pick(options, ["autocomplete", "unit"]),
    });

  /** A text that is null as long as there is none. */
  const optionalText = ({ path, set, value }: Form.Cell<string | null, Whole>, options: Texted) =>
    text({ path, value: value ?? "", set: (next) => set(next === "" ? null : next) }, options);

  const area = (cell: Form.Cell<string, Whole>, options: Labelled & { readonly rows?: number }) =>
    plainly(cell, options, form.isRequired(cell, ""), { rows: options.rows ?? 4 });

  /** A button that changes what the form holds, such as by a further entry of a list. */
  const changes = (label: string, next: Whole, icon?: IconName) =>
    form.changes(Button(h, { label, icon, look: icon === undefined ? "text" : "side" }), next);

  /** The same without words, beside what it changes. */
  const changesBeside = (icon: IconName, label: string, next: Whole, isPossible = true) =>
    form.changes(IconButton(h, { icon, label, isOff: !isPossible }), next);

  /** A sheet to write on. What is above it knows where the cursor is. */
  const sheet = (
    cell: Form.Cell<string, Whole>,
    options: Leading & { readonly rows?: number },
    control: Html.H<M>["textarea"],
  ) =>
    form.lines(
      control.attrs({
        ...saying(about(cell.path, options, form.isRequired(cell, ""), isBlank(cell.value))),
        name: cell.path,
        rows: `${options.rows ?? 6}`,
      }),
      cell,
    );

  /** Where files are added. If there is room for one only, the next one takes its place. */
  const roomFor = (enclosures: Form.Cell<Enclosures, Whole>): Form.Cell<ReadonlyArray<File>, Whole> => {
    const all = Form.at(enclosures, "files");
    return enclosures.value.limits.most === 1
      ? { ...all, value: [], set: (files) => all.set(Array.takeRight(files, 1)) }
      : all;
  };

  /** The files that were chosen, with what is wrong with them. */
  const chosenIn = (enclosures: Form.Cell<Enclosures, Whole>) => {
    const { files: added, limits } = enclosures.value;
    const chosen = Form.at(enclosures, "files");
    const problem = said(problemOfAll(added, limits) ?? form.ownProblem(chosen.path));
    const problems = Array.map(added, (file) => said(problemOf(file, limits)));
    return h.div.class("stack").children(
      h.ul.class("files").children(
        ...Array.map(added, (file, index) =>
          h.li
            .key(`${index}`)
            .attr("data-wrong", problems[index] === undefined ? undefined : "")
            .children(
              Icon(h, "clip"),
              h.span.class("files-name").children(file.name),
              h.span.class("faint").children(problems[index] ?? format.fileSize(file.size)),
              changesBeside("close", common.files.remove(file.name), Form.removed(chosen, index)),
            ),
        ),
      ),
      problem !== undefined && h.p.class("field-problem").attr("role", "alert").children(problem),
    );
  };

  /** The button for more files. What says how many there can be, and of which kind, is beside it. */
  const fileButton = (
    enclosures: Form.Cell<Enclosures, Whole>,
    { hintId, label, look }: { readonly label: string; readonly look: string; readonly hintId: string },
  ) => {
    const { files: added, limits } = enclosures.value;
    const isWrong =
      problemOfAll(added, limits) !== undefined ||
      Array.some(added, (file) => Predicate.isNotUndefined(problemOf(file, limits)));
    return h.label.class(look).children(
      Icon(h, "clip"),
      h.span(label),
      form.files(
        h.input.class("unseen").attrs({
          accept: limits.types === null ? undefined : Array.join(limits.types, ","),
          "aria-describedby": hintId,
          "aria-invalid": isWrong ? "true" : undefined,
        }),
        roomFor(enclosures),
      ),
    );
  };

  /** The files that were chosen, and the button for more. */
  const choosing = (
    enclosures: Form.Cell<Enclosures, Whole>,
    { hint, label }: { readonly label: string; readonly hint: string },
  ) => {
    const hintId = form.id(`${enclosures.path}-hint`);
    return h.div
      .class("stack")
      .children(
        chosenIn(enclosures),
        h.div
          .class("row")
          .children(
            fileButton(enclosures, { label, look: "button", hintId }),
            h.p.class("field-hint").id(hintId).children(hint),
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
   * a picture can be pasted into the text. A page that gives the `tools` of a
   * message has them below the text, in its order.
   */
  const writing = <T extends View.Content<M, any> = never>(
    cell: Form.Cell<string, Whole>,
    {
      enclosures,
      isAwaited = false,
      isOwn,
      lang,
      ready = [],
      tools,
      ...options
    }: Leading & {
      /** Whether somebody has just asked for the field, and writes in it at once. */
      readonly isAwaited?: boolean;
      readonly rows?: number;
      /** Whether it is a text of the operator, whose links can be followed. */
      readonly isOwn: boolean;
      readonly lang?: Language | undefined;
      readonly ready?: ReadonlyArray<Ready>;
      readonly enclosures?: Form.Cell<Enclosures, Whole>;
      readonly tools?: (
        tools: Tools<M> & {
          /** The button for files, if there can be any. */
          readonly files: Form.Drawn<M> | null;
        },
      ) => ReadonlyArray<Form.Drawn<M> | T | null>;
    },
  ) => {
    const hintId = form.id(`${cell.path}-room`);
    const sheets = Writing(h, words, form, cell, {
      about: about(cell.path, options, form.isRequired(cell, ""), isBlank(cell.value)),
      isAwaited,
      isOwn,
      lang,
      ready,
      field: (control) => sheet(cell, options, control),
      ...(tools !== undefined && {
        tools: (given: Tools<M>) =>
          tools({
            ...given,
            files:
              enclosures === undefined
                ? null
                : fileButton(enclosures, { label: common.files.add, look: "tool", hintId }),
          }),
        below:
          enclosures === undefined
            ? null
            : h.div.children(
                chosenIn(enclosures),
                h.p
                  .class(Array.isReadonlyArrayEmpty(enclosures.value.files) ? "unseen" : "field-hint")
                  .id(hintId)
                  .children(roomIn(enclosures.value.limits)),
              ),
      }),
    });
    return enclosures === undefined
      ? sheets
      : form
          .receives(h.div.class("stack"), roomFor(enclosures))
          .children(
            sheets,
            tools === undefined &&
              choosing(enclosures, { label: common.files.add, hint: roomIn(enclosures.value.limits) }),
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
      { rows: options.rows ?? 2, autocomplete: options.autocomplete },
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

  /** One of its languages, with an empty text where it has none. */
  const textIn = (cell: Form.Cell<InEach<string>, Whole>, language: Language): Form.Cell<string, Whole> => ({
    path: `${cell.path}.${language}`,
    value: cell.value[language] ?? "",
    // A language without a text is left out.
    set: (next) => cell.set(next === "" ? Struct.omit(cell.value, [language]) : { ...cell.value, [language]: next }),
  });

  /** Whether a text is needed in this language, as it has none in another one. What is missing then is the text as a whole. */
  const isOnlyOne = (cell: Form.Cell<InEach<string>, Whole>, language: Language) =>
    form.isRequired(cell, Struct.omit(cell.value, [language]));

  /** A translated text in a cell of a table that is in one language. What is wrong with all of the text stands there too. */
  const textCell = (cell: Form.Cell<InEach<string>, Whole>, language: Language, options: Texted) =>
    h.div
      .key(language)
      .class("cell-field")
      .attr("lang", language)
      .children(
        text(textIn(cell, language), {
          ...options,
          isDemanded: isOnlyOne(cell, language),
          wrong: form.ownProblem(cell.path),
        }),
      );

  /** A text that the operator writes, in one of its languages. */
  const oneOf = (
    cell: Form.Cell<InEach<string>, Whole>,
    language: Language,
    { markdown, rows }: Lines,
    labelled: Leading,
  ) => {
    const each = textIn(cell, language);
    // Another text of the same language may stand beside it.
    return h.div
      .key(`${cell.path} ${language}`)
      .children(
        rows !== undefined && markdown !== undefined
          ? writing(each, { ...labelled, rows, isOwn: true, lang: language, ready: markdown })
          : plainly(each, labelled, false, { lang: language, ...(rows === undefined ? {} : { rows }) }),
      );
  };

  /** The same on a page that shows one language at a time. It may be blank as soon as another language has a text. */
  const inLanguage = (
    cell: Form.Cell<InEach<string>, Whole>,
    language: Language,
    { markdown, rows, ...labelled }: Labelled & Lines,
  ) =>
    oneOf(
      cell,
      language,
      { markdown, rows },
      { ...labelled, isDemanded: isOnlyOne(cell, language), wrong: form.ownProblem(cell.path) },
    );

  /** A text that the operator writes in as many languages as wanted, first in the one that others get as well. */
  const translated = (cell: Form.Cell<InEach<string>, Whole>, { markdown, rows, ...options }: Labelled & Lines) => {
    const drawnIn = { markdown, rows };
    /** Those that have a text already, as it is not to be seen before one opens them. */
    const others = pipe(
      Struct.keys(cell.value),
      Array.filter((language) => language !== words.house),
      Array.map((language) => endonyms[language]),
    );
    return h.div.class("translated").children(
      oneOf(cell, words.house, drawnIn, {
        ...options,
        // It may be blank as soon as another language has a text.
        isDemanded: (options.isDemanded === true && Array.isArrayEmpty(others)) || isOnlyOne(cell, words.house),
        wrong: form.ownProblem(cell.path),
      }),
      Unfold(
        h,
        h.span
          .class("with-icon")
          .children(
            Icon(h, "globe"),
            h.span(common.otherLanguages, Array.isReadonlyArrayNonEmpty(others) && ` · ${format.list(others)}`),
          ),
        h.div.class("stack").children(
          Array.map(
            Array.filter(Language.literals, (language) => language !== words.house),
            // Here the name of the field is in that language too.
            (language) =>
              h.div
                .key(language)
                .attr("lang", language)
                .children(oneOf(cell, language, drawnIn, { label: endonyms[language] })),
          ),
        ),
      ),
    );
  };

  /** The buttons that move an entry of a list, or take it out. */
  const placing = <A>(list: Form.Cell<ReadonlyArray<A>, Whole>, index: number, isRemovable: boolean) =>
    h.div
      .class("entry-changes")
      .children(
        changesBeside("up", common.moveUp, Form.moved(list, index, -1), index > 0),
        changesBeside("down", common.moveDown, Form.moved(list, index, 1), index < list.value.length - 1),
        changesBeside("delete", common.takeOut, Form.removed(list, index), isRemovable),
      );

  /** Any number of entries that have the same fields, and below them what adds one. */
  const added = <A, C extends View.Content<M, any>, D extends View.Children<M>[number]>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    {
      entry,
      isLasting = () => false,
      isOrdered,
      isShown = () => true,
      ...options
    }: Labelled & {
      readonly entry: (cell: Form.Cell<A, Whole>) => C;
      /** An entry that nobody can take out. */
      readonly isLasting?: (value: A) => boolean;
      /** An entry that another field shows, such as a box to tick, is left out here. */
      readonly isShown?: (value: A) => boolean;
      /** Whether it matters which of them comes first. */
      readonly isOrdered?: boolean;
    },
    adding: D,
  ) =>
    grouped(
      cell.path,
      options,
      form.isRequired(cell, []),
      ...Array.map(
        Form.entriesOf(cell),
        (each, index) =>
          isShown(each.value) &&
          h.div
            .key(`${index}`)
            .class("entry")
            .children(
              h.div.class("entry-fields").children(entry(each)),
              isOrdered === true
                ? placing(cell, index, !isLasting(each.value))
                : h.div
                    .class("entry-changes")
                    .children(
                      changesBeside("delete", common.takeOut, Form.removed(cell, index), !isLasting(each.value)),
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
    { none, ...options }: Labelled & Pick<Texted, "none">,
    isRequired: boolean,
    autocomplete: string,
  ) =>
    form.control(h, path, (within, tell) =>
      Secret(within, {
        props: {
          about: about(path, options, isRequired, Redacted.value(value) === ""),
          name: path,
          value,
          autocomplete,
          none,
        },
        onEmit: { Typed: ({ value: next }) => tell(set(next)) },
      }),
    );

  /** The six digits of a code, which are sent as soon as all are there. A page that is about nothing else has its name. */
  const digits = (
    { path, set, value }: Form.Cell<Redacted.Redacted, Whole>,
    { isNamed = false, ...options }: Labelled & { readonly isNamed?: boolean },
  ) =>
    form.control(h, path, (within, tell) =>
      Digits(within, {
        props: { about: about(path, options, true, Redacted.value(value) === ""), isNamed, name: path, value },
        onEmit: { Typed: ({ value: next }) => tell(set(next)) },
      }),
    );

  const password = (
    cell: Form.Cell<Redacted.Redacted, Whole>,
    options: Labelled & { readonly autocomplete: "current-password" | "new-password" | "off" },
  ) => hidden(cell, options, form.isRequired(cell, nothing), options.autocomplete);

  /** A password that someone chooses for themselves, with how hard it is to guess. */
  const newPassword = (cell: Form.Cell<Redacted.Redacted, Whole>, label: string) => {
    const { hint, strength } = messages.entrance.choose;
    const chosen = Redacted.value(cell.value);
    return h.div.class("stack").children(
      password(cell, { label, hint: hint(format.number(words.passwordLength)), autocomplete: "new-password" }),
      h.p
        .class("field-hint")
        .attr("role", "status")
        .children(chosen.length >= words.passwordLength && strength[strengthOf(chosen)]),
    );
  };

  /** A secret at another system. One that is stored is never shown, and stays if none is typed. */
  const secret = (
    cell: Form.Cell<Redacted.Redacted | undefined, Whole>,
    { isStored, ...options }: Labelled & Pick<Texted, "none"> & { readonly isStored: boolean },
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
      "off",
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
      { rows: 4 },
    );

  /** Entries in one line, with spaces or commas between them. */
  const series = <A>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    { read, show }: Form.Notation<A>,
    { none, unit, ...options }: Counted,
    between = /[\s,;、]+/,
  ) =>
    inNotation(
      cell,
      {
        show: (values) => Array.join(Array.map(values, show), ", "),
        read: (line) =>
          pipe(
            line,
            normalized("NFKC"),
            String.split(between),
            Array.map(String.trim),
            Array.filter(String.isNonEmpty),
            Array.map(read),
          ),
      },
      options,
      form.isRequired(cell, []),
      { placeholder: none, unit },
    );

  /** A number in the notation of the reader, with what it counts behind it. */
  const written =
    <A>(notation: Form.Notation<A>, blank: A) =>
    (cell: Form.Cell<A, Whole>, { none, unit, ...options }: Counted) =>
      inNotation(cell, notation, options, form.isRequired(cell, blank), {
        inputMode: "decimal",
        placeholder: none,
        unit,
      });

  // Without separators of thousands, as people type a number and as fields of amounts write theirs: a port or the
  // number of a client at an accountant's is no amount.
  const integers = numbers(format.decimal, (line) => format.parseAmount(line, 0));
  const rates = numbers((rate) => format.percentage(Rate.Rate.make(rate)), format.parseRate);
  const decimals = numbers(format.decimal, format.parseDecimal);
  const durations = numbers(format.worked, format.parseWorked);
  const amounts = (currency: Currency) => amountsOf(words, currency);

  const unitPrices = (currency: Currency) =>
    numbers(
      (price) => format.unitAmount(UnitPrice.make(price), currency),
      (line) => format.parseAmount(line, currency.decimals + finerDecimals),
    );
  const quantities = numbers(
    (quantity) => format.decimal(quantity / thousandths),
    (line) => format.parseAmount(line, 3),
  );

  const chosen = <A>(
    cell: Form.Cell<A, Whole>,
    options: Labelled & { readonly autocomplete?: string },
    choices: ReadonlyArray<{
      readonly value: A;
      readonly key: string;
      readonly label: string;
      readonly isOff?: boolean | undefined;
    }>,
    isRequired: boolean,
  ) => {
    const made = Array.findFirst(choices, ({ value }) => value === cell.value);
    return form.control(h, cell.path, (within, tell) =>
      SelectField(within, words, {
        // What is not a choice was not made yet, or is none any more.
        ...about(cell.path, options, isRequired, Option.isNone(made)),
        name: cell.path,
        options: Array.map(choices, ({ isOff, key, label }) => ({ value: key, label, isOff })),
        value: Option.getOrNull(Option.map(made, Struct.get("key"))),
        autocomplete: options.autocomplete,
        onPick: (picked) =>
          pipe(
            choices,
            Array.findFirst(({ key }) => key === picked),
            Option.match({ onNone: () => undefined, onSome: ({ value }) => tell(cell.set(value)) }),
          ),
      }),
    );
  };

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
  ) => {
    const isRequired = form.isRequired(cell, "");
    return form.control(h, cell.path, (within, tell) =>
      Lookup(within, {
        props: {
          about: about(cell.path, options, isRequired, cell.value === ""),
          options: options.found,
          value: cell.value === "" ? null : cell.value,
          empty: options.empty,
        },
        onEmit: {
          Picked: ({ value }) => tell(cell.set(value), { [searchOf(cell)]: "" }),
          // Whoever empties a field that can be left out has chosen nothing.
          Typed: ({ text: looksFor }) =>
            tell(looksFor === "" && !isRequired ? cell.set("") : form.whole.value, { [searchOf(cell)]: looksFor }),
        },
      }),
    );
  };

  /** A box for one of the values that a list can hold, such as the one before the row of a table. */
  const member = <A extends string>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    value: A,
    {
      isBare = false,
      isSwitch = false,
      ...options
    }: {
      readonly label: string;
      readonly about?: string | undefined;
      readonly end?: string | undefined;
      readonly isBare?: boolean;
      /** Whether it is something that goes on or off, and no part of a choice. */
      readonly isSwitch?: boolean;
      readonly isOff?: boolean;
    },
  ) => {
    const name = `${cell.path}.${value}`;
    return form.control(h, name, (within, tell) =>
      (isBare ? BareCheck : isSwitch ? Switch : Check)(within, {
        ...options,
        name,
        isChecked: Array.contains(cell.value, value),
        onToggle: (isChosen) =>
          tell(cell.set(isChosen ? [...cell.value, value] : Array.filter(cell.value, (other) => other !== value))),
      }),
    );
  };

  /** The box for all of them at once. */
  const everyone = <A extends string>(
    cell: Form.Cell<ReadonlyArray<A>, Whole>,
    values: ReadonlyArray<A>,
    label: string,
  ) =>
    form.control(h, `${cell.path}.all`, (within, tell) =>
      Check(within, {
        label,
        isChecked: cell.value.length === values.length,
        isPartly: cell.value.length > 0 && cell.value.length < values.length,
        onToggle: (isChosen) => tell(cell.set(isChosen ? values : [])),
      }),
    );

  const checkbox = (
    cell: Form.Cell<boolean, Whole>,
    {
      isOff = false,
      isSwitch = sheetLook === "rows",
      content,
      end,
      ...options
    }: Labelled & {
      readonly isOff?: boolean;
      /** What stands at the end of its line, such as what it costs. */
      readonly end?: string | undefined;
      /** Whether it is a switch at the end of its line, and no box before it. */
      readonly isSwitch?: boolean;
      /** Its label with links in it. */
      readonly content?: <N>(h: Html.H<N>) => ReadonlyArray<View.Content<N> | string>;
    },
  ) => {
    const { hint, id, isRequired, label, problem } = about(
      cell.path,
      options,
      form.isRequired(cell, false),
      !cell.value,
    );
    return h.div.class("field").children(
      form.control(h, cell.path, (within, tell) =>
        (isSwitch ? Switch : Check)(within, {
          label,
          content: content?.(within),
          end,
          about: isSwitch ? undefined : hint,
          name: cell.path,
          isChecked: cell.value,
          isOff,
          isRequired,
          hasProblem: problem !== undefined,
          noteId: problem === undefined && !(isSwitch && hint !== undefined) ? undefined : noteOf(id),
          onToggle: (isChecked) => tell(cell.set(isChecked)),
        }),
      ),
      Note(h, { id, problem, hint: isSwitch ? hint : undefined }),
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

  /** Something that can be done without. Whoever switches it on sees what it needs. */
  const switched = <A, C extends View.Content<M, any>>(
    { path, set, value }: Form.Cell<A | null, Whole>,
    { start, ...options }: Labelled & { readonly start: A; readonly isSwitch?: boolean },
    needs: (cell: Form.Cell<A, Whole>) => C,
  ) =>
    h.div.children(
      checkbox({ path: `${path}-isOn`, value: value !== null, set: (isOn) => set(isOn ? start : null) }, options),
      value !== null && h.div.class("switched-needs").children(needs({ path, value, set })),
    );

  /** The switch of something that can be done without, in a row of a table that has its name and what it needs elsewhere. */
  const rowSwitch = <A>(
    { path, set, value }: Form.Cell<A | null, Whole>,
    { label, start }: { readonly label: string; readonly start: A },
  ) =>
    form.control(h, `${path}-isOn`, (within, tell) =>
      BareSwitch(within, {
        label,
        name: `${path}-isOn`,
        isChecked: value !== null,
        onToggle: (isOn) => tell(set(isOn ? start : null)),
      }),
    );

  /** A choice of one among few, all of which are seen, as the fields below depend on it. It is demanded if none is made at first. */
  const radios = <A extends string | null>(
    cell: Form.Cell<A, Whole>,
    {
      ends,
      options,
      ...labelled
    }: Labelled & {
      /** What it is that stands at the ends of the lines. */
      readonly ends?: string | undefined;
      readonly options: ReadonlyArray<Told<A & {}>>;
    },
  ) =>
    form.control(h, cell.path, (within, tell) =>
      Radios<Form.Change<Whole>, A & {}>(within, words, {
        // One of them is always chosen, or has to be.
        ...about(cell.path, labelled, true, cell.value === null),
        ends,
        name: form.id(cell.path),
        options,
        value: cell.value,
        onPick: (picked) => tell(cell.set(picked)),
      }),
    );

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
      { ...labelled, options: [...options, { value: noChoice, label: none }] },
    );

  /** The same in one button, for two or three short names. */
  const segments = <A extends string>(cell: Form.Cell<A, Whole>, { options, ...labelled }: Offered<A>) =>
    group(
      cell.path,
      labelled,
      form.control(h, cell.path, (within, tell) =>
        Segments(within, {
          label: labelled.label,
          name: form.id(cell.path),
          options,
          value: cell.value,
          onPick: (picked) => tell(cell.set(picked)),
        }),
      ),
    );

  const around =
    (look: string) =>
    <C extends View.Children<M>>(...children: C) => {
      if (form.maySend) return form.root(h.form.class(look)).children(...children);
      // What exists is worth a look all the same. The form takes the focus, so that a keyboard scrolls what it shows.
      return form.isRecord
        ? form.root(h.form.attr("tabindex", "0")).children(
            h.fieldset
              .class(look)
              .attr("disabled", "")
              .children(...children),
          )
        : form.root(h.form.attr("hidden", ""));
    };

  /** What sends the form, for whoever may do that. */
  const sending = (label: string, look?: Look) => (form.maySend ? Submit(h, label, form.submission, look) : null);

  return {
    /** Whether whoever looks may send the form, or only sees what it holds. */
    maySend: form.maySend,
    /** The form itself, around its fields. */
    form: around("form"),
    /** A long form, around the sections that it has. */
    sections: around("stack stack-l"),
    /** A long form, each of whose groups has a surface of its own. */
    sheet: around(`form form-sheet form-${sheetLook}`),
    /** A form with something beside its fields, or below them in a narrow window, such as what it comes to. */
    beside: around("form-beside"),
    /** The rest of a page that has something beside it, where what comes first is no part of the form, such as a search. */
    rest: around("form-rest"),
    /** Sends the form, and says what went wrong. */
    submit: (label: string, look?: Look) => h.div.class("stack").children(outcome, sending(label, look)),
    /** The end of a form that changes what is there: it says how much is not saved yet, and stays in view as long as something is. */
    save: (look?: Look) => {
      const { known, maySend, submission, unsaved } = form;
      if (!maySend) return null;
      const isBehind = form.isRecord && unsaved > 0;
      return h.div
        .class("stack", isBehind && "unsaved")
        .children(
          outcome,
          h.div
            .class("row")
            .children(
              isBehind && h.span.attr("role", "status").children(common.unsaved(format.count(unsaved))),
              isBehind && form.changes(Button(h, { label: common.undo, look: "text" }), known),
              Submit(h, common.save, submission, look),
            ),
        );
    },
    /** The same in a dialog, beside the button that closes it. */
    end: <C extends View.Children<M>[number]>(label: string, back: C) =>
      h.div.class("stack").children(outcome, h.div.class("finish").children(Submit(h, label, form.submission), back)),
    /** The end of a form that stands beside what it changes: one way on, and one back. */
    finish: <More extends View.Children<M> = []>(label: string, back: string, look?: Look, ...more: More) =>
      h.div.class("stack").children(outcome, Finish(h, words, back, sending(label, look), label, ...more)),
    digits,
    cell: <K extends keyof Whole & string>(key: K) => Form.at(form.whole, key),
    changes,
    changesBeside,
    placing,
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
    inLanguage,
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
    /** Names in one line, with spaces or commas between them. */
    names: (cell: Form.Cell<ReadonlyArray<string>, Whole>, options: Counted) => series(cell, plain, options),
    /** The same with names of several words, which only commas divide. */
    phrases: (cell: Form.Cell<ReadonlyArray<string>, Whole>, options: Counted) =>
      series(cell, plain, options, /[,;、]/),
    checkbox,
    member,
    everyone,
    drawn,
    switched,
    rowSwitch,
    textCell,
    radios,
    optionalRadios,
    segments,
    integer: written(integers, noNumber),
    optionalInteger: written(optionally(integers), null),
    /** A number with any decimals, such as an exchange rate. */
    decimal: written(decimals, noNumber),
    /** Some time in minutes, as hours and minutes. The keys for numbers of a telephone have no colon. */
    duration: (cell: Form.Cell<number, Whole>, { none, unit, ...options }: Counted) =>
      inNotation(cell, durations, options, form.isRequired(cell, noNumber), { placeholder: none, unit }),
    optionalDuration: (cell: Form.Cell<number | null, Whole>, { none, unit, ...options }: Counted) =>
      inNotation(cell, optionally(durations), options, form.isRequired(cell, null), { placeholder: none, unit }),
    optionalDecimal: written(optionally(decimals), null),
    rate: (cell: Form.Cell<number, Whole>, options: Labelled) =>
      written(rates, noNumber)(cell, { ...options, unit: "%" }),
    optionalRate: (cell: Form.Cell<number | null, Whole>, options: Labelled & { readonly none?: string }) =>
      written(optionally(rates), null)(cell, { ...options, unit: "%" }),
    /** How much of what is measured, such as gigabytes. */
    quantity: written(quantities, noNumber),
    /** What a unit of that costs, which is often less than the smallest coin. */
    unitPrice: (cell: Form.Cell<number, Whole>, currency: Currency, options: Counted) =>
      written(unitPrices(currency), noNumber)(cell, options),
    optionalUnitPrice: (cell: Form.Cell<number | null, Whole>, currency: Currency, options: Counted) =>
      written(optionally(unitPrices(currency)), null)(cell, options),
    amount: (cell: Form.Cell<number, Whole>, currency: Currency, options: Leading) =>
      written(amounts(currency), noNumber)(cell, { ...options, unit: currency.code }),
    optionalAmount: (cell: Form.Cell<number | null, Whole>, currency: Currency, options: Counted & Leading) =>
      written(optionally(amounts(currency)), null)(cell, { ...options, unit: currency.code }),
    /** A choice of one. It can be left out only where nothing is a choice, or nothing was chosen yet. */
    select: <A extends string>(cell: Form.Cell<A, Whole>, options: Offered<A>) =>
      chosen<A>(
        cell,
        options,
        keyed(options.options),
        form.refuses(cell.path, "") || !Array.some([cell, ...options.options], ({ value }) => String.isEmpty(value)),
      ),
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
    /** A choice of one entry of a list, of which the form keeps the place. */
    placeOf: (
      cell: Form.Cell<number, Whole>,
      { options, ...labelled }: Labelled & { readonly options: ReadonlyArray<string> },
    ) =>
      chosen(
        cell,
        labelled,
        Array.map(options, (label, value) => ({ key: `${value}`, label, value })),
        true,
      ),
    looking,
    lookup,
    /** Any number of choices, which only show once somebody opens them. */
    several: <A extends string>(cell: Form.Cell<ReadonlyArray<A>, Whole>, { options, ...labelled }: Offered<A>) => {
      const own = about(cell.path, labelled, form.isRequired(cell, []), Array.isReadonlyArrayEmpty(cell.value));
      return form.control(h, cell.path, (within, tell) =>
        Field(
          within,
          words,
          own,
          Several(within, words, {
            ...own,
            name: cell.path,
            options,
            value: cell.value,
            onChosen: (value) => tell(cell.set(value)),
          }),
        ),
      );
    },
    /** Any number of choices. */
    checks: <A extends string>(
      cell: Form.Cell<ReadonlyArray<A>, Whole>,
      options: Labelled & { readonly options: ReadonlyArray<Told<A>> },
    ) =>
      grouped(
        cell.path,
        options,
        form.isRequired(cell, []),
        ...Array.map(options.options, ({ value, ...line }) => member(cell, value, line)),
      ),
  };
};

export type Fields<M, Whole extends object> = ReturnType<typeof of<M, Whole>>;
