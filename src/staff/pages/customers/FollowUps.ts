/** The mails that go out by themselves. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListFollowUps extends UiHttpApi.QueryService<ListFollowUps>()("staff/ListFollowUps", {
  ...queries,
  group: "followUps",
  endpoint: "list",
}) {}

export const FollowUps = Html.component({
  name: "FollowUps",
  props: Schema.Struct({ route: StaffRoute.subset(["FollowUps"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { followUps: { query: ListFollowUps, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { campaigns, setup, titles } = texts;
      const own = campaigns.followUps;
      const { format } = words;
      const add = { label: own.add, href: StaffRoute.NewFollowUp.href() };
      return Page(h, {
        props: { title: titles.FollowUps },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p(own.intro),
            Loaded(h, words, h.queries.followUps, (followUps) =>
              Table(h, words, {
                rows: followUps,
                key: ({ id }) => id,
                empty: { text: own.none, add: null },
                columns: [
                  {
                    name: setup.name,
                    cell: ({ id, name }) =>
                      h.a.attr("href", StaffRoute.FollowUp.href({ params: { id } })).children(name),
                  },
                  { name: own.moment, cell: ({ moment }) => own.when[moment._tag](format.count(moment.days)) },
                  {
                    name: campaigns.state,
                    cell: ({ enabled }) => (enabled ? Badge(h, "good", own.enabled) : Badge(h, "quiet", own.off)),
                  },
                  { name: own.sent, cell: ({ sent }) => format.number(sent), isNumber: true, needsName: true },
                  {
                    name: own.last,
                    cell: ({ lastSentAt }) => (lastSentAt === null ? null : Moment(h, words, lastSentAt)),
                    needsName: true,
                  },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListFollowUps.layer]));
