/** A quote: what became of it, what can be done about it, and what it offers. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { QuoteLines } from "#components/QuoteLines";
import { Badge, Day, Facts } from "#components/Show";
import { QuoteBadge } from "#components/Status";
import { Words } from "#components/Words";
import { InvoiceId, QuoteId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { QuoteInput, type StaffQuoteView } from "#domain/Quotes";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { customerQueries } from "../../CustomerField.ts";
import { InvoiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { QuoteFields } from "./QuoteFields.ts";
import { QuoteRecipient } from "./QuoteRecipient.ts";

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
class GiveUpQuote extends UiHttpApi.CommandService<GiveUpQuote>()("staff/GiveUpQuote", {
  ...commands,
  group: "staffQuotes",
  endpoint: "giveUp",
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
const AcceptButton = Action.make("AcceptButton", QuoteId, { command: AcceptQuote, args });
const GiveUpButton = Action.make("GiveUpButton", QuoteId, { command: GiveUpQuote, args });
const DuplicateButton = Action.make("DuplicateButton", QuoteId, { command: DuplicateQuote, args });
const RemoveButton = Action.make("RemoveButton", QuoteId, { command: RemoveQuote, needs: "billing.delete", args });

const EditForm = Form.about("QuoteForm", QuoteId, {
  input: QuoteInput,
  command: EditQuote,
  args: (payload, id) => ({ params: { id }, payload }),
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
const inputOf = ({ currency, lines, notes, recipient, subject, validUntil }: StaffQuoteView): QuoteInput => ({
  recipient:
    recipient._tag === "Customer"
      ? { _tag: "Customer", id: recipient.id }
      : { _tag: "Prospect", prospect: recipient.prospect, currency: currency.code },
  subject,
  validUntil,
  notes,
  lines,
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
      const state = ({ invoice, isExpired, stage, validUntil }: StaffQuoteView) => {
        const day = format.day(validUntil);
        if (stage === "accepted") {
          return h.div
            .class("notice notice-good row")
            .children(own.accepted, invoice !== null && InvoiceLink(h, words, visit, invoice));
        }
        if (stage === "lost") return h.p.class("notice").children(own.lost);
        if (isExpired) return h.p.class("notice notice-warn").children(own.expired(day));
        return h.p.class("notice").children(stage === "draft" ? own.draft : own.waits(day));
      };

      const actions = ({ currency, id, isExpired, recipient, stage, subject, total }: StaffQuoteView) =>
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
            AcceptButton(h, {
              props: {
                subject: id,
                label: own.accept,
                doubt: {
                  question: own.acceptQuestion(subject),
                  consequence: own.acceptConsequence(format.money({ amount: total, currency })),
                },
              },
              onEmit: { Done: ({ result }) => Message.Accepted({ invoice: result }) },
            }),
          stage !== "accepted" &&
            Opening(h, {
              props: { label: common.edit, href: StaffRoute.Quote.href({ params: { id }, search: { form: "edit" } }) },
            }),
          DuplicateButton(h, {
            props: { subject: id, label: own.duplicate },
            onEmit: { Done: ({ result }) => Message.Duplicated({ id: result }) },
          }),
          stage === "delivered" && GiveUpButton(h, { props: { subject: id, label: own.giveUp } }),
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
        const { notes, recipient } = quote;
        const prospect = recipient._tag === "Prospect" ? recipient.prospect : null;
        return [
          state(quote),
          actions(quote),
          prospect !== null && quote.stage !== "accepted" && h.p.class("faint small").children(own.noAccount),
          Facts(h, [
            [own.number, quote.number],
            [document.quoteFor, QuoteRecipient(h, visit, recipient)],
            ...(prospect === null
              ? []
              : [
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
          QuoteLines(h, words, quote),
          notes !== "" && h.section.class("stack").children(h.h2(document.notes), h.p.class("written").children(notes)),
        ];
      };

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
              h.div.class("row-apart").children(
                h.div
                  .class("row")
                  .children(
                    page.title(h.h1),
                    isExpired && stage === "delivered"
                      ? Badge(h, "quiet", billing.quotes.expired)
                      : QuoteBadge(h, words, stage),
                  ),
                h.a
                  .class("button")
                  .attrs({
                    href: addressIn(visit.site, addresses.staffDocuments.quote({ params: { id } })),
                    rel: "external",
                  })
                  .children(billing.pdf),
              ),
              ...(open !== undefined && stage !== "accepted" ? [editing(quote)] : details(quote)),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      customerQueries,
      GetQuote.layer,
      EditQuote.layer,
      SendQuote.layer,
      AcceptQuote.layer,
      GiveUpQuote.layer,
      DuplicateQuote.layer,
      RemoveQuote.layer,
    ]),
  );
