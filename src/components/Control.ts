/**
 * The controls of forms as browsers have them: what is typed, chosen or
 * switched. A field says above the control what it is called, and below it
 * what is wrong with it, or in which form it is written.
 */
import { Array, Option, pipe, Schema, Struct } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Language } from "#domain/Language";

import { IconButton } from "./Button.ts";
import { Icon, type IconName } from "./Icon.ts";
import type { Wording } from "./Words.ts";

type Texts = Pick<Wording, "messages">;

/** What a field says of itself, whatever its control is. */
export const About = Schema.Struct({
  /** By which the label and the note find the control. */
  id: Schema.String,
  label: Schema.String,
  /** In which form or unit it is written, or between which values it is. */
  hint: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
  problem: Schema.optionalKey(Schema.UndefinedOr(Schema.String)),
  isRequired: Schema.Boolean,
});
export type About = typeof About.Type;

export const noteOf = (id: string): string => `${id}-note`;

/** What each control says of itself to programs that read a page out. */
export const saying = ({ hint, id, isRequired, problem }: Omit<About, "label">) =>
  ({
    id,
    required: isRequired ? "" : undefined,
    "aria-invalid": problem === undefined ? undefined : "true",
    "aria-describedby": problem === undefined && hint === undefined ? undefined : noteOf(id),
  }) as const;

/** What is wrong, or in which form it is written. Both never stand there at once. */
export const Note = <M>(h: Html.H<M>, { hint, id, problem }: Pick<About, "hint" | "id" | "problem">) =>
  problem !== undefined
    ? h.p
        .class("field-problem")
        .attrs({ id: noteOf(id), role: "alert" })
        .children(problem)
    : hint !== undefined && h.p.class("field-hint").id(noteOf(id)).children(hint);

/** What a field is called, and whether it can be left out. */
export const nameOf = <M>(
  h: Html.H<M>,
  { messages: { common } }: Texts,
  { isRequired, label }: Pick<About, "isRequired" | "label">,
) =>
  // Whoever listens hears of the others that they are required.
  [label, !isRequired && h.span.class("field-optional").attr("aria-hidden", "true").children(common.optional)] as const;

/** A control with its name above it and its note below it. */
export const Field = <M, C extends View.Children<M>[number]>(h: Html.H<M>, words: Texts, about: About, control: C) =>
  h.div.class("field").children(
    h.label
      .class("field-label")
      .attr("for", about.id)
      .children(...nameOf(h, words, about)),
    control,
    Note(h, about),
  );

/** Several controls under one name, which programs that read a page out say before each of them. */
export const FieldSet = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  words: Texts,
  { ends, ...about }: About & { readonly ends?: string | undefined },
  ...children: C
) =>
  h.fieldset
    .class("field")
    .attr("aria-describedby", saying(about)["aria-describedby"])
    .children(
      h.legend
        .class("field-label")
        .children(...nameOf(h, words, about), ends !== undefined && h.span.class("field-ends").children(ends)),
      ...children,
      Note(h, about),
    );

interface Typed<M> extends About {
  readonly name: string;
  readonly value: string;
  readonly onUpdate: (value: string) => M;
  readonly type?:
    | "date"
    | "datetime-local"
    | "email"
    | "password"
    | "search"
    | "tel"
    | "text"
    | "time"
    | "url"
    | undefined;
  readonly inputMode?: "decimal" | "numeric" | undefined;
  /** What the browser may fill in, by the names of the HTML standard, or that it may not. */
  readonly autocomplete?: string | undefined;
  readonly placeholder?: string | undefined;
  /** In which language it is written, if that is not the one of the page. What it is called is in that of the page. */
  readonly lang?: Language | undefined;
  /** What the number counts, or in which currency the amount is. It stands behind it. */
  readonly unit?: string | undefined;
  readonly icon?: IconName | undefined;
}

/** What stands in the frame of a field: the control, and what belongs to it at the end. */
const Box = <M, C extends View.Children<M>>(h: Html.H<M>, ...children: C) => h.div.class("box").children(...children);

/** The control alone, for a place that says by itself what it is for. */
export const Input = <M>(
  h: Html.H<M>,
  {
    autocomplete = "off",
    icon,
    inputMode,
    lang,
    name,
    onUpdate,
    placeholder,
    type = "text",
    unit,
    value,
    ...about
  }: Typed<M>,
) =>
  Box(
    h,
    h.input
      .attrs({
        ...saying(about),
        type,
        name,
        autocomplete,
        inputmode: inputMode,
        placeholder,
        lang,
        spellcheck: type === "text" || type === "search" ? undefined : "false",
      })
      .value(value)
      .on("input", (typing) => onUpdate(typing.value)),
    unit !== undefined && h.span.class("box-unit").children(unit),
    icon !== undefined && Icon(h, icon),
  );

export const TextField = <M>(h: Html.H<M>, words: Texts, typed: Typed<M>) => Field(h, words, typed, Input(h, typed));

/** Several lines. The field grows with them where the browser can do that. */
export const TextArea = <M>(
  h: Html.H<M>,
  words: Texts,
  {
    autocomplete = "off",
    lang,
    name,
    onUpdate,
    placeholder,
    rows,
    value,
    ...about
  }: Omit<Typed<M>, "icon" | "inputMode" | "type" | "unit"> & { readonly rows: number },
) =>
  Field(
    h,
    words,
    about,
    h.textarea
      .attrs({ ...saying(about), name, autocomplete, placeholder, lang, rows: `${rows}` })
      .value(value)
      .on("input", (typing) => onUpdate(typing.value)),
  );

/** What nobody shall read over the shoulder, with a button that shows it. */
export const SecretField = <M>(
  h: Html.H<M>,
  words: Texts,
  {
    isShown,
    onShown,
    ...typed
  }: Omit<Typed<M>, "icon" | "type" | "unit"> & {
    readonly isShown: boolean;
    readonly onShown: M;
  },
) => {
  const { autocomplete = "off", inputMode, name, onUpdate, placeholder, value, ...about } = typed;
  return Field(
    h,
    words,
    about,
    Box(
      h,
      h.input
        .attrs({
          ...saying(about),
          type: isShown ? "text" : "password",
          name,
          autocomplete,
          placeholder,
          inputmode: inputMode,
          spellcheck: "false",
        })
        .value(value)
        .on("input", (typing) => onUpdate(typing.value)),
      IconButton(h, { icon: "eye", label: words.messages.common.reveal, isBare: true, onPress: onShown }).attr(
        "aria-pressed",
        `${isShown}`,
      ),
    ),
  );
};

export interface Offer<A extends string = string> {
  readonly value: A;
  readonly label: string;
  /** It is there, and cannot be chosen now. */
  readonly isOff?: boolean | undefined;
}

interface Chosen<M, A extends string> extends About {
  readonly name: string;
  readonly options: ReadonlyArray<Offer<A>>;
  /** Nothing is chosen as long as there is none. */
  readonly value: A | null;
  readonly onPick: (value: A) => M | undefined;
  readonly autocomplete?: string | undefined;
}

/** What was picked, if that is one of those on offer. */
const pickedOf = <M, A extends string>({ onPick, options }: Pick<Chosen<M, A>, "onPick" | "options">, value: string) =>
  pipe(
    options,
    Array.findFirst((option) => option.value === value),
    Option.flatMapNullishOr((found) => onPick(found.value)),
    Option.getOrUndefined,
  );

const Listed = <M, A extends string>(
  h: Html.H<M>,
  { autocomplete, name, options, value, ...rest }: Chosen<M, A>,
  spoken?: string,
) => {
  const { onPick, ...about } = rest;
  return Box(
    h,
    h.select
      .attrs({ ...saying(about), name, autocomplete, "aria-label": spoken })
      .value(value ?? "")
      .on("change", (change) => pickedOf({ onPick, options }, change.value))
      .children(
        value === null && h.option.key("").attrs({ value: "", disabled: "", hidden: "" }).children(""),
        ...Array.map(options, (option) =>
          h.option
            .key(option.value)
            .attr("value", option.value)
            .selected(option.value === value)
            // What was chosen before stays, even if nobody could choose it now.
            .disabled(option.isOff === true && option.value !== value)
            .children(option.label),
        ),
      ),
    Icon(h, "down"),
  );
};

/** One of several, in the list that the device has for that. Its label stands beside it. */
export const Select = <M, A extends string>(h: Html.H<M>, chosen: Chosen<M, A>) => Listed(h, chosen);

/** The same in the row of a table, where only those who do not see the table are told what it is. */
export const BareSelect = <M, A extends string>(h: Html.H<M>, chosen: Chosen<M, A>) => Listed(h, chosen, chosen.label);

export const SelectField = <M, A extends string>(h: Html.H<M>, words: Texts, chosen: Chosen<M, A>) =>
  Field(h, words, chosen, Select(h, chosen));

/** Any number of choices, which open below the names of those that were made. A press beside them closes them. */
export const Several = <M, A extends string>(
  h: Html.H<M>,
  { format, messages: { common } }: Pick<Wording, "format" | "messages">,
  {
    label,
    name,
    onChosen,
    options,
    value,
    ...about
  }: About & {
    readonly name: string;
    readonly options: ReadonlyArray<Offer<A>>;
    readonly value: ReadonlyArray<A>;
    readonly onChosen: (value: ReadonlyArray<A>) => M;
  },
) => {
  const chosen = format.list(
    Array.flatMap(options, (option) => (Array.contains(value, option.value) ? [option.label] : [])),
  );
  const list = `${about.id}-choices`;
  return h.div.class("menu").children(
    Box(
      h,
      h.button
        .attrs({
          ...Struct.omit(saying(about), ["required"]),
          type: "button",
          popovertarget: list,
          "aria-label": common.about(label, chosen),
        })
        .children(chosen),
      Icon(h, "down"),
    ),
    h.div
      .class("menu-body menu-choices")
      .attrs({ id: list, popover: "auto", role: "group", "aria-label": label })
      .children(
        h.div.class("menu-head").children(
          h.strong(label),
          IconButton(h, { icon: "close", label: common.close, isBare: true }).attrs({
            popovertarget: list,
            popovertargetaction: "hide",
          }),
        ),
        ...Array.map(options, (option) =>
          h.div.key(option.value).children(
            Check(h, {
              label: option.label,
              name: `${name}.${option.value}`,
              isChecked: Array.contains(value, option.value),
              onToggle: (isChecked) =>
                onChosen(isChecked ? [...value, option.value] : Array.filter(value, (other) => other !== option.value)),
            }),
          ),
        ),
      ),
  );
};

/** The parts of a line that can be chosen: its name, a line about it, and what stands at its end. */
interface Line {
  readonly icon?: IconName | undefined;
  readonly label: string;
  readonly about?: string | undefined;
  readonly end?: string | undefined;
}

const LineText = <M>(
  h: Html.H<M>,
  { about = "", end = "", icon, label, content = [label] }: Line & { readonly content?: Ticked<M>["content"] },
) =>
  [
    icon !== undefined && Icon(h, icon),
    h.span.class("check-text").children(...content, about !== "" && h.span.class("field-hint").children(about)),
    end !== "" && h.span.class("check-end").children(end),
  ] as const;

interface Ticked<M> extends Line {
  /** Its label where that has more in it than text, such as links. */
  readonly content?: ReadonlyArray<View.Content<M> | string> | undefined;
  readonly name?: string | undefined;
  readonly isChecked: boolean;
  /** Some of what it stands for is chosen, and some is not. */
  readonly isPartly?: boolean;
  readonly isRequired?: boolean;
  readonly isOff?: boolean;
  readonly hasProblem?: boolean;
  readonly noteId?: string | undefined;
  readonly onToggle: (isChecked: boolean) => M;
}

const ticking = <M>(
  h: Html.H<M>,
  {
    hasProblem = false,
    isChecked,
    isOff = false,
    isPartly = false,
    isRequired = false,
    name,
    noteId,
    onToggle,
  }: Omit<Ticked<M>, "label">,
) =>
  h.input
    .attrs({
      type: "checkbox",
      name,
      required: isRequired ? "" : undefined,
      "aria-invalid": hasProblem ? "true" : undefined,
      "aria-describedby": noteId,
    })
    .disabled(isOff)
    .checked(isChecked)
    .prop("indeterminate", isPartly)
    .on("change", ({ checked }) => onToggle(checked));

/** A box to tick, with its name beside it. */
export const Check = <M>(h: Html.H<M>, ticked: Ticked<M>) =>
  h.label.class("check").children(ticking(h, ticked), ...LineText(h, ticked));

/** A box to tick whose name is only heard, such as one before a row that says what it is. */
export const BareCheck = <M>(h: Html.H<M>, { label, ...ticked }: Ticked<M>) =>
  h.label.class("check check-bare").attr("title", label).children(ticking(h, ticked).attr("aria-label", label));

/** Something that is on or off at once, without a form that is sent. */
export const Switch = <M>(h: Html.H<M>, switched: Ticked<M>) =>
  h.label.class("check check-switch").children(...LineText(h, switched), ticking(h, switched).attr("role", "switch"));

/** The same whose name is only heard, such as one in a row that says what it is. */
export const BareSwitch = <M>(h: Html.H<M>, { label, ...switched }: Ticked<M>) =>
  h.label
    .class("check check-switch check-bare")
    .attr("title", label)
    .children(ticking(h, switched).attrs({ role: "switch", "aria-label": label }));

/** One of few, all of which are seen, below each other. */
export const Radios = <M, A extends string>(
  h: Html.H<M>,
  words: Texts,
  {
    options,
    ...rest
  }: Omit<Chosen<M, A>, "autocomplete" | "options"> & {
    readonly options: ReadonlyArray<Offer<A> & Omit<Line, "label">>;
    /** What it is that stands at the ends of the lines. */
    readonly ends?: string | undefined;
  },
) => {
  const { name, onPick, value, ...about } = rest;
  return FieldSet(
    h,
    words,
    about,
    h.div.class("radios").children(
      ...Array.map(options, (option) =>
        h.label
          .key(option.value)
          .class("check")
          .children(
            h.input
              .attrs({ type: "radio", name, value: option.value, required: about.isRequired ? "" : undefined })
              .checked(option.value === value)
              .disabled(option.isOff === true && option.value !== value)
              .on("change", () => onPick(option.value)),
            ...LineText(h, option),
          ),
      ),
    ),
  );
};

/** One of two or three short names, side by side. */
export const Segments = <M, A extends string>(
  h: Html.H<M>,
  { label, name, onPick, options, value }: Pick<Chosen<M, A>, "label" | "name" | "onPick" | "options" | "value">,
) =>
  h.div
    .class("segments")
    .attrs({ role: "radiogroup", "aria-label": label })
    .children(
      ...Array.map(options, (option) =>
        h.label.key(option.value).children(
          h.input
            .attrs({ type: "radio", name, value: option.value })
            .checked(option.value === value)
            .on("change", () => onPick(option.value)),
          h.span(option.label),
        ),
      ),
    );

/** Where one looks for something in what a page shows. */
export const SearchInput = <M>(
  h: Html.H<M>,
  {
    input = h.input,
    label,
    name = "search",
    onUpdate,
    value,
  }: {
    /** The field, where something else puts the focus into it. */
    readonly input?: Html.H<M>["input"];
    readonly label: string;
    readonly name?: string;
    readonly value: string;
    readonly onUpdate: (value: string) => M;
  },
) =>
  h.label.class("box").children(
    input
      .attrs({ type: "search", name, placeholder: label, "aria-label": label, autocomplete: "off" })
      .value(value)
      .on("input", (typing) => onUpdate(typing.value)),
    Icon(h, "search"),
  );

/** How much of something there is, in words and as a bar. Of what has no limit there is no bar. */
export const Meter = <M>(
  h: Html.H<M>,
  {
    end = "",
    isBad = false,
    label,
    most,
    value,
  }: {
    readonly label: string;
    /** How much it is, if the label does not say that. */
    readonly end?: string;
    readonly value: number;
    readonly most: number | null;
    readonly isBad?: boolean;
  },
) =>
  h.div.class("meter").children(
    h.div.class("row-apart").children(h.span(label), end !== "" && h.span(end)),
    most !== null &&
      h.progress.class(isBad && "meter-bad").attrs({
        value: `${value}`,
        max: `${Math.max(most, 1)}`,
        "aria-label": label,
        "aria-valuetext": end === "" ? label : end,
      }),
  );
