/**
 * The column types of the tables. Every column holds a type of the domain, so
 * that a row needs no conversion and a value of another meaning does not
 * compile.
 */
import { type Column, sql } from "drizzle-orm";
import { customType, uuid } from "drizzle-orm/pg-core";
import { DateTime, Option, Schema, type SchemaAST } from "effect";
import { IpNetwork } from "effect/net";

import type { CalendarDate } from "#domain/CalendarDate";
import type { OccasionId } from "#domain/Ids";
import { OwnAmount } from "#domain/OwnAmount";

/** The identity of a record, which the database gives it. */
export const id = <Id extends string>() =>
  uuid()
    .$type<Id>()
    .primaryKey()
    .default(sql`uuidv7()`);

/** What began that of which an entry of a log tells. Entries of all logs that have the same one belong together. */
export const occasion = () => uuid().$type<OccasionId>();

/** A moment in time. */
export const instant = customType<{ data: DateTime.Utc; driverData: Date; jsonData: string }>({
  dataType: () => "timestamptz",
  codec: "timestamptz",
  toDriver: DateTime.toDateUtc,
  fromDriver: DateTime.fromDateUnsafe,
  fromJson: DateTime.makeUnsafe,
});

/** The address of something on the web. */
export const address = customType<{ data: URL; driverData: string; jsonData: string }>({
  dataType: () => "text",
  toDriver: ({ href }) => href,
  fromDriver: (text) => new URL(text),
  fromJson: (text) => new URL(text),
});

/** A day of the calendar. */
export const day = customType<{ data: CalendarDate; driverData: string }>({
  dataType: () => "date",
  codec: "date:string",
});

/** A network of the internet, from one address to all of them. */
export const network = customType<{ data: IpNetwork.IpNetwork; driverData: string }>({
  dataType: () => "cidr",
  codec: "cidr",
  toDriver: IpNetwork.format,
  // oxlint-disable-next-line effecttsgo/schema-sync -- Drizzle maps values synchronously.
  fromDriver: Schema.decodeUnknownSync(Schema.IpNetworkFromString),
});

/** What the values of a column are, by how it reads them. So those of a kind are found wherever they are. */
const kinds = new WeakMap<WeakKey, SchemaAST.AST>();
export const kindOf = ({ mapFromDriverValue }: Column): Option.Option<SchemaAST.AST> =>
  Option.fromNullishOr(kinds.get(mapFromDriverValue));

const readOwn = (amount: number) => OwnAmount.make(amount);
kinds.set(readOwn, OwnAmount.ast);

/** An amount in the default currency. `OwnAmounts.ts` finds it when that is another one. */
export const ownAmount = customType<{ data: OwnAmount; driverData: number }>({
  dataType: () => "bigint",
  codec: "bigint:number",
  fromDriver: readOwn,
});

/** A value of a schema, stored as JSON and checked whenever it is read. */
export const json = <S extends Schema.ConstraintCodec<unknown, unknown>>(schema: S) => {
  const codec = Schema.toCodecJson(schema);
  // oxlint-disable-next-line effecttsgo/schema-sync -- Drizzle maps values synchronously.
  const read = Schema.decodeUnknownSync(codec);
  kinds.set(read, Schema.toType(schema).ast);
  return customType<{ data: S["Type"]; driverData: unknown }>({
    dataType: () => "jsonb",
    codec: "jsonb",
    // oxlint-disable-next-line effecttsgo/schema-sync -- Drizzle maps values synchronously.
    toDriver: Schema.encodeSync(codec),
    fromDriver: read,
  })();
};

/** Bytes, such as a digest or a sealed secret. */
export const bytes = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
  codec: "bytea",
});
