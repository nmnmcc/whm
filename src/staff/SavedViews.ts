/** The views of a list: those that it has by itself, those that staff have kept, and the form that keeps another one. */
import { Array, Equal, Option, pipe, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import { Part } from "#components/Filter";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Rights } from "#components/Rights";
import { Facts } from "#components/Show";
import { Views } from "#components/Views";
import { Words, type Wording } from "#components/Words";
import { SavedViewId } from "#domain/Ids";
import {
  mostInView,
  type SavedViewEntry,
  SavedViewInput,
  ViewConditions,
  ViewedList,
  ViewReader,
} from "#domain/SavedViews";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "./Client.ts";
import { going } from "./Going.ts";
import { ListRoleNames } from "./Roles.ts";
import { Texts } from "./Texts.ts";
import { addressOf } from "./Viewed.ts";
import { Visit } from "./Visit.ts";

const group = "planning";

class ListViews extends UiHttpApi.QueryService<ListViews>()("staff/ListViews", {
  ...queries,
  group,
  endpoint: "views",
}) {}
class CountMatches extends UiHttpApi.QueryService<CountMatches>()("staff/CountMatches", {
  ...queries,
  group,
  endpoint: "matches",
}) {}
class AddView extends UiHttpApi.CommandService<AddView>()("staff/AddView", {
  ...commands,
  group,
  endpoint: "addView",
}) {}
class EditView extends UiHttpApi.CommandService<EditView>()("staff/EditView", {
  ...commands,
  group,
  endpoint: "editView",
}) {}
class RemoveView extends UiHttpApi.CommandService<RemoveView>()("staff/RemoveView", {
  ...commands,
  group,
  endpoint: "removeView",
}) {}

const AddForm = Form.make("AddForm", { input: SavedViewInput, command: AddView, args: (payload) => ({ payload }) });
const EditForm = Form.about("EditForm", SavedViewId, {
  input: SavedViewInput,
  command: EditView,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(SavedViewInput);
const encoded = Form.filled(ViewConditions);
const RemoveButton = Action.make("RemoveButton", SavedViewId, {
  command: RemoveView,
  args: (id) => ({ params: { id } }),
});

type Typed = typeof SavedViewInput.Encoded;
type Asked = Typed["conditions"];
const isAsked = Schema.is(Schema.toEncoded(ViewConditions));
const decode = Schema.decodeOption(ViewConditions);

/** How many there are, as far as they are counted. */
const countText = ({ format }: Wording, { search }: StaffTexts, count: number) =>
  count > mostInView ? search.atLeast(format.number(mostInView)) : format.number(count);

/** Something that a list can be asked: its name in the address, and what can be said of it. */
interface Condition {
  readonly name: string;
  readonly label: string;
  readonly says: "day" | "text" | ReadonlyArray<{ readonly value: string; readonly label: string }>;
}

/** What the parts of a filter ask, one by one. */
const conditionsOf = ({ messages: { common } }: Wording, parts: ReadonlyArray<Part>): ReadonlyArray<Condition> =>
  Array.flatMap(parts, (part) =>
    Part.match(part, {
      Text: ({ name }): ReadonlyArray<Condition> => [{ name, label: common.search, says: "text" }],
      Day: ({ label, name }): ReadonlyArray<Condition> => [{ name, label, says: "day" }],
      Span: ({ from, label, until }): ReadonlyArray<Condition> => [
        { name: from.name, label: `${label} – ${common.spans.from}`, says: "day" },
        { name: until.name, label: `${label} – ${common.spans.until}`, says: "day" },
      ],
      Choice: ({ label, name, options }): ReadonlyArray<Condition> =>
        Array.isReadonlyArrayNonEmpty(options) ? [{ name, label, says: options }] : [],
      Order: (): ReadonlyArray<Condition> => [],
      Lasting: (): ReadonlyArray<Condition> => [],
    }),
  );

/** What the list is asked with one of them. */
interface Row {
  readonly name: string;
  readonly value: string;
}

/** What it says at first. */
const begun = ({ name, says }: Condition): Row => ({
  name,
  value: typeof says === "string" ? "" : (says[0]?.value ?? ""),
});

/** What it is asked with one of them, as far as the form can show that. A product that nobody has any more is no choice. */
const rowsIn = ({ filter }: Asked, conditions: ReadonlyArray<Condition>): ReadonlyArray<Row> =>
  pipe(
    Record.toEntries<string, unknown>({ ...filter }),
    Array.map(([name, value]) => ({ name, value: globalThis.String(value) })),
    Array.filter(({ name, value }) =>
      Array.some(
        conditions,
        ({ name: known, says }) =>
          known === name && (typeof says === "string" || Array.some(says, (choice) => choice.value === value)),
      ),
    ),
  );

/** The same list with these in place of what it is asked with any of them. What else it is asked stays. */
const asking = (asked: Asked, conditions: ReadonlyArray<Condition>, rows: ReadonlyArray<Row>): Asked => {
  const names = Array.map(rowsIn(asked, conditions), ({ name }) => name);
  const rest = Record.filter<string, unknown>({ ...asked.filter }, (_, name) => !Array.contains(names, name));
  const emptied: unknown = { ...asked, filter: rest };
  return Array.reduce(rows, isAsked(emptied) ? emptied : asked, (now, { name, value }) =>
    pipe(
      // An address has numbers as texts, and a filter has them as they are.
      [value, Number(value)],
      Array.map((said): unknown => ({ ...now, filter: { ...now.filter, [name]: said } })),
      Array.findFirst(isAsked),
      Option.getOrElse(() => now),
    ),
  );
};

/** How many entries a view would have. */
const Matches = Html.component({
  name: "Matches",
  /** Null while a condition still lacks its value. */
  props: Schema.Struct({ conditions: Schema.NullOr(ViewConditions) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    matches: {
      query: CountMatches,
      args: ({ props: { conditions } }) => (conditions === null ? undefined : { payload: conditions }),
      debounce: "400 millis",
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    return h.div.attr("role", "status").children(
      Facts(h, [
        [
          texts.views.matches,
          h.strong(
            Option.match(
              Option.filter(AsyncResult.value(h.queries.matches), () => h.props.conditions !== null),
              { onNone: () => "–", onSome: ({ count }) => countText(words, texts, count) },
            ),
          ),
        ],
      ]),
    );
  },
});

/** One of the views that a list has by itself. */
const Tab = Schema.Struct({
  label: Schema.String,
  count: Schema.optional(Schema.String),
  isCurrent: Schema.Boolean,
  href: Schema.String,
});

const Message = UiSchema.TaggedEnum({
  Saved: { conditions: Schema.toEncoded(ViewConditions) },
  Removed: {},
});

export const SavedViews = Html.component({
  name: "SavedViews",
  props: Schema.Struct({
    /** What the views of the list are called together. */
    label: Schema.String,
    tabs: Schema.Array(Tab),
    list: ViewedList,
    /** What the list is asked now, or null beside something else that belongs to it. */
    asked: Schema.NullOr(ViewConditions),
    /** What it can be asked. */
    parts: Schema.Array(Part),
    /** How the tickets are shown, which the views keep. */
    as: Schema.optionalKey(Schema.Literal("table")),
    /** The view whose form is open, if one is. */
    saving: Schema.UndefinedOr(Schema.Union([Schema.Literal("new"), SavedViewId])),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    views: { query: ListViews, args: ({ props: { list } }) => ({ query: { list } }) },
    roles: {
      query: ListRoleNames,
      args: ({ props: { saving }, reads: { visit } }) =>
        saving !== undefined && visit.may("settings.change") ? {} : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($, { conditions }) =>
        Option.match(
          Option.flatMap(decode(conditions), (asked) => going(addressOf(asked, Struct.pick($.props, ["as"])))),
          {
            onNone: () => $.model,
            onSome: (go) => $.run(go),
          },
        ),
      Removed: ($) =>
        Option.match(
          Option.flatMap(Array.head($.props.tabs), ({ href }) => going(href)),
          {
            onNone: () => $.model,
            onSome: (go) => $.run(go),
          },
        ),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { views: own } = texts;
      const { as, asked, label, parts, saving, tabs } = h.props;
      const views = Option.getOrElse(AsyncResult.value(h.queries.views), Array.empty);
      const roles = Option.getOrElse(AsyncResult.value(h.queries.roles), Array.empty);
      const isShown = ({ conditions }: SavedViewEntry) => Equal.equals(conditions, asked);
      const shown = Array.findFirst(views, isShown);
      const mayShare = visit.may("settings.change");
      const possible = conditionsOf(words, parts);

      const inputs = (form: Fields.Parts<Typed>, back: string) => {
        const fields = Fields.of(h, words, form, "rows");
        const conditions = fields.cell("conditions");
        const reader = fields.cell("reader");
        const rows: Form.Cell<ReadonlyArray<Row>, Typed> = {
          path: `${conditions.path}.filter`,
          value: rowsIn(conditions.value, possible),
          set: (next) => conditions.set(asking(conditions.value, possible, next)),
        };
        const free = Array.filter(possible, ({ name }) => !(name in conditions.value.filter));
        const others = Record.keys<string, unknown>({ ...asking(conditions.value, possible, []).filter });

        const row = (cell: Form.Cell<Row, Typed>) => {
          const { name } = cell.value;
          const condition = Array.findFirst(possible, (each) => each.name === name);
          // What is wrong with it is told where it stands in the filter.
          const value = { ...Form.at(cell, "value"), path: `${rows.path}.${name}` };
          const says = { label: own.value };
          return h.div.class("condition").children(
            fields.select(
              {
                ...Form.at(cell, "name"),
                set: (picked) =>
                  Option.match(
                    Array.findFirst(free, (each) => each.name === picked),
                    { onNone: () => form.whole.value, onSome: (other) => cell.set(begun(other)) },
                  ),
              },
              {
                label: own.condition,
                isDemanded: true,
                options: Array.flatMap(possible, (each) =>
                  each.name === name || Array.contains(free, each) ? [{ value: each.name, label: each.label }] : [],
                ),
              },
            ),
            Option.match(condition, {
              onNone: () => null,
              onSome: ({ says: ways }) =>
                ways === "text"
                  ? fields.text(value, says)
                  : ways === "day"
                    ? fields.day(value, says)
                    : fields.select(value, { ...says, options: ways }),
            }),
          );
        };

        return fields.form(
          fields.text(fields.cell("name"), { label: own.name }),
          fields.added(
            rows,
            { label: own.conditions, entry: row },
            Option.match(Array.head(free), {
              onNone: () => null,
              onSome: (next) => h.div(fields.changes(own.more, Form.added(rows, begun(next)))),
            }),
          ),
          Array.some(others, (name) => name !== "order") && h.p.class("small faint").children(own.others),
          Matches(h, { props: { conditions: Option.getOrNull(decode(conditions.value)) } }),
          mayShare &&
            h.div.class("stack").children(
              fields.radios(
                {
                  path: `${reader.path}._tag`,
                  value: reader.value._tag,
                  set: (_tag) => reader.set(_tag === "Role" ? { _tag, roleId: roles[0]?.id ?? "" } : { _tag }),
                },
                {
                  label: own.readers,
                  options: Array.map(Struct.keys(ViewReader.cases), (value) => ({ value, label: own.reader[value] })),
                },
              ),
              reader.value._tag === "Role" &&
                fields.select(
                  {
                    path: `${reader.path}.roleId`,
                    value: reader.value.roleId,
                    set: (roleId) => reader.set({ _tag: "Role", roleId }),
                  },
                  { label: own.role, options: Array.map(roles, ({ id, name }) => ({ value: id, label: name })) },
                ),
            ),
          fields.checkbox(fields.cell("isWatched"), { label: own.watch, hint: own.watchHint }),
          fields.finish(words.messages.common.save, back),
        );
      };

      const isNew = saving === "new";
      const opened = Option.getOrNull(Array.findFirst(views, ({ id, mayChange }) => id === saving && mayChange));
      return h.div.class("as-is").children(
        Views(h, label, [
          ...Array.map(tabs, (tab) => ({ ...tab, isCurrent: tab.isCurrent && Option.isNone(shown) })),
          ...Array.map(views, (view) => ({
            key: view.id,
            label: view.name,
            count: countText(words, texts, view.count),
            isCurrent: isShown(view),
            href: addressOf(view.conditions, { as }),
          })),
          ...(asked === null
            ? []
            : [
                pipe(
                  Option.filter(shown, ({ mayChange }) => mayChange),
                  Option.match({
                    onNone: () => ({
                      icon: "add" as const,
                      label: own.save,
                      href: addressOf(asked, { as, saving: "new" }),
                      isCurrent: false,
                    }),
                    onSome: ({ id }) => ({
                      icon: "edit" as const,
                      label: own.edit,
                      href: addressOf(asked, { as, saving: id }),
                      isCurrent: false,
                    }),
                  }),
                ),
              ]),
        ]),
        Front(h, {
          props: { title: isNew ? own.add : opened === null ? null : own.edit, name: "saving" },
          slots: {
            // Whoever may see a list may keep views of it.
            form: Rights(h, {
              props: {},
              view: () =>
                h.div
                  .key(saving ?? "none")
                  .class("stack")
                  .children(
                    isNew && asked !== null
                      ? AddForm(h, {
                          props: {
                            subject: null,
                            initial: {
                              name: "",
                              conditions: encoded(asked),
                              reader: { _tag: "Self" },
                              isWatched: false,
                            },
                          },
                          onEmit: { Sent: ({ values: { conditions } }) => Message.Saved({ conditions }) },
                          view: (form) => inputs(form, addressOf(asked, { as })),
                        })
                      : null,
                    opened !== null &&
                      EditForm(h, {
                        props: { subject: opened.id, initial: filled(opened) },
                        onEmit: { Sent: ({ values: { conditions } }) => Message.Saved({ conditions }) },
                        view: (form) => inputs(form, addressOf(opened.conditions, { as })),
                      }),
                    opened !== null &&
                      RemoveButton(h, {
                        props: {
                          subject: opened.id,
                          label: words.messages.common.remove,
                          look: "text",
                          doubt: { question: own.question(opened.name), consequence: own.consequence },
                        },
                        onEmit: { Done: () => Message.Removed() },
                      }),
                  ),
            }),
          },
        }),
      );
    },
  })
  .pipe(
    Component.provide([
      ListViews.layer,
      ListRoleNames.layer,
      CountMatches.layer,
      AddView.layer,
      EditView.layer,
      RemoveView.layer,
    ]),
  );
