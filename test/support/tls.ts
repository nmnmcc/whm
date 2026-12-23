/** TLS with a certificate that its server signed itself, as fresh panels have. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect neither makes keys nor signs.
import { generateKeyPairSync, sign } from "node:crypto";

import * as NodeSocket from "@effect/platform-node/NodeSocket";
import * as NodeSocketServer from "@effect/platform-node/NodeSocketServer";
import { Array, Effect, Stream } from "effect";
import { Socket } from "effect/socket";

/** One element of DER: its tag, its length, its content. */
const element = (tag: number, ...parts: ReadonlyArray<Uint8Array>) => {
  const content = Buffer.concat(parts);
  const { length } = content;
  const size = length < 0x80 ? [length] : length < 0x100 ? [0x81, length] : [0x82, length >> 8, length & 0xff];
  return Buffer.concat([Buffer.from([tag, ...size]), content]);
};
const sequence = (...parts: ReadonlyArray<Uint8Array>) => element(0x30, ...parts);
const base128 = (value: number): Array<number> =>
  value < 0x80 ? [value] : [...Array.map(base128(value >> 7), (byte) => byte | 0x80), value & 0x7f];
const identifier = (first: number, second: number, ...rest: ReadonlyArray<number>) =>
  element(0x06, Buffer.from([40 * first + second, ...Array.flatMap(rest, base128)]));
const time = (text: string) => element(0x17, Buffer.from(text));

/** A key and a certificate for the host name, in PEM. */
export const selfSigned = (hostname: string) => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const ecdsaWithSha256 = sequence(identifier(1, 2, 840, 10_045, 4, 3, 2));
  const name = sequence(element(0x31, sequence(identifier(2, 5, 4, 3), element(0x0c, Buffer.from(hostname)))));
  const signed = sequence(
    element(0xa0, element(0x02, Buffer.from([2]))),
    element(0x02, Buffer.from([1])),
    ecdsaWithSha256,
    name,
    sequence(time("000101000000Z"), time("491231235959Z")),
    name,
    publicKey.export({ type: "spki", format: "der" }),
  );
  const signature = sign("sha256", signed, privateKey);
  const der = sequence(signed, ecdsaWithSha256, element(0x03, Buffer.from([0]), signature));
  const lines = Array.map(Array.chunksOf(der.toString("base64"), 64), Array.join(""));
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }),
    cert: `-----BEGIN CERTIFICATE-----\n${Array.join(lines, "\n")}\n-----END CERTIFICATE-----\n`,
  };
};

/** Passes on what comes in. */
const pass = Effect.fnUntraced(function* (from: Socket.Socket, to: Socket.Socket) {
  const { write } = yield* to.writer;
  yield* Stream.runForEach(Socket.toStream(from), write);
});

/** Speaks TLS in front of a server on this machine that does not, as an operator has something do. Says at which port. */
export const inFrontOf = Effect.fnUntraced(function* (port: number) {
  const host = "127.0.0.1";
  const server = yield* NodeSocketServer.makeTls({ ...selfSigned("localhost"), port: 0, host });
  if (!("port" in server.address)) return yield* Effect.die("It listens on no port.");
  yield* Effect.forkScoped(
    server.run((outside) =>
      NodeSocket.makeNet({ port, host }).pipe(
        Effect.flatMap((inside) => Effect.raceFirst(pass(outside, inside), pass(inside, outside))),
        Effect.scoped,
        // Browsers leave as they like.
        Effect.ignore,
      ),
    ),
  );
  return server.address.port;
});
