/**
 * Everything that is kept about a customer, as one file in parts that staff
 * choose, such as for a customer who asks what is known about them.
 */
import { Array, Schema, String } from "effect";

import { expects } from "./Problem.ts";

export const DataPart = Schema.Literals([
  "profile",
  "orders",
  "services",
  "domains",
  "billing",
  "support",
  "projects",
  "mails",
  "activity",
]);
export type DataPart = typeof DataPart.Type;

const isPart = Schema.is(DataPart);

/** Parts as an address writes them: their names between commas, each once. */
const PartList = Schema.String.check(
  Schema.makeFilter((text) => {
    const names = text === "" ? [] : String.split(text, ",");
    return Array.every(names, isPart) && new Set(names).size === names.length;
  }, expects("data_parts")),
);

/** Which parts are wanted. Without any named, all are. */
export const DataQuery = Schema.Struct({ parts: Schema.optional(PartList) });
export type DataQuery = typeof DataQuery.Type;

export const partsOf = ({ parts }: DataQuery): ReadonlyArray<DataPart> =>
  parts === undefined ? DataPart.literals : Array.filter(String.split(parts, ","), isPart);
