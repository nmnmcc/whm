/**
 * The Leitweg-ID, under which public buyers in Germany receive invoices: up to twelve digits for the authority, up to
 * thirty letters and digits for the office within it, and two check digits, joined by hyphens.
 *
 * @see https://www.xoev.de/downloads-2316#LeitwegID
 */
import { Option, Schema, SchemaTransformation, String } from "effect";

import { leavesOne } from "./CheckDigits.ts";
import { expects } from "./Problem.ts";
import { Code } from "./Text.ts";

const shape = /^(\d{2,12})(?:-([0-9A-Z]{1,30}))?-(\d{2})$/u;

/** The check digits are chosen so that the whole number leaves one. */
const isValid = (text: string): boolean =>
  Option.match(String.match(shape)(text), {
    onNone: () => false,
    onSome: ([, coarse = "", fine = "", check = ""]) => leavesOne(`${coarse}${fine}${check}`),
  });

/**
 * A Leitweg-ID, in capitals, as letters may be written in either case.
 *
 * **Example** (One that the specification gives)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Schema } from "effect";
 *
 * import { LeitwegId } from "#domain/LeitwegId";
 *
 * deepStrictEqual(Schema.decodeUnknownSync(LeitwegId)(" 04011000-1234512345-06 "), "04011000-1234512345-06");
 * deepStrictEqual(Schema.is(LeitwegId)("04011000-1234512345-07"), false);
 * ```
 */
export const LeitwegId = Code.pipe(
  Schema.decode(SchemaTransformation.transform<string, string>({ decode: String.toUpperCase, encode: (text) => text })),
)
  .check(Schema.makeFilter(isValid, expects("leitweg_id")))
  .pipe(Schema.brand("LeitwegId"));
export type LeitwegId = typeof LeitwegId.Type;
