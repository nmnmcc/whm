/** Money that moved: how, what became of it, and what staff can do about it. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { Lines } from "#components/Lines";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Moment, Status } from "#components/Show";
import { InvoiceBadge } from "#components/Status";
import { Rows } from "#components/Table";
import { told } from "#components/Toasts";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import { type BankAccountId, TransactionId } from "#domain/Ids";
import { addressIn } from "#domain/Site";
import { moduleName, paymentName } from "#localization/Cells";

import { addresses, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { History } from "../../History.ts";
import { CustomerLink, InvoiceNumber } from "../../Links.ts";
import { NotesAbout } from "../../NotesAbout.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { contentsText } from "./Debtors.ts";
import { PaymentNote } from "./PaymentNote.ts";
import { RefundForm } from "./RefundForm.ts";
import { StrikePayment } from "./StrikePayment.ts";
import { TransactionForm } from "./TransactionForm.ts";

class GetTransaction extends UiHttpApi.QueryService<GetTransaction>()("staff/GetTransaction", {
  ...queries,
  group: "staffBilling",
  endpoint: "transaction",
}) {}

const Message = UiSchema.TaggedEnum({ Saved: { id: TransactionId }, Refunded: {} });

/** A step of money on its way from a customer to the bank of the operator. */
interface Step {
  readonly name: string;
  readonly on: CalendarDate;
  /** What it is known by, such as a card, and the account of the bank if it is one. */
  readonly document: string;
  readonly account?: BankAccountId;
  readonly amount: string;
}

const { Transaction: address } = Router.navigable(StaffRoute);

export const Transaction = Html.component({
  name: "Transaction",
  props: Schema.Struct({ route: StaffRoute.subset(["Transaction"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { transaction: { query: GetTransaction, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      // What was put right may be another entry from now on.
      Saved: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
      Refunded: ($) =>
        $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)).send(
          ToastProvider,
          told($.reads.words.messages.common.saved),
        ),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document, vocabulary } = messages;
      const { billing, frame, titles } = texts;
      const own = billing.money;
      const { params, search } = h.props.route;
      const back = StaffRoute.Transaction.href({ params });

      return LoadedPage(h, words, h.queries.transaction, (transaction) => {
        const { admin, amount, arrival, credit, customer, fee, gateway, id, invoices, kind, method, note } =
          transaction;
        const { paidOn, reference, refundable, related, settlement, startedBy, taken } = transaction;
        const { currency } = amount;
        const money = (part: typeof amount.amount) => format.money({ amount: part, currency });
        const isWhole = kind === "payment" || kind === "payout";
        const canMove = visit.may("billing.refunds");
        // What a provider told, and what an accountant has, is as it is but for the note.
        const canEdit =
          isWhole &&
          !transaction.isStruck &&
          ((canMove && transaction.isCorrectable) || (transaction.isEditable && visit.may("billing.change")));

        const refundOf = (invoice: (typeof invoices)[number]) =>
          StaffRoute.Invoice.href({ params: { id: invoice.id }, search: { refund: id } });
        // Each part goes back from where it went: from the invoice that got it, or from here if none did.
        const refunds = canMove
          ? [
              ...(refundable > 0 ? [StaffRoute.Transaction.href({ params, search: { form: "refund" } })] : []),
              ...Array.map(
                Array.filter(invoices, (invoice) => invoice.refundable > 0),
                refundOf,
              ),
            ]
          : [];
        const [refund] = refunds;

        const steps: Array.NonEmptyReadonlyArray<Step> = [
          {
            name: kind === "payment" ? own.steps.paid : vocabulary.transactionKind[kind],
            on: paidOn,
            document: paymentName({ gateway, method }, words.naming),
            amount: format.money(amount),
          },
          ...(taken === null
            ? []
            : [
                {
                  name: own.taken,
                  on: paidOn,
                  document: format.exchangeRate(taken.rate),
                  amount: format.money(taken.amount),
                },
              ]),
          ...(fee.amount === 0
            ? []
            : [{ name: billing.fee, on: paidOn, document: "", amount: money(Amount.negate(fee.amount)) }]),
          ...(settlement === null
            ? []
            : [
                {
                  name: own.steps.settlement,
                  on: settlement.day,
                  document: own.settledWith(settlement.reference, format.count(settlement.payments)),
                  amount: format.money(settlement.amount),
                },
              ]),
          ...(arrival === null
            ? []
            : [
                {
                  name: own.steps.arrival,
                  on: arrival.bookedOn,
                  document: arrival.account.name,
                  account: arrival.account.id,
                  amount: format.money(arrival.amount),
                },
              ]),
        ];

        const creditName = credit < 0 ? document.fromCredit : document.toCredit;

        const isEditing = search.form === "edit" && canEdit;
        const isRefunding = search.form === "refund" && refundable > 0 && canMove;
        return Page(h, {
          props: { title: document.numbered(vocabulary.transactionKind[kind], reference) },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: transaction.isStruck
                    ? Status(h, "quiet", own.struck)
                    : kind === "payment" && Status(h, "good", own.arrived),
                  actions: [
                    refunds.length === 1 &&
                      refund !== undefined &&
                      LinkButton(h, { label: billing.refunding.title, href: refund }),
                    canEdit &&
                      LinkButton(h, {
                        label: common.edit,
                        href: StaffRoute.Transaction.href({ params, search: { form: "edit" } }),
                      }),
                    isWhole &&
                      !transaction.isStruck &&
                      !canEdit &&
                      StrikePayment(h, { props: { id, reference }, onEmit: { Struck: () => Message.Saved({ id }) } }),
                    kind === "payment" &&
                      !transaction.isStruck &&
                      LinkButton(h, {
                        label: document.receipt,
                        icon: "download",
                        href: addressIn(visit.site, addresses.staffDocuments.receipt({ params: { id } })),
                      }).attrs({ rel: "external", download: "" }),
                  ],
                  figures: Figures(h, [
                    [titles.Customer, CustomerLink(h, words, visit, customer)],
                    [
                      document.day,
                      // What staff have noted has moved on a day, and what a provider told of at a time.
                      admin === null && format.dayOf(transaction.createdAt) === paidOn
                        ? Moment(h, words, transaction.createdAt)
                        : Day(h, words, paidOn),
                    ],
                    [
                      document.method,
                      method === ""
                        ? moduleName(gateway, words.naming)
                        : document.moved(moduleName(gateway, words.naming), method),
                    ],
                    [own.notedBy, admin],
                    [
                      own.startedBy,
                      admin !== null || startedBy === null
                        ? null
                        : startedBy === "wsctl"
                          ? own.automatic
                          : vocabulary.actorKind[startedBy === "staff" ? "admin" : startedBy],
                    ],
                    [
                      own.refundable,
                      kind === "payment" && !transaction.isStruck
                        ? money(Amount.sumAll([refundable, ...Array.map(invoices, (invoice) => invoice.refundable)]))
                        : null,
                    ],
                    [document.amount, format.money(amount)],
                  ]),
                  aside: [
                    visit.may("billing.change")
                      ? PaymentNote(h, { props: { transaction } })
                      : note !== "" && Part(h, { title: billing.internalNote }, h.p.class("written").children(note)),
                    History(h, { props: { kind: "Payment", id } }),
                    CustomerBeside(h, { props: { customer } }),
                    NotesAbout(h, { props: { about: { _tag: "Payment", id } } }),
                  ],
                },
                Part(
                  h,
                  { title: own.settlement },
                  Rows(h, words, {
                    rows: steps,
                    key: ({ name }) => name,
                    columns: [
                      { name: document.step, cell: ({ name }) => name },
                      { name: document.day, cell: ({ on }) => Day(h, words, on) },
                      {
                        name: own.document,
                        cell: (step) =>
                          step.account === undefined
                            ? step.document
                            : h.a
                                .attr(
                                  "href",
                                  StaffRoute.BankEntries.href({
                                    search: { accountId: step.account, state: "matched" },
                                  }),
                                )
                                .children(step.document),
                      },
                      { name: document.amount, isNumber: true, cell: (step) => step.amount },
                    ],
                  }),
                ),
                (Array.isReadonlyArrayNonEmpty(invoices) || credit !== 0) &&
                  Part(
                    h,
                    { title: billing.bank.target },
                    Array.isReadonlyArrayNonEmpty(invoices)
                      ? Rows(h, words, {
                          rows: invoices,
                          key: (invoice) => invoice.id,
                          columns: [
                            { name: titles.Invoice, cell: (invoice) => InvoiceNumber(h, words, visit, invoice) },
                            { name: document.description, cell: ({ contents }) => contentsText(words, contents) },
                            { name: texts.sales.state, cell: ({ status }) => InvoiceBadge(h, words, status) },
                            {
                              name: document.amount,
                              isNumber: true,
                              cell: (invoice) =>
                                h.div.children(
                                  money(invoice.amount),
                                  refunds.length > 1 &&
                                    invoice.refundable > 0 &&
                                    h.div.children(
                                      h.a.attr("href", refundOf(invoice)).children(billing.refunding.title),
                                    ),
                                ),
                            },
                          ],
                          total: [money(credit)],
                          totalName: creditName,
                        })
                      : Lines(h, null, [{ key: "credit", name: creditName, end: money(credit) }]),
                  ),
                Array.isReadonlyArrayNonEmpty(related) &&
                  Part(
                    h,
                    { title: frame.related },
                    Rows(h, words, {
                      rows: related,
                      key: (one) => one.id,
                      columns: [
                        { name: document.day, cell: (one) => Day(h, words, one.paidOn) },
                        {
                          name: document.reference,
                          cell: (one) =>
                            h.a
                              .attr("href", StaffRoute.Transaction.href({ params: { id: one.id } }))
                              .children(document.numbered(vocabulary.transactionKind[one.kind], one.reference)),
                        },
                        { name: document.amount, isNumber: true, cell: (one) => money(one.amount) },
                      ],
                    }),
                  ),
              ),
              Front(h, {
                props: {
                  name: "form",
                  title: isEditing ? own.edit : isRefunding ? billing.refunding.title : null,
                },
                slots: {
                  form: isEditing
                    ? TransactionForm(h, {
                        props: { transaction },
                        onEmit: { Saved: (saved) => Message.Saved({ id: saved.id }) },
                      })
                    : isRefunding
                      ? RefundForm(h, {
                          props: { id, gateway, refundable, currency, invoiceId: null, back },
                          onEmit: { Sent: () => Message.Refunded() },
                        })
                      : null,
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetTransaction.layer));
