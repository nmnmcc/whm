/** Buttons, and links that look like buttons because they lead to something that is done. */
import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import { addressIn, type SiteView } from "#domain/Site";

import { Icon, type IconName } from "./Icon.ts";

/**
 * How much a button stands out. A page has one `main` button at most, for what
 * people come to it for. What destroys something is `bad`, and `text` is for
 * the least of several.
 */
export const Look = Schema.Literals(["main", "side", "bad", "text"]);
export type Look = typeof Look.Type;

interface Looks {
  readonly label: string;
  readonly icon?: IconName | undefined;
  readonly look?: Look | undefined;
}

interface Pressed<M> {
  /** What is sent when it is pressed. A button of a form that sends the form has none. */
  readonly onPress?: M;
  readonly type?: "button" | "submit";
  /** What it asked for is on its way. It keeps the focus, and is not pressed again meanwhile. */
  readonly isBusy?: boolean;
  /** It is there, but nothing can be done with it now. */
  readonly isOff?: boolean;
}

/** What it says of itself. One that is off or busy is still found by the keyboard, so that nobody looks for it in vain. */
const stateOf = (isBusy: boolean, isOff: boolean) =>
  ({
    "aria-disabled": isBusy || isOff ? "true" : undefined,
    "aria-busy": isBusy ? "true" : undefined,
  }) as const;

const pressed = <M>(
  h: Html.H<M>,
  look: string,
  { isBusy = false, isOff = false, onPress, type = "button" }: Pressed<M>,
) => {
  const button = h.button.class(look).attrs({ type, ...stateOf(isBusy, isOff) });
  return onPress === undefined || isBusy || isOff ? button : button.on("click", () => onPress);
};

const lookOf = (look: Look): string => `button button-${look}`;

export const Button = <M>(h: Html.H<M>, { icon, label, look = "side", ...press }: Looks & Pressed<M>) =>
  pressed(h, lookOf(look), press).children(icon !== undefined && Icon(h, icon), label);

export const LinkButton = <M>(h: Html.H<M>, { href, icon, label, look = "side" }: Looks & { readonly href: string }) =>
  h.a
    .class(lookOf(look))
    .attr("href", href)
    .children(icon !== undefined && Icon(h, icon), label);

/**
 * A button for what is kept as a file. The installation has it at a path, and may itself be below one, so the button writes
 * the whole address. Whoever has entered something on the page does not leave it then.
 */
export const DownloadButton = <M>(
  h: Html.H<M>,
  site: Pick<SiteView, "url">,
  { label, path }: { readonly label: string; readonly path: string },
) => LinkButton(h, { label, icon: "download", href: addressIn(site, path) }).attrs({ rel: "external", download: "" });

/** Something that is on or off as soon as it is pressed. What it switches has a name beside it, so that this one is only heard. */
export const SwitchButton = <M>(
  h: Html.H<M>,
  { isOn, label, ...press }: Pressed<M> & { readonly label: string; readonly isOn: boolean },
) =>
  pressed(h, "switch", press).attrs({ role: "switch", "aria-checked": `${isOn}`, "aria-label": label, title: label });

/** What an icon says to whoever does not see it, and to whoever points at it. */
interface Named {
  readonly icon: IconName;
  readonly label: string;
  /** It has no ground, within something that has one, or in a row of a list. */
  readonly isBare?: boolean;
}

const groundOf = (isBare: boolean) => (isBare ? "icon-button icon-button-bare" : "icon-button");

const named = (label: string) => ({ "aria-label": label, title: label });

/** A button with nothing but an icon. */
export const IconButton = <M>(h: Html.H<M>, { icon, isBare = false, label, ...press }: Named & Pressed<M>) =>
  pressed(h, groundOf(isBare), press).attrs(named(label)).children(Icon(h, icon));

export const LinkIconButton = <M>(
  h: Html.H<M>,
  { href, icon, isBare = false, label }: Named & { readonly href: string },
) =>
  h.a
    .class(groundOf(isBare))
    .attrs({ href, ...named(label) })
    .children(Icon(h, icon));
