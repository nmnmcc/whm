/** What else can be done with a project: to follow it, to fill in what is rare, to write to its customer, and to delete it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as More from "#components/More";
import { ProjectId } from "#domain/Ids";
import { ProjectView } from "#domain/Projects";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class WatchProject extends UiHttpApi.CommandService<WatchProject>()("staff/WatchProject", {
  ...commands,
  group: "projects",
  endpoint: "watch",
}) {}
class RemoveProject extends UiHttpApi.CommandService<RemoveProject>()("staff/RemoveProject", {
  ...commands,
  group: "projects",
  endpoint: "remove",
}) {}

const watching = (watches: boolean) =>
  More.doing({ command: WatchProject, args: (id: ProjectId) => ({ params: { id }, payload: { watches } }) });

const Entries = More.make("ProjectEntries", ProjectId, {
  watch: watching(true),
  unwatch: watching(false),
  remove: More.doing({
    command: RemoveProject,
    needs: "projects.delete",
    args: (id: ProjectId) => ({ params: { id } }),
  }),
});

const Message = UiSchema.TaggedEnum({ Done: { name: Schema.String } });
const Events = UiSchema.TaggedEnum({ Removed: {} });

export const ProjectMenu = Html.component({
  name: "ProjectMenu",
  props: Schema.Struct({ project: ProjectView }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Done: ($, { name }) => (name === "remove" ? $.emit(Events.Removed()) : $.model) },
    view: (h) => {
      const { texts, visit } = h.reads;
      const { menu: own } = texts.projects;
      const { customer, id, tasks, watchers } = h.props.project;
      const params = { id };
      const isWatched = Array.some(watchers, (watcher) => watcher.id === visit.session?.id);
      const mayEdit = visit.may("projects.edit");
      return Entries(h, {
        props: {
          subject: id,
          entries: Array.filter(
            [
              isWatched
                ? { name: "unwatch", label: own.unwatch, icon: "notifications_off" }
                : { name: "watch", label: own.watch, icon: "notifications", success: own.watchHint },
              visit.may("projects.change") && {
                label: own.takeList,
                icon: "playlist_add",
                href: StaffRoute.Project.href({ params, search: { form: "list" } }),
              },
              mayEdit &&
                Array.isReadonlyArrayNonEmpty(tasks) && {
                  label: own.keepList,
                  icon: "playlist_add_check",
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
            (entry) => entry !== false,
          ),
        },
        onEmit: { Done: ({ name }) => Message.Done({ name }) },
      });
    },
  })
  .pipe(Component.provide([WatchProject.layer, RemoveProject.layer]));
