/** What programs, and those who write them, are told of the API. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Function, Option, type Predicate, Record, Schema, String, Struct } from "effect";
import { HttpEffect, HttpRouter } from "effect/http";
import { HttpApi } from "effect/http-api";

import { CustomerAccess, needOfCustomer, needOfStaff, StaffAccess } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { openapiPath } from "#domain/api/StaffSide";
import * as Contract from "#server/http/Contract";

import { jsonOf, origin } from "../support/calls.ts";

const Media = Schema.Struct({
  schema: Schema.Record(Schema.String, Schema.Json),
  example: Schema.optionalKey(Schema.Json),
});
const Body = Schema.Struct({ content: Schema.optionalKey(Schema.Record(Schema.String, Media)) });
const Operation = Schema.Struct({
  operationId: Schema.String,
  summary: Schema.String,
  description: Schema.String,
  parameters: Schema.Array(Schema.Struct({ name: Schema.String })),
  requestBody: Schema.optionalKey(Body),
  responses: Schema.Record(Schema.String, Body),
});
type Operation = typeof Operation.Type;
const Document = Schema.Struct({
  tags: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.String })),
  paths: Schema.Record(Schema.String, Schema.Record(Schema.String, Operation)),
  components: Schema.Struct({ schemas: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Json)) }),
});

const described = Effect.flatMap(Contract.contract, Schema.decodeUnknownEffect(Document));

const operationsOf = ({ paths }: typeof Document.Type): ReadonlyArray<Operation> =>
  Array.flatMap(Record.values(paths), Record.values);

const namesOf = (operations: ReadonlyArray<Operation>, isMeant: Predicate.Predicate<Operation>) =>
  Array.map(Array.filter(operations, isMeant), ({ operationId }) => operationId);

/** What a call takes and answers as JSON, if it does well. A file of JSON is none of it. */
const mediaOf = ({ requestBody, responses }: Operation) =>
  Array.filter(
    Array.map(
      [requestBody, ...Array.map(Record.toEntries(responses), ([status, body]) => (status < "300" ? body : undefined))],
      (body) => body?.content?.["application/json"],
    ),
    (media) => media !== undefined && media.schema["format"] !== "binary",
  );

layer(NodeServices.layer)("The description of the API", (it) => {
  it.effect("may be made into a program under any license", () =>
    Effect.gen(function* () {
      const { info } = yield* Effect.flatMap(
        Contract.contract,
        Schema.decodeUnknownEffect(
          Schema.Struct({ info: Schema.Struct({ license: Schema.Struct({ identifier: Schema.String }) }) }),
        ),
      );
      assert.strictEqual(info.license.identifier, "CC0-1.0");
    }),
  );

  it.effect("says of every call what it does, and shows what it takes and answers", () =>
    Effect.gen(function* () {
      const operations = operationsOf(yield* described);
      const known = Array.empty<string>();
      HttpApi.reflect(Api, {
        onGroup: Function.constVoid,
        onEndpoint: ({ endpoint, group }) => void known.push(`${group.identifier}.${endpoint.identifier}`),
      });
      assert.sameMembers(namesOf(operations, Function.constTrue), known);
      assert.deepStrictEqual(
        namesOf(operations, ({ summary }) => summary === ""),
        [],
        "a call has no comment",
      );
      assert.deepStrictEqual(
        namesOf(operations, (operation) => Array.some(mediaOf(operation), (media) => media?.example === undefined)),
        [],
        "Examples.ts has nothing that a call takes",
      );
    }),
  );

  it("says who may make a call that takes somebody who is signed in, as it is closed to everyone otherwise", () => {
    const closed = Array.empty<string>();
    HttpApi.reflect(Api, {
      onGroup: Function.constVoid,
      onEndpoint: ({ endpoint: { identifier, method, middlewares }, group, mergedAnnotations }) => {
        const keys = Array.map(Array.fromIterable(middlewares), Struct.get("key"));
        const isOpen =
          (!Array.contains(keys, StaffAccess.key) || Option.isSome(needOfStaff(method, mergedAnnotations))) &&
          (!Array.contains(keys, CustomerAccess.key) || Option.isSome(needOfCustomer(method, mergedAnnotations)));
        if (!isOpen) closed.push(`${group.identifier}.${identifier}`);
      },
    });
    assert.deepStrictEqual(closed, []);
  });

  it.effect("has the words and the names of the source", () =>
    Effect.gen(function* () {
      const { components, paths, tags } = yield* described;
      const add = paths["/api/staff/customers"]?.["post"];
      assert.strictEqual(add?.summary, "Makes a customer");
      assert.strictEqual(
        add?.description,
        "Makes a customer. The account belongs to the person with the address, and somebody new gets a mail in which they choose a password. Needs the permission `customers.change`.",
      );
      assert.deepStrictEqual(add?.requestBody?.content?.["application/json"]?.schema, {
        $ref: "#/components/schemas/NewCustomer",
      });
      assert.isAbove(Record.size(components.schemas), 150);
      assert.include(components.schemas["NewCustomer"], {
        description:
          "An account that staff make. Whoever has the address owns it, and gets a link to choose a password if they have none.",
      });
      assert.deepStrictEqual(
        Array.filter(tags, ({ description }) => description === ""),
        [],
      );
    }),
  );

  it.effect("says which calls can be sent again with a key, and only what they can answer", () =>
    Effect.gen(function* () {
      const { paths } = yield* described;
      for (const item of Record.values(paths)) {
        for (const [method, { operationId, parameters, requestBody, responses }] of Record.toEntries(item)) {
          const takesKey = Array.some(parameters, ({ name }) => name === "Idempotency-Key");
          assert.strictEqual(takesKey, Record.has(responses, "422"), operationId);
          assert.isTrue(!takesKey || method === "post", operationId);
          assert.isTrue(requestBody !== undefined || !Record.has(responses, "415"), operationId);
        }
      }
    }),
  );

  it.effect("is answered to whoever asks", () =>
    Effect.gen(function* () {
      const handle = HttpEffect.toWebHandler(yield* HttpRouter.toHttpEffect(Contract.layer));
      const context = yield* Effect.context<NodeServices.NodeServices>();
      const answer = yield* Effect.promise(() => handle(new Request(new URL(openapiPath, origin)), context));
      assert.include(yield* jsonOf(answer), { openapi: "3.1.0" });
      assert.isTrue(String.startsWith("application/json")(answer.headers.get("content-type") ?? ""));
    }),
  );
});
