/**
 * What happens in wsctl, as its log keeps it, and how a plugin hears of it. A
 * plugin hears of an activity after the operation that did it is committed, in
 * a job that was ordered with it: never of something that was undone, and at
 * least once of everything else. It cannot change or stop what happened. If it
 * fails it is told again, and when that has not helped for hours, staff find
 * it under the failed work.
 *
 * @since 0.1.0
 */
import { type DateTime, Effect } from "effect";

import type { Activity } from "#domain/Activity";
import type { Refused } from "#domain/Errors";
import type { EventName } from "#domain/Hooks";
import type { ActivityId, AdminId, CustomerId, UserId } from "#domain/Ids";
import type { ActorKind } from "#domain/Vocabulary";
import type { Failure } from "#server/database/Database";
import type { ModuleError } from "#server/modules/ModuleError";

import type { Services } from "./Kinds.ts";

export { Activity } from "#domain/Activity";
export { ActivityId, AdminId, CustomerId, UserId } from "#domain/Ids";
export { ActorKind } from "#domain/Vocabulary";

/** An activity by its tag. The test of a hook goes to that hook alone. */
type Tagged<Tag extends EventName = EventName> = Extract<Activity, { readonly _tag: Tag }>;

/**
 * An entry of the log. By its `id`, which is the same each time that a plugin
 * is told of it, a plugin knows what it has dealt with already.
 *
 * @since 0.1.0
 */
export interface Heard<Done extends Activity = Tagged> {
  readonly id: ActivityId;
  readonly at: DateTime.Utc;
  readonly activity: Done;
  /** The account that it concerns. */
  readonly customerId: CustomerId | null;
  /** The person whom it concerns, if it is about someone who signs in and not about an account. */
  readonly userId: UserId | null;
  readonly actor: ActorKind;
  /** The administrator or the person who acted, if somebody did. */
  readonly actorId: AdminId | UserId | null;
}

/**
 * What a plugin does when it hears of an activity. An `Unreachable` and a
 * defect are tried again, and what is `Refused` is given up at once.
 *
 * @since 0.1.0
 */
export type Listener<Done extends Activity = Tagged> = (
  heard: Heard<Done>,
) => Effect.Effect<unknown, ModuleError | Refused | Failure, Services>;

/**
 * The activities that a plugin listens for, by their tags.
 *
 * @since 0.1.0
 */
export type Listens = { readonly [Tag in EventName]?: Listener<Tagged<Tag>> };

/**
 * Tells what a plugin listens for of an activity, as wsctl does, and nothing
 * if it does not listen for it.
 *
 * @since 0.1.0
 */
export const tell = <Tag extends EventName>(
  listens: Listens,
  tag: Tag,
  heard: Heard<Tagged<Tag>>,
): Effect.Effect<void, ModuleError | Refused | Failure, Services> =>
  Effect.asVoid(listens[tag]?.(heard) ?? Effect.void);
