/** Accounts that may belong to the same customer, two by two beside each other, and those that staff ignore. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Day, Empty, Pager, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ComparedTrait, type DuplicateEntry, type DuplicatePage } from "#domain/Duplicates";
import { CustomerId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { productsIn } from "./Holdings.ts";

class ListDuplicates extends UiHttpApi.QueryService<ListDuplicates>()("staff/ListDuplicates", {
  ...queries,
  group: "customers",
  endpoint: "duplicates",
}) {}
class IgnoreDuplicate extends UiHttpApi.CommandService<IgnoreDuplicate>()("staff/IgnoreDuplicate", {
  ...commands,
  group: "customers",
  endpoint: "ignoreDuplicate",
}) {}
class RestoreDuplicate extends UiHttpApi.CommandService<RestoreDuplicate>()("staff/RestoreDuplicate", {
  ...commands,
  group: "customers",
  endpoint: "restoreDuplicate",
}) {}

const Two = Schema.Struct({ id: CustomerId, otherId: CustomerId });
const needs = "customers.change";
const IgnoreButton = Action.make("IgnoreDuplicateButton", Two, {
  command: IgnoreDuplicate,
  needs,
  args: (params) => ({ params }),
});
const RestoreButton = Action.make("RestoreDuplicateButton", Two, {
  command: RestoreDuplicate,
  needs,
  args: (params) => ({ params }),
});

/** So many of those that are ignored stand below the others. */
const shownBeside = 10;

const twoOf = ({ newer, older }: DuplicateEntry) => ({ id: older.id, otherId: newer.id });
const keyOf = ({ newer, older }: DuplicateEntry) => `${older.id}~${newer.id}`;

const isCompared = Schema.is(ComparedTrait);

type Search = Extract<StaffRoute, { readonly _tag: "Customers" }>["search"];

const describedIn = (search: Search) => Struct.pick(search, ["country", "search", "trait"]);

/** The part of the list that begins where the address says. */
const from = ({ past }: Search) => (past === undefined ? {} : { before: past });

export const Duplicates = Html.component({
  name: "Duplicates",
  props: Schema.Struct({ route: StaffRoute.subset(["Customers"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    open: {
      query: ListDuplicates,
      args: ({ props: { route } }) =>
        route.search.state === undefined
          ? { query: { ...describedIn(route.search), ...from(route.search) } }
          : undefined,
    },
    ignored: {
      query: ListDuplicates,
      args: ({ props: { route } }) => ({
        query: {
          ...describedIn(route.search),
          ...(route.search.state === undefined ? {} : from(route.search)),
          state: "ignored" as const,
        },
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { duplicates: own, fields } = texts.customers;
      const { search } = h.props.route;
      const foundBy = ({ found }: DuplicateEntry) => format.list(Array.map(found, (trait) => own.traits[trait]));

      const pager = (next: typeof DuplicatePage.Type.next) =>
        Pager(h, words, search.past, next ?? undefined, ({ before }) =>
          StaffRoute.Customers.href({
            search: { ...Struct.omit(search, ["past"]), ...(before === undefined ? {} : { past: before }) },
          }),
        );

      const names = {
        name: fields.name,
        company: fields.company,
        email: words.messages.entrance.signIn.email,
        phone: fields.phone,
        address: fields.address,
        currency: fields.currency,
        holdings: texts.customers.views.holdings,
        credit: fields.credit,
        since: fields.since,
        lastSignIn: fields.lastLogin,
      };
      const of = (side: DuplicateEntry["older"]) => ({
        name: CustomerLink(h, words, visit, side),
        company: side.company,
        email: side.email,
        phone: side.phone === null ? "" : format.phone(side.phone),
        address: Array.join(side.postal, ", "),
        currency: side.currency,
        holdings:
          side.holdings === undefined
            ? null
            : format.list([
                ...productsIn(words, side.holdings.products),
                ...(side.holdings.domains === 0 ? [] : [own.domains(format.count(side.holdings.domains))]),
              ]),
        credit: side.credit === undefined ? null : format.money(side.credit),
        since: Day(h, words, format.dayOf(side.createdAt)),
        lastSignIn: side.lastLoginAt === null ? fields.never : Day(h, words, format.dayOf(side.lastLoginAt)),
      });

      const pair = (entry: DuplicateEntry) => {
        const { alike, newer, older } = entry;
        const [one, other] = [of(older), of(newer)];
        return h.section
          .key(keyOf(entry))
          .class("stack-s stack")
          .children(
            h.div.class("row-apart").children(
              h.div.children(
                h.h2(format.list(Array.dedupe([older.name, newer.name]))),
                h.p.class("small faint").children(own.foundBy(foundBy(entry))),
              ),
              h.div.class("row").children(
                visit.sees("MergeCustomers") &&
                  LinkButton(h, {
                    label: own.merge,
                    look: "text",
                    href: StaffRoute.MergeCustomers.href({ params: { id: older.id }, search: { other: newer.id } }),
                  }),
                IgnoreButton(h, { props: { subject: twoOf(entry), label: own.ignore, look: "text" } }),
              ),
            ),
            Table(h, words, {
              rows: Struct.keys(names),
              key: (row) => row,
              empty: { text: own.none, add: null },
              columns: [
                { name: own.field, cell: (row) => names[row] },
                { name: own.older, cell: (row) => one[row] },
                { name: own.newer, cell: (row) => other[row] },
                {
                  name: own.compared,
                  cell: (row) => {
                    if (!isCompared(row)) return "";
                    return Array.contains(alike, row) ? Status(h, "good", own.same) : Status(h, "quiet", own.differs);
                  },
                },
              ],
            }),
          );
      };

      return h.div.class("stack-l stack").children(
        search.state === undefined &&
          Loaded(h, words, h.queries.open, ({ entries, next }) =>
            h.div
              .class("stack-l stack")
              .children(
                Array.isReadonlyArrayEmpty(entries) && Empty(h, { text: own.none }),
                ...Array.map(entries, pair),
                pager(next),
              ),
          ),
        Loaded(h, words, h.queries.ignored, ({ entries, next }) =>
          h.div.children(
            (search.state !== undefined || Array.isReadonlyArrayNonEmpty(entries)) &&
              Part(
                h,
                {
                  title: own.ignored,
                  more:
                    search.state === undefined &&
                    next !== null &&
                    LinkButton(h, {
                      label: words.messages.common.all,
                      look: "text",
                      href: StaffRoute.Customers.href({
                        search: { ...Struct.omit(search, ["past"]), state: "ignored" },
                      }),
                    }),
                },
                Table(h, words, {
                  rows: search.state === undefined ? Array.take(entries, shownBeside) : entries,
                  key: keyOf,
                  empty: { text: own.none, add: null },
                  columns: [
                    { name: own.older, cell: ({ older }) => CustomerLink(h, words, visit, older) },
                    { name: own.newer, cell: ({ newer }) => CustomerLink(h, words, visit, newer) },
                    { name: own.found, cell: foundBy },
                    { name: own.by, cell: ({ ignored }) => ignored?.by ?? null },
                    {
                      name: own.at,
                      cell: ({ ignored }) => (ignored === null ? null : Day(h, words, format.dayOf(ignored.at))),
                    },
                    {
                      name: null,
                      cell: (entry) =>
                        RestoreButton(h, { props: { subject: twoOf(entry), label: own.restore, look: "text" } }),
                    },
                  ],
                }),
                search.state !== undefined && pager(next),
              ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([ListDuplicates.layer, IgnoreDuplicate.layer, RestoreDuplicate.layer]));
