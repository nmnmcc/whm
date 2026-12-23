/** The projects that the operator works on for the customer, the newest first. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { ProgressOf } from "#components/Projects";
import { Day, Pager } from "#components/Show";
import { ProjectBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListProjects extends UiHttpApi.QueryService<ListProjects>()("customer/ListProjects", {
  ...queries,
  group: "ownProjects",
  endpoint: "list",
}) {}

export const Projects = Html.component({
  name: "Projects",
  props: Schema.Struct({ route: CustomerRoute.subset(["Projects"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { projects: { query: ListProjects, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { projects: own } = texts;
      const { before } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Projects },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.projects, (found) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: found.entries,
                  key: ({ id }) => id,
                  empty: { text: own.empty, add: null },
                  columns: [
                    {
                      name: own.title,
                      cell: ({ id, title }) =>
                        h.a.attr("href", CustomerRoute.Project.href({ params: { id } })).children(title),
                    },
                    { name: own.state, cell: ({ status }) => ProjectBadge(h, words, status) },
                    {
                      name: words.messages.common.project.dueOn,
                      needsName: true,
                      cell: ({ dueOn }) => dueOn !== null && Day(h, words, dueOn),
                    },
                    { name: own.progress, cell: ({ id, progress }) => ProgressOf(h, words, id, progress) },
                  ],
                }),
                Pager(h, words, before, nextOf(found), (more) => CustomerRoute.Projects.href({ search: more })),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListProjects.layer));
