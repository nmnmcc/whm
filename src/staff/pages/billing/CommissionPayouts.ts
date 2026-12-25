/** The form that pays commission to affiliates, to one as to many: to each in their way, and with the files for the bank. */
import { Array, Option, pipe, Record, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import {
  AffiliateEntry,
  type CommissionPayout,
  CommissionPayouts as Payouts,
  type CommissionWay,
} from "#domain/Affiliates";
import * as Amount from "#domain/Amount";
import type { Money } from "#domain/Money";
import { Refusals } from "#domain/Several";
import { addressIn } from "#domain/Site";

import { addresses, commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class PayAffiliates extends UiHttpApi.CommandService<PayAffiliates>()("staff/PayAffiliates", {
  ...commands,
  group: "staffAffiliates",
  endpoint: "pay",
}) {}

const PayoutsForm = Form.make("PayoutsForm", {
  input: Payouts,
  command: PayAffiliates,
  args: (payload) => ({ payload }),
});

const read = Schema.decodeOption(Payouts.fields.payouts);
const dayIn = Schema.decodeOption(Payouts.fields.paidOn);

const Message = UiSchema.TaggedEnum({ Sent: { refused: Refusals(Schema.String) } });

/** Whether an affiliate has something to be paid. */
export const isPayable = ({ payable }: Pick<AffiliateEntry, "payable">) => payable.amount > 0;

/** All that some affiliates have to get, in the currency of each. */
export const totalsOf = (entries: ReadonlyArray<Pick<AffiliateEntry, "payable">>): ReadonlyArray<Money> =>
  pipe(
    Array.map(entries, Struct.get("payable")),
    Array.groupBy(({ currency }) => currency.code),
    Record.values,
    Array.map((sums) => ({
      amount: Amount.sumAll(Array.map(sums, Struct.get("amount"))),
      currency: sums[0].currency,
    })),
  );

export const CommissionPayouts = Html.component({
  name: "CommissionPayouts",
  props: Schema.Struct({ affiliates: Schema.NonEmptyArray(AffiliateEntry), back: Schema.String }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($, sent) => $.set(null).emit(sent),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { document } = messages;
      const { affiliate, affiliates: own, money, refunding } = texts.billing;
      const { affiliates, back } = h.props;
      const ways = { credit: own.credit, bank: own.bank, elsewhere: own.elsewhere };
      const known = ({ id }: Pick<typeof CommissionPayout.Encoded, "id">) =>
        Array.findFirst(affiliates, (one) => one.id === id);

      return PayoutsForm(h, {
        // Whoever was paid is not in the list any more.
        key: Array.join(Array.map(affiliates, Struct.get("id")), " "),
        props: {
          subject: null,
          initial: {
            payouts: Array.map(affiliates, ({ account, id, payable }) => ({
              id,
              amount: payable.amount,
              way: account === null ? ("credit" as const) : ("bank" as const),
            })),
            reference: "",
            paidOn: today,
          },
          success: null,
        },
        onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { value } = form.whole;
          const draft = read(value.payouts);
          const isSentTo = Array.some(value.payouts, ({ way }) => way !== "credit");
          /** Who gets it in one way, with the amounts that stand in the form. */
          const getting = (...asked: ReadonlyArray<CommissionWay>) =>
            pipe(
              Array.flatten(Option.toArray(draft)),
              Array.filter(({ way }) => Array.contains(asked, way)),
              Array.flatMap((payout) =>
                Option.match(known(payout), {
                  onNone: () => [],
                  onSome: ({ account, id, payable: { currency } }) => [
                    { id, account, payable: { amount: payout.amount, currency } },
                  ],
                }),
              ),
            );
          const sum = (...asked: ReadonlyArray<CommissionWay>) =>
            format.list(Array.map(totalsOf(getting(...asked)), format.money));
          const transfers = getting("bank");
          const query = {
            affiliates: Array.map(transfers, Struct.get("id")),
            amounts: Array.map(transfers, ({ payable }) => payable.amount),
            reference: value.reference,
            paidOn: Option.getOrElse(dayIn(value.paidOn), () => today),
          };
          const file = (label: string, href: string) =>
            h.a
              .key(label)
              .attrs({ href: addressIn(visit.site, href), download: "" })
              .children(label);

          return fields.form(
            ...Array.flatMap(Form.entriesOf(fields.cell("payouts")), (payout) =>
              Option.match(known(payout.value), {
                onNone: () => [],
                onSome: ({ account, customer, payable: { currency } }) => [
                  h.div
                    .key(payout.path)
                    .class("form-pairs")
                    .children(
                      fields.group(
                        payout.path,
                        {
                          label: customer.name,
                          hint: account === null ? undefined : `${account.holder} · ${account.ending}`,
                        },
                        fields.select(Form.at(payout, "way"), {
                          label: own.way,
                          options: pipe(
                            ["credit", "bank", "elsewhere"] as const,
                            Array.filter((way) => way !== "bank" || account !== null),
                            Array.map((way) => ({ value: way, label: ways[way] })),
                          ),
                        }),
                        fields.amount(Form.at(payout, "amount"), currency, { label: document.amount }),
                      ),
                    ),
                ],
              }),
            ),
            isSentTo &&
              h.div
                .key("sent")
                .class("form-pairs")
                .children(
                  h.div.class("stack").children(
                    fields.text(fields.cell("reference"), {
                      label: document.reference,
                      hint: refunding.externalHint,
                    }),
                    fields.day(fields.cell("paidOn"), { label: money.paidOn }),
                  ),
                ),
            Array.isReadonlyArrayNonEmpty(transfers) &&
              h.div
                .key("files")
                .class("row")
                .children(
                  Array.every(transfers, ({ account }) => account?.isSepa === true) &&
                    file(own.sepaFile, addresses.staffAffiliates.transfers({ query })),
                  file(own.table, addresses.staffAffiliates.transfersTable({ query })),
                ),
            Option.isSome(draft) &&
              Effects(h, words, [
                ...Array.flatMap(["bank", "elsewhere", "credit"] as const, (way) =>
                  Array.isReadonlyArrayEmpty(getting(way))
                    ? []
                    : [
                        {
                          icon: way === "credit" ? ("currency" as const) : ("payment" as const),
                          name: ways[way],
                          end: sum(way),
                        },
                      ],
                ),
                {
                  icon: "mail",
                  name: own.mails,
                  end: format.number(getting("credit", "bank").length),
                },
              ]),
            fields.finish(Option.isSome(draft) ? own.pay(sum("bank", "credit", "elsewhere")) : affiliate.settle, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(PayAffiliates.layer));
