/** The two lists of the work on projects: the projects themselves, and what is still to be done on all of them. */
import type { Html } from "effect/ui/html";

import { Choices } from "#components/Views";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";

export const Kinds = <M>(h: Html.H<M>, { projects, titles }: StaffTexts, now: "Projects" | "Tasks") =>
  Choices(h, projects.list.kinds, [
    { label: titles.Projects, href: StaffRoute.Projects.href(), isCurrent: now === "Projects" },
    { label: titles.Tasks, href: StaffRoute.Tasks.href(), isCurrent: now === "Tasks" },
  ]);
