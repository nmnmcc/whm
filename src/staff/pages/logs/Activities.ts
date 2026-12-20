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

import { queries } from "../../Client.ts";
import { CustomerLink, UserLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { activityText } from "./ActivityText.ts";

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
      const part =
        filter.userId !== undefined
          ? own.ofPerson
          : filter.customerId !== undefined
            ? own.ofOne
            : filter.program === undefined
              ? undefined
              : own.ofKey;
      return Page(h, {
        props: { title: texts.titles.Activities },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            part !== undefined
              ? h.p(part, " ", h.a.attr("href", StaffRoute.Activities.href()).children(own.ofAll))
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
                    { name: own.what, cell: ({ activity }) => activityText(h.reads, activity) },
                    {
                      name: own.who,
                      cell: ({ actor, ip, name, program }) =>
                        h.div(
                          name ?? vocabulary.actorKind[actor],
                          program !== null && h.div.class("small").children(own.withKey(program)),
                          ip !== "" && h.div.class("faint small").children(ip),
                        ),
                    },
                    {
                      name: own.customer,
                      cell: ({ customer, person }) =>
                        h.div(
                          customer !== null && CustomerLink(h, visit, customer),
                          // Most people have an account in their own name, which says enough.
                          person !== null && person.name !== customer?.name && h.div(UserLink(h, visit, person)),
                        ),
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
