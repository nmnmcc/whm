/** By whom and until when: what the lists of what waits have in common to choose from. */
import { Array } from "effect";

import { FilterChoice } from "#components/Filter";
import type { DueBy } from "#domain/DueBy";
import type { AdminId } from "#domain/Ids";
import type { Colleague } from "#domain/Support";
import type { WhoseWork } from "#domain/Workbench";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** Whose work the address asks for. */
export type Whose = "all" | "nobody" | AdminId;

/** The same as the server is asked for it. */
export const whoseOf = (assignee: Whose | undefined): { readonly assignee?: WhoseWork } =>
  assignee === "all" ? {} : { assignee: assignee ?? "mine" };

export const ChoiceOfWhose = (
  { overview, planning: { todos } }: StaffTexts,
  colleagues: ReadonlyArray<Colleague>,
  value: Whose | undefined,
) =>
  FilterChoice({
    label: todos.assignee,
    name: "assignee",
    value,
    none: todos.mine,
    options: [
      { value: "all", label: overview.queue.everyone },
      { value: "nobody", label: todos.nobody },
      ...Array.map(colleagues, ({ id, name }) => ({ value: id, label: name })),
    ],
  });

/** The same as a condition of a view. A view without it has the work of everybody. */
export const WhoseCondition = ({ planning: { todos } }: StaffTexts, colleagues: ReadonlyArray<Colleague>) =>
  FilterChoice<WhoseWork>({
    label: todos.assignee,
    name: "assignee",
    value: undefined,
    options: [
      { value: "mine", label: todos.mine },
      { value: "nobody", label: todos.nobody },
      ...Array.map(colleagues, ({ id, name }) => ({ value: id, label: name })),
    ],
  });

export const ChoiceOfDue = ({ overview, planning: { todos } }: StaffTexts, value: DueBy | undefined) =>
  FilterChoice({
    label: todos.dueOn,
    name: "due",
    value,
    options: [
      { value: "late", label: todos.late },
      { value: "today", label: overview.queue.today },
      { value: "week", label: overview.queue.week },
    ],
  });
