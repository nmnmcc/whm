/** Tells a plugin of what happened, after it happened: as a job, which is tried again as any other. */
import { Effect } from "effect";

import type { ActivityId } from "#domain/Ids";
import type { ModuleName } from "#domain/Modules";

import { Database } from "../database/Database.ts";
import * as Modules from "../Modules.ts";
import { asked, inquiry } from "../Operation.ts";
import { Listeners } from "./Loader.ts";

/** Has a plugin hear of an activity. One that is switched off, or gone since, hears nothing. */
export const hear = Effect.fn("Listening.hear")(function* (plugin: ModuleName, id: ActivityId) {
  const listener = (yield* Listeners).get(plugin);
  if (listener === undefined || !(yield* Modules.isOn(plugin))) return;
  const { read } = yield* Database;
  const {
    activity,
    createdAt: at,
    ...entry
  } = yield* inquiry(
    asked(
      read.query.activities.findFirst({
        where: { id },
        columns: {
          id: true,
          activity: true,
          customerId: true,
          userId: true,
          actor: true,
          actorId: true,
          createdAt: true,
        },
      }),
    ),
  );
  if (activity._tag !== "HookTested") yield* listener.hear({ ...entry, activity, at });
});
