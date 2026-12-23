/** Settings in a list: what each of them is, how it stands, and the way to the form in front of the page that changes it. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { IconName } from "./Icon.ts";
import { Lines } from "./Lines.ts";
import { Part } from "./Record.ts";
import type { Wording } from "./Words.ts";

interface Setting {
  readonly name: string;
  readonly icon: IconName;
  readonly state: string;
  /** Where its form is. What cannot be changed here is only shown. */
  readonly href: string | null;
}

export const Settings = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  title: string,
  settings: ReadonlyArray<Setting | false>,
) =>
  Part(
    h,
    { title },
    Lines(
      h,
      title,
      Array.map(
        Array.filter(settings, (setting) => setting !== false),
        ({ href, icon, name, state }) => ({
          key: name,
          name,
          icon,
          about: state,
          end: href === null ? null : h.a.attrs({ href, "aria-label": `${common.edit} ${name}` }).children(common.edit),
        }),
      ),
    ),
  );

interface Kept<M, R> {
  readonly key: string;
  readonly name: string;
  readonly icon: IconName;
  readonly state: string;
  /** What can be done with it. */
  readonly action: View.Content<M, R>;
}

/** What someone has of a setting of which there can be several. */
export const KeptOnes = <M, R>(h: Html.H<M>, label: string, all: ReadonlyArray<Kept<M, R>>) =>
  Lines(
    h,
    label,
    Array.map(all, ({ action, icon, key, name, state }) => ({ key, name, icon, about: state, end: action })),
  );
