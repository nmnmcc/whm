/** By when something is due that a list is asked for. */
import { Schema } from "effect";

/** What is late already belongs to each of them, and to `late` nothing else does. */
export const DueBy = Schema.Literals(["late", "today", "week"]);
export type DueBy = typeof DueBy.Type;

/** Up to how many days after today something is due that is asked for. */
export const reach: Readonly<Record<DueBy, number>> = { late: -1, today: 0, week: 6 };
