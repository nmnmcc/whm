/** Whom a campaign is for before it begins: who gets it, who is passed over and why, and who was left out by hand. */
import { Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { ReaderFilter, Readership } from "#domain/Campaigns";
import { CampaignId, CustomerId } from "#domain/Ids";
import { endonyms } from "#domain/Language";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "campaigns";

/** How many a campaign that has not begun is for. */
export class GetReadership extends UiHttpApi.QueryService<GetReadership>()("staff/GetReadership", {
  ...queries,
  group,
  endpoint: "readership",
}) {}
class ListReaders extends UiHttpApi.QueryService<ListReaders>()("staff/ListReaders", {
  ...queries,
  group,
  endpoint: "readers",
}) {}
class ExcludeReader extends UiHttpApi.CommandService<ExcludeReader>()("staff/ExcludeReader", {
  ...commands,
  group,
  endpoint: "exclude",
}) {}
class IncludeReader extends UiHttpApi.CommandService<IncludeReader>()("staff/IncludeReader", {
  ...commands,
  group,
  endpoint: "include",
}) {}

const Named = Schema.Struct({ id: CampaignId, customer: CustomerId });
const ExcludeButton = Action.make("ExcludeButton", Named, { command: ExcludeReader, args: (params) => ({ params }) });
const IncludeButton = Action.make("IncludeButton", Named, { command: IncludeReader, args: (params) => ({ params }) });

export const CampaignReaders = Html.component({
  name: "CampaignReaders",
  props: Schema.Struct({ id: CampaignId, filter: ReaderFilter, readership: Readership }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    readers: {
      query: ListReaders,
      args: ({ props: { filter, id } }) => ({ params: { id }, query: filter }),
      debounce: "200 millis",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { campaigns: own } = texts;
      const { format } = words;
      const { filter, id, readership } = h.props;
      const { before, kind, search } = filter;
      const at = (shown: Partial<ReaderFilter>) =>
        StaffRoute.Campaign.href({ params: { id }, search: { form: "readers", ...shown } });
      const ofKind = (value: ReaderFilter["kind"], label: string, number: number) => ({
        label,
        count: format.number(number),
        href: at({ kind: value }),
        isCurrent: kind === value,
      });
      return h.div.class("stack").children(
        Views(h, own.recipients, [
          ofKind("readers", own.recipients, readership.customers),
          ofKind("skipped", own.receipts.skipped, readership.skipped),
          ofKind("excluded", own.excluded, readership.excluded),
        ]),
        Filter(h, FilterText({ label: words.messages.common.search, name: "search", value: search })),
        Loaded(h, words, h.queries.readers, (page) =>
          h.div.class("stack").children(
            Table(h, words, {
              rows: page.entries,
              key: Struct.get("id"),
              empty: { text: own.nobody, add: null },
              columns: [
                {
                  name: own.customer,
                  cell: (reader) =>
                    h.a.attr("href", StaffRoute.Customer.href({ params: { id: reader.id } })).children(reader.name),
                },
                { name: own.address, cell: ({ email }) => email },
                kind === "skipped"
                  ? { name: own.error, cell: ({ skipped }) => (skipped === null ? null : own.skips[skipped]) }
                  : { name: own.language, cell: ({ language }) => endonyms[language] },
                {
                  name: null,
                  cell: ({ id: customer }) =>
                    kind === "excluded"
                      ? IncludeButton(h, {
                          key: customer,
                          props: { subject: { id, customer }, label: own.takeIn, icon: "add", isBare: true },
                        })
                      : ExcludeButton(h, {
                          key: customer,
                          props: { subject: { id, customer }, label: own.leaveOut, icon: "close", isBare: true },
                        }),
                },
              ],
            }),
            Pager(h, words, before, nextOf(page), (more) =>
              at({ kind, ...(search === undefined ? {} : { search }), ...more }),
            ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([ListReaders.layer, ExcludeReader.layer, IncludeReader.layer]));
