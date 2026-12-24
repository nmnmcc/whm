/** What the pages about one project have in common: what it is, how it stands, and the ways between the pages. */
import { Array, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity";
import { UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Failure } from "#components/Failure";
import { LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Day } from "#components/Show";
import { ProjectBadge } from "#components/Status";
import { Views } from "#components/Views";
import { type Wording, Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { ProjectView } from "#domain/Projects";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { Clock } from "../../Clock.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ProjectMenu } from "./ProjectMenu.ts";
import { billableIn, minutesOf, sumsOf } from "./Sums.ts";

export class GetProject extends UiHttpApi.QueryService<GetProject>()("staff/GetProject", {
  ...queries,
  group: "projects",
  endpoint: "get",
  // Colleagues work on it meanwhile, and their timers run.
  refetchInterval: "30 seconds",
}) {}

/** What the pages read of what is shared. */
export interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
}

const tabs = ["Project", "ProjectTime", "ProjectLog"] as const;
type Tab = (typeof tabs)[number];

const ProjectFigures = Html.component({
  name: "ProjectFigures",
  props: Schema.Struct({ project: ProjectView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit, clock: Clock },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { clock, texts, visit, words } = h.reads;
    const { format, messages } = words;
    const { project: shown } = messages.common;
    const { project: own } = texts.projects;
    const { project } = h.props;
    const { assignee, billing, costs, customer, dueOn, status } = project;
    const sums = sumsOf(project, clock.now);
    const minutes = minutesOf(sums);
    const { amount } = sums.unbilled;
    const isLate = status.meaning === "open" && dueOn !== null && dueOn < words.today;
    return Figures(h, [
      [texts.titles.Customer, customer === null ? null : CustomerLink(h, words, visit, customer)],
      [own.assignee, assignee?.name ?? own.nobody],
      [shown.dueOn, dueOn === null ? null : h.span.class(isLate && "late").children(Day(h, words, dueOn))],
      [
        shown.duration,
        costs.hours !== null
          ? `${format.worked(minutes)} / ${format.worked(costs.hours * 60)}`
          : minutes === 0
            ? null
            : format.worked(minutes),
      ],
      [
        texts.projects.time.unbilled,
        billing === null || amount === null || amount === Amount.zero
          ? null
          : format.money({ amount, currency: billing.currency }),
      ],
    ]);
  },
});

/** A page about a project. Its heading is the project, and only the title of the window says which page it is. */
export const ProjectPage = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  { texts, words }: Reads,
  found: AsyncResult.AsyncResult<ProjectView, Failure>,
  current: Tab,
  view: (project: ProjectView) => C,
) =>
  LoadedPage(h, words, found, (project) => {
    const { id, status, time, title } = project;
    const { project: own } = texts.projects;
    const params = { id };
    const next =
      current === "ProjectTime"
        ? {
            label: texts.projects.time.enter,
            href: StaffRoute.ProjectTime.href({ params, search: { edit: "new" } }),
          }
        : { label: texts.projects.tasks.add, href: StaffRoute.Project.href({ params, search: { edit: "new" } }) };
    return Page(h, {
      props: { title, headTitle: current === "Project" ? title : `${texts.titles[current]} · ${title}` },
      view: (page) =>
        Clock(h, {
          props: { isRunning: Array.some(time, ({ span }) => span._tag === "Running") },
          view: () =>
            h.article.class("stack stack-l as-is").children(
              Head(h, {
                title: page.title(h.h1),
                state: ProjectBadge(h, words, status),
                actions: [
                  Opening(h, { key: next.label, props: { ...next, look: "main" } }),
                  Array.isReadonlyArrayNonEmpty(billableIn(project)) &&
                    Opening(h, {
                      key: "bill",
                      props: {
                        label: texts.projects.forms.bill,
                        href: StaffRoute.Project.href({ params, search: { form: "bill" } }),
                        needs: "projects.bill",
                      },
                    }),
                  ProjectMenu(h, { props: { project } }),
                ],
              }),
              ProjectFigures(h, { props: { project } }),
              Views(
                h,
                texts.titles.Project,
                Array.map(tabs, (tab) => ({
                  label: own.views[tab],
                  href: StaffRoute[tab].href({ params }),
                  isCurrent: tab === current,
                })),
              ),
              view(project),
            ),
        }),
    });
  });
