/** What the pages of price changes have in common: what a change is for, what it would do, and the last look at that before it is planned. */
import { Array, Number, Option, pipe, Schema, Struct } from "effect";
import { UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Dialog } from "#components/Dialog";
import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import { Figures, Part } from "#components/Record";
import { Day, Facts, type Mood, Status } from "#components/Show";
import { type Column, Table } from "#components/Table";
import { Timeline } from "#components/Timeline";
import { type Wording, Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import { Recurring, monthsOf } from "#domain/Cycle";
import { PriceChangeId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import {
  earliestOf,
  NewPrice,
  PriceChange,
  type PriceChangeEntry,
  PriceChangeOrder,
  PriceChangePreview,
  type PriceChangeState,
  PriceChangeTerms,
  PriceNotice,
  type PriceStep,
  Repriced,
  type RepricedItem,
} from "#domain/PriceChanges";
import * as Rate from "#domain/Rate";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, DomainLink, type Reader, ServiceLink } from "../../Links.ts";
import { Texts } from "../../Texts.ts";

const group = "priceChanges";

export class GetPriceChangeChoices extends UiHttpApi.QueryService<GetPriceChangeChoices>()(
  "staff/GetPriceChangeChoices",
  { ...queries, group, endpoint: "choices" },
) {}
class ReckonChange extends UiHttpApi.QueryService<ReckonChange>()("staff/ReckonPriceChange", {
  ...queries,
  group,
  endpoint: "preview",
}) {}
export class CheckChange extends UiHttpApi.CommandService<CheckChange>()("staff/CheckPriceChange", {
  ...commands,
  group,
  endpoint: "preview",
  // It only asks.
  invalidates: () => [],
}) {}
export class PlanChange extends UiHttpApi.CommandService<PlanChange>()("staff/PlanPriceChange", {
  ...commands,
  group,
  endpoint: "plan",
}) {}

/** Pages on which a change is planned provide this. */
export const planningLayers = [
  GetPriceChangeChoices.layer,
  ReckonChange.layer,
  CheckChange.layer,
  PlanChange.layer,
] as const;

const moods: Readonly<Record<PriceChangeState, Mood>> = {
  planned: "info",
  running: "good",
  done: "good",
  withdrawn: "quiet",
};

export const PriceChangeBadge = <M>(h: Html.H<M>, { sales }: StaffTexts, state: PriceChangeState) =>
  Status(h, moods[state], sales.priceChange.state[state]);

/** What a change is for, in the words of whoever made the products. */
export const subjectOf = (
  { format, translate }: Wording,
  { titles }: StaffTexts,
  { change, products }: Pick<PriceChangeEntry, "change" | "products">,
): string => {
  const named = format.list(Array.map(products, ({ name }) => translate(name)));
  return change._tag === "Product"
    ? named
    : Repriced.match(change.of, {
        Services: () => named || titles.Services,
        Domains: ({ extensions }) => format.list(Array.map(extensions, format.host)) || titles.Domains,
      });
};

/** What something costs now and then. Where many prices change, it is what becomes of each of them, such as "+10%". */
export const pricesOf = (
  { format }: Wording,
  { change, currency, price }: Pick<PriceChangeEntry, "change" | "currency" | "price">,
): { readonly now: string | null; readonly next: string } => {
  if (price !== null) return { now: format.money(price.now), next: format.money(price.next) };
  return {
    now: null,
    next: PriceChange.match(change, {
      Product: ({ prices }) => format.money({ amount: prices[0].price, currency }),
      Held: ({ price: wanted }) =>
        NewPrice.match(wanted, {
          Exactly: ({ amount }) => format.money({ amount, currency }),
          Raised: ({ amount }) => format.moneyChange({ amount, currency }),
          Lowered: ({ amount }) => format.moneyChange({ amount: Amount.subtract(Amount.zero, amount), currency }),
          RaisedByShare: ({ rate }) => format.shareChange(Rate.whole, Rate.whole + rate),
          LoweredByShare: ({ rate }) => format.shareChange(Rate.whole, Rate.whole - rate),
        }),
    }),
  };
};

/** The days on which the new price is paid for the first time, by the first and by the last. */
export const renewalsOf = (
  { sales }: StaffTexts,
  begins: PriceChangePreview["begins"],
): ReadonlyArray<readonly [name: string, day: CalendarDate | null]> => {
  const { first, last } = sales.priceChange.steps;
  return [
    [first, begins?.first ?? null],
    [last, begins === null || begins.last === begins.first ? null : begins.last],
  ];
};

/** For how long a price is paid: the cycle of a service, or the years of a domain. */
const termOf = (
  { format, messages: { vocabulary } }: Wording,
  { sales }: StaffTexts,
  months: number,
  isOfDomain: boolean,
): string =>
  isOfDomain
    ? sales.priceChange.every(format.count(months / 12))
    : pipe(
        Array.findFirst(Recurring.literals, (cycle) => monthsOf(cycle) === months),
        Option.match({ onNone: () => format.months(months), onSome: (cycle) => vocabulary.cycle[cycle] }),
      );

/** By how much something becomes dearer or cheaper. */
export const changeOf = ({ format }: Wording, { next, now }: { readonly now: Money; readonly next: Money }): string =>
  format.moneyChange({ ...next, amount: Amount.subtract(next.amount, now.amount) });

/** Some services and domains with their prices before and after. */
export const ItemTable = <M, A extends RepricedItem, C extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  reader: Reader,
  rows: ReadonlyArray<A>,
  /** What else there is to say of each. */
  ...more: ReadonlyArray<Column<A, C>>
) => {
  const { priceChange: own } = texts.sales;
  const { format } = words;
  return Table(h, words, {
    rows,
    key: ({ what }) => (what._tag === "Service" ? what.service.id : what.domain.id),
    empty: { text: own.nothing, add: null },
    columns: [
      {
        name: own.item,
        cell: ({ what }) =>
          what._tag === "Service"
            ? ServiceLink(h, words, reader, what.service)
            : DomainLink(h, words, reader, what.domain),
      },
      { name: texts.titles.Customer, cell: ({ customer }) => CustomerLink(h, words, reader, customer) },
      { name: own.cycle, cell: ({ months, what }) => termOf(words, texts, months, what._tag === "Domain") },
      { name: own.now, isNumber: true, cell: ({ now }) => format.money(now) },
      { name: own.next, isNumber: true, cell: ({ next }) => format.money(next) },
      { name: own.begins, isNumber: true, cell: ({ firstOn }) => Day(h, words, firstOn) },
      ...more,
    ],
  });
};

/** The prices of now with what they become and bring in. */
export const StepTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  { monthly, prices }: Pick<PriceChangePreview, "monthly" | "prices">,
  isOfDomains: boolean,
) => {
  const { sales, titles } = texts;
  const { priceChange: own } = sales;
  const { format, messages } = words;
  return Table(h, words, {
    rows: prices,
    key: ({ months, next, now }) => `${now.currency.code} ${months} ${now.amount} ${next.amount}`,
    empty: { text: own.nothing, add: null },
    sums: [{ label: messages.document.total, value: changeOf(words, monthly), isTotal: true }],
    columns: [
      { name: own.now, cell: ({ now }) => format.money(now) },
      { name: own.next, cell: ({ next }) => h.strong(format.money(next)) },
      {
        name: own.cycle,
        cell: ({ months }) => termOf(words, texts, months, isOfDomains),
      },
      {
        name: isOfDomains ? titles.Domains : titles.Services,
        isNumber: true,
        cell: ({ count }) => format.number(count),
      },
      { name: own.difference, isNumber: true, cell: (step) => changeOf(words, step.monthly) },
    ],
  });
};

/** What keeps its price, by the reason. */
export const UnmovedTable = <M>(
  h: Html.H<M>,
  words: Wording,
  { sales, titles }: StaffTexts,
  { unmoved }: Pick<PriceChangePreview, "unmoved">,
  isOfDomains: boolean,
) =>
  Array.isReadonlyArrayNonEmpty(unmoved)
    ? Part(
        h,
        { title: sales.priceChange.unmoved },
        Table(h, words, {
          rows: unmoved,
          key: ({ reason }) => reason,
          empty: { add: null },
          columns: [
            { name: sales.priceChange.where, cell: ({ reason }) => sales.priceChange.reasons[reason] },
            {
              name: isOfDomains ? titles.Domains : titles.Services,
              isNumber: true,
              cell: ({ count }) => words.format.number(count),
            },
          ],
        }),
      )
    : null;

const totalOf = (steps: Array.NonEmptyReadonlyArray<PriceStep>, when: "next" | "now"): Money => ({
  ...steps[0].monthly[when],
  amount: Amount.sumAll(Array.map(steps, ({ monthly }) => monthly[when].amount)),
});

/** How many services pay a price of a cycle and a currency, and what that brings in. */
export const paidFor = (
  prices: ReadonlyArray<PriceStep>,
  { currency, cycle }: { readonly currency: string; readonly cycle: Recurring },
): Pick<PriceStep, "count" | "monthly"> | null =>
  pipe(
    Array.filter(prices, ({ months, now }) => now.currency.code === currency && months === monthsOf(cycle)),
    Array.match({
      onEmpty: () => null,
      onNonEmpty: (steps) => ({
        count: Number.sumAll(Array.map(steps, Struct.get("count"))),
        monthly: { now: totalOf(steps, "now"), next: totalOf(steps, "next") },
      }),
    }),
  );

/** Asks what a change would do as long as somebody fills in the form. */
export const Reckoned = Html.component({
  name: "ReckonedPriceChange",
  props: Schema.Struct({
    /** Nothing before all of it is filled in. */
    terms: Schema.NullOr(PriceChangeTerms),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    preview: {
      query: ReckonChange,
      args: ({ props: { terms } }) => (terms === null ? undefined : { payload: terms }),
      debounce: "400 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries: { preview } }) => preview });

/** The figures of what a change would do, or does. */
export const EffectFigures = <M>(
  h: Html.H<M>,
  words: Wording,
  { sales, titles }: StaffTexts,
  { begins, count, customers, monthly }: Pick<PriceChangePreview, "begins" | "count" | "customers" | "monthly">,
  isOfDomains: boolean,
) => {
  const { format } = words;
  return Figures(h, [
    [isOfDomains ? titles.Domains : titles.Services, format.number(count)],
    [titles.Customers, format.number(customers)],
    [sales.priceChange.monthly, format.money(monthly.next)],
    [sales.priceChange.difference, changeOf(words, monthly)],
    [sales.priceChange.begins, begins === null ? null : Day(h, words, begins.first)],
  ]);
};

const isForStore = (change: PriceChange): boolean => change._tag === "Product" && change.reach !== "services";

/** From when on the store has the new price, if the change is for it. */
export const storeFrom = <Day>({ change, day }: { readonly change: PriceChange; readonly day: Day }): Day | null =>
  isForStore(change) ? day : null;

/** Everything that is planned but how many it is for, which nobody has to fill in. */
export const Intent = Schema.Struct(Struct.omit(PriceChangeOrder.fields, ["count"]));
export type Intent = typeof Intent.Type;
type Written = typeof Intent.Encoded;

/** What was written into the form of a change, once all of it can be read. */
export const intentOf = (written: Written): Intent | null => Option.getOrNull(Schema.decodeOption(Intent)(written));

/** The same without what customers are told, as that does not change what becomes of the prices. */
export const termsOf = (intent: Intent | null): PriceChangeTerms | null =>
  intent === null ? null : Struct.omit(intent, ["notice"]);

/** When what happens with a change that is not planned yet. */
export const Ahead = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  { begins }: Pick<PriceChangePreview, "begins">,
  intent: Intent,
) => {
  const { steps } = texts.sales.priceChange;
  return Timeline(h, words, null, [
    [steps.told, intent.notice?.on ?? null],
    [steps.listed, storeFrom(intent)],
    ...renewalsOf(texts, begins),
  ]);
};

/** From when on it counts, what keeps its price, and what customers are told of it. */
export const IntentFields = <M, Whole extends object>(
  fields: Fields<M, Whole>,
  {
    day,
    notice,
    sparesPromoted,
    sparesUnlisted,
  }: {
    readonly [Key in "day" | "notice" | "sparesPromoted" | "sparesUnlisted"]: Form.Cell<Written[Key], Whole>;
  },
  h: Html.H<M>,
  { format, today }: Wording,
  { sales }: StaffTexts,
  noticeDays: number,
) => {
  const { priceChange: own } = sales;
  const told = pipe(Schema.decodeOption(Schema.NullOr(PriceNotice))(notice.value), Option.getOrNull);
  return {
    day: fields.day(day, {
      label: own.day,
      hint: own.earliest(format.day(earliestOf({ today, days: noticeDays }, told))),
    }),
    spares: [
      fields.checkbox(sparesUnlisted, { label: own.sparesUnlisted }),
      fields.checkbox(sparesPromoted, { label: own.sparesPromoted }),
    ] as const,
    notice: fields.switched(notice, { label: own.notice, start: { on: today, reason: {} } }, (given) =>
      h.div
        .class("stack")
        .children(
          fields.day(Form.at(given, "on"), { label: own.noticeOn }),
          fields.translated(Form.at(given, "reason"), { label: own.reason, hint: own.reasonHint, rows: 3 }),
        ),
    ),
  };
};

const PlanButton = Action.make("PlanPriceChange", PriceChangeOrder, {
  command: PlanChange,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Closed: {}, Planned: { id: PriceChangeId } });

/** What a change does, in front of the form, before it is planned. */
export const LastLook = Html.component({
  name: "LastLook",
  props: Schema.Struct({
    asked: Schema.NullOr(Schema.Struct({ intent: Intent, preview: PriceChangePreview })),
  }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) => {
    const { texts, words } = h.reads;
    const { priceChange: own } = texts.sales;
    const { format } = words;
    const { asked } = h.props;
    const looked = ({ intent, preview }: NonNullable<typeof asked>) => {
      const { count, customers, monthly } = preview;
      const storedOn = storeFrom(intent);
      if (count === 0 && storedOn === null) return h.p(own.nothing);
      return h.div.class("stack").children(
        Facts(h, [
          [own.affected, format.number(count)],
          [texts.titles.Customers, format.number(customers)],
          [own.difference, changeOf(words, monthly)],
          [own.store, storedOn === null ? null : Day(h, words, storedOn)],
          [own.begins, preview.begins === null ? null : Day(h, words, preview.begins.first)],
          [own.notice, intent.notice === null || customers === 0 ? null : Day(h, words, intent.notice.on)],
        ]),
        PlanButton(h, {
          props: { subject: { ...intent, count }, label: own.plan, look: "main" },
          onEmit: { Done: ({ result }) => Message.Planned({ id: result }) },
        }),
      );
    };
    return Dialog(
      h,
      words,
      { title: own.plan, isOpen: asked !== null, onClosed: Message.Closed() },
      h.div.class("front-body").children(asked === null ? null : looked(asked)),
    );
  },
});
