/** The time that was worked on a project: by whom, on which task, for how long, and whether it was billed. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetProject, ProjectPage } from "./Frame.ts";
import { ProjectEntries } from "./ProjectEntries.ts";
import { ListWorkers } from "./Queries.ts";

export const ProjectTime = Html.component({
  name: "ProjectTime",
  props: Schema.Struct({ route: StaffRoute.subset(["ProjectTime"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    project: { query: GetProject, args: ({ props: { route } }) => ({ params: route.params }) },
    workers: { query: ListWorkers, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { route } = h.props;
      const workers = Option.getOrElse(AsyncResult.value(h.queries.workers), Array.empty);
      return ProjectPage(h, h.reads, h.queries.project, "ProjectTime", (project) =>
        ProjectEntries(h, { props: { project, route, workers } }),
      );
    },
  })
  .pipe(Component.provide([GetProject.layer, ListWorkers.layer]));
