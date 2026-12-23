/** The files of a project, which staff add and the customer may see. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import { enclosing, Enclosures, Files } from "#components/Files";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProjectFileId, ProjectId } from "#domain/Ids";
import { ProjectView } from "#domain/Projects";
import { addressIn } from "#domain/Site";

import { addresses, commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class AddFiles extends UiHttpApi.CommandService<AddFiles>()("staff/AddProjectFiles", {
  ...commands,
  group: "projects",
  endpoint: "addFiles",
  args: { params: Schema.Struct({ id: ProjectId }), files: Files },
  request: ({ files, params }) => ({ params, payload: enclosing(files) }),
}) {}
class RemoveFile extends UiHttpApi.CommandService<RemoveFile>()("staff/RemoveProjectFile", {
  ...commands,
  group: "projects",
  endpoint: "removeFile",
}) {}

const AddForm = Form.about("ProjectFilesForm", ProjectId, {
  input: Schema.Struct({ enclosures: Enclosures }),
  command: AddFiles,
  args: ({ enclosures: { files } }, id) => ({ params: { id }, files }),
  isOnceOnly: true,
});

const Of = Schema.Struct({ id: ProjectId, fileId: ProjectFileId });
const RemoveButton = Action.make("RemoveProjectFileButton", Of, {
  command: RemoveFile,
  args: (params) => ({ params }),
});

export const ProjectFiles = Html.component({
  name: "ProjectFiles",
  props: Schema.Struct({ project: ProjectView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { files: own } = texts.projects;
      const { files, id } = h.props.project;
      const mayRemove = (admin: { readonly id: string } | null) =>
        admin?.id === visit.session?.id || visit.may("projects.edit");
      return Part(
        h,
        { title: messages.vocabulary.projectPart.files },
        Table(h, words, {
          rows: files,
          key: (file) => file.id,
          empty: { text: own.empty, add: null },
          columns: [
            {
              name: own.name,
              cell: (file) =>
                h.div(
                  h.a
                    .attrs({
                      href: addressIn(visit.site, addresses.projects.download({ params: { id, fileId: file.id } })),
                      rel: "external",
                      download: "",
                    })
                    .children(file.name),
                  h.div.class("faint small").children(format.fileSize(file.size)),
                ),
            },
            {
              name: own.added,
              needsName: true,
              cell: (file) =>
                h.div(Moment(h, words, file.createdAt), h.div.class("faint small").children(file.admin?.name)),
            },
            {
              name: null,
              cell: (file) =>
                mayRemove(file.admin) &&
                RemoveButton(h, {
                  key: file.id,
                  props: {
                    subject: { id, fileId: file.id },
                    label: messages.common.remove,
                    look: "plain",
                    doubt: { question: own.removeQuestion(file.name), consequence: own.removeConsequence },
                  },
                }),
            },
          ],
        }),
        AddForm(h, {
          props: {
            subject: id,
            success: own.kept,
            initial: { enclosures: { files: [], limits: visit.site.files.messages } },
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(fields.files(fields.cell("enclosures")), fields.submit(own.upload));
          },
        }),
      );
    },
  })
  .pipe(Component.provide([AddFiles.layer, RemoveFile.layer]));
