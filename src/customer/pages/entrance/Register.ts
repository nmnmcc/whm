/** How a visitor becomes a customer. */
import { Option, Redacted, Result, Schema, Struct } from "effect";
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

import { Basket } from "../../Basket.ts";
import { AccountFields, likelyCurrency } from "../../Opening.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { cartOf } from "../store/Quoted.ts";

class SignUp extends UiHttpApi.CommandService<SignUp>()("customer/SignUp", {
  ...shared,
  group: "entrance",
  endpoint: "register",
}) {}

const RegistrationForm = Form.about("RegistrationForm", Schema.Struct({ cart: Registration.fields.cart }), {
  input: Schema.Struct(Struct.omit(Registration.fields, ["cart"])),
  command: SignUp,
  args: (payload, { cart }) => ({ payload: cart === undefined ? payload : { ...payload, cart } }),
});

const Message = UiSchema.TaggedEnum({ Registered: {} });

export const Register = Html.component({
  name: "Register",
  props: Schema.Struct({ route: CustomerRoute.subset(["Register"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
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
      const { signIn } = words.messages.entrance;
      const { contents, isRead } = h.reads.basket;
      // Where an account comes with an order, the order has to be there.
      const cart =
        site.registration === "order" ? Option.getOrUndefined(Result.getSuccess(cartOf(contents))) : undefined;
      const needsOrder = site.registration === "order" && isRead && cart === undefined;
      return Page(h, {
        props: { title: titles.Register },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            h.p(site.registration === "closed" ? texts.closed : needsOrder ? texts.withOrder : texts.intro),
            needsOrder && h.p(h.a.attr("href", CustomerRoute.Store.href()).children(titles.Store)),
            h.p(h.a.attr("href", CustomerRoute.SignIn.href({ search: h.props.route.search })).children(texts.known)),
            site.registration !== "closed" &&
              !needsOrder &&
              RegistrationForm(h, {
                props: {
                  subject: cart === undefined ? {} : { cart },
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
                    fields.newPassword(fields.cell("password"), signIn.password),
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
