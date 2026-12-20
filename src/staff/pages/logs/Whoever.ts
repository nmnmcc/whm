/** Who did something, with the key that a program had for it, and from where. */
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { ActivityEntry } from "#domain/Logs";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const Whoever = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  { actor, ip, name, program }: Pick<ActivityEntry, "actor" | "ip" | "name" | "program">,
) =>
  h.div(
    name ?? words.messages.vocabulary.actorKind[actor],
    program !== null && h.div.class("small").children(texts.logs.activities.withKey(program)),
    ip !== "" && h.div.class("faint small").children(ip),
  );
