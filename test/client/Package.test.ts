/** The package of the client, as somebody uses it who has nothing else of wsctl. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect serves with what this makes.
import { createServer } from "node:http";

import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Layer, Path, Record, Redacted, Schema, String } from "effect";
import { Digest } from "effect/crypto";
import { HttpServer } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { work } from "#components/Proving";
import { Backend } from "#server/http/Backend";
import { operation } from "#server/Operation";
import * as Staff from "#server/Staff";

import packageJson from "../../package.json" with { type: "json" };
import { addAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provideMerge(Layer.mergeAll(World.layer, NodeHttpServer.layerHttpServices)));

const versions = Schema.Record(Schema.String, Schema.String);
const Manifest = Schema.fromJsonString(
  Schema.Struct({ version: Schema.String, dependencies: versions, peerDependencies: versions }),
);

const run = (command: string, args: ReadonlyArray<string>, options: ChildProcess.CommandOptions) =>
  ChildProcessSpawner.ChildProcessSpawner.use((spawner) =>
    spawner.string(ChildProcess.make(command, args, { ...options, extendEnv: true }), { includeStderr: true }),
  );

/** Installs the package in an empty folder as npm would, with nothing beside it but what it says that it needs. */
const installed = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = yield* files.makeTempDirectoryScoped();
  const modules = path.join(folder, "node_modules");
  const own = path.join(modules, "@nmnmcc/wsctl-client");
  const archive = path.join(folder, "client.tgz");
  yield* files.makeDirectory(own, { recursive: true });
  yield* run("pnpm", ["pack", "--out", archive], { cwd: "packages/client" });
  yield* run("tar", ["-xzf", archive, "--strip-components=1", "-C", own], {});
  const manifest = yield* Effect.flatMap(
    files.readFileString(path.join(own, "package.json")),
    Schema.decodeEffect(Manifest),
  );
  const link = (from: string, name: string) =>
    Effect.gen(function* () {
      yield* files.makeDirectory(path.dirname(path.join(modules, name)), { recursive: true });
      yield* files.symlink(yield* files.realPath(path.join(from, name)), path.join(modules, name));
    });
  yield* Effect.forEach(Record.keys({ ...manifest.dependencies, ...manifest.peerDependencies }), (name) =>
    link("packages/client/node_modules", name),
  );
  // What the examples need, and not the package.
  yield* link("node_modules", "@types/node");
  return { folder, manifest };
});

/** The examples in TypeScript that a guide has. */
const examplesIn = (guide: string) =>
  Effect.map(
    FileSystem.FileSystem.use((files) => files.readFileString(guide)),
    (text) => Array.map(Array.fromIterable(String.matchAll(/^```ts\n([^]*?)^```$/gmu)(text)), ([, code = ""]) => code),
  );

layer(services, { timeout: "3 minutes" })("The package of the client", (test) => {
  test.effect("does in an empty folder what its guides say", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const { folder, manifest } = yield* installed;
      assert.strictEqual(manifest.version, packageJson.version);

      const write = (name: string, text: string) => files.writeFileString(`${folder}/${name}`, text);
      const [readme = ""] = yield* examplesIn("packages/client/README.md");
      const [bill = "", solve = ""] = yield* examplesIn("docs/api.md");
      yield* write("package.json", '{ "type": "module" }');
      yield* write(
        "tsconfig.json",
        '{ "compilerOptions": { "module": "nodenext", "target": "esnext", "strict": true, "noEmit": true, "allowImportingTsExtensions": true, "types": ["node"] } }',
      );
      yield* write("readme.ts", readme);
      yield* write("bill.ts", bill);
      yield* write("solve.ts", solve);
      // It compiles only if the types are known.
      yield* write(
        "wrong.ts",
        'import type { Client } from "@nmnmcc/wsctl-client";\n// @ts-expect-error\nexport const wrong = (wsctl: Client.Client) => wsctl.staffSelf.nothing();\n',
      );
      yield* write(
        "ask.ts",
        'import { solve } from "./solve.ts";\nconsole.log(solve({ bits: 16, challenge: "one" }));\n',
      );
      assert.strictEqual(yield* run(`${import.meta.dirname}/../../node_modules/.bin/tsc`, [], { cwd: folder }), "");

      const { key } = yield* operation(
        Staff.addKey(yield* addAdmin("Ada"), { description: "Shop", permissions: ["all"], networks: [], days: null }),
      );
      const server = yield* NodeHttpServer.make(createServer, { host: "127.0.0.1", port: 0 });
      yield* server.serve((yield* Backend).answer);
      const env = { WSCTL_URL: HttpServer.formatAddress(server.address), WSCTL_KEY: Redacted.value(key) };
      assert.strictEqual(yield* run("node", ["readme.ts"], { cwd: folder, env }), "This key belongs to Ada.\n");

      const found = yield* work(yield* Digest.Digest)({ _tag: "Work", bits: 16, challenge: "one" });
      assert.strictEqual(yield* run("node", ["ask.ts"], { cwd: folder }), `${found}\n`);
    }),
  );
});
