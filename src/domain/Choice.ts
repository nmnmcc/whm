/**
 * What was chosen for the configurable options of a product. A value says
 * which option it belongs to; an option that has no choice is switched off.
 */
import { Array, Schema, Struct } from "effect";

import { OptionValueId } from "./Ids.ts";
import { expects } from "./Problem.ts";

export const Choice = Schema.Struct({
  value: OptionValueId,
  quantity: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000 })),
});
export type Choice = typeof Choice.Type;

export const Choices = Schema.Array(Choice).check(
  Schema.isMaxLength(200),
  Schema.makeFilter(
    (choices) => new Set(Array.map(choices, Struct.get("value"))).size === choices.length,
    expects("unique"),
  ),
);
export type Choices = typeof Choices.Type;
