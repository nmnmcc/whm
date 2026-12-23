/** What administrators have changed in the settings and not published: what each rule is, and what it would be. */
import { Array, Option, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { TextField } from "#components/Control";
import { Leave } from "#components/Leave";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Empty, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { undoable } from "#components/Undo";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { misfits, sectionOf } from "#domain/Settings";
import { RuleName, VersionNumber } from "#domain/SettingsVersions";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListDepartments } from "../support/Desk.ts";
import { GetSettings, GetSettingsDraft, GetSetupState } from "./Parts.ts";
import { isGuardedRule, isLook, needOf, placeOf, publishButton, published } from "./Publishing.ts";
import { comparisonIn, RuleValue } from "./RuleValues.ts";
import { SaveSafeguards, SaveSettings } from "./SectionForm.ts";

class UndoDraft extends UiHttpApi.CommandService<UndoDraft>()("staff/UndoDraft", {
  ...commands,
  group: "setup",
  endpoint: "undoDraft",
}) {}
class DiscardDraft extends UiHttpApi.CommandService<DiscardDraft>()("staff/DiscardDraft", {
  ...commands,
  group: "setup",
  endpoint: "discardDraft",
}) {}

const Undo = Action.make("UndoDraft", RuleName, { command: UndoDraft, args: (rule) => ({ params: { rule } }) });
const Discard = Action.make("DiscardDraft", Schema.Null, { command: DiscardDraft, args: () => ({}) });

const { SettingsVersions: versions } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({
  Chose: { rules: Schema.Array(RuleName) },
  Noted: { note: Schema.String },
  Published: { rules: Schema.Array(RuleName), number: VersionNumber },
});

export const SettingsDraft = Html.component({
  name: "SettingsDraft",
  props: Schema.Struct({ route: StaffRoute.subset(["SettingsDraft"]) }),
  model: Schema.Struct({
    /** Until somebody chooses, it is all that is right and that nobody has to be asked for who they are. */
    chosen: Schema.NullOr(Schema.Array(RuleName)),
    note: Schema.String,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    now: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
    state: { query: GetSetupState, args: () => ({}) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => ({ chosen: null, note: "" }),
    update: {
      Chose: ($, { rules }) => ({ ...$.model, chosen: rules }),
      Noted: ($, { note }) => ({ ...$.model, note }),
      Published: ($, { number, rules }) => {
        const { texts, words } = $.reads;
        return Array.some(rules, isLook)
          ? $.run(Leave.make({ to: StaffRoute.SettingsVersions.href() }).pipe(Command.asNoop))
          : $.run(versions.push().pipe(Command.asNoop)).send(
              ToastProvider,
              undoable(words, published, texts.setup.versions.published(words.format.number(number))),
            );
      },
    },
    view: (h, { chosen, note }) => {
      const { texts, visit, words } = h.reads;
      const { sales, settings, setup, titles } = texts;
      const { versions: own } = setup;
      const { common } = words.messages;
      const { count, number } = words.format;
      const problem = common.problem(words.format);
      const { view } = h.props.route.search;
      const departments = Option.getOrElse(AsyncResult.value(h.queries.departments), () => []);
      const { draft: waiting, now: known, state: figures } = h.queries;
      const needed = AsyncResult.all({ draft: waiting, now: known, state: figures });

      return LoadedPage(h, words, needed, ({ draft: { changes, rules }, now, state }) => {
        const next = { ...now, ...rules };
        const waits = (rule: RuleName) => Array.some(changes, (change) => change.rule === rule);
        // What is wrong is told at the rule that people would change, if it is in the draft at all.
        const wrong = Array.flatMap(misfits(next), ({ others, rule, shape }) =>
          Array.map(waits(rule) ? [rule] : Array.filter(others, waits), (at) => ({
            rule: at,
            text: problem.Misshapen({ _tag: "Misshapen", shape }),
          })),
        );
        const problemOf = (rule: RuleName) => Array.findFirst(wrong, (one) => one.rule === rule);
        const stateOf = (rule: RuleName) =>
          Option.isSome(problemOf(rule)) ? "errors" : isGuardedRule(rule) ? "reserved" : "valid";
        const all = Array.flatMap(["errors", "reserved", "valid"] as const, (kind) =>
          Array.filterMap(changes, ({ rule }) =>
            stateOf(rule) === kind ? Result.succeed({ rule, state: kind }) : Result.failVoid,
          ),
        );
        const isOff = (rule: RuleName) => stateOf(rule) === "errors" || !visit.may(needOf(rule));
        const names = Array.map(all, ({ rule }) => rule);
        const ready = Array.filter(
          chosen ?? Array.filter(names, (rule) => stateOf(rule) === "valid"),
          (rule) => waits(rule) && !isOff(rule),
        );
        const compare = comparisonIn(words, texts, { currencies: visit.site.currencies, departments });
        const current = state.version?.number ?? 0;
        const publishing = Struct.pick(rules, ready);
        const madeBy = (rule: RuleName) => Array.findFirst(changes, (change) => change.rule === rule);
        const views = Array.filter(
          Array.map(["errors", "reserved", "valid"] as const, (name) => ({
            name,
            size: Array.filter(all, (one) => one.state === name).length,
          })),
          ({ size }) => size > 0,
        );

        return Page(h, {
          props: { title: titles.SettingsDraft },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  Array.isReadonlyArrayNonEmpty(ready) &&
                    publishButton(publishing)(h, {
                      key: "publish",
                      props: {
                        subject: { rules: publishing, note },
                        label: own.publish(count(ready.length)),
                        look: "main",
                      },
                      onEmit: { Done: ({ result }) => Message.Published({ rules: ready, number: result }) },
                    }),
                  Array.isReadonlyArrayNonEmpty(changes) &&
                    Discard(h, {
                      props: {
                        subject: null,
                        label: common.discarding.label,
                        doubt: { question: common.discarding.question, consequence: texts.catalog.consequence },
                      },
                    }),
                ],
              }),
              Figures(h, [
                [own.changes, number(changes.length)],
                [own.errors, wrong.length > 0 ? Status(h, "bad", number(wrong.length)) : null],
                [own.current, h.a.attr("href", StaffRoute.SettingsVersions.href()).children(number(current))],
                [own.next, Array.isReadonlyArrayNonEmpty(changes) ? number(current + 1) : null],
                [
                  own.latest,
                  Option.match(Array.head(changes), {
                    onNone: () => null,
                    onSome: ({ changedAt }) => Moment(h, words, changedAt),
                  }),
                ],
              ]),
              views.length > 1 &&
                Views(h, setup.state, [
                  {
                    label: common.all,
                    count: number(changes.length),
                    href: StaffRoute.SettingsDraft.href(),
                    isCurrent: view === undefined,
                  },
                  ...Array.map(views, ({ name, size }) => ({
                    label: own[name],
                    count: number(size),
                    href: StaffRoute.SettingsDraft.href({ search: { view: name } }),
                    isCurrent: view === name,
                  })),
                ]),
              Array.isReadonlyArrayEmpty(changes)
                ? Empty(h, { text: common.nothing })
                : h.div.children(
                    Table(h, words, {
                      rows: Array.filter(names, (rule) => view === undefined || stateOf(rule) === view),
                      empty: { add: null },
                      key: (rule) => rule,
                      choosing: {
                        chosen: ready,
                        texts: sales.several,
                        name: (rule) => settings.setting[rule].label,
                        isOff,
                        onChosen: (some) => Message.Chose({ rules: some }),
                      },
                      columns: [
                        {
                          name: own.rule,
                          cell: (rule) =>
                            h.a
                              .attr("href", StaffRoute.Settings.href({ params: { section: sectionOf[rule] } }))
                              .children(settings.setting[rule].label),
                        },
                        { name: own.place, cell: (rule) => placeOf(texts, rule) },
                        { name: texts.permissions.before, cell: (rule) => RuleValue(h, compare(rule, now, next)[0]) },
                        { name: texts.permissions.after, cell: (rule) => RuleValue(h, compare(rule, now, next)[1]) },
                        {
                          name: setup.roles.staff,
                          cell: (rule) =>
                            Option.match(madeBy(rule), {
                              onNone: () => null,
                              onSome: ({ admin, changedAt }) =>
                                h.div.children(
                                  admin ?? "–",
                                  h.div.class("faint").children(Moment(h, words, changedAt)),
                                ),
                            }),
                        },
                        {
                          name: setup.state,
                          cell: (rule) =>
                            Option.match(problemOf(rule), {
                              onSome: ({ text }) => Status(h, "bad", text),
                              onNone: () =>
                                isGuardedRule(rule)
                                  ? Status(h, "warn", visit.may("all") ? own.confirmed : own.beyond)
                                  : Status(h, "good", own.valid),
                            }),
                        },
                        {
                          name: null,
                          isShort: true,
                          cell: (rule) =>
                            Undo(h, {
                              key: rule,
                              props: { subject: rule, label: common.undo, look: "text" },
                            }),
                        },
                      ],
                    }),
                  ),
              Array.isReadonlyArrayNonEmpty(ready) &&
                h.div.class("card").children(
                  TextField(h, words, {
                    id: h.id("note"),
                    name: "note",
                    label: own.note,
                    value: note,
                    isRequired: false,
                    onUpdate: (text) => Message.Noted({ note: text }),
                  }),
                ),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetSettings.layer,
      GetSettingsDraft.layer,
      GetSetupState.layer,
      ListDepartments.layer,
      SaveSettings.layer,
      SaveSafeguards.layer,
      UndoDraft.layer,
      DiscardDraft.layer,
    ]),
  );
