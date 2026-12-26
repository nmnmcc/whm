import { assert, layer } from "@effect/vitest";
import { type Answer, encode, type Packet, streamEncode } from "dns-packet";
import { Array, DateTime, Effect, Stream } from "effect";

import { HostName } from "#domain/Text";
import * as DnsKeys from "#server/modules/DnsKeys";

import * as World from "../../support/world.ts";

/** The key with which the root signs since 2018, and what is published of it. */
const root = {
  flags: 257,
  algorithm: 8,
  key: Buffer.from(
    "AwEAAaz/tAm8yTn4Mfeh5eyI96WSVexTBAvkMgJzkKTOiW1vkIbzxeF3+/4RgWOq7HrxRixHlFlExOLAJr5emLvN7SWXgnLh4+B5xQlNVz8Og8kvArMtNROxVQuCaSnIDdD5LKyWbRd2n9WGe2R8PzgCmr3EgVLrjyBxWezF0jLHwVN8efS3rCj/EWgvIWgb9tarpVUDK/b58Da+sqqls3eNbuv7pr+eoZG+SrDK6nWeL3c6H5Apxz7LjVc1uTIdsIXxuOLYA4/ilBmSVIzuDWfdRUfhHdY6+cn8HFRm+2hM8AnXGXws9555KrUB5qihylGa8subX2Nn6UwNR1AkUTV74bU=",
    "base64",
  ),
};

/** The key and the digest in the example of RFC 4509. */
const written = {
  flags: 256,
  algorithm: 5,
  key: Buffer.from(
    "AQOeiiR0GOMYkDshWoSKz9XzfwJr1AYtsmx3TGkJaNXVbfi/2pHm822aJ5iI9BMzNXxeYCmZDRD99WYwYqUSdjMmmAphXdvxegXd/M5+X7OrzKBaMbCVdFLUUh6DhweJBjEVv5f2wwjM9XzcnOf+EPbtG9DMBmADjFDc2w/rljwvFw==",
    "base64",
  ),
};

const name = HostName.make("example.com");
const second = (time: string) => Math.floor(DateTime.toEpochMillis(DateTime.makeUnsafe(time)) / 1000);

const signature = (values: {
  readonly keyTag: number;
  readonly algorithm: number;
  readonly until: string;
}): Answer => ({
  type: "RRSIG",
  name,
  ttl: 60,
  data: {
    typeCovered: "DNSKEY",
    algorithm: values.algorithm,
    labels: 2,
    originalTTL: 60,
    expiration: second(values.until),
    inception: second("2020-01-01T00:00:00Z"),
    keyTag: values.keyTag,
    signersName: name,
    signature: Buffer.from("signed"),
  },
});
const keyed = (data: typeof root): Answer => ({ type: "DNSKEY", name, ttl: 60, data });

const saying = (...answers: ReadonlyArray<Answer>) =>
  ({ type: "response", questions: [{ type: "DNSKEY", name }], answers: [...answers] }) satisfies Packet;
const answer = (...answers: ReadonlyArray<Answer>) => encode(saying(...answers));

const tagsIn = (message: Uint8Array) =>
  Effect.map(
    DnsKeys.keysIn(name, message),
    Array.map(({ keyTag }) => keyTag),
  );

layer(World.layer)("The keys of a domain", (test) => {
  test.effect("have the number and the digest that registries know them by", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* DnsKeys.known(HostName.make("dskey.example.com"), written), {
        keyTag: 60_485,
        algorithm: 5,
        digestType: 2,
        digest: "D4B7D520E7BB5F0F67674A0CCEB1E3E0614B93C4F9E99B8383F6A1E4469DA50A",
      });
    }),
  );

  test.effect("count as long as the name server signs with them", () =>
    Effect.gen(function* () {
      const [tag] = yield* tagsIn(
        answer(keyed(root), signature({ keyTag: 20_326, algorithm: 8, until: "2036-01-01T00:00:00Z" })),
      );
      assert.strictEqual(tag, 20_326);
      const none = [
        // Nothing is signed, or with another key, or only until long ago.
        answer(keyed(root)),
        answer(keyed(root), signature({ keyTag: 20_327, algorithm: 8, until: "2036-01-01T00:00:00Z" })),
        answer(keyed(root), signature({ keyTag: 20_326, algorithm: 8, until: "2021-01-01T00:00:00Z" })),
        // A key that is withdrawn, one that signs no others, and one that no longer protects anything.
        ...Array.map(
          [
            { ...root, flags: 385 },
            { ...root, flags: 256 },
            { ...root, algorithm: 5 },
          ],
          (key) =>
            answer(
              keyed(key),
              ...Array.map([20_323, 20_325, 20_326, 20_454], (keyTag) =>
                signature({ keyTag, algorithm: key.algorithm, until: "2036-01-01T00:00:00Z" }),
              ),
            ),
        ),
        answer(),
      ];
      assert.deepStrictEqual(yield* Effect.forEach(none, tagsIn), Array.replicate([], none.length));
    }),
  );

  test.effect("are unknown where an answer is none", () =>
    Effect.gen(function* () {
      const refused = Buffer.from(answer());
      // The status of the answer: refused.
      refused.writeUInt8(5, 3);
      const failures = yield* Effect.forEach([refused, Buffer.from([1, 2, 3])], (message) =>
        Effect.flip(DnsKeys.keysIn(name, message)),
      );
      assert.deepStrictEqual(
        Array.map(failures, ({ detail }) => detail),
        ["The answer of the name server is refused.", "The answer of the name server is unreadable."],
      );
    }),
  );

  test.effect("are read from an answer in pieces, and nothing after it", () =>
    Effect.gen(function* () {
      const said = saying(keyed(root));
      const pieces = Stream.fromIterable(streamEncode(said)).pipe(Stream.rechunk(1), Stream.concat(Stream.never));
      assert.deepStrictEqual(yield* Stream.run(pieces, DnsKeys.answer), Uint8Array.from(encode(said)));
    }),
  );

  test.effect("are not waited for in an answer without an end, or one that ends too early", () =>
    Effect.gen(function* () {
      const announced = Stream.make(255, 255);
      const answers = [Stream.concat(announced, Stream.forever(Stream.make(0))), announced, Stream.make(255)];
      const failures = yield* Effect.forEach(answers, (said) => Effect.flip(Stream.run(said, DnsKeys.answer)));
      assert.deepStrictEqual(Array.dedupe(Array.map(failures, ({ detail }) => detail)), [
        "The answer of the name server is too long or ends too early.",
      ]);
    }),
  );
});
