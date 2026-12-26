/**
 * What is made for a customer has its page at that customer. Whoever begins
 * elsewhere is asked in front of a list for whom it is, and gets there.
 */
import { Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Front } from "#components/Front";
import { CustomerId } from "#domain/Ids";

import { customerQueries, WhichCustomer } from "./CustomerField.ts";
import { StaffRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";

const Message = UiSchema.TaggedEnum({ Chosen: { id: CustomerId } });

const { CustomerCredit, NewBillable, NewDomain, NewInvoice, NewOrder, NewService, NewTransaction } =
  Router.navigable(StaffRoute);

export const ForWhom = Html.component({
  name: "ForWhom",
  props: Schema.Struct({
    /** What is made. */
    of: Schema.Literals([
      "CustomerCredit",
      "NewBillable",
      "NewDomain",
      "NewInvoice",
      "NewOrder",
      "NewService",
      "NewTransaction",
    ]),
    isOpen: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { texts: Texts },
})
  .make({
    init: () => null,
    update: {
      Chosen: ($, { id }) => {
        const params = { params: { id } };
        const ways = {
          CustomerCredit: () => CustomerCredit.push({ ...params, search: { form: "credit" } }),
          NewBillable: () => NewBillable.push(params),
          NewDomain: () => NewDomain.push(params),
          NewInvoice: () => NewInvoice.push(params),
          NewOrder: () => NewOrder.push(params),
          NewService: () => NewService.push(params),
          NewTransaction: () => NewTransaction.push(params),
        };
        return $.run(ways[$.props.of]().pipe(Command.asNoop));
      },
    },
    view: (h) => {
      const { isOpen, of } = h.props;
      const { customers, titles } = h.reads.texts;
      const title = of === "CustomerCredit" ? customers.credit.change : titles[of];
      return Front(h, {
        props: { title: isOpen ? title : null, name: "edit" },
        slots: { form: isOpen ? WhichCustomer(h, { onEmit: { Picked: ({ id }) => Message.Chosen({ id }) } }) : null },
      });
    },
  })
  .pipe(Component.provide(customerQueries));
