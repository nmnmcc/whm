/** The statuses that projects can have. wsctl gives two of them by itself, and the operator can add more. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { ProjectBadge } from "#components/Status";
import { Words } from "#components/Words";
import { OwnProjectStatusId } from "#domain/Ids";
import { meaningsOf, ProjectStatusEdit, ProjectStatusId, ProjectStatusInput } from "#domain/Projects";
import { ProjectMeaning, UsualProjectStatus } from "#domain/Vocabulary";
import { projectStatusName } from "#localization/Statuses";

import { commands } from "../../Client.ts";
import { KeptStatuses } from "../../KeptStatuses.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListProjectStatuses } from "./Queries.ts";

const of = { ...commands, group: "projectSetup" } as const;

class AddStatus extends UiHttpApi.CommandService<AddStatus>()("staff/AddProjectStatus", {
  ...of,
  endpoint: "addStatus",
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
  input: Schema.Struct({ successor: Schema.NullOr(ProjectStatusId) }),
  command: RemoveStatus,
  needs: "settings.delete",
  args: ({ successor }, id) => ({ params: { id }, query: successor === null ? {} : { successor } }),
});

const isOwn = (id: ProjectStatusId): id is OwnProjectStatusId => !Schema.is(UsualProjectStatus)(id);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { ProjectStatuses: address } = Router.navigable(StaffRoute);

export const ProjectStatuses = Html.component({
  name: "ProjectStatuses",
  props: Schema.Struct({ route: StaffRoute.subset(["ProjectStatuses"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { statuses: { query: ListProjectStatuses, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { edit, remove } = h.props.route.search;
      const saved = { Sent: () => Message.Saved() };
      return Page(h, {
        props: { title: texts.titles.ProjectStatuses },
        view: (page) =>
          KeptStatuses(
            h,
            h.reads,
            { title: page.title(h.h1), statuses: h.queries.statuses, edit, remove },
            {
              about: texts.projects.statuses,
              nameOf: (status) => projectStatusName(words, status),
              badge: (status) => ProjectBadge(h, words, status),
              meanings: {
                all: ProjectMeaning.literals,
                of: meaningsOf,
                names: words.messages.vocabulary.projectMeaning,
              },
              isOwn,
              href: (search) => StaffRoute.ProjectStatuses.href({ search }),
            },
            {
              adding: (inputs) =>
                AddForm(h, {
                  props: { subject: null, initial: { name: {}, hue: null, meaning: "open", position: 2 } },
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
                  props: { subject: id, initial: { successor: null } },
                  onEmit: saved,
                  view: successor,
                }),
            },
          ),
      });
    },
  })
  .pipe(Component.provide([ListProjectStatuses.layer, AddStatus.layer, EditStatus.layer, RemoveStatus.layer]));
