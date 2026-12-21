/** The statuses that projects can have. wsctl gives two of them by itself, and the operator can add more. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { ProjectBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { OwnProjectStatusId } from "#domain/Ids";
import { meaningsOf, ProjectStatusEdit, ProjectStatusId, ProjectStatusInput } from "#domain/Projects";
import { Hue, ProjectMeaning, UsualProjectStatus } from "#domain/Vocabulary";
import { projectStatusName } from "#localization/Statuses";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListProjectStatuses, statusesIn } from "./Queries.ts";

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

const isUsual = Schema.is(UsualProjectStatus);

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

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { ProjectStatuses: address } = Router.navigable(StaffRoute);
const back = StaffRoute.ProjectStatuses.href();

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
      const { common, vocabulary } = words.messages;
      const { customers, projects, support } = texts;
      const { statuses: own } = projects;
      const { departments, succession } = support;
      const { edit, remove } = h.props.route.search;

      const inputs = (
        form: Fields.Parts<typeof ProjectStatusEdit.Encoded>,
        { meanings, nameHint }: { readonly nameHint: string; readonly meanings: ReadonlyArray<ProjectMeaning> },
      ) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.translated(fields.cell("name"), { label: own.name, hint: nameHint }),
          fields.optionalSelect(fields.cell("hue"), {
            label: own.hue,
            none: own.usualHue,
            isExpected: true,
            options: Array.map(Hue.literals, (value) => ({ value, label: customers.groups.hues[value] })),
          }),
          meanings.length > 1 &&
            fields.select(fields.cell("meaning"), {
              label: own.meaning,
              hint: own.meaningHint,
              options: Array.map(meanings, (value) => ({ value, label: vocabulary.projectMeaning[value] })),
            }),
          fields.integer(fields.cell("position"), { label: departments.position, hint: departments.positionHint }),
          fields.finish(common.save, back),
        );
      };

      return Page(h, {
        props: { title: texts.titles.ProjectStatuses },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.ProjectStatuses.href({ search: { edit: "new" } }),
            }),
            h.p(own.intro),
            Loaded(h, words, h.queries.statuses, (statuses) =>
              h.div.class("stack").children(
                Editing(h, edit, statuses, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { name: {}, hue: null, meaning: "open", position: 2 } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(form, { nameHint: own.nameHint, meanings: ProjectMeaning.literals }),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (status) =>
                      EditForm(h, {
                        props: { subject: status.id, initial: filled(status) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) =>
                          inputs(form, {
                            nameHint: isUsual(status.id) ? own.usualNameHint : own.nameHint,
                            meanings: meaningsOf(status.id),
                          }),
                      }),
                  },
                }),
                ...Array.map(
                  Array.filter(statuses, ({ id }) => id === remove),
                  (status) =>
                    h.section
                      .key(status.id)
                      .class("card stack")
                      .children(
                        h.h2(succession.remove(projectStatusName(words, status))),
                        remove !== undefined &&
                          RemoveForm(h, {
                            props: { subject: remove, initial: { successor: null } },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) => {
                              const fields = Fields.of(h, words, form);
                              return fields.form(
                                fields.optionalSelect(fields.cell("successor"), {
                                  label: succession.successor,
                                  hint: own.successorHint,
                                  isExpected: true,
                                  options: statusesIn(
                                    words,
                                    Array.filter(statuses, ({ id }) => id !== remove),
                                  ),
                                }),
                                fields.finish(common.remove, back),
                              );
                            },
                          }),
                      ),
                ),
                Table(h, words, {
                  rows: statuses,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: own.name,
                      cell: (status) =>
                        h.a
                          .attr("href", StaffRoute.ProjectStatuses.href({ search: { edit: status.id } }))
                          .children(ProjectBadge(h, words, status)),
                    },
                    {
                      name: own.meaning,
                      needsName: true,
                      cell: ({ meaning }) => vocabulary.projectMeaning[meaning],
                    },
                    {
                      name: null,
                      cell: (status) =>
                        !isUsual(status.id) &&
                        h.a
                          .attrs({
                            href: StaffRoute.ProjectStatuses.href({ search: { remove: status.id } }),
                            "aria-label": succession.remove(projectStatusName(words, status)),
                          })
                          .children(common.remove),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProjectStatuses.layer, AddStatus.layer, EditStatus.layer, RemoveStatus.layer]));
