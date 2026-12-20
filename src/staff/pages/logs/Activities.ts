/** What everyone did, and what whm did by itself. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { activityText } from "#localization/ActivityText";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListActivities extends UiHttpApi.QueryService<ListActivities>()("staff/ListActivities", {
  ...queries,
  group: "logs",
  endpoint: "activities",
}) {}
class ListColleagues extends UiHttpApi.QueryService<ListColleagues>()("staff/ListColleagues", {
  ...queries,
  group: "admins",
  endpoint: "list",
}) {}

export const Activities = Html.component({
  name: "Activities",
  props: Schema.Struct({ route: StaffRoute.subset(["Activities"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    activities: { query: ListActivities, args: ({ props }) => ({ query: props.route.search }) },
    admins: { query: ListColleagues, args: ({ reads: { visit } }) => (visit.sees("Admins") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { activities: own, when } = texts.logs;
      const { vocabulary } = words.messages;
      const { before, ...filter } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Activities },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            filter.customerId !== undefined
              ? h.p(own.ofOne, " ", h.a.attr("href", StaffRoute.Activities.href()).children(own.ofAll))
              : visit.sees("Admins") &&
                  Loaded(h, words, h.queries.admins, (admins) =>
                    Filter(
                      h,
                      words,
                      StaffRoute.Activities.href(),
                      FilterChoice(h, words, {
                        label: own.admin,
                        name: "adminId",
                        value: filter.adminId,
                        options: Array.map(admins, ({ id, name }) => ({ value: id, label: name })),
                      }),
                    ),
                  ),
            Loaded(h, words, h.queries.activities, (activities) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: activities.entries,
                  key: ({ id }) => id,
                  columns: [
                    { name: own.what, cell: ({ activity }) => activityText(activity, texts, words.format) },
                    {
                      name: own.who,
                      cell: ({ actor, ip, name }) =>
                        h.div(
                          name ?? vocabulary.actorKind[actor],
                          ip !== "" && h.div.class("faint small").children(ip),
                        ),
                    },
                    {
                      name: own.customer,
                      cell: ({ customer }) => (customer === null ? null : CustomerLink(h, visit, customer)),
                    },
                    { name: when, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  ],
                }),
                Pager(h, words, before, nextOf(activities), (more) =>
                  StaffRoute.Activities.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListActivities.layer, ListColleagues.layer]));
