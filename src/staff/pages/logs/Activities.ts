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

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { activityText } from "./ActivityText.ts";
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
      const part =
        filter.userId !== undefined
          ? own.ofPerson
          : filter.customerId !== undefined
            ? own.ofOne
            : filter.program === undefined
              ? undefined
              : own.ofKey;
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
              part !== undefined && h.p(part, " ", h.a.attr("href", StaffRoute.Activities.href()).children(own.ofAll)),
              Loaded(h, words, h.queries.activities, (activities) =>
                h.div.class("stack").children(
                  Array.isReadonlyArrayNonEmpty(activities.entries)
                    ? Days(h, h.reads, activities.entries, (entry) => {
                        const { activity, actor, createdAt, customer, id, ip, name, person, program } = entry;
                        // The account says enough. What is about how someone signs in may be about nobody's account.
                        const whom = customer ?? person;
                        const href =
                          customer !== null
                            ? visit.sees("Customer") && StaffRoute.Customer.href({ params: { id: customer.id } })
                            : person !== null &&
                              visit.sees("User") &&
                              StaffRoute.User.href({ params: { id: person.id } });
                        return LogLine(h, words, {
                          id,
                          title: activityText({ texts, words }, activity),
                          about: [
                            name ?? vocabulary.actorKind[actor],
                            program === null ? "" : own.withKey(program),
                            // Who changes the own account is named once.
                            whom === null || whom.name === name ? "" : own.about(whom.name),
                            ip,
                          ],
                          createdAt,
                          icon: icons[actor],
                          ...(href === false ? {} : { href }),
                        });
                      })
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
