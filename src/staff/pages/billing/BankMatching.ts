/** What money is for that came to a bank account: the invoices, drafts or credit that staff tick, and how much each gets. */
import { Array, Option, pipe, Record, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Figures } from "#components/Record";
import { Empty } from "#components/Show";
import { type Column, Rows, Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { BankEntriesEdit, BankEntryView, BankMatch, BankTarget } from "#domain/BankEntries";
import { CustomerId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { InvoiceNumber, type Reader } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "bank";

class ListTargets extends UiHttpApi.QueryService<ListTargets>()("staff/ListBankTargets", {
  ...queries,
  group,
  endpoint: "targets",
}) {}
class MatchEntries extends UiHttpApi.CommandService<MatchEntries>()("staff/MatchBankEntries", {
  ...commands,
  group,
  endpoint: "match",
}) {}
class ForeseeMatch extends UiHttpApi.QueryService<ForeseeMatch>()("staff/ForeseeBankMatch", {
  ...queries,
  group,
  endpoint: "foresee",
}) {}
export class SetAside extends UiHttpApi.CommandService<SetAside>()("staff/SetBankEntriesAside", {
  ...commands,
  group,
  endpoint: "setAside",
}) {}

/** Money that is from no customer, or is to be matched after all. */
export const SettingAside = Action.make("SetBankEntriesAside", BankEntriesEdit, {
  command: SetAside,
  args: (payload) => ({ payload }),
});

/**
 * What is ticked. It stays so while somebody looks for something else, and is still shown then, so it is there with all
 * that the list shows of it.
 */
const Sharing = Schema.Struct({
  customerId: CustomerId,
  credit: Schema.NullOr(Schema.toType(BankTarget.cases.Credit)),
  invoices: Schema.Array(Schema.Struct({ invoice: Schema.toType(BankTarget.cases.Invoice), amount: Amount.Positive })),
  waives: Schema.Boolean,
  remembers: Schema.Boolean,
});
type Values = typeof Sharing.Encoded;

const matchOf = (
  { customerId, invoices, remembers, waives }: typeof Sharing.Type,
  entries: BankMatch["entries"],
): BankMatch => ({
  entries,
  customerId,
  invoices: Array.map(invoices, ({ amount, invoice: { id } }) => ({ id, amount })),
  waives,
  remembers,
});

const MatchForm = Form.about("BankMatchForm", BankMatch.fields.entries, {
  input: Sharing,
  command: MatchEntries,
  args: (sharing, entries) => ({ payload: matchOf(sharing, entries) }),
  isFleeting: true,
});

const read = Schema.decodeOption(Sharing);
const isAmount = Schema.is(Amount.Amount);

const keyOf = (target: BankTarget) => (target._tag === "Invoice" ? target.id : target.customer.id);

/** What is ticked, as the list has it. */
const tickedIn = ({ credit, invoices }: Values): ReadonlyArray<BankTarget> => [
  ...(credit === null ? [] : [credit]),
  ...Array.map(invoices, Struct.get("invoice")),
];

/** How much the invoices get. A field that is blank or cannot be read gives nothing yet. */
const sharedOut = (invoices: Values["invoices"]) =>
  Amount.sumAll(Array.map(invoices, ({ amount }) => (isAmount(amount) ? amount : Amount.zero)));

/** Ticks these and no others. What is ticked anew gets what it needs, as long as there is money left. */
const ticking = (values: Values, received: Amount.Amount, next: ReadonlyArray<BankTarget>): Values => {
  const isMeant = ({ invoice }: Values["invoices"][number]) =>
    Array.some(next, (target) => keyOf(target) === invoice.id);
  const former = Array.filter(values.invoices, isMeant);
  const fresh = Array.filter(
    Array.filter(next, BankTarget.guards.Invoice),
    ({ id }) => !Array.some(former, ({ invoice }) => invoice.id === id),
  );
  const [, added] = Array.mapAccum(fresh, Amount.subtract(received, sharedOut(former)), (rest, invoice) => {
    const amount = Amount.min(rest, invoice.balance.amount);
    return amount > 0 ? [Amount.subtract(rest, amount), { invoice, amount }] : [rest, { invoice, amount: noNumber }];
  });
  return {
    ...values,
    customerId: Option.match(Array.head(next), { onNone: () => "", onSome: ({ customer }) => customer.id }),
    credit: Option.getOrNull(Array.findFirst(next, BankTarget.guards.Credit)),
    invoices: [...former, ...added],
  };
};

/** What the list has of each of them, whether or not something can be ticked in it. */
const columnsOf = <M>(h: Html.H<M>, words: Wording, texts: StaffTexts, reader: Reader) =>
  [
    {
      name: texts.billing.bank.target,
      cell: (target: BankTarget) =>
        target._tag === "Credit"
          ? texts.billing.bank.credit
          : InvoiceNumber(h, words, reader, { ...target, number: target.number ?? texts.billing.invoices.draft }),
    },
    { name: texts.titles.Customer, cell: ({ customer }: BankTarget) => customer.name },
    {
      name: words.messages.document.balance,
      isNumber: true,
      cell: (target: BankTarget) => words.format.money(target._tag === "Credit" ? target.credit : target.balance),
    },
  ] as const satisfies ReadonlyArray<Column<BankTarget, unknown>>;

const Listing = { find: Schema.UndefinedOr(Schema.String) };

/** What stands in the list if nothing is in it. */
const nothingIn = (find: string | undefined, words: Wording, texts: StaffTexts) =>
  find === undefined ? texts.billing.bank.nothingUnpaid : words.messages.common.notFound;

/** The same list for whoever has not chosen any money yet, or may not match it. */
export const Targets = Html.component({
  name: "BankTargets",
  props: Schema.Struct(Listing),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    targets: {
      query: ListTargets,
      args: ({ props: { find } }) => ({ query: find === undefined ? {} : { search: find } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      return h.section.class("joined").children(
        Loaded(h, words, h.queries.targets, (targets) =>
          Table(h, words, {
            rows: targets,
            key: keyOf,
            isNarrow: true,
            empty: { text: nothingIn(h.props.find, words, texts), add: null },
            columns: columnsOf(h, words, texts, visit),
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(ListTargets.layer));

const Effects = Html.component({
  name: "BankMatchEffects",
  props: Schema.Struct({ asked: Schema.NullOr(BankMatch) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeMatch,
      args: ({ props: { asked } }) => (asked === null ? undefined : { payload: asked }),
      debounce: "400 millis",
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div.attr("role", "status").children(Consequences(h, h.reads.words, h.reads.texts, h.queries.found)),
});

const Message = UiSchema.TaggedEnum({ Settled: {} });

/** Matches the money that is chosen. What its text names is ticked already. */
export const BankMatching = Html.component({
  name: "BankMatching",
  props: Schema.Struct({ entries: Schema.NonEmptyArray(BankEntryView), ...Listing }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    likely: {
      query: ListTargets,
      args: ({ props: { entries } }) => ({ query: { entryId: entries[0].id } }),
    },
    sought: {
      query: ListTargets,
      args: ({ props: { entries, find } }) =>
        find === undefined ? undefined : { query: { entryId: entries[0].id, search: find } },
    },
  },
})
  .make({
    init: () => null,
    update: ($, settled) => $.set(null).emit(settled),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { bank: own } = texts.billing;
      const { entries, find } = h.props;
      const ids = Array.map(entries, Struct.get("id"));
      const { currency } = entries[0].amount;
      const received = Amount.sumAll(Array.map(entries, ({ amount: { amount } }) => amount));
      const money = (amount: Amount.Amount): Money => ({ amount, currency });
      const payers = pipe(
        entries,
        Array.map(({ party, partyAccount }) => (party === "" ? partyAccount : party)),
        Array.filter((name) => name !== ""),
        Array.dedupe,
      );
      const nothing: Values = {
        customerId: "",
        credit: null,
        invoices: [],
        waives: false,
        remembers: Array.isReadonlyArrayNonEmpty(payers),
      };
      const listed = find === undefined ? h.queries.likely : h.queries.sought;

      return Loaded(h, words, h.queries.likely, (likely) => {
        const named = Array.filter(likely, (target) => target._tag === "Invoice" && target.isNamed);
        const theirs = Array.filter(named, ({ customer }) => customer.id === named[0]?.customer.id);
        return MatchForm(h, {
          key: Array.join(ids, " "),
          props: {
            subject: ids,
            initial: ticking(nothing, received, theirs),
            success: own.states.matched,
          },
          onEmit: { Sent: () => Message.Settled() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { value } = form.whole;
            const { credit, customerId, invoices } = value;
            const ticked = tickedIn(value);
            const isTicked = (target: BankTarget) => Array.some(ticked, (one) => keyOf(one) === keyOf(target));
            const open = Amount.sumAll(Array.map(invoices, ({ invoice }) => invoice.balance.amount));
            const shared = sharedOut(invoices);
            const missing = Amount.subtract(shared, open);
            const rest = Amount.subtract(received, shared);
            const asked = Option.getOrNull(Option.map(read(value), (sharing) => matchOf(sharing, ids)));

            /** The list with a box before each row, and with how much each gets that is ticked. */
            const choosing = (targets: ReadonlyArray<BankTarget>) => {
              const elsewhere = Array.filter(
                ticked,
                (one) => !Array.some(targets, (target) => keyOf(target) === keyOf(one)),
              );
              const rows = [...elsewhere, ...targets];
              if (!Array.isReadonlyArrayNonEmpty(rows)) return Empty(h, { text: nothingIn(find, words, texts) });
              return form.control(h, "invoices", (within, tell) => {
                const each = Fields.of(within, words, form);
                const { show } = Fields.amountsOf(words, currency);
                const share = (target: BankTarget) =>
                  target._tag === "Credit"
                    ? isTicked(target) && rest > 0 && format.money(money(rest))
                    : pipe(
                        Form.entriesOf(each.cell("invoices")),
                        Array.findFirst((entry) => entry.value.invoice.id === target.id),
                        Option.map((entry) =>
                          within.div.class("cell-field cell-share").children(
                            each.amount(Form.at(entry, "amount"), currency, {
                              label: own.shareOf(target.number ?? texts.billing.invoices.draft),
                            }),
                          ),
                        ),
                        Option.getOrNull,
                      );
                return Rows(within, words, {
                  rows,
                  key: keyOf,
                  isNarrow: true,
                  choosing: {
                    chosen: Array.filter(rows, isTicked),
                    areAlike: (one, other) => one.customer.id === other.customer.id,
                    name: (target) =>
                      target._tag === "Credit" ? own.credit : (target.number ?? texts.billing.invoices.draft),
                    onChosen: (next) => {
                      const values = ticking(value, received, next);
                      // A share can have another place now than what was typed there.
                      return tell(
                        values,
                        Record.fromEntries(
                          Array.map(values.invoices, ({ amount }, index) => [`invoices.${index}.amount`, show(amount)]),
                        ),
                      );
                    },
                  },
                  columns: [
                    ...columnsOf(within, words, texts, visit),
                    { name: own.share, isNumber: true, cell: share },
                  ],
                });
              });
            };

            const choices =
              missing < 0 &&
              fields.segments(
                {
                  path: "waives",
                  value: value.waives ? "waive" : "leave",
                  set: (choice) => Form.at(form.whole, "waives").set(choice === "waive"),
                },
                {
                  label: own.difference,
                  options: [
                    { value: "waive", label: own.waive },
                    { value: "leave", label: own.leave },
                  ],
                },
              );
            const remembering =
              Array.isReadonlyArrayNonEmpty(payers) &&
              fields.checkbox(fields.cell("remembers"), { label: own.remember(format.list(payers)) });

            return h.div.class("as-is").children(
              h.section.class("joined").children(Loaded(h, words, listed, choosing)),
              Figures(h, [
                [own.received, format.money(money(received))],
                [own.open, Array.isReadonlyArrayEmpty(invoices) ? null : format.money(money(open))],
                [own.shared, format.money(money(credit === null ? shared : Amount.max(shared, received)))],
                [own.difference, missing < 0 ? h.span.class("late").children(format.money(money(missing))) : null],
                [
                  own.credit,
                  customerId === "" || rest <= 0
                    ? null
                    : credit === null
                      ? format.moneyChange(money(rest))
                      : h.span(
                          format.money(credit.credit),
                          " → ",
                          format.money(money(Amount.sum(credit.credit.amount, rest))),
                        ),
                ],
              ]),
              fields.sections(
                customerId !== "" && h.section.class("stack").children(choices, remembering),
                h.div.class("finish").children(
                  customerId !== "" && fields.submit(own.match(format.money(money(received)))),
                  SettingAside(h, {
                    props: {
                      subject: { entries: ids, isIgnored: true },
                      label: own.ignore,
                      success: own.states.ignored,
                    },
                    onEmit: { Done: () => Message.Settled() },
                  }),
                ),
              ),
              Effects(h, { props: { asked } }),
            );
          },
        });
      });
    },
  })
  .pipe(Component.provide([ListTargets.layer, MatchEntries.layer, ForeseeMatch.layer, SetAside.layer]));
