/**
 * How something looks to a program that sends or gets it: the type of its JSON
 * as TypeScript writes it, with what the checks of its schema expect beside it.
 */
import { Array, Option, pipe, Predicate, Record, Schema, SchemaRepresentation, String } from "effect";

type Representation = SchemaRepresentation.Representation;

const widest = 96;

/** What goes without saying, and what only a program would say. */
const untold = /^a finite number|^well-formed|^a string matching/;

const expected = ({ checks }: { readonly checks: ReadonlyArray<SchemaRepresentation.Check> }): ReadonlyArray<string> =>
  pipe(
    Array.map(checks, ({ annotations }) => annotations?.["expected"]),
    Array.filter(Predicate.isString),
    Array.filter((words) => !untold.test(words)),
    Array.map(String.replace(/^a value (?:with a )?/, "")),
  );

/** What is expected of a value as a whole, in words. What is expected of its properties stands beside them. */
const expectations = (self: Representation): ReadonlyArray<string> => {
  switch (self._tag) {
    case "Reference":
    case "Suspend":
      return [];
    case "Union":
      return Array.dedupe([...expected(self), ...Array.flatMap(self.types, expectations)]);
    case "Arrays":
      return Array.dedupe([...expected(self), ...Array.flatMap(self.rest, expectations)]);
    default:
      return expected(self);
  }
};

const isLong = (text: string): boolean => text.length > widest || String.includes("\n")(text);

const indented = String.replaceAll("\n", "\n  ");

/** A choice stays on its line if that is short, or if there is a single long one, such as something or nothing. */
const listed = (types: ReadonlyArray<string>): string => {
  const line = Array.join(types, " | ");
  return isLong(line) && Array.filter(types, isLong).length !== 1
    ? Array.join(
        Array.map(types, (type) => `\n  | ${indented(type)}`),
        "",
      )
    : line;
};

const property = ({ isOptional, name, type }: SchemaRepresentation.PropertySignature): string => {
  const written = write(type);
  const line = `${globalThis.String(name)}${isOptional ? "?" : ""}:${String.startsWith("\n")(written) ? "" : " "}${written};`;
  const notes = Array.join(expectations(type), "; ");
  return notes === "" ? line : isLong(written) ? `// ${notes}\n${line}` : `${line} // ${notes}`;
};

const write = (self: Representation): string => {
  switch (self._tag) {
    case "String":
      return "string";
    case "Number":
      return "number";
    case "Boolean":
      return "boolean";
    case "Null":
      return "null";
    case "Void":
    case "Undefined":
      return "undefined";
    case "Literal":
      return Predicate.isString(self.literal) ? `"${self.literal}"` : `${self.literal}`;
    case "Reference":
      return self.$ref;
    case "Suspend":
      return write(self.thunk);
    case "Union":
      return listed(Array.map(self.types, write));
    case "Arrays": {
      const all = [
        ...Array.map(self.elements, ({ isOptional, type }) => `${write(type)}${isOptional ? "?" : ""}`),
        ...Array.map(self.rest, (type) => `...Array<${write(type)}>`),
      ];
      const [rest] = self.rest;
      return self.elements.length === 0 && rest !== undefined ? `Array<${write(rest)}>` : `[${Array.join(all, ", ")}]`;
    }
    case "Objects": {
      const lines = [
        ...Array.map(self.propertySignatures, property),
        ...Array.map(self.indexSignatures, ({ parameter, type }) => `[name: ${write(parameter)}]: ${write(type)};`),
      ];
      return lines.length === 0
        ? "{}"
        : `{${Array.join(
            Array.map(lines, (line) => `\n  ${indented(line)}`),
            "",
          )}\n}`;
    }
    // JSON has no other values, and schemas that hold some have a form for them in it.
    default:
      return "unknown";
  }
};

/** The type of the JSON that stands for a schema. Nothing if it has none. */
export const of = (schema: Schema.Constraint): Option.Option<string> => {
  const { references, representation } = SchemaRepresentation.toRepresentation(Schema.toCodecJson(schema).ast, {
    // Everything is written where it is, except what contains itself.
    referencePolicy: () => undefined,
  });
  return pipe(
    representation,
    Option.liftPredicate(({ _tag }) => _tag !== "Void"),
    Option.map((root) =>
      Array.join(
        [write(root), ...Array.map(Record.toEntries(references), ([name, type]) => `type ${name} = ${write(type)};`)],
        "\n\n",
      ),
    ),
  );
};
