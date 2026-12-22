/**
 * Records that are read from something that is not one yet. One part may tell how another one is meant, such as the
 * country of an address and a telephone number, or a part is still missing.
 */
import { Function, Schema, SchemaParser, SchemaTransformation } from "effect";

/**
 * What is written down for a record, by its shape alone. Its rules wait until the record itself is read, or a list that
 * is too short would be all that anybody hears of. In JSON it looks like the record.
 */
const written = <Encoded>(shape: Schema.Codec<Encoded>): Schema.Codec<Encoded> =>
  Schema.declareConstructor<Encoded>()(
    [shape],
    ([held]) => {
      const read = SchemaParser.decodeUnknownEffect(held, { disableChecks: true });
      return (input) => read(input);
    },
    {
      toCodecJson: ([held]) => Schema.link<Encoded>()(Schema.toCodecJson(held), SchemaTransformation.passthrough()),
    },
  );

/**
 * Reads a record from what is gathered for it, which may still lack a part, such as a secret that nobody has typed yet.
 * All that is wrong with it is told at once.
 */
export const gathered = <Held extends Schema.Constraint, S extends Schema.Constraint>(held: Held, record: S) =>
  written<Held["Encoded"]>(Schema.toEncoded(held)).pipe(
    Schema.decodeTo(record, SchemaTransformation.passthrough({ strict: false })),
  );

/** Reads a record once what is written down for it has been completed. */
export const completed = <S extends Schema.Constraint>(record: S, complete: (written: S["Encoded"]) => S["Encoded"]) =>
  written<S["Encoded"]>(Schema.toEncoded(record)).pipe(
    Schema.decodeTo(record, SchemaTransformation.transform({ decode: complete, encode: Function.identity })),
  );
