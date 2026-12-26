/** What the settings once were, who changed what, and how some of it becomes so again. */
import { Array, DateTime, Duration, Equal, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { Leave } from "#components/Leave";
import { Lines } from "#components/Lines";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Panes } from "#components/Panes";
import { Figures, Head, Part } from "#components/Record";
import { Day, Empty, Moment, Pager } from "#components/Show";
import { Table } from "#components/Table";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import type { SettingsForm } from "#domain/Settings";
import { RuleName, type SettingsVersion, SettingsVersionView, VersionNumber } from "#domain/SettingsVersions";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ValueLines } from "../../Values.ts";
import { Visit } from "../../Visit.ts";
import { ListDepartments } from "../support/Desk.ts";
import { GetSettings, GetSetupState } from "./Parts.ts";
import { isLook, needOf, publish, publishButton, publishedAs } from "./Publishing.ts";
import { comparisonIn } from "./RuleValues.ts";
import { filled, SaveSafeguards, SaveSettings } from "./SectionForm.ts";

class ListVersions extends UiHttpApi.QueryService<ListVersions>()("staff/ListSettingsVersions", {
  ...queries,
  group: "setup",
  endpoint: "settingsVersions",
}) {}
class GetVersion extends UiHttpApi.QueryService<GetVersion>()("staff/GetSettingsVersion", {
  ...queries,
  group: "setup",
  endpoint: "settingsVersion",
}) {}

/** The same, for what is taken back before the page may know it. */
class FindVersion extends UiHttpApi.CommandService<FindVersion>()("staff/FindSettingsVersion", {
  ...commands,
  group: "setup",
  endpoint: "settingsVersion",
  invalidates: () => [],
}) {}

const { SettingsVersions: address } = Router.navigable(StaffRoute);

/** So many changes are named in the list. */
const few = 3;

const differing = (one: SettingsForm, other: SettingsForm): ReadonlyArray<RuleName> => {
  const [first, second] = [filled(one), filled(other)];
  return Array.filter(RuleName.literals, (rule) => !Equal.equals(first[rule], second[rule]));
};

const Restored = { rules: Schema.Array(RuleName), number: VersionNumber };
const Events = UiSchema.TaggedEnum({ Restored });

/** One version, with what is different now. */
const Version = Html.component({
  name: "SettingsVersion",
  props: Schema.Struct({ number: VersionNumber, current: VersionNumber }),
  model: Schema.Struct({ chosen: Schema.Array(RuleName) }),
  message: UiSchema.TaggedEnum({ Chose: { rules: Schema.Array(RuleName) }, Restored }),
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    version: { query: GetVersion, args: ({ props: { number } }) => ({ params: { number } }) },
    now: { query: GetSettings, args: () => ({}) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => ({ chosen: [] }),
    update: {
      Chose: (_, { rules }) => ({ chosen: rules }),
      Restored: ($, restored) => $.emit(Events.Restored(restored)),
    },
    view: (h, { chosen }) => {
      const { texts, visit, words } = h.reads;
      const { current, number } = h.props;
      const { settings, setup } = texts;
      const { versions: own } = setup;
      const { format } = words;
      const departments = Option.getOrElse(AsyncResult.value(h.queries.departments), () => []);
      const needed = AsyncResult.all({ now: h.queries.now, version: h.queries.version });

      return Loaded(h, words, needed, ({ now, version }) => {
        const { admin, before, note, publishedAt, rules, until, values } = version;
        const compare = comparisonIn(words, texts, { currencies: visit.site.currencies, departments });
        const others = differing(now, values);
        const isOff = (rule: RuleName) => !visit.may(needOf(rule));
        const ready = Array.filter(Array.isReadonlyArrayEmpty(chosen) ? others : chosen, (rule) => !isOff(rule));
        const restoring = Struct.pick(values, ready);
        const lasted = DateTime.distance(publishedAt, until ?? words.openedAt);
        const previous = { ...values, ...before };

        return h.section.class("stack stack-l").children(
          h.div.class("row-apart").children(
            h.h2(own.version(format.number(number))),
            Array.isReadonlyArrayNonEmpty(ready) &&
              publishButton(restoring)(h, {
                key: "restore",
                props: {
                  subject: { rules: restoring, note: own.restored(format.number(number)) },
                  label: own.restore(format.count(ready.length)),
                  look: "main",
                },
                onEmit: { Done: ({ result }) => ({ _tag: "Restored" as const, rules: ready, number: result }) },
              }),
          ),
          note !== "" && h.p(note),
          Figures(h, [
            [own.publishedAt, Moment(h, words, publishedAt)],
            [setup.roles.staff, admin ?? "–"],
            [
              own.lasted,
              Duration.isLessThan(lasted, Duration.days(1))
                ? format.duration(lasted)
                : format.days(Math.floor(Duration.toDays(lasted))),
            ],
            [own.changes, format.number(rules.length)],
          ]),
          Array.isReadonlyArrayNonEmpty(others) &&
            Part(
              h,
              { title: own.differences },
              Table(h, words, {
                rows: others,
                key: (rule) => rule,
                choosing: {
                  chosen,
                  name: (rule) => settings.setting[rule].label,
                  isOff,
                  onChosen: (some) => ({ _tag: "Chose" as const, rules: some }),
                },
                columns: [
                  { name: own.rule, cell: (rule) => settings.setting[rule].label },
                  {
                    name: own.version(format.number(current)),
                    cell: (rule) => ValueLines(h, compare(rule, now, values)[0]),
                  },
                  {
                    name: own.version(format.number(number)),
                    cell: (rule) => ValueLines(h, compare(rule, now, values)[1]),
                  },
                ],
              }),
            ),
          Array.isReadonlyArrayNonEmpty(rules) &&
            Part(
              h,
              { title: own.made },
              Table(h, words, {
                rows: rules,
                key: (rule) => rule,
                columns: [
                  { name: own.rule, cell: (rule) => settings.setting[rule].label },
                  {
                    name: texts.permissions.before,
                    cell: (rule) => ValueLines(h, compare(rule, previous, values)[0]),
                  },
                  {
                    name: texts.permissions.after,
                    cell: (rule) => ValueLines(h, compare(rule, previous, values)[1]),
                  },
                ],
              }),
            ),
        );
      });
    },
  })
  .pipe(
    Component.provide([
      GetVersion.layer,
      GetSettings.layer,
      ListDepartments.layer,
      SaveSettings.layer,
      SaveSafeguards.layer,
    ]),
  );

const Message = UiSchema.TaggedEnum({
  Restored,
  /** The version that was just published is not to hold after all. */
  TookBack: { number: VersionNumber },
  Found: { version: SettingsVersionView },
  Failed: { failure: Failure },
});

export const SettingsVersions = Html.component({
  name: "SettingsVersions",
  props: Schema.Struct({ route: StaffRoute.subset(["SettingsVersions"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    versions: {
      query: ListVersions,
      args: ({ props: { route } }) => ({ query: Struct.pick(route.search, ["before"]) }),
    },
    state: { query: GetSetupState, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    // The page hears of the button as soon as it is there, whatever of the version has arrived by then.
    subscriptions: ({ props: { route } }) => {
      const { number } = route.search;
      return [number !== undefined && undone(publishedAs(number), () => Message.TookBack({ number }))];
    },
    update: {
      Restored: ($, { number, rules }) => {
        const { texts, words } = $.reads;
        // The page is still drawn with the style sheet from before.
        return Array.some(rules, isLook)
          ? $.run(Leave.make({ to: StaffRoute.SettingsVersions.href() }).pipe(Command.asNoop))
          : $.run(address.push({ search: { number } }).pipe(Command.asNoop)).send(
              ToastProvider,
              undoable(words, publishedAs(number), texts.setup.versions.published(words.format.number(number))),
            );
      },
      TookBack: ($, { number }) =>
        $.run(
          FindVersion.make({ params: { number } }).pipe(
            Command.match({
              onSuccess: (version) => Message.Found({ version }),
              onFailure: (failure) => Message.Failed({ failure }),
            }),
          ),
        ),
      Found: ($, { version: { before, number, rules } }) => {
        const { texts, words } = $.reads;
        const note = texts.setup.versions.restored(words.format.number(number - 1));
        return $.run(
          publish<typeof Message.Type>(
            { rules: before, note },
            {
              onSuccess: (next) => Message.Restored({ rules, number: next }),
              onFailure: (failure) => Message.Failed({ failure }),
            },
          ),
        );
      },
      Failed: ($, { failure }) => $.set($.model).send(ToastProvider, told(explain(failure, $.reads.words))),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { titles } = texts;
      const { versions: own } = texts.setup;
      const { common } = words.messages;
      const { count, list, number: written } = words.format;
      const { search } = h.props.route;

      /** What it is about: what was noted, or what it changed. */
      const about = ({ note, rules }: SettingsVersion) =>
        String.isNonEmpty(note)
          ? note
          : rules.length > few
            ? common.unsaved(count(rules.length))
            : list(Array.map(rules, (rule) => texts.settings.setting[rule].label));

      const needed = AsyncResult.all({ state: h.queries.state, versions: h.queries.versions });
      return LoadedPage(h, words, needed, ({ state, versions: { entries, isLast } }) => {
        const shown = search.number ?? Option.getOrUndefined(Option.map(Array.head(entries), ({ number }) => number));
        return Page(h, {
          props: { title: titles.SettingsVersions },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, { title: page.title(h.h1) }),
              shown === undefined
                ? Empty(h, { text: common.nothing })
                : Panes(h, {
                    isEarly: true,
                    isOffered: search.number === undefined,
                    back: {
                      label: titles.SettingsVersions,
                      href: StaffRoute.SettingsVersions.href({ search: Struct.pick(search, ["before"]) }),
                    },
                    none: common.nothing,
                    list: () =>
                      h.div.class("stack").children(
                        Lines(
                          h,
                          titles.SettingsVersions,
                          Array.map(entries, (entry) => ({
                            key: `${entry.number}`,
                            name: own.version(written(entry.number)),
                            about: about(entry),
                            href: StaffRoute.SettingsVersions.href({ search: { ...search, number: entry.number } }),
                            isCurrent: entry.number === shown,
                            end: Day(h, words, words.format.dayOf(entry.publishedAt)),
                          })),
                        ),
                        Pager(
                          h,
                          words,
                          search.before,
                          isLast
                            ? undefined
                            : Option.getOrUndefined(Option.map(Array.last(entries), ({ number }) => number)),
                          (more) => StaffRoute.SettingsVersions.href({ search: more }),
                        ),
                      ),
                    entry: Version(h, {
                      key: `${shown}`,
                      props: { number: shown, current: state.version.number },
                      onEmit: { Restored: (restored) => Message.Restored(restored) },
                    }),
                  }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      ListVersions.layer,
      GetSetupState.layer,
      FindVersion.layer,
      SaveSettings.layer,
      SaveSafeguards.layer,
    ]),
  );
