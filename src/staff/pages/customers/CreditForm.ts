/** The form in front of a page with which staff give credit, take it, or have the customer pay for it, and what comes of that. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close } from "#components/Front";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { Consequence } from "#domain/Consequences";
import { CreditCause, CreditChange } from "#domain/Credit";
import { CustomerId, InvoiceId } from "#domain/Ids";
import { Money } from "#domain/Money";
import { noNumber } from "#domain/Problem";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class AdjustCredit extends UiHttpApi.CommandService<AdjustCredit>()("staff/AdjustCredit", {
  ...commands,
  group: "staffBilling",
  endpoint: "adjustCredit",
}) {}
class ForeseeCredit extends UiHttpApi.QueryService<ForeseeCredit>()("staff/ForeseeCredit", {
  ...queries,
  group: "staffBilling",
  endpoint: "foreseeCredit",
}) {}

const ChangeForm = Form.about("CreditForm", CustomerId, {
  input: CreditChange,
  command: AdjustCredit,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

type Written = typeof CreditChange.Encoded;

/** The same change in another way. What that has no place for is forgotten. */
const turned = (written: Written, tag: Written["_tag"]): Written => {
  const { amount, cause, note, notify } = { cause: "compensation" as const, note: "", notify: false, ...written };
  return {
    Given: { _tag: "Given" as const, amount, cause, note, notify },
    Taken: { _tag: "Taken" as const, amount, note, notify },
    Invoiced: { _tag: "Invoiced" as const, amount },
  }[tag];
};

/** What a change would bring with it, once somebody has written enough and paused for a moment. */
const Foreseen = Html.component({
  name: "ForeseenCredit",
  props: Schema.Struct({ id: CustomerId, change: Schema.NullOr(CreditChange) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    found: {
      query: ForeseeCredit,
      args: ({ props: { change, id } }) => (change === null ? undefined : { params: { id }, payload: change }),
      debounce: "400 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries: { found } }) => ({ found }) });

const read = Schema.decodeOption(CreditChange);
/** Before somebody says why, it can be foreseen already what becomes of the money. */
const isAmount = Schema.is(Amount.Positive);

const Message = UiSchema.TaggedEnum({ Sent: { invoice: Schema.NullOr(InvoiceId) } });

const { Invoice: address } = Router.navigable(StaffRoute);

export const CreditForm = Html.component({
  name: "CreditForm",
  props: Schema.Struct({ id: CustomerId, credit: Money, unpaid: Money, back: Schema.String }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: {
      Sent: ($, { invoice }) =>
        $.run(
          invoice === null
            ? Close.make({ name: "form" }).pipe(Command.asNoop)
            : address.push({ params: { id: invoice } }).pipe(Command.asNoop),
        ),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { back, credit, id, unpaid } = h.props;
      const { format, messages } = words;
      const { credit: own } = texts.customers;
      const { currency } = credit;
      const money = (amount: Amount.Amount) => format.money({ amount, currency });
      return ChangeForm(h, {
        props: { subject: id, initial: turned({ _tag: "Invoiced", amount: noNumber }, "Given") },
        onEmit: { Sent: ({ result }) => Message.Sent({ invoice: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { path, set, value: written } = form.whole;
          const change = Option.getOrNull(
            read(written._tag === "Invoiced" ? written : { ...written, note: written.note || "–" }),
          );
          const kind: Form.Cell<Written["_tag"], Written> = {
            path: "_tag",
            value: written._tag,
            set: (tag) => set(turned(written, tag)),
          };
          return Foreseen(h, {
            props: { id, change },
            view: ({ found }) => {
              const used = Array.filter(
                change === null ? [] : Option.getOrElse(AsyncResult.value(found), () => []),
                Consequence.guards.Settled,
              );
              const paid = Amount.sumAll(Array.map(used, ({ from, to }) => Amount.subtract(from.amount, to.amount)));
              const amount = isAmount(written.amount) ? written.amount : Amount.zero;
              const added = written._tag === "Taken" ? Amount.negate(amount) : amount;
              const left = Amount.subtract(Amount.sum(credit.amount, added), paid);
              const line = (name: string, value: Amount.Amount) =>
                h.li.key(name).children(h.span(name), h.span.class("number").children(money(value)));
              return fields.form(
                fields.segments(kind, {
                  label: own.kind,
                  options: Array.map(["Given", "Taken", "Invoiced"] as const, (value) => ({
                    value,
                    label: own.kinds[value],
                  })),
                }),
                h.div.class("columns columns-s").children(
                  fields.amount(fields.cell("amount"), currency, { label: own.amount }),
                  written._tag === "Given" &&
                    fields.select(Form.at({ path, set, value: written }, "cause"), {
                      label: own.cause,
                      options: Array.map(CreditCause.literals, (value) => ({
                        value,
                        label: messages.vocabulary.creditCause[value],
                      })),
                    }),
                ),
                written._tag === "Invoiced"
                  ? h.p.class("faint").children(own.billAbout)
                  : fields.text(Form.at({ path, set, value: written }, "note"), {
                      label: own.note,
                      hint: own.noteHint,
                    }),
                written._tag !== "Invoiced" &&
                  h.div
                    .attr("role", "status")
                    .children(
                      h.ul
                        .class("brief")
                        .children(
                          line(own.before, credit.amount),
                          line(own.kinds[written._tag], added),
                          ...Array.map(used, ({ from, invoice, to }) =>
                            line(own.used(invoice.number ?? ""), Amount.subtract(to.amount, from.amount)),
                          ),
                        ),
                      h.p
                        .class("sum-total")
                        .children(h.span(own.after), h.strong.class("figure").children(money(left))),
                    ),
                written._tag !== "Invoiced" &&
                  fields.checkbox(Form.at({ path, set, value: written }, "notify"), { label: own.notify }),
                h.div.attr("role", "status").children(
                  Consequences(
                    h,
                    words,
                    texts,
                    found,
                    paid > 0
                      ? [
                          {
                            icon: "customer",
                            name: own.unpaid,
                            before: format.money(unpaid),
                            end: money(Amount.subtract(unpaid.amount, paid)),
                          },
                        ]
                      : [],
                  ),
                ),
                fields.finish(messages.common.save, back),
              );
            },
          });
        },
      });
    },
  })
  .pipe(Component.provide([AdjustCredit.layer, ForeseeCredit.layer, Close.layer]));
