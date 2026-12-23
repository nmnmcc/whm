/** The next number of each kind of document, for operators who go on from numbers that they have given elsewhere. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { NumberChange } from "#domain/Numbering";
import { DocumentKind } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListNumbers extends UiHttpApi.QueryService<ListNumbers>()("staff/ListNumbers", {
  ...queries,
  group: "setup",
  endpoint: "numbers",
}) {}
class AdvanceNumber extends UiHttpApi.CommandService<AdvanceNumber>()("staff/AdvanceNumber", {
  ...commands,
  group: "setup",
  endpoint: "advanceNumber",
}) {}

const NumberForm = Form.about("NumberForm", DocumentKind, {
  input: NumberChange,
  command: AdvanceNumber,
  args: (payload, document) => ({ params: { document }, payload }),
});

const { Numbers: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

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
      const { setup, titles } = texts;
      const own = setup.numbers;
      const { common, vocabulary } = words.messages;
      const { edit } = h.props.route.search;

      return Page(h, {
        props: { title: titles.Numbers },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(
              own.intro,
              " ",
              h.a.attr("href", StaffRoute.Settings.href({ params: { section: "invoices" } })).children(titles.Settings),
            ),
            Loaded(h, words, h.queries.numbers, (numbers) =>
              h.div.class("stack").children(
                Option.match(
                  Array.findFirst(numbers, ({ document }) => document === edit),
                  {
                    onNone: () => null,
                    onSome: ({ document, next }) =>
                      h.section.class("card stack").children(
                        h.h2(vocabulary.documentKind[document]),
                        NumberForm(h, {
                          key: document,
                          props: { subject: document, initial: { next } },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) => {
                            const fields = Fields.of(h, words, form);
                            return fields.form(
                              fields.integer(fields.cell("next"), { label: own.next, hint: own.hint }),
                              fields.finish(common.save, StaffRoute.Numbers.href()),
                            );
                          },
                        }),
                      ),
                  },
                ),
                Table(h, words, {
                  rows: numbers,
                  key: ({ document }) => document,
                  empty: { add: null },
                  columns: [
                    { name: own.document, cell: ({ document }) => vocabulary.documentKind[document] },
                    { name: own.next, cell: ({ written }) => written },
                    {
                      name: null,
                      cell: ({ document }) =>
                        h.a.attr("href", StaffRoute.Numbers.href({ search: { edit: document } })).children(own.edit),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListNumbers.layer, AdvanceNumber.layer]));
