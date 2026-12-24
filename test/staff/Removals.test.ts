/**
 * What is taken away on its own page. An ordinary command has the page ask for it once more before the page goes, and
 * whether the answer still comes depends on the machine. So this looks at what the pages are made of.
 */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Function, HashMap, Option, pipe, Result, String } from "effect";
import { HttpApi } from "effect/http-api";

import { Api } from "#domain/api/Api";

interface Call {
  readonly name: string;
  /** The file that makes it, and whether others can have it from there. */
  readonly origin: string;
  readonly isShared: boolean;
  readonly body: string;
  readonly method: string;
  readonly path: string;
}

/** The calls of the API, by their group and their name in it. */
const calls = HashMap.fromIterable(
  pipe(Array.empty<readonly [string, { readonly method: string; readonly path: string }]>(), (found) => {
    HttpApi.reflect(Api, {
      onGroup: Function.constVoid,
      onEndpoint: ({ endpoint: { identifier, method, path }, group }) =>
        void found.push([`${group.identifier}.${identifier}`, { method, path }]),
    });
    return found;
  }),
);

const definition =
  /(export )?class (\w+) extends UiHttpApi\.(?:Query|Command)Service<\w+>\(\)\("[^"]+", (\{[\s\S]*?\})\) \{/gu;
const groupIn = /\bgroup(?: =|:) "(\w+)"/u;
const endpointIn = /\bendpoint: "(\w+)"/u;
/** A button, a form or an entry of a menu that says where it leads once its thing is gone, and the command of it. */
const lastDeed =
  /(?:More\.doing\(|Action\.make\([^{]*|Form\.about\([^{]*)\{[^{}]*command: (\w+),(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*?backTo\b/gu;
const goesOn = /\bbackTo\b|\bgoneTo\(/u;

/** What is taken back here is that somebody has paid. How to pay is still there, and so is the page. */
const stay = ["WithdrawTransfer"];

/** What says to its page that it was done, and leaves the way on to that. */
const told = ["HandOver"];

const firstOf = (pattern: RegExp, text: string) =>
  Option.flatMap(Option.fromNullOr(pattern.exec(text)), ([, found]) => Option.fromUndefinedOr(found));

const matchesOf = (pattern: RegExp, text: string) => Array.fromIterable(String.matchAll(pattern)(text));

layer(NodeServices.layer)("What takes away the thing that a page is about", (it) => {
  for (const side of ["customer", "staff"]) {
    it.effect(`lets the page of the ${side} go before anything is asked again`, () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const names = Array.filter(yield* fileSystem.readDirectory(`src/${side}`, { recursive: true }), (name) =>
          String.endsWith(".ts")(name),
        );
        const files = yield* Effect.forEach(names, (name) =>
          Effect.map(fileSystem.readFileString(`src/${side}/${name}`), (text) => ({ name, text })),
        );
        const made = Array.flatMap(files, ({ name: origin, text }) =>
          Array.flatMap(matchesOf(definition, text), ([, shared, name = "", body = ""]): ReadonlyArray<Call> => {
            const call = Option.all({
              endpoint: firstOf(endpointIn, body),
              group: Option.orElse(firstOf(groupIn, body), () => firstOf(groupIn, text)),
            }).pipe(Option.flatMap(({ endpoint, group }) => HashMap.get(calls, `${group}.${endpoint}`)));
            return Option.match(call, {
              onNone: () => [],
              onSome: (found) => [{ name, origin, isShared: shared !== undefined, body, ...found }],
            });
          }),
        );
        assert.isNotEmpty(made);
        // A page often has its deeds in files of their own, so it counts what the whole side asks for.
        const asked = Array.filter(made, ({ method }) => method === "GET");
        const wrong = Array.flatMap(files, ({ name: file, text }) => {
          const [others, own] = Array.partition(made, (call) =>
            call.origin === file ? Result.fail(call) : Result.succeed(call),
          );
          // Two files can have commands of one name, and each means its own.
          const used = [
            ...own,
            ...Array.filter(
              others,
              ({ isShared, name }) =>
                isShared &&
                !Array.some(own, (call) => call.name === name) &&
                new RegExp(`\\b${name}\\b`, "u").test(text),
            ),
          ];
          const last = Array.map(matchesOf(lastDeed, text), ([, name]) => name);
          return pipe(
            used,
            Array.filter(({ body, method, name, path }) =>
              String.includes("...removals")(body)
                ? !Array.contains(told, name) && !goesOn.test(text)
                : Array.contains(last, name) ||
                  (method === "DELETE" &&
                    String.includes(":")(path) &&
                    !Array.contains(stay, name) &&
                    Array.some(asked, (question) => question.path === path)),
            ),
            Array.map(({ name }) => `${file}: ${name}`),
          );
        });
        assert.deepStrictEqual(wrong, []);
      }),
    );
  }
});
