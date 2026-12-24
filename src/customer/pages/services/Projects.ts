/** The projects that the operator works on for the customer: those that go on, then those that are done. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { ProgressOf } from "#components/Projects";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Empty, Pager } from "#components/Show";
import { ProjectBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import type { ProjectMeaning } from "#domain/Vocabulary";
import { purchaseName } from "#localization/Purchases";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { feeText } from "./ProjectFee.ts";

class ListProjects extends UiHttpApi.QueryService<ListProjects>()("customer/ListProjects", {
  ...queries,
  group: "ownProjects",
  endpoint: "list",
}) {}
class SumUpProjects extends UiHttpApi.QueryService<SumUpProjects>()("customer/SumUpProjects", {
  ...queries,
  group: "ownProjects",
  endpoint: "summary",
}) {}

export const Projects = Html.component({
  name: "Projects",
  props: Schema.Struct({ route: CustomerRoute.subset(["Projects"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    projects: { query: ListProjects, args: ({ props }) => ({ query: props.route.search }) },
    summary: { query: SumUpProjects, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { projects: own } = texts;
      const { project: shown } = words.messages.common;
      const { before, state } = h.props.route.search;
      const title = texts.titles.Projects;
      const summary = AsyncResult.value(h.queries.summary);
      const view = (label: string, meaning: ProjectMeaning | undefined) => ({
        label,
        href: CustomerRoute.Projects.href({ search: meaning === undefined ? {} : { state: meaning } }),
        isCurrent: state === meaning,
        count: Option.getOrUndefined(
          Option.map(summary, ({ done, open }) =>
            format.number(meaning === undefined ? done + open : { done, open }[meaning]),
          ),
        ),
      });
      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            Views(h, title, [view(own.all, undefined), view(own.open, "open"), view(own.done, "done")]),
            Loaded(h, words, h.queries.projects, (found) =>
              Array.isReadonlyArrayEmpty(found.entries)
                ? Empty(h, { text: own.empty })
                : h.div.class("stack").children(
                    Several(
                      h,
                      words,
                      { rows: found.entries, name: (project) => project.title, actions: false },
                      List(h, words, {
                        label: title,
                        rows: found.entries,
                        name: (project) => project.title,
                        href: ({ id }) => CustomerRoute.Project.href({ params: { id } }),
                        first: { name: own.title },
                        columns: [
                          {
                            name: shown.service,
                            cell: (_, { service }) =>
                              service === null ? null : purchaseName(words, { _tag: "Service", ...service }),
                          },
                          { name: shown.assignee, cell: (_, { assignee }) => assignee },
                          {
                            name: own.begin,
                            cell: (within, { createdAt }) => Day(within, words, format.dayOf(createdAt)),
                          },
                          {
                            name: shown.dueOn,
                            cell: (within, { dueOn }) => (dueOn === null ? null : Day(within, words, dueOn)),
                          },
                          { name: own.progress, cell: (within, { progress }) => ProgressOf(within, words, progress) },
                          { name: own.state, cell: (within, { status }) => ProjectBadge(within, words, status) },
                          {
                            name: own.fee,
                            isNumber: true,
                            cell: (_, { fee }) => (fee === null ? null : feeText(texts, words, fee)),
                          },
                        ],
                        next: ({ id, waiting: [task] }) =>
                          task === undefined
                            ? null
                            : {
                                label: own.confirm,
                                href: CustomerRoute.Project.href({
                                  params: { id },
                                  search: { do: "accept", task: task.id },
                                }),
                              },
                      }),
                    ),
                    Pager(h, words, before, nextOf(found), (more) =>
                      CustomerRoute.Projects.href({ search: { ...(state === undefined ? {} : { state }), ...more } }),
                    ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProjects.layer, SumUpProjects.layer]));
