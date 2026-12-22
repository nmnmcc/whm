/** Tells of an account that nobody uses or that is closed, with the way back. Of any other one there is nothing to tell. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

export class MarkCustomer extends UiHttpApi.CommandService<MarkCustomer>()("staff/MarkCustomer", {
  ...commands,
  group: "customers",
  endpoint: "mark",
}) {}

const ReturnButton = Action.make("ReturnButton", CustomerId, {
  command: MarkCustomer,
  args: (id) => ({ params: { id }, payload: { status: "active" as const } }),
});

export const Standing = Html.component({
  name: "Standing",
  props: Schema.Struct({ id: CustomerId, status: Schema.Literals(["inactive", "closed"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { id, status } = h.props;
      const { state } = h.reads.texts.customers;
      const told = {
        inactive: { text: state.inactiveHint, label: state.activate },
        closed: { text: state.closedHint, label: state.open },
      }[status];
      return h.div
        .class("notice")
        .children(h.p(told.text), ReturnButton(h, { props: { subject: id, label: told.label } }));
    },
  })
  .pipe(Component.provide(MarkCustomer.layer));
