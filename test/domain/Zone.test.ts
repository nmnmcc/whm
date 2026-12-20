import { assert, describe, it } from "@effect/vitest";
import { Result, Schema } from "effect";

import { ForwardsInput, ZoneInput } from "#domain/Zone";

const isZone = (...records: ReadonlyArray<object>) =>
  Result.isSuccess(Schema.decodeUnknownResult(ZoneInput)({ records }));

const web = { _tag: "A", host: "www", ttl: 3600, address: "203.0.113.1" };
const alias = { _tag: "CNAME", host: "WWW", ttl: 3600, target: "example.org" };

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

const areForwards = (...forwards: ReadonlyArray<object>) =>
  Result.isSuccess(Schema.decodeUnknownResult(ForwardsInput)({ forwards }));

describe("The forwards of a domain", () => {
  const toAda = { mailbox: "info", target: "ada@example.org" };

  it("send one name to several addresses, but to each only once", () => {
    assert.isTrue(areForwards(toAda, { ...toAda, target: "grace@example.org" }, { ...toAda, mailbox: "*" }));
    assert.isFalse(areForwards(toAda, { ...toAda, mailbox: "INFO" }));
    assert.isFalse(areForwards({ ...toAda, mailbox: "a@b" }));
  });
});
