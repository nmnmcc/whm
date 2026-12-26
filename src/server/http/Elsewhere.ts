/** What panels, registrars and payment processors did not do, as whoever calls the API learns of it. */
import { Effect, Schema, Struct } from "effect";

import { Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";

import * as Limits from "../Limits.ts";
import { ModuleError, refusalOf, ruleOf } from "../modules/ModuleError.ts";
import { own } from "./Account.ts";

const isFromElsewhere = Schema.is(ModuleError);

/** Tells staff what the other system said, so that they can do something about it. */
export const explained = <A, E, R>(effect: Effect.Effect<A, E | ModuleError, R>) =>
  Effect.catchIf(effect, isFromElsewhere, (error) => Effect.fail(refusalOf(error)));

/**
 * Tells customers only whether it is worth trying again. What the other system
 * said is for the staff, and stands in the log.
 */
export const summarized = <A, E, R>(effect: Effect.Effect<A, E | ModuleError, R>) =>
  Effect.catchIf(effect, isFromElsewhere, (error) =>
    Effect.andThen(
      Effect.logWarning("Another system did not do what a customer wanted", Struct.pick(error, ["reason", "detail"])),
      Effect.fail(new Refused({ rule: ruleOf(error) })),
    ),
  );

const wishes = { limit: 60, window: "10 minutes" } as const;

/** The customer who is signed in and wants something of a panel or a registrar, as often as people would want that. */
export const wisher = own((id) => Effect.as(Limits.allow(["elsewhere", id], wishes), id));

/** Changes of many domains at once, each of which asks a registrar up to a hundred times. */
const manyWishes = { limit: 5, window: "10 minutes" } as const;

/** The customer who is signed in and wants something of the registrars of many domains. */
export const manyWisher = own((id) => Effect.as(Limits.allow(["elsewhere many", id], manyWishes), id));

/** Has a panel or a registrar do something for the customer who is signed in. */
export const wished = <A, E, R>(run: (id: CustomerId) => Effect.Effect<A, E | ModuleError, R>) =>
  Effect.flatMap(wisher, (id) => summarized(run(id)));
