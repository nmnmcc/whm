/** Where an order is, what is in it, what there is to know before it is accepted, and what accepting it does. */
import { Array, Option, pipe } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { type Column, List } from "#components/List";
import { Part } from "#components/Record";
import { Several } from "#components/Several";
import { Breaking, Day, Status } from "#components/Show";
import { DomainBadge, OrderBadge, ServiceBadge } from "#components/Status";
import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import { daysUntil } from "#domain/CalendarDate";
import { isBeginning } from "#domain/Job";
import type { Money } from "#domain/Money";
import type { Awaited, Billed, NameInOrder, OrderState, StaffOrderView } from "#domain/Orders";
import type { DomainStatus, ServiceStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";
import { counted } from "#localization/Counted";
import { changeName } from "#localization/Ordered";

import { CustomerLink, InvoiceNumber, OrderLink, type Reader, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { TroubleText } from "../logs/TroubleText.ts";
import { Recurring } from "./Recurring.ts";

export interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
  readonly visit: Reader;
}

/** What the states of orders are called. */
export const stateNames = ({ texts, words }: Omit<Reads, "visit">): Readonly<Record<OrderState, string>> => ({
  ...words.messages.vocabulary.orderStatus,
  failed: texts.sales.services.states.failed,
  unpaid: texts.sales.orders.unpaid,
});

export const StateBadge = <M>(h: Html.H<M>, reads: Omit<Reads, "visit">, state: OrderState) =>
  state === "failed" || state === "unpaid"
    ? Status(h, state === "failed" ? "bad" : "warn", stateNames(reads)[state])
    : OrderBadge(h, reads.words, state);

/** What becomes of something that waits, once the order is accepted. */
interface Coming {
  readonly waitsFor: Awaited;
  /** The server or the registrar that sets it up, or null if staff do. */
  readonly through: string | null;
  /** Whether there is none that could. */
  readonly isStuck: boolean;
}

interface Item {
  readonly id: string;
  readonly name: string;
  /** The name without its domain, which stands below it. */
  readonly title: string;
  readonly href: string | null;
  /** How often it is billed, or for how long it is. */
  readonly cycle: string | null;
  /** What else it is, and what the internet says of its name. */
  readonly about: ReadonlyArray<string>;
  readonly state:
    | { readonly of: "domain"; readonly status: DomainStatus }
    | { readonly of: "service"; readonly status: ServiceStatus }
    | null;
  readonly billed: Billed | null;
  /** Nothing, if it does not wait. */
  readonly coming: Coming | null;
  readonly place: Place | null;
  /** What each further period costs. Nothing, if there is none. */
  readonly recurring: Money | null;
}

/** The server or the registrar where something is, with the page of a server. */
interface Place {
  readonly name: string;
  readonly href: string | null;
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
  const comingOf = (id: string): Coming | null =>
    pipe(
      Array.findFirst(order.waiting.services, (service) => service.id === id),
      Option.map(({ next, panel, server, waitsFor }) => ({
        waitsFor,
        through: (server ?? next)?.name ?? null,
        isStuck: panel !== null && server === null && next === null,
      })),
      Option.orElse(() =>
        pipe(
          Array.findFirst(order.waiting.domains, (domain) => domain.id === id),
          Option.map(({ registrar, waitsFor }) => ({
            waitsFor,
            through: registrar === null ? null : moduleName(registrar, words.naming),
            isStuck: false,
          })),
        ),
      ),
      Option.getOrNull,
    );
  return [
    ...Array.map(order.services, (service) => ({
      id: service.id,
      name: counted(words, serviceTitle(words, texts, service), service.quantity),
      title: counted(words, words.translate(service.product), service.quantity),
      href: serviceAt(service.id),
      cycle: vocabulary.cycle[service.cycle],
      coming: comingOf(service.id),
      place:
        service.server === null
          ? null
          : {
              name: service.server.name,
              href: visit.sees("Server") ? StaffRoute.Server.href({ params: { id: service.server.id } }) : null,
            },
      recurring: service.recurring,
      // An add-on has the domain of its service.
      about:
        service.parentId !== null
          ? [texts.customers.products.addon]
          : service.domain === null
            ? []
            : [format.host(service.domain), ...saidOf(service.domain)],
      state: { of: "service" as const, status: service.status },
      billed: service.billed,
    })),
    ...Array.map(order.domains, (domain) => ({
      id: domain.id,
      name: format.host(domain.name),
      title: format.host(domain.name),
      href: domainAt(domain.id),
      cycle: own.years(format.count(domain.years)),
      coming: comingOf(domain.id),
      place: domain.registrar === null ? null : { name: moduleName(domain.registrar, words.naming), href: null },
      recurring: domain.recurring,
      about: [vocabulary.domainKind[domain.kind], ...saidOf(domain.name)],
      state: { of: "domain" as const, status: domain.status },
      billed: domain.billed,
    })),
    ...Array.map(Array.fromNullishOr(order.change), (change) => ({
      id: change.service.id,
      name: serviceTitle(words, texts, change.service),
      title: serviceTitle(words, texts, change.service),
      href: serviceAt(change.service.id),
      cycle: null,
      coming: null,
      place: null,
      recurring: null,
      about: [changeName(words, change), ...periodOf(change.billed)],
      state: null,
      billed: change.billed,
    })),
    ...Array.map(order.renewedServices, (service) => ({
      id: service.id,
      name: serviceTitle(words, texts, service),
      title: serviceTitle(words, texts, service),
      href: serviceAt(service.id),
      cycle: null,
      coming: null,
      place: null,
      recurring: null,
      about: [own.renewal, format.period(service.period)],
      state: null,
      billed: service.billed,
    })),
    ...Array.map(order.renewals, (domain) => ({
      id: domain.id,
      name: format.host(domain.name),
      title: format.host(domain.name),
      href: domainAt(domain.id),
      cycle: null,
      coming: null,
      place: null,
      recurring: null,
      about: [own.renewal, own.until(format.day(domain.until))],
      state: null,
      billed: domain.billed,
    })),
  ];
};

/** What sets up the things in an order, or where they are. */
const placeName = ({ texts }: Pick<Reads, "texts">, { domains, services }: StaffOrderView) => {
  const { managed, where } = texts.sales.enter.groups;
  return Array.isReadonlyArrayEmpty(domains)
    ? where
    : Array.isReadonlyArrayEmpty(services)
      ? managed
      : texts.sales.order.through;
};

/**
 * Everything in an order. While it waits, with what accepting it does, and then with what became of each thing, why
 * something could not be done, and what comes after the first period.
 */
export const Items = <M>(h: Html.H<M>, reads: Reads, order: StaffOrderView, names: ReadonlyArray<NameInOrder>) => {
  const { texts, words } = reads;
  const { document } = words.messages;
  const { order: own, state } = texts.sales;
  const items = itemsOf(reads, order, names);
  const place = placeName(reads, order);
  const failuresOf = ({ id }: Item) => Array.filter(order.failures, ({ matter }) => matter?.id === id);
  const amount: Column<Item, never> = {
    name: document.total,
    isNumber: true,
    cell: (_, { billed }) => (billed === null ? null : words.format.money(billed.total)),
  };
  const waiting: ReadonlyArray<Column<Item, never>> = [
    {
      name: place,
      cell: (row, { coming }) =>
        coming === null ? null : coming.isStuck ? Status(row, "bad", own.fate.full) : coming.through,
    },
    { name: own.setUp, cell: (_, { coming }) => (coming === null ? null : own.awaited[coming.waitsFor]) },
    { name: own.cycle, cell: (_, { cycle }) => cycle },
    amount,
  ];
  /** A column that is only there if one of the items has something for it. */
  const some = (has: (item: Item) => boolean, column: Column<Item, never>) => (Array.some(items, has) ? [column] : []);
  const accepted: ReadonlyArray<Column<Item, never>> = [
    ...some((item) => item.state !== null, {
      name: state,
      cell: (row, item) =>
        item.state === null
          ? null
          : Array.some(failuresOf(item), ({ task }) => isBeginning(task))
            ? Status(row, "bad", texts.sales.services.states.failed)
            : item.state.of === "service"
              ? ServiceBadge(row, words, item.state.status)
              : DomainBadge(row, words, item.state.status),
    }),
    ...some((item) => item.place !== null, {
      name: place,
      cell: (row, item) =>
        item.place === null || item.place.href === null
          ? (item.place?.name ?? null)
          : row.a.attr("href", item.place.href).children(item.place.name),
    }),
    ...some((item) => Array.isReadonlyArrayNonEmpty(failuresOf(item)), {
      name: words.messages.common.error,
      cell: (row, item) =>
        row.div
          .class("stack stack-s")
          .children(
            ...Array.map(failuresOf(item), ({ id, task, tries, trouble }) =>
              row.div
                .key(id)
                .children(
                  TroubleText(row, { texts, words }, trouble, task),
                  row.div.class("faint small").children(own.attempts(words.format.count(tries))),
                ),
            ),
          ),
    }),
    Array.some(items, ({ recurring }) => recurring !== null)
      ? {
          name: own.renewal,
          isNumber: true,
          cell: (row, { cycle, recurring }) =>
            recurring === null || cycle === null ? null : Recurring(row, words, recurring, cycle),
        }
      : amount,
  ];
  return Part(
    h,
    { title: own.items },
    Several(
      h,
      words,
      { rows: items, name: ({ name }) => name, actions: false },
      List(h, words, {
        label: own.items,
        rows: items,
        name: ({ name }) => name,
        title: ({ title }) => title,
        href: ({ href }) => href,
        first: { name: own.item },
        about: (row, { about }) => [
          row.div.class("faint small").children(...Array.map(about, (line) => row.div.key(line).children(line))),
        ],
        columns: order.status === "pending" ? waiting : accepted,
      }),
    ),
  );
};

/** What there is to know before the order is accepted. What nothing is known of is there too. */
export const Checks = <M>(h: Html.H<M>, { texts, visit, words }: Reads, { checks }: Pick<StaffOrderView, "checks">) => {
  const { checks: own } = texts.sales.order;
  const { format } = words;
  const { account, country, earlier, email, failedPayments, frauds, owed, sameAddress } = checks;
  const nothing = h.span.class("faint").children("–");
  const found = (isFound: boolean) => (isFound ? Status(h, "bad", own.found) : Status(h, "good", own.none));
  const lines = <C extends View.Children<M>[number]>(all: ReadonlyArray<readonly [key: string, line: C]>) =>
    Array.isReadonlyArrayEmpty(all)
      ? format.number(0)
      : h.div.children(...Array.map(all, ([key, line]) => h.div.key(key).children(line)));

  const places = Array.filter(
    [
      country.customer !== null && own.customer(format.country(country.customer)),
      country.card !== null && own.card(format.country(country.card)),
    ],
    (place) => place !== false,
  );
  const same = sameAddress ?? { customers: [], orders: [] };
  const from = [
    ...Array.map(
      same.orders,
      ({ customer, ...order }) =>
        [
          order.id,
          h.span.class("row").children(OrderLink(h, visit, order), CustomerLink(h, words, visit, customer)),
        ] as const,
    ),
    ...Array.map(same.customers, (customer) => [customer.id, CustomerLink(h, words, visit, customer)] as const),
  ];
  const dueFirst = Array.head(owed);
  const openedOn = format.dayOf(account.openedAt);

  return Part(
    h,
    { title: own.title },
    Rows(h, words, {
      key: ({ name }) => name,
      rows: Array.make(
        {
          name: own.country,
          value: Array.isReadonlyArrayEmpty(places) ? nothing : Array.join(places, " · "),
          result:
            country.customer === null || country.card === null
              ? nothing
              : country.customer === country.card
                ? Status(h, "good", own.matches)
                : Status(h, "bad", own.differs),
        },
        {
          name: own.email,
          value:
            email === null
              ? nothing
              : h.div.children(
                  Breaking(h, email.address),
                  email.freeAt !== null && h.div.class("faint small").children(own.freeMailbox(email.freeAt)),
                ),
          result:
            email === null
              ? nothing
              : email.isConfirmed
                ? Status(h, "good", own.confirmed)
                : Status(h, "warn", own.unconfirmed),
        },
        {
          name: own.account,
          value: h.div.children(
            Day(h, words, openedOn),
            openedOn < words.today && [" · ", format.days(daysUntil(openedOn, words.today))],
          ),
          result: account.isNew ? Status(h, "warn", own.isNew) : nothing,
        },
        {
          name: own.earlier,
          value: format.number(earlier.count),
          result: earlier.refunded === 0 ? nothing : Status(h, "warn", own.refunded(format.count(earlier.refunded))),
        },
        { name: own.failedPayments, value: format.number(failedPayments), result: found(failedPayments > 0) },
        {
          name: own.sameAddress,
          value: sameAddress === null ? nothing : lines(from),
          result: sameAddress === null ? nothing : found(Array.isReadonlyArrayNonEmpty(from)),
        },
        {
          name: own.frauds,
          value: lines(Array.map(frauds, (order) => [order.id, OrderLink(h, visit, order)] as const)),
          result: found(Array.isReadonlyArrayNonEmpty(frauds)),
        },
        {
          name: own.owed,
          value: lines(
            Array.map(
              owed,
              ({ balance, invoice }) =>
                [
                  invoice.id,
                  h.span.class("row").children(InvoiceNumber(h, words, visit, invoice), h.span(format.money(balance))),
                ] as const,
            ),
          ),
          result: Option.match(dueFirst, {
            onNone: () => found(false),
            onSome: ({ dueOn }) =>
              dueOn < words.today
                ? Status(h, "bad", texts.billing.invoices.late(format.count(daysUntil(dueOn, words.today))))
                : Status(h, "warn", own.dueOn(format.day(dueOn))),
          }),
        },
      ),
      columns: [
        { name: own.check, cell: ({ name }) => name },
        { name: own.value, cell: ({ value }) => value },
        { name: own.result, isNumber: true, cell: ({ result }) => result },
      ],
    }),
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
  const through = moduleName(registrar, words.naming);
  return domain.kind === "register" ? fate.registers(through) : fate.transfers(through);
};
