/** What the pages of projects ask the server and tell it, and the choices that their forms offer. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";

import type { Wording } from "#components/Words";
import type { StaffSession } from "#domain/Access";
import type { ProjectStatusView } from "#domain/Projects";
import type { Colleague } from "#domain/Support";
import { projectStatusName } from "#localization/Statuses";

import { commands, queries } from "../../Client.ts";

export class ListProjects extends UiHttpApi.QueryService<ListProjects>()("staff/ListProjects", {
  ...queries,
  group: "projects",
  endpoint: "list",
}) {}
/** What is still to be done on all projects. */
export class ListTasks extends UiHttpApi.QueryService<ListTasks>()("staff/ListTasks", {
  ...queries,
  group: "projects",
  endpoint: "tasks",
}) {}
export class CountProjects extends UiHttpApi.QueryService<CountProjects>()("staff/CountProjects", {
  ...queries,
  group: "projects",
  endpoint: "counts",
}) {}
export class ListProjectStatuses extends UiHttpApi.QueryService<ListProjectStatuses>()("staff/ListProjectStatuses", {
  ...queries,
  group: "projectSetup",
  endpoint: "statuses",
}) {}
export class ListTaskLists extends UiHttpApi.QueryService<ListTaskLists>()("staff/ListTaskLists", {
  ...queries,
  group: "projectSetup",
  endpoint: "taskLists",
}) {}
/** The colleagues who work on projects, to be given one or a task of one. */
export class ListWorkers extends UiHttpApi.QueryService<ListWorkers>()("staff/ListWorkers", {
  ...queries,
  group: "projects",
  endpoint: "colleagues",
}) {}

const changes = { ...commands, group: "projects" } as const;

export class EditProject extends UiHttpApi.CommandService<EditProject>()("staff/EditProject", {
  ...changes,
  endpoint: "edit",
}) {}
export class SetCosts extends UiHttpApi.CommandService<SetCosts>()("staff/SetCosts", {
  ...changes,
  endpoint: "setCosts",
}) {}
export class StartTimer extends UiHttpApi.CommandService<StartTimer>()("staff/StartTimer", {
  ...changes,
  endpoint: "start",
}) {}
export class StopTimer extends UiHttpApi.CommandService<StopTimer>()("staff/StopTimer", {
  ...changes,
  endpoint: "stop",
}) {}

export const statusesIn = (words: Wording, statuses: ReadonlyArray<ProjectStatusView>) =>
  Array.map(statuses, (status) => ({ value: status.id, label: projectStatusName(words, status) }));

/** The reader comes first, as they mostly give work to themselves. */
export const workersIn = (workers: ReadonlyArray<Colleague>, session: StaffSession | null) =>
  Array.map(
    [
      ...Array.filter(workers, ({ id }) => id === session?.id),
      ...Array.filter(workers, ({ id }) => id !== session?.id),
    ],
    ({ id, name }) => ({ value: id, label: name }),
  );
