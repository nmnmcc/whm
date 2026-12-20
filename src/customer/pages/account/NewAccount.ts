/** How someone who is signed in gets an account of their own, or one more. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Page } from "#components/Page";
import { blankAddress } from "#components/Profile";
import { Words } from "#components/Words";
import { AccountOpening } from "#domain/Users";

import { commands } from "../../Client.ts";
import { AccountFields, likelyCurrency } from "../../Opening.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class OpenAccount extends UiHttpApi.CommandService<OpenAccount>()("customer/OpenAccount", {
  ...commands,
  group: "self",
  endpoint: "openAccount",
}) {}

const OpeningForm = Form.make("OpeningForm", {
  input: AccountOpening,
  command: OpenAccount,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Opened: {} });

export const NewAccount = Html.component({
  name: "NewAccount",
  props: Schema.Struct({ route: CustomerRoute.subset(["NewAccount"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Opened: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { accounts, profile } = texts.account;
      const { person, reading, site } = visit;
      return Page(h, {
        props: { title: texts.titles.NewAccount, isPrivate: true },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            h.p(site.registration === "closed" ? texts.entrance.register.closed : accounts.newIntro),
            site.registration !== "closed" &&
              OpeningForm(h, {
                props: {
                  subject: null,
                  initial: {
                    name: person?.name ?? "",
                    company: "",
                    address: blankAddress(reading.region ?? site.companyCountry),
                    phone: null,
                    taxId: "",
                    language: reading.language,
                    timeZone: null,
                    marketing: false,
                    currency: likelyCurrency(visit),
                  },
                },
                onEmit: { Sent: () => Message.Opened() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.text(fields.cell("name"), {
                      label: profile.name,
                      hint: profile.nameHint,
                      autocomplete: "name",
                    }),
                    AccountFields(h, words, texts, site, fields, {
                      address: fields.cell("address"),
                      company: fields.cell("company"),
                      taxId: fields.cell("taxId"),
                      currency: fields.cell("currency"),
                      marketing: fields.cell("marketing"),
                    }),
                    fields.submit(accounts.open),
                  );
                },
              }),
          ),
      });
    },
  })
  .pipe(Component.provide(OpenAccount.layer));
