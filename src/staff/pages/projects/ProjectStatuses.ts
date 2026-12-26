/** The statuses that projects can have. wsctl gives two of them by itself, and the operator can add more. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { ProjectBadge } from "#components/Status";
import { Words } from "#components/Words";
import { OwnProjectStatusId } from "#domain/Ids";
import { meaningsOf, ProjectStatus, ProjectStatusEdit, ProjectStatusId, ProjectStatusInput } from "#domain/Projects";
import { ProjectMeaning, UsualProjectStatus } from "#domain/Vocabulary";
import { projectStatusName } from "#localization/Statuses";

import { commands, queries } from "../../Client.ts";
import { KeptStatuses } from "../../KeptStatuses.ts";
import { StaffRoute } from "../../routes.ts";
import * as StatusTable from "../../StatusTable.ts";
import { Texts } from "../../Texts.ts";
import { ListProjectStatuses } from "./Queries.ts";

const of = { ...commands, group: "projectSetup" } as const;

class CountStatuses extends UiHttpApi.QueryService<CountStatuses>()("staff/CountProjectStatuses", {
  ...queries,
  group: "projectSetup",
  endpoint: "statusCounts",
}) {}
class AddStatus extends UiHttpApi.CommandService<AddStatus>()("staff/AddProjectStatus", {
  ...of,
  endpoint: "addStatus",
}) {}
class ArrangeStatuses extends UiHttpApi.CommandService<ArrangeStatuses>()("staff/ArrangeProjectStatuses", {
  ...of,
  endpoint: "arrangeStatuses",
}) {}
class EditStatus extends UiHttpApi.CommandService<EditStatus>()("staff/EditProjectStatus", {
  ...of,
  endpoint: "editStatus",
}) {}
class RemoveStatus extends UiHttpApi.CommandService<RemoveStatus>()("staff/RemoveProjectStatus", {
  ...of,
  endpoint: "removeStatus",
}) {}

const AddForm = Form.make("AddForm", {
  input: ProjectStatusInput,
  command: AddStatus,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", ProjectStatusId, {
  input: ProjectStatusEdit,
  command: EditStatus,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ProjectStatusEdit);

const RemoveForm = Form.about("RemoveForm", OwnProjectStatusId, {
  input: Schema.Struct({ successor: ProjectStatusId }),
  command: RemoveStatus,
  needs: "settings.delete",
  args: (query, id) => ({ params: { id }, query }),
});

const kind: StatusTable.Kind<ProjectStatusId, OwnProjectStatusId, ProjectMeaning, ProjectStatus> = {
  nameOf: projectStatusName,
  badge: ProjectBadge,
  meanings: {
    all: ProjectMeaning.literals,
    of: meaningsOf,
    names: ({ messages }) => messages.vocabulary.projectMeaning,
    isTimed: (meaning) => meaning === "open",
  },
  isOwn: (id): id is OwnProjectStatusId => !Schema.is(UsualProjectStatus)(id),
  editing: (project) => StaffRoute.Statuses.href({ search: { project } }),
  removing: (removeProject) => StaffRoute.Statuses.href({ search: { removeProject } }),
};

const ProjectStatusTable = StatusTable.make("ProjectStatusTable", ProjectStatus, kind, {
  arrange: (ids) => ArrangeStatuses.make({ payload: ids }),
  edit: ({ id, ...status }) =>
    EditStatus.make({ params: { id }, payload: Struct.pick(status, ["name", "hue", "meaning"]) }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });
const { Statuses: address } = Router.navigable(StaffRoute);

export const ProjectStatuses = Html.component({
  name: "ProjectStatuses",
  props: Schema.Struct({ route: StaffRoute.subset(["Statuses"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    statuses: { query: ListProjectStatuses, args: () => ({}) },
    counts: { query: CountStatuses, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { removeProject, project } = h.props.route.search;
      const { counts, statuses } = h.queries;
      const saved = { Sent: () => Message.Saved() };
      return Loaded(h, words, AsyncResult.all({ counts, statuses }), (found) => {
        const countOf = (id: ProjectStatusId | undefined) =>
          Option.match(
            Array.findFirst(found.counts, (count) => count.id === id),
            { onNone: () => 0, onSome: ({ projects }) => projects },
          );
        const left = countOf(removeProject);
        return KeptStatuses(
          h,
          h.reads,
          {
            title: texts.titles.Projects,
            back: StaffRoute.Statuses.href(),
            statuses: found.statuses,
            table: ProjectStatusTable(h, {
              props: {
                rows: Array.map(found.statuses, (status) => ({ id: status.id, status, count: countOf(status.id) })),
              },
            }),
            edit: project,
            remove: removeProject,
            uses: left === 0 ? [] : [{ icon: "note", name: texts.titles.Projects, end: words.format.number(left) }],
          },
          kind,
          {
            adding: (inputs) =>
              AddForm(h, {
                props: { subject: null, initial: { name: {}, hue: null, meaning: "open" } },
                onEmit: saved,
                view: inputs,
              }),
            changing: (status, inputs) =>
              EditForm(h, {
                props: { subject: status.id, initial: filled(status) },
                onEmit: saved,
                view: inputs,
              }),
            removing: (id, successor) =>
              RemoveForm(h, {
                props: { subject: id, initial: { successor: "" } },
                onEmit: saved,
                view: successor,
              }),
          },
        );
      });
    },
  })
  .pipe(
    Component.provide([
      ListProjectStatuses.layer,
      CountStatuses.layer,
      AddStatus.layer,
      ArrangeStatuses.layer,
      EditStatus.layer,
      RemoveStatus.layer,
    ]),
  );
