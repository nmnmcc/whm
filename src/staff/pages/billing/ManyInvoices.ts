/** What staff do with several invoices of the list at once. */
import { Button, LinkButton } from "@nmnmcc/material/Button";
import { PlainTooltip } from "@nmnmcc/material/Tooltip";
import { Array, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { PatchAddress } from "#components/Searching";
import { Words } from "#components/Words";
import { addDays } from "#domain/CalendarDate";
import { PaymentAwaited, usualWait } from "#domain/Hold";
import { CustomerId, InvoiceId } from "#domain/Ids";
import { Deferral, usualDays, Withdrawal } from "#domain/Invoices";
import { Refusals } from "#domain/Several";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import * as Several from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { TimeField } from "./TimeField.ts";

class Resend extends UiHttpApi.CommandService<Resend>()("staff/ResendInvoices", {
  ...commands,
  group: "staffBilling",
  endpoint: "resendSeveral",
}) {}
class Hold extends UiHttpApi.CommandService<Hold>()("staff/HoldInvoices", {
  ...commands,
  group: "staffBilling",
  endpoint: "holdSeveral",
}) {}
class Defer extends UiHttpApi.CommandService<Defer>()("staff/DeferInvoices", {
  ...commands,
  group: "staffBilling",
  endpoint: "deferSeveral",
}) {}
class Cancel extends UiHttpApi.CommandService<Cancel>()("staff/CancelInvoices", {
  ...commands,
  group: "staffBilling",
  endpoint: "cancelSeveral",
}) {}
class Merge extends UiHttpApi.CommandService<Merge>()("staff/MergeChosenInvoices", {
  ...commands,
  group: "staffBilling",
  endpoint: "mergeInvoices",
}) {}

export const ResendInvoices = Several.work("ResendInvoices", InvoiceId, {
  command: Resend,
  args: (invoices) => ({ payload: { invoices } }),
  needs: "billing.change",
}).pipe(Component.provide(Resend.layer));

export const CollectInvoices = Several.work("CollectInvoices", InvoiceId, {
  command: Hold,
  args: (invoices) => ({ payload: { invoices, hold: { _tag: "Collections" as const } } }),
  needs: "billing.change",
}).pipe(Component.provide(Hold.layer));

const Invoices = Schema.Array(InvoiceId);

const DeferForm = Form.about("DeferInvoicesForm", Invoices, {
  input: Deferral,
  command: Defer,
  args: (deferral, invoices) => ({ payload: { invoices, ...deferral } }),
});
const AwaitForm = Form.about("AwaitInvoicesForm", Invoices, {
  input: PaymentAwaited,
  command: Hold,
  args: (hold, invoices) => ({ payload: { invoices, hold } }),
});
const CancelForm = Form.about("CancelInvoicesForm", Invoices, {
  input: Withdrawal,
  command: Cancel,
  args: (withdrawal, invoices) => ({ payload: { invoices, ...withdrawal } }),
});

const Worked = UiSchema.TaggedEnum({ Worked: { refused: Refusals(InvoiceId) } });

/** The ways from what is chosen to the forms that ask once for all of them. */
export const InvoicesForms = Html.component({
  name: "InvoicesForms",
  props: Schema.Struct({
    route: StaffRoute.subset(["Invoices"]),
    invoices: Invoices,
    /** Whether all of them are owed. Drafts can only be cancelled. */
    areOwed: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Worked,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($, { refused }) =>
      $.run(PatchAddress.make({ patch: { form: undefined }, isStep: false }).pipe(Command.asNoop)).send(
        Several.Chosen,
        Several.Worked({ refused }),
      ),
    view: (h) => {
      const { texts, words } = h.reads;
      const { today } = words;
      const { save } = words.messages.common;
      const { invoice: own, many } = texts.billing;
      const { areOwed, invoices: subject, route } = h.props;
      const { form: asked } = route.search;
      const onEmit = {
        Sent: ({ result }: { readonly result: typeof Worked.Type.refused }) => Worked.Worked({ refused: result }),
      };
      const back = StaffRoute.Invoices.href({ search: Struct.omit(route.search, ["form"]) });
      const open = asked === "cancel" || areOwed ? asked : undefined;
      const titles = { defer: own.defer, await: own.await, cancel: many.cancel };
      const opening = (form: keyof typeof titles) =>
        LinkButton(h, {
          label: titles[form],
          color: "outlined",
          href: StaffRoute.Invoices.href({ search: { ...route.search, form } }),
        });

      const form = {
        defer: () =>
          DeferForm(h, {
            props: { subject, initial: { due: addDays(today, usualDays) }, success: null },
            onEmit,
            view: (within) => {
              const fields = Fields.of(h, words, within);
              return fields.form(
                h.p(many.deferHint),
                fields.day(fields.cell("due"), { label: own.deferUntil }),
                fields.finish(save, back),
              );
            },
          }),
        await: () =>
          AwaitForm(h, {
            props: { subject, initial: { _tag: "Payment", until: addDays(today, usualWait) }, success: null },
            onEmit,
            view: (within) => {
              const fields = Fields.of(h, words, within);
              return fields.form(
                h.p(own.awaitHint),
                fields.day(fields.cell("until"), { label: own.awaitUntil, hint: own.awaitUntilHint }),
                fields.finish(save, back),
              );
            },
          }),
        cancel: () =>
          CancelForm(h, {
            props: { subject, initial: { time: "rebilled", reason: "" }, success: null },
            onEmit,
            view: (within) => {
              const fields = Fields.of(h, words, within);
              return fields.form(
                h.p(many.cancelConsequence),
                fields.text(fields.cell("reason"), { label: own.cancelReason, hint: own.cancelReasonHint }),
                TimeField(fields, texts, fields.cell("time"), { label: many.time, hint: many.timeHint }),
                fields.finish(many.cancel, back),
              );
            },
          }),
      };

      return h.div.class("as-is").children(
        areOwed && opening("defer"),
        areOwed && opening("await"),
        h.span.class("danger").children(opening("cancel")),
        Front(h, {
          props: { name: "form", title: open === undefined ? null : titles[open] },
          slots: { form: open === undefined ? null : form[open]() },
        }),
      );
    },
  })
  .pipe(Component.provide([Defer.layer, Hold.layer, Cancel.layer, PatchAddress.layer]));

const MergeButton = Action.make("MergeChosenButton", Schema.Struct({ customerId: CustomerId, invoices: Invoices }), {
  command: Merge,
  args: ({ customerId, invoices }) => ({ params: { id: customerId }, payload: { invoices } }),
  needs: "billing.change",
});

const Merged = UiSchema.TaggedEnum({ Merged: { id: InvoiceId } });
const { Invoice: address } = Router.navigable(StaffRoute);

/** Makes one invoice of those that are chosen, and leads to it. It says why it cannot if they are not of one customer. */
export const MergeChosen = Html.component({
  name: "MergeChosen",
  props: Schema.Struct({
    invoices: Schema.Array(Schema.Struct({ id: InvoiceId, customerId: CustomerId })),
  }),
  model: Schema.Null,
  message: Merged,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
    view: (h) => {
      const { texts, words } = h.reads;
      const { many, merging } = texts.billing;
      const { invoices } = h.props;
      const [one, another] = invoices;
      const label = texts.titles.MergeInvoices;
      const areOfOne = Array.every(invoices, ({ customerId }) => customerId === one?.customerId);
      return one === undefined || another === undefined || !areOfOne
        ? PlainTooltip(h, {
            props: {},
            view: (tooltip) =>
              tooltip
                .anchor(h.span)
                .children(
                  tooltip.trigger(Button(h, { label, color: "outlined", disabled: true, softDisabled: true })),
                  tooltip.positioner(h.div).children(tooltip.popup(h.div).children(many.mergeWhich)),
                ),
          })
        : MergeButton(h, {
            props: {
              subject: { customerId: one.customerId, invoices: Array.map(invoices, ({ id }) => id) },
              label,
              doubt: {
                question: many.mergeQuestion(words.format.number(invoices.length)),
                consequence: merging.hint,
              },
            },
            onEmit: { Done: ({ result }) => Merged.Merged({ id: result }) },
          });
    },
  })
  .pipe(Component.provide(Merge.layer));
