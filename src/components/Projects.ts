/** What both sides show of a project: how far it has come, and how long was worked on it. */
import { LinearProgress } from "@nmnmcc/material/Progress";
import type { Html } from "effect/ui/html";

import type { Progress } from "#domain/Projects";

import type { Wording } from "./Words.ts";

/** How many of the tasks are done, as a number and as a line below it. */
export const ProgressOf = <M>(h: Html.H<M>, { format, messages }: Wording, key: string, { done, tasks }: Progress) => {
  const { project } = messages.common;
  const text = project.progress(format.number(done), format.count(tasks));
  return tasks === 0
    ? h.span.class("faint").children(project.noTasks)
    : h.div
        .class("load")
        .children(text, LinearProgress(h, { key, label: text, value: done, max: tasks, valueText: text }));
};

/** Hours and minutes, which read more easily than minutes alone. */
export const worked = ({ format, messages }: Wording, minutes: number): string =>
  messages.common.project.worked(format.number(Math.floor(minutes / 60)), format.number(minutes % 60));
