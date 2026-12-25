/** The form with which staff give services, domains and tickets of a customer to another one. */
import { Array, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Figures } from "#components/Record";
import { Day } from "#components/Show";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import type { CustomerView } from "#domain/Accounts";
import { type Belongings, Handover } from "#domain/Holdings";
import { CustomerId, DomainId, ServiceId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { serviceTitle } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class FindWithService extends UiHttpApi.QueryService<FindWithService>()("staff/FindWithService", {
  ...queries,
  group: "holdings",
  endpoint: "withService",
}) {}
class FindWithDomain extends UiHttpApi.QueryService<FindWithDomain>()("staff/FindWithDomain", {
  ...queries,
  group: "holdings",
  endpoint: "withDomain",
}) {}
class ForeseeHandover extends UiHttpApi.QueryService<ForeseeHandover>()("staff/ForeseeHandover", {
  ...queries,
  group: "holdings",
  endpoint: "foreseeHandover",
}) {}
class GetTaker extends UiHttpApi.QueryService<GetTaker>()("staff/GetTaker", {
  ...queries,
  group: "customers",
  endpoint: "get",
}) {}
class HandOver extends UiHttpApi.CommandService<HandOver>()("staff/HandOverHoldings", {
  ...commands,
  group: "holdings",
  endpoint: "handOver",
}) {}

const HandoverForm = Form.make("HandoverForm", {
  input: Handover,
  command: HandOver,
  needs: "services.passwords",
  args: (payload) => ({ payload }),
});
type Values = typeof Handover.Encoded;

/** By what staff see whether they have chosen the right customer. */
const Taker = Html.component({
  name: "Taker",
  props: Schema.Struct({ customerId: CustomerId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { taker: { query: GetTaker, args: ({ props: { customerId } }) => ({ params: { id: customerId } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { handover } = texts.sales;
      return Loaded(h, words, h.queries.taker, ({ createdAt, currency, money }: typeof CustomerView.Type) =>
        Figures(h, [
          [handover.currency, currency],
          [handover.unpaid, money === undefined ? null : words.format.money(money.unpaid)],
          [handover.registered, Day(h, words, words.format.dayOf(createdAt))],
        ]),
      );
    },
  })
  .pipe(Component.provide([GetTaker.layer]));

const HandoverEffects = Html.component({
  name: "HandoverEffects",
  props: Schema.Struct({ handover: Handover }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeHandover,
      // What a password is changes nothing that is shown here.
      args: ({ props: { handover } }) => ({ payload: { ...handover, isRekeyed: false } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div.attr("role", "status").children(Consequences(h, h.reads.words, h.reads.texts, h.queries.found)),
  })
  .pipe(Component.provide([ForeseeHandover.layer]));

/** What the page is about on which something is given away. */
const Begin = Schema.TaggedUnion({ Service: { id: ServiceId }, Domain: { id: DomainId } });

const Message = UiSchema.TaggedEnum({ Given: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

const read = Schema.decodeUnknownOption(Handover);
const isCustomer = Schema.is(CustomerId);

export const GivingHoldings = Html.component({
  name: "GivingHoldings",
  props: Schema.Struct({ begin: Begin, back: Schema.String }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    withService: {
      query: FindWithService,
      args: ({ props: { begin } }) => (begin._tag === "Service" ? { params: { id: begin.id } } : undefined),
    },
    withDomain: {
      query: FindWithDomain,
      args: ({ props: { begin } }) => (begin._tag === "Domain" ? { params: { id: begin.id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: { Given: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const own = texts.sales.handover;
      const { back, begin } = h.props;

      const giving = ({ currency, customer, domains, services, tickets }: Belongings) => {
        const ids = {
          services: Array.map(services, ({ service }) => service.id),
          domains: Array.map(domains, Struct.get("id")),
          tickets: Array.map(tickets, Struct.get("id")),
        };
        const rows = [
          ...Array.map(services, ({ addons, nextDue, service }) => ({
            id: service.id,
            name: format.list([
              serviceTitle(words, texts, service),
              ...Array.map(addons, ({ product }) => words.translate(product)),
            ]),
            until: nextDue,
          })),
          ...Array.map(domains, ({ id, name, nextDue }) => ({
            id,
            name: own.domain(format.host(name)),
            until: nextDue,
          })),
          ...Array.map(tickets, ({ id, number, subject }) => ({ id, name: own.ticket(number, subject), until: null })),
        ];
        const canRekey = Array.some(services, ({ hasPassword }) => hasPassword);
        return HandoverForm(h, {
          props: {
            subject: null,
            initial: { ...ids, tickets: [], customerId: "", isRekeyed: canRekey, isMailed: true },
          },
          onEmit: { Sent: () => Message.Given() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value } = form.whole;
            /** All that is ticked, of whichever kind. */
            const chosen: Form.Cell<ReadonlyArray<string>, Values> = {
              path: "services",
              value: [...value.services, ...value.domains, ...value.tickets],
              set: (next) => {
                const among = (offered: ReadonlyArray<string>) =>
                  Array.filter(offered, (id) => Array.contains(next, id));
                return set({
                  ...value,
                  services: among(ids.services),
                  domains: among(ids.domains),
                  tickets: among(ids.tickets),
                });
              },
            };
            const { customerId } = value;
            const asked = Option.getOrNull(read(value));
            return fields.form(
              CustomerField(h, { texts, words }, form, fields.cell("customerId"), {
                label: own.customer,
                giver: { id: customer.id, currency },
              }),
              isCustomer(customerId) && visit.sees("Customer") && Taker(h, { props: { customerId } }),
              fields.group(
                chosen.path,
                { label: own.what },
                Array.isReadonlyArrayNonEmpty(rows) &&
                  form.control(h, chosen.path, (within, tell) =>
                    Rows(within, words, {
                      rows,
                      key: ({ id }) => id,
                      isFixed: true,
                      choosing: {
                        chosen: Array.filter(rows, ({ id }) => Array.contains(chosen.value, id)),
                        onChosen: (next) => tell(chosen.set(Array.map(next, Struct.get("id")))),
                        name: Struct.get("name"),
                      },
                      columns: [
                        { name: own.item, cell: ({ name }) => name },
                        {
                          name: own.until,
                          isNumber: true,
                          cell: ({ until }) => (until === null ? null : Day(within, words, until)),
                        },
                      ],
                    }),
                  ),
              ),
              canRekey && fields.checkbox(fields.cell("isRekeyed"), { label: own.rekey }),
              fields.checkbox(fields.cell("isMailed"), { label: own.notify }),
              asked !== null && HandoverEffects(h, { props: { handover: asked } }),
              fields.finish(own.submit, back),
            );
          },
        });
      };

      return Loaded(h, words, begin._tag === "Service" ? h.queries.withService : h.queries.withDomain, giving);
    },
  })
  .pipe(Component.provide([FindWithService.layer, FindWithDomain.layer, HandOver.layer, customerQueries]));
