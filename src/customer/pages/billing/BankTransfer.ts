/**
 * Where the money goes of whoever pays by transfer, each part to be copied, and that it is on its way. The customer sees
 * it, and whoever pays for them with a link. Only the customer takes back what was announced.
 */
import { Array, Option, Redacted, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Detail, Part } from "#components/Record";
import { Day, Facts } from "#components/Show";
import { HoldBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { BankTransfer as TransferView } from "#domain/BankTransfers";
import { JointPaymentId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { moduleName, ownWayName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { payLink } from "./PayLink.ts";
import {
  AnnounceTransfer,
  GetTransfer,
  Payee,
  Remarks,
  TransferCode,
  Transferred,
  Withdraw,
  WithdrawTransfer,
} from "./Transferring.ts";

class AnnounceSharedTransfer extends UiHttpApi.CommandService<AnnounceSharedTransfer>()(
  "customer/AnnounceSharedTransfer",
  { ...commands, group: "paymentLinks", endpoint: "announceTransfer" },
) {}

const Announce = Action.make("AnnounceTransfer", Transferred, {
  command: AnnounceTransfer,
  args: (params) => ({ params }),
});
const SharedSubject = Schema.Struct({ token: Schema.RedactedFromValue(Schema.String), gateway: GatewayName });
const AnnounceShared = Action.make("AnnounceSharedTransfer", SharedSubject, {
  command: AnnounceSharedTransfer,
  args: (params) => ({ params }),
});

/** What both pages show, and what can be done on each. */
export const TransferDetails = Html.component({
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
      const { id, invoices, isAnnounced, owed, waitsUntil, way } = transfer;
      const { gateway } = way;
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
                TransferCode(h, texts, transfer),
                waitsUntil !== null &&
                  Part(
                    h,
                    { title: isAnnounced ? vocabulary.hold.Transfer : own.transfer.announce },
                    Facts(h, [[own.transfer.until, Day(h, words, waitsUntil)]]),
                  ),
              ],
            },
            h.div.class("card").children(Payee(h, words, texts, transfer)),
            Remarks(h, words, transfer),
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
      LoadedPage(h, h.reads.words, h.queries.transfer, (transfer) =>
        TransferDetails(h, { props: { transfer, token: null } }),
      ),
  })
  .pipe(Component.provide(GetTransfer.layer));
