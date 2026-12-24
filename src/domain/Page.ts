/**
 * Lists in parts. A part begins after an entry of the one before, so that
 * nothing is told twice or left out when the list grows meanwhile. Most lists
 * begin with the newest entry. One that people put in order themselves says by
 * what, and then the place where a part begins names that order too.
 */
import { Schema, SchemaTransformation, Struct } from "effect";

/** How many entries a part has. */
export const size = 50;

export const Page = <S extends Schema.Constraint>(entry: S) =>
  Schema.Struct({ entries: Schema.Array(entry), isLast: Schema.Boolean });

export interface Page<A> {
  readonly entries: ReadonlyArray<A>;
  readonly isLast: boolean;
}

/** Makes a part of what a query has found that asked for one entry more than fits. */
export const pageOf = <A>(found: ReadonlyArray<A>, fitting = size): Page<A> => ({
  entries: found.slice(0, fitting),
  isLast: found.length <= fitting,
});

/** What an entry can be put in order by: a text, a number, or its age, which its ID tells. */
export type Trait = keyof typeof written;

/** How that is written of the entry after which a part begins. The database reads it, so it says nothing else. */
const written = {
  text: /^[^\0]{0,200}$/,
  number: /^-?\d{1,60}(\.\d{1,6})?$/,
  age: /^$/,
};

const isWritten = (trait: Trait, value: string) => written[trait].test(value);

/** The ID of an entry, of whatever kind the list is. */
const EntryId = Schema.String.check(Schema.isUUID(7));

/** So many characters of a text decide about its place. */
export const deciding = 100;

/** The order that a list is in, and what its address says once someone presses the head of a column. */
export interface Sorting<By> {
  readonly now: { readonly by: By; readonly isDescending: boolean };
  readonly pressed: (by: By) => string;
}

/** An order as an address has it. */
export const inAddress = <By extends string>({ by, isDescending }: Sorting<By>["now"]): string =>
  `${isDescending ? "-" : ""}${by}`;

/**
 * By what the entries of a list can be put in order. In an address `owed` begins
 * with those who owe least, and `-owed` with those who owe most.
 */
export const ordering = <const Traits extends { readonly [Name in keyof Traits]: Trait }>({
  traits,
  usual,
}: {
  readonly traits: Traits;
  /** The order that nobody has asked for. */
  readonly usual: { readonly by: keyof Traits & string; readonly isDescending: boolean };
}) => {
  const By = Schema.Literals(Struct.keys(traits));
  const Order = Schema.TemplateLiteralParser([Schema.Literals(["", "-"]), By]).pipe(
    Schema.decodeTo(
      Schema.Struct({ by: By, isDescending: Schema.Boolean }),
      SchemaTransformation.transform({
        decode: ([sign, by]) => ({ by, isDescending: sign === "-" }),
        encode: ({ by, isDescending }) => [isDescending ? "-" : "", by] as const,
      }),
    ),
  );
  const Place = Schema.TemplateLiteralParser([Order, "~", Schema.String, "~", EntryId]).pipe(
    Schema.decodeTo(
      Schema.Struct({ order: Schema.toType(Order), value: Schema.String, id: EntryId }).check(
        Schema.makeFilter(({ order, value }) => isWritten(traits[order.by], value), {
          expected: "a place in the list",
        }),
      ),
      SchemaTransformation.transform({
        decode: ([order, , value, , id]) => ({ order, value, id }),
        encode: ({ id, order, value }) => [order, "~", value, "~", id] as const,
      }),
    ),
  );
  type Asked = { readonly order?: typeof Order.Type; readonly before?: typeof Place.Type };
  /** A part goes on in the order in which the list began, whatever is asked for besides. */
  const of = ({ before, order }: Asked): typeof Order.Type => before?.order ?? order ?? usual;
  return {
    traits,
    of,
    /** What the filter of the list has for it. */
    fields: { order: Schema.optionalKey(Order), before: Schema.optionalKey(Place) },
    /** For the heads of the columns. A text begins with A at first, and anything else with the greatest. */
    sorting: (asked: Asked): Sorting<keyof Traits & string> => {
      const now = of(asked);
      return {
        now,
        pressed: (by) => inAddress({ by, isDescending: by === now.by ? !now.isDescending : traits[by] !== "text" }),
      };
    },
    /** A part of the list, with the place after which the next one begins, if there is more. */
    Part: <S extends Schema.Constraint>(entry: S) =>
      Schema.Struct({ entries: Schema.Array(entry), next: Schema.NullOr(Place) }),
  };
};
