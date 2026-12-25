/** What has happened to a project, the latest first. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Log } from "#components/Log";
import { Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { activityText } from "#localization/ActivityText";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetProject, ProjectPage } from "./Frame.ts";

class ListEvents extends UiHttpApi.QueryService<ListEvents>()("staff/ListProjectEvents", {
  ...queries,
  group: "projects",
  endpoint: "log",
}) {}

export const ProjectLog = Html.component({
  name: "ProjectLog",
  props: Schema.Struct({ route: StaffRoute.subset(["ProjectLog"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    project: { query: GetProject, args: ({ props: { route } }) => ({ params: route.params }) },
    log: {
      query: ListEvents,
      args: ({ props: { route } }) => ({ params: route.params, query: route.search }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { format, messages } = words;
      const { params, search } = h.props.route;
      return ProjectPage(h, h.reads, h.queries.project, "ProjectLog", () =>
        Loaded(h, words, h.queries.log, (found) =>
          h.section.class("stack").children(
            Array.isReadonlyArrayEmpty(found.entries)
              ? h.p.class("empty").children(messages.common.nothing)
              : Log(
                  h,
                  Array.map(found.entries, ({ activity, actor, createdAt, id, name }) => ({
                    key: id,
                    when: format.instant(createdAt),
                    who: name ?? messages.vocabulary.actorKind[actor],
                    what: activityText(words, activity),
                  })),
                ),
            Pager(h, words, search.before, nextOf(found), (more) =>
              StaffRoute.ProjectLog.href({ params, search: more }),
            ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetProject.layer, ListEvents.layer]));
