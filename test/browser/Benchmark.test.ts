import { NodeHttpClient, NodeServices } from "@effect/platform-node";
/**
 * The records and pages of the benchmark, which runs only when somebody asks for it, so that a change of wsctl cannot
 * leave it behind.
 */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Stream } from "effect";
import { Digest } from "effect/crypto";
import { HttpClient, HttpClientRequest } from "effect/http";
import { ChildProcess } from "effect/process";

import type { Headers, Page } from "../../bench/Side.ts";
import { change, pagesOf, records, signedIn } from "../../bench/wsctl/Wsctl.ts";
import { Installation } from "./installation.ts";

const services = Installation.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(NodeHttpClient.layerNodeHttp, NodeServices.layer, Digest.layerWebCrypto)),
);

/** Runs what `psql` is told, and fails with what it says if it cannot. */
const psql = Effect.fn("psql")(function* (database: string, ...told: ReadonlyArray<string>) {
  const running = yield* ChildProcess.make("psql", [
    "--no-psqlrc",
    "--quiet",
    "--set=ON_ERROR_STOP=1",
    `--dbname=${database}`,
    ...told,
  ]);
  const said = yield* Stream.mkString(Stream.decodeText(running.all));
  assert.strictEqual(yield* running.exitCode, 0, said);
}, Effect.scoped);

layer(services, { timeout: "3 minutes", excludeTestServices: true })("The benchmark", (it) => {
  it.effect("finds its pages among its records", () =>
    Effect.gen(function* () {
      const { url, database } = yield* Installation;
      const client = yield* HttpClient.HttpClient;
      yield* psql(database, `--file=${records}`);
      const read = Effect.fn("read")(function* ({ path, about }: Page, headers: Headers = {}) {
        const response = yield* client.execute(HttpClientRequest.get(`${url}${path}`, { headers }));
        assert.strictEqual(response.status, 200, path);
        assert.include(yield* response.text, about, path);
      });
      // The name under which browser tests install wsctl.
      const pages = pagesOf("Aoi Hosting");
      yield* Effect.forEach([pages.front, pages.signIn, pages.store], (page) => read(page));
      yield* Effect.forEach(Array.make(1, 10_000), (customer) =>
        Effect.gen(function* () {
          const theirs = signedIn.customer(customer);
          yield* read(pages.home(customer), theirs);
          yield* read(pages.invoices(customer), theirs);
          yield* read(pages.invoice(customer), theirs);
          yield* read(pages.customer(customer), signedIn.staff);
          yield* read(pages.customerInApi(customer), signedIn.program);
          yield* psql(database, `--command=${change(customer)}`);
        }),
      );
      yield* read(pages.customers, signedIn.staff);
    }),
  );
});
