/**
 * XML-RPC, in which a call names a method and gives it values, and the answer
 * is one value or a fault. Values are texts, numbers, switches, lists, which
 * XML-RPC calls arrays, and records, which it calls structs.
 */
import { Array, Effect, Option, Predicate, Record, Schema, String } from "effect";
import type { Xml } from "effect/encoding";

import { element, elementsAt, elementsIn, write } from "./Elements.ts";
import { type ModuleError, refused, unreachable } from "./ModuleError.ts";

/** What a call can give. */
export type Value = string | number | boolean | ReadonlyArray<Value> | { readonly [name: string]: Value };

const isList = (value: Value): value is ReadonlyArray<Value> => Array.isArray(value);

const valueOf = (value: Value): Xml.Element => element("value", typed(value));

const typed = (value: Value): Xml.Element => {
  if (Predicate.isString(value)) return element("string", value);
  if (Predicate.isBoolean(value)) return element("boolean", value ? "1" : "0");
  if (Predicate.isNumber(value)) return element(Number.isInteger(value) ? "int" : "double", `${value}`);
  if (isList(value)) return element("array", element("data", ...Array.map(value, valueOf)));
  return element(
    "struct",
    ...Array.map(Record.toEntries(value), ([name, member]) =>
      element("member", element("name", name), valueOf(member)),
    ),
  );
};

/** A call as a document. What XML cannot hold, such as some control characters, is refused. */
export const call = (method: string, parameters: ReadonlyArray<Value>): Effect.Effect<string, ModuleError> =>
  Effect.catchTag(
    write(
      element(
        "methodCall",
        element("methodName", method),
        element("params", ...Array.map(parameters, (parameter) => element("param", valueOf(parameter)))),
      ),
    ),
    "XmlError",
    () => refused("The request has characters that XML cannot hold."),
  );

const textOf = ({ children }: Xml.Element): string => Array.join(Array.filter(children, Predicate.isString), "");

const named =
  (name: string) =>
  (parent: Xml.Element): ReadonlyArray<Xml.Element> =>
    Array.filter(elementsIn(parent), (child) => child.name === name);

const number = (text: string) => Schema.decodeOption(Schema.FiniteFromString)(String.trim(text));
const whole = (text: string) => Option.filter(number(text), Number.isInteger);
const switches: Readonly<Record<string, boolean>> = { "1": true, "0": false };

/** What a text of each type means. Many servers add `i8` for large numbers and `nil` for nothing. */
const scalars: Readonly<Record<string, (text: string) => Option.Option<Schema.Json>>> = {
  string: Option.some,
  "dateTime.iso8601": Option.some,
  base64: Option.some,
  int: whole,
  i4: whole,
  i8: whole,
  double: number,
  boolean: (text) => Record.get(switches, String.trim(text)),
  nil: () => Option.some(null),
};

/** The content of a `value`. Without a type, it is a text. */
const contentOf = (value: Xml.Element): Option.Option<Schema.Json> => {
  const [content, ...others] = elementsIn(value);
  if (content === undefined) return Option.some(textOf(value));
  if (Array.isReadonlyArrayNonEmpty(others)) return Option.none();
  if (content.name === "array") {
    return Option.all(Array.map(Array.flatMap(named("data")(content), named("value")), contentOf));
  }
  if (content.name === "struct") {
    return Option.map(
      Option.all(
        Array.map(named("member")(content), (member) => {
          const [name, ...names] = named("name")(member);
          const [inner, ...inners] = named("value")(member);
          return name === undefined || inner === undefined || names.length + inners.length > 0
            ? Option.none()
            : Option.map(contentOf(inner), (json) => [textOf(name), json] as const);
        }),
      ),
      Record.fromEntries,
    );
  }
  return Option.flatMap(Record.get(scalars, content.name), (read) => read(textOf(content)));
};

const Fault = Schema.Struct({ faultCode: Schema.Int, faultString: Schema.String });

const nonsense = unreachable("The answer makes no sense.");

/** The value that a method answered with. A fault is a refusal, in the words of the server. */
export const valueIn = Effect.fn("XmlRpc.valueIn")(function* (text: string) {
  const [response] = yield* Effect.catch(elementsAt(["methodResponse"], text), () => nonsense);
  const [part, ...others] = response === undefined ? [] : elementsIn(response);
  if (part === undefined || others.length > 0) return yield* nonsense;
  const [value, ...rest] = Array.flatMap(part.name === "params" ? named("param")(part) : [part], named("value"));
  const content = value === undefined || rest.length > 0 ? Option.none() : contentOf(value);
  if (Option.isNone(content)) return yield* nonsense;
  if (part.name === "params") return content.value;
  if (part.name !== "fault") return yield* nonsense;
  const { faultCode, faultString } = yield* Effect.catch(
    Schema.decodeUnknownEffect(Fault)(content.value),
    () => nonsense,
  );
  return yield* refused(`${faultString} (fault ${faultCode})`);
});
