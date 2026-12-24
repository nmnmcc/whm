/** The forms that end an account for good: it becomes one with another, or its customer is erased. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { AccountErasure, AccountMerger, CustomerView } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { ChosenCustomer, CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Holding } from "./Totals.ts";

class MergeCustomers extends UiHttpApi.CommandService<MergeCustomers>()("staff/MergeCustomers", {
  ...commands,
  group: "customers",
  endpoint: "merge",
}) {}
class EraseCustomer extends UiHttpApi.CommandService<EraseCustomer>()("staff/EraseCustomer", {
  ...commands,
  group: "customers",
  endpoint: "erase",
}) {}

const MergeForm = Form.about("MergeCustomersForm", CustomerId, {
  input: AccountMerger,
  command: MergeCustomers,
  needs: "customers.delete",
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});
const EraseForm = Form.about("EraseCustomerForm", CustomerId, {
  input: AccountErasure,
  command: EraseCustomer,
  needs: "customers.delete",
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Merged: { id: CustomerId }, Erased: {} });

const { Customer: customerAddress, Customers: listAddress } = Router.navigable(StaffRoute);

const decode = Schema.decodeOption(CustomerId);

export const Endings = Html.component({
  name: "Endings",
  props: Schema.Struct({
    customer: CustomerView.mapFields(({ id, name }) => ({ id, name })),
    form: Schema.Literals(["merge", "erase"]),
    /** With which account it is to be merged, if that was chosen before. */
    otherId: Schema.NullOr(CustomerId),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: {
      // The account that this page is about may be the one that is no more.
      Merged: ($, { id }) => $.run(customerAddress.push({ params: { id } }).pipe(Command.asNoop)),
      Erased: ($) => $.run(listAddress.push({}).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { customer, form: open } = h.props;
      const back = StaffRoute.Customer.href({ params: { id: customer.id } });

      const merging = () => {
        const own = texts.customers.merge;
        return MergeForm(h, {
          props: {
            subject: customer.id,
            initial: { otherId: h.props.otherId ?? "", remains: "this" },
            success: own.done,
          },
          onEmit: { Sent: ({ result }) => Message.Merged({ id: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const otherId = fields.cell("otherId");
            const remains = fields.cell("remains");
            return ChosenCustomer(h, {
              props: { chosen: otherId.value },
              view: ({ card }) => {
                const other = Option.getOrUndefined(AsyncResult.value(card))?.name ?? own.other;
                const [from, to] = remains.value === "this" ? [other, customer.name] : [customer.name, other];
                const goes = remains.value === "this" ? Option.getOrUndefined(decode(otherId.value)) : customer.id;
                return fields.form(
                  CustomerField(h, { texts, words }, form, otherId, { label: own.other, hint: own.hint }),
                  fields.radios(remains, {
                    label: own.remains,
                    options: [
                      { value: "this", label: customer.name },
                      { value: "other", label: other },
                    ],
                  }),
                  otherId.value !== "" &&
                    h.div.class("notice notice-bad").attr("role", "alert").children(own.consequence(from, to)),
                  otherId.value !== "" &&
                    goes !== undefined &&
                    Holding(h, { props: { id: goes, title: own.moves(from) } }),
                  fields.finish(own.submit, back),
                );
              },
            });
          },
        });
      };

      const erasing = () => {
        const own = texts.customers.erase;
        return EraseForm(h, {
          props: { subject: customer.id, initial: { withUsers: false }, success: own.done },
          onEmit: { Sent: () => Message.Erased() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p.class("notice notice-bad").attr("role", "alert").children(own.goes),
              h.p(own.stays),
              fields.checkbox(fields.cell("withUsers"), { label: own.withUsers }),
              fields.finish(own.submit, back),
            );
          },
        });
      };

      return h.div.children({ merge: merging, erase: erasing }[open]());
    },
  })
  .pipe(Component.provide([MergeCustomers.layer, EraseCustomer.layer, customerQueries]));
