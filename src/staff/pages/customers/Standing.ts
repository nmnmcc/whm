/** Whether the account is in use and open, with what staff can do about it. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Words } from "#components/Words";
import { CustomerView } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class MarkCustomer extends UiHttpApi.CommandService<MarkCustomer>()("staff/MarkCustomer", {
  ...commands,
  group: "customers",
  endpoint: "mark",
}) {}
class CloseCustomer extends UiHttpApi.CommandService<CloseCustomer>()("staff/CloseCustomer", {
  ...commands,
  group: "customers",
  endpoint: "close",
}) {}

const ofCustomer = (id: CustomerId) => ({ params: { id } });

const CloseButton = Action.make("CloseButton", CustomerId, {
  command: CloseCustomer,
  needs: "customers.close",
  args: ofCustomer,
});
const MarkButton = Action.make(
  "MarkButton",
  Schema.Struct({ id: CustomerId, status: Schema.Literals(["active", "inactive"]) }),
  { command: MarkCustomer, args: ({ id, status }) => ({ params: { id }, payload: { status } }) },
);

export const Standing = Html.component({
  name: "Standing",
  props: CustomerView.mapFields(({ id, name, status }) => ({ id, name, status })),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { id, name, status } = h.props;
      const { texts, visit } = h.reads;
      const { state } = texts.customers;
      const isClosed = status === "closed";
      const marking = (next: "active" | "inactive", label: string) =>
        MarkButton(h, { props: { subject: { id, status: next }, label } });
      return h.section.class("stack").children(
        h.h2(state.title),
        h.p({ active: state.activeHint, inactive: state.inactiveHint, closed: state.closedHint }[status]),
        h.div.class("row").children(
          status === "active" && marking("inactive", state.deactivate),
          status === "inactive" && marking("active", state.activate),
          isClosed && marking("active", state.open),
          !isClosed &&
            visit.may("customers.close") &&
            CloseButton(h, {
              props: {
                subject: id,
                label: state.close,
                look: "bad",
                doubt: { question: state.closeQuestion(name), consequence: state.closeConsequence },
              },
            }),
          visit.may("customers.delete") && [
            visit.may("customers.access") &&
              LinkButton(h, {
                label: texts.customers.merge.open,
                href: StaffRoute.Customer.href({ params: { id }, search: { form: "merge" } }),
                color: "outlined",
              }),
            h.div.class("action danger").children(
              LinkButton(h, {
                label: texts.customers.erase.open,
                href: StaffRoute.Customer.href({ params: { id }, search: { form: "erase" } }),
                color: "outlined",
              }),
            ),
          ],
        ),
      );
    },
  })
  .pipe(Component.provide([MarkCustomer.layer, CloseCustomer.layer]));
