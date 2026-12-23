/** The form in which something is paid for before it is invoiced: for how long, by what, and what follows from that. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { SelectField } from "#components/Control";
import { wayBack } from "#components/Doubt";
import { Effects } from "#components/Effects";
import type { Failure } from "#components/Failure";
import { Loaded } from "#components/Loaded";
import { RadioRows } from "#components/RadioRows";
import { Wrong } from "#components/Submission";
import { told } from "#components/Toasts";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { monthsOf } from "#domain/Cycle";
import type { Renewable } from "#domain/Domains";
import { PayMethodId } from "#domain/Ids";
import { RenewalOrder } from "#domain/Orders";
import { OutlookEntry, type RenewalOffer, type Renewing } from "#domain/Renewals";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { methodName } from "../billing/Charged.ts";
import { lookOf, QuoteCart } from "../store/Queries.ts";
import { Additions, refusalOf } from "../store/Quoted.ts";
import { AutoRenewal } from "./AutoRenewal.ts";
import { nameOf } from "./Name.ts";
import { Renewed, RenewNow } from "./RenewNow.ts";

class DomainTerms extends UiHttpApi.QueryService<DomainTerms>()("customer/renewals/DomainTerms", {
  ...queries,
  group: "domains",
  endpoint: "renewals",
}) {}
class ServiceTerms extends UiHttpApi.QueryService<ServiceTerms>()("customer/renewals/ServiceTerms", {
  ...queries,
  group: "services",
  endpoint: "renewals",
}) {}
class ListMethods extends UiHttpApi.QueryService<ListMethods>()("customer/renewals/ListMethods", {
  ...queries,
  group: "billing",
  endpoint: "payMethods",
}) {}

const PayButton = Action.make(
  "RenewButton",
  Schema.Struct({ order: Schema.toType(RenewalOrder), method: Schema.NullOr(PayMethodId) }),
  { command: RenewNow, args: (chosen) => chosen },
);

/** For how long it can be renewed, and what is ordered then. */
interface Term {
  readonly value: string;
  readonly label: string;
  readonly until: CalendarDate.CalendarDate;
  readonly price: string;
  readonly order: Pick<RenewalOrder, "renewals" | "renewedServices">;
}

const domainTerms = ({ format }: Wording, { id: domainId, nextDue, offers }: Renewable): ReadonlyArray<Term> =>
  Array.map(offers, ({ price, years }) => ({
    value: `${years}`,
    label: format.months(years * 12),
    until: CalendarDate.addYears(nextDue, years),
    price: format.money(price),
    order: { renewals: [{ domainId, years }], renewedServices: [] },
  }));

const serviceTerms = (
  { format }: Wording,
  what: Extract<Renewing, { readonly _tag: "Service" }>,
  offers: ReadonlyArray<RenewalOffer>,
): ReadonlyArray<Term> => {
  const together = Array.filter(
    offers,
    ({ service }) => service.id === what.id || Array.some(what.addons, ({ id }) => id === service.id),
  );
  return Array.isReadonlyArrayNonEmpty(together)
    ? [
        {
          value: what.cycle,
          label: format.months(monthsOf(what.cycle)),
          until: together[0].period.end,
          price: format.money({
            ...together[0].price,
            amount: Amount.sumAll(Array.map(together, ({ price }) => price.amount)),
          }),
          order: { renewals: [], renewedServices: Array.map(together, ({ service }) => service.id) },
        },
      ]
    : [];
};

/** Only one of both was asked for. */
const termsIn = (
  words: Wording,
  what: Renewing,
  domain: AsyncResult.AsyncResult<{ readonly entries: ReadonlyArray<Renewable> }, Failure>,
  service: AsyncResult.AsyncResult<ReadonlyArray<RenewalOffer>, Failure>,
): AsyncResult.AsyncResult<ReadonlyArray<Term>, Failure> =>
  what._tag === "Domain"
    ? AsyncResult.map(domain, ({ entries }) => Array.flatMap(entries, (entry) => domainTerms(words, entry)))
    : AsyncResult.map(service, (offers) => serviceTerms(words, what, offers));

/** The one that was chosen, or else the one that it has had until now. */
const chosenOf = (terms: ReadonlyArray<Term>, chosen: string | null, what: Renewing): Option.Option<Term> => {
  const wanted = chosen ?? (what._tag === "Domain" ? `${what.years}` : what.cycle);
  return pipe(
    Array.findFirst(terms, ({ value }) => value === wanted),
    Option.orElse(() => Array.head(terms)),
  );
};

/** Not with a method that is kept, but in whatever way its invoice offers. */
const otherWay = "other";
const Way = Schema.Union([PayMethodId, Schema.Literal(otherWay)]);

const Message = UiSchema.TaggedEnum({
  ChoseTerm: { term: Schema.String },
  ChoseWay: { way: Way },
  Renewed: { renewed: Renewed },
});

const { Invoice, Order, Renewals } = Router.navigable(CustomerRoute);

export const Renew = Html.component({
  name: "Renew",
  props: Schema.Struct({ entry: OutlookEntry }),
  /** Nothing was chosen as long as it is null, and then the usual stands there. */
  model: Schema.Struct({ term: Schema.NullOr(Schema.String), way: Schema.NullOr(Way) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    domain: {
      query: DomainTerms,
      args: ({ props: { entry } }) => (entry.what._tag === "Domain" ? { query: { id: entry.what.id } } : undefined),
    },
    service: {
      query: ServiceTerms,
      args: ({ props: { entry } }) =>
        entry.what._tag === "Service" ? { query: { service: entry.what.id } } : undefined,
    },
    methods: {
      query: ListMethods,
      args: ({ reads: { visit } }) => (visit.session !== null && mayAccess(visit.session, "billing") ? {} : undefined),
    },
    quote: {
      query: QuoteCart,
      args: ({ model, props: { entry }, queries: { domain, service }, reads: { visit, words } }) =>
        pipe(
          termsIn(words, entry.what, domain, service),
          AsyncResult.value,
          Option.flatMap((terms) => chosenOf(terms, model.term, entry.what)),
          Option.map(({ order }) => ({
            query: lookOf(visit.reading),
            payload: { products: [], domains: [], promotion: null, ...order },
          })),
          Option.getOrUndefined,
        ),
    },
  },
})
  .make({
    init: () => ({ term: null, way: null }),
    update: {
      ChoseTerm: ($, { term }) => ({ ...$.model, term }),
      ChoseWay: ($, { way }) => ({ ...$.model, way }),
      Renewed: ($, { renewed: { payment, placed } }) => {
        const { visit, words } = $.reads;
        const { id } = placed.invoice;
        if (payment === "paid") {
          return $.run(Renewals.push().pipe(Command.asNoop)).send(
            ToastProvider,
            told($.reads.texts.renewals.form.renewed(nameOf(words, $.props.entry.what))),
          );
        }
        // Whoever may order but not pay sees no invoice.
        return visit.session !== null && mayAccess(visit.session, "billing")
          ? $.run(Invoice.push({ params: { id }, search: payment === "none" ? {} : { payment } }).pipe(Command.asNoop))
          : $.run(Order.push({ params: { id: placed.id } }).pipe(Command.asNoop));
      },
    },
    view: (h, { term, way }) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, document } = words.messages;
      const { form: own } = texts.renewals;
      const { entry } = h.props;
      const { session } = visit;
      const { domain, methods, quote, service } = h.queries;
      const usable = Array.filter(
        Option.getOrElse(AsyncResult.value(methods), () => []),
        ({ isUsable }) => isUsable,
      );
      const method = pipe(
        way === null
          ? pipe(
              Array.findFirst(usable, ({ id }) => id === entry.method?.id),
              Option.orElse(() => Array.findFirst(usable, ({ isDefault }) => isDefault)),
            )
          : Array.findFirst(usable, ({ id }) => id === way),
        Option.getOrNull,
      );
      const fee = Option.flatMap(AsyncResult.value(domain), ({ entries }) => Array.head(entries));

      return Loaded(h, words, termsIn(words, entry.what, domain, service), (terms) => {
        const chosen = Option.getOrNull(chosenOf(terms, term, entry.what));
        if (chosen === null || !Array.isReadonlyArrayNonEmpty(terms)) {
          return h.p(texts.renewals.form.tooEarly);
        }
        const total = Option.map(AsyncResult.value(quote), (found) => ({
          amount: found.total,
          currency: found.currency,
        }));
        const written = Option.match(total, { onNone: () => "", onSome: format.money });
        const label = Option.isSome(total) ? texts.billing.invoice.payAmount(written) : texts.billing.invoices.pay;
        return h.div.class("stack").children(
          RadioRows(h, words, {
            label: texts.domains.renewals.term,
            name: h.id("term"),
            rows: terms,
            value: chosen.value,
            onPick: (value) => Message.ChoseTerm({ term: value }),
            columns: [
              { name: own.until, cell: ({ until }) => format.day(until) },
              { name: document.amount, cell: ({ price }) => price, isNumber: true },
            ],
          }),
          Option.isSome(fee) &&
            fee.value.fee.amount > 0 &&
            h.p.class("small faint").children(texts.domains.renewals.withFee(format.money(fee.value.fee))),
          session !== null && AutoRenewal(h, words, texts, session, entry, false),
          Array.isReadonlyArrayNonEmpty(usable) &&
            SelectField(h, words, {
              id: h.id("way"),
              name: "way",
              label: common.payMethods.method,
              options: [
                ...Array.map(usable, (each) => ({ value: each.id, label: methodName(each) })),
                { value: otherWay, label: own.otherWay },
              ],
              value: method?.id ?? otherWay,
              isRequired: true,
              onPick: (picked) => Message.ChoseWay({ way: picked }),
            }),
          Option.match(AsyncResult.value(quote), {
            onNone: () => null,
            onSome: (found) => Additions(h, words, found),
          }),
          Effects(h, words, [
            method === null
              ? { icon: "invoice", name: own.invoice, end: written }
              : { icon: "payment", name: methodName(method), end: written },
            // One that is paid is always sent. Whether one that is not is sent is for the operator to say.
            ...(method === null || session === null
              ? []
              : [{ icon: "mail" as const, name: own.invoice, end: session.email }]),
          ]),
          Option.match(refusalOf(words, quote), { onNone: () => null, onSome: ({ text }) => Wrong(h, text) }),
          h.div.class("finish").children(
            Option.isSome(total) &&
              PayButton(h, {
                props: {
                  subject: { order: { ...chosen.order, total: total.value.amount }, method: method?.id ?? null },
                  label,
                  look: "main",
                },
                onEmit: { Done: ({ result }) => Message.Renewed({ renewed: result }) },
              }),
            LinkButton(h, { label: wayBack(common, label), href: CustomerRoute.Renewals.href() }),
          ),
        );
      });
    },
  })
  .pipe(Component.provide([DomainTerms.layer, ServiceTerms.layer, ListMethods.layer, QuoteCart.layer, RenewNow.layer]));
