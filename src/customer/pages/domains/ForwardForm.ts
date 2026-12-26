/** An address of a domain whose mail goes on to others, new or as it is, in front of the page with all of them. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { Familiar } from "#domain/ForwardConsents";
import { DomainId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import { Forward } from "#domain/Zone";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hrefOf, visit } from "./Address.ts";
import { Asking } from "./Awaited.ts";

class ChangeForwards extends UiHttpApi.CommandService<ChangeForwards>()("customer/ChangeForwards", {
  ...commands,
  group: "domains",
  endpoint: "changeForwards",
}) {}

/** The domain, and the forwards in whose place the new ones come. All of them are for one address. */
const Subject = Schema.Struct({ id: DomainId, replaced: Schema.Array(Forward) });

const OwnForm = Form.about("ForwardForm", Subject, {
  input: Schema.Struct({
    mailbox: Forward.fields.mailbox,
    targets: Schema.Array(Email).check(Schema.isMinLength(1), Schema.isMaxLength(20), Schema.isUnique()),
  }),
  command: ChangeForwards,
  args: ({ mailbox, targets }, { id, replaced }) => ({
    params: { id },
    payload: { removed: replaced, added: Array.map(targets, (target) => ({ mailbox, target })) },
  }),
});
const RemoveButton = Action.make("RemoveForward", Subject, {
  command: ChangeForwards,
  args: ({ id, replaced }) => ({ params: { id }, payload: { removed: replaced, added: [] } }),
});

const Message = UiSchema.TaggedEnum({ Changed: {} });

export const ForwardForm = Html.component({
  name: "ForwardFront",
  props: Schema.Struct({
    id: DomainId,
    name: HostName,
    replaced: Schema.Array(Forward),
    familiar: Schema.NullOr(Familiar),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Changed: ($) => $.run(visit($.props.name, "forwarding").pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, registry } = words.messages;
      const { forwarding: own } = texts.domains;
      const { familiar, id, name, replaced } = h.props;
      const [first] = replaced;
      const host = words.format.host(name);
      const address = `${first?.mailbox ?? ""}@${host}`;
      return h.div.class("stack").children(
        OwnForm(h, {
          key: address,
          props: {
            subject: { id, replaced },
            initial: { mailbox: first?.mailbox ?? "", targets: Array.map(replaced, ({ target }) => target) },
            success: registry.forwards.saved,
          },
          onEmit: { Sent: () => Message.Changed() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("mailbox"), {
                label: own.address,
                hint: registry.forwards.mailboxHint,
                unit: `@${host}`,
              }),
              fields.lines(fields.cell("targets"), { label: own.targets, hint: own.targetsHint, rows: 3 }),
              Asking(h, words, texts, { familiar, replaced, targets: form.whole.value.targets }),
              fields.finish(first === undefined ? common.add : common.save, hrefOf(name, "forwarding")),
            );
          },
        }),
        first !== undefined &&
          RemoveButton(h, {
            props: {
              subject: { id, replaced },
              label: common.remove,
              look: "bad",
              doubt: { question: own.removal(address), consequence: own.lost },
              success: registry.forwards.saved,
            },
            onEmit: { Done: () => Message.Changed() },
          }),
      );
    },
  })
  .pipe(Component.provide(ChangeForwards.layer));
