/** Tells of an account that nobody uses, or that is to close, with the way back. Of any other one there is nothing to tell. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Words } from "#components/Words";
import { CustomerView } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

export class MarkCustomer extends UiHttpApi.CommandService<MarkCustomer>()("staff/MarkCustomer", {
  ...commands,
  group: "customers",
  endpoint: "mark",
}) {}
class KeepOpen extends UiHttpApi.CommandService<KeepOpen>()("staff/KeepCustomerOpen", {
  ...commands,
  group: "customers",
  endpoint: "keepOpen",
}) {}

export const ReturnButton = Action.make("ReturnButton", CustomerId, {
  command: MarkCustomer,
  args: (id) => ({ params: { id }, payload: { status: "active" as const } }),
});
const KeepButton = Action.make("KeepOpenButton", CustomerId, {
  command: KeepOpen,
  needs: "customers.close",
  args: (id) => ({ params: { id } }),
});

export const Standing = Html.component({
  name: "Standing",
  props: CustomerView.mapFields(({ closing, id, status }) => ({ closing, id, status })),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { closing, id, status } = h.props;
      const { texts, visit, words } = h.reads;
      const { state } = texts.customers;
      const { format } = words;
      return h.div
        .class("stack")
        .children(
          status === "inactive" &&
            h.div
              .class("notice")
              .children(h.p(state.inactiveHint), ReturnButton(h, { props: { subject: id, label: state.activate } })),
          status !== "closed" &&
            closing !== null &&
            h.div
              .class("notice")
              .children(
                h.div(
                  h.p(h.strong(state.closesOn(format.day(closing.closesOn)))),
                  closing.erasesOn !== null && h.p(state.erasesOn(format.day(closing.erasesOn))),
                ),
                h.div
                  .class("actions")
                  .children(
                    visit.sees("EndCustomer") &&
                      LinkButton(h, { label: state.change, href: StaffRoute.EndCustomer.href({ params: { id } }) }),
                    KeepButton(h, { props: { subject: id, label: state.keep, success: state.kept } }),
                  ),
              ),
        );
    },
  })
  .pipe(Component.provide([MarkCustomer.layer, KeepOpen.layer]));
