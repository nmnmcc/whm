/** The networks from which wsctl answers nothing, and those from which nobody signs in as staff for a while. */
import { Schema } from "effect";
import { IpNetwork } from "effect/net";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { BlockInput } from "#domain/Blocks";
import { BlockId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "setup";

class ListBlocks extends UiHttpApi.QueryService<ListBlocks>()("staff/ListBlocks", {
  ...queries,
  group,
  endpoint: "blocks",
}) {}
class AddBlock extends UiHttpApi.CommandService<AddBlock>()("staff/AddBlock", {
  ...commands,
  group,
  endpoint: "addBlock",
}) {}
class EditBlock extends UiHttpApi.CommandService<EditBlock>()("staff/EditBlock", {
  ...commands,
  group,
  endpoint: "editBlock",
}) {}
class RemoveBlock extends UiHttpApi.CommandService<RemoveBlock>()("staff/RemoveBlock", {
  ...commands,
  group,
  endpoint: "removeBlock",
}) {}

const AddForm = Form.make("AddForm", {
  input: BlockInput,
  command: AddBlock,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", BlockId, {
  input: BlockInput,
  command: EditBlock,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(BlockInput);
type Values = typeof BlockInput.Encoded;

const RemoveButton = Action.make("RemoveButton", BlockId, {
  command: RemoveBlock,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
});

const { Blocks: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Blocks = Html.component({
  name: "Blocks",
  props: Schema.Struct({ route: StaffRoute.subset(["Blocks"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { blocks: { query: ListBlocks, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.blocks;
      const { common } = words.messages;

      const inputs = (form: Fields.Parts<Values>) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.text(fields.cell("network"), { label: own.network, hint: own.networkHint }),
          fields.text(fields.cell("reason"), { label: own.reason, hint: own.reasonHint }),
          fields.optionalMoment(fields.cell("until"), { label: own.until, hint: own.untilHint }),
          fields.finish(common.save, StaffRoute.Blocks.href()),
        );
      };

      const add = {
        label: own.add,
        href: StaffRoute.Blocks.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: titles.Blocks },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p.class("faint").children(own.intro),
            Loaded(h, words, h.queries.blocks, (blocks) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, blocks, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { network: "", reason: "", until: null } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (block) =>
                      EditForm(h, {
                        props: { subject: block.id, initial: filled(block) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                }),
                Table(h, words, {
                  rows: blocks,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: own.network,
                      cell: ({ id, network }) =>
                        h.a
                          .attr("href", StaffRoute.Blocks.href({ search: { edit: id } }))
                          .children(IpNetwork.format(network)),
                    },
                    { name: own.reason, cell: ({ isAutomatic, reason }) => (isAutomatic ? own.automatic : reason) },
                    {
                      name: own.until,
                      needsName: true,
                      cell: ({ until }) => (until === null ? own.always : Moment(h, words, until)),
                    },
                    {
                      name: null,
                      cell: ({ id }) =>
                        RemoveButton(h, { key: id, props: { subject: id, label: own.remove, look: "plain" } }),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListBlocks.layer, AddBlock.layer, EditBlock.layer, RemoveBlock.layer]));
