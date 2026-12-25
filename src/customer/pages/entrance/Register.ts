/** How a visitor becomes a customer: with an address that is theirs, and then with a few words about themselves. */
import { Array, Effect, Option, Redacted, Result, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ListPlaces } from "#components/Address";
import { LinkButton } from "#components/Button";
import { Failure, isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Icon } from "#components/Icon";
import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { SharedClient } from "#components/SharedClient";
import { Facts } from "#components/Show";
import { Stages } from "#components/Stages";
import { Words } from "#components/Words";
import { Registration } from "#domain/Accounts";
import type { BegunSignIn } from "#domain/Credentials";
import { NewPassword, RecoveryCodes } from "#domain/Password";
import { Email } from "#domain/Text";
import { GetBegun } from "#entrance/Begun";
import { FreshCodes } from "#entrance/FreshCodes";
import { Or } from "#entrance/Or";
import { makePasskey } from "#entrance/Passkeys";
import { Steps, titleOf } from "#entrance/Steps";

import { Agreed, Agreement } from "../../Agreement.ts";
import { Basket } from "../../Basket.ts";
import { commands, queries } from "../../Client.ts";
import { Elsewhere } from "../../Elsewhere.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { cartOf } from "../store/Quoted.ts";
import { AccountFields, beginningOf, ConsentField, OpeningInput, openingOf } from "./Opening.ts";

/** Makes the account. Who chooses no password has their device make a passkey for it. */
class SignUp extends Command.Service<SignUp>()("customer/SignUp", {
  args: {
    values: Schema.toType(Schema.Struct(Struct.omit(Registration.to.fields, ["key"]))),
    password: Schema.toType(Schema.NullOr(NewPassword)),
  },
  success: RecoveryCodes,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ password, values }) =>
        Effect.gen(function* () {
          const key =
            password === null ? { passkey: yield* makePasskey(yield* entrance.proposeFirstPasskey()) } : { password };
          return yield* entrance.register({ payload: { ...values, key } });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

const Intent = Schema.Struct({ cart: Registration.to.fields.cart });

const RegistrationForm = Form.about("RegistrationForm", Intent, {
  input: Schema.Struct({
    account: OpeningInput,
    /** Nothing for whoever signs in with a passkey. */
    password: Schema.NullOr(NewPassword),
    isAgreed: Agreed,
  }),
  command: SignUp,
  args: ({ account, password }, intent) => ({ values: { ...openingOf(account), ...intent }, password }),
  blames: (failure, whole) => {
    const { set, value } = Form.at(whole, "password");
    return value !== null && isRefusal(failure, "password_short", "password_leaked")
      ? { path: "password", set, value }
      : null;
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
}) {}

/** For whoever has come back from another service, and signs in with it from now on. */
const NewcomerForm = Form.about("NewcomerForm", Intent, {
  input: Schema.Struct({ account: OpeningInput, email: Email, isAgreed: Agreed }),
  command: RegisterNewcomer,
  args: ({ account, email }, intent) => ({ payload: { ...openingOf(account), ...intent, email } }),
});

const nothing: BegunSignIn = { _tag: "Nothing" };

const Message = UiSchema.TaggedEnum({
  /** They have shown a code, and turned out to be a customer already. */
  Entered: {},
  Registered: { codes: RecoveryCodes, email: Schema.String },
  Kept: {},
  Arrived: { next: Schema.String },
});

export const Register = Html.component({
  name: "Register",
  props: Schema.Struct({ route: CustomerRoute.subset(["Register"]) }),
  model: Schema.Struct({
    /** The recovery codes of the account that was made, until they are kept. */
    fresh: Schema.NullOr(Schema.Struct({ codes: RecoveryCodes, email: Schema.String })),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    begun: {
      query: GetBegun,
      args: ({ props, reads: { visit } }) =>
        visit.site.registration === "closed" || props.route.search.with === "elsewhere"
          ? undefined
          : { params: { realm: "customer" } as const },
    },
    newcomer: { query: GetNewcomer, args: ({ props }) => (props.route.search.with === "elsewhere" ? {} : undefined) },
    places: { query: ListPlaces, args: () => ({}) },
  },
})
  .make({
    init: () => ({ fresh: null }),
    update: ($, message) => {
      const leave = (to: string | undefined) =>
        $.run(Leave.make({ to: within(to, CustomerRoute.Home.href()) }).pipe(Command.asNoop));
      const { next } = $.props.route.search;
      return Message.match(message, {
        Entered: () => leave(next),
        Registered: ({ codes, email }) =>
          Array.isReadonlyArrayNonEmpty(codes) ? { fresh: { codes, email } } : leave(next),
        Kept: () => leave(next),
        Arrived: (arrived) => leave(arrived.next),
      });
    },
    view: (h, { fresh }) => {
      const { basket, texts, visit, words } = h.reads;
      const { entrance, titles } = texts;
      const { site } = visit;
      const { search } = h.props.route;
      const { register } = entrance;
      const { security, signIn } = words.messages.entrance;
      const { begun, newcomer, places } = h.queries;

      // Where an account comes with an order, the order has to be there.
      const comesWithOrder = site.registration === "order";
      const cart = comesWithOrder ? Option.getOrUndefined(Result.getSuccess(cartOf(basket.contents))) : undefined;
      const intent = cart === undefined ? {} : { cart };

      const agreement = <Whole extends { readonly isAgreed: boolean }>(
        fields: Fields.Fields<typeof Message.Type, Whole>,
      ) => {
        const { privacyUrl } = visit.frame;
        return Agreement(texts, fields, fields.cell("isAgreed"), { termsUrl: site.termsUrl, privacyUrl });
      };
      const beginning = (name: string, local: Readonly<Record<string, string>>) => ({
        account: beginningOf(visit, name, { given: search.field ?? [], local }),
        isAgreed: site.termsUrl === null,
      });

      /** What is asked once the address is known to be theirs. */
      const details = (email: string) =>
        Loaded(h, words, places, ({ currencies }) =>
          h.div.class("stack").children(
            Facts(h, [
              [
                signIn.email,
                h.span
                  .class("row")
                  .children(
                    h.span(email),
                    h.span.class("with-icon").children(Icon(h, "check"), h.span(register.confirmed)),
                  ),
              ],
            ]),
            RegistrationForm(h, {
              props: {
                success: null,
                subject: intent,
                initial: { ...beginning("", currencies), password: null },
              },
              onEmit: { Sent: ({ result }) => Message.Registered({ codes: result, email }) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                const password = fields.cell("password");
                return fields.form(
                  AccountFields(h, words, texts, visit, fields, fields.cell("account")),
                  fields.segments(
                    {
                      path: "way",
                      value: password.value === null ? "passkey" : "password",
                      set: (way) => password.set(way === "passkey" ? null : Redacted.make("")),
                    },
                    {
                      label: security.ways.title,
                      options: [
                        { value: "passkey", label: signIn.passkey },
                        { value: "password", label: signIn.password },
                      ],
                    },
                  ),
                  password.value !== null &&
                    fields.newPassword({ ...password, value: password.value }, signIn.password),
                  agreement(fields),
                  ConsentField(texts, words, visit, fields, fields.cell("account")),
                  fields.submit(register.create),
                );
              },
            }),
          ),
        );

      const anew = (now: BegunSignIn) =>
        now._tag === "SecondStep" || now._tag === "NewPassword"
          ? steps(now)
          : h.div.class("stack").children(
              Stages(
                h,
                [
                  { key: "email", label: signIn.email },
                  { key: "details", label: register.details },
                ],
                now._tag === "NewAccount" ? "details" : "email",
              ),
              now._tag === "NewAccount"
                ? details(now.email)
                : h.div
                    .class("stack")
                    .children(
                      steps(now),
                      now._tag === "Nothing" &&
                        Array.isReadonlyArrayNonEmpty(site.signInWith) && [
                          Or(h, words),
                          Elsewhere(h, { props: { next: within(search.next, CustomerRoute.Home.href()) } }),
                        ],
                      h.p(h.a.attr("href", CustomerRoute.SignIn.href({ search })).children(register.known)),
                    ),
            );
      const steps = (now: BegunSignIn) =>
        Steps(h, now, {
          purpose: "account",
          back: null,
          lost: CustomerRoute.Recover.href({ search }),
          entered: Message.Entered(),
        });

      const fromElsewhere = () =>
        Loaded(h, words, newcomer, ({ email, name, provider }) =>
          Loaded(h, words, places, ({ currencies }) =>
            h.div.class("stack").children(
              h.p(register.elsewhere(provider)),
              NewcomerForm(h, {
                props: { subject: intent, initial: { ...beginning(name, currencies), email: email ?? "" } },
                onEmit: { Sent: ({ result }) => Message.Arrived(result) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.text(fields.cell("email"), {
                      label: signIn.email,
                      hint: register.emailHint,
                      type: "email",
                      autocomplete: "email",
                    }),
                    AccountFields(h, words, texts, visit, fields, fields.cell("account")),
                    agreement(fields),
                    ConsentField(texts, words, visit, fields, fields.cell("account")),
                    fields.submit(register.create),
                  );
                },
              }),
            ),
          ),
        );

      const title =
        fresh === null
          ? titleOf(
              words,
              Option.getOrElse(AsyncResult.value(begun), () => nothing),
              "account",
            )
          : security.codes.title;
      return Page(h, {
        props: { title },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            fresh !== null
              ? FreshCodes(h, {
                  props: { ...fresh, company: site.companyName, instead: null, isBusy: false },
                  onEmit: { Kept: () => Message.Kept() },
                })
              : site.registration === "closed"
                ? h.div
                    .class("stack")
                    .children(
                      h.p(register.closed),
                      LinkButton(h, { label: titles.NewTicket, href: CustomerRoute.NewTicket.href() }),
                    )
                : comesWithOrder && basket.isRead && cart === undefined
                  ? h.div
                      .class("stack")
                      .children(
                        h.p(register.withOrder),
                        LinkButton(h, { label: titles.Store, href: CustomerRoute.Store.href() }),
                      )
                  : search.with === "elsewhere"
                    ? fromElsewhere()
                    : Loaded(h, words, begun, anew),
          ),
      });
    },
  })
  .pipe(Component.provide([GetBegun.layer, GetNewcomer.layer, RegisterNewcomer.layer, SignUp.layer]));
