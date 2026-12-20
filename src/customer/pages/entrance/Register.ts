/** How a visitor becomes a customer. */
import { Array, Option, pipe, Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AddressFields } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave, within } from "#components/Leave";
import { Page } from "#components/Page";
import { blankAddress, currencies } from "#components/Profile";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { Registration } from "#domain/Accounts";
import { minimumLength } from "#domain/Password";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class SignUp extends UiHttpApi.CommandService<SignUp>()("customer/SignUp", {
  ...shared,
  group: "entrance",
  endpoint: "register",
}) {}

const RegistrationForm = Form.make("RegistrationForm", {
  input: Registration,
  command: SignUp,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Registered: {} });

export const Register = Html.component({
  name: "Register",
  props: Schema.Struct({ route: CustomerRoute.subset(["Register"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Registered: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const {
        texts: { account, entrance, titles },
        visit: { reading, site },
        words,
      } = h.reads;
      const texts = entrance.register;
      const { choose, signIn } = words.messages.entrance;
      // Whoever has looked at prices in a currency most likely wants to pay in it.
      const currency = pipe(
        Array.findFirst(site.currencies, ({ code }) => code === reading.currency),
        Option.orElse(() => Array.head(site.currencies)),
        Option.match({ onNone: () => "", onSome: ({ code }) => code }),
      );
      return Page(h, {
        props: { title: titles.Register },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            h.p(site.registration ? texts.intro : texts.closed),
            h.p(h.a.attr("href", CustomerRoute.SignIn.href({ search: h.props.route.search })).children(texts.known)),
            site.registration &&
              RegistrationForm(h, {
                props: {
                  success: null,
                  subject: null,
                  initial: {
                    name: "",
                    email: "",
                    password: Redacted.make(""),
                    company: "",
                    address: blankAddress(reading.region ?? site.companyCountry),
                    phone: null,
                    taxId: "",
                    language: reading.language,
                    timeZone: null,
                    marketing: false,
                    currency,
                  },
                },
                onEmit: { Sent: () => Message.Registered() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.text(fields.cell("name"), {
                      label: account.profile.name,
                      hint: account.profile.nameHint,
                      autocomplete: "name",
                    }),
                    fields.text(fields.cell("email"), { label: signIn.email, type: "email", autocomplete: "username" }),
                    fields.password(fields.cell("password"), {
                      label: signIn.password,
                      hint: choose.hint(words.format.number(minimumLength)),
                      autocomplete: "new-password",
                    }),
                    AddressFields(h, words, fields, fields.cell("address")),
                    fields.text(fields.cell("company"), {
                      label: account.profile.company,
                      autocomplete: "organization",
                    }),
                    fields.text(fields.cell("taxId"), {
                      label: account.profile.taxId,
                      hint: account.profile.taxIdHint,
                    }),
                    site.currencies.length > 1 &&
                      fields.select(fields.cell("currency"), {
                        label: texts.currency,
                        hint: texts.currencyHint,
                        options: currencies(words, site.currencies),
                      }),
                    fields.checkbox(fields.cell("marketing"), { label: account.profile.marketing }),
                    fields.submit(texts.create),
                  );
                },
              }),
          ),
      });
    },
  })
  .pipe(Component.provide(SignUp.layer));
