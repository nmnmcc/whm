/** How each kind of document is numbered: the format, when the numbers begin anew, and with which one they go on. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Day, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Optional, placeholders, preview, SeriesInput, type SeriesView, write } from "#domain/Numbering";
import { DocumentKind, Restart } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "setup";

class ListNumbers extends UiHttpApi.QueryService<ListNumbers>()("staff/ListNumbers", {
  ...queries,
  group,
  endpoint: "numbers",
}) {}
class EditNumbers extends UiHttpApi.CommandService<EditNumbers>()("staff/EditNumbers", {
  ...commands,
  group,
  endpoint: "editNumbers",
}) {}
class StopNumbers extends UiHttpApi.CommandService<StopNumbers>()("staff/StopNumbers", {
  ...commands,
  group,
  endpoint: "stopNumbers",
}) {}

const NumberForm = Form.about("NumberForm", DocumentKind, {
  input: SeriesInput,
  command: EditNumbers,
  args: (payload, document) => ({ params: { document }, payload }),
});

/** Gives a kind of document the numbers that the list shows for it. */
const Start = Action.make("StartNumbers", Schema.Struct({ document: DocumentKind, numbers: SeriesInput }), {
  command: EditNumbers,
  args: ({ document, numbers }) => ({ params: { document }, payload: numbers }),
});
const Stop = Action.make("StopNumbers", Optional, {
  command: StopNumbers,
  args: (document) => ({ params: { document } }),
});

const { Numbers: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const inputOf = ({ next, series }: SeriesView): SeriesInput => ({ ...series, next });

export const Numbers = Html.component({
  name: "Numbers",
  props: Schema.Struct({ route: StaffRoute.subset(["Numbers"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { numbers: { query: ListNumbers, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.numbers;
      const { format } = words;
      const { common, vocabulary } = words.messages;

      const form = (shown: SeriesView) => {
        const { day, document, next } = shown;
        return NumberForm(h, {
          key: document,
          props: { subject: document, initial: inputOf(shown) },
          onEmit: { Sent: () => Message.Saved() },
          view: (numbers) => {
            const fields = Fields.of(h, words, numbers);
            const pattern = fields.cell("format");
            const { format: written, next: from, restarts } = numbers.whole.value;
            return fields.form(
              h.div.class("columns").children(
                fields.select(fields.cell("restarts"), {
                  label: own.restarts,
                  options: Array.map(Restart.literals, (value) => ({ value, label: vocabulary.restart[value] })),
                }),
                fields.integer(fields.cell("next"), { label: own.next, hint: own.least(format.number(next)) }),
              ),
              fields.text(pattern, { label: own.format }),
              h.div.class("row").children(
                ...Array.map(placeholders, (name) => {
                  const mark = `{${name}}`;
                  return h.span.key(name).children(fields.changes(mark, pattern.set(`${written}${mark}`)));
                }),
              ),
              Part(
                h,
                { title: own.preview },
                Table(h, words, {
                  rows: preview({ format: written, restarts }, { day, next: from }),
                  key: ({ day: on }) => on,
                  empty: { add: null },
                  isFixed: true,
                  columns: [
                    { name: own.issuedOn, cell: ({ day: on }) => Day(h, words, on) },
                    { name: own.number, cell: ({ number }) => number },
                    { name: null, cell: ({ isTaken }) => isTaken && Status(h, "bad", own.taken) },
                  ],
                }),
              ),
              fields.finish(common.save, StaffRoute.Numbers.href()),
            );
          },
        });
      };

      const isOptional = Schema.is(Optional);
      const switchOf = (shown: SeriesView) => {
        const { document, isOwn } = shown;
        if (!isOptional(document)) return null;
        const shape = { label: own.isOwn(vocabulary.documentKind[document]), isOn: isOwn };
        return isOwn
          ? Stop(h, { key: document, props: { subject: document, ...shape } })
          : Start(h, { key: document, props: { subject: { document, numbers: inputOf(shown) }, ...shape } });
      };

      return Page(h, {
        props: { title: texts.titles.Numbers },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, h.queries.numbers, (numbers) => {
              const used = Array.map(
                Array.filter(numbers, ({ isOwn }) => isOwn),
                (shown) => ({ ...shown, days: preview(shown.series, shown) }),
              );
              const days = Array.map(
                Array.flatMap(Array.take(used, 1), (shown) => shown.days),
                ({ day }, index) => ({ day, index }),
              );
              const edited = Array.findFirst(numbers, ({ document }) => document === h.props.route.search.edit);
              return h.div.class("stack stack-l").children(
                Front(h, {
                  props: {
                    title: Option.match(edited, {
                      onNone: () => null,
                      onSome: ({ document }) => own.edit(vocabulary.documentKind[document]),
                    }),
                    name: "edit",
                  },
                  slots: { form: Option.match(edited, { onNone: () => null, onSome: form }) },
                }),
                Table(h, words, {
                  rows: numbers,
                  key: ({ document }) => document,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.document,
                      cell: ({ document }) =>
                        h.a
                          .attr("href", StaffRoute.Numbers.href({ search: { edit: document } }))
                          .children(vocabulary.documentKind[document]),
                    },
                    { name: own.format, cell: ({ series }) => h.code(series.format) },
                    { name: own.restarts, cell: ({ series }) => vocabulary.restart[series.restarts] },
                    {
                      name: own.next,
                      isNumber: true,
                      cell: ({ day, document, isOwn, next, series }) =>
                        isOwn
                          ? h.strong(write(series, next, day))
                          : h.span.class("faint").children(document === "proforma" ? own.noProforma : own.withInvoices),
                    },
                    { name: own.issued, isNumber: true, cell: ({ issued }) => format.number(issued) },
                    { name: own.on, isShort: true, isBeside: true, cell: switchOf },
                  ],
                }),
                Part(
                  h,
                  { title: own.preview },
                  Table(h, words, {
                    rows: days,
                    key: ({ day }) => day,
                    empty: { add: null },
                    isFixed: true,
                    columns: [
                      { name: own.issuedOn, cell: ({ day }) => Day(h, words, day) },
                      ...Array.map(used, (shown) => ({
                        name: vocabulary.documentKind[shown.document],
                        isNumber: true,
                        cell: ({ index }: { readonly index: number }) =>
                          Option.match(Array.get(shown.days, index), {
                            onNone: () => null,
                            onSome: ({ number }) => number,
                          }),
                      })),
                    ],
                  }),
                ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListNumbers.layer, EditNumbers.layer, StopNumbers.layer]));
