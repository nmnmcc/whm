/** How a customer signs in and whether the account is open, with what staff can do about both. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Words } from "#components/Words";
import { CustomerView } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class SendReset extends UiHttpApi.CommandService<SendReset>()("staff/SendCustomerReset", {
  ...commands,
  group: "customers",
  endpoint: "sendReset",
}) {}
class RemoveTotp extends UiHttpApi.CommandService<RemoveTotp>()("staff/RemoveCustomerTotp", {
  ...commands,
  group: "customers",
  endpoint: "removeTotp",
}) {}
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

const ResetButton = Action.make("ResetButton", CustomerId, { command: SendReset, args: ofCustomer });
const RemoveTotpButton = Action.make("RemoveTotpButton", CustomerId, { command: RemoveTotp, args: ofCustomer });
const CloseButton = Action.make("CloseButton", CustomerId, { command: CloseCustomer, args: ofCustomer });
const MarkButton = Action.make(
  "MarkButton",
  Schema.Struct({ id: CustomerId, status: Schema.Literals(["active", "inactive"]) }),
  { command: MarkCustomer, args: ({ id, status }) => ({ params: { id }, payload: { status } }) },
);

export const Standing = Html.component({
  name: "Standing",
  props: CustomerView.mapFields(({ hasPassword, hasTotp, id, name, status }) => ({
    hasPassword,
    hasTotp,
    id,
    name,
    status,
  })),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { hasPassword, hasTotp, id, name, status } = h.props;
      const { texts, visit } = h.reads;
      const { access, state } = texts.customers;
      const isClosed = status === "closed";
      const marking = (next: "active" | "inactive", label: string) =>
        MarkButton(h, { props: { subject: { id, status: next }, label } });
      return h.div.class("stack-l stack").children(
        !isClosed &&
          h.section.class("stack").children(
            h.h2(access.title),
            h.p(hasTotp ? access.both : hasPassword ? access.password : access.noPassword),
            h.div.class("row").children(
              ResetButton(h, { props: { subject: id, label: access.sendReset, success: access.resetSent } }),
              hasTotp &&
                RemoveTotpButton(h, {
                  props: {
                    subject: id,
                    label: access.removeTotp,
                    look: "bad",
                    doubt: { question: access.removeTotpQuestion(name), consequence: access.removeTotpConsequence },
                  },
                }),
            ),
          ),
        h.section.class("stack").children(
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
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([SendReset.layer, RemoveTotp.layer, MarkCustomer.layer, CloseCustomer.layer]));
