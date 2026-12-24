/**
 * Colleagues whom somebody names with an @ in what the staff write to each other. They get a mail about it, and find it
 * among what they are told until they have dealt with it.
 */
import { Array, Effect, Struct } from "effect";

import type { AdminId } from "#domain/Ids";
import { mentionedIn } from "#domain/Mentions";
import type { OpenMessage } from "#domain/Message";

import { Writer } from "./database/Database.ts";
import { mentions } from "./database/schema/index.ts";
import { mailAdmin } from "./Jobs.ts";

type MentionMail = Extract<OpenMessage, { readonly _tag: "StaffMention" | "StaffNoteMention" | "StaffProjectMention" }>;

/** Tells those of some colleagues whom a text names, and says who they are. Whoever knows of it already is not told again. */
export const tell = Effect.fnUntraced(function* (
  message: MentionMail,
  text: string,
  colleagues: ReadonlyArray<{ readonly id: AdminId; readonly name: string }>,
) {
  const writer = yield* Writer;
  const named = Array.map(mentionedIn(text, colleagues), Struct.get("id"));
  if (!Array.isReadonlyArrayNonEmpty(named)) return named;
  const place = Struct.omit(message, ["_tag"]);
  const fresh = yield* writer
    .insert(mentions)
    .values(Array.map(named, (adminId) => ({ adminId, ...place })))
    .onConflictDoNothing()
    .returning({ adminId: mentions.adminId });
  yield* Effect.forEach(fresh, ({ adminId }) => mailAdmin(adminId, message), { discard: true });
  return named;
});
