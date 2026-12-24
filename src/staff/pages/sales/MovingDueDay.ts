/** Another due day for a service, and for others of its customer with it, so that all of them are on one invoice. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Offered } from "#components/Changes";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { addMonths, CalendarDate, dayOfMonth } from "#domain/CalendarDate";
import { ServiceId } from "#domain/Ids";
import { InvoiceName } from "#domain/Reference";
import { DueDayMove, type Movable } from "#domain/Renewals";

import { commands, queries } from "../../Client.ts";
import { serviceTitle } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { Calculation } from "./Calculation.ts";

class ListMovable extends UiHttpApi.QueryService<ListMovable>()("staff/ListMovable", {
  ...queries,
  group: "staffServices",
  endpoint: "movable",
}) {}
class QuoteDueDays extends UiHttpApi.QueryService<QuoteDueDays>()("staff/QuoteDueDays", {
  ...queries,
  group: "staffServices",
  endpoint: "quoteDueDays",
}) {}
class MoveDueDays extends UiHttpApi.CommandService<MoveDueDays>()("staff/MoveDueDays", {
  ...commands,
  group: "staffServices",
  endpoint: "moveDueDays",
}) {}

const DayForm = Form.about("DayForm", ServiceId, {
  input: DueDayMove,
  command: MoveDueDays,
  args: (payload, id) => ({ params: { id }, payload }),
  isFleeting: true,
});
type Written = typeof DueDayMove.Encoded;

const isDay = Schema.is(CalendarDate);

/** The day of the month that is the next one after another day. */
const nextOn = (anchor: number, after: CalendarDate): CalendarDate => {
  const day = addMonths(after, 0, anchor);
  return day > after ? day : addMonths(after, 1, anchor);
};

const isWithin = ({ latest, nextDue }: Movable, day: string): boolean => day > nextDue && day <= latest;

/** What the days until then cost. */
const Quoted = Html.component({
  name: "QuotedDays",
  props: Schema.Struct({
    id: ServiceId,
    others: DueDayMove.fields.others,
    /** Nothing as long as no day is chosen on which it could be due. */
    day: Schema.NullOr(CalendarDate),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    quote: {
      query: QuoteDueDays,
      args: ({ props: { day, id, others } }) =>
        day === null ? undefined : { params: { id }, payload: { day, others } },
      debounce: "300 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries: { quote } }) => quote });

const Events = UiSchema.TaggedEnum({ Done: { invoice: Schema.NullOr(InvoiceName) } });

export const MovingDueDay = Html.component({
  name: "MovingDueDay",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Events,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: { movable: { query: ListMovable, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { change: own } = texts.sales;
      const { id } = h.props;

      const moving = (services: Array.NonEmptyReadonlyArray<Movable>) => {
        const [service] = services;
        const initial: Written = { others: [], day: "", isBilled: true };
        return DayForm(h, {
          props: { subject: id, initial, success: null },
          onEmit: { Sent: ({ result }) => Events.Done({ invoice: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value: written } = form.whole;
            const { day, isBilled, others } = written;
            const chosen = Array.filter(services, (one) => one.id === id || Array.contains(others, one.id));
            const wanted = isDay(day) && isWithin(service, day) ? day : null;
            /** Another day, on which only those are due as well that can be. */
            const taking = (next: string): Written => ({
              ...written,
              day: next,
              others: Array.filter(
                others,
                (other) => next === "" || Array.some(services, (one) => one.id === other && isWithin(one, next)),
              ),
            });
            const nothing = { amount: Amount.zero, currency: service.recurring.currency };

            return Quoted(h, {
              props: { id, day: wanted, others: Array.map(Array.drop(chosen, 1), (other) => other.id) },
              view: (quoted) => {
                const known = Option.filter(AsyncResult.value(quoted), () => wanted !== null);
                const costOf = (one: Movable) =>
                  Option.flatMap(known, (quote) => Array.findFirst(quote.services, (each) => each.id === one.id));
                return fields.sections(
                  Part(
                    h,
                    { title: own.day },
                    h.div.class("columns columns-s").children(
                      fields.day(
                        { path: "day", value: day, set: (next) => set(taking(next)) },
                        { label: own.due.next, hint: own.due.latest(format.day(service.latest)) },
                      ),
                      fields.select(
                        {
                          path: "anchor",
                          value: isDay(day) ? `${dayOfMonth(day)}` : "",
                          set: (anchor) =>
                            set(taking(anchor === "" ? "" : nextOn(globalThis.Number(anchor), service.nextDue))),
                        },
                        {
                          label: own.due.anchor,
                          options: Array.makeBy(31, (index) => ({
                            value: `${index + 1}`,
                            label: own.due.monthly(format.number(index + 1)),
                          })),
                        },
                      ),
                    ),
                  ),
                  Part(
                    h,
                    { title: texts.titles.Services },
                    fields.drawn(fields.cell("others"), (within, tell) =>
                      Rows(within, words, {
                        rows: services,
                        key: (one) => one.id,
                        choosing: {
                          chosen,
                          // Its own service is why the page was opened, and what cannot be due then stays as it is.
                          isOff: (one) => one.id === id || (wanted !== null && !isWithin(one, wanted)),
                          name: (one) => serviceTitle(words, texts, one),
                          onChosen: (rows) =>
                            tell(
                              fields.cell("others").set(
                                Array.filter(
                                  Array.map(rows, (one) => one.id),
                                  (one) => one !== id,
                                ),
                              ),
                            ),
                        },
                        columns: [
                          { name: texts.titles.Service, cell: (one) => serviceTitle(words, texts, one) },
                          { name: messages.common.change.cycle, cell: (one) => messages.vocabulary.cycle[one.cycle] },
                          {
                            name: own.due.next,
                            cell: (one) =>
                              wanted !== null && Array.contains(chosen, one)
                                ? within.span(within.s(format.day(one.nextDue)), " ", format.day(wanted))
                                : format.day(one.nextDue),
                          },
                          {
                            name: own.difference,
                            cell: (one) =>
                              Option.match(costOf(one), {
                                onNone: () => "–",
                                onSome: ({ share }) => format.money(isBilled ? share.amount : nothing),
                              }),
                            isNumber: true,
                          },
                        ],
                      }),
                    ),
                  ),
                  h.div.class("parts").children(
                    h.div.class("card").children(
                      fields.radios(
                        {
                          path: "isBilled",
                          value: isBilled ? "bill" : "free",
                          set: (picked) => set({ ...written, isBilled: picked === "bill" }),
                        },
                        {
                          label: own.difference,
                          options: [
                            {
                              value: "bill",
                              label: own.due.billed,
                              ...Option.match(known, {
                                onNone: () => ({}),
                                onSome: ({ due }) => ({ end: format.money(due) }),
                              }),
                            },
                            { value: "free", label: own.due.free, end: format.money(nothing) },
                          ],
                        },
                      ),
                    ),
                    h.div.class("stack stack-l").children(
                      wanted !== null &&
                        isBilled &&
                        Part(
                          h,
                          { title: own.formula },
                          h.div.attr("aria-live", "polite").children(
                            Offered(h, words, quoted, (quote) =>
                              Calculation(
                                h,
                                words,
                                texts,
                                Array.flatMap(quote.services, ({ id: moved, share }) =>
                                  Array.map(
                                    Array.filter(services, (one) => one.id === moved),
                                    (one) => ({ name: serviceTitle(words, texts, one), share }),
                                  ),
                                ),
                                quote,
                              ),
                            ),
                          ),
                        ),
                      fields.submit(
                        Option.match(
                          Option.filter(known, ({ due }) => isBilled && due.amount > 0),
                          { onNone: () => own.due.move, onSome: ({ due }) => own.bill(format.money(due)) },
                        ),
                      ),
                    ),
                  ),
                );
              },
            });
          },
        });
      };

      return Offered(h, words, h.queries.movable, (services) =>
        h.div.children(Array.isReadonlyArrayNonEmpty(services) && moving(services)),
      );
    },
  })
  .pipe(Component.provide([ListMovable.layer, QuoteDueDays.layer, MoveDueDays.layer]));
