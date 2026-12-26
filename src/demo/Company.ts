/** The clocks of the company in the demo, by which its days begin and its rules go. */
import { DateTime, Effect } from "effect";

import * as CalendarDate from "#domain/CalendarDate";

export const timeZone = "Asia/Tokyo";

/** The day that it is there. In the evening of the UTC day it is the next one already. */
export const today = CalendarDate.today.pipe(DateTime.withCurrentZoneNamed(timeZone), Effect.orDie);
