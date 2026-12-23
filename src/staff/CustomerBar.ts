/**
 * Whose the record on a page is: the customer with what one has to know of them, and what sticks to them. In a wide
 * window all else that there is to know can stay open beside the page.
 */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button, IconButton } from "#components/Button";
import { Words } from "#components/Words";
import { CustomerName } from "#domain/Reference";

import { CustomerLink } from "./Links.ts";
import { AboutCustomer } from "./pages/customers/About.ts";
import { GetCustomer } from "./pages/customers/Frame.ts";
import { Marks, Ways } from "./pages/customers/Marks.ts";
import { StickyNotes } from "./pages/customers/StickyNotes.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

const Message = UiSchema.TaggedEnum({ Opened: { isOpen: Schema.Boolean } });

/** Whether the customer stays open beside the pages. It is one answer for all of them, and is there as long as the window is. */
export const Side = Component.define({
  name: "Side",
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  shares: { value: ({ model }) => model, receives: ["Opened"] },
}).make({ init: () => ({ isOpen: false }), update: { Opened: (_, { isOpen }) => ({ isOpen }) } });

/** What one has to know of the customer whose thing a page shows, beside it. */
export const CustomerBeside = Html.component({
  name: "CustomerBeside",
  props: Schema.Struct({ customer: CustomerName }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, beside: Side },
  queries: {
    found: {
      query: GetCustomer,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Customer") && customer.name !== "" ? { params: { id: customer.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($, message) => $.send(Side, message),
    view: (h) => {
      const { beside, texts, visit, words } = h.reads;
      const { customer } = h.props;
      const found = Option.getOrNull(AsyncResult.value(h.queries.found));
      const { side } = texts.customers;
      if (found === null) return h.span.attr("hidden", "");
      return h.section.class("stack").children(
        h.div.class("row-apart").children(
          h.h2(texts.titles.Customer),
          h.span.class("side-switch").children(
            Button(h, { label: side.show, look: "text", onPress: Message.Opened({ isOpen: !beside.isOpen }) }).attrs({
              "aria-expanded": `${beside.isOpen}`,
              "aria-controls": h.id("side"),
            }),
          ),
        ),
        Marks(h, h.reads, found),
        Ways(h, words, found),
        StickyNotes(h, { props: { customerId: customer.id } }),
        // It stays while one works on the page, so a press elsewhere does not close it.
        h.aside
          .class("side")
          .attrs({ id: h.id("side"), "aria-label": texts.titles.Customer })
          .popover("manual", beside.isOpen)
          .children(
            h.div.class("front-head").children(
              h.h2(texts.titles.Customer),
              IconButton(h, {
                icon: "close",
                label: words.messages.common.close,
                isBare: true,
                onPress: Message.Opened({ isOpen: false }),
              }),
            ),
            h.div
              .class("front-body stack")
              .children(
                CustomerLink(h, words, visit, customer),
                Ways(h, words, found, "side"),
                AboutCustomer(h, { props: { customer: found } }),
              ),
          ),
      );
    },
  })
  .pipe(Component.provide(GetCustomer.layer));
