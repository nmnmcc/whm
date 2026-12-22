/**
 * Whose the record on a page is: the customer with what one has to know of them, and what sticks to them. In a wide
 * window all else that there is to know can stay open beside the page.
 */
import { ToggleIconButton } from "@nmnmcc/material/IconButton";
import { SideSheet } from "@nmnmcc/material/SideSheet";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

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

/** The customer in one line. */
export const CustomerLine = Html.component({
  name: "CustomerLine",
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
      if (found === null) return h.div.class("customer-line row").children(CustomerLink(h, words, visit, customer));
      return h.div.class("customer-line row").children(
        CustomerLink(h, words, visit, customer),
        Marks(h, h.reads, found),
        h.span.class("side-switch").children(
          ToggleIconButton(h, {
            icon: "dock_to_left",
            ariaLabel: side.show,
            selected: beside.isOpen,
            onToggle: (isOpen) => Message.Opened({ isOpen }),
          }),
        ),
        h.div.class("side").children(
          SideSheet(h, {
            props: {
              open: beside.isOpen,
              modal: false,
              headline: texts.titles.Customer,
              closeLabel: words.messages.common.close,
            },
            slots: {
              content: h.div
                .class("stack")
                .children(
                  CustomerLink(h, words, visit, customer),
                  Ways(h, words, found),
                  AboutCustomer(h, { props: { customer: found } }),
                ),
              actions: [],
            },
            onEmit: {
              RequestedClose: () => Message.Opened({ isOpen: false }),
              RequestedBack: () => undefined,
              Settled: () => undefined,
            },
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(GetCustomer.layer));

/** The same with what sticks to the customer, for below the head of a page. */
export const CustomerBar = <M>(h: Html.H<M>, customer: typeof CustomerName.Type) =>
  h.div
    .class("stack stack-s")
    .children(CustomerLine(h, { props: { customer } }), StickyNotes(h, { props: { customerId: customer.id } }));
