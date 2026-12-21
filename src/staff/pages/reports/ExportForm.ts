/** The form of an export, whether it is new or kept already. Its fields follow from the description of the kind. */
import { Array, Option, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import {
  askedOf,
  choicesOf,
  columnOf,
  columnsIn,
  ExportInput,
  type ExportKind,
  type Filterable,
  mostFilters,
  tests,
} from "#domain/Exports";
import { ExportId } from "#domain/Ids";
import type { NamedModules } from "#domain/Modules";
import { noNumber } from "#domain/Problem";
import { Cell } from "#domain/Reports";
import type { CountryCode } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { cellText } from "#localization/Cells";
import { countries } from "#localization/Names";

import { commands } from "../../Client.ts";

export class AddExport extends UiHttpApi.CommandService<AddExport>()("staff/AddExport", {
  ...commands,
  group: "reports",
  endpoint: "addExport",
}) {}
export class EditExport extends UiHttpApi.CommandService<EditExport>()("staff/EditExport", {
  ...commands,
  group: "reports",
  endpoint: "editExport",
}) {}

export const AddForm = Form.make("AddForm", {
  input: ExportInput,
  command: AddExport,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", ExportId, {
  input: ExportInput,
  command: EditExport,
  args: (payload, id) => ({ params: { id }, payload }),
});
export const filled = Form.filled(ExportInput);

type Values = typeof ExportInput.Encoded;
type Written = Values["filters"][number];

/** All columns of a kind at first, as one more often leaves out a few than picks a few. */
const startOf = (kind: ExportKind, name: string): Values => ({
  name,
  kind,
  columns: Array.map(columnsIn(kind), ([column]) => column),
  filters: [],
});

/** A new export of the first kind that can be chosen. */
export const blankOf = (kinds: ReadonlyArray<ExportKind>) =>
  startOf(
    Option.getOrElse(Array.head(kinds), (): ExportKind => "customers"),
    "",
  );

const blankFilter = (column: string, kind: Filterable, modules: NamedModules): Written =>
  (
    {
      words: { column, test: "contains", value: "" },
      number: { column, test: "atLeast", value: noNumber },
      day: { column, test: "from", value: "" },
      // A country is chosen by whoever filters, as there is no first one.
      choice: { column, test: "is", value: Option.getOrElse(Array.head(choicesOf(kind, modules)), () => "") },
    } satisfies Record<ReturnType<typeof askedOf>, Written>
  )[askedOf(kind)];

const decodeCell = Schema.decodeUnknownOption(Cell);

export const ExportInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  {
    back,
    codes,
    kinds,
  }: {
    /** Where one goes back to from a new export, which has no page yet to stay on. */
    readonly back?: string;
    /** The countries that a filter can choose. */
    readonly codes: ReadonlyArray<CountryCode>;
    /** Those whose records whoever writes it may see. */
    readonly kinds: ReadonlyArray<ExportKind>;
  },
) => {
  const fields = Fields.of(h, words, form);
  const own = texts.reports.exports;
  const { column: titles } = texts.report;
  const reading = { ...words, messages: { ...words.messages, report: texts.report } };
  const { whole } = form;
  const { kind, name } = whole.value;
  const columns = columnsIn(kind);
  const columnChoices = Array.map(columns, ([value]) => ({ value, label: titles[value] }));

  /** What a value is called, written as a cell of the column would show it. */
  const labelOf = (filterable: Filterable, value: string) =>
    Option.match(decodeCell({ _tag: filterable, value: filterable === "Answer" ? value === "true" : value }), {
      onNone: () => value,
      onSome: (cell) => cellText(cell, reading, words.naming.modules),
    });

  const testOf = (cell: Form.Cell<Written, Values>) => {
    const filter = cell.value;
    const path = `${cell.path}.test`;
    switch (filter.test) {
      case "atLeast":
      case "atMost":
        return fields.segments(
          { path, value: filter.test, set: (test) => cell.set({ ...filter, test }) },
          { label: own.test, options: Array.map(tests.number, (value) => ({ value, label: own.tests[value] })) },
        );
      case "from":
      case "until":
        return fields.segments(
          { path, value: filter.test, set: (test) => cell.set({ ...filter, test }) },
          { label: own.test, options: Array.map(tests.day, (value) => ({ value, label: own.tests[value] })) },
        );
      default:
        return null;
    }
  };

  const valueOf = (cell: Form.Cell<Written, Values>, filterable: Filterable) => {
    const filter = cell.value;
    const path = `${cell.path}.value`;
    switch (filter.test) {
      case "contains":
        return fields.text(
          { path, value: filter.value, set: (value) => cell.set({ ...filter, value }) },
          { label: own.tests.contains },
        );
      case "is":
        return fields.select(
          { path, value: filter.value, set: (value) => cell.set({ ...filter, value }) },
          {
            label: own.tests.is,
            options:
              filterable === "Country"
                ? countries(words.format, codes)
                : Array.map(choicesOf(filterable, words.naming.modules), (value) => ({
                    value,
                    label: labelOf(filterable, value),
                  })),
          },
        );
      case "atLeast":
      case "atMost":
        return fields.decimal(
          { path, value: filter.value, set: (value) => cell.set({ ...filter, value }) },
          { label: own.value, ...(filterable === "Money" ? { hint: own.amountHint } : {}) },
        );
      default:
        return fields.day(
          { path, value: filter.value, set: (value) => cell.set({ ...filter, value }) },
          { label: own.value },
        );
    }
  };

  return fields.sheet(
    fields.group(
      "about",
      { label: texts.titles.Export },
      fields.text(fields.cell("name"), { label: texts.setup.name }),
      fields.radios(
        // Another kind has other columns, so it starts afresh.
        { path: "kind", value: kind, set: (next) => startOf(next, name) },
        {
          label: own.kind,
          options: Array.map(kinds, (value) => ({ value, label: own.kinds[value] })),
        },
      ),
    ),
    fields.checks(fields.cell("columns"), { label: own.columns, hint: own.columnsHint, options: columnChoices }),
    Option.map(Array.head(columns), ([first, firstKind]) =>
      fields.entries(fields.cell("filters"), {
        label: own.filters,
        hint: own.filtersHint(words.format.number(mostFilters)),
        add: own.add,
        blank: blankFilter(first, firstKind, words.naming.modules),
        entry: (cell) =>
          h.div.class("stack").children(
            fields.select(
              {
                path: `${cell.path}.column`,
                value: cell.value.column,
                set: (column) =>
                  Option.match(columnOf(kind, column), {
                    onNone: () => whole.value,
                    onSome: (filterable) => cell.set(blankFilter(column, filterable, words.naming.modules)),
                  }),
              },
              { label: own.column, options: columnChoices },
            ),
            Option.match(columnOf(kind, cell.value.column), {
              onNone: () => null,
              onSome: (chosen) => h.div.class("stack").children(testOf(cell), valueOf(cell, chosen)),
            }),
          ),
      }),
    ).pipe(Option.getOrNull),
    back === undefined ? fields.submit(words.messages.common.save) : fields.finish(words.messages.common.save, back),
  );
};
