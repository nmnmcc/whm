/** The keys that do the same on every page, and the list of them that opens in front of it. */
import { Array, String } from "effect";
import type { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import type { Wording } from "#components/Words";
import type { StaffSession } from "#domain/Access";
import { hasCommandKey, type System } from "#domain/Sessions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import * as Navigation from "./Navigation.ts";
import type { StaffRoute } from "./routes.ts";

/** Where keys lead from a page. */
export const leadingFor = (session: Navigation.Session, route: StaffRoute) => {
  const { entered, made } = Navigation.madeBy(session, route);
  return Array.flatMap([...made, ...entered, ...Navigation.jumpsFor(session)], ({ href, keys, tag }) =>
    keys === undefined ? [] : [{ keys, tag, href }],
  );
};

/** How a key is written on the keyboard. */
export const caps = (keys: ReadonlyArray<string> = []): string => Array.join(Array.map(keys, String.toUpperCase), " ");

/** The two keys, as they are written, of which the first is the one for commands. wsctl hears both, whatever the keyboard has. */
const commandKeys = (texts: StaffTexts, system: System | null, key: string) =>
  [hasCommandKey(system) ? "⌘" : texts.frame.keys.control, key] as const;

/** The same where there is only room for a line of text. */
export const withCommand = (texts: StaffTexts, system: System | null, key: string): string =>
  Array.join(commandKeys(texts, system, key), " ");

/** What the keys do that are pressed together or after each other, and other keys that do the same. */
const Row = <M>(h: Html.H<M>, name: string, ...ways: ReadonlyArray<ReadonlyArray<string>>) =>
  h.div
    .key(name)
    .children(
      h.dt(name),
      ...Array.map(ways, (keys) =>
        h.dd.key(Array.join(keys, " ")).children(...Array.map(keys, (key) => h.kbd.key(key).children(key))),
      ),
    );

export const KeyList = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  texts: StaffTexts,
  { route, session }: { readonly route: StaffRoute; readonly session: StaffSession },
  { isOpen, onClosed }: { readonly isOpen: boolean; readonly onClosed: M },
) => {
  const { keys } = texts.frame;
  const { entered, made } = Navigation.madeBy(session, route);
  const command = (key: string) => commandKeys(texts, session.system, key);
  const leading = (all: ReadonlyArray<Pick<Navigation.Making, "keys" | "tag">>) =>
    Array.flatMap(all, ({ keys: pressed, tag }) =>
      pressed === undefined ? [] : [Row(h, texts.titles[tag], Array.map(pressed, String.toUpperCase))],
    );
  return h.dialog
    .class("panel")
    .attr("aria-label", keys.title)
    .modal(isOpen)
    .on("cancel", onClosed)
    .children(
      h.div
        .class("front-head")
        .children(
          h.h2(keys.title),
          IconButton(h, { icon: "close", label: common.close, isBare: true, onPress: onClosed }),
        ),
      h.div
        .class("shortcuts")
        .children(
          h.section.children(
            h.h3(keys.list),
            h.dl.children(
              Row(h, keys.next, ["J"]),
              Row(h, keys.previous, ["K"]),
              Row(h, keys.ends, ["Home"], ["End"]),
              Row(h, keys.open, ["Enter"]),
              Row(h, keys.tick, ["X"]),
              Row(h, keys.range, ["⇧", "X"]),
              Row(h, texts.overview.queue.assign, ["A"]),
              Row(h, common.undo, ["Z"]),
            ),
          ),
          h.section.children(
            h.h3(keys.everywhere),
            h.dl.children(
              Row(h, texts.search.label, command("K"), ["/"]),
              Row(h, keys.send, command("Enter")),
              Row(h, common.close, ["Esc"]),
              ...leading([...made, ...entered]),
              Row(h, keys.title, command("/")),
            ),
          ),
          h.section.children(h.h3(keys.jumps), h.dl.children(...leading(Navigation.jumpsFor(session)))),
        ),
    );
};
