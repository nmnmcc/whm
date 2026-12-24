/**
 * Where the money goes of whoever pays by transfer, each part to be copied, and that it is on its way. The customer sees
 * it, and whoever pays for them with a link. Only the customer takes back what was announced.
 */
import { Array, Option, pipe, Redacted, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign, Prose } from "#components/Prose";
import { QrCode } from "#components/QrCode";
import { Detail, Part } from "#components/Record";
import { Day, Facts } from "#components/Show";
import { HoldBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { BankTransfer as TransferView, codeOf, copied, grouped, hasIban } from "#domain/BankTransfers";
import { JointPaymentId, PayableId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { moduleName, ownWayName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { payLink } from "./PayLink.ts";

class GetTransfer extends UiHttpApi.QueryService<GetTransfer>()("customer/GetTransfer", {
  ...queries,
  group: "billing",
  endpoint: "transfer",
}) {}
class AnnounceTransfer extends UiHttpApi.CommandService<AnnounceTransfer>()("customer/AnnounceTransfer", {
  ...commands,
  group: "billing",
  endpoint: "announceTransfer",
}) {}
class WithdrawTransfer extends UiHttpApi.CommandService<WithdrawTransfer>()("customer/WithdrawTransfer", {
  ...commands,
  group: "billing",
  endpoint: "withdrawTransfer",
}) {}

class GetSharedTransfer extends UiHttpApi.QueryService<GetSharedTransfer>()("customer/GetSharedTransfer", {
  ...queries,
  group: "paymentLinks",
  endpoint: "transfer",
}) {}
class AnnounceSharedTransfer extends UiHttpApi.CommandService<AnnounceSharedTransfer>()(
  "customer/AnnounceSharedTransfer",
  { ...commands, group: "paymentLinks", endpoint: "announceTransfer" },
) {}

const Subject = Schema.Struct({ id: PayableId, gateway: GatewayName });

const Announce = Action.make("AnnounceTransfer", Subject, {
  command: AnnounceTransfer,
  args: (params) => ({ params }),
});
const Withdraw = Action.make("WithdrawTransfer", Subject, {
  command: WithdrawTransfer,
  args: (params) => ({ params }),
});
const SharedSubject = Schema.Struct({ token: Schema.RedactedFromValue(Schema.String), gateway: GatewayName });
const AnnounceShared = Action.make("AnnounceSharedTransfer", SharedSubject, {
  command: AnnounceSharedTransfer,
  args: (params) => ({ params }),
});

/** What both pages show, and what can be done on each. */
const Details = Html.component({
  name: "BankTransferDetails",
  props: Schema.Struct({
    transfer: TransferView,
    /** With what it is paid if not by the customer. */
    token: Schema.NullOr(Schema.String),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, naming } = words;
      const { document, vocabulary } = words.messages;
      const { invoice: own, invoices: list } = texts.billing;
      const { token, transfer } = h.props;
      const { amount, id, invoices, isAnnounced, owed, payee, reference, text, waitsUntil, way } = transfer;
      const { gateway } = way;
      const said = words.find(text);
      const code = codeOf(transfer);
      const parts = pipe(
        [
          ...(payee === null
            ? []
            : [
                { key: "holder", name: own.transfer.holder, text: payee.holder, copied: payee.holder },
                {
                  key: "number",
                  name: hasIban(payee) ? own.transfer.iban : own.transfer.account,
                  text: grouped(payee.number),
                  copied: copied(payee.number),
                },
                { key: "bic", name: "BIC", text: payee.bic, copied: payee.bic },
                { key: "bank", name: own.transfer.bank, text: payee.bank, copied: payee.bank },
              ]),
          { key: "amount", name: document.amount, text: format.money(amount), copied: format.amount(amount) },
          { key: "reference", name: own.transfer.reference, text: reference, copied: reference },
        ],
        Array.filter((part) => part.text !== ""),
      );
      const back = () => {
        if (token !== null) return CustomerRoute.SharedPayment.href({ params: { token } });
        const alone = Array.findFirst(invoices, (invoice) => invoice.id === id);
        return Option.match(alone, {
          onNone: () => CustomerRoute.JointPayment.href({ params: { id: JointPaymentId.make(id) } }),
          onSome: (invoice) => payLink(invoice.id),
        });
      };
      const Announcing = () => {
        const button = { label: own.transfer.announce, look: "main" } as const;
        return token === null
          ? Announce(h, { key: "announce", props: { subject: { id, gateway }, ...button } })
          : AnnounceShared(h, {
              key: "announce",
              props: { subject: { token: Redacted.make(token), gateway }, ...button },
            });
      };

      return Page(h, {
        props: { title: ownWayName(way, words) ?? moduleName(way.gateway, naming) },
        view: (page) =>
          Detail(
            h,
            {
              title: page.title(h.h1),
              state: isAnnounced ? HoldBadge(h, words, "Transfer") : null,
              actions: [
                isAnnounced &&
                  token === null &&
                  Withdraw(h, {
                    key: "withdraw",
                    props: { subject: { id, gateway }, label: own.transfer.withdraw },
                  }),
                !isAnnounced && waitsUntil !== null && Announcing(),
                !isAnnounced && LinkButton(h, { label: own.transfer.otherWays, href: back() }),
              ],
              aside: [
                Option.isSome(code) &&
                  Part(h, { title: own.transfer.code }, QrCode(h, { label: own.transfer.code, text: code.value })),
                waitsUntil !== null &&
                  Part(
                    h,
                    { title: isAnnounced ? vocabulary.hold.Transfer : own.transfer.announce },
                    Facts(h, [[own.transfer.until, Day(h, words, waitsUntil)]]),
                  ),
              ],
            },
            h.div
              .class("card")
              .children(
                h.dl
                  .class("payee")
                  .children(
                    ...Array.map(parts, ({ key, name, ...part }) =>
                      h.div.key(key).children(h.dt(name), h.dd.children(Copyable(h, { key, props: part }))),
                    ),
                  ),
              ),
            said !== undefined && h.div.class("card").attr("lang", foreign(words, said)).children(Prose(h, said.text)),
            Part(
              h,
              { title: texts.titles.Invoices },
              Table(h, words, {
                rows: invoices,
                key: (invoice) => invoice.id,
                empty: { add: null },
                columns: [
                  {
                    name: list.invoice,
                    cell: ({ id: billed, number }) =>
                      token === null
                        ? h.a.attr("href", CustomerRoute.Invoice.href({ params: { id: billed } })).children(number)
                        : number,
                  },
                  { name: document.dueOn, cell: ({ dueOn }) => Day(h, words, dueOn) },
                  { name: document.balance, cell: ({ balance }) => format.money(balance), isNumber: true },
                ],
                sums: [{ label: document.balance, value: format.money(owed), isTotal: true }],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([AnnounceTransfer.layer, AnnounceSharedTransfer.layer, WithdrawTransfer.layer]));

export const BankTransfer = Html.component({
  name: "BankTransfer",
  props: Schema.Struct({ route: CustomerRoute.subset(["BankTransfer"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { transfer: { query: GetTransfer, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      LoadedPage(h, h.reads.words, h.queries.transfer, (transfer) => Details(h, { props: { transfer, token: null } })),
  })
  .pipe(Component.provide(GetTransfer.layer));

export const SharedTransfer = Html.component({
  name: "SharedTransfer",
  props: Schema.Struct({ route: CustomerRoute.subset(["SharedTransfer"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    transfer: {
      query: GetSharedTransfer,
      args: ({
        props: {
          route: { params },
        },
      }) => ({ params: { ...params, token: Redacted.make(params.token) } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      LoadedPage(h, h.reads.words, h.queries.transfer, (transfer) =>
        Details(h, { props: { transfer, token: h.props.route.params.token } }),
      ),
  })
  .pipe(Component.provide(GetSharedTransfer.layer));
