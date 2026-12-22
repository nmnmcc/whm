/** What is in an order, what is worth a look before it is accepted, and what accepting it does. */
import { Array, pipe } from "effect";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Badge } from "#components/Show";
import { DomainBadge, ServiceBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { Money } from "#domain/Money";
import { type Billed, type NameInOrder, Signal, type StaffOrderView } from "#domain/Orders";
import type { DomainStatus, ServiceStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { CustomerLink, OrderLink, type Reader, serviceTitle } from "../../Links.ts";
import { List } from "../../List.ts";
import { StaffRoute } from "../../routes.ts";
import { Several } from "../../Several.ts";

export interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
  readonly visit: Reader;
}

interface Item {
  readonly id: string;
  readonly name: string;
  readonly href: string | null;
  /** What it is, for how long, and what the internet says of its name. */
  readonly about: ReadonlyArray<string>;
  readonly state:
    | { readonly of: "domain"; readonly status: DomainStatus }
    | { readonly of: "service"; readonly status: ServiceStatus }
    | null;
  readonly quantity: number;
  readonly billed: Billed | null;
}

const itemsOf = (
  { texts, visit, words }: Reads,
  order: StaffOrderView,
  names: ReadonlyArray<NameInOrder>,
): ReadonlyArray<Item> => {
  const { format } = words;
  const { vocabulary } = words.messages;
  const own = texts.sales.order;
  const periodOf = (billed: Billed | null) =>
    billed === null || billed.period === null ? [] : [format.period(billed.period)];
  const serviceAt = (id: (typeof order.services)[number]["id"]) =>
    visit.sees("Service") ? StaffRoute.Service.href({ params: { id } }) : null;
  const domainAt = (id: (typeof order.domains)[number]["id"]) =>
    visit.sees("Domain") ? StaffRoute.Domain.href({ params: { id } }) : null;
  const saidOf = (name: NameInOrder["name"]) =>
    pipe(
      names,
      Array.filter((known) => known.name === name),
      Array.flatMap(({ leading, registry }) => [
        ...(registry === null ? [] : [own.registry[registry]]),
        own.leading[leading],
      ]),
    );
  return [
    ...Array.map(order.services, (service) => ({
      id: service.id,
      name: serviceTitle(words, texts, service),
      href: serviceAt(service.id),
      about: [
        vocabulary.cycle[service.cycle],
        ...periodOf(service.billed),
        // An add-on has the domain of its service.
        ...(service.domain === null || service.parentId !== null ? [] : saidOf(service.domain)),
      ],
      state: { of: "service" as const, status: service.status },
      quantity: service.quantity,
      billed: service.billed,
    })),
    ...Array.map(order.domains, (domain) => ({
      id: domain.id,
      name: format.host(domain.name),
      href: domainAt(domain.id),
      about: [vocabulary.domainKind[domain.kind], own.years(format.count(domain.years)), ...saidOf(domain.name)],
      state: { of: "domain" as const, status: domain.status },
      quantity: 1,
      billed: domain.billed,
    })),
    ...Array.map(order.renewedServices, (service) => ({
      id: service.id,
      name: serviceTitle(words, texts, service),
      href: serviceAt(service.id),
      about: [own.renewal, format.period(service.period)],
      state: null,
      quantity: 1,
      billed: service.billed,
    })),
    ...Array.map(order.renewals, (domain) => ({
      id: domain.id,
      name: format.host(domain.name),
      href: domainAt(domain.id),
      about: [own.renewal, own.until(format.day(domain.until))],
      state: null,
      quantity: 1,
      billed: domain.billed,
    })),
  ];
};

/** Everything in an order, with the figures of its invoice. */
export const Items = <M>(h: Html.H<M>, reads: Reads, order: StaffOrderView, names: ReadonlyArray<NameInOrder>) => {
  const { texts, words } = reads;
  const { document } = words.messages;
  const { order: own, price, state } = texts.sales;
  const items = itemsOf(reads, order, names);
  const figure = (name: string, of: (billed: Billed) => Money) => ({
    name,
    isNumber: true,
    needsName: true,
    cell: (_: unknown, { billed }: Item) => (billed === null ? null : words.format.money(of(billed))),
  });
  return Part(
    h,
    { title: own.items },
    Several(
      h,
      words,
      texts,
      { rows: items, name: ({ name }) => name, actions: false },
      List(h, words, texts, {
        label: own.items,
        rows: items,
        name: ({ name }) => name,
        href: ({ href }) => href,
        first: { name: own.item },
        about: (row, { about }) => [
          row.div.class("faint small").children(...Array.map(about, (line) => row.div.key(line).children(line))),
        ],
        columns: [
          {
            name: state,
            isBeside: true,
            cell: (row, item) =>
              item.state === null
                ? null
                : item.state.of === "service"
                  ? ServiceBadge(row, words, item.state.status)
                  : DomainBadge(row, words, item.state.status),
          },
          {
            name: document.quantity,
            isNumber: true,
            needsName: true,
            cell: (_, { quantity }) => words.format.number(quantity),
          },
          figure(price, (billed) => billed.price),
          {
            ...figure(document.discount, (billed) => billed.discount),
            // Most things have none, and a zero in each line would only be in the way.
            cell: (_, { billed }) =>
              billed === null || billed.discount.amount === 0 ? null : words.format.money(billed.discount),
          },
          figure(own.tax, (billed) => billed.tax),
          figure(document.total, (billed) => billed.total),
        ],
      }),
    ),
  );
};

/** What is worth a look before the order is accepted. */
export const Signals = <M>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  { signals }: Pick<StaffOrderView, "signals">,
) => {
  const { signals: own } = texts.sales.order;
  const said = (text: string) => Badge(h, "warn", text);
  const line = (signal: Signal) =>
    Signal.match(signal, {
      FirstOrder: () => [said(own.FirstOrder)],
      NewAccount: () => [said(own.NewAccount)],
      FreeMailbox: ({ domain }) => [said(own.FreeMailbox(domain))],
      SameAddress: ({ customers, orders }) => [
        said(own.SameAddress),
        ...Array.map(orders, ({ customer, ...order }) =>
          h.span
            .key(order.id)
            .class("row")
            .children(OrderLink(h, visit, order), CustomerLink(h, words, visit, customer)),
        ),
        ...Array.map(customers, (customer) =>
          h.span.key(customer.id).children(CustomerLink(h, words, visit, customer)),
        ),
      ],
      EarlierFraud: ({ orders }) => [
        said(own.EarlierFraud),
        ...Array.map(orders, (order) => h.span.key(order.id).children(OrderLink(h, visit, order))),
      ],
      FailedPayments: ({ count }) => [said(own.FailedPayments(words.format.count(count)))],
      OtherCountry: ({ card, customer }) => [
        said(own.OtherCountry({ card: words.format.country(card), customer: words.format.country(customer) })),
      ],
    });
  return Part(
    h,
    { title: own.title },
    Array.isReadonlyArrayEmpty(signals)
      ? h.p.class("faint").children(own.none)
      : h.ul
          .class("signals")
          .children(...Array.map(signals, (signal) => h.li.key(signal._tag).children(...line(signal)))),
  );
};

type Waiting = StaffOrderView["waiting"];

/** What happens to a service once the order is accepted, in one sentence. */
export const serviceFate = (
  { texts }: Pick<Reads, "texts">,
  service: Waiting["services"][number],
  {
    email,
    isSetUp,
    server,
  }: {
    readonly isSetUp: boolean;
    /** Where the welcome mail goes, or null if none is sent. */
    readonly email: string | null;
    /** The name of the server that it goes to. */
    readonly server: string | null;
  },
): string => {
  const { fate } = texts.sales.order;
  if (!isSetUp) return service.waitsFor === "payment" ? fate.awaitsPayment : fate.awaitsStaff;
  if (service.panel === null) return fate.activates(email);
  return server === null ? fate.full : fate.creates({ email, server });
};

/** The same for a domain. */
export const domainFate = (
  { texts, words }: Omit<Reads, "visit">,
  domain: Waiting["domains"][number],
  { isOrdered, registrar }: { readonly isOrdered: boolean; readonly registrar: typeof domain.registrar },
): string => {
  const { fate } = texts.sales.order;
  if (!isOrdered) return domain.waitsFor === "payment" ? fate.awaitsPayment : fate.awaitsStaff;
  if (registrar === null) return fate.byHand;
  const through = moduleName(registrar, words.messages);
  return domain.kind === "register" ? fate.registers(through) : fate.transfers(through);
};

/** What accepting the order does, if nobody chooses anything else. */
export const Fates = <M>(h: Html.H<M>, reads: Reads, { email, waiting }: StaffOrderView) => {
  const { texts, words } = reads;
  const own = texts.sales.order;
  const lines = [
    ...Array.map(waiting.services, (service) => ({
      id: service.id,
      name: serviceTitle(words, texts, service),
      fate: serviceFate(reads, service, {
        isSetUp: service.waitsFor === "acceptance",
        email,
        server: (service.server ?? service.next)?.name ?? null,
      }),
    })),
    ...Array.map(waiting.domains, (domain) => ({
      id: domain.id,
      name: words.format.host(domain.name),
      fate: domainFate(reads, domain, { isOrdered: domain.waitsFor === "acceptance", registrar: domain.registrar }),
    })),
  ];
  return (
    Array.isReadonlyArrayNonEmpty(lines) &&
    Part(
      h,
      { title: own.fate.title },
      h.ul
        .class("signals")
        .children(...Array.map(lines, ({ fate, id, name }) => h.li.key(id).children(h.strong(name), h.span(fate)))),
    )
  );
};
