/** What everyone did, and what wsctl did by itself. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { ActorKind } from "#domain/Vocabulary";
import { activityText } from "#localization/ActivityText";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Days, LogLine, NoEntries } from "./Log.ts";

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

/** Who did something, at a glance. */
export const icons: Readonly<Record<ActorKind, string>> = {
  system: "schedule",
  admin: "badge",
  customer: "person",
  gateway: "credit_card",
  mail: "mail",
};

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
      const { activities: own } = texts.logs;
      const { vocabulary } = words.messages;
      const { before, ...filter } = h.props.route.search;
      const by = (admins: ReadonlyArray<{ readonly id: string; readonly name: string }>) =>
        Filter(
          h,
          FilterChoice({
            label: own.by,
            name: "actor",
            value: filter.actor,
            options: Array.map(ActorKind.literals, (value) => ({ value, label: vocabulary.actorKind[value] })),
          }),
          ...(Array.isReadonlyArrayEmpty(admins)
            ? []
            : [
                FilterChoice({
                  label: vocabulary.actorKind.admin,
                  name: "adminId",
                  value: filter.adminId,
                  options: Array.map(admins, ({ id, name }) => ({ value: id, label: name })),
                }),
              ]),
        );
      return Page(h, {
        props: { title: texts.titles.Activities },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.reports.logs.Activities }),
            h.div.class("stack").children(
              visit.sees("Admins") ? Loaded(h, words, h.queries.admins, by) : by([]),
              filter.customerId !== undefined &&
                h.p(own.ofOne, " ", h.a.attr("href", StaffRoute.Activities.href()).children(own.ofAll)),
              Loaded(h, words, h.queries.activities, (activities) =>
                h.div.class("stack").children(
                  Array.isReadonlyArrayNonEmpty(activities.entries)
                    ? Days(h, h.reads, activities.entries, ({ activity, actor, createdAt, customer, id, ip, name }) =>
                        LogLine(h, words, {
                          id,
                          title: activityText(activity, texts, words.format),
                          about: [
                            name ?? vocabulary.actorKind[actor],
                            // Who changes the own account is named once.
                            customer === null || customer.name === name ? "" : own.about(customer.name),
                            ip,
                          ],
                          createdAt,
                          icon: icons[actor],
                          ...(customer === null || !visit.sees("Customer")
                            ? {}
                            : { href: StaffRoute.Customer.href({ params: { id: customer.id } }) }),
                        }),
                      )
                    : NoEntries(h, words, filter, "history"),
                  Pager(h, words, before, nextOf(activities), (more) =>
                    StaffRoute.Activities.href({ search: { ...filter, ...more } }),
                  ),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListActivities.layer, ListColleagues.layer]));
