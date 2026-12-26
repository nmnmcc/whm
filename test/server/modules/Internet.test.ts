import { createSocket } from "node:dgram";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- The server of Effect for tests listens on 127.0.0.1 alone, which is where these redirects must not lead.
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";

import { NodeCrypto, NodeDns } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { type Answer, type DnskeyData, streamDecode, streamEncode } from "dns-packet";
import { Array, Effect, Layer, Option } from "effect";
import type { DnsRecord } from "effect/net/Dns";
import * as NetAddress from "effect/net/NetAddress";

import * as Played from "#demo/Internet";
import { HostName } from "#domain/Text";
import {
  layer as internet,
  linksWithin,
  nameServersWithin,
  registriesWithin,
  whoisOver,
} from "#server/modules/Internet";
import { Links } from "#server/modules/Links";
import { Registries } from "#server/modules/Registries";
import { isPublic } from "#server/security/Reach";

/** A WHOIS server on this machine that answers in pieces, and hears what it was asked. */
const listening = Effect.acquireRelease(
  Effect.callback<{ readonly port: number; readonly heard: Array<string>; readonly close: () => void }>((resume) => {
    const heard: Array<string> = [];
    const server = createServer((socket) => {
      socket.setEncoding("utf8");
      socket.on("data", (line: string) => {
        heard.push(line);
        socket.write("Domain Name: EXAMPLE.COM\r\n");
        socket.end("Registrar: Example Registrar\r\n");
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      resume(Effect.succeed({ port, heard, close: () => server.close() }));
    });
  }),
  ({ close }) => Effect.sync(close),
);

const name = HostName.make("example.com");

const barred = "The connection failed (the address is not one that wsctl goes to).";

/** An RDAP server on this machine that sends whoever asks about a name to another address. */
const sending = Effect.acquireRelease(
  Effect.callback<{ readonly port: number; readonly close: () => void }>((resume) => {
    const away: Record<string, string> = {
      "/domain/v4.example": "http://127.0.0.1/",
      "/domain/v6.example": "http://[::1]/",
    };
    const server = createHttpServer((request, response) => {
      const to = away[request.url ?? ""];
      if (to === undefined) response.writeHead(200, { "content-type": "application/rdap+json" }).end("{}");
      else response.writeHead(302, { location: to }).end();
    });
    server.listen(0, "127.0.0.2", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      resume(Effect.succeed({ port, close: () => server.close() }));
    });
  }),
  ({ close }) => Effect.sync(close),
);

/** The real ones, with what this machine has for them. */
const real = Layer.provide(internet, [NodeCrypto.layer, NodeDns.layer]);

layer(real, { excludeTestServices: true })("Registries on the internet", (test) => {
  test.effect("are only those with addresses on the internet", () =>
    Effect.sync(() => {
      const inward = ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0"];
      const alsoInward = [
        "::1",
        "::",
        "fd00::1",
        "fe80::1",
        "::ffff:10.0.0.1",
        "2001:db8::1",
        "224.0.0.1",
        "192.88.99.1",
        "255.255.255.255",
        // Ways to write an address of IPv4, or to reach one through a gateway.
        "::127.0.0.1",
        "::8.8.8.8",
        "::ffff:8.8.8.8",
        "::ffff:7f00:1",
        "64:ff9b::808:808",
        "64:ff9b:1::a00:1",
        "2002:7f00:1::",
        // Set aside, or not given out at all.
        "100::1",
        "100:0:0:1::1",
        "2001:1::1",
        "3fff::1",
        "4000::1",
        "5f00::1",
        "fec0::1",
        "fe80::1%eth0",
        "ff02::1",
        // Only whole addresses are ones.
        "127.1",
        "2130706433",
        "0x7f.0.0.1",
        "[::1]",
        "not an address",
      ];
      assert.deepStrictEqual(Array.filter([...inward, ...alsoInward], isPublic), []);
      assert.deepStrictEqual(Array.filter(["8.8.8.8", "193.0.6.139", "2001:500:8f::53"], isPublic).length, 3);
    }),
  );

  test.effect("are asked over WHOIS with one line, and their answer is read to its end", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { heard, port } = yield* listening;
        const answer = yield* whoisOver({ admits: () => true, port })("localhost", name);
        assert.strictEqual(answer, "Domain Name: EXAMPLE.COM\r\nRegistrar: Example Registrar\r\n");
        assert.deepStrictEqual(heard, ["example.com\r\n"]);
      }),
    ),
  );

  test.effect("cannot be reached at a name that leads into one's own network", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { heard, port } = yield* listening;
        const whois = whoisOver({ admits: isPublic, port });
        assert.strictEqual((yield* Effect.flip(whois("localhost", name))).reason, "Unreachable");
        for (const written of ["127.0.0.1", "::1", "[::1]"])
          assert.strictEqual((yield* Effect.flip(whois(written, name))).detail, barred, written);
        // The system knows these as addresses too, and finds the same one for them.
        for (const written of ["127.1", "2130706433", "0x7f.0.0.1"])
          assert.strictEqual((yield* Effect.flip(whois(written, name))).reason, "Unreachable", written);
        assert.deepStrictEqual(heard, []);
        const registries = yield* Registries;
        const rdap = yield* Effect.flip(registries.rdap(new URL(`https://localhost:${port}/`), name));
        // Without the guard, the server would have been reached and failed the handshake.
        assert.deepStrictEqual({ reason: rdap.reason, detail: rdap.detail }, { reason: "Unreachable", detail: barred });
        // Nor is one on the internet asked without encryption, to which a registry may redirect.
        for (const address of [
          "http://8.8.8.8/",
          "http://127.1/",
          "https://2130706433/",
          "https://[::ffff:127.0.0.1]/",
        ])
          assert.strictEqual((yield* Effect.flip(registries.rdap(new URL(address), name))).detail, barred, address);
        assert.deepStrictEqual(heard, []);
      }),
    ),
  );

  test.effect("are followed to no address in one's own network that they send wsctl to", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { port } = yield* sending;
        // The internet, and this one server of the test.
        const registries = yield* registriesWithin((address) => address === "127.0.0.2" || isPublic(address));
        const server = new URL(`http://127.0.0.2:${port}/`);
        assert.strictEqual((yield* registries.rdap(server, HostName.make("here.example"))).status, 200);
        for (const away of ["v4.example", "v6.example"]) {
          const { detail } = yield* Effect.flip(registries.rdap(server, HostName.make(away)));
          assert.strictEqual(detail, barred, away);
        }
      }),
    ),
  );
});

/** A server on this machine that hears how it is asked for each file, and answers as each of them is meant to. */
const offering = Effect.acquireRelease(
  Effect.callback<{ readonly at: (path: string) => URL; readonly heard: Array<string>; readonly close: () => void }>(
    (resume) => {
      const heard: Array<string> = [];
      const server = createHttpServer((request, response) => {
        const { method = "", url = "" } = request;
        heard.push(`${method} ${url}`);
        if (url === "/moved") response.writeHead(302, { location: "/there" }).end();
        else if (url === "/round") response.writeHead(302, { location: "/round" }).end();
        else if (url === "/inward") response.writeHead(302, { location: "http://127.0.0.1/" }).end();
        else if (url === "/gone") response.writeHead(404).end();
        else if (url === "/large" && method === "HEAD") response.writeHead(405).end();
        else if (url === "/large") {
          // It begins and never ends.
          response.writeHead(200);
          response.write("content");
        } else response.writeHead(200).end();
      });
      server.listen(0, "127.0.0.2", () => {
        const address = server.address();
        const port = typeof address === "object" && address !== null ? address.port : 0;
        resume(
          Effect.succeed({
            at: (path) => new URL(path, `http://127.0.0.2:${port}/`),
            heard,
            close: () => {
              server.closeAllConnections();
              server.close();
            },
          }),
        );
      });
    },
  ),
  ({ close }) => Effect.sync(close),
);

layer(real, { excludeTestServices: true })("Links to files elsewhere", (test) => {
  test.effect("are asked for their state, and what is there is not loaded", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { at, heard } = yield* offering;
        const { ask } = yield* linksWithin((address) => address === "127.0.0.2" || isPublic(address));
        assert.strictEqual(yield* ask(at("/there")), 200);
        assert.strictEqual(yield* ask(at("/moved")), 200);
        assert.deepStrictEqual(heard.splice(0), ["HEAD /there", "HEAD /moved", "HEAD /there"]);
        // Whoever does not know the question for the head alone is asked once more.
        assert.strictEqual(yield* ask(at("/large")), 200);
        assert.strictEqual(yield* ask(at("/gone")), 404);
        assert.deepStrictEqual(heard.splice(0), ["HEAD /large", "GET /large", "HEAD /gone", "GET /gone"]);
        assert.isAtLeast(yield* ask(at("/round")), 300);
        assert.isAtMost(heard.length, 7);
      }),
    ),
  );

  test.effect("lead to no address in one's own network, however they are written", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { at, heard } = yield* offering;
        const { ask } = yield* Links;
        for (const address of [at("/there").href, "http://127.1/", "https://[::1]/", "http://169.254.169.254/latest/"])
          assert.strictEqual((yield* Effect.flip(ask(new URL(address)))).detail, barred, address);
        assert.deepStrictEqual(heard, []);
        const within = yield* linksWithin((address) => address === "127.0.0.2" || isPublic(address));
        assert.strictEqual((yield* Effect.flip(within.ask(at("/inward")))).detail, barred);
      }),
    ),
  );
});

/** A name server on this machine that says 203.0.113.7 of every name, and counts how often it was asked. */
const naming = Effect.acquireRelease(
  Effect.callback<{ readonly port: number; readonly asked: () => number; readonly close: () => void }>((resume) => {
    let asked = 0;
    const server = createSocket("udp4");
    server.on("message", (query, from) => {
      asked += 1;
      // The question, which the answer repeats, is a name that ends with an empty part, its type and its class.
      const question = query.subarray(12, query.indexOf(0, 12) + 5);
      const head = Buffer.from([...query.subarray(0, 2), 0x84, 0, 0, 1, 0, 1, 0, 0, 0, 0]);
      const answer = Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 203, 0, 113, 7]);
      server.send(Buffer.concat([head, question, answer]), from.port, from.address);
    });
    server.bind(0, "127.0.0.1", () => {
      resume(Effect.succeed({ port: server.address().port, asked: () => asked, close: () => server.close() }));
    });
  }),
  ({ close }) => Effect.sync(close),
);

/** One name server is on this machine, and the other nowhere. */
const placed = Played.layer(
  Effect.succeed({
    "ns1.example.net": { addresses: ["127.0.0.1"], shows: null },
    "ns2.example.net": { addresses: [], shows: null },
  }),
);
const [first, second] = [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")];

/** What a signature says that is valid as long as such numbers can say. The number is that of the key in the tests. */
const lasting = {
  typeCovered: "DNSKEY",
  labels: 2,
  originalTTL: 60,
  inception: 0,
  expiration: 4_294_967_295,
  keyTag: 58_606,
  signersName: "example.com",
  signature: Buffer.from("signed"),
};

/** A name server on this machine that says of every domain that it signs it with some keys, and does so in pieces. */
const signedWith = (...keys: ReadonlyArray<DnskeyData>) =>
  Effect.acquireRelease(
    Effect.callback<{ readonly port: number; readonly close: () => void }>((resume) => {
      const server = createServer((socket) => {
        socket.once("data", (query: Buffer) => {
          const { questions = [] } = streamDecode(query);
          const [asked] = questions;
          const said = Array.flatMap(keys, (data): ReadonlyArray<Answer> => [
            { type: "DNSKEY", name: asked?.name ?? "", ttl: 60, data },
            { type: "RRSIG", name: asked?.name ?? "", ttl: 60, data: { ...lasting, algorithm: data.algorithm } },
          ]);
          const answer = streamEncode({ type: "response", questions, answers: [...said] });
          socket.write(answer.subarray(0, 40));
          socket.end(answer.subarray(40));
        });
      });
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        const port = typeof address === "object" && address !== null ? address.port : 0;
        resume(Effect.succeed({ port, close: () => server.close() }));
      });
    }),
    ({ close }) => Effect.sync(close),
  );

const addressOf = (record: DnsRecord) => (record._tag === "A" ? NetAddress.formatIp(record.address) : record._tag);

layer(Layer.merge(placed, NodeCrypto.layer), { excludeTestServices: true })("Name servers that are named", (test) => {
  test.effect("are asked themselves", () =>
    Effect.gen(function* () {
      const { asked, port } = yield* naming;
      const { among } = yield* nameServersWithin({ admits: () => true, port });
      const dns = yield* Effect.fromOption(yield* among([first, second]));
      const records = yield* dns.resolve("shop.example.com", "A");
      assert.deepStrictEqual(Array.map(records, addressOf), ["203.0.113.7"]);
      assert.strictEqual(asked(), 1);
      assert.isTrue(Option.isNone(yield* among([second])));
    }).pipe(Effect.scoped),
  );

  test.effect("are not asked at an address in one's own network", () =>
    Effect.gen(function* () {
      const { asked, port } = yield* naming;
      const { among } = yield* nameServersWithin({ admits: isPublic, port });
      assert.isTrue(Option.isNone(yield* among([first, second])));
      assert.strictEqual(asked(), 0);
    }).pipe(Effect.scoped),
  );

  test.effect("tell the keys with which they sign a domain", () =>
    Effect.gen(function* () {
      const { port } = yield* signedWith({ flags: 257, algorithm: 13, key: Buffer.alloc(64, 7) });
      const { keysOf } = yield* nameServersWithin({ admits: () => true, port });
      const [found, ...more] = yield* Effect.fromOption(yield* keysOf([first, second], name));
      assert.deepStrictEqual([found?.keyTag, found?.algorithm, more.length], [lasting.keyTag, 13, 0]);
      assert.isTrue(Option.isNone(yield* keysOf([second], name)));
      const elsewhere = yield* nameServersWithin({ admits: isPublic, port });
      assert.isTrue(Option.isNone(yield* elsewhere.keysOf([first], name)));
    }).pipe(Effect.scoped),
  );

  test.effect("sign with nothing if one of them does not", () =>
    Effect.gen(function* () {
      const { port } = yield* signedWith();
      const { keysOf } = yield* nameServersWithin({ admits: () => true, port });
      assert.deepStrictEqual(yield* keysOf([first], name), Option.some([]));
    }).pipe(Effect.scoped),
  );
});
