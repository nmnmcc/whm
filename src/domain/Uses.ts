/** What names a record that can be removed. All of it names the one that takes its place. */
import { Schema } from "effect";

import { Email } from "./Text.ts";

export const Uses = Schema.Struct({
  tickets: Schema.Int,
  /** How many of the tickets are not closed. */
  open: Schema.Int,
  /** The rules for tickets that ask for it or set it. */
  rules: Schema.Int,
  /** What staff have planned with it in tickets, and is still to come. */
  plans: Schema.Int,
  /** The event notifications that ask for it. */
  hooks: Schema.Int,
  /** The saved views that ask for it. */
  views: Schema.Int,
});
export type Uses = typeof Uses.Type;

export const DepartmentUses = Schema.Struct({
  ...Uses.fields,
  /** The settings of the operator that say it is responsible for something. */
  settings: Schema.Int,
  /** How many custom fields its tickets have. */
  fields: Schema.Int,
  /** The addresses whose mail becomes tickets of the department. */
  addresses: Schema.Array(Email),
  /** How many administrators belong to it. */
  staff: Schema.Int,
});
export type DepartmentUses = typeof DepartmentUses.Type;
