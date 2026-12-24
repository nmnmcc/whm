/** The unpaid invoices whose services the draft would have suspended on another day. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import { Part } from "#components/Record";
import { Day } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { InvoiceId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { CustomerLink, InvoiceNumber, serviceTitle } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListMovedSuspensions extends UiHttpApi.QueryService<ListMovedSuspensions>()("staff/ListMovedSuspensions", {
  ...queries,
  group: "staffBilling",
  endpoint: "movedSuspensions",
}) {}

const Message = UiSchema.TaggedEnum({
  /** To the part of the list that begins after an invoice, or to the first. */
  Paged: { before: Schema.NullOr(InvoiceId) },
});

export const MovedSuspensions = Html.component({
  name: "MovedSuspensions",
  model: Schema.Struct({ before: Schema.NullOr(InvoiceId) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    moved: {
      query: ListMovedSuspensions,
      args: ({ model: { before } }) => ({ query: before === null ? {} : { before } }),
    },
  },
})
  .make({
    init: () => ({ before: null }),
    update: { Paged: (_, { before }) => ({ before }) },
    view: (h, { before }) => {
      const { texts, visit, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.settings.flow;
      const { common } = words.messages;
      const { entries, isLast } = Option.getOrElse(AsyncResult.value(h.queries.moved), () => ({
        entries: [],
        isLast: true,
      }));
      const next = nextOf({ entries, isLast });
      return (
        h.div
          .class("card")
          // Most drafts leave the suspensions as they are.
          .attr("hidden", Array.isReadonlyArrayEmpty(entries) ? "" : undefined)
          .children(
            Part(
              h,
              { title: own.moved },
              Table(h, words, {
                rows: entries,
                empty: { add: null },
                key: ({ id }) => id,
                columns: [
                  { name: titles.Invoice, cell: (invoice) => InvoiceNumber(h, words, visit, invoice) },
                  { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                  {
                    name: own.lanes.services,
                    cell: ({ services }) =>
                      words.format.list(Array.map(services, (service) => serviceTitle(words, texts, service))),
                  },
                  {
                    name: own.oldDay,
                    isNumber: true,
                    cell: ({ now }) => (now === null ? setup.never : Day(h, words, now)),
                  },
                  {
                    name: own.newDay,
                    isNumber: true,
                    cell: ({ drafted }) => h.strong(drafted === null ? setup.never : Day(h, words, drafted)),
                  },
                ],
              }),
              (before !== null || next !== undefined) &&
                h.nav
                  .class("pager")
                  .attr("aria-label", common.pages)
                  .children(
                    IconButton(h, {
                      label: common.newest,
                      icon: "left",
                      isOff: before === null,
                      onPress: Message.Paged({ before: null }),
                    }),
                    IconButton(h, {
                      label: common.older,
                      icon: "right",
                      isOff: next === undefined,
                      onPress: Message.Paged({ before: next ?? null }),
                    }),
                  ),
            ),
          )
      );
    },
  })
  .pipe(Component.provide([ListMovedSuspensions.layer]));
