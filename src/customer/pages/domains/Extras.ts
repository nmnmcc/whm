/** What a domain has beside its name, and what it can still get. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Offered } from "#components/Changes";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { DomainAction } from "#domain/Activity";
import { DomainExtraView, DomainPart, type ExtraOffer } from "#domain/Domains";
import { DomainId, InvoiceId } from "#domain/Ids";
import { DomainExtra } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListExtraOffers extends UiHttpApi.QueryService<ListExtraOffers>()("customer/ListExtraOffers", {
  ...queries,
  group: "domains",
  endpoint: "extras",
}) {}
class OrderExtra extends UiHttpApi.CommandService<OrderExtra>()("customer/OrderExtra", {
  ...commands,
  group: "domains",
  endpoint: "orderExtra",
}) {}
class EndExtra extends UiHttpApi.CommandService<EndExtra>()("customer/EndExtra", {
  ...commands,
  group: "domains",
  endpoint: "endExtra",
}) {}

const Subject = Schema.Struct({ id: DomainId, extra: DomainExtra });

const OrderButton = Action.make("OrderButton", Subject, {
  command: OrderExtra,
  args: ({ extra, id }) => ({ params: { id }, payload: { extra } }),
});
const EndButton = Action.make("EndButton", Subject, {
  command: EndExtra,
  args: (params) => ({ params }),
});

const Message = UiSchema.TaggedEnum({ Ordered: { invoice: Schema.NullOr(InvoiceId) } });

const { Invoice: address } = Router.navigable(CustomerRoute);

export const Extras = Html.component({
  name: "Extras",
  props: Schema.Struct({
    id: DomainId,
    extras: Schema.Array(DomainExtraView),
    actions: Schema.Array(DomainAction),
    /** Whether the reader may order something for the account. */
    mayOrder: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    offers: {
      query: ListExtraOffers,
      args: ({ props: { id, mayOrder } }) => (mayOrder ? { params: { id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Ordered: ($, { invoice }) =>
        invoice === null ? $.model : $.run(address.push({ params: { id: invoice } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { common, vocabulary } = words.messages;
      const { extras: own } = texts.domains;
      const { actions, extras, id, mayOrder } = h.props;

      /** An extra by its name, which leads to what it is for if that is a page of its own. */
      const named = (extra: DomainExtra) =>
        Schema.is(DomainPart)(extra) && Array.contains(actions, extra)
          ? h.a
              .attr("href", CustomerRoute.DomainPart.href({ params: { id, part: extra } }))
              .children(vocabulary.domainExtra[extra])
          : vocabulary.domainExtra[extra];

      const offered = (offers: ReadonlyArray<ExtraOffer>) =>
        h.div.class("stack").children(
          h.h3(own.available),
          Table(h, words, {
            rows: offers,
            key: ({ extra }) => extra,
            empty: { add: null },
            columns: [
              {
                name: own.extra,
                cell: ({ extra }) =>
                  h.div(
                    vocabulary.domainExtra[extra],
                    h.div.class("small faint").children(texts.store.domain.extraHints[extra]),
                  ),
              },
              { name: own.yearly, cell: ({ yearly }) => format.money(yearly), isNumber: true },
              { name: own.dueNow, cell: ({ due }) => format.money(due), isNumber: true, needsName: true },
              {
                name: null,
                cell: ({ due, extra }) =>
                  OrderButton(h, {
                    key: extra,
                    props: {
                      subject: { id, extra },
                      label: common.add,
                      doubt: {
                        question: own.question(vocabulary.domainExtra[extra]),
                        consequence: due.amount === 0 ? own.free : own.consequence(format.money(due)),
                      },
                    },
                    onEmit: { Done: ({ result }) => Message.Ordered({ invoice: result?.id ?? null }) },
                  }),
              },
            ],
          }),
        );

      const hasNoOffers = !mayOrder || Option.exists(AsyncResult.value(h.queries.offers), Array.isReadonlyArrayEmpty);
      if (Array.isReadonlyArrayEmpty(extras) && hasNoOffers) return h.section.attr("hidden", "");
      return h.section.class("stack").children(
        h.h2(own.title),
        Array.isReadonlyArrayNonEmpty(extras) &&
          Table(h, words, {
            rows: extras,
            key: ({ extra }) => extra,
            empty: { add: null },
            columns: [
              { name: own.extra, cell: ({ extra }) => named(extra) },
              {
                name: texts.domains.list.status,
                cell: ({ endsOn, status }) =>
                  endsOn === null ? vocabulary.extraStatus[status] : own.endsOn(format.day(endsOn)),
              },
              { name: own.yearly, cell: ({ yearly }) => format.money(yearly), isNumber: true, needsName: true },
              {
                name: null,
                cell: ({ endsOn, extra }) =>
                  mayOrder && endsOn === null
                    ? EndButton(h, {
                        key: extra,
                        props: {
                          subject: { id, extra },
                          label: own.end,
                          look: "plain",
                          doubt: {
                            question: own.endQuestion(vocabulary.domainExtra[extra]),
                            consequence: own.endConsequence[extra],
                          },
                        },
                      })
                    : null,
              },
            ],
          }),
        !hasNoOffers && Offered(h, words, h.queries.offers, offered),
      );
    },
  })
  .pipe(Component.provide([ListExtraOffers.layer, OrderExtra.layer, EndExtra.layer]));
