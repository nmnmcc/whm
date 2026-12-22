/** Notes money that came from a customer, for some invoices or none, or that was paid to one. Without a customer, it asks for one first. */
import { Array, pipe, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { CustomerId, TransactionId } from "#domain/Ids";
import type { StaffInvoiceEntry } from "#domain/Invoices";
import { MoneyIn, MoneyOut, type TransactionView } from "#domain/Payments";
import { noNumber } from "#domain/Problem";

import { commands, queries } from "../../Client.ts";
import { AskCustomer, ChosenCustomer, customerQueries } from "../../CustomerField.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MoneyFields, usualWay } from "./MoneyFields.ts";

class ListOwed extends UiHttpApi.QueryService<ListOwed>()("staff/ListOwed", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoices",
}) {}
class GetFormer extends UiHttpApi.QueryService<GetFormer>()("staff/GetFormerTransaction", {
  ...queries,
  group: "staffBilling",
  endpoint: "transaction",
}) {}
class ReceiveMoney extends UiHttpApi.CommandService<ReceiveMoney>()("staff/ReceiveMoney", {
  ...commands,
  group: "staffBilling",
  endpoint: "receiveMoney",
}) {}
class PayMoneyOut extends UiHttpApi.CommandService<PayMoneyOut>()("staff/PayMoneyOut", {
  ...commands,
  group: "staffBilling",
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

/** How much of some money each invoice gets, one after the other, and what is left. */
const sharesOf = (
  amount: number,
  chosen: ReadonlyArray<string>,
  owed: ReadonlyArray<StaffInvoiceEntry>,
): readonly [Amount.Amount, ReadonlyArray<{ readonly number: string; readonly amount: Amount.Amount }>] =>
  pipe(
    chosen,
    Array.flatMap((id) => Array.filter(owed, (invoice) => invoice.id === id)),
    Array.mapAccum(Schema.is(Amount.Amount)(amount) ? amount : Amount.zero, (left, { balance, number }) => {
      const part = Amount.min(left, balance.amount);
      return [Amount.subtract(left, part), { number: number ?? "", amount: part }];
    }),
  );

const Message = UiSchema.TaggedEnum({ Added: { id: TransactionId } });

const { Transaction: address } = Router.navigable(StaffRoute);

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
      args: ({ props: { route } }) =>
        route.search.customer === undefined
          ? undefined
          : {
              query: {
                customerId: route.search.customer,
                status: "unpaid" as const,
                order: { by: "dueOn" as const, isDescending: false },
              },
            },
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
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, today } = words;
      const { billing, titles } = texts;
      const own = billing.money;
      const { search } = h.props.route;
      const { customer: id } = search;
      const isOut = search.kind === "payout" && visit.may("billing.refunds");
      const title = isOut ? own.payOut : titles.NewTransaction;
      if (id === undefined) {
        return Page(h, {
          props: { title },
          view: (page) => h.section.class("stack").children(page.title(h.h1), AskCustomer(h, { props: {} })),
        });
      }
      const back = StaffRoute.Transactions.href({ search: { customerId: id } });
      const onEmit = { Sent: ({ result }: { readonly result: TransactionId }) => Message.Added({ id: result }) };

      /** The form for one customer. What was taken out of the books is there to be noted as it was. */
      const write = (former?: TransactionView) =>
        ChosenCustomer(h, {
          props: { chosen: id },
          view: ({ card }) =>
            LoadedPage(h, words, card, (customer) =>
              LoadedPage(h, words, h.queries.owed, ({ entries: owed }) => {
                const { currency } = customer;
                const initial = {
                  paidOn: former?.paidOn ?? today,
                  gateway: former?.gateway ?? usualWay(words.naming),
                  reference: former?.reference ?? "",
                  amount: former === undefined ? noNumber : Math.abs(former.amount.amount),
                  fee: former?.fee.amount ?? 0,
                  note: former?.note ?? "",
                };

                const receiving = () =>
                  InForm(h, {
                    props: {
                      subject: id,
                      initial: {
                        ...initial,
                        invoices: pipe(
                          former?.invoices ?? [],
                          Array.map((invoice) => invoice.id),
                          Array.filter((paid) => Array.some(owed, (invoice) => invoice.id === paid)),
                        ),
                        asCredit: true,
                      },
                    },
                    onEmit,
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      const amount = fields.cell("amount");
                      const invoices = fields.cell("invoices");
                      const [rest, shares] = sharesOf(amount.value, invoices.value, owed);
                      return fields.form(
                        MoneyFields(
                          h,
                          { texts, words },
                          fields,
                          {
                            paidOn: fields.cell("paidOn"),
                            gateway: fields.cell("gateway"),
                            reference: fields.cell("reference"),
                            amount,
                            fee: fields.cell("fee"),
                            note: fields.cell("note"),
                          },
                          currency,
                        ),
                        Array.isReadonlyArrayNonEmpty(owed) &&
                          fields.checks(invoices, {
                            label: own.invoices,
                            hint: own.invoicesHint,
                            options: Array.map(owed, ({ balance, dueOn, id: value, number }) => ({
                              value,
                              label: own.owed(number ?? "", format.money(balance), format.day(dueOn)),
                            })),
                          }),
                        Facts(h, [
                          ...Array.map(
                            shares,
                            (share) => [share.number, format.money({ amount: share.amount, currency })] as const,
                          ),
                          [own.rest, format.money({ amount: rest, currency })],
                        ]),
                        fields.checkbox(fields.cell("asCredit"), { label: own.asCredit, hint: own.notedHint }),
                        fields.finish(words.messages.common.save, back),
                      );
                    },
                  });

                const payingOut = () =>
                  OutForm(h, {
                    props: { subject: id, initial: { ...initial, fromCredit: true } },
                    onEmit,
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        MoneyFields(
                          h,
                          { texts, words },
                          fields,
                          {
                            paidOn: fields.cell("paidOn"),
                            gateway: fields.cell("gateway"),
                            reference: fields.cell("reference"),
                            amount: fields.cell("amount"),
                            fee: fields.cell("fee"),
                            note: fields.cell("note"),
                          },
                          currency,
                        ),
                        fields.checkbox(fields.cell("fromCredit"), { label: own.fromCredit, hint: own.notedHint }),
                        fields.finish(words.messages.common.save, back),
                      );
                    },
                  });

                return Page(h, {
                  props: { title },
                  view: (page) =>
                    h.section
                      .class("stack")
                      .children(
                        page.title(h.h1),
                        Facts(h, [[titles.Customer, CustomerLink(h, words, visit, customer)]]),
                        h.p(isOut ? own.payOutHint : own.receiveHint),
                        !isOut &&
                          visit.may("billing.refunds") &&
                          h.p(
                            h.a
                              .attr(
                                "href",
                                StaffRoute.NewTransaction.href({ search: { customer: id, kind: "payout" } }),
                              )
                              .children(own.payOut),
                          ),
                        isOut ? payingOut() : receiving(),
                      ),
                });
              }),
            ),
        });

      return search.from === undefined ? write() : LoadedPage(h, words, h.queries.former, write);
    },
  })
  .pipe(Component.provide([customerQueries, ListOwed.layer, GetFormer.layer, ReceiveMoney.layer, PayMoneyOut.layer]));
