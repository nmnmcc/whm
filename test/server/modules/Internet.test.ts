// oxlint-disable-next-line effecttsgo/node-builtin-import -- The server of Effect for tests listens on 127.0.0.1 alone, which is where these redirects must not lead.
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";

import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import { HostName } from "#domain/Text";
import { layer as internet, registriesWithin, whoisOver } from "#server/modules/Internet";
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

layer(internet, { excludeTestServices: true })("Registries on the internet", (test) => {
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
        assert.strictEqual((yield* Effect.flip(whois("127.0.0.1", name))).detail, barred);
        assert.deepStrictEqual(heard, []);
        const registries = yield* Registries;
        const rdap = yield* Effect.flip(registries.rdap(new URL(`https://localhost:${port}/`), name));
        // Without the guard, the server would have been reached and failed the handshake.
        assert.deepStrictEqual({ reason: rdap.reason, detail: rdap.detail }, { reason: "Unreachable", detail: barred });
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
