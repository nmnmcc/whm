/** What a rule asks of the tickets that it is about: the fields to say it, and how it is told. */
import { Array, Duration, Match, Option, pipe, Record, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import { TicketCondition } from "#domain/TicketConditions";
import { Priority, TicketMeaning } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type Choices, colleaguesIn, departmentsIn, statusesIn } from "./Desk.ts";

/** What conditions can name, besides what a ticket can get. */
export interface Offers extends Choices {
  readonly groups: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly products: ReadonlyArray<{ readonly id: string; readonly name: Parameters<Wording["translate"]>[0] }>;
}

export interface Told {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

/** In what a time is said. */
const Unit = Schema.Literals(["minutes", "hours", "days", "workMinutes", "workHours"]);
type Unit = typeof Unit.Type;
/** How many minutes one of it has. */
const units: Readonly<Record<Unit, number>> = { minutes: 1, hours: 60, days: 1440, workMinutes: 1, workHours: 60 };
const inWorkTime = Schema.is(Schema.Literals(["workMinutes", "workHours"]));

/** At most a year, in each unit. */
const limits = Array.map(Unit.literals, (unit) => {
  const most = 525_600 / units[unit];
  return Schema.makeFilter(
    (time: { readonly amount: number; readonly unit: Unit }) =>
      time.unit !== unit || time.amount <= most || { path: ["amount"], issue: `at most ${most}` },
    { problem: { _tag: "OutOfRange", least: 1, most } },
  );
});

/** A condition about some time, as one says it: a number of hours or days. */
const lasting = <Tag extends "Age" | "Silence">(tag: Tag) =>
  Schema.Struct({
    _tag: Schema.Literal(tag),
    isNot: Schema.Boolean,
    amount: Schema.Int.check(Schema.isGreaterThan(0)),
    unit: Unit,
  }).check(...limits);

/** A condition as it stands in a form. */
export const ConditionRow = Schema.Union([
  ...Record.values(Struct.omit(TicketCondition.cases, ["Silence", "Age"])),
  lasting("Silence"),
  lasting("Age"),
]);
export type ConditionRow = typeof ConditionRow.Type;
type Row = typeof ConditionRow.Encoded;
type Kind = Row["_tag"];

type Encoded = typeof TicketCondition.Encoded;

export const conditionOf = (row: ConditionRow): TicketCondition => {
  if (row._tag !== "Silence" && row._tag !== "Age") return row;
  const { _tag, amount, isNot, unit } = row;
  return { _tag, isNot, minutes: amount * units[unit], inWorkTime: inWorkTime(unit) };
};

/** The largest unit of which it is a whole number. */
const unitOf = (minutes: number, isWork: boolean): Unit => {
  const isWhole = (unit: Unit) => minutes % units[unit] === 0;
  if (isWork) return isWhole("workHours") ? "workHours" : "workMinutes";
  return isWhole("days") ? "days" : isWhole("hours") ? "hours" : "minutes";
};

export const rowOf = (condition: Encoded): Row => {
  if (condition._tag !== "Silence" && condition._tag !== "Age") return condition;
  const { _tag, inWorkTime: isWork, isNot, minutes } = condition;
  const unit = unitOf(minutes, isWork);
  return { _tag, isNot, amount: minutes / units[unit], unit };
};

const isNot = false;

/** What a condition says at first. */
const begun: { readonly [K in Kind]: Extract<Row, { readonly _tag: K }> } = {
  Department: { _tag: "Department", isNot, departments: [] },
  Status: { _tag: "Status", isNot, ticketStatuses: [] },
  Meaning: { _tag: "Meaning", isNot, meanings: [] },
  Priority: { _tag: "Priority", isNot, priorities: [] },
  Assignee: { _tag: "Assignee", isNot, admins: [] },
  Unassigned: { _tag: "Unassigned", isNot },
  Watcher: { _tag: "Watcher", isNot, admins: [] },
  Group: { _tag: "Group", isNot, groups: [] },
  Product: { _tag: "Product", isNot, products: [] },
  Tag: { _tag: "Tag", isNot, tags: [] },
  Language: { _tag: "Language", isNot, languages: [] },
  Source: { _tag: "Source", isNot, sources: [] },
  Words: { _tag: "Words", isNot, words: [] },
  Answered: { _tag: "Answered", isNot },
  Late: { _tag: "Late", isNot },
  Open: { _tag: "Open", isNot, atLeast: 2 },
  Silence: { _tag: "Silence", isNot, amount: 4, unit: "hours" },
  Age: { _tag: "Age", isNot, amount: 1, unit: "days" },
};
export const firstCondition: Row = begun.Department;

interface Named {
  readonly value: string;
  readonly label: string;
}

/** With what a condition compares: some of what there is, words, a number, or some time. */
type Compared =
  | {
      readonly _tag: "Some";
      readonly name: string;
      readonly value: ReadonlyArray<string>;
      readonly options: ReadonlyArray<Named>;
      readonly put: (value: ReadonlyArray<string>) => Row;
    }
  | {
      readonly _tag: "Texts";
      readonly name: string;
      readonly value: ReadonlyArray<string>;
      /** Whether each of them is a single word. */
      readonly isShort: boolean;
      readonly put: (value: ReadonlyArray<string>) => Row;
    }
  | { readonly _tag: "Number"; readonly value: number; readonly put: (value: number) => Row }
  | { readonly _tag: "Time"; readonly row: Extract<Row, { readonly _tag: "Age" | "Silence" }> }
  | { readonly _tag: "Nothing" };

const named = <A extends string>(values: ReadonlyArray<A>, names: Readonly<Record<A, string>>): ReadonlyArray<Named> =>
  Array.map(values, (value) => ({ value, label: names[value] }));

const comparedIn = (
  { texts, words }: Told,
  { colleagues, departments, groups, products, statuses }: Offers,
  row: Row,
): Compared => {
  const { ticketMeaning, priority } = words.messages.vocabulary;
  const { tickets } = texts.support;
  const people = colleaguesIn(colleagues, null, tickets.me);
  const nothing = { _tag: "Nothing" } as const;
  return Match.valueTags(row, {
    Department: (one): Compared => ({
      _tag: "Some",
      name: "departments",
      value: one.departments,
      options: departmentsIn(words, departments),
      put: (value) => ({ ...one, departments: value }),
    }),
    Status: (one): Compared => ({
      _tag: "Some",
      name: "ticketStatuses",
      value: one.ticketStatuses,
      options: statusesIn(words, statuses),
      put: (value) => ({ ...one, ticketStatuses: value }),
    }),
    Meaning: (one): Compared => ({
      _tag: "Some",
      name: "meanings",
      value: one.meanings,
      options: named(TicketMeaning.literals, ticketMeaning),
      put: (value) => ({ ...one, meanings: Array.filter(TicketMeaning.literals, (each) => value.includes(each)) }),
    }),
    Priority: (one): Compared => ({
      _tag: "Some",
      name: "priorities",
      value: one.priorities,
      options: named(Priority.literals, priority),
      put: (value) => ({ ...one, priorities: Array.filter(Priority.literals, (each) => value.includes(each)) }),
    }),
    Assignee: (one): Compared => ({
      _tag: "Some",
      name: "admins",
      value: one.admins,
      options: people,
      put: (value) => ({ ...one, admins: value }),
    }),
    Watcher: (one): Compared => ({
      _tag: "Some",
      name: "admins",
      value: one.admins,
      options: people,
      put: (value) => ({ ...one, admins: value }),
    }),
    Group: (one): Compared => ({
      _tag: "Some",
      name: "groups",
      value: one.groups,
      options: Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
      put: (value) => ({ ...one, groups: value }),
    }),
    Product: (one): Compared => ({
      _tag: "Some",
      name: "products",
      value: one.products,
      options: Array.map(products, ({ id, name }) => ({ value: id, label: words.translate(name) })),
      put: (value) => ({ ...one, products: value }),
    }),
    Language: (one): Compared => ({
      _tag: "Some",
      name: "languages",
      value: one.languages,
      options: named(Language.literals, endonyms),
      put: (value) => ({ ...one, languages: Array.filter(Language.literals, (each) => value.includes(each)) }),
    }),
    Source: (one): Compared => ({
      _tag: "Some",
      name: "sources",
      value: one.sources,
      options: named(Struct.keys(texts.support.ticket.sources), texts.support.ticket.sources),
      put: (value) => ({
        ...one,
        sources: Array.filter(Struct.keys(texts.support.ticket.sources), (each) => value.includes(each)),
      }),
    }),
    Tag: (one): Compared => ({
      _tag: "Texts",
      name: "tags",
      value: one.tags,
      isShort: true,
      put: (value) => ({ ...one, tags: value }),
    }),
    Words: (one): Compared => ({
      _tag: "Texts",
      name: "words",
      value: one.words,
      isShort: false,
      put: (value) => ({ ...one, words: value }),
    }),
    Open: (one): Compared => ({
      _tag: "Number",
      value: one.atLeast,
      put: (atLeast) => ({ ...one, atLeast }),
    }),
    Silence: (one): Compared => ({ _tag: "Time", row: one }),
    Age: (one): Compared => ({ _tag: "Time", row: one }),
    Unassigned: () => nothing,
    Answered: () => nothing,
    Late: () => nothing,
  });
};

/** What stands between a condition and that with which it compares. */
const operatorsOf = ({ texts, words }: Told, { _tag }: Compared) => {
  const { common } = words.messages;
  const { holds, is, reaches } = texts.support.rules;
  return { Some: is, Texts: holds, Number: reaches, Time: reaches, Nothing: { yes: common.yes, no: common.no } }[_tag];
};

/** One condition in a form: what it is about, how it is meant, and with what it compares. */
export const ConditionFields = <M, Whole extends object>(
  h: Html.H<M>,
  told: Told,
  form: Fields.Parts<Whole>,
  offers: Offers,
  cell: Form.Cell<Row, Whole>,
) => {
  const fields = Fields.of(h, told.words, form);
  const own = told.texts.support.rules;
  const row = cell.value;
  const compared = comparedIn(told, offers, row);
  const operators = operatorsOf(told, compared);
  const says = { label: own.value };
  const within = <A>(name: string, value: A, put: (value: A) => Row) => ({
    path: `${cell.path}.${name}`,
    value,
    set: (next: A) => cell.set(put(next)),
  });
  // What nobody can name here is no choice, unless it was made before.
  const isOffered = (kind: Kind) =>
    kind === row._tag ||
    !(
      (kind === "Group" && Array.isReadonlyArrayEmpty(offers.groups)) ||
      (kind === "Product" && Array.isReadonlyArrayEmpty(offers.products))
    );
  return h.div.class("condition condition-triple").children(
    fields.select<Kind>(
      { path: `${cell.path}._tag`, value: row._tag, set: (kind) => cell.set(begun[kind]) },
      {
        label: own.field,
        options: Array.map(Array.filter(Struct.keys(begun), isOffered), (value) => ({
          value,
          label: own.condition[value],
        })),
      },
    ),
    fields.select<"no" | "yes">(
      {
        path: `${cell.path}.isNot`,
        value: row.isNot ? "no" : "yes",
        set: (chosen) => cell.set({ ...row, isNot: chosen === "no" }),
      },
      {
        label: own.operator,
        options: [
          { value: "yes", label: operators.yes },
          { value: "no", label: operators.no },
        ],
      },
    ),
    h.div.class("condition-value").children(
      ...Match.valueTags(compared, {
        Some: ({ name, options, put, value }) => [fields.several(within(name, value, put), { ...says, options })],
        Texts: ({ isShort, name, put, value }) => [
          isShort ? fields.names(within(name, value, put), says) : fields.phrases(within(name, value, put), says),
        ],
        Number: ({ put, value }) => [fields.integer(within("atLeast", value, put), says)],
        Time: ({ row: time }) => [
          fields.integer(
            within("amount", time.amount, (amount) => ({ ...time, amount })),
            says,
          ),
          fields.select<Unit>(
            within("unit", time.unit, (unit) => ({ ...time, unit })),
            {
              label: own.unit,
              options: Array.map(Unit.literals, (value) => ({ value, label: own.units[value] })),
            },
          ),
        ],
        Nothing: () => [],
      }),
    ),
  );
};

/** With what a condition compares, as people read it. */
const comparedText = ({ texts, words }: Told, compared: Compared): string =>
  Match.valueTags(compared, {
    Some: ({ options, value }) =>
      pipe(
        Array.filter(options, (option) => Array.contains(value, option.value)),
        Array.map(({ label }) => label),
        // Whoever may not see what it names sees that it names something.
        (names) => (Array.isReadonlyArrayEmpty(names) ? "–" : words.format.list(names)),
      ),
    Texts: ({ value }) => words.format.list(value),
    Number: ({ value }) => words.format.number(value),
    Time: ({ row: { amount, unit } }) => {
      const time = words.format.duration(Duration.minutes(amount * units[unit]));
      return inWorkTime(unit) ? texts.support.rules.working(time) : time;
    },
    Nothing: () => "",
  });

/** The conditions of a rule, each in a line. */
export const ConditionLines = <M>(
  h: Html.H<M>,
  told: Told,
  { needs, of }: { readonly needs: "all" | "any"; readonly of: ReadonlyArray<Encoded> },
  offers: Offers,
) => {
  const own = told.texts.support.rules;
  if (Array.isReadonlyArrayEmpty(of)) return h.span(own.everyOpen);
  return h.ul.class("rule-lines").children(
    needs === "any" && of.length > 1 && h.li.key("needs").class("faint").children(own.needing.any),
    ...Array.map(of, (condition, index) => {
      const row = rowOf(condition);
      const compared = comparedIn(told, offers, row);
      const operators = operatorsOf(told, compared);
      return h.li
        .key(`${index}`)
        .children(
          h.span.class("faint").children(own.condition[row._tag]),
          " ",
          h.span.class(compared._tag !== "Nothing" && "faint").children(row.isNot ? operators.no : operators.yes),
          " ",
          comparedText(told, compared),
        );
    }),
  );
};

/** The only department that some conditions leave, as they stand in a form. */
export const departmentIn = ({
  needs,
  of,
}: {
  readonly needs: "all" | "any";
  readonly of: ReadonlyArray<Row>;
}): string | null =>
  needs === "any"
    ? null
    : Option.getOrNull(
        Array.findFirst(of, (row) =>
          row._tag === "Department" && !row.isNot && row.departments.length === 1
            ? Array.head(row.departments)
            : Option.none(),
        ),
      );
