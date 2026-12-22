import { Activity } from "#domain/Activity";

import { moduleName, type Naming } from "./Cells.ts";
import type { Format } from "./Format.ts";
import type { Messages } from "./Messages.ts";

/** What someone did, in the words of the reader. */
export const activityText = (
  activity: Activity,
  { activity: texts }: Pick<Messages, "activity">,
  format: Format,
  naming: Naming,
): string =>
  Activity.match(
    // The log keeps the name by which wsctl knows a processor.
    "gateway" in activity ? { ...activity, gateway: moduleName(activity.gateway, naming) } : activity,
    texts(format),
  );
