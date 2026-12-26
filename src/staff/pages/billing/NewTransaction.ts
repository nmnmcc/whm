/** Notes money that came from a customer, with what each invoice gets of it, or that was paid to one. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { FieldSet } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Rows } from "#components/Table";
import { Choices } from "#components/Views";
import { type Wording, Words } from "#components/Words";
import type { CustomerCard } from "#domain/Accounts";
import * as Amount from "#domain/Amount";
import { CustomerId, TransactionId } from "#domain/Ids";
import type { StaffInvoiceEntry } from "#domain/Invoices";
import type { Currency } from "#domain/Money";
import { MoneyIn, MoneyOut, sharedOut, type TransactionView } from "#domain/Payments";
import { noNumber } from "#domain/Problem";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { ChosenCustomer, customerQueries, WhichCustomer } from "../../CustomerField.ts";
import { InvoiceNumber, type Reader } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MoneyFields, usualWay } from "./MoneyFields.ts";

const group = "staffBilling";

class ListOwed extends UiHttpApi.QueryService<ListOwed>()("staff/ListOwed", {
  ...queries,
  group,
  endpoint: "invoices",
}) {}
class GetHeldCredit extends UiHttpApi.QueryService<GetHeldCredit>()("staff/GetHeldCredit", {
  ...queries,
  group,
  endpoint: "creditHoldings",
}) {}
class GetFormer extends UiHttpApi.QueryService<GetFormer>()("staff/GetFormerTransaction", {
  ...queries,
  group,
  endpoint: "transaction",
}) {}
class ReceiveMoney extends UiHttpApi.CommandService<ReceiveMoney>()("staff/ReceiveMoney", {
  ...commands,
  group,
  endpoint: "receiveMoney",
}) {}
class PayMoneyOut extends UiHttpApi.CommandService<PayMoneyOut>()("staff/PayMoneyOut", {
  ...commands,
  group,
  endpoint: "payMoneyOut",
}) {}

const InForm = Form.about("MoneyInForm", CustomerId, {
  input: MoneyIn,
  command: ReceiveMoney,
  args: (payload, id) => ({ params: { id }, payload }),
});
const OutForm = Form.about("MoneyOutForm", CustomerId, {
  input: MoneyOut,
  command: PayMoneyOut,
  args: (payload, id) => ({ params: { id }, payload }),
});

const isAmount = Schema.is(Amount.Amount);

/** What a field holds. One that is blank or cannot be read holds nothing yet. */
const read = (amount: number): Amount.Amount => (isAmount(amount) ? amount : Amount.zero);

interface About {
  readonly texts: StaffTexts;
  readonly words: Wording;
  readonly visit: Reader;
}

/** Which invoices some money pays and how much each gets, with the credit that takes the rest in the last row. */
const Allocation = <M>(
  h: Html.H<M>,
  { texts, visit, words }: About,
  form: Fields.Parts<typeof MoneyIn.Encoded>,
  owed: ReadonlyArray<StaffInvoiceEntry>,
  currency: Currency,
) => {
  const { format, messages } = words;
  const { document } = messages;
  const { bank: own } = texts.billing;
  const { amount, asCredit, invoices } = form.whole.value;
  const money = (part: Amount.Amount) => format.money({ amount: part, currency });
  const wanted = Array.flatMap(invoices, (share) =>
    Array.map(
      Array.filter(owed, ({ id }) => id === share.id),
      ({ balance }) => ({ amount: share.amount === null ? null : read(share.amount), balance: balance.amount }),
    ),
  );
  const [rest, parts] = sharedOut(read(amount), wanted);
  const kept = asCredit ? Amount.max(rest, Amount.zero) : Amount.zero;
  const shared = Amount.sum(Amount.sumAll(parts), kept);

  return form.control(h, "invoices", (within, tell) => {
    const fields = Fields.of(within, words, form);
    const shares = Array.zip(Form.entriesOf(fields.cell("invoices")), parts);
    const shareOf = (id: string) => Array.findFirst(shares, ([entry]) => entry.value.id === id);
    const isTicked = (one: StaffInvoiceEntry | null) => (one === null ? asCredit : Option.isSome(shareOf(one.id)));
    const nameOf = (one: StaffInvoiceEntry | null) => (one === null ? own.credit : (one.number ?? document.invoice));
    // Nothing stands for the credit, which is no invoice.
    const rows = Array.append(owed, null);
    return Rows(within, words, {
      rows,
      key: (one) => one?.id ?? "credit",
      isNarrow: true,
      choosing: {
        chosen: Array.filter(rows, isTicked),
        name: nameOf,
        onChosen: (next) =>
          tell({
            ...form.whole.value,
            // They are paid in the order of the list, whatever was ticked first.
            invoices: Array.flatMap(owed, (one) =>
              Array.contains(next, one)
                ? [
                    Option.match(shareOf(one.id), {
                      onNone: () => ({ id: one.id, amount: null }),
                      onSome: ([entry]) => entry.value,
                    }),
                  ]
                : [],
            ),
            asCredit: Array.contains(next, null),
          }),
      },
      columns: [
        {
          name: texts.titles.Invoice,
          cell: (one) => (one === null ? own.credit : InvoiceNumber(within, words, visit, one)),
        },
        { name: document.dueOn, cell: (one) => (one === null ? "–" : format.day(one.dueOn)) },
        {
          name: document.balance,
          isNumber: true,
          cell: (one) => (one === null ? "–" : format.money(one.balance)),
        },
        {
          name: own.share,
          isNumber: true,
          cell: (one) =>
            one === null
              ? asCredit && money(kept)
              : Option.getOrNull(
                  Option.map(shareOf(one.id), ([entry, part]) =>
                    within.div.class("cell-field cell-share").children(
                      fields.amount(
                        // Until somebody writes another one, the amount follows from the others.
                        { ...Form.at(entry, "amount"), value: entry.value.amount ?? part },
                        currency,
                        { label: own.shareOf(nameOf(one)) },
                      ),
                    ),
                  ),
                ),
        },
      ],
      total: [`${money(shared)} / ${money(read(amount))}`],
      totalName: own.shared,
    });
  });
};

const Message = UiSchema.TaggedEnum({ Added: { id: TransactionId }, Chosen: { id: CustomerId } });

const { NewTransaction: here, Transaction: address } = Router.navigable(StaffRoute);

export const NewTransaction = Html.component({
  name: "NewTransaction",
  props: Schema.Struct({ route: StaffRoute.subset(["NewTransaction"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    owed: {
      query: ListOwed,
      // The oldest debt comes first, as money usually pays it first.
      args: ({ props: { route } }) => ({
        query: {
          customerId: route.params.id,
          status: "unpaid" as const,
          order: { by: "dueOn" as const, isDescending: false },
        },
      }),
    },
    credit: {
      query: GetHeldCredit,
      args: ({ props: { route } }) =>
        route.search.kind === "payout" ? { query: { customerId: route.params.id } } : undefined,
    },
    former: {
      query: GetFormer,
      args: ({ props: { route } }) =>
        route.search.from === undefined ? undefined : { params: { id: route.search.from } },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
      Chosen: ($, { id }) =>
        $.run(here.push({ params: { id }, search: Struct.pick($.props.route.search, ["kind"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, today } = words;
      const { billing, customers, titles } = texts;
      const { bank, money: own, transactions } = billing;
      const { params, search } = h.props.route;
      const { id } = params;
      const mayPayOut = visit.may("billing.refunds");
      const isOut = search.kind === "payout" && mayPayOut;
      const back = StaffRoute.Transactions.href({ search: { customerId: id } });
      const onEmit = { Sent: ({ result }: { readonly result: TransactionId }) => Message.Added({ id: result }) };

      /** Whether it came or went, and who the customer is. Another one has other invoices, so the form begins anew. */
      const which = () =>
        h.div.class("stack").children(
          mayPayOut &&
            FieldSet(
              h,
              words,
              { id: h.id("kind"), label: transactions.direction, isRequired: true },
              Choices(
                h,
                transactions.direction,
                Array.map(["in", "out"] as const, (direction) => ({
                  label: transactions.directions[direction],
                  isCurrent: isOut === (direction === "out"),
                  href: StaffRoute.NewTransaction.href({
                    params,
                    search: direction === "out" ? { kind: "payout" } : {},
                  }),
                })),
              ),
            ),
          WhichCustomer(h, {
            props: { chosen: id },
            onEmit: { Picked: (picked) => Message.Chosen({ id: picked.id }) },
          }),
        );

      /** The button says what is noted, once there is an amount. */
      const labelFor = (amount: number, currency: Currency) =>
        read(amount) > 0 ? own.record(format.money({ amount: read(amount), currency })) : titles.NewTransaction;

      const receiving = (
        { currency, email }: CustomerCard,
        initial: Omit<typeof MoneyIn.Encoded, "asCredit" | "invoices" | "notify">,
        former: TransactionView | undefined,
      ) =>
        LoadedPage(h, words, h.queries.owed, ({ entries: owed }) =>
          InForm(h, {
            key: id,
            props: {
              subject: id,
              initial: {
                ...initial,
                invoices: pipe(
                  owed,
                  Array.filter(
                    (invoice) => former === undefined || Array.some(former.invoices, (paid) => paid.id === invoice.id),
                  ),
                  Array.map((invoice) => ({ id: invoice.id, amount: null })),
                ),
                asCredit: true,
                notify: true,
              },
            },
            onEmit,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.sections(
                h.div.class("parts").children(
                  h.section.class("stack").children(
                    which(),
                    MoneyFields(
                      h,
                      { texts, words },
                      fields,
                      {
                        amount: fields.cell("amount"),
                        paidOn: fields.cell("paidOn"),
                        gateway: fields.cell("gateway"),
                        fee: fields.cell("fee"),
                        reference: fields.cell("reference"),
                        note: fields.cell("note"),
                      },
                      { currency, direction: "in" },
                    ),
                    fields.checkbox(fields.cell("notify"), { label: own.mailTo(email) }),
                  ),
                  h.div
                    .class("stack stack-l")
                    .children(
                      Part(h, { title: bank.share }, Allocation(h, { texts, words, visit }, form, owed, currency)),
                      fields.finish(labelFor(form.whole.value.amount, currency), back),
                    ),
                ),
              );
            },
          }),
        );

      const payingOut = (
        { currency, email }: CustomerCard,
        initial: Omit<typeof MoneyOut.Encoded, "fromCredit" | "notify">,
      ) => {
        const money = (amount: Amount.Amount) => format.money({ amount, currency });
        return LoadedPage(h, words, h.queries.credit, ({ entries }) => {
          const credit = Option.match(Array.head(entries), {
            onNone: () => Amount.zero,
            onSome: (holding) => holding.credit.amount,
          });
          return OutForm(h, {
            key: id,
            props: { subject: id, initial: { ...initial, fromCredit: credit > 0, notify: true } },
            onEmit,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const { amount, fromCredit } = form.whole.value;
              const paid = read(amount);
              const left = Amount.subtract(credit, paid);
              const line = (name: string, value: Amount.Amount) =>
                h.li.children(h.span(name), h.span.class("number").children(money(value)));
              return fields.sections(
                h.div.class("parts").children(
                  h.section.class("stack").children(
                    which(),
                    MoneyFields(
                      h,
                      { texts, words },
                      fields,
                      {
                        amount: fields.cell("amount"),
                        paidOn: fields.cell("paidOn"),
                        gateway: fields.cell("gateway"),
                        fee: fields.cell("fee"),
                        reference: fields.cell("reference"),
                        note: fields.cell("note"),
                      },
                      {
                        currency,
                        direction: "out",
                        hint: fromCredit ? own.creditNow(money(credit)) : undefined,
                      },
                    ),
                    fields.checkbox(fields.cell("notify"), { label: own.mailTo(email) }),
                  ),
                  h.div
                    .class("stack stack-l")
                    .children(
                      Part(
                        h,
                        { title: bank.credit },
                        fields.checkbox(fields.cell("fromCredit"), { label: own.fromCredit, isSwitch: true }),
                        fromCredit &&
                          h.div
                            .attr("role", "status")
                            .children(
                              h.ul
                                .class("brief")
                                .children(
                                  line(customers.credit.before, credit),
                                  line(transactions.directions.out, Amount.negate(paid)),
                                ),
                              h.p
                                .class("sum-total")
                                .children(
                                  h.span(customers.credit.after),
                                  h.strong.class("figure", left < 0 && "late").children(money(left)),
                                ),
                            ),
                      ),
                      fields.finish(labelFor(amount, currency), back),
                    ),
                ),
              );
            },
          });
        });
      };

      /** The form for one customer. What was taken out of the books is there to be noted as it was. */
      const write = (former?: TransactionView) =>
        ChosenCustomer(h, {
          props: { chosen: id },
          view: ({ card }) =>
            LoadedPage(h, words, card, (customer) => {
              const initial = {
                paidOn: former?.paidOn ?? today,
                gateway: former?.gateway ?? usualWay(words.naming),
                reference: former?.reference ?? "",
                amount: former === undefined ? noNumber : Math.abs(former.amount.amount),
                fee: former?.fee.amount ?? 0,
                note: former?.note ?? "",
              };
              return Page(h, {
                props: { title: titles.NewTransaction },
                view: (page) =>
                  h.section
                    .class("stack stack-l")
                    .children(
                      page.title(h.h1),
                      isOut ? payingOut(customer, initial) : receiving(customer, initial, former),
                    ),
              });
            }),
        });

      return search.from === undefined ? write() : LoadedPage(h, words, h.queries.former, write);
    },
  })
  .pipe(
    Component.provide([
      customerQueries,
      ListOwed.layer,
      GetHeldCredit.layer,
      GetFormer.layer,
      ReceiveMoney.layer,
      PayMoneyOut.layer,
    ]),
  );
