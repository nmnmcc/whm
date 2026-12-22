/** Notes something that a customer is to pay for. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { BillableInput } from "#domain/Billables";
import { BillableId, CustomerId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";

import { commands } from "../../Client.ts";
import { ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { CustomerLink } from "../../Links.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { BillableFields } from "./BillableFields.ts";

class AddBillable extends UiHttpApi.CommandService<AddBillable>()("staff/AddBillable", {
  ...commands,
  group: "staffBilling",
  endpoint: "addBillable",
}) {}

const BillableForm = Form.about("NewBillableForm", CustomerId, {
  input: BillableInput,
  command: AddBillable,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Added: { id: BillableId } });

const { Billable: address } = Router.navigable(StaffRoute);

export const NewBillable = Html.component({
  name: "NewBillable",
  props: Schema.Struct({ route: StaffRoute.subset(["NewBillable"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { billing, titles } = texts;
      const { id } = h.props.route.params;
      return ChosenCustomer(h, {
        props: { chosen: id },
        view: ({ card }) =>
          LoadedPage(h, words, card, (customer) =>
            Page(h, {
              props: { title: titles.NewBillable },
              view: (page) =>
                h.section.class("stack").children(
                  page.title(h.h1),
                  Facts(h, [[titles.Customer, CustomerLink(h, words, visit, customer)]]),
                  h.p(billing.billables.hint),
                  BillableForm(h, {
                    props: {
                      subject: id,
                      initial: {
                        description: "",
                        worth: { _tag: "Fixed", amount: noNumber },
                        taxable: true,
                        plan: { _tag: "Held" },
                      },
                    },
                    onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      const plan = fields.cell("plan");
                      return fields.form(
                        BillableFields(
                          h,
                          { texts, words },
                          form,
                          {
                            description: fields.cell("description"),
                            worth: fields.cell("worth"),
                            taxable: fields.cell("taxable"),
                            plan: { ...plan, set: (next) => plan.set(next ?? plan.value) },
                          },
                          {
                            currency: customer.currency,
                            language: customer.language,
                            kinds: ["Held", "NextInvoice", "On", "Every"],
                            take: (values) => ({ ...form.whole.value, ...values }),
                          },
                        ),
                        fields.finish(
                          words.messages.common.save,
                          StaffRoute.Billables.href({ search: { customerId: id } }),
                        ),
                      );
                    },
                  }),
                ),
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([customerQueries, ListProductOffers.layer, AddBillable.layer]));
