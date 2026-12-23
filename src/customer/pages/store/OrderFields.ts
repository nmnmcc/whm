/** What is asked of an order, whoever places it, and beside it what it comes to with the button that places it. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option, Schema, Struct } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import { foreign } from "#components/Prose";
import { RegistrantFields } from "#components/Registrant";
import { Outcome, type Submission, Submit, Wrong } from "#components/Submission";
import type { Wording } from "#components/Words";
import { Amount } from "#domain/Amount";
import { Cart, CartProduct } from "#domain/Cart";
import { answersOf, questionOf } from "#domain/CustomFields";
import type { GatewayName } from "#domain/Modules";
import { Placement } from "#domain/Orders";
import type { WayToPay } from "#domain/Payments";
import { expects } from "#domain/Problem";
import { Questions } from "#domain/Questions";
import type { Registrant } from "#domain/Registrant";
import type { SiteView } from "#domain/Site";
import type { CartQuote } from "#domain/Store";
import type { FoundText } from "#domain/Translated";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import { moduleName, ownWayName } from "#localization/Cells";

import { CustomerRoute } from "../../routes.ts";
import { renewalsOf } from "./Price.ts";
import { Additions, type Asked, laterOf, Ordered, refusalOf, Total } from "./Quoted.ts";

const isTrue = (value: boolean): boolean => value;

export const OrderInput = Schema.Struct({
  ...Struct.pick(Placement.fields, ["registrant", "gateway", "notes"]),
  /** What is asked of each product of the cart, in its order. */
  products: Schema.Array(Schema.Struct({ questions: Questions, ...Struct.pick(CartProduct.fields, ["rootPassword"]) })),
  /** What the registry of each domain of the cart asks, in the same way. */
  domains: Schema.Array(Schema.Struct({ questions: Questions })),
  isAgreed: Schema.Boolean.check(Schema.makeFilter(isTrue, expects("terms_accepted"))),
});
export type OrderWritten = typeof OrderInput.Encoded;

/** What stands beside the fields: the cart, who brought the customer, and what they see that it costs. */
export const Ordering = Schema.Struct({ cart: Cart, referrer: Placement.fields.referrer, total: Amount });

/** The order as it is placed, with every answer at what it is about. */
export const placementOf = (
  { domains, gateway, notes, products, registrant }: typeof OrderInput.Type,
  { cart, ...rest }: typeof Ordering.Type,
): Placement => ({
  registrant,
  gateway,
  notes,
  ...rest,
  cart: {
    ...cart,
    products: Array.zipWith(cart.products, products, (product, { questions, ...said }) => ({
      ...product,
      ...said,
      answers: answersOf(questions),
    })),
    domains: Array.zipWith(cart.domains, domains, (domain, { questions }) => ({
      ...domain,
      answers: answersOf(questions),
    })),
  },
});

/** What costs nothing today can still cost something later, such as after a trial. */
const isPaidFor = ({ domains, products, total }: CartQuote): boolean =>
  total > 0 || Array.some([...products, ...domains], ({ renewal }) => (renewal ?? 0) > 0);

/** What an order begins with. They pay as they did before, or in the way that the operator names first. */
export const beginningOrder = (
  quote: CartQuote,
  ways: ReadonlyArray<WayToPay>,
  {
    gateway = null,
    registrant,
    site,
  }: {
    readonly gateway?: GatewayName | null | undefined;
    readonly registrant: typeof Registrant.Encoded | null;
    readonly site: SiteView;
  },
): OrderWritten => ({
  registrant,
  gateway: isPaidFor(quote)
    ? Array.findFirst(ways, (way) => way.gateway === gateway).pipe(
        Option.orElse(() => Array.head(ways)),
        Option.map(Struct.get("gateway")),
        Option.getOrNull,
      )
    : null,
  notes: "",
  products: Array.map(quote.products, ({ fields }) => ({ questions: Array.map(fields, (field) => questionOf(field)) })),
  domains: Array.map(quote.domains, ({ fields }) => ({ questions: Array.map(fields, (field) => questionOf(field)) })),
  isAgreed: site.termsUrl === null,
});

export const OrderFields = <M, Whole extends object, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  { store: { checkout: own } }: CustomerTexts,
  fields: Fields<M, Whole>,
  order: Form.Cell<OrderWritten, Whole>,
  {
    names,
    otherwise,
    quote,
    usual,
    ways,
  }: {
    readonly quote: CartQuote;
    /** What each product is called in the store. */
    readonly names: ReadonlyArray<typeof FoundText.Type>;
    readonly ways: ReadonlyArray<WayToPay>;
    /** What a registry is told as long as nothing else is said. Nothing if the account does not say enough. */
    readonly usual: C;
    /** What somebody begins with who wants to say something else. */
    readonly otherwise: typeof Registrant.Encoded;
  },
) => {
  const { registry } = words.messages;
  const registrant = Form.at(order, "registrant");
  const registrantFields = (cell: Form.Cell<typeof Registrant.Encoded, Whole>) =>
    h.div
      .class("stack")
      .children(h.p.class("faint").children(own.registrant.hint), RegistrantFields(h, words, fields, cell));
  const products = Array.zip(Form.entriesOf(Form.at(order, "products")), Array.zip(quote.products, names));
  const domains = Array.zip(Form.entriesOf(Form.at(order, "domains")), quote.domains);
  return h.div.class("stack stack-l").children(
    ...Array.flatMap(products, ([product, [{ fields: asked, hasRoot }, name]]) =>
      Array.isReadonlyArrayEmpty(asked) && !hasRoot
        ? []
        : [
            h.section
              .key(product.path)
              .class("form")
              .children(
                h.h2.attrs({ lang: foreign(words, name) }).children(name.text),
                hasRoot &&
                  fields.secret(Form.at(product, "rootPassword"), {
                    label: own.rootPassword,
                    hint: own.rootPasswordHint,
                    isStored: false,
                  }),
                ...QuestionFields(h, words, fields, Form.at(product, "questions"), asked),
              ),
          ],
    ),
    Array.isReadonlyArrayNonEmpty(quote.domains) &&
      h.section
        .key("registrant")
        .class("form")
        .children(
          h.h2(own.registrant.title),
          usual === null && registrant.value !== null
            ? registrantFields({ ...registrant, value: registrant.value })
            : h.div
                .class("stack")
                .children(
                  registrant.value === null && usual,
                  fields.switched(registrant, { label: own.registrant.other, start: otherwise }, registrantFields),
                ),
        ),
    ...Array.flatMap(domains, ([domain, { fields: asked, name }]) =>
      Array.isReadonlyArrayEmpty(asked)
        ? []
        : [
            h.section
              .key(domain.path)
              .class("form")
              .children(
                h.h2(registry.asked.forDomain(words.format.host(name))),
                h.p.class("faint").children(registry.asked.hint),
                ...QuestionFields(h, words, fields, Form.at(domain, "questions"), asked),
              ),
          ],
    ),
    h.div.class("form").children(
      isPaidFor(quote) &&
        ways.length > 1 &&
        fields.optionalRadios(Form.at(order, "gateway"), {
          label: own.gateway,
          none: own.gatewayLater,
          options: Array.map(ways, (way) => ({
            value: way.gateway,
            label: ownWayName(way, words) ?? moduleName(way.gateway, words.naming),
          })),
        }),
      fields.area(Form.at(order, "notes"), { label: own.notes, rows: 2 }),
    ),
  );
};

/** What the order comes to today and later, and the button that places it. Both stay in sight. */
export const Bill = <M, Whole extends object, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  { frame, store }: CustomerTexts,
  fields: Fields<M, Whole>,
  order: Form.Cell<OrderWritten, Whole>,
  {
    cart,
    note,
    quote,
    quoted,
    site,
    submission,
  }: {
    readonly cart: Cart;
    readonly quote: CartQuote;
    /** What is known of the price since something was changed that it depends on. */
    readonly quoted: Asked;
    readonly site: SiteView;
    /** What there is to say about the taxes. */
    readonly note: C;
    readonly submission: Submission;
  },
) => {
  const { checkout: own } = store;
  const later = renewalsOf(words, store, quote, cart);
  return h.section
    .class("card sum")
    .attr("aria-label", store.cart.sum)
    .children(
      h.div
        .class("stack sum-lines")
        .children(
          h.div
            .class("row-apart")
            .children(
              h.h2(store.cart.sum),
              LinkButton(h, { label: own.toCart, color: "text", href: CustomerRoute.Cart.href() }),
            ),
          Ordered(h, words, quote),
          Additions(h, words, quote),
          Array.isReadonlyArrayNonEmpty(later) &&
            h.p.class("faint small").children(laterOf(store, quote, words.format.list(later))),
          note,
          site.termsUrl !== null &&
            h.div
              .class("stack")
              .children(
                fields.checkbox(Form.at(order, "isAgreed"), { label: own.agree }),
                h.p(h.a.attrs({ href: site.termsUrl, target: "_blank" }).children(frame.terms)),
              ),
        ),
      h.div.class("sum-bar").children(
        // What came of pressing the button says the same as the price, and more.
        submission._tag === "Failed"
          ? Outcome(h, words, submission)
          : Option.getOrNull(Option.map(refusalOf(words, quoted), ({ text }) => Wrong(h, text))),
        Total(h, words, quote, quoted),
        Submit(h, quote.total > 0 ? own.order : own.orderFree, submission),
      ),
    );
};
