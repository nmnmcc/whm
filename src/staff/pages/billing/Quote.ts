/** A quote: what became of it, what can be done about it, and what it offers. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { OrderedWith } from "#components/OrderedWith";
import { Page } from "#components/Page";
import { Prose } from "#components/Prose";
import { QuoteLines } from "#components/QuoteLines";
import { QuoteMessages } from "#components/QuoteMessages";
import { QuoteSteps } from "#components/QuoteSteps";
import { Detail, Figures, Head, Part } from "#components/Record";
import { Facts, Status } from "#components/Show";
import { QuoteBadge } from "#components/Status";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { InvoiceId, QuoteId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { QuoteAcceptance, QuoteInput, QuoteRead, type QuoteSetback, type StaffQuoteView } from "#domain/Quotes";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerBeside } from "../../CustomerBar.ts";
import { customerQueries } from "../../CustomerField.ts";
import { CustomerLink, InvoiceLink, ServiceLink } from "../../Links.ts";
import { NotesAbout } from "../../NotesAbout.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListWatched, watchEntryOf, watching, WatchRecord } from "../../Watch.ts";
import { QuoteAnswer } from "./QuoteAnswer.ts";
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
const setBack = (stage: QuoteSetback["stage"]) =>
  More.doing({ command: SetQuoteBack, args: (id: QuoteId) => ({ params: { id }, payload: { stage } }) });
const Deeds = More.make("QuoteDeeds", QuoteId, {
  ...watching((id: QuoteId) => ({ _tag: "Quote", id })),
  send: More.doing({ command: SendQuote, args }),
  on_hold: setBack("on_hold"),
  lost: setBack("lost"),
  withdrawn: setBack("withdrawn"),
  duplicate: More.doing({
    command: DuplicateQuote,
    args,
    leadsTo: (id) => StaffRoute.Quote.href({ params: { id }, search: { form: "edit" } }),
  }),
  remove: More.doing({
    command: RemoveQuote,
    needs: "billing.delete",
    args,
    backTo: () => StaffRoute.Quotes.href(),
  }),
});

const EditForm = Form.about("QuoteForm", QuoteId, {
  input: QuoteInput,
  command: EditQuote,
  args: (payload, id) => ({ params: { id }, payload }),
});

const AcceptanceForm = Form.about("QuoteAcceptanceForm", Schema.Struct({ id: QuoteId, ...QuoteRead.fields }), {
  input: Schema.Struct(Struct.omit(QuoteAcceptance.fields, ["version"])),
  command: AcceptQuote,
  args: (acceptance, { id, version }) => ({ params: { id }, payload: { ...acceptance, version } }),
});

const filled = Form.filled(QuoteInput);

const Message = UiSchema.TaggedEnum({
  Finished: {},
  Accepted: { invoice: InvoiceId },
  Settled: {},
});

const { Invoice: invoices, Quote: address } = Router.navigable(StaffRoute);

/** The quote as its form holds it. */
const inputOf = ({ currency, deposit, recipient, ...quote }: StaffQuoteView): QuoteInput => ({
  ...Struct.pick(quote, ["introduction", "lines", "notes", "staffNotes", "steps", "subject", "validUntil"]),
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
  queries: {
    quote: { query: GetQuote, args: ({ props: { route } }) => ({ params: route.params }) },
    watched: { query: ListWatched, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Accepted: ($, { invoice }) => $.run(invoices.push({ params: { id: invoice } }).pipe(Command.asNoop)),
      Settled: ($) => $.model,
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const { billing, customers, titles } = texts;
      const own = billing.quote;
      const { form: open } = h.props.route.search;

      const actions = ({ id, isExpired, lines, order, recipient, stage, subject }: StaffQuoteView) => {
        const isOpen = stage !== "accepted";
        const isOut = stage === "delivered" || stage === "on_hold";
        return Deeds(h, {
          props: {
            subject: id,
            shown: 2,
            entries: [
              isOpen &&
                !isExpired && {
                  name: "send",
                  label: stage === "draft" ? own.send : own.sendAgain,
                  icon: "send",
                  isMain: stage === "draft",
                  success: own.sent,
                },
              // What a customer made of a cart is theirs, and is accepted as it stands.
              isOpen &&
                order === null && {
                  label: common.edit,
                  icon: "edit",
                  href: StaffRoute.Quote.href({ params: { id }, search: { form: "edit" } }),
                },
              isOpen &&
                recipient._tag === "Customer" && {
                  label: own.accept,
                  icon: "check",
                  href: StaffRoute.Quote.href({ params: { id }, search: { form: "accept" } }),
                },
              {
                label: billing.pdf,
                icon: "download",
                isFile: true,
                href: addressIn(visit.site, addresses.staffDocuments.quote({ params: { id } })),
              },
              order === null &&
                !Array.some(lines, ({ isChange }) => isChange === true) && {
                  name: "duplicate",
                  label: own.duplicate,
                  icon: "copy",
                },
              watchEntryOf(texts, h.queries.watched, id),
              stage === "delivered" && { name: "on_hold", label: own.putOnHold, icon: "schedule" },
              isOut && { name: "lost", label: own.giveUp, icon: "close" },
              isOut && { name: "withdrawn", label: own.withdraw, icon: "undo" },
              isOpen && {
                name: "remove",
                label: own.remove,
                icon: "delete",
                isBad: true,
                doubt: { question: own.removeQuestion(subject), consequence: own.removeConsequence },
              },
            ],
          },
          onEmit: { Done: () => Message.Settled() },
        });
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
        h.div.class("stack").children(
          h.p(consequence(quote)),
          AcceptanceForm(h, {
            props: { subject: Struct.pick(quote, ["id", "version"]), initial: { purchaseOrder: "", notify: true } },
            onEmit: { Sent: ({ result }) => Message.Accepted({ invoice: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("purchaseOrder"), { label: document.purchaseOrder }),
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
        const { introduction, isExpired, notes, recipient, staffNotes, stage, subject } = quote;
        const prospect = recipient._tag === "Prospect" ? recipient.prospect : null;
        const isOpen = open !== undefined && stage !== "accepted";
        return Page(h, {
          props: { title: subject },
          view: (page) => {
            const head = {
              title: page.title(h.h1),
              state:
                isExpired && stage === "delivered"
                  ? Status(h, "quiet", billing.quotes.expired)
                  : QuoteBadge(h, words, stage),
              actions: [actions(quote)],
            };
            const isEditing = isOpen && quote.order === null && open === "edit";
            const isAccepting = isOpen && open === "accept";
            return h.div.class("as-is").children(
              // It needs the whole page, and there is nothing to see beside it.
              isEditing
                ? h.article.class("stack stack-l").children(Head(h, head), editing(quote))
                : Detail(
                    h,
                    {
                      ...head,
                      figures: Figures(h, [
                        [
                          titles.Customer,
                          recipient._tag === "Customer"
                            ? CustomerLink(h, words, visit, recipient)
                            : recipient.prospect.name,
                        ],
                        [own.number, quote.number],
                        [own.version, format.number(quote.version)],
                        [document.total, format.money({ amount: quote.total, currency: quote.currency })],
                      ]),
                      timeline: Timeline(h, words, null, [
                        [document.quotedOn, quote.createdOn],
                        [document.validUntil, quote.validUntil],
                      ]),
                      aside: [
                        quote.service !== null &&
                          Part(h, { title: titles.Service }, ServiceLink(h, words, visit, quote.service)),
                        Array.isReadonlyArrayNonEmpty(quote.invoices) &&
                          Part(
                            h,
                            { title: titles.Invoices },
                            h.ul
                              .class("lines")
                              .children(
                                ...Array.map(quote.invoices, (invoice) =>
                                  h.li.key(invoice.id).children(InvoiceLink(h, words, visit, invoice)),
                                ),
                              ),
                          ),
                        prospect !== null &&
                          Part(
                            h,
                            { title: document.quoteFor },
                            Facts(h, [
                              [customers.fields.company, prospect.company],
                              [
                                messages.entrance.signIn.email,
                                h.a.attr("href", `mailto:${prospect.email}`).children(prospect.email),
                              ],
                              [customers.fields.language, endonyms[prospect.language]],
                            ]),
                          ),
                        recipient._tag === "Customer" && CustomerBeside(h, { props: { customer: recipient } }),
                        NotesAbout(h, { props: { about: { _tag: "Quote", id: quote.id } } }),
                        staffNotes !== "" &&
                          Part(h, { title: own.staffNotes }, h.p.class("written").children(staffNotes)),
                      ],
                    },
                    introduction !== "" && Prose(h, introduction),
                    QuoteLines(h, words, quote),
                    OrderedWith(h, words, quote),
                    Array.isReadonlyArrayNonEmpty(quote.steps) &&
                      Part(h, { title: document.steps }, QuoteSteps(h, words, quote.steps)),
                    recipient._tag === "Customer" &&
                      stage !== "draft" &&
                      Part(
                        h,
                        { title: own.messages, more: quote.isAsked && Status(h, "warn", own.asked) },
                        Array.isReadonlyArrayNonEmpty(quote.messages) &&
                          QuoteMessages(h, words, quote.messages, {
                            href: (fileId) =>
                              addressIn(
                                visit.site,
                                addresses.staffQuotes.download({ params: { id: quote.id, fileId } }),
                              ),
                            operator: visit.site.companyName,
                          }),
                        QuoteAnswer(h, { props: { id: quote.id } }),
                      ),
                    notes !== "" && Part(h, { title: document.notes }, h.p.class("written").children(notes)),
                  ),
              Front(h, {
                props: { name: "form", title: isAccepting ? own.accept : null },
                slots: { form: isAccepting ? accepting(quote) : null },
              }),
            );
          },
        });
      });
    },
  })
  .pipe(
    Component.provide([
      customerQueries,
      ListProductOffers.layer,
      GetQuote.layer,
      ListWatched.layer,
      WatchRecord.layer,
      EditQuote.layer,
      SendQuote.layer,
      AcceptQuote.layer,
      SetQuoteBack.layer,
      DuplicateQuote.layer,
      RemoveQuote.layer,
    ]),
  );
