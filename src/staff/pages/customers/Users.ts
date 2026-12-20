/** The people who sign in on the side of customers, and the way to find one of them. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { UserLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListUsers extends UiHttpApi.QueryService<ListUsers>()("staff/ListUsers", {
  ...queries,
  group: "users",
  endpoint: "list",
}) {}

export const Users = Html.component({
  name: "Users",
  props: Schema.Struct({ route: StaffRoute.subset(["Users"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { users: { query: ListUsers, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, entrance } = words.messages;
      const { fields, people: own } = texts.customers;
      const { before, ...filter } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Users },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Filter(
              h,
              words,
              StaffRoute.Users.href(),
              FilterText(h, { label: own.search, name: "search", value: filter.search }),
            ),
            Loaded(h, words, h.queries.users, (users) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: users.entries,
                  key: ({ id }) => id,
                  empty: filter.search === undefined ? common.nothing : common.notFound,
                  columns: [
                    { name: fields.name, cell: (user) => UserLink(h, visit, user) },
                    {
                      name: entrance.signIn.email,
                      cell: ({ email, isVerified }) =>
                        h.div.class("row").children(email, !isVerified && Badge(h, "warn", own.unverified)),
                    },
                    {
                      name: own.twoStep,
                      cell: ({ isTwoStep }) => (isTwoStep ? Badge(h, "good", own.on) : Badge(h, "quiet", own.off)),
                    },
                    {
                      name: fields.lastLogin,
                      cell: ({ lastLoginAt, lastLoginIp }) =>
                        lastLoginAt === null
                          ? fields.never
                          : h.div(Moment(h, words, lastLoginAt), h.div.class("faint small").children(lastLoginIp)),
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(users), (more) =>
                  StaffRoute.Users.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListUsers.layer));
