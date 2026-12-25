/**
 * How the documents of an invoice went through Peppol, each with its state
 * and every step, the newest first. Only invoices that were issued for Peppol
 * have it.
 */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Moment } from "#components/Show";
import { DeliveryBadge } from "#components/Status";
import { Words } from "#components/Words";
import { InvoiceId } from "#domain/Ids";

import { queries } from "../../Client.ts";

class ListInvoiceDeliveries extends UiHttpApi.QueryService<ListInvoiceDeliveries>()("staff/ListInvoiceDeliveries", {
  ...queries,
  group: "staffBilling",
  endpoint: "deliveries",
}) {}

export const Deliveries = Html.component({
  name: "Deliveries",
  props: Schema.Struct({ invoiceId: InvoiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    deliveries: { query: ListInvoiceDeliveries, args: ({ props: { invoiceId } }) => ({ params: { id: invoiceId } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { document, vocabulary } = words.messages;
      return h.section.class("stack").children(
        h.h2(vocabulary.einvoiceFormat.peppol),
        Loaded(h, words, h.queries.deliveries, (deliveries) =>
          h.div.class("stack").children(
            ...Array.map(deliveries, ({ id, kind, number, state, steps }) =>
              h.div
                .key(id)
                .class("stack")
                .children(
                  h.h3(document.numbered(vocabulary.documentKind[kind], number), " ", DeliveryBadge(h, words, state)),
                  h.ol.class("timeline timeline-below").children(
                    ...Array.map(steps, ({ at, detail, state: reached }, index) =>
                      h.li.key(`${index}`).children(
                        h.p.class("timeline-day").children(Moment(h, words, at)),
                        h.div(
                          h.p(vocabulary.deliveryState[reached]),
                          // In the words of the access point.
                          detail !== null && h.p(detail),
                        ),
                      ),
                    ),
                  ),
                ),
            ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([ListInvoiceDeliveries.layer]));
