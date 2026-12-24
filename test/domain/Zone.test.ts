import { assert, describe, it } from "@effect/vitest";
import { Result, Schema } from "effect";

import { Email } from "#domain/Text";
import {
  before,
  changed,
  differenceOf,
  forwardedBy,
  ForwardsInput,
  hindering,
  outlineOf,
  useOf,
  ZoneInput,
  ZoneRecord,
} from "#domain/Zone";

const isZone = (...records: ReadonlyArray<object>) =>
  Result.isSuccess(Schema.decodeUnknownResult(ZoneInput)({ records }));

const web = { _tag: "A", host: "www", ttl: 3600, address: "203.0.113.1" } as const;
const alias = { _tag: "CNAME", host: "WWW", ttl: 3600, target: "example.org" } as const;

describe("The records of a domain", () => {
  it("have addresses, names and numbers of their kind", () => {
    assert.isTrue(isZone(web, { ...web, host: "@" }, { ...web, host: "*" }, { ...web, host: "_dmarc.mail" }));
    for (const address of ["203.0.113", "203.0.113.256", "2001:db8::1", "one.example"]) {
      assert.isFalse(isZone({ ...web, address }), address);
    }
    const six = { ...web, _tag: "AAAA" };
    assert.isTrue(isZone({ ...six, address: "2001:DB8::1" }));
    assert.isFalse(isZone({ ...six, address: "203.0.113.1" }));
    for (const host of ["", "www.", "a b", "*www", "@.www", "a..b"]) assert.isFalse(isZone({ ...web, host }), host);
    assert.isFalse(isZone({ ...web, ttl: 0 }));
    const frame = { _tag: "Frame", host: "@", ttl: 3600 };
    assert.isTrue(isZone({ ...frame, url: "https://example.org/" }));
    assert.isFalse(isZone({ ...frame, url: "javascript:alert(1)" }));
  });

  it("have nothing beside an alias", () => {
    assert.isTrue(isZone(alias, { ...web, host: "mail" }));
    assert.isFalse(isZone(alias, web));
    assert.isFalse(isZone(alias, { ...alias, target: "example.net" }));
  });
});

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a record.
const record = Schema.decodeSync(ZoneRecord);
const old = record(web);
const other = record({ ...web, host: "mail" });
const next = record({ ...web, address: "203.0.113.2" });

describe("A change of records", () => {
  it("is what makes the second of the first, and leads back to it", () => {
    const change = differenceOf([old, other], [other, next]);
    assert.deepStrictEqual(change, { removed: [old], added: [next] });
    assert.deepStrictEqual(changed([old, other], change), [other, next]);
    const more = { removed: [other], added: [] };
    assert.sameDeepMembers([...before(changed([other, next], more), [more, change])], [old, other]);
  });

  it("says in short what it does, once for each name", () => {
    assert.deepStrictEqual(outlineOf({ removed: [old], added: [next] }), { way: "changed", named: ["A www"] });
    assert.deepStrictEqual(outlineOf({ removed: [], added: [next, other] }), {
      way: "added",
      named: ["A www", "A mail"],
    });
    const frame = record({ _tag: "Frame", host: "@", ttl: 3600, url: "https://example.org/" });
    assert.deepStrictEqual(outlineOf({ removed: [frame], added: [] }), { way: "removed", named: ["URL @"] });
  });
});

describe("A record beside others", () => {
  it("is there once, however long it is remembered, and alone if it is an alias", () => {
    const again = record({ ...web, ttl: 60 });
    const there = record(alias);
    assert.deepStrictEqual(hindering([old, other], again), [old]);
    assert.deepStrictEqual(hindering([old, other], next), []);
    assert.deepStrictEqual(hindering([there, other], next), [there]);
    assert.deepStrictEqual(hindering([old, next, other], there), [old, next]);
  });
});

describe("What a record is for", () => {
  it("is known by its name and by what it says", () => {
    const text = (host: string, says: string) => record({ _tag: "TXT", host, ttl: 3600, text: says });
    const uses = [
      [old, "website"],
      [record({ ...web, host: "@" }), "website"],
      [record(alias), "website"],
      [other, "mail"],
      [record({ _tag: "MX", host: "@", ttl: 3600, target: "mail.example.org", priority: 10 }), "mail"],
      [text("@", "v=spf1 mx -all"), "mail"],
      [text("k1._domainkey", "v=DKIM1; p=abc"), "mail"],
      [text("_dmarc", "v=DMARC1; p=none"), "mail"],
      [text("@", "site-verification=abc"), "other"],
      [record({ ...web, host: "shop" }), "other"],
    ] as const;
    for (const [of, use] of uses) assert.strictEqual(useOf(of), use, `${of._tag} ${of.host}`);
  });
});

const areForwards = (...forwards: ReadonlyArray<object>) =>
  Result.isSuccess(Schema.decodeUnknownResult(ForwardsInput)({ forwards }));

const to = (mailbox: string, target: string) => ({ mailbox, target: Email.make(target) });

describe("The forwards of a domain", () => {
  const toAda = { mailbox: "info", target: "ada@example.org" };

  it("send one name to several addresses, but to each only once", () => {
    assert.isTrue(areForwards(toAda, { ...toAda, target: "grace@example.org" }, { ...toAda, mailbox: "*" }));
    assert.isFalse(areForwards(toAda, { ...toAda, mailbox: "INFO" }));
    assert.isFalse(areForwards({ ...toAda, mailbox: "a@b" }));
  });

  it("are counted by the addresses that they are for", () => {
    const all = [to("info", "ada@example.org"), to("info", "grace@example.org"), to("*", "ada@example.org")];
    assert.deepStrictEqual(forwardedBy(all), ["info", "*"]);
  });
});
