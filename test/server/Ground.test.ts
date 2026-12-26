import { NodeServices } from "@effect/platform-node";
import { assert, describe, it, layer } from "@effect/vitest";
import { Array, Clock, ConfigProvider, Context, Effect, FileSystem, Layer, Option } from "effect";
import { Dns, IpNetwork } from "effect/net";
import { TestClock } from "effect/testing";

import { Footing } from "#server/Footing";
import * as Ground from "#server/Ground";
import { Mailer } from "#server/mail/Mailer";

import * as TestDatabase from "../support/database.ts";
import * as Smtp from "../support/smtp.ts";

const text = (...chunks: Array.NonEmptyReadonlyArray<string>) => Dns.makeRecordUnsafe("TXT", { chunks });

/** Records as they are in the world: some in several pieces, and beside others that are nobody's business here. */
const zone = Dns.layerStatic({
  records: {
    "example.com": [text("google-site-verification=1"), text("V=SPF1 include:mail.example", " -all")],
    "_dmarc.example.com": [text("v=DMARC1; p=reject")],
  },
});

/** What wsctl finds with a played mail server and some variables. */
const footing = Effect.fnUntraced(function* (answers: Smtp.Answers, env: Readonly<Record<string, string>>) {
  const { mailer, port } = yield* Smtp.start(answers);
  const config = ConfigProvider.fromEnv({
    env: {
      WSCTL_URL: "https://my.example.com",
      WSCTL_DATA_DIR: ".",
      WSCTL_SMTP_HOST: "127.0.0.1",
      WSCTL_SMTP_PORT: `${port}`,
      WSCTL_SMTP_TLS: "none",
      WSCTL_SMTP_USER: "ada",
      WSCTL_SMTP_PASSWORD: "geheim",
      WSCTL_MAIL_FROM: "billing@example.com",
      ...env,
    },
  });
  const context = yield* Layer.build(
    Ground.layer.pipe(Layer.provide([Layer.succeed(Mailer, mailer), zone, ConfigProvider.layer(config)])),
  );
  return Context.get(context, Footing);
});

layer(Layer.merge(TestDatabase.layer, NodeServices.layer))("The ground that wsctl stands on", (test) => {
  test.effect("is what the machine has", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const here = yield* footing({}, {});
      const disk = yield* here.disk;
      assert(disk !== null);
      assert.isAbove(disk.free, 0);
      assert.isAtLeast(disk.size, disk.free);
      assert.strictEqual(here.commit !== null, yield* files.exists(".git"));

      const directory = yield* files.makeTempDirectoryScoped();
      const nowhere = yield* footing({}, { WSCTL_DATA_DIR: `${directory}/nothing` });
      assert.isNull(yield* nowhere.disk);
      assert.isFalse(yield* files.exists(`${directory}/nothing`));
    }),
  );

  test.effect("has a mail server that may not let wsctl in", () =>
    Effect.gen(function* () {
      const open = yield* (yield* footing({}, {})).mailServer;
      assert(open !== null);
      assert.isNull(open.trouble);
      const closed = yield* (yield* footing({ AUTH: "535 5.7.8 Wrong password" }, {})).mailServer;
      assert.include(closed?.trouble ?? "", "Wrong password");
      assert.notInclude(closed?.trouble ?? "", "geheim");
    }),
  );

  test.effect("has domains with records, of which those above count for DMARC and not for SPF", () =>
    Effect.gen(function* () {
      const { records } = yield* footing({}, {});
      const dmarc = { proof: "DMARC", name: "_dmarc.example.com", text: "v=DMARC1; p=reject" } as const;
      assert.deepStrictEqual(
        yield* records("example.com"),
        Option.some([{ proof: "SPF", name: "example.com", text: "V=SPF1 include:mail.example -all" } as const, dmarc]),
      );
      assert.deepStrictEqual(
        yield* records("mail.example.com"),
        Option.some([{ proof: "SPF", name: "mail.example.com", text: null } as const, dmarc]),
      );
      assert.deepStrictEqual(
        yield* records("example.net"),
        Option.some([
          { proof: "SPF", name: "example.net", text: null } as const,
          { proof: "DMARC", name: "_dmarc.example.net", text: null } as const,
        ]),
      );
    }),
  );

  test.effect("has a database with a clock of its own", () =>
    Effect.gen(function* () {
      const { clockLead } = yield* footing({}, {});
      // The clock of tests stands at the beginning of 1970.
      const now = yield* TestClock.withLive(Clock.currentTimeMillis);
      assert.approximately(yield* clockLead, now / 1000, 60);
    }),
  );
});

const known = (url: string, host: string, ...networks: ReadonlyArray<string>) =>
  Ground.isProxyKnown(new URL(url), host, Array.map(networks, IpNetwork.fromStringUnsafe));

describe("The web server in front of wsctl", () => {
  it("is known if wsctl believes those who can reach it", () => {
    const url = "https://my.example.com";
    assert.isTrue(known(url, "127.0.0.1", "127.0.0.0/8"));
    assert.isTrue(known(url, "::1", "10.0.0.0/8", "::1/128"));
    assert.isTrue(known(url, "0.0.0.0", "10.0.0.7/32"));
    // Only this machine reaches it, and another one is believed.
    assert.isFalse(known(url, "127.0.0.1", "10.0.0.7/32"));
    assert.isFalse(known(url, "localhost"));
    assert.isFalse(known(url, "0.0.0.0"));
  });

  it("is not looked for where there need not be one", () => {
    assert.isNull(known("http://localhost:8080", "127.0.0.1"));
  });
});
