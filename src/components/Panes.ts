/** A list and one of its entries: beside each other in a wide window, and one at a time in others. */
import { Array, Option, Schema } from "effect";
import { Command, UiSchema, type View } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { LinkButton } from "./Button.ts";
import { GoingOn } from "./GoingOn.ts";
import { PatchAddress } from "./Searching.ts";
import { Empty } from "./Show.ts";

/** Where a list that needs little room has its entries beside it. */
export const early = "(width >= 840px)";

/** Shows another entry beside the list. The way back leads out of the list, and not through all that was looked at. */
export const opening = (id: string) => PatchAddress.make({ patch: { open: id }, isStep: false }).pipe(Command.asNoop);

interface Entry {
  readonly id: string;
}
const placeOf = (entries: ReadonlyArray<Entry>, open: string | undefined) =>
  Array.findFirstIndex(entries, ({ id }) => id === open);

/** The entry that stands so many places behind the one that is open, or the first if none of them is. */
export const turnedBy = <A extends Entry>(entries: ReadonlyArray<A>, open: string | undefined, by: number) =>
  Array.get(entries, Option.match(placeOf(entries, open), { onNone: () => 0, onSome: (index) => index + by }));

/** The entry with which to go on once the one that is open has left the list. */
export const nextAfter = <A extends Entry>(entries: ReadonlyArray<A>, open: string | undefined) =>
  Option.flatMap(placeOf(entries, open), (index) =>
    Option.orElse(Array.get(entries, index + 1), () => Array.get(entries, index - 1)),
  );

/** The keys that go through the list while one of its entries is open. */
export const turning = <M>(turned: (by: number) => M) =>
  HtmlSubscription.shortcuts([
    { key: "j", message: turned(1), repeat: true },
    { key: "k", message: turned(-1), repeat: true },
  ]);

/** A link to an entry that stays on the page and says so. Whoever wants another tab or window gets it. */
export const opensBeside = <M>(link: Html.H<M>["a"], opened: () => M) =>
  link.on(
    "click",
    ({ alt, button, ctrl, meta, shift }) => (button === 0 && !alt && !ctrl && !meta && !shift ? opened() : undefined),
    { preventDefault: true },
  );

/** Where every other list has them. */
const late = "(width >= 1200px)";

const Message = UiSchema.TaggedEnum({ Measured: { isWide: Schema.Boolean } });

/**
 * Whether there is room for both. The style decides what is shown, and this what a link of the list does. It also knows
 * whether something has just been taken away that the list still has.
 */
const Room = Html.component({
  name: "Room",
  props: Schema.Struct({ query: Schema.Literals([early, late]) }),
  model: Schema.Struct({ isWide: Schema.Boolean }),
  message: Message,
  reads: { going: GoingOn },
}).make({
  init: () => ({ isWide: false }),
  update: { Measured: (_, { isWide }) => ({ isWide }) },
  subscriptions: ({ props: { query } }) => [
    HtmlSubscription.onMediaQuery(query, (isWide) => Message.Measured({ isWide })),
  ],
  parts: (p, { isWide }) => ({ isWide, isOld: p.reads.going.leaving !== "nothing" }),
});

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- The page sees through it what both panes need.
export const Panes = <M, L extends View.Children<M>[number], E extends View.Children<M>[number]>(
  h: Html.H<M>,
  {
    back,
    entry,
    isEarly = false,
    isOffered,
    isSlim = false,
    list,
    none,
  }: {
    readonly list: (isWide: boolean) => L;
    /** The entry that is open, if there is one. */
    readonly entry: E | null;
    /**
     * Nobody has opened the entry: it stands beside the list, and where there is no room for both the list is there. It
     * is not even asked for while it may be the one that was just taken away.
     */
    readonly isOffered: boolean;
    /** Whether they are beside each other in a window of medium width already, with a list that needs little of it. */
    readonly isEarly?: boolean;
    /** Whether the list needs so little of it that an entry can have two columns itself. */
    readonly isSlim?: boolean;
    /** Leads to the list again where it is not there any more. */
    readonly back: { readonly label: string; readonly href: string };
    /** What stands beside the list while nothing is open, unless the list says enough. */
    readonly none?: string;
  },
) =>
  Room(h, {
    props: { query: isEarly ? early : late },
    view: ({ isOld, isWide }) =>
      h.div
        .class("panes", isEarly && "panes-early", isSlim && "panes-slim", entry !== null && !isOffered && "panes-open")
        .children(
          h.div.class("pane-list").children(list(isWide)),
          entry === null || (isOffered && isOld)
            ? h.div
                .key("none")
                .class("pane-entry pane-none")
                .children(none !== undefined && Empty(h, { text: none }))
            : h.div
                .key("entry")
                .class("pane-entry", isOffered && "pane-none")
                // It can be longer than the window, and is scrolled by itself then, with the keys as well.
                .attr("tabindex", isEarly ? undefined : "0")
                .children(
                  h.div
                    .class("pane-back")
                    .children(LinkButton(h, { label: back.label, icon: "left", look: "text", href: back.href })),
                  entry,
                ),
        ),
  });
