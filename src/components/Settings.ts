/** Settings in a list: what each of them is, how it stands, and the way to the form in front of the page that changes it. */
import { List, ListIcon, ListItem, ListItemLink } from "@nmnmcc/material/List";
import { Array, type Scope } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Wording } from "./Words.ts";

interface Setting {
  readonly name: string;
  readonly icon: string;
  readonly state: string;
  /** Where its form is. What cannot be changed here is only shown. */
  readonly href: string | null;
}

export const Settings = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { about, title }: { readonly title: string; readonly about?: string },
  settings: ReadonlyArray<Setting | false>,
) =>
  h.section.class("stack stack-s").children(
    h.h2(title),
    about !== undefined && h.p.class("faint").children(about),
    List(h, { label: title, variant: "segmented" }).children(
      ...Array.map(
        Array.filter(settings, (setting) => setting !== false),
        ({ href, icon, name, state }) => {
          const line = { headline: name, supportingText: state, leading: [ListIcon(h, icon)] };
          return href === null
            ? ListItem(h, line).key(name)
            : ListItemLink(h, { ...line, href, trailingText: common.changeThis }).key(name);
        },
      ),
    ),
  );

interface Kept<M, R> {
  readonly key: string;
  readonly name: string;
  readonly icon: string;
  readonly state: string;
  /** What can be done with it. */
  readonly action: View.Content<M, R>;
}

/** What someone has of a setting of which there can be several. */
export const KeptOnes = <M, R>(h: Html.H<M>, label: string, all: ReadonlyArray<Kept<M, R>>) =>
  List(h, { label, variant: "segmented" }).children(
    ...Array.map(all, ({ action, icon, key, name, state }): View.Content<M, R | Scope.Scope> =>
      ListItem(h, {
        headline: name,
        supportingText: state,
        leading: [ListIcon(h, icon)],
        trailing: [action],
      }).key(key),
    ),
  );
