import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, Ref, Schema, String, Struct } from "effect";
import { Headers } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";
import { namesNear } from "#domain/DomainIdeas";
import { ExtensionEdit, lengthOf } from "#domain/Extensions";
import { Extension, HostName } from "#domain/Text";
import type { DomainRecord } from "#domain/Whois";
import { ideas } from "#localization/catalogs/en/ideas";
import { Registries } from "#server/modules/Registries";
import { inquiry, operation } from "#server/Operation";
import * as Store from "#server/Store";
import * as Whois from "#server/Whois";

import * as World from "../support/world.ts";

const guest: Store.Visitor = { language: "en", customerId: null };

const statesOf = (wanted: string) =>
  Effect.map(Store.findDomains({ wanted: World.wish(wanted) }, guest), ({ domains }) =>
    Array.map(domains, ({ name, state }) => `${name} ${state}`),
  );
/** The rule that keeps a domain from being ordered, if one does. */
const refusalOf = (kind: "register" | "transfer", name: string) =>
  Effect.map(
    inquiry(
      Store.quote(
        {
          products: [],
          domains: [World.cartDomain(name, { kind, authCode: "secret" })],
          renewals: [],
          renewedServices: [],
          promotion: null,
        },
        guest,
      ),
    ),
    ({ domains: [quoted] }) => quoted?.refusal?.rule ?? null,
  );

const json = (body: unknown) => Effect.orDie(Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(body));
const inLines = (body: unknown) =>
  Effect.orDie(Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown, { space: 2 }))(body));

/** An RDAP server that answers as RFC 9083 shows it, for a name that a registrar has. */
const answering = (status: number, body: unknown) =>
  Registries.of({
    rdapServer: () => Effect.succeedSome(new URL("https://rdap.verisign.example/com/v1/")),
    rdap: () => Effect.map(json(body), (text) => ({ status, headers: Headers.empty, text })),
    whois: () => Effect.die("WHOIS is not asked."),
  });

/** Registries that know some names, and answer WHOIS as some do. */
const knowing = (
  taken: ReadonlyArray<string>,
  whois = (name: HostName) => `No match for "${String.toUpperCase(name)}".`,
) =>
  Registries.of({
    rdapServer: (topLevel) =>
      Effect.succeed(topLevel === "net" ? Option.some(new URL("https://rdap.nic.example/")) : Option.none()),
    rdap: (_, asked) =>
      Array.contains(taken, asked)
        ? Effect.map(json({ objectClassName: "domain", ldhName: asked }), (text) => ({
            status: 200,
            headers: Headers.empty,
            text,
          }))
        : Effect.succeed({ status: 404, headers: Headers.empty, text: "" }),
    whois: (_, asked) =>
      Effect.succeed(Array.contains(taken, asked) ? `Domain Name: ${String.toUpperCase(asked)}\r\n` : whois(asked)),
  });

/** The names that are proposed to somebody, where some are taken, and those that a registry was asked about. */
const ideasFor = Effect.fnUntraced(function* (wanted: string, taken: ReadonlyArray<string>) {
  const registries = knowing(taken);
  const asked = yield* Ref.make<ReadonlyArray<HostName>>([]);
  const { domains } = yield* Store.suggestDomains({ wanted: World.wish(wanted) }, guest).pipe(
    Effect.provideService(Registries, {
      ...registries,
      rdap: (server, one) => Effect.andThen(Ref.update(asked, Array.append(one)), registries.rdap(server, one)),
    }),
  );
  return { names: Array.map(domains, Struct.get("name")), asked: yield* Ref.get(asked) };
});

const verisign = {
  objectClassName: "domain",
  handle: "2336799_DOMAIN_COM-VRSN",
  ldhName: "EXAMPLE.COM",
  links: [{ value: "https://rdap.verisign.example/com/v1/domain/EXAMPLE.COM", rel: "self" }],
  status: ["client delete prohibited", "client transfer prohibited", "client update prohibited"],
  entities: [
    {
      objectClassName: "entity",
      handle: "376",
      roles: ["registrar"],
      publicIds: [{ type: "IANA Registrar ID", identifier: "376" }],
      vcardArray: [
        "vcard",
        [
          ["version", {}, "text", "4.0"],
          ["fn", {}, "text", "RESERVED-Internet Assigned Numbers Authority"],
        ],
      ],
      entities: [
        {
          objectClassName: "entity",
          roles: ["abuse"],
          vcardArray: [
            "vcard",
            [
              ["version", {}, "text", "4.0"],
              ["tel", {}, "uri", "tel:+1.3105551234"],
              ["email", {}, "text", "abuse@registrar.example"],
            ],
          ],
        },
      ],
    },
  ],
  events: [
    { eventAction: "registration", eventDate: "1995-08-14T04:00:00Z" },
    { eventAction: "expiration", eventDate: "2026-08-13T04:00:00Z" },
    { eventAction: "last changed", eventDate: "2025-08-14T07:01:44Z" },
    { eventAction: "last update of RDAP database", eventDate: "2026-12-20T10:00:00Z" },
  ],
  secureDNS: { delegationSigned: true, dsData: [{ keyTag: 370, algorithm: 13, digestType: 2, digest: "BE74" }] },
  nameservers: [
    { objectClassName: "nameserver", ldhName: "A.IANA-SERVERS.NET" },
    { objectClassName: "nameserver", ldhName: "B.IANA-SERVERS.NET" },
  ],
  rdapConformance: ["rdap_level_0", "icann_rdap_technical_implementation_guide_1"],
  notices: [{ title: "Terms of Use", description: ["Service subject to Terms of Use."] }],
};

const name = HostName.make("example.com");

/** What a registry that answers with a status says of the name. */
const askWith = (status: number) =>
  Effect.map(
    Effect.provideService(Whois.record(name), Registries, answering(status, { errorCode: status })),
    Struct.get("_tag"),
  );

layer(World.layer, { buildPerTest: true })("Names of an extension", (test) => {
  test.effect("are counted in characters as people write them", () =>
    Effect.gen(function* () {
      assert.strictEqual(lengthOf(HostName.make("ab.co.uk")), 2);
      assert.strictEqual(lengthOf(yield* Schema.decodeEffect(HostName)("bücher.org")), 6);
      assert.strictEqual(lengthOf(yield* Schema.decodeEffect(HostName)("日本語.jp")), 3);
    }),
  );

  test.effect("have a shortest length that is not more than the longest", () =>
    Effect.gen(function* () {
      const issue = yield* Effect.flip(
        Schema.decodeUnknownEffect(ExtensionEdit)(World.anExtension({ shortest: 10, longest: 3 })),
      );
      assert.include(issue.message, "longest");
    }),
  );

  test.effect("are only registered as long as the operator says", () =>
    Effect.gen(function* () {
      yield* operation(World.addExtension(".org", { registrar: "namesilo", shortest: 3, longest: 10 }));
      assert.deepStrictEqual(yield* statesOf("ab"), ["ab.com available", "ab.org misfit"]);
      assert.deepStrictEqual(yield* statesOf("abc"), ["abc.com available", "abc.org available"]);
      assert.deepStrictEqual(yield* statesOf("abcdefghijk.org"), [
        "abcdefghijk.org misfit",
        "abcdefghijk.com available",
      ]);
      const { extensions } = yield* inquiry(Store.extensions(guest));
      World.isWith(Array.findFirst(extensions, ({ extension }) => extension === ".org").pipe(Option.getOrUndefined), {
        shortest: 3,
        longest: 10,
      });
      assert.strictEqual(yield* refusalOf("register", "ab.org"), "domain_misfit");
      // The registry has the name already.
      assert.isNull(yield* refusalOf("transfer", "ab.org"));
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Without a registrar", (test) => {
  test.effect("names are free that the registry does not know, as IANA's RDAP server for the extension says", () =>
    Effect.gen(function* () {
      yield* operation(World.addExtension(".net", { registrar: null }));
      const registries = knowing(["example.net"]);
      assert.deepStrictEqual(yield* Effect.provideService(statesOf("example.net"), Registries, registries), [
        "example.net taken",
        "example.com available",
      ]);
      assert.deepStrictEqual(yield* Effect.provideService(statesOf("other.net"), Registries, registries), [
        "other.net available",
        "other.com available",
      ]);
    }),
  );

  test.effect("other names are proposed with the first extensions whose registry tells what is free", () =>
    Effect.gen(function* () {
      yield* Effect.forEach([".de", ".jp", ".ch", ".at", ".net"], (extension) =>
        operation(World.addExtension(extension, { registrar: null })),
      );
      yield* World.setRules({ suggestions: 5 });
      assert.deepStrictEqual<unknown>((yield* ideasFor("cafe", ["cafeonline.net"])).names, [
        "cafeonline.com",
        "mycafe.com",
        "mycafe.net",
        "cafeshop.com",
        "cafeshop.net",
      ]);
    }),
  );

  test.effect("registries are not asked for more names than are wanted, nor for long if all are taken", () =>
    Effect.gen(function* () {
      yield* operation(World.addExtension(".net", { registrar: null }));
      yield* World.setRules({ suggestions: 3, suggestedExtensions: [".net"] });
      yield* World.holding({ name: "mycafe.net" });
      const { asked, names } = yield* ideasFor("cafe", ["cafeonline.net"]);
      assert.deepStrictEqual<unknown>(names, ["cafeshop.net", "thecafe.net", "cafehub.net"]);
      assert.notInclude(asked, HostName.make("mycafe.net"), "a customer has it here");
      assert.isBelow(asked.length, 9);

      const phrase = "one two three four five six seven";
      const all = namesNear(World.wish(phrase), [Extension.make(".net")], ideas);
      assert.isAbove(all.length, 20);
      const none = yield* ideasFor(phrase, all);
      assert.deepStrictEqual([none.names, none.asked.length], [[], 20]);
    }),
  );

  test.effect("a WHOIS server of the operator's tells free names by a text of its answer", () =>
    Effect.gen(function* () {
      yield* operation(
        World.addExtension(".net", {
          registrar: null,
          lookup: { _tag: "whois", server: HostName.make("whois.nic.example"), free: "No match for" },
        }),
      );
      const registries = knowing(["example.net"]);
      assert.deepStrictEqual(yield* Effect.provideService(statesOf("example.net"), Registries, registries), [
        "example.net taken",
        "example.com available",
      ]);
      assert.deepStrictEqual(yield* Effect.provideService(statesOf("other.net"), Registries, registries), [
        "other.net available",
        "other.com available",
      ]);
      const record = yield* Effect.provideService(Store.whois(HostName.make("example.net")), Registries, registries);
      assert.deepStrictEqual(record, {
        _tag: "Written",
        name: HostName.make("example.net"),
        answer: "Domain Name: EXAMPLE.NET\r\n",
        askedAt: yield* DateTime.now,
      });
    }),
  );

  test.effect("names whose registry says nothing useful are checked by staff", () =>
    Effect.gen(function* () {
      yield* operation(
        World.addExtension(".net", {
          registrar: null,
          lookup: { _tag: "whois", server: HostName.make("whois.nic.example"), free: "No match for" },
        }),
      );
      // The answer neither says that the name is free nor names it, as when a registry is asked too often.
      const registries = knowing([], () => "Query limit exceeded.");
      assert.deepStrictEqual(yield* Effect.provideService(statesOf("other.net"), Registries, registries), [
        "other.net unknown",
        "other.com available",
      ]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The record of a name", (test) => {
  test.effect("says what RDAP tells of it, and that the registrant is not shown", () =>
    Effect.gen(function* () {
      const record = yield* Effect.provideService(Whois.record(name), Registries, answering(200, verisign));
      assert.deepStrictEqual<DomainRecord>(record, {
        _tag: "Registered",
        name,
        answer: yield* inLines(verisign),
        askedAt: yield* DateTime.now,
        registrar: "RESERVED-Internet Assigned Numbers Authority",
        abuseContact: "abuse@registrar.example",
        registrant: null,
        registeredOn: CalendarDate.make("1995-08-14"),
        changedOn: CalendarDate.make("2025-08-14"),
        transferredOn: null,
        expiresOn: CalendarDate.make("2026-08-13"),
        statuses: ["client delete prohibited", "client transfer prohibited", "client update prohibited"],
        nameservers: [HostName.make("a.iana-servers.net"), HostName.make("b.iana-servers.net")],
        isSigned: true,
      });
    }),
  );

  test.effect("is that of no domain where the registry does not know it, and unknown where it fails", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* askWith(404), "Unregistered");
      assert.strictEqual(yield* askWith(503), "Unknown");
      assert.strictEqual(yield* askWith(200), "Registered");
    }),
  );

  test.effect("is shown to visitors only for extensions on sale", () =>
    Effect.gen(function* () {
      yield* World.holding({});
      assert.strictEqual((yield* Store.whois(name))._tag, "Registered");
      const elsewhere = yield* Effect.flip(Store.whois(HostName.make("example.org")));
      assert.strictEqual(elsewhere._tag, "NotFound");
      // Staff may look up any name.
      assert.strictEqual((yield* Whois.record(HostName.make("example.org")))._tag, "Unregistered");
    }),
  );
});
