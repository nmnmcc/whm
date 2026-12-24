/** Where somebody pays invoices of a customer who has sent them a link: which they are, until when, and how. */
import { Array, Redacted, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton, LinkButton } from "#components/Button";
import { ElectronicLinks } from "#components/Electronic";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { isReceived } from "#domain/Electronic";
import type { SharedInvoice, SharedPayment as Shared } from "#domain/PaymentLinks";
import { addressIn } from "#domain/Site";
import { purchasesName } from "#localization/Purchases";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Payment } from "./Payment.ts";

class GetSharedPayment extends UiHttpApi.QueryService<GetSharedPayment>()("customer/GetSharedPayment", {
  ...queries,
  group: "paymentLinks",
  endpoint: "view",
}) {}
/** The same while the payment is on its way. */
class AwaitSharedPayment extends UiHttpApi.QueryService<AwaitSharedPayment>()("customer/AwaitSharedPayment", {
  ...queries,
  group: "paymentLinks",
  endpoint: "view",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && (result.value._tag !== "Open" || result.value.ways === null)
      ? undefined
      : "5 seconds",
}) {}

const Message = UiSchema.TaggedEnum({ Begun: {}, Paid: {} });

type Open = Extract<Shared, { _tag: "Open" }>;

const { SharedPayment: address } = Router.navigable(CustomerRoute);

const asked = ({ params }: Extract<CustomerRoute, { _tag: "SharedPayment" }>) => ({
  params: { token: Redacted.make(params.token) },
});

export const SharedPayment = Html.component({
  name: "SharedPayment",
  props: Schema.Struct({ route: CustomerRoute.subset(["SharedPayment"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    shared: {
      query: GetSharedPayment,
      args: ({ props: { route } }) => (route.search.payment === "pending" ? undefined : asked(route)),
    },
    awaited: {
      query: AwaitSharedPayment,
      args: ({ props: { route } }) => (route.search.payment === "pending" ? asked(route) : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Begun: ($) =>
        $.run(address.replace({ params: $.props.route.params, search: { payment: "pending" } }).pipe(Command.asNoop)),
      Paid: ($) => $.run(address.replace({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { site } = visit;
      const { format } = words;
      const { document } = words.messages;
      const { invoice, invoices: list, joint, owed, share: own } = texts.billing;
      const { params, search } = h.props.route;
      const token = Redacted.make(params.token);
      const isPending = search.payment === "pending";
      const payee = [own.payee, site.companyName] as const;

      /** What became of the last attempt, or why nothing is to be paid now. */
      const notice = ({ ways }: Pick<Open, "ways">) => {
        if (ways === null) return h.p.class("notice").children(invoice.awaited);
        if (isPending) return h.p.class("notice notice-warn").children(invoice.pending);
        return search.payment === "failed" ? h.p.class("notice notice-bad").children(invoice.failed) : null;
      };

      return LoadedPage(h, words, isPending ? h.queries.awaited : h.queries.shared, (shared) =>
        Page(h, {
          props: { title: texts.titles.SharedPayment, isPrivate: true },
          view: (page) => {
            const title = page.title(h.h1);
            if (shared._tag === "Over") {
              return h.section
                .class("stack stack-l")
                .children(title, h.p.class("notice").children(own.over), Figures(h, [payee]));
            }
            if (shared._tag === "Paid") {
              return h.section
                .class("stack stack-l")
                .children(
                  title,
                  h.p.class("notice notice-good").attr("role", "status").children(joint.paid),
                  Figures(h, [
                    [own.customer, shared.customer],
                    payee,
                    [texts.titles.Invoices, format.list(shared.numbers)],
                  ]),
                );
            }
            const { balance, customer, id, invoices, note, recipient, transfer, until, ways } = shared;
            const withXml = Array.some(invoices, ({ einvoice }) => isReceived(einvoice));
            return Detail(
              h,
              {
                title,
                actions: [
                  transfer !== null &&
                    LinkButton(h, {
                      label: invoice.transfer.details,
                      href: CustomerRoute.SharedTransfer.href({ params: { ...params, gateway: transfer } }),
                    }),
                  DownloadButton(h, site, {
                    label: invoice.pdf,
                    path: addresses.paymentLinks.documents({ params: { token } }),
                  }),
                ],
                notices: [h.div.attr("role", "status").children(notice(shared))],
                figures: Figures(h, [
                  [own.customer, customer],
                  payee,
                  [texts.titles.Invoices, format.number(invoices.length)],
                  [document.validUntil, Day(h, words, until)],
                  [document.balance, format.money(balance)],
                ]),
                aside: [
                  Part(
                    h,
                    { title: texts.titles.Invoices },
                    Table(h, words, {
                      rows: invoices,
                      key: (one) => one.id,
                      empty: { add: null },
                      columns: [
                        {
                          name: list.invoice,
                          cell: ({ id: billed, number }) =>
                            h.a
                              .attrs({
                                href: addressIn(
                                  site,
                                  addresses.paymentLinks.document({ params: { token, id: billed } }),
                                ),
                                rel: "external",
                                download: "",
                              })
                              .children(number),
                        },
                        { name: owed.contents, cell: ({ about }) => purchasesName(words, about) },
                        ...(withXml
                          ? [
                              {
                                name: invoice.files,
                                cell: ({ einvoice, id: billed }: SharedInvoice) =>
                                  isReceived(einvoice) &&
                                  ElectronicLinks(h, words, (syntax) =>
                                    addressIn(
                                      site,
                                      addresses.paymentLinks.documentXml({ params: { token, id: billed, syntax } }),
                                    ),
                                  ),
                              },
                            ]
                          : []),
                        { name: document.dueOn, cell: ({ dueOn }) => Day(h, words, dueOn) },
                        { name: document.balance, cell: ({ balance: left }) => format.money(left), isNumber: true },
                      ],
                      sums: [{ label: document.balance, value: format.money(balance), isTotal: true }],
                    }),
                  ),
                  note !== null &&
                    h.section
                      .class("card stack")
                      .children(
                        h.div.class("row-apart").children(h.strong(note.from), Moment(h, words, note.at)),
                        h.p.class("written").children(note.text),
                      ),
                ],
              },
              // Whoever waits for a payment shall not pay twice. The ways to pay are back without it in the address.
              ways !== null &&
                !isPending &&
                h.div.class("card").children(
                  Payment(h, {
                    props: {
                      id,
                      about: document.total,
                      balance,
                      ways: { gateways: ways, payMethods: [], credit: Amount.zero },
                      charge: null,
                      back: null,
                      link: { token, recipient },
                    },
                    onEmit: { Begun: () => Message.Begun(), Paid: () => Message.Paid() },
                  }),
                ),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetSharedPayment.layer, AwaitSharedPayment.layer]));
