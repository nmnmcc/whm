/** What is done on which day about one invoice that nobody pays, by the rules that hold and by those of the draft. */
import { Array, Equal, identity, Option, Order, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterDay } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Lookup } from "#components/Lookup";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { addDays, type CalendarDate, daysUntil } from "#domain/CalendarDate";
import { flowOf, type FlowRules, type FlowStep } from "#domain/Pursuit";
import { Renewed, type SettingsForm } from "#domain/Settings";
import type { SettingsDraft } from "#domain/SettingsVersions";
import type { SetupState } from "#domain/SetupState";
import type { InvoiceSimulation, Planned } from "#domain/Simulation";

import { queries } from "../../Client.ts";
import { InvoiceNumber, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { nameOfRenewed, stepName } from "./FlowTimeline.ts";
import { GetSettings, GetSettingsDraft, GetSetupState } from "./Parts.ts";

class SimulateInvoice extends UiHttpApi.QueryService<SimulateInvoice>()("staff/SimulateInvoice", {
  ...queries,
  group: "staffBilling",
  endpoint: "simulateInvoice",
}) {}
class FindUnpaid extends UiHttpApi.QueryService<FindUnpaid>()("staff/FindUnpaidInvoices", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoices",
}) {}

const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  Picked: { invoice: Schema.String },
});

/** Two plans for the same invoice. */
interface Plans {
  readonly dueOn: CalendarDate;
  readonly now: ReadonlyArray<Planned>;
  readonly drafted: ReadonlyArray<Planned>;
}

/** What is still done if the first charge is successful. */
const untilPaid = (plan: ReadonlyArray<Planned>): ReadonlyArray<Planned> =>
  Option.match(
    Array.findFirstIndex(plan, ({ step }) => step === "charge"),
    { onNone: () => plan, onSome: (index) => Array.take(plan, index + 1) },
  );

const stepsOn = (plan: ReadonlyArray<Planned>, day: CalendarDate): ReadonlyArray<FlowStep> =>
  Array.map(
    Array.filter(plan, ({ on }) => on === day),
    ({ step }) => step,
  );

/** The steps of each day on which any of two plans has some, the first day first. */
const daysOf = ({ drafted, now }: Pick<Plans, "drafted" | "now">) =>
  pipe(
    [...now, ...drafted],
    Array.map(({ on }) => on),
    Array.dedupe,
    Array.sortWith(identity, Order.String),
    Array.map((day) => ({ day, now: stepsOn(now, day), drafted: stepsOn(drafted, day) })),
  );

const planBy = (rules: FlowRules, what: Renewed, dueOn: CalendarDate): ReadonlyArray<Planned> =>
  Array.map(flowOf(rules, what), ({ day, step }) => ({ step, on: addDays(dueOn, day) }));

const dayOf = (plan: ReadonlyArray<Planned>, step: FlowStep) =>
  Option.getOrNull(
    Option.map(
      Array.findFirst(plan, (one) => one.step === step),
      ({ on }) => on,
    ),
  );

/** An invoice of which nobody said otherwise is due in so many days. */
const soon = 14;

export const FlowSimulation = Html.component({
  name: "FlowSimulation",
  props: Schema.Struct({ route: StaffRoute.subset(["FlowSimulation"]) }),
  /** What somebody types to find an invoice. */
  model: Schema.Struct({ typed: Schema.String }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    settings: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
    state: { query: GetSetupState, args: () => ({}) },
    unpaid: {
      query: FindUnpaid,
      args: ({ model: { typed }, reads: { visit } }) =>
        visit.may("billing")
          ? { query: { status: "unpaid" as const, ...(typed === "" ? {} : { search: typed }) } }
          : undefined,
      debounce: "150 millis",
    },
    simulation: {
      query: SimulateInvoice,
      args: ({ props: { route } }) =>
        route.search.invoice === undefined ? undefined : { params: { id: route.search.invoice } },
    },
  },
})
  .make({
    init: () => ({ typed: "" }),
    update: {
      Typed: (_, { text }) => ({ typed: text }),
      Picked: ($, { invoice }) =>
        $.set({ typed: "" }).run(PatchAddress.make({ patch: { invoice }, isStep: false }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { search } = h.props.route;
      const { setup, titles } = texts;
      const own = setup.settings.flow;
      const { format } = words;
      const { common, document } = words.messages;
      const sees = visit.may("billing");
      const { by, due = addDays(words.today, soon), invoice, paid, what = "months" } = search;
      const isByDay = !sees || by === "day";
      const rules = AsyncResult.all({
        settings: h.queries.settings,
        draft: h.queries.draft,
        state: h.queries.state,
      });

      const Outlook = (
        { draft, state }: { readonly draft: SettingsDraft; readonly state: SetupState },
        plans: Plans,
        about: InvoiceSimulation | null,
      ) => {
        const held = setup.versions.version(format.number(state.version.number));
        const cut = paid === undefined ? (plan: ReadonlyArray<Planned>) => plan : untilPaid;
        const [now, drafted] = [cut(plans.now), cut(plans.drafted)];
        const hasDraft = Array.isReadonlyArrayNonEmpty(draft.changes);
        const suspended = (plan: ReadonlyArray<Planned>) => {
          const on = dayOf(plan, "suspension");
          return on === null ? setup.never : Day(h, words, on);
        };
        const steps = (all: ReadonlyArray<FlowStep>, isOther: boolean) => {
          const named = format.list(Array.map(all, (step) => stepName(words, texts, step)));
          return isOther ? h.strong(named) : named;
        };
        return h.div.class("stack").children(
          h.div.class("card").children(
            Figures(h, [
              [titles.Invoice, about === null ? null : InvoiceNumber(h, words, visit, about)],
              [document.balance, about === null ? null : format.money(about.balance)],
              [own.due, Day(h, words, plans.dueOn)],
              [
                own.lanes.services,
                about === null
                  ? null
                  : format.list(Array.map(about.services, (one) => serviceTitle(words, texts, one))),
              ],
              [own.suspension(held), suspended(now)],
              [own.suspension(titles.SettingsDraft), hasDraft ? suspended(drafted) : null],
            ]),
          ),
          Table(h, words, {
            rows: daysOf({ now, drafted }),
            empty: { add: null },
            key: ({ day }) => day,
            columns: [
              { name: document.day, cell: ({ day }) => Day(h, words, day) },
              { name: own.from, cell: ({ day }) => format.offset(daysUntil(plans.dueOn, day)) },
              { name: held, cell: (one) => steps(one.now, false) },
              {
                name: titles.SettingsDraft,
                cell: (one) => steps(one.drafted, !Equal.equals(one.now, one.drafted)),
              },
            ],
          }),
        );
      };

      return Page(h, {
        props: { title: titles.FlowSimulation },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            sees &&
              Views(h, titles.FlowSimulation, [
                { label: own.byInvoice, href: StaffRoute.FlowSimulation.href(), isCurrent: !isByDay },
                {
                  label: own.byDay,
                  href: StaffRoute.FlowSimulation.href({ search: { by: "day" } }),
                  isCurrent: isByDay,
                },
              ]),
            h.div.class("card stack").children(
              !isByDay &&
                Lookup(h, {
                  key: invoice ?? "",
                  props: {
                    about: { id: h.id("invoice"), label: titles.Invoice, isRequired: true },
                    options: Array.map(
                      Option.match(AsyncResult.value(h.queries.unpaid), {
                        onNone: () => [],
                        onSome: ({ entries }) => entries,
                      }),
                      ({ balance, customer, id, number }) => ({
                        value: id,
                        label: `${number ?? document.invoice} · ${customer.name}`,
                        detail: format.money(balance),
                      }),
                    ),
                    value: invoice ?? null,
                    empty: common.notFound,
                  },
                  onEmit: {
                    Typed: ({ text }) => Message.Typed({ text }),
                    Picked: ({ value }) => Message.Picked({ invoice: value }),
                  },
                }),
              Filter(
                h,
                isByDay &&
                  FilterChoice({
                    label: own.renewal,
                    name: "what",
                    value: search.what,
                    none: nameOfRenewed(texts, "months"),
                    options: Array.map(
                      Array.filter(Renewed.literals, (one) => one !== "months"),
                      (value) => ({ value, label: nameOfRenewed(texts, value) }),
                    ),
                  }),
                isByDay && FilterDay({ label: own.due, name: "due", value: search.due, usual: due }),
                FilterChoice({
                  label: own.outcome,
                  name: "paid",
                  value: paid,
                  none: own.declined,
                  options: [{ value: "yes", label: own.accepted }],
                }),
              ),
            ),
            isByDay
              ? Loaded(h, words, rules, (all) => {
                  const next: SettingsForm = { ...all.settings, ...all.draft.rules };
                  return Outlook(
                    all,
                    { dueOn: due, now: planBy(all.settings, what, due), drafted: planBy(next, what, due) },
                    null,
                  );
                })
              : invoice !== undefined &&
                  Loaded(h, words, AsyncResult.all({ rules, simulation: h.queries.simulation }), (all) =>
                    Outlook(all.rules, all.simulation, all.simulation),
                  ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetSettings.layer,
      GetSettingsDraft.layer,
      GetSetupState.layer,
      FindUnpaid.layer,
      SimulateInvoice.layer,
      PatchAddress.layer,
    ]),
  );
