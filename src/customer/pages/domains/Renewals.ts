/** Domains that their customer can pay for in advance, each for as many years as they choose. */
import { Array, Number, Option, pipe, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Filter, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day } from "#components/Show";
import { DomainBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Years } from "#domain/Cart";
import type { Renewable } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";
import { Look } from "#domain/Store";
import { HostName } from "#domain/Text";

import { Basket, Change, changing } from "../../Basket.ts";
import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { lookOf } from "../store/Queries.ts";
import { Trial } from "../store/Trial.ts";

class ListRenewable extends UiHttpApi.QueryService<ListRenewable>()("customer/ListRenewable", {
  ...queries,
  group: "domains",
  endpoint: "renewals",
}) {}

const RenewalForm = Form.about("RenewalForm", Schema.Struct({ domainId: DomainId, name: HostName, look: Look }), {
  input: Schema.Struct({ years: Years }),
  command: Trial,
  args: ({ years }, { domainId, look, name }) => ({
    wanted: { items: [], domains: [], renewals: [{ domainId, name, years }] },
    look,
  }),
  isFleeting: true,
});

const inText: Form.Notation<number> = {
  show: (years) => `${years}`,
  read: (years) => Option.getOrElse(Number.parse(years), () => noNumber),
};

const Message = UiSchema.TaggedEnum({ Took: { change: Change } });

export const Renewals = Html.component({
  name: "Renewals",
  props: Schema.Struct({ route: CustomerRoute.subset(["Renewals"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: { domains: { query: ListRenewable, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: { Took: ($, { change }) => $.send(Basket, changing(change)) },
    view: (h) => {
      const { basket, texts, visit, words } = h.reads;
      const { format } = words;
      const { common } = words.messages;
      const { list, renewals: own } = texts.domains;
      const { store } = texts;
      const { search } = h.props.route.search;

      const choice = ({ fee, from, id: domainId, name, offers }: Renewable) => {
        if (from !== null) return own.from(format.day(from));
        if (Array.some(basket.contents.renewals, (renewal) => renewal.domainId === domainId)) {
          return h.a.attr("href", CustomerRoute.Cart.href()).children(store.cart.inside);
        }
        const first = pipe(Array.head(offers), Option.match({ onNone: () => 1, onSome: ({ years }) => years }));
        return RenewalForm(h, {
          props: { subject: { domainId, name, look: lookOf(visit.reading) }, initial: { years: first } },
          onEmit: { Sent: ({ result }) => Message.Took({ change: Change.Added(result) }) },
          view: (parts) => {
            const fields = Fields.of(h, words, parts);
            return fields.form(
              fields.select(Form.inNotation(fields.cell("years"), inText), {
                label: own.term,
                options: Array.map(offers, ({ price, years }) => ({
                  value: `${years}`,
                  label: store.domain.term(format.money(price), format.count(years)),
                })),
                hint: fee.amount > 0 ? own.withFee(format.money(fee)) : undefined,
              }),
              fields.submit(store.put),
            );
          },
        });
      };

      return Page(h, {
        props: { title: texts.titles.Renewals },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.hint),
            Filter(h, FilterText({ label: common.search, name: "search", value: search })),
            Loaded(h, words, h.queries.domains, ({ entries, isLast }) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: entries,
                  key: ({ id }) => id,
                  empty:
                    search === undefined
                      ? {
                          text: own.none,
                          add: { label: list.find, icon: "search", href: CustomerRoute.DomainSearch.href() },
                        }
                      : { text: common.notFound, add: null },
                  columns: [
                    {
                      name: list.domain,
                      cell: ({ id, name, status }) =>
                        h.div(
                          h.a.attr("href", CustomerRoute.Domain.href({ params: { id } })).children(format.host(name)),
                          status !== "active" && DomainBadge(h, words, status),
                        ),
                    },
                    {
                      name: list.expires,
                      needsName: true,
                      cell: ({ expiresOn, nextDue }) => Day(h, words, expiresOn ?? nextDue),
                    },
                    { name: list.renewal, cell: choice },
                  ],
                }),
                !isLast && h.p.class("faint small").children(own.more),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListRenewable.layer, Trial.layer]));
