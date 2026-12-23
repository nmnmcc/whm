/** The campaigns, the newest first. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { CampaignBadge } from "./Progress.ts";

class ListCampaigns extends UiHttpApi.QueryService<ListCampaigns>()("staff/ListCampaigns", {
  ...queries,
  group: "campaigns",
  endpoint: "list",
}) {}

export const Campaigns = Html.component({
  name: "Campaigns",
  props: Schema.Struct({ route: StaffRoute.subset(["Campaigns"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { campaigns: { query: ListCampaigns, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { campaigns: own, setup, titles } = texts;
      const when = (at: Parameters<typeof Moment>[2] | null) => (at === null ? null : Moment(h, words, at));
      const add = { label: own.add, href: StaffRoute.NewCampaign.href() };
      return Page(h, {
        props: { title: titles.Campaigns },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p(own.intro, " ", h.a.attr("href", StaffRoute.FollowUps.href()).children(titles.FollowUps)),
            Loaded(h, words, h.queries.campaigns, (campaigns) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: campaigns.entries,
                  key: ({ id }) => id,
                  empty: { text: own.none, add: null },
                  columns: [
                    {
                      name: setup.name,
                      cell: ({ id, name }) =>
                        h.a.attr("href", StaffRoute.Campaign.href({ params: { id } })).children(name),
                    },
                    { name: own.state, cell: ({ status }) => CampaignBadge(h, words, status) },
                    { name: own.starts, cell: ({ startsAt }) => when(startsAt), needsName: true },
                    { name: own.ends, cell: ({ endedAt }) => when(endedAt), needsName: true },
                    {
                      name: own.recipients,
                      cell: ({ recipients, status }) => (status === "draft" ? null : words.format.number(recipients)),
                      isNumber: true,
                      needsName: true,
                    },
                  ],
                }),
                Pager(h, words, h.props.route.search.before, nextOf(campaigns), (search) =>
                  StaffRoute.Campaigns.href({ search }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCampaigns.layer]));
