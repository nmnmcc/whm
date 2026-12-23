/** The form in which something is paid for before it is invoiced: for how long, by what, and what follows from that. */
import { Array, Option, pipe, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { BareSelect, SelectField } from "#components/Control";
import { wayBack } from "#components/Doubt";
import { Effects } from "#components/Effects";
import type { Failure } from "#components/Failure";
import { Loaded } from "#components/Loaded";
import { RadioRows } from "#components/RadioRows";
import { Wrong } from "#components/Submission";
import { Table } from "#components/Table";
import { told } from "#components/Toasts";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { monthsOf } from "#domain/Cycle";
import type { Renewable } from "#domain/Domains";
import { PayMethodId } from "#domain/Ids";
import type { Money } from "#domain/Money";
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
import { kindOf, nameOf } from "./Name.ts";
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

/** For how long one of them can be renewed, and what is ordered then. */
interface Term {
  readonly value: string;
  readonly label: string;
  readonly until: CalendarDate.CalendarDate;
  readonly price: Money;
  readonly order: Pick<RenewalOrder, "renewals" | "renewedServices">;
}

const domainTerms = ({ format }: Wording, { id: domainId, nextDue, offers }: Renewable): ReadonlyArray<Term> =>
  Array.map(offers, ({ price, years }) => ({
    value: `${years}`,
    label: format.months(years * 12),
    until: CalendarDate.addYears(nextDue, years),
    price,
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
          price: { ...together[0].price, amount: Amount.sumAll(Array.map(together, ({ price }) => price.amount)) },
          order: { renewals: [], renewedServices: Array.map(together, ({ service }) => service.id) },
        },
      ]
    : [];
};

/** One of them with the ways in which it can be renewed today, of which there may be none. */
interface Offered {
  readonly entry: OutlookEntry;
  readonly terms: ReadonlyArray<Term>;
  /** The one that was chosen, or else the one that it has had until now. */
  readonly term: Term | null;
  /** What is in each price because the domain has expired. */
  readonly fee: Money | null;
}

type Entries = Array.NonEmptyReadonlyArray<OutlookEntry>;

const domainsIn = Array.flatMap(({ what }: OutlookEntry) => (what._tag === "Domain" ? [what.id] : []));
const servicesIn = Array.flatMap(({ what }: OutlookEntry) => (what._tag === "Service" ? [what.id] : []));

/** What the server offers for them. */
interface Terms {
  readonly domains: ReadonlyArray<Renewable>;
  readonly services: ReadonlyArray<RenewalOffer>;
}

/** The server is not asked about that of which there is none. */
const termsFor = (
  entries: Entries,
  {
    domains,
    services,
  }: {
    readonly domains: AsyncResult.AsyncResult<{ readonly entries: ReadonlyArray<Renewable> }, Failure>;
    readonly services: AsyncResult.AsyncResult<ReadonlyArray<RenewalOffer>, Failure>;
  },
): AsyncResult.AsyncResult<Terms, Failure> =>
  AsyncResult.all({
    domains: Array.isReadonlyArrayEmpty(domainsIn(entries))
      ? AsyncResult.success<ReadonlyArray<Renewable>, Failure>([])
      : AsyncResult.map(domains, (found) => found.entries),
    services: Array.isReadonlyArrayEmpty(servicesIn(entries))
      ? AsyncResult.success<ReadonlyArray<RenewalOffer>, Failure>([])
      : services,
  });

const offeredIn = (
  words: Wording,
  entries: Entries,
  chosen: Readonly<Record<string, string>>,
  { domains, services }: Terms,
) =>
  Array.map(entries, (entry): Offered => {
    const { what } = entry;
    const domain = Array.findFirst(domains, ({ id }) => id === what.id);
    const terms =
      what._tag === "Service"
        ? serviceTerms(words, what, services)
        : Option.match(domain, { onNone: () => [], onSome: (found) => domainTerms(words, found) });
    const wanted = chosen[what.id] ?? (what._tag === "Domain" ? `${what.years}` : what.cycle);
    return {
      entry,
      terms,
      term: pipe(
        Array.findFirst(terms, ({ value }) => value === wanted),
        Option.orElse(() => Array.head(terms)),
        Option.getOrNull,
      ),
      fee: pipe(
        domain,
        Option.map(Struct.get("fee")),
        Option.filter(({ amount }) => amount > 0),
        Option.getOrNull,
      ),
    };
  });

/** What is ordered of all that can be renewed, if anything can. */
const orderOf = (offered: ReadonlyArray<Offered>): Option.Option<Term["order"]> =>
  pipe(
    Array.flatMap(offered, ({ term }) => (term === null ? [] : [term.order])),
    Option.liftPredicate(Array.isReadonlyArrayNonEmpty),
    Option.map((orders) => ({
      renewals: Array.flatMap(orders, Struct.get("renewals")),
      renewedServices: Array.flatMap(orders, Struct.get("renewedServices")),
    })),
  );

/** Not with a method that is kept, but in whatever way its invoice offers. */
const otherWay = "other";
const Way = Schema.Union([PayMethodId, Schema.Literal(otherWay)]);

const Message = UiSchema.TaggedEnum({
  ChoseTerm: { id: Schema.String, term: Schema.String },
  ChoseWay: { way: Way },
  /** With the names of what was ordered. */
  Renewed: { renewed: Renewed, names: Schema.Array(Schema.String) },
});

const { Invoice, Order, Renewals } = Router.navigable(CustomerRoute);

export const Renew = Html.component({
  name: "Renew",
  props: Schema.Struct({ entries: Schema.NonEmptyArray(OutlookEntry) }),
  model: Schema.Struct({
    /** The terms that were chosen, by the ID of what is renewed. The usual one stands for any other. */
    chosen: Schema.Record(Schema.String, Schema.String),
    /** Nothing was chosen as long as it is null, and then the usual one stands there. */
    way: Schema.NullOr(Way),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    domains: {
      query: DomainTerms,
      args: ({ props: { entries } }) => {
        const domains = domainsIn(entries);
        return Array.isReadonlyArrayEmpty(domains) ? undefined : { query: { domains } };
      },
    },
    services: {
      query: ServiceTerms,
      args: ({ props: { entries } }) => {
        const services = servicesIn(entries);
        return Array.isReadonlyArrayEmpty(services) ? undefined : { query: { services } };
      },
    },
    methods: {
      query: ListMethods,
      args: ({ reads: { visit } }) => (visit.session !== null && mayAccess(visit.session, "billing") ? {} : undefined),
    },
    quote: {
      query: QuoteCart,
      args: ({ model: { chosen }, props: { entries }, queries: asked, reads: { visit, words } }) =>
        pipe(
          AsyncResult.value(termsFor(entries, asked)),
          Option.flatMap((terms) => orderOf(offeredIn(words, entries, chosen, terms))),
          Option.map((order) => ({
            query: lookOf(visit.reading),
            payload: { products: [], domains: [], promotion: null, ...order },
          })),
          Option.getOrUndefined,
        ),
    },
  },
})
  .make({
    init: () => ({ chosen: {}, way: null }),
    update: {
      ChoseTerm: ($, { id, term }) => $.evolve({ chosen: Record.set(id, term) }),
      ChoseWay: ($, { way }) => $.evolve({ way: () => way }),
      Renewed: ($, { names, renewed: { payment, placed } }) => {
        const { texts, visit, words } = $.reads;
        const { id } = placed.invoice;
        if (payment === "paid") {
          return $.run(Renewals.push().pipe(Command.asNoop)).send(
            ToastProvider,
            told(texts.renewals.form.renewed(words.format.list(names))),
          );
        }
        // Whoever may order but not pay sees no invoice.
        return visit.session !== null && mayAccess(visit.session, "billing")
          ? $.run(Invoice.push({ params: { id }, search: payment === "none" ? {} : { payment } }).pipe(Command.asNoop))
          : $.run(Order.push({ params: { id: placed.id } }).pipe(Command.asNoop));
      },
    },
    view: (h, { chosen, way }) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, document } = words.messages;
      const { form: own, product } = texts.renewals;
      const { renewals } = texts.domains;
      const { entries } = h.props;
      const { session } = visit;
      const { methods, quote } = h.queries;
      const usable = Array.filter(
        Option.getOrElse(AsyncResult.value(methods), () => []),
        ({ isUsable }) => isUsable,
      );
      const usual = Array.head(entries).pipe(Option.map(({ method }) => method?.id));
      const method = pipe(
        way === null
          ? pipe(
              Array.findFirst(usable, ({ id }) => Option.contains(usual, id)),
              Option.orElse(() => Array.findFirst(usable, ({ isDefault }) => isDefault)),
            )
          : Array.findFirst(usable, ({ id }) => id === way),
        Option.getOrNull,
      );
      const withFee = ({ fee }: Offered) =>
        fee !== null && h.div.class("small faint").children(renewals.withFee(format.money(fee)));

      /** The terms of a single thing are compared with each other. */
      const Terms = ({ entry: { what } }: Offered, term: Term, terms: Array.NonEmptyReadonlyArray<Term>) =>
        RadioRows(h, words, {
          label: renewals.term,
          name: h.id("term"),
          rows: terms,
          value: term.value,
          onPick: (value) => Message.ChoseTerm({ id: what.id, term: value }),
          columns: [
            { name: own.until, cell: ({ until }) => format.day(until) },
            { name: document.amount, cell: ({ price }) => format.money(price), isNumber: true },
          ],
        });

      /** Several have a row each, also those that cannot be renewed today. */
      const All = (offered: Array.NonEmptyReadonlyArray<Offered>) =>
        Table(h, words, {
          rows: offered,
          key: ({ entry: { what } }) => what.id,
          columns: [
            {
              name: product,
              cell: ({ entry: { what } }) =>
                h.div(nameOf(words, what), h.div.class("small faint").children(kindOf(words, texts, what))),
            },
            {
              name: renewals.term,
              cell: ({ entry: { invoice, what }, term, terms }) =>
                term === null
                  ? invoice === null
                    ? own.tooEarly
                    : h.a
                        .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                        .children(own.invoiced)
                  : terms.length === 1
                    ? term.label
                    : BareSelect(h, {
                        id: h.id(what.id),
                        name: what.id,
                        label: common.about(renewals.term, nameOf(words, what)),
                        options: terms,
                        value: term.value,
                        isRequired: true,
                        onPick: (value) => Message.ChoseTerm({ id: what.id, term: value }),
                      }),
            },
            { name: own.until, cell: ({ term }) => term !== null && format.day(term.until) },
            {
              name: document.amount,
              isNumber: true,
              cell: (offer) => offer.term !== null && h.div(format.money(offer.term.price), withFee(offer)),
            },
          ],
        });

      const paying = (order: Term["order"], names: ReadonlyArray<string>) => {
        const total = Option.map(AsyncResult.value(quote), (found) => ({
          amount: found.total,
          currency: found.currency,
        }));
        const written = Option.match(total, { onNone: () => "", onSome: format.money });
        const label = Option.isSome(total) ? texts.billing.invoice.payAmount(written) : texts.billing.invoices.pay;
        return [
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
                  subject: { order: { ...order, total: total.value.amount }, method: method?.id ?? null },
                  label,
                  look: "main",
                },
                onEmit: { Done: ({ result }) => Message.Renewed({ renewed: result, names }) },
              }),
            LinkButton(h, { label: wayBack(common, label), href: CustomerRoute.Renewals.href() }),
          ),
        ] as const;
      };

      return Loaded(h, words, termsFor(entries, h.queries), (terms) => {
        const offered = offeredIn(words, entries, chosen, terms);
        const [first, ...others] = offered;
        const isAlone = Array.isReadonlyArrayEmpty(others);
        const names = Array.flatMap(offered, ({ entry, term }) => (term === null ? [] : [nameOf(words, entry.what)]));
        return h.div
          .class("stack")
          .children(
            isAlone && first.term !== null && Array.isReadonlyArrayNonEmpty(first.terms)
              ? Terms(first, first.term, first.terms)
              : All(offered),
            isAlone && withFee(first),
            isAlone && session !== null && AutoRenewal(h, words, texts, session, first.entry, false),
            ...Option.match(orderOf(offered), { onNone: () => [], onSome: (order) => paying(order, names) }),
          );
      });
    },
  })
  .pipe(Component.provide([DomainTerms.layer, ServiceTerms.layer, ListMethods.layer, QuoteCart.layer, RenewNow.layer]));
