/** The files of a project, which staff add and the customer may see. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Lines } from "#components/Lines";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { ProjectFileId, ProjectId } from "#domain/Ids";
import { ProjectView } from "#domain/Projects";
import { addressIn } from "#domain/Site";

import { addresses, commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class RemoveFile extends UiHttpApi.CommandService<RemoveFile>()("staff/RemoveProjectFile", {
  ...commands,
  group: "projects",
  endpoint: "removeFile",
}) {}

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
      const { files: own, talk } = texts.projects;
      const { files, id } = h.props.project;
      const mayRemove = ({ adminId }: ProjectView["files"][number]) =>
        adminId === visit.session?.id || visit.may("projects.edit");
      return Part(
        h,
        {
          title: messages.vocabulary.projectPart.files,
          more: Opening(h, {
            props: {
              label: own.upload,
              look: "text",
              href: StaffRoute.Project.href({ params: { id }, search: { form: "files" } }),
            },
          }),
        },
        Array.isReadonlyArrayEmpty(files)
          ? h.p.class("faint").children(own.empty)
          : Lines(
              h,
              messages.vocabulary.projectPart.files,
              Array.map(files, (file) => ({
                key: file.id,
                name: file.name,
                href: addressIn(visit.site, addresses.projects.download({ params: { id, fileId: file.id } })),
                link: h.a.attrs({ rel: "external", download: file.name }),
                about: Array.join(" · ")([
                  ...Array.fromNullishOr(file.by.name),
                  format.day(format.dayOf(file.createdAt)),
                  // The customer sees the others, and not what came with a note.
                  ...(file.isNote ? [talk.note] : []),
                ]),
                end: h.div.class("row row-end").children(
                  h.span.class("faint small").children(format.fileSize(file.size)),
                  mayRemove(file) &&
                    RemoveButton(h, {
                      props: {
                        subject: { id, fileId: file.id },
                        label: messages.common.remove,
                        icon: "delete",
                        isBare: true,
                        doubt: { question: own.removeQuestion(file.name), consequence: own.removeConsequence },
                      },
                    }),
                ),
              })),
            ),
      );
    },
  })
  .pipe(Component.provide(RemoveFile.layer));
