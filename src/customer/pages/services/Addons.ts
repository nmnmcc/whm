/** The add-ons of a service, and those that it can still get. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { foreign } from "#components/Prose";
import { Day } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { Cycle } from "#domain/Cycle";
import { AddonId, InvoiceId, ServiceId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import { ServiceAddonView } from "#domain/Services";
import type { AddonOffer } from "#domain/Upgrades";
import { isLiveService } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Offered } from "./Change.ts";

class ListAddonOffers extends UiHttpApi.QueryService<ListAddonOffers>()("customer/ListAddonOffers", {
  ...queries,
  group: "services",
  endpoint: "addons",
}) {}
class OrderAddon extends UiHttpApi.CommandService<OrderAddon>()("customer/OrderAddon", {
  ...commands,
  group: "services",
  endpoint: "orderAddon",
}) {}

const AddButton = Action.make("AddButton", Schema.Struct({ id: ServiceId, addonId: AddonId }), {
  command: OrderAddon,
  args: ({ addonId, id }) => ({ params: { id }, payload: { addonId } }),
});

const Message = UiSchema.TaggedEnum({ Ordered: { invoice: InvoiceId } });

const { Invoice: address } = Router.navigable(CustomerRoute);

export const Addons = Html.component({
  name: "Addons",
  props: Schema.Struct({
    id: ServiceId,
    addons: Schema.Array(ServiceAddonView),
    /** Whether the reader may order something for the service as it is now. */
    canAdd: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    offers: {
      query: ListAddonOffers,
      args: ({ props: { canAdd, id } }) => (canAdd ? { params: { id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Ordered: ($, { invoice }) => $.run(address.push({ params: { id: invoice } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { common, vocabulary } = words.messages;
      const { addons: own, list } = texts.services;
      const { addons, canAdd, id } = h.props;

      const price = ({ cycle, recurring }: { readonly cycle: Cycle; readonly recurring: Money }) =>
        h.div(
          recurring.amount > 0 && h.div(format.money(recurring)),
          h.div.class("small faint").children(vocabulary.cycle[cycle]),
        );

      const offered = (offers: ReadonlyArray<AddonOffer>) =>
        h.div.class("stack").children(
          h.h3(own.available),
          Table(h, words, {
            rows: offers,
            key: (offer) => offer.id,
            columns: [
              {
                name: own.addon,
                cell: ({ description, name }) => {
                  const about = words.find(description);
                  return h.div(
                    words.translate(name),
                    about !== undefined &&
                      h.div.class("small faint written").attr("lang", foreign(words, about)).children(about.text),
                  );
                },
              },
              { name: list.price, cell: price, isNumber: true },
              {
                name: own.dueNow,
                needsName: true,
                cell: ({ due, period }) =>
                  h.div(
                    h.div(format.money(due)),
                    period !== null && h.div.class("small faint").children(format.period(period)),
                  ),
                isNumber: true,
              },
              {
                name: null,
                cell: ({ due, id: addonId, name }) =>
                  AddButton(h, {
                    key: addonId,
                    props: {
                      subject: { id, addonId },
                      label: common.add,
                      doubt: {
                        question: own.question(words.translate(name)),
                        consequence: own.consequence(format.money(due)),
                      },
                    },
                    onEmit: { Done: ({ result }) => Message.Ordered({ invoice: result.id }) },
                  }),
              },
            ],
          }),
        );

      const hasNoOffers = !canAdd || Option.exists(AsyncResult.value(h.queries.offers), Array.isReadonlyArrayEmpty);
      if (Array.isReadonlyArrayEmpty(addons) && hasNoOffers) return h.section.attr("hidden", "");
      return h.section.class("stack").children(
        h.h2(own.title),
        Array.isReadonlyArrayNonEmpty(addons) &&
          Table(h, words, {
            rows: addons,
            key: (addon) => addon.id,
            columns: [
              { name: own.addon, cell: ({ name }) => words.translate(name) },
              { name: list.status, cell: ({ status }) => ServiceBadge(h, words, status) },
              {
                name: list.nextPayment,
                needsName: true,
                cell: ({ nextDue, status }) =>
                  nextDue !== null && isLiveService(status) ? Day(h, words, nextDue) : null,
              },
              { name: list.price, cell: price, isNumber: true },
            ],
          }),
        !hasNoOffers && Offered(h, words, h.queries.offers, offered),
      );
    },
  })
  .pipe(Component.provide([ListAddonOffers.layer, OrderAddon.layer]));
