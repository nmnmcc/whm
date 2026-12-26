/** Why another system did not do what it was asked to. */
import { Effect, Schema } from "effect";

import { Refused } from "#domain/Errors";
import { FailureCause } from "#domain/Payments";
import { Fingerprint } from "#domain/Servers";

export class ModuleError extends Schema.TaggedError<ModuleError, { readonly brand: unique symbol }>()("ModuleError", {
  /**
   * - `Unreachable`: there was no answer, or one that makes no sense. It may work later.
   * - `Refused`: the system said no, and will say so again.
   * - `Unsupported`: the system has no such function.
   */
  reason: Schema.Literals(["Unreachable", "Refused", "Unsupported"]),
  /** In the words of the other system, without any secret. */
  detail: Schema.String,
  /** Why a payment was declined, for whoever pays, if a payment provider told it. */
  cause: Schema.optionalKey(FailureCause),
  /** The certificate that a server showed in place of the one that staff trust. */
  certificate: Schema.optionalKey(Fingerprint),
}) {}

const rules = {
  Unsupported: "module_unavailable",
  Refused: "module_refused",
  Unreachable: "module_unreachable",
} as const;

/** The rule by which something is refused here that another system did not do. */
export const ruleOf = ({ reason }: ModuleError) => rules[reason];

/** The same for staff, who learn what the other system said, so that they can do something about it. */
export const refusalOf = (error: ModuleError) => new Refused({ rule: ruleOf(error), detail: error.detail });

export const isRefusal = ({ reason }: ModuleError): boolean => reason === "Refused";

export const refused = (detail: string, cause?: FailureCause) =>
  Effect.fail(new ModuleError({ reason: "Refused", detail, ...(cause === undefined ? {} : { cause }) }));
export const unreachable = (detail: string) => Effect.fail(new ModuleError({ reason: "Unreachable", detail }));
export const unsupported = (detail: string) => Effect.fail(new ModuleError({ reason: "Unsupported", detail }));
