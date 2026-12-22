/**
 * With which rules each call can be refused, as the source has it: those that
 * are named in what answers the call or in anything that it uses, and those
 * that the database enforces on what is written there. Nobody keeps a list of
 * them. It can have one too many, as it is not known here which way a call
 * takes through the source.
 */
import { Array, Effect, FileSystem, Option, Path, pipe, Predicate, Record, Schema, String } from "effect";
import { parseSync } from "vite";

import { Rule } from "#domain/Errors";

import { storedRules, type Write, written } from "./StoredRules.ts";

const server = new URL("../server/", import.meta.url);

const isRule = Schema.is(Rule);
const isVerb = Schema.is(Schema.Literals(["insert", "update", "delete"]));

interface Node {
  readonly type: string;
  readonly [part: string]: unknown;
}

const isNode = (value: unknown): value is Node =>
  Predicate.hasProperty(value, "type") && Predicate.isString(value.type);

/** What a name or a text says. */
const said = (node: unknown): string => {
  const text = isNode(node) ? (node["name"] ?? node["value"]) : undefined;
  return Predicate.isString(text) ? text : "";
};

/** The nodes of a list, such as the arguments of a call. */
const nodesOf = (value: unknown): ReadonlyArray<Node> => (Array.isArray(value) ? Array.filter(value, isNode) : []);

/** What is below a node, without what only names a part of something else. */
const below = (node: Node): ReadonlyArray<unknown> => {
  if (node["computed"] === true) return Record.values(node);
  if (node.type === "MemberExpression") return [node["object"]];
  return node.type === "Property" ? [node["value"]] : Record.values(node);
};

/** All nodes of a part of the source. Types say nothing of what a program does. */
const nodesIn = (value: unknown): ReadonlyArray<Node> => {
  if (Array.isArray(value)) return Array.flatMap(value, nodesIn);
  return isNode(value) && !/^TS(?!As|Satisfies)/u.test(value.type)
    ? [value, ...Array.flatMap(below(value), nodesIn)]
    : [];
};

/** Something of a module, or all of it as `*`. */
interface Place {
  readonly module: string;
  readonly name: string;
}

/** What a part of the source does and uses. */
interface Use {
  readonly rules: ReadonlyArray<Rule>;
  readonly writes: ReadonlyArray<Write>;
  readonly uses: ReadonlyArray<Place>;
}

interface Module {
  readonly declared: ReadonlyMap<string, { readonly node: unknown; readonly use: Use }>;
  readonly imports: ReadonlyMap<string, Place>;
  readonly body: unknown;
}

/** A call of a method, such as `tx.insert(users)`, with what it is called on. */
const methodOf = (node: Node | undefined) => {
  const callee = node?.type === "CallExpression" ? node["callee"] : undefined;
  return isNode(callee) && callee.type === "MemberExpression"
    ? { on: callee["object"], method: said(callee["property"]), given: nodesOf(node?.["arguments"]) }
    : undefined;
};

/** What an update sets, if the source names it there. */
const fieldsOf = (given: unknown): ReadonlyArray<string> | null => {
  if (!isNode(given) || given.type !== "ObjectExpression") return null;
  const properties = nodesOf(given["properties"]);
  return Array.every(properties, ({ type }) => type === "Property")
    ? Array.map(properties, ({ key }) => said(key))
    : null;
};

/** What a node names of another module, or of its own. */
const placeOf = (node: Node, module: string, imports: ReadonlyMap<string, Place>): Option.Option<Place> => {
  if (node.type === "Identifier") return Option.some(imports.get(said(node)) ?? { module, name: said(node) });
  const whole = node.type === "MemberExpression" ? imports.get(said(node["object"])) : undefined;
  return whole?.name === "*" ? Option.some({ module: whole.module, name: said(node["property"]) }) : Option.none();
};

const useOf = (value: unknown, module: string, imports: ReadonlyMap<string, Place>): Use => {
  const nodes = nodesIn(value);
  /** What is written, by the call that names the table. */
  const contents = Array.flatMap(nodes, (node) => {
    const { given = [], method, on } = methodOf(node) ?? {};
    return method === "set" || method === "values" ? [{ on, fields: fieldsOf(given[0]) }] : [];
  });
  return {
    rules: Array.filter(
      Array.map(nodes, (node) => (node.type === "Literal" ? node["value"] : undefined)),
      isRule,
    ),
    writes: Array.getSomes(
      Array.flatMap(nodes, (node) => {
        const { given = [], method } = methodOf(node) ?? {};
        if (!isVerb(method)) return [];
        const [table] = given;
        const content = Array.findFirst(contents, ({ on }) => on === node);
        return [
          Option.flatMap(table === undefined ? Option.none() : placeOf(table, module, imports), ({ name }) =>
            written(method, name, Option.match(content, { onNone: () => null, onSome: ({ fields }) => fields })),
          ),
        ];
      }),
    ),
    uses: Array.getSomes(Array.map(nodes, (node) => placeOf(node, module, imports))),
  };
};

/** The file that an import leads to, if it is one of the server. */
const importedFrom = (path: Path.Path, file: string, from: string): string =>
  String.startsWith(".")(from) ? path.join(path.dirname(file), from) : `${String.replace("#server/", "")(from)}.ts`;

const read = (path: Path.Path, file: string, text: string): Module => {
  const { program } = parseSync(file, text);
  const statements = Array.filter(program.body, isNode);
  const imports = new Map(
    Array.flatMap(statements, (statement): ReadonlyArray<readonly [string, Place]> =>
      statement.type === "ImportDeclaration"
        ? Array.map(nodesOf(statement["specifiers"]), ({ imported, local, type }) => {
            const module = importedFrom(path, file, said(statement["source"]));
            const name = type === "ImportNamespaceSpecifier" ? "*" : said(imported);
            return [said(local), { module, name }];
          })
        : [],
    ),
  );
  const declared = new Map(
    Array.flatMap(statements, (statement) => {
      const declaration = isNode(statement["declaration"]) ? statement["declaration"] : statement;
      const parts: ReadonlyArray<readonly [string, unknown]> =
        declaration.type === "VariableDeclaration"
          ? Array.flatMap(nodesOf(declaration["declarations"]), ({ id, init }) =>
              Array.map(
                Array.filter(nodesIn(id), ({ type }) => type === "Identifier"),
                (name): readonly [string, unknown] => [said(name), init],
              ),
            )
          : declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration"
            ? [[said(declaration["id"]), [declaration["superClass"], declaration["body"]]]]
            : [];
      return Array.map(parts, ([name, node]) => [name, { node, use: useOf(node, file, imports) }] as const);
    }),
  );
  return { imports, declared, body: program.body };
};

/** The parts of an object, with those of others that are spread in it. */
const partsOf = (
  modules: ReadonlyMap<string, Module>,
  object: Node,
  file: string,
  imports: ReadonlyMap<string, Place>,
): ReadonlyArray<{ readonly name: string; readonly use: Use }> =>
  Array.flatMap(nodesOf(object["properties"]), (part) => {
    if (part.type === "Property") return [{ name: said(part["key"]), use: useOf(part["value"], file, imports) }];
    return pipe(
      Array.head(Array.getSomes(Array.map(nodesIn(part["argument"]), (node) => placeOf(node, file, imports)))),
      Option.flatMap(({ module, name }) =>
        Option.gen(function* () {
          const holder = yield* Option.fromUndefinedOr(modules.get(module));
          const { node } = yield* Option.fromUndefinedOr(holder.declared.get(name));
          const spread = yield* Array.findFirst(nodesIn(node), ({ type }) => type === "ObjectExpression");
          return partsOf(modules, spread, module, holder.imports);
        }),
      ),
      Option.getOrElse(() => []),
    );
  });

/** What answers each call of a group, by the names of the calls. */
const handlersIn = (modules: ReadonlyMap<string, Module>, file: string, { body, imports }: Module) =>
  Array.flatMap(nodesIn(body), (node) => {
    const group = methodOf(node);
    if (group?.method !== "group" || said(group.on) !== "HttpApiBuilder") return [];
    const [, name, answers] = group.given;
    return Array.flatMap(nodesIn(answers), (inner) => {
      const { given = [], method } = methodOf(inner) ?? {};
      if (method === "handle" || method === "handleRaw") {
        return [{ call: `${said(name)}.${said(given[0])}`, use: useOf(given[1], file, imports) }];
      }
      const [all] = given;
      if (method !== "handleAll" || all === undefined) return [];
      return Array.map(partsOf(modules, all, file, imports), ({ use, name: call }) => ({
        call: `${said(name)}.${call}`,
        use,
      }));
    });
  });

/** What only passes on what the database has said, which `storedRules` tells better. */
const passing = "database/Database.ts";

/** Tells the rules that a call can be refused with, by its group and its name. */
export const rules = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const at = yield* path.fromFileUrl(server);
  const files = Array.filter(yield* fs.readDirectory(at, { recursive: true }), String.endsWith(".ts"));
  const modules = new Map(
    yield* Effect.forEach(files, (file) =>
      Effect.map(fs.readFileString(path.join(at, file)), (text) => [file, read(path, file, text)] as const),
    ),
  );
  const ofWrites = yield* storedRules;
  const usesOf = new Map(
    Array.flatMap(Array.fromIterable(modules), ([file, module]) =>
      Array.map(handlersIn(modules, file, module), ({ call, use }) => [call, use] as const),
    ),
  );
  return (call: string): ReadonlyArray<Rule> => {
    const seen = new Set<string>();
    const all = Array.empty<Use>();
    const follow = (use: Use): void => {
      all.push(use);
      for (const { module, name } of use.uses) {
        const place = `${module} ${name}`;
        const next = module === passing || seen.has(place) ? undefined : modules.get(module)?.declared.get(name);
        seen.add(place);
        if (next !== undefined) follow(next.use);
      }
    };
    const answer = usesOf.get(call);
    if (answer !== undefined) follow(answer);
    return Array.dedupe([
      ...Array.flatMap(all, (use) => use.rules),
      ...ofWrites(Array.flatMap(all, (use) => use.writes)),
    ]);
  };
});
