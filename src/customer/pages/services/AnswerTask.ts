/** Confirms a task that waits for the customer, or gives it back to the operator, who then has to know why. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { ProjectId, ProjectTaskId } from "#domain/Ids";
import { OwnTaskView, TaskAnswerInput } from "#domain/Projects";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class Answer extends UiHttpApi.CommandService<Answer>()("customer/AnswerTask", {
  ...commands,
  group: "ownProjects",
  endpoint: "answer",
}) {}

const AnswerForm = Form.about("AnswerTaskForm", Schema.Struct({ id: ProjectId, taskId: ProjectTaskId }), {
  input: TaskAnswerInput,
  command: Answer,
  args: (payload, params) => ({ params, payload }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Answered: {} });

export const AnswerTask = Html.component({
  name: "AnswerTask",
  props: Schema.Struct({
    projectId: ProjectId,
    task: OwnTaskView,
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
    update: { Sent: ($) => $.emit(Events.Answered()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { projects: own } = texts;
      const { project: shown } = words.messages.common;
      const { back, projectId, task } = h.props;
      return AnswerForm(h, {
        props: {
          success: null,
          subject: { id: projectId, taskId: task.id },
          initial: { isConfirmed: true, ticked: [], wishedFor: null, note: "" },
        },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const isConfirmed = fields.cell("isConfirmed");
          return fields.form(
            Array.isReadonlyArrayNonEmpty(task.checklist) &&
              fields.checks(fields.cell("ticked"), {
                label: shown.checklist,
                options: Array.map(task.checklist, (line) => ({ value: line, label: line })),
              }),
            isConfirmed.value &&
              fields.optionalMoment(fields.cell("wishedFor"), {
                label: words.messages.vocabulary.taskAnswer.wishedFor,
              }),
            fields.area(fields.cell("note"), { label: own.note, rows: 4 }),
            Effects(h, words, [
              {
                icon: "note",
                name: isConfirmed.value ? own.settled : own.handedBack,
                end: words.format.day(words.today),
              },
              ...(visit.session === null
                ? []
                : [{ icon: "mail" as const, name: texts.titles.Mail, end: visit.session.email }]),
            ]),
            fields.finish(
              isConfirmed.value ? own.confirm : own.giveBack,
              back,
              "main",
              fields.drawn(isConfirmed, (within, tell) =>
                Button(within, {
                  label: isConfirmed.value ? own.giveBack : own.confirm,
                  onPress: tell(isConfirmed.set(!isConfirmed.value)),
                }),
              ),
            ),
          );
        },
      });
    },
  })
  .pipe(Component.provide(Answer.layer));
