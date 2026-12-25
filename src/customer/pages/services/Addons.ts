/** The add-ons of a service, and those that can be put into the cart for it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Offered } from "#components/Changes";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { foreign } from "#components/Prose";
import { Day } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Quantity } from "#domain/Cart";
import { Cycle } from "#domain/Cycle";
import { ProductId, ServiceId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import { ServiceEntry } from "#domain/Services";
import { Look } from "#domain/Store";
import { FoundText } from "#domain/Translated";
import type { AddonOffer } from "#domain/Upgrades";
import { counted } from "#localization/Counted";

import { Basket, Change, changing } from "../../Basket.ts";
import { OpenCart } from "../../CartSheet.ts";
import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { lookOf } from "../store/Queries.ts";
import { Trial, Wanted } from "../store/Trial.ts";

class ListAddonOffers extends UiHttpApi.QueryService<ListAddonOffers>()("customer/ListAddonOffers", {
  ...queries,
  group: "services",
  endpoint: "addons",
}) {}

const Subject = Schema.Struct({ parentId: ServiceId, productId: ProductId, cycle: Cycle, name: FoundText, look: Look });

const AddForm = Form.about("AddForm", Subject, {
  input: Schema.Struct({ quantity: Quantity }),
  command: Trial,
  args: ({ quantity }, { look, name, ...addon }) => ({
    wanted: {
      items: [{ product: { ...addon, quantity, domain: null, choices: [], addons: [] }, shelf: null, name }],
      domains: [],
    },
    look,
  }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({ Chosen: { wanted: Wanted } });

export const Addons = Html.component({
  name: "Addons",
  props: Schema.Struct({
    id: ServiceId,
    addons: Schema.Array(ServiceEntry),
    /** Whether the reader may order something for the service as it is now. */
    canAdd: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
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
      Chosen: ($, { wanted }) =>
        $.send(Basket, changing(Change.Added(wanted))).run(OpenCart.make().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, document, vocabulary } = words.messages;
      const { addons: own, list } = texts.services;
      const { addons, canAdd, id } = h.props;
      const look = lookOf(visit.reading);

      const price = ({ cycle, recurring }: { readonly cycle: Cycle; readonly recurring: Money }) =>
        h.div(
          recurring.amount > 0 && h.div(format.money(recurring)),
          h.div.class("small faint").children(vocabulary.cycle[cycle]),
        );

      const add = ({ cycle, id: productId, name, quantities }: AddonOffer) =>
        AddForm(h, {
          key: productId,
          props: {
            subject: {
              parentId: id,
              productId,
              cycle,
              name: words.find(name) ?? { text: "", language: words.language },
              look,
            },
            initial: { quantity: 1 },
          },
          onEmit: { Sent: ({ result }) => Message.Chosen({ wanted: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.div
                .class("row row-form")
                .children(
                  quantities !== "one" && fields.integer(fields.cell("quantity"), { label: document.quantity }),
                  fields.submit(texts.store.put, "side"),
                ),
            );
          },
        });

      const offered = (offers: ReadonlyArray<AddonOffer>) =>
        h.div.class("stack").children(
          h.h3(own.available),
          Table(h, words, {
            rows: offers,
            key: (offer) => offer.id,
            empty: { add: null },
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
                name: common.change.dueNow,
                cell: ({ due, period }) =>
                  h.div(
                    h.div(format.money(due)),
                    period !== null && h.div.class("small faint").children(format.period(period)),
                  ),
                isNumber: true,
              },
              { name: null, cell: (offer) => (offer.stock === 0 ? texts.store.soldOut : add(offer)) },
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
            empty: { add: null },
            columns: [
              {
                name: own.addon,
                cell: (addon) =>
                  h.a
                    .attr("href", CustomerRoute.Service.href({ params: { id: addon.id } }))
                    .children(counted(words, words.translate(addon.product), addon.quantity)),
              },
              { name: list.status, cell: ({ status }) => ServiceBadge(h, words, status) },
              {
                name: list.nextPayment,
                cell: ({ nextDue }) => (nextDue === null ? null : Day(h, words, nextDue)),
              },
              { name: list.price, cell: price, isNumber: true },
            ],
          }),
        !hasNoOffers && Offered(h, words, h.queries.offers, offered),
      );
    },
  })
  .pipe(Component.provide([ListAddonOffers.layer, Trial.layer, OpenCart.layer]));
