/** The mails that nobody wants, by their senders or by words in them. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Empty } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { MailFilterId } from "#domain/Ids";
import { MailFilterInput } from "#domain/Support";
import { MailFilterKind } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AddMailFilter } from "./Desk.ts";

class ListMailFilters extends UiHttpApi.QueryService<ListMailFilters>()("staff/ListMailFilters", {
  ...queries,
  group: "desk",
  endpoint: "mailFilters",
}) {}
class RemoveMailFilter extends UiHttpApi.CommandService<RemoveMailFilter>()("staff/RemoveMailFilter", {
  ...commands,
  group: "desk",
  endpoint: "removeMailFilter",
}) {}

const AddForm = Form.make("AddForm", {
  input: MailFilterInput,
  command: AddMailFilter,
  args: (payload) => ({ payload }),
});

const Menu = More.make("Menu", MailFilterId, {
  remove: More.doing({
    command: RemoveMailFilter,
    needs: "settings.delete",
    args: (id: MailFilterId) => ({ params: { id } }),
  }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { MailFilters: address } = Router.navigable(StaffRoute);

export const MailFilters = Html.component({
  name: "MailFilters",
  props: Schema.Struct({ route: StaffRoute.subset(["MailFilters"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { filters: { query: ListMailFilters, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { mailFilters: own } = texts.support;
      const add = { label: own.add, href: StaffRoute.MailFilters.href({ search: { edit: "new" } }) };

      return Page(h, {
        props: { title: texts.titles.MailFilters },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add, own.intro),
            Front(h, {
              props: { title: h.props.route.search.edit === "new" ? own.add : null, name: "edit" },
              slots: {
                form: AddForm(h, {
                  props: { subject: null, initial: { kind: "sender", value: "" } },
                  onEmit: { Sent: () => Message.Saved() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.radios(fields.cell("kind"), {
                        label: own.kind,
                        options: Array.map(MailFilterKind.literals, (value) => ({ value, label: own.kinds[value] })),
                      }),
                      fields.text(
                        fields.cell("value"),
                        form.whole.value.kind === "sender"
                          ? { label: own.address, hint: own.addressHint }
                          : { label: own.words, hint: own.wordsHint },
                      ),
                      fields.finish(common.save, StaffRoute.MailFilters.href()),
                    );
                  },
                }),
              },
            }),
            Loaded(h, words, h.queries.filters, (filters) =>
              Array.isReadonlyArrayEmpty(filters)
                ? Empty(h, { icon: "block", text: own.empty, add })
                : Table(h, words, {
                    rows: filters,
                    key: ({ id }) => id,
                    columns: [
                      { name: own.value, cell: ({ value }) => value },
                      { name: own.kind, cell: ({ kind }) => own.kinds[kind] },
                      {
                        name: null,
                        cell: ({ id, value }) =>
                          Menu(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: value,
                              entries: [
                                {
                                  name: "remove",
                                  label: common.remove,
                                  icon: "delete",
                                  isBad: true,
                                  doubt: { question: own.question(value), consequence: own.consequence },
                                },
                              ],
                            },
                          }),
                      },
                    ],
                  }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListMailFilters.layer, AddMailFilter.layer, RemoveMailFilter.layer]));
