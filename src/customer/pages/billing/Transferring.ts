/**
 * What the page of a transfer and the one of an order have in common: where the money goes, and that somebody has said
 * that it is on its way.
 */
import { Array, Option, pipe, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { foreign, Prose } from "#components/Prose";
import { QrCode } from "#components/QrCode";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import { type BankTransfer, codeOf, copied, grouped, hasIban } from "#domain/BankTransfers";
import { PayableId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands, queries } from "../../Client.ts";

export class GetTransfer extends UiHttpApi.QueryService<GetTransfer>()("customer/GetTransfer", {
  ...queries,
  group: "billing",
  endpoint: "transfer",
}) {}
export class AnnounceTransfer extends UiHttpApi.CommandService<AnnounceTransfer>()("customer/AnnounceTransfer", {
  ...commands,
  group: "billing",
  endpoint: "announceTransfer",
}) {}
export class WithdrawTransfer extends UiHttpApi.CommandService<WithdrawTransfer>()("customer/WithdrawTransfer", {
  ...commands,
  group: "billing",
  endpoint: "withdrawTransfer",
}) {}

/** What is paid, and in which way. */
export const Transferred = Schema.Struct({ id: PayableId, gateway: GatewayName });

export const Withdraw = Action.make("WithdrawTransfer", Transferred, {
  command: WithdrawTransfer,
  args: (params) => ({ params }),
});

/**
 * Each part to be copied by itself. What is written on the transfer comes first and is the largest, since the operator
 * finds the money by it.
 */
export const Payee = <M>(
  h: Html.H<M>,
  { format, messages: { document } }: Wording,
  { billing: { invoice: own } }: Pick<CustomerTexts, "billing">,
  { amount, payee, reference }: BankTransfer,
) => {
  const parts = pipe(
    [
      { key: "reference", name: own.transfer.reference, text: reference, copied: reference },
      { key: "amount", name: document.amount, text: format.money(amount), copied: format.amount(amount) },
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
    ],
    Array.filter((part) => part.text !== ""),
  );
  return h.dl
    .class("payee")
    .children(
      ...Array.map(parts, ({ key, name, ...part }) =>
        h.div.key(key).children(h.dt(name), h.dd.children(Copyable(h, { key, props: part }))),
      ),
    );
};

/** What the operator says about it besides, if anything. */
export const Remarks = <M>(h: Html.H<M>, words: Wording, { text }: BankTransfer) => {
  const said = words.find(text);
  return said === undefined
    ? null
    : h.div.class("card").attr("lang", foreign(words, said)).children(Prose(h, said.text));
};

/** The same for the app of a bank, if there is a code for it. */
export const TransferCode = <M>(
  h: Html.H<M>,
  { billing: { invoice: own } }: Pick<CustomerTexts, "billing">,
  transfer: BankTransfer,
) =>
  Option.match(codeOf(transfer), {
    onNone: () => null,
    onSome: (code) => Part(h, { title: own.transfer.code }, QrCode(h, { label: own.transfer.code, text: code })),
  });
