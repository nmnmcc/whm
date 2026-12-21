/** The projects that staff work on, the newest first. Who may see all of them can narrow the list down to their own. */
import { Array, Schema, Struct } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { ProgressOf } from "#components/Projects";
import { Day, Pager } from "#components/Show";
import { ProjectBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProjectMeaning } from "#domain/Vocabulary";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProjects } from "./Queries.ts";

export const Projects = Html.component({
  name: "Projects",
  props: Schema.Struct({ route: StaffRoute.subset(["Projects"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { projects: { query: ListProjects, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { messages } = words;
      const { titles } = texts;
      const { list: own } = texts.projects;
      const filter = h.props.route.search;
      const { before, customerId, invoiceId, only, search, state, ticketId } = filter;
      const isOfOne = customerId !== undefined || ticketId !== undefined || invoiceId !== undefined;

      return Page(h, {
        props: { title: titles.Projects },
        view: (page) =>
          h.section.class("stack").children(
            visit.sees("NewProject")
              ? Heading(h, page.title(h.h1), {
                  label: titles.NewProject,
                  href: StaffRoute.NewProject.href({
                    search: customerId === undefined ? {} : { customer: customerId },
                  }),
                })
              : page.title(h.h1),
            Filter(
              h,
              FilterText({ label: messages.common.search, name: "search", value: search }),
              FilterChoice({
                label: own.state,
                name: "state",
                value: state,
                options: Array.map(ProjectMeaning.literals, (value) => ({
                  value,
                  label: messages.vocabulary.projectMeaning[value],
                })),
              }),
              // Who sees only their own has nothing to narrow down.
              visit.may("projects.all") &&
                FilterChoice({
                  label: own.whose,
                  name: "only",
                  value: only,
                  options: [{ value: "mine", label: own.mine }],
                }),
            ),
            isOfOne &&
              h.p.class("notice row").children(
                own.narrowed,
                h.a
                  .attr(
                    "href",
                    StaffRoute.Projects.href({
                      search: Struct.omit(filter, ["before", "customerId", "ticketId", "invoiceId"]),
                    }),
                  )
                  .children(own.everything),
              ),
            Loaded(h, words, h.queries.projects, (found) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: found.entries,
                  key: ({ id }) => id,
                  empty: own.empty,
                  columns: [
                    {
                      name: own.title,
                      cell: ({ customer, id, title: called }) =>
                        h.div(
                          h.a.attr("href", StaffRoute.Project.href({ params: { id } })).children(called),
                          h.div.class("faint small").children(customer?.name ?? own.noCustomer),
                        ),
                    },
                    { name: own.state, cell: ({ status }) => ProjectBadge(h, words, status) },
                    {
                      name: own.assignee,
                      needsName: true,
                      cell: ({ assignee }) =>
                        assignee === null ? h.span.class("faint").children(own.nobody) : assignee.name,
                    },
                    {
                      name: messages.common.project.dueOn,
                      needsName: true,
                      cell: ({ dueOn }) => dueOn !== null && Day(h, words, dueOn),
                    },
                    { name: own.progress, cell: ({ id, progress }) => ProgressOf(h, words, id, progress) },
                  ],
                }),
                Pager(h, words, before, nextOf(found), (more) =>
                  StaffRoute.Projects.href({ search: { ...Struct.omit(filter, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListProjects.layer));
