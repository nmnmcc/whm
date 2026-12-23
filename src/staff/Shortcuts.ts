/** The keys that do the same on every page, and the list of them that opens in front of it. */
import { Array, String } from "effect";
import type { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import type { Wording } from "#components/Words";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import * as Navigation from "./Navigation.ts";

interface Shortcut {
  readonly keys: Array.NonEmptyReadonlyArray<string>;
  readonly href: string;
}

/** Where keys lead from everywhere. */
export const leadingFor = (session: Navigation.Session): ReadonlyArray<Shortcut> => {
  const { entered, made } = Navigation.madeBy(session);
  return Array.map([...made, ...entered, ...Navigation.jumpsFor(session)], ({ href, keys }) => ({
    keys,
    href: href(),
  }));
};

/** How a key is written on the keyboard. */
export const caps = (keys: ReadonlyArray<string>): string => Array.join(Array.map(keys, String.toUpperCase), " ");

const Row = <M>(h: Html.H<M>, name: string, ...keys: ReadonlyArray<string>) =>
  h.div.key(name).children(h.dt(name), h.dd.children(...Array.map(keys, (key) => h.kbd.key(key).children(key))));

export const KeyList = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  texts: StaffTexts,
  session: Navigation.Session,
  { isOpen, onClosed }: { readonly isOpen: boolean; readonly onClosed: M },
) => {
  const { keys } = texts.frame;
  const { entered, made } = Navigation.madeBy(session);
  const leading = (all: ReadonlyArray<Pick<Navigation.Making, "keys" | "tag">>) =>
    Array.map(all, (one) => Row(h, texts.titles[one.tag], ...Array.map(one.keys, String.toUpperCase)));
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
        .class("keys")
        .children(
          h.section.children(
            h.h3(keys.list),
            h.dl.children(
              Row(h, keys.next, "J"),
              Row(h, keys.previous, "K"),
              Row(h, keys.ends, "Home", "End"),
              Row(h, keys.open, "Enter"),
              Row(h, keys.tick, "X"),
            ),
          ),
          h.section.children(
            h.h3(keys.everywhere),
            h.dl.children(
              Row(h, texts.search.label, "⌘ K", "/"),
              Row(h, keys.send, "⌘ Enter"),
              Row(h, common.close, "Esc"),
              ...leading([...made, ...entered]),
              Row(h, keys.title, "⌘ /"),
            ),
          ),
          h.section.children(h.h3(keys.jumps), h.dl.children(...leading(Navigation.jumpsFor(session)))),
        ),
    );
};
