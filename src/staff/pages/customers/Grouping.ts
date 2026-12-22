/** Puts the customers that are chosen in the list into a group, by one press on its name. */
import { Button } from "@nmnmcc/material/Button";
import { Menu, MenuItem } from "@nmnmcc/material/Menu";
import { Array, Option, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { told } from "#components/Submission";
import { Words } from "#components/Words";
import { CustomerGroupId, CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Chosen, Worked } from "../../Several.ts";
import { Texts } from "../../Texts.ts";

class GroupCustomers extends UiHttpApi.CommandService<GroupCustomers>()("staff/GroupCustomers", {
  ...commands,
  group: "customers",
  endpoint: "group",
}) {}

const Message = UiSchema.TaggedEnum({
  Asked: { isOpen: Schema.Boolean },
  Picked: { value: Schema.String },
  Done: { refused: GroupCustomers.success },
  Failed: { failure: Failure },
});

const none = "none";

export const Grouping = Html.component({
  name: "Grouping",
  props: Schema.Struct({
    customers: Schema.Array(CustomerId),
    groups: Schema.Array(Schema.Struct({ id: CustomerGroupId, name: Schema.String })),
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => ({ isOpen: false }),
    update: ($, message) => {
      const { customers, groups } = $.props;
      return Message.match(message, {
        Asked: ({ isOpen }) => ({ isOpen }),
        Picked: ({ value }) => {
          const group = Array.findFirst(groups, ({ id }) => id === value);
          return $.run(
            GroupCustomers.make({
              payload: { customers, groupId: Option.getOrNull(Option.map(group, ({ id }) => id)) },
            }).pipe(
              Command.match({
                onSuccess: (refused) => Message.Done({ refused }),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          );
        },
        Done: ({ refused }) => $.send(Chosen, Worked({ refused })),
        Failed: ({ failure }) => $.send(ToastProvider, told(explain(failure, $.reads.words))),
      });
    },
    view: (h, { isOpen }) => {
      const { list } = h.reads.texts.customers;
      const items = [
        ...Array.map(h.props.groups, ({ id, name }) => ({ value: id, label: name })),
        { value: none, label: list.noGroup },
      ];
      return Menu(h, {
        props: { open: isOpen, items },
        onEmit: (event) =>
          event._tag === "Picked"
            ? Message.Picked({ value: event.value })
            : event._tag === "RequestedOpen" || event._tag === "RequestedClose"
              ? Message.Asked({ isOpen: event._tag === "RequestedOpen" })
              : undefined,
        view: (menu) =>
          h.div
            .class("more")
            .children(
              menu.trigger({ element: Button(h, { label: list.join, icon: "group_add", color: "text" }) }),
              menu
                .positioner(h.div)
                .children(
                  menu
                    .popup(h.div.attr("aria-label", list.join))
                    .children(
                      ...Array.map(items, ({ label, value }) => menu.item({ element: MenuItem(h, { label }), value })),
                    ),
                ),
            ),
      });
    },
  })
  .pipe(Component.provide(GroupCustomers.layer));
