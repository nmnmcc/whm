/** A project as its customer sees it: how far it has come, and the parts that the operator shows. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { ProgressOf, worked } from "#components/Projects";
import { Prose } from "#components/Prose";
import { Head, Part } from "#components/Record";
import { Badge, Day, Facts, Moment } from "#components/Show";
import { ProjectBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { minutesBetween } from "#domain/Projects";
import { addressIn } from "#domain/Site";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetProject extends UiHttpApi.QueryService<GetProject>()("customer/GetProject", {
  ...queries,
  group: "ownProjects",
  endpoint: "get",
}) {}

export const Project = Html.component({
  name: "Project",
  props: Schema.Struct({ route: CustomerRoute.subset(["Project"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { project: { query: GetProject, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { project: shown } = messages.common;
      const parts = messages.vocabulary.projectPart;
      const { projects: own } = texts;
      return LoadedPage(h, words, h.queries.project, (project) => {
        const { createdAt, dueOn, files, id, progress, status, tasks, time, title } = project;
        return Page(h, {
          props: { title },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, { title: page.title(h.h1), state: ProjectBadge(h, words, status) }),
              Facts(h, [
                [shown.dueOn, dueOn === null ? null : Day(h, words, dueOn)],
                [own.progress, ProgressOf(h, words, id, progress)],
                [own.since, Day(h, words, format.dayOf(createdAt))],
                [
                  shown.altogether,
                  time === null || Array.isReadonlyArrayEmpty(time)
                    ? null
                    : worked(
                        words,
                        Array.reduce(time, 0, (sum, each) => sum + minutesBetween(each.startedAt, each.endedAt)),
                      ),
                ],
              ]),
              tasks !== null &&
                Part(
                  h,
                  { title: parts.tasks },
                  Table(h, words, {
                    rows: tasks,
                    key: (task) => task.id,
                    empty: { text: shown.noTasks, add: null },
                    columns: [
                      { name: shown.task, cell: (task) => task.title },
                      {
                        name: shown.dueOn,
                        needsName: true,
                        cell: (task) => task.dueOn !== null && Day(h, words, task.dueOn),
                      },
                      { name: null, cell: (task) => task.doneAt !== null && Badge(h, "good", shown.done) },
                    ],
                  }),
                ),
              time !== null &&
                Part(
                  h,
                  { title: parts.time },
                  Table(h, words, {
                    rows: time,
                    key: (each) => each.id,
                    empty: { text: own.noTime, add: null },
                    columns: [
                      {
                        name: shown.who,
                        cell: (each) =>
                          h.div(
                            each.name ?? own.someone,
                            each.task !== null && h.div.class("faint small").children(each.task),
                          ),
                      },
                      { name: shown.began, needsName: true, cell: (each) => Moment(h, words, each.startedAt) },
                      {
                        name: shown.duration,
                        isNumber: true,
                        cell: (each) => worked(words, minutesBetween(each.startedAt, each.endedAt)),
                      },
                    ],
                  }),
                ),
              files !== null &&
                Part(
                  h,
                  { title: parts.files },
                  Table(h, words, {
                    rows: files,
                    key: (file) => file.id,
                    empty: { text: own.noFiles, add: null },
                    columns: [
                      {
                        name: own.file,
                        cell: (file) =>
                          h.div(
                            h.a
                              .attrs({
                                href: addressIn(
                                  visit.site,
                                  addresses.ownProjects.download({ params: { id, fileId: file.id } }),
                                ),
                                rel: "external",
                                download: "",
                              })
                              .children(file.name),
                            h.div.class("faint small").children(format.fileSize(file.size)),
                          ),
                      },
                      { name: own.added, needsName: true, cell: (file) => Moment(h, words, file.createdAt) },
                    ],
                  }),
                ),
              project.messages !== null &&
                Part(
                  h,
                  { title: parts.messages },
                  Array.isReadonlyArrayEmpty(project.messages)
                    ? h.p.class("empty").children(own.noMessages)
                    : h.div.attrs({ role: "log", "aria-label": parts.messages }).children(
                        h.ol.class("conversation").children(
                          ...Array.map(project.messages, (message) =>
                            h.li
                              .key(message.id)
                              .class("message")
                              .children(
                                h.div
                                  .class("row-apart")
                                  .children(
                                    h.strong(message.name ?? own.someone),
                                    h.span.class("faint small").children(Moment(h, words, message.createdAt)),
                                  ),
                                Prose(h, message.message),
                              ),
                          ),
                        ),
                      ),
                ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetProject.layer));
