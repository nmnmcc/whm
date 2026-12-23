/** Work on several records at once, of which some may be refused. */
import { Schema } from "effect";

import { Refused, Rule } from "./Errors.ts";

/** Some records of a kind, each once, or none. */
export const few = <S extends Schema.Constraint>(id: S) =>
  Schema.Array(id).check(Schema.isMaxLength(200), Schema.isUnique());

/** At least one record of a kind. */
export const some = <S extends Schema.Constraint>(id: S) => few(id).check(Schema.isMinLength(1));

/** Why one of them was left as it was. */
export const Refusal = Schema.Struct({ rule: Rule, detail: Refused.fields.detail });

/** What was left as it was, and why. All others were done. */
export const Refusals = <S extends Schema.Constraint>(id: S) => Schema.Array(Schema.Struct({ id, ...Refusal.fields }));
