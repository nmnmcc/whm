/** The order of somebody new here, with which their account is made. Without the one there is not the other. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Equal, Option, Result, Schema, Struct } from "effect";
import { UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import { shared } from "#components/SharedClient";
import type { Wording } from "#components/Words";
import { FirstAccount } from "#domain/Accounts";
import type { Cart } from "#domain/Cart";
import { withAnswers, withQuestions } from "#domain/CustomFields";
import { NewcomerOrder } from "#domain/Identities";
import { reachable } from "#domain/Phone";
import type { CustomerVisit } from "#domain/Site";
import { Stranger } from "#domain/Store";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import type { Contents } from "../../Basket.ts";
import { commands } from "../../Client.ts";
import { Elsewhere } from "../../Elsewhere.ts";
import { AccountFields, beginningOf, reachableIn } from "../../Opening.ts";
import { CustomerRoute } from "../../routes.ts";
import { Begun } from "./Begun.ts";
import { OrderInput, Ordering, placementOf } from "./OrderFields.ts";
import { lookOf } from "./Queries.ts";
import { cartOf } from "./Quoted.ts";

export class PlaceFirstOrder extends UiHttpApi.CommandService<PlaceFirstOrder>()("customer/PlaceFirstOrder", {
  ...shared,
  group: "entrance",
  endpoint: "order",
}) {}
export class PlaceNewcomerOrder extends UiHttpApi.CommandService<PlaceNewcomerOrder>()("customer/PlaceNewcomerOrder", {
  ...commands,
  group: "elsewhere",
  endpoint: "order",
  // The page goes away.
  invalidates: () => [],
}) {}

/** What both say about themselves. How they sign in from now on is apart. */
const AccountInput = reachable(withQuestions(NewcomerOrder.fields.account.to.fields));
export type AccountWritten = typeof AccountInput.Encoded;

export const FirstOrderForm = Form.about("FirstOrderForm", Ordering, {
  input: Schema.Struct({
    account: AccountInput,
    ...Struct.pick(FirstAccount.to.fields, ["password"]),
    order: OrderInput,
  }),
  command: PlaceFirstOrder,
  args: ({ account, order, password }, ordering) => ({
    payload: { account: { ...withAnswers(account), password }, order: placementOf(order, ordering) },
  }),
});

/** For whoever has come back from another service, and signs in with it from now on. */
export const NewcomerOrderForm = Form.about("NewcomerOrderForm", Ordering, {
  input: Schema.Struct({ account: AccountInput, order: OrderInput }),
  command: PlaceNewcomerOrder,
  args: ({ account, order }, ordering) => ({
    payload: { account: withAnswers(account), order: placementOf(order, ordering) },
  }),
});

export const beginningAccount = (
  visit: CustomerVisit,
  known: Pick<AccountWritten, "email" | "name">,
): AccountWritten => ({
  ...known,
  ...beginningOf(visit, []),
});

const readStranger = Schema.decodeOption(Stranger);

/** What of them decides about the taxes, as soon as it says where they are. */
export const strangerOf = ({ address, taxId }: Pick<AccountWritten, "address" | "taxId">): Stranger | null =>
  address === null ? null : Option.getOrNull(readStranger({ country: address.country, area: address.area, taxId }));

export const nobody = { name: "", email: "" };

/** What is asked of an account that is made with the order. */
export const asking = (
  visit: CustomerVisit,
  { domains }: Pick<Cart, "domains">,
  registrant: unknown = null,
): CustomerVisit => (Array.isReadonlyArrayNonEmpty(domains) && registrant === null ? reachableIn(visit) : visit);

/** What the page has to know of the form. */
export const Said = Schema.Struct({
  stranger: Schema.NullOr(Stranger),
  /** What belongs to the order, and not to an account that they may have already. */
  begun: Begun,
});
export type Said = typeof Said.Type;

/**
 * What the price of a cart depends on. For whoever has no account yet, that is also where they say that they are, or
 * at first where their browser is, as in the form of the checkout. So the cart costs there what it cost before.
 * Nothing if the cart cannot be ordered as it is.
 */
export const inquiryOf = (visit: CustomerVisit, contents: Contents, said: Said | null = null) =>
  Result.match(cartOf(contents), {
    onFailure: () => undefined,
    onSuccess: (cart) => {
      const stranger =
        visit.session !== null
          ? null
          : said === null
            ? strangerOf(beginningAccount(asking(visit, cart), nobody))
            : said.stranger;
      return { query: lookOf(visit.reading), payload: stranger === null ? cart : { ...cart, stranger } };
    },
  });

const Events = UiSchema.TaggedEnum({ Said: { said: Said } });

/** Tells the page of it each time that it is different, from around what depends on it. */
export const Saying = Html.component({
  name: "Saying",
  props: Schema.Struct({ said: Said }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Changed: {} }),
  events: Events,
}).make({
  init: () => null,
  onPropsChange: ({ said }, previous) => (Equal.equals(said, previous.said) ? undefined : { _tag: "Changed" as const }),
  update: { Changed: ($) => $.emit(Events.Said({ said: $.props.said })) },
  parts: () => ({}),
});

/** Who they are, or the way in for those who have an account already. */
export const AccountSection = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  visit: CustomerVisit,
  fields: Fields<M, Whole>,
  account: Form.Cell<AccountWritten, Whole>,
  {
    password,
    provider,
  }: {
    /** Nothing for whoever signs in with another service. */
    readonly password: Form.Cell<typeof FirstAccount.Encoded.password, Whole> | null;
    /** What that service is called. */
    readonly provider: string | null;
  },
) => {
  const {
    account: { profile },
    entrance: { register },
    store: { checkout: own },
  } = texts;
  const { signIn } = words.messages.entrance;
  return h.section
    .key("account")
    .class("form")
    .children(
      h.div.class("row-apart").children(
        h.h2(own.account.title),
        LinkButton(h, {
          label: own.account.known,
          color: "outlined",
          href: CustomerRoute.Checkout.href({ search: { form: "signIn" } }),
        }),
      ),
      h.p.class("faint").children(provider === null ? own.account.hint : register.elsewhere(provider)),
      provider === null &&
        Array.isReadonlyArrayNonEmpty(visit.site.signInWith) &&
        Elsewhere(h, { props: { next: CustomerRoute.Checkout.href() } }),
      fields.text(Form.at(account, "name"), {
        label: profile.name,
        hint: profile.nameHint,
        autocomplete: "name",
      }),
      fields.text(Form.at(account, "email"), {
        label: signIn.email,
        hint: provider === null ? undefined : register.emailHint,
        type: "email",
        autocomplete: password === null ? "email" : "username",
      }),
      password !== null && fields.newPassword(password, signIn.password),
      AccountFields(h, words, texts, visit, fields, {
        address: Form.at(account, "address"),
        company: Form.at(account, "company"),
        phone: Form.at(account, "phone"),
        taxId: Form.at(account, "taxId"),
        marketing: Form.at(account, "marketing"),
        questions: Form.at(account, "questions"),
        // They have seen all prices in it.
        currency: null,
      }),
    );
};
