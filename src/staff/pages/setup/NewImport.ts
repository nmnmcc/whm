/**
 * Takes over what another system knows. The files say what they are by their names, and are tried as often as somebody
 * likes: whatever nobody here knows then stands in the plan, to be told what it means. What is done in earnest in the end
 * is what was tried last.
 */
import { Array, Effect, Match, Option, pipe, Predicate, Result, Schema, String } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { PlaceForm } from "#components/Address";
import { IconButton } from "#components/Button";
import { BareSelect } from "#components/Control";
import * as Fields from "#components/Fields";
import { Files } from "#components/Files";
import * as Form from "#components/Form";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { ZoneField } from "#components/Profile";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { told } from "#components/Toasts";
import { type Wording, Words } from "#components/Words";
import { importMegabytes, ImportOrder } from "#domain/api/Imports";
import { besideFiles } from "#domain/Files";
import {
  choiceIn,
  columnsOf,
  type DayOrder,
  type DecimalMark,
  ImportFile,
  type ImportNames,
  ImportPlan,
  ImportReport,
} from "#domain/Imports";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { countries } from "#localization/Names";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { addedIn, ImportCounts, ImportFindings, ImportStateMark, isRefusing, telling } from "./ImportFindings.ts";
import { freeFor, PlanInput, type PlanValues, withUnknown } from "./ImportPlanning.ts";

const group = "imports";

class ListNames extends UiHttpApi.QueryService<ListNames>()("staff/ListImportNames", {
  ...queries,
  group,
  endpoint: "names",
}) {}

/** The files of an import, and which records each has. */
const Chosen = Schema.Struct({ files: Files, kinds: Schema.Array(ImportFile) });

const encodeOrder = Schema.encodeResult(besideFiles(ImportOrder));

const sending = {
  ...commands,
  group,
  endpoint: "import",
  args: { ...Chosen.fields, order: ImportOrder },
  request: ({ files, kinds, order }: typeof Chosen.Type & { readonly order: typeof ImportOrder.Type }) => {
    const form = new FormData();
    form.append("input", Result.getOrThrow(encodeOrder(order)));
    Array.forEach(Array.zip(kinds, files), ([kind, file]) => {
      form.append(kind, file);
    });
    return { payload: form };
  },
} as const;

class TryImport extends UiHttpApi.CommandService<TryImport>()("staff/TryImport", {
  ...sending,
  invalidates: () => [],
}) {}
class RunImport extends UiHttpApi.CommandService<RunImport>()("staff/RunImport", sending) {}

const PlanForm = Form.about("ImportPlanForm", Chosen, {
  input: PlanInput,
  command: TryImport,
  args: (plan, chosen) => ({ ...chosen, order: { plan, isTrial: true, isPartial: false } }),
});

const RunButton = Action.make(
  "RunImport",
  Schema.Struct({ ...Chosen.fields, plan: ImportPlan, isPartial: Schema.Boolean }),
  {
    command: RunImport,
    args: ({ isPartial, plan, ...chosen }) => ({ ...chosen, order: { plan, isTrial: false, isPartial } }),
  },
);

/** The plan that lies beside the files that the command line writes. */
class ReadPlan extends Command.Service<ReadPlan>()("staff/ReadImportPlan", {
  args: { files: Files },
  success: Schema.Option(ImportPlan),
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ files }) =>
      Effect.forEach(files, (file) => Effect.promise(() => file.text())).pipe(
        Effect.map((texts) =>
          pipe(Array.head(texts), Option.flatMap(Schema.decodeUnknownOption(Schema.fromJsonString(ImportPlan)))),
        ),
      ),
    ),
  );
}

const Message = UiSchema.TaggedEnum({
  Added: { files: Files },
  Removed: { index: Schema.Int },
  /** Somebody says which records a file has. */
  Named: { index: Schema.Int, kind: ImportFile },
  PlanRead: { name: Schema.String, plan: Schema.Option(ImportPlan) },
  Tried: { values: Schema.toEncoded(PlanInput), report: ImportReport },
  Run: { report: ImportReport },
});

const Model = Schema.Struct({
  files: Files,
  /** Which records each file has, or null as long as neither its name nor anybody says so. */
  kinds: Schema.Array(Schema.NullOr(ImportFile)),
  plan: Schema.NullOr(Schema.Struct({ name: Schema.String, isWrong: Schema.Boolean })),
  initial: Schema.toEncoded(PlanInput),
  tried: Schema.NullOr(Schema.Struct({ plan: ImportPlan, report: ImportReport })),
});

const blank: PlanValues = { source: "", days: "ymd", decimal: ".", timeZone: null, columns: [], values: [] };

const filled = Form.filled(PlanInput);
const read = Schema.decodeResult(PlanInput);

const isPlan = ({ name }: File): boolean => pipe(name, String.toLowerCase, String.endsWith(".json"));

/** The records that a file has by its name, unless another one has them already. */
const kindOf = (name: string, taken: ReadonlyArray<ImportFile | null>): ImportFile | null =>
  Option.getOrNull(
    Array.findFirst(
      ImportFile.literals,
      (kind) => String.toLowerCase(name) === `${kind}.csv` && !Array.contains(taken, kind),
    ),
  );

const dropping: Html.DropTargetOptions = { accepts: ["Files"], dropEffect: "copy", preventDefault: "always" };

const dayOrders: Readonly<Record<DayOrder, string>> = { ymd: "2026-12-31", dmy: "31.12.2026", mdy: "12/31/2026" };
const decimalMarks: Readonly<Record<DecimalMark, string>> = { ".": "1234.50", ",": "1234,50" };

const offers = <A extends string>(labels: Readonly<Record<A, string>>, values: ReadonlyArray<A>) =>
  Array.map(values, (value) => ({ value, label: labels[value] }));

const { Imports: address } = Router.navigable(StaffRoute);

/** What a value of the files means here: one of what its column can have, or whatever somebody writes. */
const Meaning = <M>(
  h: Html.H<M>,
  words: Wording,
  { imports: own }: StaffTexts,
  names: ImportNames,
  fields: Fields.Fields<M, PlanValues>,
  entry: Form.Cell<PlanValues["values"][number], PlanValues>,
) => {
  const { column, file, there } = entry.value;
  const here = Form.at(entry, "here");
  const choosing = (options: ReadonlyArray<{ readonly value: string; readonly label: string }>) =>
    fields.optionalSelect(here, { label: there, none: own.unassigned, options });
  const all = (some: ReadonlyArray<string>) => choosing(Array.map(some, (value) => ({ value, label: value })));
  return Option.match(choiceIn(file, column), {
    onNone: () => fields.optionalText(here, { label: there }),
    onSome: Match.valueTags({
      Words: ({ words: some }) => all(some),
      Named: ({ what }) => all(names[what]),
      Country: () =>
        PlaceForm(h, {
          props: { country: Option.none(), language: words.language },
          view: ({ codes }) => choosing(countries(words.format, codes)),
        }),
    }),
  });
};

export const NewImport = Html.component({
  name: "NewImport",
  props: Schema.Struct({ route: StaffRoute.subset(["NewImport"]) }),
  model: Model,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { names: { query: ListNames, args: () => ({}) } },
})
  .make({
    init: () => ({ files: [], kinds: [], plan: null, initial: blank, tried: null }),
    update: {
      Added: ($, { files }) => {
        const { model } = $;
        const tables = Array.filter(files, (file) => !isPlan(file));
        const next = $.set({
          ...model,
          files: [...model.files, ...tables],
          kinds: Array.reduce(tables, model.kinds, (kinds, { name }) => [...kinds, kindOf(name, kinds)]),
          tried: null,
        });
        return Option.match(Array.findLast(files, isPlan), {
          onNone: () => next,
          onSome: (file) =>
            next.run(
              ReadPlan.make({ files: [file] }).pipe(Command.map((plan) => Message.PlanRead({ name: file.name, plan }))),
            ),
        });
      },
      Removed: ({ model }, { index }) => ({
        ...model,
        files: Array.remove(model.files, index),
        kinds: Array.remove(model.kinds, index),
        tried: null,
      }),
      Named: ({ model }, { index, kind }) => ({
        ...model,
        kinds: Array.map(model.kinds, (other, position) => (position === index ? kind : other)),
        tried: null,
      }),
      PlanRead: ({ model }, { name, plan }) => ({
        ...model,
        plan: { name, isWrong: Option.isNone(plan) },
        initial: Option.match(plan, { onNone: () => model.initial, onSome: filled }),
      }),
      Tried: ({ model }, { report, values }) => ({
        ...model,
        initial: withUnknown(values, report),
        // The form has read them just the same before it has sent them.
        tried: { plan: Result.getOrThrow(read(values)), report: telling(report) },
      }),
      Run: ($, { report }) => {
        const { model, reads } = $;
        if (report.isDone) {
          return $.run(address.push().pipe(Command.asNoop)).send(ToastProvider, told(reads.texts.imports.done));
        }
        // Something was changed here since it was tried.
        return { ...model, tried: model.tried === null ? null : { ...model.tried, report: telling(report) } };
      },
    },
    view: (h, { files, initial, kinds, plan, tried }) => {
      const { texts, words } = h.reads;
      const { imports: own, titles } = texts;
      const { format, messages } = words;
      const { common } = messages;
      const tables = Array.map(files, (file, index) => ({ file, index, kind: kinds[index] ?? null }));
      const known = Array.filter(kinds, Predicate.isNotNull);
      const isKnown = Array.isReadonlyArrayNonEmpty(files) && known.length === files.length;
      const nameOf = (kind: ImportFile): string =>
        pipe(
          Array.zip(kinds, files),
          Array.findFirst(([other]) => other === kind),
          Option.match({ onNone: () => `${kind}.csv`, onSome: ([, { name }]) => name }),
        );
      const isWorth = tried !== null && Array.isReadonlyArrayEmpty(tried.report.faults) && addedIn(tried.report) > 0;
      return Page(h, {
        props: { title: titles.NewImport },
        view: (page) =>
          h.section.class("stack stack-l").children(
            page.title(h.h1),
            h.section
              .class("card stack")
              .on("drop", ({ files: dropped }) => Message.Added({ files: dropped }), dropping)
              .children(
                h.h2(own.files),
                Array.isReadonlyArrayNonEmpty(files) &&
                  Table(h, words, {
                    rows: tables,
                    empty: { add: null },
                    key: ({ index }) => `${index}`,
                    columns: [
                      {
                        name: own.name,
                        cell: ({ file }) =>
                          h.div
                            .class("row")
                            .children(file.name, h.span.class("faint").children(format.fileSize(file.size))),
                      },
                      {
                        name: own.contents,
                        cell: ({ file, index, kind }) =>
                          h.div.class("cell-field").children(
                            BareSelect(h, {
                              id: `import-kind-${index}`,
                              label: `${own.contents}: ${file.name}`,
                              isRequired: true,
                              name: `kind-${index}`,
                              options: offers(
                                own.file,
                                Array.filter(ImportFile.literals, (one) => one === kind || !Array.contains(kinds, one)),
                              ),
                              value: kind,
                              onPick: (picked) => Message.Named({ index, kind: picked }),
                            }),
                          ),
                      },
                      {
                        name: null,
                        cell: ({ file, index }) =>
                          IconButton(h, {
                            icon: "close",
                            label: common.files.remove(file.name),
                            onPress: Message.Removed({ index }),
                          }),
                      },
                    ],
                  }),
                plan !== null &&
                  h.p
                    .class("row")
                    .children(plan.name, plan.isWrong ? Status(h, "bad", own.planWrong) : Status(h, "good", own.plan)),
                h.div.class("row").children(
                  h.label.class("button button-side").children(
                    Icon(h, "clip"),
                    h.span(common.files.add),
                    h.input
                      .class("unseen")
                      .attrs({
                        type: "file",
                        multiple: "",
                        accept: ".csv,.json",
                        "aria-describedby": "import-files-hint",
                      })
                      .value("")
                      .on("change", ({ files: added }) => Message.Added({ files: added })),
                  ),
                  h.p
                    .class("field-hint")
                    .id("import-files-hint")
                    .children(`CSV · ${common.files.one(format.fileSize(importMegabytes * 2 ** 20))}`),
                ),
              ),
            isKnown &&
              Loaded(h, words, h.queries.names, (names) =>
                PlanForm(h, {
                  props: { subject: { files, kinds: known }, initial, success: null },
                  onEmit: { Sent: ({ result, values }) => Message.Tried({ report: result, values }) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form, "rows");
                    const { cell } = fields;
                    const columns = Form.entriesOf(cell("columns"));
                    const values = Form.entriesOf(cell("values"));
                    return fields.sheet(
                      fields.group(
                        "writing",
                        { label: own.writing },
                        fields.text(cell("source"), { label: own.source, hint: own.sourceHint }),
                        fields.select(cell("days"), {
                          label: own.days,
                          options: offers(dayOrders, ["ymd", "dmy", "mdy"]),
                        }),
                        fields.select(cell("decimal"), {
                          label: own.decimal,
                          options: offers(decimalMarks, [".", ","]),
                        }),
                        ZoneField(h, words, fields, cell("timeZone"), {
                          label: texts.profile.own.timeZone,
                          none: own.companyZone,
                        }),
                      ),
                      Array.isReadonlyArrayNonEmpty(columns) &&
                        h.section.class("card stack").children(
                          h.h2(own.columns),
                          Table(h, words, {
                            rows: columns,
                            empty: { add: null },
                            key: ({ value: { file, there } }) => `${file} ${there}`,
                            columns: [
                              { name: own.name, cell: ({ value: { file } }) => nameOf(file) },
                              { name: own.there, cell: ({ value: { there } }) => h.code(there) },
                              {
                                name: own.here,
                                cell: (entry) =>
                                  h.div.class("cell-field").children(
                                    fields.optionalSelect(Form.at(entry, "here"), {
                                      label: entry.value.there,
                                      none: own.unread,
                                      options: Array.map(
                                        freeFor(form.whole.value, entry.value, columnsOf(entry.value.file)),
                                        (value) => ({ value, label: value }),
                                      ),
                                    }),
                                  ),
                              },
                            ],
                          }),
                        ),
                      Array.isReadonlyArrayNonEmpty(values) &&
                        h.section.class("card stack").children(
                          h.h2(own.values),
                          Table(h, words, {
                            rows: values,
                            empty: { add: null },
                            key: ({ value: { column, file, there } }) => `${file} ${column} ${there}`,
                            columns: [
                              { name: own.name, cell: ({ value: { file } }) => nameOf(file) },
                              { name: own.column, cell: ({ value: { column } }) => h.code(column) },
                              { name: own.there, cell: ({ value: { there } }) => there },
                              {
                                name: own.here,
                                cell: (entry) =>
                                  h.div.class("cell-field").children(Meaning(h, words, texts, names, fields, entry)),
                              },
                            ],
                          }),
                        ),
                      fields.submit(own.tryIt, isWorth ? "side" : "main"),
                    );
                  },
                }),
              ),
            isKnown &&
              tried !== null &&
              h.div.class("stack stack-l").children(
                h.section.class("card stack").children(
                  h.div.class("row-apart").children(
                    h.div.class("row").children(h.h2(own.trial), ImportStateMark(h, texts, tried.report)),
                    isWorth &&
                      RunButton(h, {
                        props: {
                          subject: { files, kinds: known, plan: tried.plan, isPartial: isRefusing(tried.report) },
                          label: isRefusing(tried.report) ? own.runRest : own.run,
                          look: "main",
                          doubt: {
                            question: own.question(format.count(addedIn(tried.report))),
                            consequence: isRefusing(tried.report) ? own.rest : own.undone,
                          },
                        },
                        onEmit: { Done: ({ result }) => Message.Run({ report: result }) },
                      }),
                  ),
                  Array.isReadonlyArrayEmpty(tried.report.faults) && ImportCounts(h, words, texts, tried.report),
                ),
                ...ImportFindings(h, words, texts, tried.report, nameOf),
              ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListNames.layer, TryImport.layer, RunImport.layer, ReadPlan.layer]));
