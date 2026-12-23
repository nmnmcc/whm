/** Puts the customers that are chosen in the list into a group, by one press on its name. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { Menu, MenuButton, MenuPart } from "#components/Menu";
import { Chosen, Worked } from "#components/Several";
import { told } from "#components/Toasts";
import { Words } from "#components/Words";
import { CustomerGroupId, CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class GroupCustomers extends UiHttpApi.CommandService<GroupCustomers>()("staff/GroupCustomers", {
  ...commands,
  group: "customers",
  endpoint: "group",
}) {}

const Message = UiSchema.TaggedEnum({
  Picked: { groupId: Schema.NullOr(CustomerGroupId) },
  Done: { refused: GroupCustomers.success },
  Failed: { failure: Failure },
});

export const Grouping = Html.component({
  name: "Grouping",
  props: Schema.Struct({
    customers: Schema.Array(CustomerId),
    groups: Schema.Array(Schema.Struct({ id: CustomerGroupId, name: Schema.String })),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: {
      Picked: ($, { groupId }) =>
        $.run(
          GroupCustomers.make({ payload: { customers: $.props.customers, groupId } }).pipe(
            Command.match({
              onSuccess: (refused) => Message.Done({ refused }),
              onFailure: (failure) => Message.Failed({ failure }),
            }),
          ),
        ),
      Done: ($, { refused }) => $.send(Chosen, Worked({ refused })),
      Failed: ($, { failure }) => $.send(ToastProvider, told(explain(failure, $.reads.words))),
    },
    view: (h) => {
      const { list } = h.reads.texts.customers;
      const menu = h.id("menu");
      return Menu(h, {
        props: { id: menu, label: list.join, icon: "team", look: "text" },
        slots: {
          button: null,
          entries: MenuPart(
            h,
            null,
            ...Array.map(h.props.groups, ({ id, name }) =>
              MenuButton(h, { menu, label: name, onPress: Message.Picked({ groupId: id }) }).key(id),
            ),
            MenuButton(h, { menu, label: list.noGroup, onPress: Message.Picked({ groupId: null }) }).key("none"),
          ),
        },
      });
    },
  })
  .pipe(Component.provide(GroupCustomers.layer));
