/** What people read in a chat or a mail when something happens, before a hook is there that tells them. */
import { Effect } from "effect";

import { type EventName, type EventPreview, needsOfEvent } from "#domain/Hooks";
import type { Language } from "#domain/Language";

import * as Sight from "../Sight.ts";
import { requireOwn } from "../Staff.ts";
import { last } from "./Herald.ts";
import { tellingIn } from "./Telling.ts";

export const of = Effect.fn("Preview.of")(function* (name: EventName, language: Language) {
  yield* requireOwn([needsOfEvent[name]]);
  // Of some kinds there are events that they may not read, such as a mail that is about an invoice.
  const event = yield* last(name, yield* Sight.ofDeeds);
  if (event === null) return null;
  const { facts, link, title } = yield* tellingIn(event, language);
  return { at: event.at, title, facts, link: link?.label ?? null } satisfies EventPreview;
});
