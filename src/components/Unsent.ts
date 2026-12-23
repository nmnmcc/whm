/**
 * What somebody has written and not sent yet, such as an answer in a ticket.
 * Their browser keeps it until they send it or sign out, so that a long message
 * is not lost with the page. Nobody else who signs in here gets to see it.
 */
import { Array, DateTime, Duration, Effect, Equal, Layer, Option, Record, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Command, Component, UiSchema } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";

import type { UnsentKey, UnsentMark } from "./Early.ts";

/** Texts by the paths of their fields. */
const Texts = Schema.Record(Schema.String, Schema.String);
export type Texts = typeof Texts.Type;

/** The texts of each form, by a name that no other form has. */
const Forms = Schema.Record(Schema.String, Texts);

/** What is kept of one form, if somebody has written something in it. */
export const Kept = Schema.Struct({ name: Schema.String, texts: Schema.NullOr(Texts) });
export type Kept = typeof Kept.Type;

/** All that the browser keeps, the latest first. It belongs to one person at a time. */
const Drawer = Schema.Struct({
  owner: Schema.String,
  forms: Schema.Array(Schema.Struct({ name: Schema.String, texts: Texts, until: Schema.DateTimeUtcFromMillis })),
});
export type InBrowser = typeof Drawer.Encoded;

const key: UnsentKey = "wsctl-unsent";
/** How a form says in the page under which name it is kept. */
export const unsentMark: UnsentMark = "data-unsent";

/** The oldest goes when there is one more. */
const most = 20;
/** Whoever has not come back for so long has to sign in again as well. */
const longest = Duration.days(14);

const drawers = Effect.map(KeyValueStore.KeyValueStore, (store) => {
  const { get, set } = KeyValueStore.toSchemaStore(store, Drawer);
  return {
    /** What is there of somebody. What does not fit, such as from an earlier version of wsctl, is nothing. */
    of: (owner: string) =>
      get(key).pipe(
        Effect.map(Option.filter((drawer) => drawer.owner === owner)),
        Effect.orElseSucceed(() => Option.none<typeof Drawer.Type>()),
      ),
    /** Whether the browser has taken it. It may have no room, or keep nothing at all. */
    put: (drawer: typeof Drawer.Type) => Effect.isSuccess(set(key, drawer)),
  };
});

/** Takes out what somebody has written here, or nothing if their drawer is gone, as after they have signed out. */
class Look extends Command.Service<Look>()("components/Unsent/Look", {
  args: {
    owner: Schema.String,
    /** Whether a page begins. Then they get a drawer if they have none, and what somebody else has left is thrown away. */
    isNew: Schema.Boolean,
  },
  success: Schema.NullOr(Forms),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      drawers,
      ({ of, put }) =>
        ({ isNew, owner }) =>
          Effect.gen(function* () {
            const now = yield* DateTime.now;
            const found = Option.map(yield* of(owner), ({ forms }) =>
              Array.filter(forms, ({ until }) => DateTime.isGreaterThan(until, now)),
            );
            const forms = isNew ? Option.orElseSome(found, Array.empty) : found;
            if (Option.isNone(forms) || !(yield* put({ owner, forms: forms.value }))) return null;
            return Record.fromIterableWith(forms.value, ({ name, texts }) => [name, texts]);
          }),
    ),
  );
}

/** Puts away what is unsent of a form, or throws it away if nothing is, and says whether the browser keeps it so. */
class Put extends Command.Service<Put>()("components/Unsent/Put", {
  args: { owner: Schema.String, ...Kept.fields },
  success: Schema.Boolean,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      drawers,
      ({ of, put }) =>
        ({ name, owner, texts }) =>
          Effect.gen(function* () {
            const until = DateTime.addDuration(yield* DateTime.now, longest);
            const drawer = yield* of(owner);
            // They have signed out in another tab since.
            if (Option.isNone(drawer)) return false;
            const others = Array.filter(drawer.value.forms, (form) => form.name !== name);
            return yield* put({
              owner,
              forms: texts === null ? others : Array.take([{ name, texts, until }, ...others], most),
            });
          }),
    ),
  );
}

const Message = UiSchema.TaggedEnum({
  Wrote: Kept.fields,
  CameBack: {},
  Looked: { forms: Schema.NullOr(Forms) },
});

const looking = (owner: string, isNew: boolean) =>
  Look.make({ owner, isNew }).pipe(Command.map((forms) => Message.Looked({ forms })));

const putting = (owner: string, kept: Kept) =>
  Put.make({ owner, ...kept }).pipe(
    Command.map((isKept) => (isKept ? Component.noop : Message.Looked({ forms: null }))),
  );

/** It is around all pages, so that what is written on the way to the next one is still put away. */
export const Unsent = Component.define({
  name: "Unsent",
  props: Schema.Struct({
    /** Who is signed in. For a stranger nothing is kept, as nobody could tell that it is them who comes back. */
    owner: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    /** What is unsent of each form, or null where nothing is kept. */
    forms: Schema.NullOr(Forms),
    /** Whether the browser has said what it has. Before that, there is only what was written since the page came. */
    isKnown: Schema.Boolean,
  }),
  message: Message,
  shares: {
    value: ({ model: { forms }, props: { owner } }) => (forms === null || owner === null ? null : { forms, owner }),
    receives: ["Wrote"],
  },
  // What the browser keeps is newer than what it has of this page in its history.
  restore: false,
}).make({
  init: ($) => {
    const { owner } = $.props;
    return owner === null
      ? { forms: null, isKnown: true }
      : $.set({ forms: {}, isKnown: false }).run(looking(owner, true));
  },
  update: {
    Wrote: ($, { name, texts }) => {
      const { owner } = $.props;
      const { forms, isKnown } = $.model;
      if (forms === null || owner === null) return $.model;
      const next = $.set({
        isKnown,
        forms: texts === null ? Record.remove(forms, name) : Record.set(forms, name, texts),
      });
      return isKnown ? next.run(putting(owner, { name, texts })) : next;
    },
    CameBack: ($) => ($.props.owner === null ? $.model : $.run(looking($.props.owner, false))),
    Looked: ($, { forms }) => {
      const { owner } = $.props;
      if (forms === null || owner === null) return { forms: null, isKnown: true };
      const written = $.model.isKnown
        ? {}
        : Record.filter($.model.forms ?? {}, (texts, name) => !Equal.equals(texts, forms[name]));
      return $.set({ forms: { ...forms, ...written }, isKnown: true }).run(
        ...Array.map(Record.toEntries(written), ([name, texts]) => putting(owner, { name, texts })),
      );
    },
  },
  subscriptions: () => [HtmlSubscription.onWindow("focus", () => Message.CameBack())],
});

/** How the browser keeps it. */
export const layer = Layer.merge(Look.layer, Put.layer);

/** The message with which a form tells what is unsent of it, or that nothing is. */
export const wrote = (kept: Kept) => Message.Wrote(kept);

/** What a form finds that has this name among those of its writer, or null where nothing is kept. */
export const keptOf = (
  unsent: { readonly forms: typeof Forms.Type; readonly owner: string } | null,
  called: string,
): Kept | null => {
  if (unsent === null) return null;
  // The page itself says for whom it is. Another one who signs in here is not shown it, not even for a moment.
  const name = `${unsent.owner} ${called}`;
  return { name, texts: unsent.forms[name] ?? null };
};

/** What throws everything away, whoever has written it. */
export const forgetting = Effect.map(KeyValueStore.KeyValueStore, (store) => Effect.ignore(store.remove(key)));
