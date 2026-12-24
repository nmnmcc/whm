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

/** How a key is written that is pressed together with the one for commands. wsctl hears both, whatever the keyboard has. */
export const withCommand = (texts: StaffTexts, system: System | null, key: string): string =>
  `${hasCommandKey(system) ? "⌘" : texts.frame.keys.control} ${key}`;

const Row = <M>(h: Html.H<M>, name: string, ...keys: ReadonlyArray<string>) =>
  h.div.key(name).children(h.dt(name), h.dd.children(...Array.map(keys, (key) => h.kbd.key(key).children(key))));

export const KeyList = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  texts: StaffTexts,
  { route, session }: { readonly route: StaffRoute; readonly session: StaffSession },
  { isOpen, onClosed }: { readonly isOpen: boolean; readonly onClosed: M },
) => {
  const { keys } = texts.frame;
  const { entered, made } = Navigation.madeBy(session, route);
  const leading = (all: ReadonlyArray<Pick<Navigation.Making, "keys" | "tag">>) =>
    Array.flatMap(all, ({ keys: pressed, tag }) =>
      pressed === undefined ? [] : [Row(h, texts.titles[tag], ...Array.map(pressed, String.toUpperCase))],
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
              Row(h, texts.search.label, withCommand(texts, session.system, "K"), "/"),
              Row(h, keys.send, withCommand(texts, session.system, "Enter")),
              Row(h, common.close, "Esc"),
              ...leading([...made, ...entered]),
              Row(h, keys.title, withCommand(texts, session.system, "/")),
            ),
          ),
          h.section.children(h.h3(keys.jumps), h.dl.children(...leading(Navigation.jumpsFor(session)))),
        ),
    );
};
