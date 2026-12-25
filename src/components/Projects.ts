/** What both sides show of a project: how far it has come, how long was worked on it, and what was written about it. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { OwnProjectMessageView, Progress, TaskAnswer } from "#domain/Projects";

import { Meter } from "./Control.ts";
import { Prose, Unlinked } from "./Prose.ts";
import { Facts, Moment, Status } from "./Show.ts";
import type { Wording } from "./Words.ts";

/** How many of the tasks are done, as a number and as a bar. */
export const ProgressOf = <M>(h: Html.H<M>, { format, messages }: Wording, { done, tasks }: Progress) => {
  const { project } = messages.common;
  const text = project.progress(format.number(done), format.count(tasks));
  return tasks === 0
    ? h.span.class("faint").children(project.noTasks)
    : Meter(h, { label: text, value: done, most: tasks });
};

/** The same in a line of a list. */
export const ProgressLine = <M>(h: Html.H<M>, { format, messages }: Wording, { done, tasks }: Progress) =>
  tasks === 0
    ? null
    : h.div.class("progress-line").children(
        h.progress.attrs({
          value: `${done}`,
          max: `${tasks}`,
          "aria-label": messages.common.project.progress(format.number(done), format.count(tasks)),
        }),
        h.span(`${format.number(done)} / ${format.number(tasks)}`),
      );

/** Hours and minutes, which read more easily than minutes alone. */
export const worked = ({ format, messages }: Wording, minutes: number): string =>
  messages.common.project.worked(format.number(Math.floor(minutes / 60)), format.number(minutes % 60));

/** What the customer has said of a task, with what they have ticked. */
const Answered = <M>(h: Html.H<M>, words: Wording, { checklist, isConfirmed, task, wishedFor }: TaskAnswer) => {
  const { common, vocabulary } = words.messages;
  return h.div.class("stack").children(
    h.p(
      Status(
        h,
        isConfirmed ? "good" : "warn",
        common.about(vocabulary.taskAnswer[isConfirmed ? "confirmed" : "returned"], task),
      ),
    ),
    Array.isReadonlyArrayNonEmpty(checklist) &&
      h.ul
        .class("ticks")
        .attr("aria-label", common.project.checklist)
        .children(
          ...Array.map(checklist, ({ isTicked, text }) =>
            h.li.key(text).children(Status(h, isTicked ? "good" : "quiet", text)),
          ),
        ),
    Facts(h, [[vocabulary.taskAnswer.wishedFor, wishedFor === null ? null : Moment(h, words, wishedFor)]]),
  );
};

/** One of the messages of a project, with what stands beside the name of whoever has written it. */
export const ProjectMessage = <M, C extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  words: Wording,
  { answer, createdAt, id, isStaff, message, name }: OwnProjectMessageView,
  {
    attached,
    isNote = false,
    mark = null,
    operator,
  }: {
    /** What came with it, below its text. */
    readonly attached?: C;
    /** Whether it stays among staff. */
    readonly isNote?: boolean;
    readonly mark?: string | null;
    /** Who has written what is of nobody any more. */
    readonly operator: string;
  },
) =>
  h.li
    .key(id)
    .class("message", isNote ? "message-note" : isStaff && "message-staff")
    .children(
      h.div
        .class("row-apart")
        .children(
          h.div
            .class("row")
            .children(h.strong(name ?? operator), mark !== null && h.span.class("faint small").children(mark)),
          h.span.class("faint small").children(Moment(h, words, createdAt)),
        ),
      answer !== null && Answered(h, words, answer),
      message !== "" && (isStaff ? Prose(h, message) : Unlinked(h, message)),
      attached ?? null,
    );
