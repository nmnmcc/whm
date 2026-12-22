/** Lists that people put in order themselves, read part by part. */
import { type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, Option, Struct } from "effect";

import { deciding, size, type Trait } from "#domain/Page";

import { folded } from "./Search.ts";

interface Order<Traits> {
  readonly by: Extract<keyof Traits, string>;
  readonly isDescending: boolean;
}

interface Place<Traits> {
  readonly order: Order<Traits>;
  readonly value: string;
  readonly id: string;
}

/**
 * Reads the part of a list that someone asks for, in their order. The place
 * of an entry is what it is put in order by, and then its ID, so that those
 * that are alike have an order too and a part never begins twice at the same.
 */
export const ordered = <Traits extends Readonly<Record<string, Trait>>, Asked>(
  ordering: { readonly traits: Traits; readonly of: (asked: Asked) => Order<Traits> },
  asked: Asked & { readonly before?: Place<Traits> },
  id: SQLWrapper,
  /** What an entry is put in order by, which is never null. For its age the ID is enough. */
  by: { readonly [Name in keyof Traits]: Traits[Name] extends "age" ? null : SQLWrapper },
) => {
  const { before } = asked;
  const order = ordering.of(asked);
  const value = by[order.by];
  // Texts as people look them up: without regard to capitals and accents.
  const shown: SQL | null =
    value === null
      ? null
      : ordering.traits[order.by] === "text"
        ? sql`left(${folded(value)}, ${sql.raw(`${deciding}`)})`
        : sql`round((${value})::numeric, 6)`;
  const type = ordering.traits[order.by] === "text" ? sql`text` : sql`numeric`;
  const further = order.isDescending ? sql`<` : sql`>`;
  const direction = order.isDescending ? sql`desc` : sql`asc`;
  return {
    /** What the entries of the part come after. */
    where:
      before === undefined
        ? undefined
        : shown === null
          ? sql`${id} ${further} ${before.id}::uuid`
          : sql`(${shown}, ${id}) ${further} (${before.value}::${type}, ${before.id}::uuid)`,
    orderBy: [...(shown === null ? [] : [sql`${shown} ${direction}`]), sql`${id} ${direction}`],
    /** What has to be read of each entry besides, as `place`. */
    place: shown === null ? sql<string>`''` : sql<string>`(${shown})::text`,
    /** Makes the part of what was found, which is one entry more than fits if there is more. */
    partOf: <A extends { readonly id: string; readonly place: string }>(found: ReadonlyArray<A>) => {
      const entries = Array.take(found, size);
      return {
        entries: Array.map(entries, Struct.omit(["place"])),
        next:
          found.length > size
            ? Option.getOrNull(Option.map(Array.last(entries), (last) => ({ order, value: last.place, id: last.id })))
            : null,
      };
    },
  };
};
