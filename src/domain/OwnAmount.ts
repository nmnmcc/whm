/**
 * Amounts that the operator sets once for everyone, such as a fee, a limit or a cost. They are in the default currency,
 * and their type says so: none is taken for an amount in the currency of a customer, and all of them are found where
 * they are kept when another currency becomes the default.
 */
import { Array, Equal, Option, Record, Schema, SchemaAST } from "effect";

import { Amount } from "./Amount.ts";
import { isMarked } from "./Marks.ts";
import { convert, type Quoted } from "./Money.ts";

const mark = "wsctl/own amount";

export const OwnAmount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
  .annotate({ [mark]: true })
  .pipe(Schema.brand("OwnAmount"));
export type OwnAmount = typeof OwnAmount.Type;

/** One of something, such as a limit. */
export const PositiveOwnAmount = Schema.Int.check(Schema.isGreaterThan(0))
  .annotate({ [mark]: true })
  .pipe(Schema.brand("OwnAmount"));

/** The amount that it is, for whoever has the default currency beside it. */
export const inDefault = (own: OwnAmount): Amount => Amount.make(own);

/** What it is worth in a currency. */
export const worth = (own: OwnAmount, standard: Quoted, currency: Quoted): Amount =>
  convert(inDefault(own), standard, currency);

/**
 * What says the same in another currency. What is something comes to the smallest coin at least, as otherwise a limit
 * would be none.
 */
export const converting =
  (from: Quoted, to: Quoted) =>
  (own: OwnAmount): OwnAmount =>
    OwnAmount.make(own === 0 ? 0 : Math.max(worth(own, from, to), 1));

/** Whether there is room for one anywhere in what a schema describes. */
export const holds = (ast: SchemaAST.AST, above: ReadonlyArray<SchemaAST.AST> = []): boolean => {
  if (isMarked(ast, mark)) return true;
  // What contains itself has nothing more to say.
  if (Array.some(above, (each) => each === ast)) return false;
  const isIn = (part: SchemaAST.AST) => holds(part, [...above, ast]);
  if (SchemaAST.isSuspend(ast)) return isIn(ast.thunk());
  if (SchemaAST.isUnion(ast)) return Array.some(ast.types, isIn);
  if (SchemaAST.isArrays(ast)) return Array.some([...ast.elements, ...ast.rest], isIn);
  return (
    SchemaAST.isObjects(ast) &&
    Array.some([...ast.propertySignatures, ...ast.indexSignatures], ({ type }) => isIn(type))
  );
};

const isOwn = Schema.is(OwnAmount);
const isList = Schema.is(Schema.Array(Schema.Unknown));
const isRecord = Schema.is(Schema.Record(Schema.String, Schema.Unknown));

const saidIn = (ast: SchemaAST.AST, value: unknown, into: (own: OwnAmount) => OwnAmount): unknown => {
  if (isMarked(ast, mark)) return isOwn(value) ? into(value) : value;
  if (SchemaAST.isSuspend(ast)) return saidIn(ast.thunk(), value, into);
  if (SchemaAST.isUnion(ast)) {
    return Option.match(
      Array.findFirst(ast.types, (type) => Schema.is(Schema.make(type))(value)),
      { onNone: () => value, onSome: (type) => saidIn(type, value, into) },
    );
  }
  if (SchemaAST.isArrays(ast) && isList(value)) {
    const { elements, rest } = ast;
    const next = Array.map(value, (each, index) => {
      const type = elements[index] ?? rest[0];
      return type === undefined ? each : saidIn(type, each, into);
    });
    // In a currency with larger coins, two of several amounts can come to the same.
    return Array.some(rest, (type) => isMarked(type, mark)) ? Array.dedupe(next) : next;
  }
  if (SchemaAST.isObjects(ast) && isRecord(value)) {
    const { indexSignatures, propertySignatures } = ast;
    return Record.map(value, (part, name) =>
      Option.match(
        Option.orElse(
          Array.findFirst(propertySignatures, (signature) => signature.name === name),
          () => Array.head(indexSignatures),
        ),
        { onNone: () => part, onSome: ({ type }) => saidIn(type, part, into) },
      ),
    );
  }
  return value;
};

/** Says all of them that are in a value of a schema in another way. Nothing if the schema has no room for what comes out. */
export const inAnother = <S extends Schema.Top>(schema: S) => {
  const type = Schema.toType(schema);
  const read = Schema.decodeUnknownOption(type);
  return (value: S["Type"], into: (own: OwnAmount) => OwnAmount): Option.Option<S["Type"]> =>
    read(saidIn(type.ast, value, into));
};

/** Whether there is any in a value of a schema. */
export const hasOwn = <S extends Schema.Top>(schema: S, value: S["Type"]): boolean =>
  !Equal.equals(
    saidIn(Schema.toType(schema).ast, value, (own) => OwnAmount.make(own + 1)),
    value,
  );
