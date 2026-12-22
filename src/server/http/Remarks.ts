/**
 * What the comments of the source say of the API: of each call beside its
 * declaration, and of each schema and its fields. So the words are where
 * whoever changes the code sees them, and no browser has to load them.
 */
import { Array, Effect, FileSystem, Option, Path, pipe, Record, String } from "effect";

const domain = new URL("../../domain/", import.meta.url);

/** A comment, or something that can stand behind one: a group, a call, an object, a field, or the fields of another object. */
const sought =
  /\/\*\*(?<comment>(?:(?!\*\/)[^])*)\*\/|HttpApiGroup\.make\("(?<group>\w+)"|HttpApiEndpoint\.(?<method>\w+)\(\s*"(?<call>\w+)",\s*"(?<path>[^"]*)"|^(?:export )?(?<kind>const|class) (?<object>\w+)|^(?<indent> {2}| {4})(?<field>\w+):|\.\.\.(?<spread>\w+)/gmu;

/** What stands between a comment and what it is about. */
const between = /^\s*(?:(?:export )?(?:const \w+ = |class \w+ extends ))?$/u;

/** What a comment says, on one line. */
const saidIn = (comment: string): string => pipe(comment, String.replaceAll(/\s*\n\s*\*?\s*/g, " "), String.trim);

interface Call {
  /** The group that has it. There is none if several have the same call. */
  readonly group: string | null;
  readonly name: string;
  readonly method: string;
  /** Below the path of its group. */
  readonly path: string;
  readonly words: string;
}

interface Remarks {
  readonly calls: ReadonlyArray<Call>;
  readonly groups: Readonly<Record<string, string>>;
  /** By the module and the name of a schema, such as `Mails.MailEntry`. */
  readonly schemas: Readonly<Record<string, string>>;
  /** What is said of its fields, by the same. */
  readonly fields: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

const remarksIn = (module: string, text: string): Remarks => {
  const calls = Array.empty<Call>();
  const groups: Record<string, string> = {};
  const schemas: Record<string, string> = {};
  const fields: Record<string, Readonly<Record<string, string>>> = {};
  const fieldsOf = (object: string) => fields[`${module}.${object}`] ?? {};
  let said = { words: "", end: 0 };
  let head = "";
  let group: string | null = null;
  let within = { object: "", indent: "" };
  for (const { 0: token, groups: parts = {}, index = 0 } of String.matchAll(sought)(text)) {
    const { call, comment, field, indent, kind, method, object, path = "", spread } = parts;
    const words = between.test(String.slice(said.end, index)(text)) ? said.words : "";
    if (comment !== undefined) {
      said = { words: saidIn(comment), end: index + token.length };
      if (index === 0) head = said.words;
    } else if (parts["group"] !== undefined) {
      group = parts["group"];
      // What the file begins with holds for a group that says nothing of itself.
      groups[group] = words === "" ? head : words;
    } else if (call !== undefined && method !== undefined) {
      calls.push({ group, name: call, method, path, words });
    } else if (object !== undefined) {
      within = { object, indent: kind === "class" ? "    " : "  " };
      if (words !== "") schemas[`${module}.${object}`] = words;
    } else if (field !== undefined && indent === within.indent && words !== "") {
      fields[`${module}.${within.object}`] = { ...fieldsOf(within.object), [field]: words };
    } else if (spread !== undefined) {
      fields[`${module}.${within.object}`] = { ...fieldsOf(spread), ...fieldsOf(within.object) };
    }
  }
  return { calls, groups, schemas, fields };
};

/** The files of a directory of the domain, with the names of their modules. */
export const modulesIn = Effect.fnUntraced(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const at = yield* path.fromFileUrl(new URL(directory, domain));
  return Array.map(Array.filter(yield* fs.readDirectory(at), String.endsWith(".ts")), (name) => ({
    module: path.basename(name, ".ts"),
    file: path.join(at, name),
  }));
});

export const remarks = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const modules = [...(yield* modulesIn("./")), ...(yield* modulesIn("api/"))];
  const found = yield* Effect.forEach(
    modules,
    ({ file, module }) => Effect.map(fs.readFileString(file), (text) => remarksIn(module, text)),
    { concurrency: "unbounded" },
  );
  const together = <A>(part: (each: Remarks) => Readonly<Record<string, A>>): Readonly<Record<string, A>> =>
    Record.fromEntries(Array.flatMap(found, (each) => Record.toEntries(part(each))));
  const calls = Array.flatMap(found, (each) => each.calls);
  return {
    groups: together((each) => each.groups),
    schemas: together((each) => each.schemas),
    fields: together((each) => each.fields),
    /** What is said of a call, by its group and what the whole contract says of it. */
    ofCall: (group: string, call: Omit<Call, "group" | "words">): string =>
      pipe(
        Array.findFirst(calls, (one) => one.group === group && one.name === call.name),
        Option.orElse(() =>
          Array.findFirst(
            calls,
            (one) =>
              one.group === null &&
              one.name === call.name &&
              one.method === call.method &&
              String.endsWith(one.path)(call.path),
          ),
        ),
        Option.match({ onNone: () => "", onSome: ({ words }) => words }),
      ),
  };
});
