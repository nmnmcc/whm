/** What staff are told about why something failed. */
import { Cause, Option, Schema } from "effect";

import { Refused } from "#domain/Errors";
import type { Trouble } from "#domain/Job";

import { ModuleError } from "./modules/ModuleError.ts";

export const troubleOf = (cause: Cause.Cause<unknown>): Trouble => {
  const error = Option.getOrUndefined(Cause.findErrorOption(cause));
  if (Schema.is(Refused)(error)) return { _tag: "Rule", rule: error.rule, detail: error.detail ?? null };
  return Schema.is(ModuleError)(error)
    ? { _tag: "Elsewhere", detail: error.detail }
    : { _tag: "Fault", detail: Cause.pretty(cause) };
};
