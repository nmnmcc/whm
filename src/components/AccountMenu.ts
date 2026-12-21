/** The menu of whoever is signed in, at the end of the bar above every page. */
import { IconButton } from "@nmnmcc/material/IconButton";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuLinkItem } from "@nmnmcc/material/Menu";
import { Array, Option, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Realm } from "#domain/Access";
import { Mode } from "#domain/Site";

import { tell } from "./Cookie.ts";
import { shared } from "./SharedClient.ts";
import { Words } from "./Words.ts";

class End extends UiHttpApi.CommandService<End>()("shared/EndSession", {
  ...shared,
  group: "entrance",
  endpoint: "signOut",
}) {}

const Message = UiSchema.TaggedEnum({
  Asked: { isOpen: Schema.Boolean },
  Picked: { value: Schema.String },
  SignedOut: {},
  Stayed: {},
});

const Events = UiSchema.TaggedEnum({
  /** The page is light or dark from now on. */
  ChoseMode: { mode: Mode },
  SignedOut: {},
});

/** The browser keeps it, as it belongs to the device and not to the account. */
const KeepMode = Command.make("KeepMode", { args: { mode: Mode } }, ({ mode }) => tell("wsctl_mode", mode));

const signOut = "sign-out";

const icons = { system: "contrast", light: "light_mode", dark: "dark_mode" } as const satisfies Readonly<
  Record<Mode, string>
>;

export const AccountMenu = Html.component({
  name: "AccountMenu",
  props: Schema.Struct({
    realm: Realm,
    /** Who is signed in. */
    name: Schema.String,
    email: Schema.String,
    /** The address of the picture that stands for them, if there is one. */
    picture: Schema.optionalKey(Schema.String),
    links: Schema.Array(Schema.Struct({ label: Schema.String, icon: Schema.String, href: Schema.String })),
    mode: Mode,
    /** Staff who act for a customer leave another way. */
    hasSignOut: Schema.Boolean,
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  events: Events,
  reads: { words: Words },
})
  .make({
    init: () => ({ isOpen: false }),
    update: ($, message) =>
      Message.match(message, {
        Asked: ({ isOpen }) => ({ isOpen }),
        Picked: ({ value }) =>
          value === signOut
            ? $.run(
                End.make({ params: { realm: $.props.realm } }).pipe(
                  Command.match({ onSuccess: () => Message.SignedOut(), onFailure: () => Message.Stayed() }),
                ),
              )
            : Option.match(Schema.decodeUnknownOption(Mode)(value), {
                onNone: () => $.model,
                onSome: (mode) => $.run(KeepMode.make({ mode }).pipe(Command.asNoop)).emit(Events.ChoseMode({ mode })),
              }),
        SignedOut: () => $.emit(Events.SignedOut()),
        Stayed: () => $.model,
      }),
    view: (h, { isOpen }) => {
      const { email, hasSignOut, links, mode, name, picture } = h.props;
      const { common } = h.reads.words.messages;
      return Menu(h, {
        props: {
          open: isOpen,
          items: [
            ...Array.map(links, ({ href, label }) => ({ value: href, label })),
            ...Array.map(Mode.literals, (value) => ({ value, label: common.modes[value], checked: value === mode })),
            ...(hasSignOut ? [{ value: signOut, label: common.signOut }] : []),
          ],
        },
        onEmit: (event) =>
          event._tag === "Picked"
            ? Message.Picked({ value: event.value })
            : event._tag === "RequestedOpen" || event._tag === "RequestedClose"
              ? Message.Asked({ isOpen: event._tag === "RequestedOpen" })
              : undefined,
        view: (menu) =>
          h.div.class("account-menu").children(
            menu.trigger({
              element:
                picture === undefined
                  ? IconButton(h, { icon: "account_circle", ariaLabel: common.account })
                  : h.button
                      .class("account-picture")
                      .attrs({ type: "button", "aria-label": common.account })
                      .children(h.img.attrs({ src: picture, alt: "" })),
            }),
            menu.positioner(h.div).children(
              menu.popup(h.div.attr("aria-label", common.account)).children(
                menu
                  .group({ element: MenuGroup(h), group: "who" })
                  .children(
                    menu
                      .groupLabel({ element: h.div.class("account-menu-name"), group: "who" })
                      .children(h.strong(name), h.span(email)),
                    ...Array.map(links, ({ href, icon, label }) =>
                      menu.linkItem({ element: MenuLinkItem(h, { label, leadingIcon: icon, href }), value: href }),
                    ),
                  ),
                menu.group({ element: MenuGroup(h), group: "mode" }).children(
                  menu.groupLabel({ element: MenuGroupLabel(h, common.appearance), group: "mode" }),
                  menu.radioGroup(h.div).children(
                    ...Array.map(Mode.literals, (value) =>
                      menu.radioItem({
                        element: MenuItem(h, { label: common.modes[value], leadingIcon: icons[value] }),
                        value,
                      }),
                    ),
                  ),
                ),
                hasSignOut &&
                  menu.group({ element: MenuGroup(h), group: "leave" }).children(
                    menu.item({
                      element: MenuItem(h, { label: common.signOut, leadingIcon: "logout" }),
                      value: signOut,
                    }),
                  ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(End.layer));
