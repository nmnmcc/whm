import { Activity } from "#domain/Activity";

import { moduleName } from "./Cells.ts";
import type { Format } from "./Format.ts";
import type { Messages } from "./Messages.ts";

/** What someone did, in the words of the reader. */
export const activityText = (
  activity: Activity,
  { activity: texts, modules }: Pick<Messages, "activity" | "modules">,
  format: Format,
): string =>
  Activity.match(
    // The log keeps the name by which wsctl knows a processor.
    "gateway" in activity ? { ...activity, gateway: moduleName(activity.gateway, modules) } : activity,
    texts(format),
  );
