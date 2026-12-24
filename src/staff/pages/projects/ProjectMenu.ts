/** What else can be done with a project: to change what it is about, to follow it, to fill in what is rare, to write to its customer, and to delete it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as More from "#components/More";
import { ProjectId } from "#domain/Ids";
import { ProjectView } from "#domain/Projects";

import { commands, removals } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { watchEntry } from "../../Watch.ts";
import { StartTimer, StopTimer } from "./Queries.ts";

class WatchProject extends UiHttpApi.CommandService<WatchProject>()("staff/WatchProject", {
  ...commands,
  group: "projects",
  endpoint: "watch",
}) {}
class RemoveProject extends UiHttpApi.CommandService<RemoveProject>()("staff/RemoveProject", {
  ...removals,
  group: "projects",
  endpoint: "remove",
}) {}

const watching = (watches: boolean) =>
  More.doing({ command: WatchProject, args: (id: ProjectId) => ({ params: { id }, payload: { watches } }) });

const Entries = More.make("ProjectEntries", ProjectId, {
  // What belongs to a task is timed in its line.
  start: More.doing({
    command: StartTimer,
    needs: "projects.change",
    args: (id: ProjectId) => ({ params: { id }, payload: { taskId: null } }),
  }),
  stop: More.doing({ command: StopTimer, args: (id: ProjectId) => ({ params: { id } }) }),
  watch: watching(true),
  unwatch: watching(false),
  remove: More.doing({
    command: RemoveProject,
    needs: "projects.delete",
    args: (id: ProjectId) => ({ params: { id } }),
    backTo: () => StaffRoute.Projects.href(),
  }),
});

export const ProjectMenu = Html.component({
  name: "ProjectMenu",
  props: Schema.Struct({ project: ProjectView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit } = h.reads;
      const { menu: own } = texts.projects;
      const { customer, id, tasks, time, watchers } = h.props.project;
      const params = { id };
      const isWatched = Array.some(watchers, (watcher) => watcher.id === visit.session?.id);
      const isTimed = Array.some(
        time,
        ({ admin, span, taskId }) => span._tag === "Running" && taskId === null && admin?.id === visit.session?.id,
      );
      const mayEdit = visit.may("projects.edit");
      return Entries(h, {
        props: {
          subject: id,
          entries: [
            mayEdit && {
              label: texts.projects.project.forms.edit,
              icon: "edit",
              href: StaffRoute.Project.href({ params, search: { form: "edit" } }),
            },
            isTimed
              ? { name: "stop", label: texts.projects.project.stop, icon: "pause" }
              : { name: "start", label: texts.projects.project.start, icon: "play" },
            watchEntry(texts, isWatched),
            visit.may("projects.change") && {
              label: own.takeList,
              icon: "add",
              href: StaffRoute.Project.href({ params, search: { form: "list" } }),
            },
            mayEdit &&
              Array.isReadonlyArrayNonEmpty(tasks) && {
                label: own.keepList,
                icon: "check",
                href: StaffRoute.Project.href({ params, search: { form: "keep" } }),
              },
            mayEdit &&
              customer !== null && {
                label: own.link,
                icon: "link",
                href: StaffRoute.Project.href({ params, search: { form: "link" } }),
              },
            customer !== null &&
              visit.sees("Mailings") && {
                label: own.mail,
                icon: "mail",
                href: StaffRoute.Mailings.href({ search: { project: id } }),
              },
            {
              name: "remove",
              label: own.remove,
              icon: "delete",
              isBad: true,
              doubt: { question: own.removeQuestion, consequence: own.removeConsequence },
            },
          ],
        },
      });
    },
  })
  .pipe(Component.provide([StartTimer.layer, StopTimer.layer, WatchProject.layer, RemoveProject.layer]));
