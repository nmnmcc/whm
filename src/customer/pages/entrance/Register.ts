/** How a visitor becomes a customer. */
import { Array, Option, Redacted, Result, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { Registration } from "#domain/Accounts";
import { withAnswers, withQuestions } from "#domain/CustomFields";
import { NewcomerRegistration } from "#domain/Identities";
import { reachable } from "#domain/Phone";

import { Basket } from "../../Basket.ts";
import { commands, queries } from "../../Client.ts";
import { Elsewhere } from "../../Elsewhere.ts";
import { AccountFields, beginningOf } from "../../Opening.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { cartOf } from "../store/Quoted.ts";

class SignUp extends UiHttpApi.CommandService<SignUp>()("customer/SignUp", {
  ...shared,
  group: "entrance",
  endpoint: "register",
}) {}

const RegistrationForm = Form.about("RegistrationForm", Schema.Struct({ cart: Registration.to.fields.cart }), {
  input: reachable(withQuestions(Struct.omit(Registration.to.fields, ["cart"]))),
  command: SignUp,
  args: (values, { cart }) => {
    const payload = withAnswers(values);
    return { payload: cart === undefined ? payload : { ...payload, cart } };
  },
});

class GetNewcomer extends UiHttpApi.QueryService<GetNewcomer>()("customer/GetNewcomer", {
  ...queries,
  group: "elsewhere",
  endpoint: "newcomer",
}) {}
class RegisterNewcomer extends UiHttpApi.CommandService<RegisterNewcomer>()("customer/RegisterNewcomer", {
  ...commands,
  group: "elsewhere",
  endpoint: "register",
  // The page goes away.
  invalidates: () => [],
}) {}

/** For whoever has come back from another service, and signs in with it from now on. */
const NewcomerForm = Form.about("NewcomerForm", Schema.Struct({ cart: Registration.to.fields.cart }), {
  input: reachable(withQuestions(Struct.omit(NewcomerRegistration.to.fields, ["cart"]))),
  command: RegisterNewcomer,
  args: (values, { cart }) => {
    const payload = withAnswers(values);
    return { payload: cart === undefined ? payload : { ...payload, cart } };
  },
});

const Message = UiSchema.TaggedEnum({ Registered: {}, Arrived: { next: Schema.String } });

export const Register = Html.component({
  name: "Register",
  props: Schema.Struct({ route: CustomerRoute.subset(["Register"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    newcomer: { query: GetNewcomer, args: ({ props }) => (props.route.search.with === "elsewhere" ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: {
      Registered: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
      Arrived: ($, { next }) => $.run(Leave.make({ to: within(next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const {
        texts: { account, entrance, titles },
        visit,
        words,
      } = h.reads;
      const { site } = visit;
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
              h.props.route.search.with === "elsewhere" &&
              Loaded(h, words, h.queries.newcomer, ({ email, name, provider }) =>
                h.div.class("stack").children(
                  h.p(texts.elsewhere(provider)),
                  NewcomerForm(h, {
                    props: {
                      subject: cart === undefined ? {} : { cart },
                      initial: { name, email: email ?? "", ...beginningOf(visit, h.props.route.search.field ?? []) },
                    },
                    onEmit: { Sent: ({ result }) => Message.Arrived(result) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.text(fields.cell("name"), {
                          label: account.profile.name,
                          hint: account.profile.nameHint,
                          autocomplete: "name",
                        }),
                        fields.text(fields.cell("email"), {
                          label: signIn.email,
                          hint: texts.emailHint,
                          type: "email",
                          autocomplete: "email",
                        }),
                        AccountFields(h, words, h.reads.texts, visit, fields, {
                          address: fields.cell("address"),
                          company: fields.cell("company"),
                          phone: fields.cell("phone"),
                          taxId: fields.cell("taxId"),
                          currency: fields.cell("currency"),
                          marketing: fields.cell("marketing"),
                          questions: fields.cell("questions"),
                        }),
                        fields.submit(texts.create),
                      );
                    },
                  }),
                ),
              ),
            site.registration !== "closed" &&
              !needsOrder &&
              h.props.route.search.with === undefined &&
              h.div.class("stack").children(
                Array.isReadonlyArrayNonEmpty(site.signInWith) &&
                  Elsewhere(h, { props: { next: within(h.props.route.search.next, CustomerRoute.Home.href()) } }),
                RegistrationForm(h, {
                  props: {
                    subject: cart === undefined ? {} : { cart },
                    initial: {
                      name: "",
                      email: "",
                      password: Redacted.make(""),
                      ...beginningOf(visit, h.props.route.search.field ?? []),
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
                      fields.text(fields.cell("email"), {
                        label: signIn.email,
                        type: "email",
                        autocomplete: "username",
                      }),
                      fields.newPassword(fields.cell("password"), signIn.password),
                      AccountFields(h, words, h.reads.texts, visit, fields, {
                        address: fields.cell("address"),
                        company: fields.cell("company"),
                        phone: fields.cell("phone"),
                        taxId: fields.cell("taxId"),
                        currency: fields.cell("currency"),
                        marketing: fields.cell("marketing"),
                        questions: fields.cell("questions"),
                      }),
                      fields.submit(texts.create),
                    );
                  },
                }),
              ),
          ),
      });
    },
  })
  .pipe(Component.provide([SignUp.layer, GetNewcomer.layer, RegisterNewcomer.layer]));
