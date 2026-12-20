/** The mails that nobody wants, by their senders or by words in them. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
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

const RemoveButton = Action.make("RemoveButton", MailFilterId, {
  command: RemoveMailFilter,
  args: (id) => ({ params: { id } }),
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

      return Page(h, {
        props: { title: texts.titles.MailFilters },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.MailFilters.href({ search: { edit: "new" } }),
            }),
            h.p(own.intro),
            h.props.route.search.edit === "new" &&
              h.section.class("card stack").children(
                h.h2(own.add),
                AddForm(h, {
                  props: { subject: null, initial: { kind: "sender", value: "" } },
                  onEmit: { Sent: () => Message.Saved() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.select(fields.cell("kind"), {
                        label: own.kind,
                        options: Array.map(MailFilterKind.literals, (value) => ({ value, label: own.kinds[value] })),
                      }),
                      fields.text(fields.cell("value"), { label: own.value, hint: own.valueHint }),
                      fields.finish(common.save, StaffRoute.MailFilters.href()),
                    );
                  },
                }),
              ),
            Loaded(h, words, h.queries.filters, (filters) =>
              Table(h, words, {
                rows: filters,
                key: ({ id }) => id,
                columns: [
                  { name: own.value, cell: ({ value }) => value },
                  { name: own.kind, cell: ({ kind }) => own.kinds[kind] },
                  {
                    name: null,
                    cell: ({ id, value }) =>
                      RemoveButton(h, {
                        key: id,
                        props: {
                          subject: id,
                          label: common.remove,
                          look: "plain",
                          doubt: { question: own.question(value), consequence: own.consequence },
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
