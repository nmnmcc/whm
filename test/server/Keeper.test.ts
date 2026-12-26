/** What wsctl knows of a mailbox from its address alone. */
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import { Dns, Host } from "effect/net";

import { Email, HostName } from "#domain/Text";
import { keeperOf } from "#server/mail/Keeper";

/** Names in records are complete, which the dot at their end says. */
const complete = (name: string) => Host.domainNameFromStringUnsafe(`${name}.`);
const goesTo = (exchange: string) => Dns.makeRecordUnsafe("MX", { exchange: complete(exchange), priority: 10 });
const listens = (target: string, port: number, priority: number) =>
  Dns.makeRecordUnsafe("SRV", { target: complete(target), port, priority, weight: 0 });

const zone = Dns.layerStatic({
  records: {
    "aoi.example": [goesTo("ASPMX.L.GOOGLE.COM")],
    "kanzlei.example": [goesTo("kanzlei-example.mail.protection.outlook.com")],
    "lina.example": [goesTo("mx.lina.example")],
    "_imaps._tcp.lina.example": [listens("second.lina.example", 993, 20), listens("mail.lina.example", 9993, 10)],
    "_submission._tcp.lina.example": [listens("mail.lina.example", 587, 0)],
    "evil.example": [goesTo("google.com.evil.example")],
  },
});

const unknown = { service: "Password", imap: null, smtp: null } as const;

const of = (address: string) => keeperOf(Email.make(address));

layer(zone)("The keeper of a mailbox", (test) => {
  test.effect("is known by where the mails of the domain go", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* of("a@aoi.example"), { ...unknown, service: "Google" });
      assert.deepStrictEqual(yield* of("a@kanzlei.example"), { ...unknown, service: "Microsoft" });
      assert.deepStrictEqual(yield* of("a@evil.example"), unknown);
    }),
  );

  test.effect("has the servers that the domain names, of which the one with the lowest number is the first", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* of("a@lina.example"), {
        service: "Password",
        imap: { hostname: HostName.make("mail.lina.example"), port: 9993, encryption: "implicit" },
        smtp: { hostname: HostName.make("mail.lina.example"), port: 587, encryption: "starttls" },
      });
      assert.deepStrictEqual(yield* of("a@nowhere.example"), unknown);
    }),
  );
});
