/** How a visitor becomes a customer. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave, within } from "#components/Leave";
import { Page } from "#components/Page";
import { blankAddress } from "#components/Profile";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { Registration } from "#domain/Accounts";
import { minimumLength } from "#domain/Password";

import { AccountFields, likelyCurrency } from "../../Opening.ts";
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
                    currency: likelyCurrency(h.reads.visit),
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
                    AccountFields(h, words, h.reads.texts, site, fields, {
                      address: fields.cell("address"),
                      company: fields.cell("company"),
                      taxId: fields.cell("taxId"),
                      currency: fields.cell("currency"),
                      marketing: fields.cell("marketing"),
                    }),
                    fields.submit(texts.create),
                  );
                },
              }),
          ),
      });
    },
  })
  .pipe(Component.provide(SignUp.layer));
