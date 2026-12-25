/**
 * What opens below a button: links and buttons, with room for a word about
 * each. The browser opens it, puts it in front of the page, and closes it on
 * Escape and on a press beside it.
 */
import { Schema, String } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton, Look } from "./Button.ts";
import { Icon, IconName } from "./Icon.ts";
import { Words } from "./Words.ts";

const Message = UiSchema.TaggedEnum({ Toggled: { isOpen: Schema.Boolean }, Used: {} });

/** Whoever puts something into it that is only known when asked for can wait until somebody wants to see it. */
const Events = UiSchema.TaggedEnum({ Opened: {} });

export const Menu = Html.component({
  name: "Menu",
  props: Schema.Struct({
    /** What its entries name to close it. */
    id: Schema.String,
    /** What its button is called. */
    label: Schema.String,
    /** What the button looks like: that of an icon alone if it has no words, or what the slot holds. */
    icon: Schema.optionalKey(IconName),
    look: Schema.optionalKey(Look),
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: Message,
  events: Events,
  reads: { words: Words },
  slots: ["button", "entries"],
}).make({
  init: () => ({ isOpen: false }),
  update: {
    Toggled: ($, { isOpen }) => (isOpen ? $.set({ isOpen }).emit(Events.Opened()) : { isOpen }),
    Used: () => ({ isOpen: false }),
  },
  view: (h, { isOpen }) => {
    const { icon, id, label, look } = h.props;
    const isBare = look === undefined;
    return h.div.class("menu").children(
      h.button
        .class(isBare ? (icon === undefined ? "menu-open" : "icon-button") : `button button-${look}`)
        .attrs({
          type: "button",
          popovertarget: id,
          "aria-label": isBare ? label : undefined,
          title: isBare && icon !== undefined ? label : undefined,
        })
        .children(
          icon !== undefined && Icon(h, icon),
          !isBare && h.span.class("menu-label").children(label),
          h.slots.button,
        ),
      h.div
        .class("menu-body")
        .attrs({ id, role: "group", "aria-label": label })
        .popover("auto", isOpen)
        .on("toggle", ({ open }) => Message.Toggled({ isOpen: open }))
        // Links lead away, and what is chosen is chosen. Buttons close it themselves, as nobody else hears of their press.
        .on("click", Message.Used())
        .children(
          // At the lower edge of a small window it covers its button, so it says what it is and how to close it.
          h.div.class("menu-head").children(
            h.strong(label),
            IconButton(h, {
              icon: "close",
              label: h.reads.words.messages.common.close,
              isBare: true,
              onPress: Message.Used(),
            }),
          ),
          h.slots.entries,
        ),
    );
  },
});

interface Said {
  readonly icon?: IconName | undefined;
  readonly label: string;
  /** Why it cannot be done now, or what else there is to know. */
  readonly about?: string | undefined;
  /** The key that does the same on this page. */
  readonly shortcut?: string | undefined;
  /** What stands at its end, such as the keys that do the same on every page. */
  readonly end?: string | undefined;
  /** Whether it is what is shown now. */
  readonly isCurrent?: boolean | undefined;
}

const inside = <M>(
  h: Html.H<M>,
  {
    about,
    icon,
    isCurrent = false,
    label,
    shortcut,
    end = shortcut === undefined ? undefined : String.toUpperCase(shortcut),
  }: Said,
) =>
  [
    icon !== undefined && Icon(h, icon),
    h.span.class("menu-text").children(label, about !== undefined && h.span.class("field-hint").children(about)),
    end !== undefined && h.span.class("menu-end").children(end),
    isCurrent && h.span.class("menu-end").children(Icon(h, "check")),
  ] as const;

export const MenuLink = <M>(
  h: Html.H<M>,
  {
    href,
    rel,
    ...said
  }: Said & {
    readonly href: string;
    /** `external` where the browser loads the page as a whole. */
    readonly rel?: string;
  },
) =>
  h.a
    .class("menu-entry")
    .attrs({
      href,
      rel,
      "aria-current": said.isCurrent === true ? "true" : undefined,
      "aria-keyshortcuts": said.shortcut,
    })
    .children(...inside(h, said));

export const MenuButton = <M>(
  h: Html.H<M>,
  {
    isBad = false,
    isOff = false,
    menu,
    onPress,
    ...said
  }: Said & {
    /** The ID of the menu that it is in. The browser closes that and gives the focus back to its button. */
    readonly menu: string;
    /** Left out if the form that it stands in gives it one. */
    readonly onPress?: M;
    readonly isBad?: boolean;
    readonly isOff?: boolean;
  },
) => {
  const entry = h.button.class("menu-entry", isBad && "menu-bad").attrs({
    type: "button",
    popovertarget: menu,
    popovertargetaction: "hide",
    "aria-disabled": isOff ? "true" : undefined,
    "aria-keyshortcuts": said.shortcut,
  });
  return (isOff || onPress === undefined ? entry : entry.on("click", () => onPress)).children(...inside(h, said));
};

/** Entries that belong together, with a line above them and a name if that says something. */
export const MenuPart = <M, C extends View.Children<M>>(h: Html.H<M>, title: string | null, ...children: C) =>
  h.div
    .class("menu-part")
    .attrs({ role: "group", "aria-label": title ?? undefined })
    .children(title !== null && h.div.class("menu-title").children(title), ...children);
