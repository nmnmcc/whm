/** An account that staff make for a customer. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { blankAddress } from "#components/Profile";
import { Words } from "#components/Words";
import { NewCustomer as Input } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ProfileInputs } from "./ProfileInputs.ts";

class AddCustomer extends UiHttpApi.CommandService<AddCustomer>()("staff/AddCustomer", {
  ...commands,
  group: "customers",
  endpoint: "add",
}) {}

const AddForm = Form.make("AddForm", { input: Input, command: AddCustomer, args: (payload) => ({ payload }) });

const Message = UiSchema.TaggedEnum({ Added: { id: CustomerId } });

const { Customer: address } = Router.navigable(StaffRoute);

export const NewCustomer = Html.component({
  name: "NewCustomer",
  props: Schema.Struct({ route: StaffRoute.subset(["NewCustomer"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { add } = texts.customers;
      const { currencies, language } = visit.site;
      return Page(h, {
        props: { title: texts.titles.NewCustomer },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            h.p(add.intro),
            AddForm(h, {
              props: {
                subject: null,
                initial: {
                  name: "",
                  company: "",
                  address: blankAddress(visit.reading.region),
                  phone: null,
                  taxId: "",
                  language,
                  timeZone: null,
                  marketing: false,
                  email: "",
                  currency: Option.match(Array.head(currencies), { onNone: () => "", onSome: ({ code }) => code }),
                },
              },
              onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.text(fields.cell("email"), { label: words.messages.entrance.signIn.email, type: "email" }),
                  ProfileInputs(h, h.reads, fields, {
                    ...form.whole,
                    set: (profile) => ({ ...form.whole.value, ...profile }),
                  }),
                  fields.finish(add.save, StaffRoute.Customers.href()),
                );
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(AddCustomer.layer));
