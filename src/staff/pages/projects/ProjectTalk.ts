/**
 * What staff write in a project: notes among themselves, in which whoever is
 * named with an @ gets a mail, and messages that the customer reads as well.
 */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Prose } from "#components/Prose";
import { Part } from "#components/Record";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";
import { ProjectId } from "#domain/Ids";
import { ProjectMessageInput, ProjectView } from "#domain/Projects";
import { Colleague } from "#domain/Support";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class PostMessage extends UiHttpApi.CommandService<PostMessage>()("staff/PostMessage", {
  ...commands,
  group: "projects",
  endpoint: "post",
}) {}

const WritingForm = Form.about("ProjectWritingForm", ProjectId, {
  input: ProjectMessageInput,
  command: PostMessage,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

export const ProjectTalk = Html.component({
  name: "ProjectTalk",
  props: Schema.Struct({ project: ProjectView, workers: Schema.Array(Colleague) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { talk: own } = texts.projects;
      const { project, workers } = h.props;
      const { customer, id, messages } = project;
      const named = Array.filter(workers, (worker) => worker.id !== visit.session?.id);
      return Part(
        h,
        { title: words.messages.vocabulary.projectPart.messages },
        WritingForm(h, {
          props: { subject: id, success: own.posted, initial: { message: "", toCustomer: false } },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const toCustomer = fields.cell("toCustomer");
            return fields.form(
              fields.writing(fields.cell("message"), {
                label: toCustomer.value ? own.message : own.note,
                hint: toCustomer.value ? own.messageHint : own.noteHint,
                rows: 4,
                isOwn: true,
                ready: [
                  {
                    title: own.mention,
                    texts: Array.map(named, ({ id: worker, name }) => ({ id: worker, name, text: `@${name} ` })),
                  },
                ],
              }),
              customer !== null && fields.checkbox(toCustomer, { label: own.toCustomer }),
              fields.submit(own.post),
            );
          },
        }),
        Array.isReadonlyArrayNonEmpty(messages) &&
          h.div.attrs({ role: "log", "aria-label": words.messages.vocabulary.projectPart.messages }).children(
            h.ol.class("conversation").children(
              ...Array.map(messages, (message) =>
                h.li
                  .key(message.id)
                  .class("message", message.toCustomer && "message-own")
                  .children(
                    h.div
                      .class("row-apart")
                      .children(
                        h.div
                          .class("row")
                          .children(
                            h.strong(message.author?.name ?? own.former),
                            message.toCustomer && h.span.class("faint small").children(own.toCustomerShort),
                          ),
                        h.span.class("faint small").children(Moment(h, words, message.createdAt)),
                      ),
                    Prose(h, message.message),
                  ),
              ),
            ),
          ),
      );
    },
  })
  .pipe(Component.provide(PostMessage.layer));
