/**
 * What staff can do with an invoice now. One button stands out, the two that
 * its state asks for are beside it, and a menu has all others under headings.
 */
import { Array, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { Button } from "#components/Button";
import { Doubting } from "#components/Doubt";
import { explain, Failure } from "#components/Failure";
import type { IconName } from "#components/Icon";
import { Menu, MenuButton, MenuPart } from "#components/Menu";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { told } from "#components/Toasts";
import { Words } from "#components/Words";
import { zero } from "#domain/Amount";
import { Syntax } from "#domain/Electronic";
import { isPaying, waitsUntil } from "#domain/Hold";
import { CustomerId, InvoiceId, PayMethodId } from "#domain/Ids";
import { StaffInvoiceView } from "#domain/Invoices";
import { Outcome } from "#domain/Payments";
import { addressIn } from "#domain/Site";

import { addresses, commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListWatched, watchEntryOf, watching, WatchRecord } from "../../Watch.ts";

class IssueInvoice extends UiHttpApi.CommandService<IssueInvoice>()("staff/IssueInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "issueInvoice",
}) {}
class ResendInvoice extends UiHttpApi.CommandService<ResendInvoice>()("staff/ResendInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "resendInvoice",
}) {}
class ChargeInvoice extends UiHttpApi.CommandService<ChargeInvoice>()("staff/ChargeInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "charge",
}) {}
class HoldInvoice extends UiHttpApi.CommandService<HoldInvoice>()("staff/HoldInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "holdInvoice",
}) {}
class ReleaseInvoice extends UiHttpApi.CommandService<ReleaseInvoice>()("staff/ReleaseInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "releaseInvoice",
}) {}
class PayFromCredit extends UiHttpApi.CommandService<PayFromCredit>()("staff/PayFromCredit", {
  ...commands,
  group: "staffBilling",
  endpoint: "payFromCredit",
}) {}
class CopyInvoice extends UiHttpApi.CommandService<CopyInvoice>()("staff/CopyInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "copyInvoice",
}) {}
class RemoveDraft extends UiHttpApi.CommandService<RemoveDraft>()("staff/RemoveDraft", {
  ...commands,
  group: "staffBilling",
  endpoint: "removeDraft",
}) {}

const IssueButton = Action.make("IssueButton", InvoiceId, {
  command: IssueInvoice,
  args: (id) => ({ params: { id }, payload: { announce: true } }),
});

const Subject = Schema.Struct({ id: InvoiceId, customerId: CustomerId });
const about = ({ id }: typeof Subject.Type) => ({ params: { id } });

const Deeds = More.make("InvoiceDeeds", Subject, {
  ...watching(({ id }: typeof Subject.Type) => ({ _tag: "Invoice", id })),
  issueQuietly: More.doing({
    command: IssueInvoice,
    args: ({ id }: typeof Subject.Type) => ({ params: { id }, payload: { announce: false } }),
  }),
  resend: More.doing({ command: ResendInvoice, args: about }),
  credit: More.doing({ command: PayFromCredit, args: about }),
  collect: More.doing({
    command: HoldInvoice,
    args: ({ id }: typeof Subject.Type) => ({ params: { id }, payload: { _tag: "Collections" as const } }),
  }),
  release: More.doing({ command: ReleaseInvoice, args: about }),
  copy: More.doing({
    command: CopyInvoice,
    args: about,
    leadsTo: (id) => StaffRoute.Invoice.href({ params: { id } }),
  }),
  remove: More.doing({
    command: RemoveDraft,
    needs: "billing.delete",
    args: about,
    leadsTo: (_, { customerId }) => StaffRoute.Invoices.href({ search: { customerId } }),
  }),
});

const PayMessage = UiSchema.TaggedEnum({
  Entered: {},
  Picked: { method: PayMethodId },
  Closed: {},
  Confirmed: {},
  Charged: { outcome: Outcome },
  Failed: { failure: Failure },
});
const Charged = { Charged: Outcome.fields };
const PayEvents = UiSchema.TaggedEnum(Charged);
const { Invoice: address } = Router.navigable(StaffRoute);

/** Notes a payment that has arrived, or takes the money with one of the methods that the customer has kept. */
const PayButton = Html.component({
  name: "PayButton",
  props: Schema.Struct({
    id: InvoiceId,
    /** How much is open, as people read it. */
    sum: Schema.String,
    methods: Schema.Array(Schema.Struct({ id: PayMethodId, label: Schema.String })),
  }),
  model: Schema.Struct({
    /** The method that was picked, and is asked for once more. */
    asked: Schema.NullOr(PayMethodId),
    isCharging: Schema.Boolean,
  }),
  message: PayMessage,
  events: PayEvents,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => ({ asked: null, isCharging: false }),
  update: {
    Entered: ($) =>
      $.run(address.push({ params: { id: $.props.id }, search: { form: "payment" } }).pipe(Command.asNoop)),
    Picked: ($, { method }) => $.evolve({ asked: () => method }),
    Closed: ($) => $.evolve({ asked: () => null }),
    Confirmed: ($) => {
      const { asked: payMethodId } = $.model;
      return payMethodId === null
        ? $.model
        : $.evolve({ asked: () => null, isCharging: () => true }).run(
            ChargeInvoice.make({ params: { id: $.props.id }, payload: { payMethodId } }).pipe(
              Command.match({
                onSuccess: (outcome) => PayMessage.Charged({ outcome }),
                onFailure: (failure) => PayMessage.Failed({ failure }),
              }),
            ),
          );
    },
    Charged: ($, { outcome }) => $.evolve({ isCharging: () => false }).emit(PayEvents.Charged(outcome)),
    Failed: ($, { failure }) =>
      $.evolve({ isCharging: () => false }).send(ToastProvider, told(explain(failure, $.reads.words))),
  },
  view: (h, { asked, isCharging }) => {
    const { texts, words } = h.reads;
    const own = texts.billing.invoice;
    const { methods, sum } = h.props;
    const ways = h.id("ways");
    return h.div.class("split").children(
      Button(h, { label: own.enter, look: "main", isBusy: isCharging, onPress: PayMessage.Entered() }),
      Menu(h, {
        props: { id: ways, label: own.moreWays, icon: "down" },
        slots: {
          button: null,
          entries: MenuPart(
            h,
            null,
            ...Array.map(methods, ({ id, label }) =>
              MenuButton(h, {
                menu: ways,
                label: own.charge(label),
                icon: "payment",
                isOff: isCharging,
                onPress: PayMessage.Picked({ method: id }),
              }).key(id),
            ),
          ),
        },
      }),
      ...Array.map(
        Array.filter(methods, ({ id }) => id === asked),
        ({ label }) =>
          Doubting(h, words, {
            doubt: { question: own.chargeQuestion(sum, label), consequence: own.chargeConsequence },
            isOpen: true,
            isBad: false,
            label: own.charge(label),
            onClosed: PayMessage.Closed(),
            onConfirmed: PayMessage.Confirmed(),
          }),
      ),
    );
  },
});

type FormName = NonNullable<Extract<StaffRoute, { readonly _tag: "Invoice" }>["search"]["form"]>;

const Message = UiSchema.TaggedEnum(Charged);
/** Whether the money is there already. If not, the processor will tell. */
const Events = UiSchema.TaggedEnum(Charged);

export const InvoiceActions = Html.component({
  name: "InvoiceActions",
  props: Schema.Struct(
    Struct.pick(StaffInvoiceView.fields, [
      "balance",
      "customer",
      "dueOn",
      "einvoice",
      "hold",
      "id",
      "isProforma",
      "lines",
      "status",
      "ways",
    ]),
  ),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { watched: { query: ListWatched, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Charged: ($, { isBooked }) => $.emit(Events.Charged({ isBooked })) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { common } = messages;
      const { corrections, invoice: own, pdf } = texts.billing;
      const { balance, customer, dueOn, einvoice, hold, id, isProforma, lines, status, ways } = h.props;
      const { combine, correct, collect } = own.groups;
      const params = { id };
      const isDraft = status === "draft";
      const isUnpaid = status === "unpaid";
      /** What it says is final as soon as it is issued, and is corrected by other documents from then on. */
      const isFinal = !isProforma && (isUnpaid || status === "paid");

      const opening = (form: FormName, label: string, icon: IconName, group: string): More.Entry => ({
        label,
        icon,
        group,
        href: StaffRoute.Invoice.href({ params, search: { form } }),
      });

      const file: More.Entry = {
        label: pdf,
        icon: "download",
        isFile: true,
        href: addressIn(visit.site, addresses.staffDocuments.invoice({ params })),
      };
      const resending: More.Entry = {
        name: "resend",
        label: isUnpaid ? own.resend : own.receipt,
        icon: "send",
        success: own.resent,
      };
      const editing = opening("edit", common.edit, "edit", correct);
      const deferring = opening("defer", own.defer, "schedule", collect);
      const releasing: More.Entry = {
        name: "release",
        label: waitsUntil(hold) === null ? own.collectNoMore : own.awaitNoMore,
        icon: "undo",
        group: collect,
      };
      const credit = ways === null || isPaying(hold) ? zero : ways.credit;
      const crediting: More.Entry = {
        name: "credit",
        label: own.fromCredit(format.money({ amount: credit, currency: balance.currency })),
        icon: "payment",
        group: collect,
      };
      const copying: More.Entry = { name: "copy", label: own.copy, icon: "copy", group: combine };

      /** What its state asks for first. */
      const first = (): ReadonlyArray<More.Entry | false> => {
        if (isDraft) return [editing, file];
        if (status === "paid") return [resending, file];
        if (!isUnpaid) return [file, copying];
        return [
          credit > 0 && crediting,
          hold !== null && releasing,
          resending,
          hold === null && dueOn < today ? deferring : file,
        ];
      };
      const changes: ReadonlyArray<More.Entry | false> = [
        isDraft && { name: "issueQuietly", label: own.issueQuietly, icon: "mail" },
        (isUnpaid || status === "paid") && resending,
        (isDraft || (isUnpaid && isProforma)) && editing,
        isFinal && opening("credit", corrections.credit, "minus", correct),
        isFinal && opening("debit", corrections.debit, "add", correct),
        isFinal && hold === null && opening("replace", own.replace, "switch", correct),
        (isDraft || isUnpaid) && { ...opening("cancel", own.cancel, "close", correct), isBad: true },
        isDraft && {
          name: "remove",
          label: own.remove,
          icon: "delete",
          group: correct,
          isBad: true,
          doubt: { question: own.remove, consequence: own.removeConsequence },
        },
        credit > 0 && crediting,
        isUnpaid && deferring,
        (isDraft || isUnpaid) && opening("way", common.payMethods.chooseWay, "payment", collect),
        isUnpaid && hold === null && opening("await", own.await, "schedule", collect),
        isUnpaid &&
          hold === null && {
            name: "collect",
            label: own.collect,
            icon: "shield",
            group: collect,
            doubt: { question: own.collect, consequence: own.collectConsequence },
          },
        hold !== null && releasing,
        isUnpaid &&
          hold === null && {
            label: own.merge,
            icon: "link",
            group: combine,
            href: StaffRoute.MergeInvoices.href({ params: { id: customer.id }, search: { chosen: id } }),
          },
        isUnpaid &&
          !isPaying(hold) && {
            label: own.gather,
            icon: "link",
            group: combine,
            href: StaffRoute.GatherInvoices.href({ params: { id: customer.id }, search: { chosen: id } }),
          },
        isDraft && lines.length > 1 && opening("split", own.split, "copy", combine),
        copying,
      ];
      const reads: ReadonlyArray<More.Entry | false> = [
        file,
        ...Array.map(
          Syntax.literals,
          (syntax) =>
            einvoice !== null && {
              label: common.einvoice[syntax],
              icon: "download" as const,
              isFile: true,
              href: addressIn(visit.site, addresses.staffDocuments.invoiceXml({ params: { id, syntax } })),
            },
        ),
        !isDraft &&
          visit.sees("Mailings") && {
            label: texts.customers.customer.write,
            icon: "mail",
            href: StaffRoute.Mailings.href({ search: { invoice: id } }),
          },
        watchEntryOf(texts, h.queries.watched, id),
      ];
      const mayChange = visit.may("billing.change");
      const all = Array.filter(mayChange ? [...first(), ...reads, ...changes] : reads, (entry) => entry !== false);

      const paying = () =>
        ways !== null && !isPaying(hold) && Array.isReadonlyArrayNonEmpty(ways.payMethods)
          ? PayButton(h, {
              props: {
                id,
                sum: format.money(balance),
                methods: Array.map(ways.payMethods, Struct.pick(["id", "label"])),
              },
              onEmit: { Charged: ({ isBooked }) => Message.Charged({ isBooked }) },
            })
          : Opening(h, {
              props: {
                label: own.enter,
                look: "main",
                href: StaffRoute.Invoice.href({ params, search: { form: "payment" } }),
              },
            });

      return h.div
        .class("actions")
        .children(
          isDraft && IssueButton(h, { props: { subject: id, label: own.issue, look: "main" } }),
          isUnpaid && mayChange && paying(),
          Deeds(h, { props: { subject: { id, customerId: customer.id }, entries: Array.dedupe(all), shown: 2 } }),
        );
    },
  })
  .pipe(
    Component.provide([
      ListWatched.layer,
      WatchRecord.layer,
      IssueInvoice.layer,
      ResendInvoice.layer,
      ChargeInvoice.layer,
      PayFromCredit.layer,
      HoldInvoice.layer,
      ReleaseInvoice.layer,
      CopyInvoice.layer,
      RemoveDraft.layer,
    ]),
  );
