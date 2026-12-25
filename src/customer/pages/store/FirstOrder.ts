/** The order of somebody new here, with which their account is made. Without the one there is not the other. */
import { Array, Effect, Equal, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { changing } from "#components/Everything";
import { Failure } from "#components/Failure";
import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import { SharedClient } from "#components/SharedClient";
import type { Wording } from "#components/Words";
import { FirstAccount } from "#domain/Accounts";
import { Amount } from "#domain/Amount";
import type { Newcomer } from "#domain/Identities";
import { FirstOrder, Placed } from "#domain/Orders";
import type { CustomerVisit } from "#domain/Site";
import { Stranger } from "#domain/Store";
import type { TaxIdState } from "#domain/TaxId";
import { Or } from "#entrance/Or";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerClient } from "../../Client.ts";
import { Elsewhere } from "../../Elsewhere.ts";
import { CustomerRoute } from "../../routes.ts";
import {
  CompanyFields,
  companyIn,
  ConsentField,
  demands,
  OpeningInput,
  openingOf,
  type OpeningWritten,
  PersonFields,
  PlaceFields,
} from "../entrance/Opening.ts";
import { Begun } from "./Begun.ts";
import { PurchaseOrder } from "./OrderFields.ts";
import { Ordering, OrderInput, type OrderWritten, placementOf } from "./Ordering.ts";
import { OrderPart } from "./OrderPart.ts";

/** Whoever has come back from another service signs in with it from now on, and anybody else with a code from a mail. */
export class PlaceFirstOrder extends Command.Service<PlaceFirstOrder>()("customer/PlaceFirstOrder", {
  ...changing,
  args: { first: FirstOrder, isFromElsewhere: Schema.Boolean },
  success: Schema.toType(Placed),
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      const { elsewhere } = yield* CustomerClient;
      return ({ first, isFromElsewhere }) =>
        (isFromElsewhere ? elsewhere : entrance).order({ payload: first }).pipe(HttpApiClientError.wrap);
    }),
  );
}

export const FirstOrderForm = Form.about(
  "FirstOrderForm",
  Schema.Struct({ ...Ordering.fields, isFromElsewhere: Schema.Boolean }),
  {
    input: Schema.Struct({
      account: OpeningInput,
      ...Struct.pick(FirstAccount.to.fields, ["email"]),
      order: OrderInput,
    }),
    command: PlaceFirstOrder,
    args: ({ account, email, order: said }, { isFromElsewhere, ...ordering }) => {
      // Only a company is asked for its number, and what is out of sight is not sent.
      const purchaseOrder = account.company === null ? "" : said.purchaseOrder;
      const { payer, ...order } = placementOf({ ...said, purchaseOrder }, ordering);
      return {
        first: {
          account: { ...openingOf(account), email },
          order: { ...order, ...(payer === undefined ? {} : { payer: Struct.omit(payer, ["note"]) }) },
        },
        isFromElsewhere,
      };
    },
  },
);

/** What the page has to know of the form. */
export const Said = Schema.Struct({
  /** Nothing for whoever has an account, or has not said yet where they are. */
  stranger: Schema.NullOr(Stranger),
  /** Whether the invoice is for a company. */
  isCompany: Schema.Boolean,
  /** What they have written as their address, if they had to write one. */
  email: Schema.String,
  /** What belongs to the order, and not to an account that they may have already. */
  begun: Begun,
  /** What they see that it costs. */
  total: Amount,
  /** Why it was not ordered. */
  failure: Schema.NullOr(Failure),
});
export type Said = typeof Said.Type;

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

/** Who they are and who the invoice is for, or the way in for those who have an account already. */
export const AccountParts = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  visit: CustomerVisit,
  fields: Fields<M, Whole>,
  account: Form.Cell<OpeningWritten, Whole>,
  {
    email,
    known,
    newcomer,
    order,
  }: {
    readonly email: Form.Cell<string, Whole>;
    readonly order: Form.Cell<OrderWritten, Whole>;
    /** What is known of the tax number. */
    readonly known: TaxIdState | null;
    /** What another service has told of whoever has come back from it. */
    readonly newcomer: Newcomer | null;
  },
) => {
  const {
    entrance: { elsewhere, register },
    store: { checkout: own },
  } = texts;
  const { entrance } = words.messages;
  const company = companyIn(visit, account);
  const place = PlaceFields(h, words, texts, visit, fields, account, true);
  const hasOthers = newcomer === null && Array.isReadonlyArrayNonEmpty(visit.site.signInWith);
  return [
    OrderPart(
      h,
      {
        title: own.details,
        link:
          newcomer === null
            ? { label: words.messages.common.signIn, href: CustomerRoute.Checkout.href({ search: { form: "signIn" } }) }
            : // They connect it with the account that they have.
              { label: elsewhere.existing, href: CustomerRoute.SignInWith.href({ params: { slug: newcomer.slug } }) },
      },
      newcomer !== null && h.p.class("faint").children(register.elsewhere(newcomer.provider)),
      hasOthers && Elsewhere(h, { props: { next: CustomerRoute.Checkout.href() } }),
      hasOthers && Or(h, words),
      h.div.class("order-fields").children(
        fields.text(email, {
          label: entrance.signIn.email,
          hint: newcomer === null ? undefined : register.emailHint,
          type: "email",
          autocomplete: "email",
        }),
        PersonFields(h, words, texts, visit, fields, account, company.value === null && place),
      ),
      ConsentField(texts, words, visit, fields, account),
    ),
    OrderPart(
      h,
      { title: own.invoice },
      h.div.class("order-fields").children(
        // Where there has to be a company, nobody is asked whether.
        !demands(visit.site, "company") &&
          fields.select(
            {
              path: `${account.path}.buyer`,
              value: company.value === null ? "person" : "company",
              set: (buyer) => company.set(buyer === "person" ? null : ""),
            },
            {
              label: own.buyer.title,
              options: [
                { value: "person", label: own.buyer.person },
                { value: "company", label: own.buyer.company },
              ],
            },
          ),
        CompanyFields(h, texts, visit, fields, account, known),
        company.value !== null && place,
        company.value !== null && PurchaseOrder(words, fields, order),
      ),
    ),
  ] as const;
};
