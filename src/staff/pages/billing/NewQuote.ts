/** Writes a quote, for a customer or for someone without an account. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { QuoteId } from "#domain/Ids";
import { QuoteInput, usualDays } from "#domain/Quotes";

import { commands } from "../../Client.ts";
import { customerQueries } from "../../CustomerField.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { blankLine, QuoteFields } from "./QuoteFields.ts";

class AddQuote extends UiHttpApi.CommandService<AddQuote>()("staff/AddQuote", {
  ...commands,
  group: "staffQuotes",
  endpoint: "add",
}) {}

const QuoteForm = Form.make("NewQuoteForm", {
  input: QuoteInput,
  command: AddQuote,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Added: { id: QuoteId } });

const { Quote: address } = Router.navigable(StaffRoute);

export const NewQuote = Html.component({
  name: "NewQuote",
  props: Schema.Struct({ route: StaffRoute.subset(["NewQuote"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { customer } = h.props.route.search;

      return Page(h, {
        props: { title: texts.titles.NewQuote },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            QuoteForm(h, {
              props: {
                subject: null,
                initial: {
                  recipient: { _tag: "Customer", id: customer ?? "" },
                  subject: "",
                  validUntil: CalendarDate.addDays(words.today, usualDays),
                  introduction: "",
                  lines: [blankLine(visit.taxWrittenLines)],
                  deposit: null,
                  steps: [],
                  notes: "",
                  staffNotes: "",
                },
              },
              onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
              view: (form) =>
                Fields.of(h, words, form).form(
                  QuoteFields(h, { texts, visit, words }, form),
                  Fields.of(h, words, form).submit(texts.billing.quote.save),
                ),
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([customerQueries, ListProductOffers.layer, AddQuote.layer]));
