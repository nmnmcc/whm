/** What the customer writes about a project, and the files that they add to it. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { enclosing, Enclosures, Files, packing, SomeEnclosures } from "#components/Files";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { ProjectId } from "#domain/Ids";
import { OwnProjectMessage } from "#domain/Projects";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const pack = packing(OwnProjectMessage);

class WriteAboutProject extends UiHttpApi.CommandService<WriteAboutProject>()("customer/WriteAboutProject", {
  ...commands,
  group: "ownProjects",
  endpoint: "write",
  args: { id: ProjectId, input: OwnProjectMessage, files: Files },
  request: ({ files, id, input }) => ({ params: { id }, payload: pack(input, files) }),
}) {}
class AddProjectFiles extends UiHttpApi.CommandService<AddProjectFiles>()("customer/AddProjectFiles", {
  ...commands,
  group: "ownProjects",
  endpoint: "addFiles",
  args: { id: ProjectId, files: Files },
  request: ({ files, id }) => ({ params: { id }, payload: enclosing(files) }),
}) {}

const WritingForm = Form.about("ProjectWritingForm", ProjectId, {
  input: Schema.Struct({ ...OwnProjectMessage.fields, enclosures: Enclosures }),
  command: WriteAboutProject,
  args: ({ enclosures: { files }, ...input }, id) => ({ id, input, files }),
  isOnceOnly: true,
});
const FilesForm = Form.about("ProjectFilesForm", ProjectId, {
  input: Schema.Struct({ enclosures: SomeEnclosures }),
  command: AddProjectFiles,
  args: ({ enclosures: { files } }, id) => ({ id, files }),
  isOnceOnly: true,
});

export const WriteProject = Html.component({
  name: "WriteProject",
  props: Schema.Struct({
    id: ProjectId,
    /** Whether files can go along, as the operator shows customers those of the project. */
    takesFiles: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { id, takesFiles } = h.props;
      return WritingForm(h, {
        props: {
          subject: id,
          success: texts.support.ticket.sent,
          initial: { message: "", enclosures: { files: [], limits: visit.site.files.messages } },
        },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.writing(fields.cell("message"), {
              label: texts.projects.reply,
              rows: 4,
              isOwn: false,
              ...(takesFiles ? { enclosures: fields.cell("enclosures") } : {}),
            }),
            fields.submit(texts.support.question.send, "side"),
          );
        },
      });
    },
  })
  .pipe(Component.provide(WriteAboutProject.layer));

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Added: {} });

export const GiveFiles = Html.component({
  name: "GiveFiles",
  props: Schema.Struct({
    id: ProjectId,
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Added()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { back, id } = h.props;
      return FilesForm(h, {
        props: {
          success: null,
          subject: id,
          initial: { enclosures: { files: [], limits: visit.site.files.messages } },
        },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(fields.files(fields.cell("enclosures")), fields.finish(texts.projects.upload, back));
        },
      });
    },
  })
  .pipe(Component.provide(AddProjectFiles.layer));
