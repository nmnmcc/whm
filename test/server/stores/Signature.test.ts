/**
 * The examples that Amazon publishes for signatures of version 4 in headers,
 * "Signature Calculations for the Authorization Header: Transferring Payload
 * in a Single Chunk", with their keys, their day and their bucket.
 */
import { NodeCrypto } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { DateTime, Effect, Redacted } from "effect";

import { emptyPayload, encoded, sign, type Unsigned } from "#server/stores/Signature";

const keys = {
  accessKey: "AKIAIOSFODNN7EXAMPLE",
  secretKey: Redacted.make("wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"),
};
const now = DateTime.makeUnsafe("2013-05-24T00:00:00Z");
const host = "examplebucket.s3.amazonaws.com";

const authorizationOf = (request: Omit<Unsigned, "host">) =>
  Effect.map(sign(keys, "us-east-1", now, { ...request, host }), ({ authorization }) => authorization);

const credential = "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request";

layer(NodeCrypto.layer)("Signatures of requests to object stores", (test) => {
  test.effect("are those of the example that reads ten bytes of an object", () =>
    Effect.gen(function* () {
      const authorization = yield* authorizationOf({
        method: "GET",
        path: "/test.txt",
        query: [],
        headers: { range: "bytes=0-9" },
        payload: emptyPayload,
      });
      assert.strictEqual(
        authorization,
        `${credential},SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41`,
      );
    }),
  );

  test.effect("are those of the example that writes an object whose name needs encoding", () =>
    Effect.gen(function* () {
      const authorization = yield* authorizationOf({
        method: "PUT",
        path: `/${encoded("test$file.text")}`,
        query: [],
        headers: { date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" },
        payload: "44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072",
      });
      assert.strictEqual(
        authorization,
        `${credential},SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class,Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd`,
      );
    }),
  );

  test.effect("are those of the example with a parameter without a value", () =>
    Effect.gen(function* () {
      const authorization = yield* authorizationOf({
        method: "GET",
        path: "/",
        query: [["lifecycle", ""]],
        headers: {},
        payload: emptyPayload,
      });
      assert.strictEqual(
        authorization,
        `${credential},SignedHeaders=host;x-amz-content-sha256;x-amz-date,Signature=fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543`,
      );
    }),
  );

  test.effect("are those of the example that lists objects, whatever the order of the parameters", () =>
    Effect.gen(function* () {
      const authorization = yield* authorizationOf({
        method: "GET",
        path: "/",
        query: [
          ["prefix", "J"],
          ["max-keys", "2"],
        ],
        headers: {},
        payload: emptyPayload,
      });
      assert.strictEqual(
        authorization,
        `${credential},SignedHeaders=host;x-amz-content-sha256;x-amz-date,Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7`,
      );
    }),
  );
});
