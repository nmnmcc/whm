/** The texts that staff insert into their answers. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CannedReplyId } from "#domain/Ids";
import { CannedReplyInput } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListCannedReplies, ListPlaceholders, placeholdersIn } from "./Desk.ts";

class AddCannedReply extends UiHttpApi.CommandService<AddCannedReply>()("staff/AddCannedReply", {
  ...commands,
  group: "desk",
  endpoint: "addCannedReply",
}) {}
class EditCannedReply extends UiHttpApi.CommandService<EditCannedReply>()("staff/EditCannedReply", {
  ...commands,
  group: "desk",
  endpoint: "editCannedReply",
}) {}
class RemoveCannedReply extends UiHttpApi.CommandService<RemoveCannedReply>()("staff/RemoveCannedReply", {
  ...commands,
  group: "desk",
  endpoint: "removeCannedReply",
}) {}

const AddForm = Form.make("AddForm", {
  input: CannedReplyInput,
  command: AddCannedReply,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", CannedReplyId, {
  input: CannedReplyInput,
  command: EditCannedReply,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(CannedReplyInput);

const RemoveButton = Action.make("RemoveButton", CannedReplyId, {
  command: RemoveCannedReply,
  needs: "support.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { CannedReplies: address } = Router.navigable(StaffRoute);

export const CannedReplies = Html.component({
  name: "CannedReplies",
  props: Schema.Struct({ route: StaffRoute.subset(["CannedReplies"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    replies: { query: ListCannedReplies, args: () => ({}) },
    placeholders: { query: ListPlaceholders, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { cannedReplies: own } = texts.support;
      const placeholders = Option.getOrElse(AsyncResult.value(h.queries.placeholders), Array.empty);

      const inputs = (form: Fields.Parts<typeof CannedReplyInput.Encoded>) => {
        const fields = Fields.of(h, words, form);
        const message = fields.cell("message");
        return fields.form(
          fields.text(fields.cell("category"), { label: own.category, hint: own.categoryHint }),
          fields.text(fields.cell("name"), { label: own.name, hint: own.nameHint }),
          fields.writing(message, {
            label: own.message,
            hint: own.messageHint,
            rows: 8,
            isOwn: true,
            ready: [placeholdersIn(words, texts, placeholders)],
          }),
          fields.finish(common.save, StaffRoute.CannedReplies.href()),
        );
      };

      const add = {
        label: own.add,
        href: StaffRoute.CannedReplies.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: texts.titles.CannedReplies },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.replies, (replies) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, replies, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { category: "", name: "", message: "" } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (reply) =>
                      EditForm(h, {
                        props: { subject: reply.id, initial: filled(reply) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                }),
                Table(h, words, {
                  rows: replies,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: own.name,
                      cell: ({ id, name }) =>
                        h.a.attr("href", StaffRoute.CannedReplies.href({ search: { edit: id } })).children(name),
                    },
                    { name: own.category, cell: ({ category }) => category },
                    {
                      name: own.message,
                      cell: ({ message }) => h.div.class("glimpse faint").children(message),
                    },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "plain",
                            doubt: { question: own.question(name), consequence: own.consequence },
                          },
                        }),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListCannedReplies.layer,
      ListPlaceholders.layer,
      AddCannedReply.layer,
      EditCannedReply.layer,
      RemoveCannedReply.layer,
    ]),
  );
