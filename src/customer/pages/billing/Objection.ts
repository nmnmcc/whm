/** The form in front of an invoice that says what is wrong with it, and what comes of saying so. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { InvoiceId } from "#domain/Ids";
import { InvoiceLine } from "#domain/Invoices";
import { Money } from "#domain/Money";
import { Objection, ObjectionKind } from "#domain/Objections";
import { TranslatedLine } from "#domain/Translated";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const pack = packing(Objection);

class RaiseObjection extends UiHttpApi.CommandService<RaiseObjection>()("customer/RaiseObjection", {
  ...commands,
  group: "billing",
  endpoint: "object",
  args: { id: InvoiceId, input: Objection, files: Files },
  request: ({ files, id, input }) => ({ params: { id }, payload: pack(input, files) }),
}) {}

const Body = Form.about("ObjectionForm", InvoiceId, {
  input: Schema.Struct({ ...Objection.fields, enclosures: Enclosures }),
  command: RaiseObjection,
  args: ({ enclosures: { files }, ...input }, id) => ({ id, input, files }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Raised: {} });
const Events = UiSchema.TaggedEnum({ Sent: {} });

export const ObjectionForm = Html.component({
  name: "Objection",
  props: Schema.Struct({
    id: InvoiceId,
    total: Money,
    lines: Schema.Array(InvoiceLine),
    /** Who looks into it. */
    department: TranslatedLine,
    /** Until when the invoice is left alone meanwhile. */
    until: Schema.NullOr(CalendarDate),
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Raised: ($) => $.emit(Events.Sent()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { back, department, id, lines, total, until } = h.props;
      const own = texts.billing.invoice.objection;
      return Body(h, {
        props: {
          success: null,
          subject: id,
          initial: {
            kind: "amount",
            itemId: null,
            expected: null,
            message: "",
            enclosures: { files: [], limits: visit.site.files.messages },
          },
        },
        onEmit: { Sent: () => Message.Raised() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { itemId } = form.whole.value;
          const billed = Option.match(
            Array.findFirst(lines, (line) => line.id === itemId),
            { onNone: () => total, onSome: ({ amount }) => ({ amount, currency: total.currency }) },
          );
          return fields.form(
            h.div.class("form-pairs").children(
              h.div.class("stack").children(
                fields.select(fields.cell("kind"), {
                  label: messages.objection.kind,
                  options: Array.map(ObjectionKind.literals, (value) => ({
                    value,
                    label: messages.vocabulary.objectionKind[value],
                  })),
                }),
                fields.optionalSelect(fields.cell("itemId"), {
                  label: own.item,
                  none: own.whole,
                  options: Array.map(lines, (line) => ({ value: line.id, label: line.description })),
                }),
              ),
            ),
            fields.optionalAmount(fields.cell("expected"), total.currency, {
              label: messages.objection.expected,
              hint: own.billed(format.money(billed)),
            }),
            fields.writing(fields.cell("message"), {
              label: texts.support.question.message,
              rows: 5,
              isOwn: false,
              enclosures: fields.cell("enclosures"),
            }),
            Effects(h, words, [
              { icon: "ticket", name: texts.titles.Ticket, end: words.translate(department) },
              ...(until === null
                ? []
                : [{ icon: "schedule" as const, name: own.paused, end: own.until(format.day(until)) }]),
            ]),
            fields.finish(texts.support.question.send, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(RaiseObjection.layer));
