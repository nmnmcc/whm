/** A quote: what became of it, what can be done about it, and what it offers. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Prose } from "#components/Prose";
import { QuoteLines } from "#components/QuoteLines";
import { Head } from "#components/Record";
import { Badge, Day, Facts } from "#components/Show";
import { QuoteBadge } from "#components/Status";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { InvoiceId, QuoteId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { QuoteAcceptance, QuoteInput, QuoteRead, QuoteSetback, type StaffQuoteView } from "#domain/Quotes";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerBar } from "../../CustomerBar.ts";
import { customerQueries } from "../../CustomerField.ts";
import { InvoiceLink } from "../../Links.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { QuoteFields } from "./QuoteFields.ts";

class GetQuote extends UiHttpApi.QueryService<GetQuote>()("staff/GetQuote", {
  ...queries,
  group: "staffQuotes",
  endpoint: "get",
}) {}
class EditQuote extends UiHttpApi.CommandService<EditQuote>()("staff/EditQuote", {
  ...commands,
  group: "staffQuotes",
  endpoint: "edit",
}) {}
class SendQuote extends UiHttpApi.CommandService<SendQuote>()("staff/SendQuote", {
  ...commands,
  group: "staffQuotes",
  endpoint: "send",
}) {}
class AcceptQuote extends UiHttpApi.CommandService<AcceptQuote>()("staff/AcceptQuote", {
  ...commands,
  group: "staffQuotes",
  endpoint: "accept",
}) {}
class SetQuoteBack extends UiHttpApi.CommandService<SetQuoteBack>()("staff/SetQuoteBack", {
  ...commands,
  group: "staffQuotes",
  endpoint: "setBack",
}) {}
class DuplicateQuote extends UiHttpApi.CommandService<DuplicateQuote>()("staff/DuplicateQuote", {
  ...commands,
  group: "staffQuotes",
  endpoint: "duplicate",
}) {}
class RemoveQuote extends UiHttpApi.CommandService<RemoveQuote>()("staff/RemoveQuote", {
  ...commands,
  group: "staffQuotes",
  endpoint: "remove",
}) {}

const args = (id: QuoteId) => ({ params: { id } });
const SendButton = Action.make("SendButton", QuoteId, { command: SendQuote, args });
const SetBackButton = Action.make("SetBackButton", Schema.Struct({ id: QuoteId, ...QuoteSetback.fields }), {
  command: SetQuoteBack,
  args: ({ id, stage }) => ({ params: { id }, payload: { stage } }),
});
const DuplicateButton = Action.make("DuplicateButton", QuoteId, { command: DuplicateQuote, args });
const RemoveButton = Action.make("RemoveButton", QuoteId, { command: RemoveQuote, needs: "billing.delete", args });

const EditForm = Form.about("QuoteForm", QuoteId, {
  input: QuoteInput,
  command: EditQuote,
  args: (payload, id) => ({ params: { id }, payload }),
});

const AcceptanceForm = Form.about("QuoteAcceptanceForm", Schema.Struct({ id: QuoteId, ...QuoteRead.fields }), {
  input: Schema.Struct(Struct.omit(QuoteAcceptance.fields, ["version"])),
  command: AcceptQuote,
  args: ({ notify }, { id, version }) => ({ params: { id }, payload: { notify, version } }),
});

const filled = Form.filled(QuoteInput);

const Message = UiSchema.TaggedEnum({
  Finished: {},
  Accepted: { invoice: InvoiceId },
  Duplicated: { id: QuoteId },
  Removed: {},
});

const { Invoice: invoices, Quote: address, Quotes: list } = Router.navigable(StaffRoute);

/** The quote as its form holds it. */
const inputOf = ({ currency, deposit, recipient, ...quote }: StaffQuoteView): QuoteInput => ({
  ...Struct.pick(quote, ["introduction", "lines", "notes", "staffNotes", "subject", "validUntil"]),
  recipient:
    recipient._tag === "Customer"
      ? { _tag: "Customer", id: recipient.id }
      : { _tag: "Prospect", prospect: recipient.prospect, currency: currency.code },
  deposit: deposit === null ? null : Struct.pick(deposit, ["restAfter", "share"]),
});

export const Quote = Html.component({
  name: "Quote",
  props: Schema.Struct({ route: StaffRoute.subset(["Quote"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { quote: { query: GetQuote, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Accepted: ($, { invoice }) => $.run(invoices.push({ params: { id: invoice } }).pipe(Command.asNoop)),
      Duplicated: ($, { id }) => $.run(address.push({ params: { id }, search: { form: "edit" } }).pipe(Command.asNoop)),
      Removed: ($) => $.run(list.replace().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const { billing, customers } = texts;
      const own = billing.quote;
      const { form: open } = h.props.route.search;

      /** What has become of it, in a sentence. */
      const state = ({ invoices: raised, isExpired, stage, validUntil }: StaffQuoteView) => {
        const day = format.day(validUntil);
        if (stage === "accepted") {
          return h.div
            .class("notice notice-good row")
            .children(
              own.accepted,
              ...Array.map(raised, (invoice) => h.span.key(invoice.id).children(InvoiceLink(h, words, visit, invoice))),
            );
        }
        if (stage === "lost") return h.p.class("notice").children(own.lost);
        if (stage === "withdrawn") return h.p.class("notice").children(own.withdrawn);
        if (stage === "on_hold") return h.p.class("notice").children(own.onHold);
        if (isExpired) return h.p.class("notice notice-warn").children(own.expired(day));
        return h.p.class("notice").children(stage === "draft" ? own.draft : own.waits(day));
      };

      const setBack = (id: QuoteId, stage: QuoteSetback["stage"], label: string) =>
        SetBackButton(h, { key: stage, props: { subject: { id, stage }, label } });

      const actions = ({ id, isExpired, recipient, stage, subject }: StaffQuoteView) =>
        h.div.class("row").children(
          stage !== "accepted" &&
            !isExpired &&
            SendButton(h, {
              props: {
                subject: id,
                label: stage === "draft" ? own.send : own.sendAgain,
                look: stage === "draft" ? "primary" : "usual",
                success: own.sent,
              },
            }),
          stage !== "accepted" &&
            recipient._tag === "Customer" &&
            LinkButton(h, {
              label: own.accept,
              href: StaffRoute.Quote.href({ params: { id }, search: { form: "accept" } }),
              color: "outlined",
            }),
          stage !== "accepted" &&
            Opening(h, {
              props: { label: common.edit, href: StaffRoute.Quote.href({ params: { id }, search: { form: "edit" } }) },
            }),
          DuplicateButton(h, {
            props: { subject: id, label: own.duplicate },
            onEmit: { Done: ({ result }) => Message.Duplicated({ id: result }) },
          }),
          stage === "delivered" && setBack(id, "on_hold", own.putOnHold),
          (stage === "delivered" || stage === "on_hold") && setBack(id, "lost", own.giveUp),
          (stage === "delivered" || stage === "on_hold") && setBack(id, "withdrawn", own.withdraw),
          stage !== "accepted" &&
            RemoveButton(h, {
              props: {
                subject: id,
                label: own.remove,
                look: "bad",
                doubt: { question: own.removeQuestion(subject), consequence: own.removeConsequence },
              },
              onEmit: { Done: () => Message.Removed() },
            }),
        );

      const details = (quote: StaffQuoteView) => {
        const { introduction, notes, recipient, staffNotes } = quote;
        const prospect = recipient._tag === "Prospect" ? recipient.prospect : null;
        return [
          state(quote),
          actions(quote),
          prospect !== null && quote.stage !== "accepted" && h.p.class("faint small").children(own.noAccount),
          Facts(h, [
            [own.number, quote.number],
            ...(prospect === null
              ? []
              : [
                  [document.quoteFor, prospect.name] as const,
                  [customers.fields.company, prospect.company] as const,
                  [
                    messages.entrance.signIn.email,
                    h.a.attr("href", `mailto:${prospect.email}`).children(prospect.email),
                  ] as const,
                  [customers.fields.language, endonyms[prospect.language]] as const,
                ]),
            [document.quotedOn, Day(h, words, quote.createdOn)],
            [document.validUntil, Day(h, words, quote.validUntil)],
          ]),
          introduction !== "" && Prose(h, introduction),
          QuoteLines(h, words, quote),
          notes !== "" && h.section.class("stack").children(h.h2(document.notes), h.p.class("written").children(notes)),
          // After all that the customer reads, as nobody but staff sees them.
          staffNotes !== "" &&
            h.section.class("stack").children(h.h2(own.staffNotes), h.p.class("written").children(staffNotes)),
        ];
      };

      /** What follows if the quote is accepted now. */
      const consequence = ({ currency, deposit, total }: StaffQuoteView) => {
        const money = (amount: Amount) => format.money({ amount, currency });
        return deposit === null
          ? own.acceptConsequence(money(total))
          : own.acceptInTwo(
              money(deposit.now),
              money(deposit.rest),
              format.day(CalendarDate.addDays(words.today, deposit.restAfter)),
            );
      };

      const accepting = (quote: StaffQuoteView) =>
        h.section.class("card stack").children(
          h.h2(own.accept),
          h.p(consequence(quote)),
          AcceptanceForm(h, {
            props: { subject: Struct.pick(quote, ["id", "version"]), initial: { notify: true } },
            onEmit: { Sent: ({ result }) => Message.Accepted({ invoice: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.checkbox(fields.cell("notify"), { label: billing.refunding.notify }),
                fields.finish(own.accept, StaffRoute.Quote.href({ params: { id: quote.id } })),
              );
            },
          }),
        );

      const editing = (quote: StaffQuoteView) =>
        h.section.class("card stack").children(
          h.h2(own.edit),
          EditForm(h, {
            props: { subject: quote.id, initial: filled(inputOf(quote)) },
            onEmit: { Sent: () => Message.Finished() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                QuoteFields(h, { texts, visit, words }, form),
                fields.finish(common.save, StaffRoute.Quote.href({ params: { id: quote.id } })),
              );
            },
          }),
        );

      return LoadedPage(h, words, h.queries.quote, (quote) => {
        const { id, isExpired, stage, subject } = quote;
        return Page(h, {
          props: { title: subject },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state:
                  isExpired && stage === "delivered"
                    ? Badge(h, "quiet", billing.quotes.expired)
                    : QuoteBadge(h, words, stage),
                actions: [
                  LinkButton(h, {
                    label: billing.pdf,
                    href: addressIn(visit.site, addresses.staffDocuments.quote({ params: { id } })),
                    color: "outlined",
                  }).attrs({ rel: "external", download: "" }),
                ],
              }),
              quote.recipient._tag === "Customer" && CustomerBar(h, quote.recipient),
              ...(open === undefined || stage === "accepted"
                ? details(quote)
                : [open === "edit" ? editing(quote) : accepting(quote)]),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      customerQueries,
      ListProductOffers.layer,
      GetQuote.layer,
      EditQuote.layer,
      SendQuote.layer,
      AcceptQuote.layer,
      SetQuoteBack.layer,
      DuplicateQuote.layer,
      RemoveQuote.layer,
    ]),
  );
