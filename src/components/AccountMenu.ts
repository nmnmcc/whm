/** The menu of whoever is signed in, at the end of the bar above every page. */
import { Array, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Realm } from "#domain/Access";
import { Mode } from "#domain/Site";

import { tell } from "./Cookie.ts";
import { Icon, IconName } from "./Icon.ts";
import { Menu, MenuButton, MenuLink, MenuPart } from "./Menu.ts";
import { End } from "./SignOut.ts";
import { Words } from "./Words.ts";

const Message = UiSchema.TaggedEnum({
  Opened: {},
  PickedMode: { mode: Mode },
  Left: {},
  SignedOut: {},
  Stayed: {},
});

const Events = UiSchema.TaggedEnum({
  Opened: {},
  /** The page is light or dark from now on. */
  ChoseMode: { mode: Mode },
  SignedOut: {},
});

/** The browser keeps it, as it belongs to the device and not to the account. */
const KeepMode = Command.make("KeepMode", { args: { mode: Mode } }, ({ mode }) => tell("mode", mode));

export const AccountMenu = Html.component({
  name: "AccountMenu",
  props: Schema.Struct({
    /** What the entries that are added name to close it. */
    id: Schema.String,
    realm: Realm,
    /** Who is signed in, or the account in which they are. */
    name: Schema.String,
    /** Their address, and what they may do if that is not the same for everyone. Without it only the button names them. */
    about: Schema.optionalKey(Schema.String),
    /** The address of the picture that stands for them, if there is one. */
    picture: Schema.optionalKey(Schema.String),
    links: Schema.Array(
      Schema.Struct({
        label: Schema.String,
        icon: IconName,
        href: Schema.String,
        /** The keys that lead there. */
        end: Schema.optionalKey(Schema.String),
      }),
    ),
    mode: Mode,
    /** Staff who act for a customer leave another way. */
    hasSignOut: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words },
  /** What else stands in it: what comes first, such as the accounts, and what comes last, such as the list of keys. */
  slots: ["first", "more"],
})
  .make({
    init: () => null,
    update: ($, message) =>
      Message.match(message, {
        Opened: () => $.emit(Events.Opened()),
        PickedMode: ({ mode }) => $.run(KeepMode.make({ mode }).pipe(Command.asNoop)).emit(Events.ChoseMode({ mode })),
        Left: () =>
          $.run(
            End.make({ realm: $.props.realm }).pipe(
              Command.match({ onSuccess: () => Message.SignedOut(), onFailure: () => Message.Stayed() }),
            ),
          ),
        SignedOut: () => $.emit(Events.SignedOut()),
        Stayed: () => $.model,
      }),
    view: (h) => {
      const { about, hasSignOut, id, links, mode, name, picture } = h.props;
      const { common } = h.reads.words.messages;
      return Menu(h, {
        props: { id, label: common.accountOf(name) },
        onEmit: { Opened: () => Message.Opened() },
        slots: {
          button: h.span
            .class("account")
            .children(
              picture === undefined ? Icon(h, "customer") : h.img.attrs({ src: picture, alt: "" }),
              h.span.class("account-name").children(name),
              Icon(h, "down"),
            ),
          entries: [
            about !== undefined &&
              h.div.class("account-who").children(h.strong(name), h.span.class("menu-about").children(about)),
            h.slots.first,
            MenuPart(h, null, ...Array.map(links, (link) => MenuLink(h, link).key(link.href))),
            h.fieldset.class("menu-part modes").children(
              h.legend.class("menu-title").children(common.appearance),
              ...Array.map(Mode.literals, (value) =>
                h.label.key(value).children(
                  h.input
                    .attrs({ type: "radio", name: h.id("mode"), value })
                    .checked(value === mode)
                    .on("change", Message.PickedMode({ mode: value })),
                  h.span.class("modes-picture", `modes-${value}`),
                  common.modes[value],
                ),
              ),
            ),
            h.slots.more,
            hasSignOut &&
              MenuPart(
                h,
                null,
                MenuButton(h, { menu: id, label: common.signOut, icon: "logout", onPress: Message.Left() }),
              ),
          ],
        },
      });
    },
  })
  .pipe(Component.provide(End.layer));
