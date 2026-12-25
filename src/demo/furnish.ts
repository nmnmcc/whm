/** Fills a fresh installation, whose database `WSCTL_DATABASE_URL` names, with the sample: `node src/demo/furnish.ts <its address>`. */
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect, Layer, Schema, Stdio } from "effect";
import { Digest } from "effect/crypto";
import { FetchHttpClient } from "effect/http";

import * as Postgres from "#server/database/Postgres";

import { puzzle } from "./Bank.ts";
import { open, signIn } from "./Browser.ts";
import { furnish, staffEmail } from "./Sample.ts";

Effect.gen(function* () {
  const { args } = yield* Stdio.Stdio;
  const [address] = yield* Schema.decodeUnknownEffect(Schema.Tuple([Schema.String]))(yield* args);
  yield* furnish(address);
  const office = yield* open(address);
  yield* signIn(office, "staff", staffEmail);
  yield* puzzle(office);
}).pipe(
  Effect.provide(
    Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer, Digest.layerWebCrypto, Postgres.layerClient),
  ),
  NodeRuntime.runMain,
);
