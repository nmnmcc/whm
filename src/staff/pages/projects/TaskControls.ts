/** What is done with a task where it stands in a list: it is ticked off, and the timer of the reader starts and stops. */
import { Array, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Toggle from "#components/Toggle";
import type { Wording } from "#components/Words";
import type { StaffSession } from "#domain/Access";
import { ProjectId, ProjectTaskId } from "#domain/Ids";
import type { RunningTimer } from "#domain/Projects";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { StartTimer, StopTimer } from "./Queries.ts";

class TickTask extends UiHttpApi.CommandService<TickTask>()("staff/TickTask", {
  ...commands,
  group: "projects",
  endpoint: "tick",
}) {}

export const TaskOf = Schema.Struct({ id: ProjectId, taskId: ProjectTaskId });

const TaskTick = Toggle.make("TaskTick", TaskOf, (params, isDone) => TickTask.make({ params, payload: { isDone } }));

/** Time that is worked on none of the tasks has a line as well. */
const Work = Schema.Struct({ id: ProjectId, taskId: Schema.NullOr(ProjectTaskId) });
const StartButton = Action.make("StartButton", Work, {
  command: StartTimer,
  args: ({ id, taskId }) => ({ params: { id }, payload: { taskId } }),
});
const StopButton = Action.make("StopButton", ProjectId, {
  command: StopTimer,
  args: (id) => ({ params: { id } }),
});

/** What the controls ask the server for. */
export const taskControls = [TickTask.layer, StartTimer.layer, StopTimer.layer] as const;

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

/** A task by its name, with the box that says whether it is done. */
export const TaskName = <M>(
  h: Html.H<M>,
  { texts, words: { messages } }: Reads,
  {
    isDone,
    subject,
    title,
  }: { readonly subject: typeof TaskOf.Type; readonly title: string; readonly isDone: boolean },
) => {
  const { id, taskId } = subject;
  return h.div.class("with-box").children(
    TaskTick(h, {
      key: taskId,
      props: {
        subject,
        id: taskId,
        isOn: isDone,
        isOff: false,
        label: messages.common.about(texts.projects.tasks.tick, title),
        isBox: true,
        isBare: true,
        told: { on: messages.vocabulary.taskState.done, off: messages.common.saved },
      },
    }),
    h.a
      .class(isDone && "faint")
      .attr("href", StaffRoute.Project.href({ params: { id }, search: { edit: taskId } }))
      .children(title),
  );
};

/** The button for the timer of the reader. Nobody works on what is done, or is up to the customer. */
export const TimerButton = <M>(
  h: Html.H<M>,
  { projects: { project: own } }: StaffTexts,
  session: StaffSession | null,
  {
    isOpen,
    subject,
    timers,
  }: {
    readonly subject: typeof Work.Type;
    readonly timers: ReadonlyArray<RunningTimer>;
    readonly isOpen: boolean;
  },
) => {
  const { id, taskId } = subject;
  const key = taskId ?? id;
  if (Array.some(timers, ({ admin }) => admin !== null && admin.id === session?.id)) {
    return StopButton(h, {
      key: `stop-${key}`,
      props: { subject: id, label: own.stop, icon: "pause", isBare: true },
    });
  }
  return (
    isOpen && StartButton(h, { key: `start-${key}`, props: { subject, label: own.start, icon: "play", isBare: true } })
  );
};

/** Who else works on it at the moment. */
export const Others = <M>(
  h: Html.H<M>,
  { texts: { projects }, words: { format } }: Reads,
  session: StaffSession | null,
  timers: ReadonlyArray<RunningTimer>,
) => {
  const others = Array.filter(timers, ({ admin }) => admin?.id !== session?.id);
  return (
    Array.isReadonlyArrayNonEmpty(others) &&
    h.div
      .class("faint small")
      .children(projects.tasks.runs(format.list(Array.map(others, ({ admin }) => admin?.name ?? projects.time.former))))
  );
};
