/**
 * What a name server says of the keys with which it signs a domain, as it
 * goes over a connection (RFC 1035, RFC 4034). Node.js asks for no such records.
 */
import { decode, type DnskeyData, DNSSEC_OK, type Packet, type RrsigData, streamEncode } from "dns-packet";
import { Array, DateTime, Effect, Number, Sink, String } from "effect";
import * as Digest from "effect/crypto/Digest";

import type { SigningKey } from "#domain/Signing";
import type { HostName } from "#domain/Text";

import { unreachable } from "./ModuleError.ts";

/** Asks for the keys of a domain, and for what was signed with them. */
export const question = (domain: HostName): Uint8Array =>
  streamEncode({
    type: "query",
    questions: [{ type: "DNSKEY", name: domain }],
    additionals: [
      {
        type: "OPT",
        name: ".",
        udpPayloadSize: 4096,
        extendedRcode: 0,
        ednsVersion: 0,
        flags: DNSSEC_OK,
        flag_do: true,
        options: [],
      },
    ],
  });

/** In bytes. Answers with several long keys have a quarter of it. The server is the customer's choice, and may say anything. */
const longest = 16 * 1024;

/** Takes an answer from all that a server says, in pieces of any size. Its length is in front of it. */
export const answer = Sink.take<number>(2).pipe(
  Sink.flatMap(([high = 0, low = 0]) => {
    const length = high * 256 + low;
    return Sink.take<number>(Math.min(length, longest)).pipe(
      Sink.mapEffect((bytes) =>
        bytes.length === length
          ? Effect.succeed(Uint8Array.from(bytes))
          : unreachable("The answer of the name server is too long or ends too early."),
      ),
    );
  }),
);

/** The kind of key that a registry knows: one of a zone that signs the others, and is not withdrawn. */
const signsOthers = 257;

/** Everyone who checks signatures knows these. Older ones no longer protect anything (RFC 8624). */
const trusted = [8, 10, 13, 14, 15, 16];

/** The number of SHA-256 among the ways to make a digest. */
const sha256 = 2;

const partsOf = ({ algorithm, flags, key }: DnskeyData) =>
  Uint8Array.from([Math.floor(flags / 256), flags % 256, 3, algorithm, ...key]);

/** A name as it is in a record: before each of its parts stands how long that is. */
const written = (domain: HostName) =>
  Uint8Array.from([
    ...Array.flatMap(String.split(domain, "."), (part) => [part.length, ...new TextEncoder().encode(part)]),
    0,
  ]);

const tagOf = (parts: Uint8Array) => {
  const sum = Array.reduce(parts, 0, (all, byte, index) => all + (index % 2 === 0 ? byte * 256 : byte));
  return (sum + Math.floor(sum / 65_536)) % 65_536;
};

/** What a registry has of a key. */
export const known = (domain: HostName, key: DnskeyData) =>
  Digest.Digest.use((digest) => {
    const parts = partsOf(key);
    return Effect.map(
      Effect.orDie(digest.digestHex(Digest.sha256, Uint8Array.from([...written(domain), ...parts]))),
      (hex): SigningKey => ({
        keyTag: tagOf(parts),
        algorithm: key.algorithm,
        digestType: sha256,
        digest: String.toUpperCase(hex),
      }),
    );
  });

const isAt = (now: DateTime.Utc) => {
  const second = Math.floor(DateTime.toEpochMillis(now) / 1000);
  return ({ expiration, inception }: RrsigData) => Number.between(second, { minimum: inception, maximum: expiration });
};

/** The status with which a name server answers for what it has, whether that is much or nothing. */
const isAnswer = ({ flags = 0 }: Packet) => flags % 16 === 0;

const read = (message: Uint8Array) =>
  Effect.try({ try: () => decode(Buffer.from(message)), catch: () => "unreadable" as const }).pipe(
    Effect.filterOrFail(isAnswer, () => "refused" as const),
    Effect.catch((reason) => unreachable(`The answer of the name server is ${reason}.`)),
  );

/** The keys of a domain that an answer has, as far as the server signs with them at this moment. */
export const keysIn = Effect.fn("DnsKeys.keysIn")(function* (domain: HostName, message: Uint8Array) {
  const { answers = [] } = yield* read(message);
  const now = yield* DateTime.now;
  const signatures = Array.flatMap(answers, (one) =>
    one.type === "RRSIG" && one.data.typeCovered === "DNSKEY" && isAt(now)(one.data) ? [one.data] : [],
  );
  const keys = Array.flatMap(answers, (one) =>
    one.type === "DNSKEY" && one.data.flags === signsOthers && Array.contains(trusted, one.data.algorithm)
      ? [one.data]
      : [],
  );
  const all = yield* Effect.forEach(keys, (key) => known(domain, key));
  return Array.filter(all, ({ algorithm, keyTag }) =>
    Array.some(signatures, (signature) => signature.keyTag === keyTag && signature.algorithm === algorithm),
  );
});
