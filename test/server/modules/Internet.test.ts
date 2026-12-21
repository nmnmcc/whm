import { lookup } from "node:dns";
import { createServer } from "node:net";

import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { HostName } from "#domain/Text";
import { isPublic, layer as internet, publicOnly, whoisOver } from "#server/modules/Internet";
import { Registries } from "#server/modules/Registries";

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

layer(internet, { excludeTestServices: true })("Registries on the internet", (test) => {
  test.effect("are only those with addresses on the internet", () =>
    Effect.sync(() => {
      const inward = ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0"];
      const alsoInward = [
        "::1",
        "::",
        "::8.8.8.8",
        "::127.0.0.1",
        "4000::1",
        "fd00::1",
        "fe80::1",
        "fec0::1",
        "5f00::1",
        "100:0:0:1::1",
        "::ffff:10.0.0.1",
        "::ffff:8.8.8.8",
        "64:ff9b::808:808",
        "2001:1::1",
        "192.88.99.1",
        "2001:db8::1",
        "224.0.0.1",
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
        const answer = yield* whoisOver({ lookup, port })("localhost", name);
        assert.strictEqual(answer, "Domain Name: EXAMPLE.COM\r\nRegistrar: Example Registrar\r\n");
        assert.deepStrictEqual(heard, ["example.com\r\n"]);
      }),
    ),
  );

  test.effect("cannot be reached at an IP literal in one's own network", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { heard, port } = yield* listening;
        const registries = yield* Registries;
        const rdap = yield* Effect.flip(registries.rdap(new URL(`https://127.0.0.1:${port}/`), name));
        assert.strictEqual(rdap.reason, "Unreachable");
        const plain = yield* Effect.flip(registries.rdap(new URL(`http://127.0.0.1:${port}/`), name));
        assert.strictEqual(plain.reason, "Unreachable");
        assert.deepStrictEqual(heard, []);
        const whois = yield* Effect.flip(whoisOver({ lookup: publicOnly, port })("127.0.0.1", name));
        assert.strictEqual(whois.reason, "Unreachable");
        const shortened = yield* Effect.flip(whoisOver({ lookup: publicOnly, port })("127.1", name));
        assert.strictEqual(shortened.reason, "Unreachable");
        const ipv6 = yield* Effect.flip(whoisOver({ lookup: publicOnly, port })("::1", name));
        assert.strictEqual(ipv6.reason, "Unreachable");
        assert.deepStrictEqual(heard, []);
      }),
    ),
  );

  test.effect("cannot be reached at a name that leads into one's own network", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { heard, port } = yield* listening;
        const whois = yield* Effect.flip(whoisOver({ lookup: publicOnly, port })("localhost", name));
        assert.strictEqual(whois.reason, "Unreachable");
        assert.deepStrictEqual(heard, []);
        const registries = yield* Registries;
        const rdap = yield* Effect.flip(registries.rdap(new URL(`https://localhost:${port}/`), name));
        // Without the guard, the server would have been reached and failed the handshake.
        assert.deepStrictEqual(
          { reason: rdap.reason, detail: rdap.detail },
          { reason: "Unreachable", detail: "The connection failed." },
        );
        assert.deepStrictEqual(heard, []);
      }),
    ),
  );
});
