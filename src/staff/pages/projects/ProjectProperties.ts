/**
 * How a project stands, who is responsible for it until when, and how it is billed. What is changed here holds at once.
 * A price is agreed on in a form of its own, as it can be billed as soon as it is there.
 */
import { Array, Equal, Option, Schema, String, Struct } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { TextField } from "#components/Control";
import { explain, Failure } from "#components/Failure";
import { amountsOf } from "#components/Fields";
import { Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { Day, Facts } from "#components/Show";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import { type Wording, Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { ProjectCosts, ProjectEdit, ProjectStatusView, type ProjectTerms, ProjectView } from "#domain/Projects";
import { Colleague } from "#domain/Support";

import { Property } from "../../Properties.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { EditProject, SetCosts, statusesIn, workersIn } from "./Queries.ts";

/** What is changed at once: something of what the project is about, or how it is billed. */
const Change = Schema.Struct({ edit: Schema.optionalKey(ProjectEdit), costs: Schema.optionalKey(ProjectCosts) });
type Change = typeof Change.Type;

const Typed = Schema.Literals(["dueOn", "hours", "rate"]);

const Message = UiSchema.TaggedEnum({
  Chosen: { change: Change },
  /** They want to agree on a price for all of it. */
  Priced: {},
  Typed: { field: Typed, text: Schema.String },
  /** What is typed is all of it. */
  Ended: {},
  Saved: {},
  Failed: { failure: Failure },
  TookBack: {},
  /** The project has come from the server anew. */
  Loaded: {},
});
const Events = UiSchema.TaggedEnum({ Priced: {} });

const readDay = Schema.decodeOption(CalendarDate);
const readCosts = Schema.decodeUnknownOption(ProjectCosts);

/** What a text means that was typed into one of the fields, if it can be understood. */
const read = (
  words: Wording,
  { billing, startsOn }: ProjectView,
  { hours, terms }: ProjectCosts,
  { field, text }: { readonly field: typeof Typed.Type; readonly text: string },
): Option.Option<Change> => {
  const isNone = String.isEmpty(String.trim(text));
  if (field === "dueOn") {
    return isNone
      ? Option.some({ edit: { dueOn: null } })
      : readDay(text).pipe(
          Option.filter((day) => day >= startsOn),
          Option.map((dueOn) => ({ edit: { dueOn } })),
        );
  }
  if (field === "hours") {
    const agreed: Option.Option<number | null> = isNone ? Option.some(null) : words.format.parseDecimal(text);
    return agreed.pipe(
      Option.flatMap((most) => readCosts({ terms, hours: most })),
      Option.map((costs) => ({ costs })),
    );
  }
  if (billing === null) return Option.none();
  return readCosts({
    terms: { _tag: "Hours", rate: isNone ? null : amountsOf(words, billing.currency).read(text) },
    hours,
  }).pipe(Option.map((costs) => ({ costs })));
};

export const ProjectProperties = Html.component({
  name: "ProjectProperties",
  props: Schema.Struct({
    project: ProjectView,
    statuses: Schema.Array(ProjectStatusView),
    workers: Schema.Array(Colleague),
  }),
  model: Schema.Struct({
    /** What was changed, until the server has it. */
    changed: Change,
    underway: Schema.Int,
    /** What was there before the last change, which can be taken back. */
    before: Schema.NullOr(Change),
    typed: Schema.NullOr(Schema.Struct({ field: Typed, text: Schema.String, isWrong: Schema.Boolean })),
  }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit, rights: Rights },
})
  .make({
    init: () => ({ changed: {}, underway: 0, before: null, typed: null }),
    onPropsChange: ({ project }, previous) => (Equal.equals(project, previous.project) ? undefined : Message.Loaded()),
    update: ($, message) => {
      const { model } = $;
      const { project } = $.props;
      const { words } = $.reads;
      const { id } = project;
      const costs = model.changed.costs ?? project.costs;
      const now = {
        dueOn: project.dueOn,
        status: project.status.id,
        assigneeId: project.assignee?.id ?? null,
        ...model.changed.edit,
      };

      const send = (change: Change, before: Change | null) => {
        const outcome = {
          onSuccess: () => Message.Saved(),
          onFailure: (failure: Failure) => Message.Failed({ failure }),
        };
        const params = { id };
        const next = $.set({
          typed: null,
          before,
          changed: { ...model.changed, ...change, edit: { ...model.changed.edit, ...change.edit } },
          underway: model.underway + 1,
        });
        return change.costs === undefined
          ? next.run(EditProject.make({ params, payload: change.edit ?? {} }).pipe(Command.match(outcome)))
          : next.run(SetCosts.make({ params, payload: change.costs }).pipe(Command.match(outcome)));
      };
      /** Changes it, unless it is so already. */
      const change = (to: Change) => {
        const before: Change =
          to.costs === undefined
            ? {
                edit: Struct.pick(
                  now,
                  Array.filter(["assigneeId", "dueOn", "status"], (key) => key in (to.edit ?? {})),
                ),
              }
            : { costs };
        return Equal.equals(to, before) ? { ...model, typed: null } : send(to, before);
      };
      const landed = { ...model, underway: model.underway - 1 };

      return Message.match(message, {
        Chosen: ({ change: to }) => change(to),
        Priced: () => $.emit(Events.Priced()),
        Typed: ({ field, text }) => {
          const typed = { field, text, isWrong: false };
          // A day is whole as soon as it is one, whether it was picked or typed.
          const day = field === "dueOn" && String.isNonEmpty(text) ? read(words, project, costs, typed) : Option.none();
          return Option.match(day, { onNone: () => ({ ...model, typed }), onSome: change });
        },
        Ended: () => {
          const { typed } = model;
          return typed === null
            ? model
            : Option.match(read(words, project, costs, typed), {
                onNone: () => ({ ...model, typed: { ...typed, isWrong: true } }),
                onSome: change,
              });
        },
        Saved: () =>
          $.set(landed).send(
            ToastProvider,
            model.before === null ? told(words.messages.common.undone) : undoable(words, id),
          ),
        Failed: ({ failure }) =>
          $.set({ ...landed, before: null, changed: {} }).send(ToastProvider, told(explain(failure, words))),
        TookBack: () => (model.before === null ? model : send(model.before, null)),
        Loaded: () => (model.underway === 0 ? { ...model, changed: {} } : model),
      });
    },
    subscriptions: ({ props }) => [undone(props.project.id, () => Message.TookBack())],
    view: (h, { changed, typed }) => {
      const { rights, texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { invoicing, projectField, projectTerms } = vocabulary;
      const { project: shown } = common;
      const { project: own } = texts.projects;
      const { project, statuses, workers } = h.props;
      const { assignee, billing, startsOn, watchers } = project;
      const costs = changed.costs ?? project.costs;
      const { hours, terms } = costs;
      const now = {
        dueOn: project.dueOn,
        status: project.status.id,
        assigneeId: assignee?.id ?? null,
        ...changed.edit,
      };
      const holders = workersIn(workers, visit.session);
      const former =
        assignee === null || Array.some(holders, ({ value }) => value === assignee.id)
          ? []
          : [{ value: assignee.id, label: assignee.name }];

      const typing = (
        field: typeof Typed.Type,
        label: string,
        value: string,
        look: {
          readonly type?: "date";
          readonly unit?: string;
          readonly placeholder?: string | undefined;
        },
      ) => {
        const isTyped = typed?.field === field;
        return (
          h.form
            .attr("method", "post")
            // Each is no page of its own, so the key that sends a form sends what is typed.
            .on("submit", Message.Ended())
            .on("focusout", Message.Ended())
            .children(
              TextField(h, words, {
                id: h.id(field),
                name: field,
                label,
                isRequired: true,
                value: isTyped ? typed.text : value,
                problem:
                  isTyped && typed.isWrong
                    ? field === "dueOn"
                      ? messages.rule.projects_due
                      : own.unreadable
                    : undefined,
                onUpdate: (text) => Message.Typed({ field, text }),
                ...(look.type === undefined ? { inputMode: "decimal" as const } : {}),
                ...look,
              }),
            )
        );
      };
      /** Fields that are sent one by one, for whoever may change them. The others see what they say. */
      const group = (mayChange: boolean) =>
        h.fieldset.class("stack filing").attr("disabled", mayChange ? undefined : "");

      // Without somebody who pays there is no price, and what has come with an order can stay with it.
      const ways: ReadonlyArray<ProjectTerms["_tag"]> = [
        ...(billing === null ? [] : ["Fixed" as const]),
        "Hours",
        "Free",
        ...(terms._tag === "Ordered" ? ["Ordered" as const] : []),
      ];
      const isPriceBilled = billing?.isPriceBilled === true;
      const usual = billing === null || billing.rate === null ? undefined : billing;

      return Part(
        h,
        { title: texts.support.ticket.filing },
        group(rights.may("projects.edit")).children(
          Property(h, words, {
            name: "status",
            label: own.status,
            value: now.status,
            options: statusesIn(words, statuses),
            onChosen: (status) => Message.Chosen({ change: { edit: { status } } }),
          }),
          Property(h, words, {
            name: "assignee",
            label: own.assignee,
            value: now.assigneeId,
            options: [{ value: null, label: own.nobody }, ...holders, ...former],
            onChosen: (assigneeId) => Message.Chosen({ change: { edit: { assigneeId } } }),
          }),
          typing("dueOn", shown.dueOn, now.dueOn ?? "", { type: "date" }),
        ),
        group(rights.may("projects.bill") && !isPriceBilled).children(
          Property(h, words, {
            name: "terms",
            label: projectField.terms,
            value: terms._tag,
            options: Array.map(ways, (value) => ({ value, label: projectTerms[value] })),
            onChosen: (way) =>
              way === "Fixed"
                ? Message.Priced()
                : Message.Chosen({
                    change: { costs: { terms: way === "Hours" ? { _tag: way, rate: null } : { _tag: way }, hours } },
                  }),
          }),
          billing !== null &&
            terms._tag === "Hours" &&
            typing("rate", shown.rate, terms.rate === null ? "" : amountsOf(words, billing.currency).show(terms.rate), {
              unit: billing.currency.code,
              placeholder: usual === undefined ? undefined : amountsOf(words, usual.currency).show(usual.rate ?? 0),
            }),
          typing("hours", projectField.hours, hours === null ? "" : format.decimal(hours), {
            unit: texts.projects.newProject.hours,
          }),
        ),
        Facts(h, [
          [
            shown.price,
            billing === null || terms._tag !== "Fixed"
              ? null
              : common.about(
                  format.money({ amount: terms.amount, currency: billing.currency }),
                  invoicing[terms.invoicing],
                ),
          ],
          [shown.start, Day(h, words, startsOn)],
          [
            own.watchers,
            Array.isReadonlyArrayEmpty(watchers) ? null : format.list(Array.map(watchers, ({ name }) => name)),
          ],
        ]),
      );
    },
  })
  .pipe(Component.provide([EditProject.layer, SetCosts.layer]));
