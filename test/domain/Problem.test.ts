import { assert, describe, it } from "@effect/vitest";
import { Array, HashSet, Option, pipe, Redacted, Result, Schema, type SchemaAST, String, Struct } from "effect";
import { HttpApi } from "effect/http-api";

import { Registration } from "#domain/Accounts";
import { Whereabouts } from "#domain/Address";
import { Api } from "#domain/api/Api";
import * as Problem from "#domain/Problem";

const partsOf = (ast: SchemaAST.AST): ReadonlyArray<SchemaAST.AST> => {
  switch (ast._tag) {
    case "Arrays":
      return [...ast.elements, ...ast.rest];
    case "Objects":
      return [
        ...Array.map(ast.propertySignatures, Struct.get("type")),
        ...Array.flatMap(ast.indexSignatures, ({ parameter, type }) => [parameter, type]),
      ];
    case "Union":
      return ast.types;
    case "Declaration":
      return ast.typeParameters;
    case "Suspend":
      return [ast.thunk()];
    default:
      return [];
  }
};

const filtersOf = (check: SchemaAST.Check<unknown>): ReadonlyArray<SchemaAST.Filter<unknown>> =>
  check._tag === "Filter" ? [check] : Array.flatMap(check.checks, filtersOf);

/** Every check in a schema, with the path to it. */
const checksIn = (
  ast: SchemaAST.AST,
  path: string,
  above: HashSet.HashSet<SchemaAST.AST> = HashSet.empty(),
): ReadonlyArray<{ readonly path: string; readonly check: SchemaAST.Filter<unknown> }> =>
  HashSet.has(above, ast)
    ? []
    : [
        ...pipe(
          ast.checks ?? [],
          Array.flatMap(filtersOf),
          Array.map((check) => ({ path, check })),
        ),
        ...Array.flatMap(partsOf(ast), (part) => checksIn(part, path, HashSet.add(above, ast))),
        ...Array.flatMap(ast.encoding ?? [], ({ to }) => checksIn(to, path, HashSet.add(above, ast))),
      ];

/** Records are chosen from a list, and nobody types their IDs. */
const isIdentity = ({ annotations }: SchemaAST.Filter<unknown>): boolean =>
  annotations?.representation?.id === "effect/schema/isUUID";

describe("Problem", () => {
  it("has a name for everything that the API can refuse of what someone fills in", () => {
    const checks: Array<{ readonly path: string; readonly check: SchemaAST.Filter<unknown> }> = [];
    HttpApi.reflect(Api, {
      onGroup: () => undefined,
      onEndpoint: ({ endpoint, group }) => {
        for (const { schemas } of endpoint.payload.values()) {
          for (const { ast } of schemas) checks.push(...checksIn(ast, `${group.identifier}.${endpoint.identifier}`));
        }
      },
    });
    assert.isNotEmpty(checks);
    assert.deepStrictEqual(
      pipe(
        checks,
        Array.filter(({ check }) => !isIdentity(check) && Option.isNone(Problem.ofCheck(check))),
        Array.map(({ check, path }) => `${path}: ${check.annotations?.expected}`),
        Array.dedupe,
      ),
      [],
    );
  });

  it("names what is wrong with each part of a form", () => {
    const decoded = Schema.decodeResult(Registration, { errors: "all", reportInput: true })({
      name: "",
      company: "a\nb",
      address: { country: "DE", area: "", locality: "", district: "", postcode: "", sortingCode: "", lines: [""] },
      phone: "123",
      taxId: String.repeat(200)("x"),
      language: "en",
      timeZone: "Mars/Olympus",
      marketing: "none",
      key: { password: Redacted.make("short") },
      currency: "EUR",
    });
    assert.deepStrictEqual(
      pipe(
        Result.getFailure(decoded),
        Option.map(({ issue }) => Problem.ofIssue(issue)),
      ),
      Option.some(
        new Map<string, Problem.Problem>([
          ["name", { _tag: "Missing" }],
          ["company", { _tag: "Misshapen", shape: "single_line" }],
          ["address.lines.0", { _tag: "Missing" }],
          ["phone", { _tag: "Misshapen", shape: "phone" }],
          ["taxId", { _tag: "TooLong", most: 100 }],
          ["timeZone", { _tag: "Misshapen", shape: "zone" }],
          ["key.password", { _tag: "TooShort", least: 12 }],
        ]),
      ),
    );
  });

  it("takes a country for where somebody is, and tells what an address lacks that was begun", () => {
    const decode = Schema.decodeUnknownResult(Whereabouts, { errors: "all", reportInput: true });
    const begun = { country: "DE", area: "", locality: "", district: "", postcode: "", sortingCode: "" };
    const wrongWith = (where: unknown) =>
      pipe(
        Result.getFailure(decode(where)),
        Option.map(({ issue }) => Array.fromIterable(Problem.ofIssue(issue))),
      );
    assert.deepStrictEqual(wrongWith({ country: "DE", area: "" }), Option.none());
    assert.deepStrictEqual(wrongWith({ ...begun, lines: ["Weg 1"] }), Option.none());
    assert.deepStrictEqual(wrongWith({ country: "", area: "" }), Option.some([["country", { _tag: "Missing" }]]));
    assert.deepStrictEqual(wrongWith({ ...begun, lines: [""] }), Option.some([["lines.0", { _tag: "Missing" }]]));
  });

  it("tells a number that is missing from one that cannot be read", () => {
    const Numbers = Schema.Struct({ blank: Schema.Int, odd: Schema.Int, part: Schema.Int, unset: Schema.Int });
    const decoded = Schema.decodeUnknownResult(Numbers, { errors: "all", reportInput: true })({
      blank: Problem.noNumber,
      odd: Problem.unreadableNumber,
      part: 1.5,
      unset: null,
    });
    assert.deepStrictEqual(
      pipe(
        Result.getFailure(decoded),
        Option.map(({ issue }) => Problem.ofIssue(issue)),
      ),
      Option.some(
        new Map<string, Problem.Problem>([
          ["blank", { _tag: "Missing" }],
          ["odd", { _tag: "NotNumber" }],
          ["part", { _tag: "NotWhole" }],
          ["unset", { _tag: "Missing" }],
        ]),
      ),
    );
  });
  it("is told at the field that has to fit another one", () => {
    const Stay = Schema.Struct({ from: Schema.Int, to: Schema.Int }).check(
      Problem.fitting("to", "end_after_start", ({ from, to }) => to >= from),
    );
    const decoded = Schema.decodeResult(Schema.Struct({ stay: Stay }), { errors: "all", reportInput: true })({
      stay: { from: 2, to: 1 },
    });
    assert.deepStrictEqual(
      pipe(
        Result.getFailure(decoded),
        Option.map(({ issue }) => Problem.ofIssue(issue)),
      ),
      Option.some(new Map<string, Problem.Problem>([["stay.to", { _tag: "Misshapen", shape: "end_after_start" }]])),
    );
  });
});
