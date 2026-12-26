import { assert, describe, it } from "@effect/vitest";
import { Array, Schema } from "effect";

import { ServiceId } from "#domain/Ids";
import { passingOn, redirecting, SiteLead } from "#domain/SiteLeads";
import { namesAt } from "#domain/SiteMail";
import { HostName } from "#domain/Text";
import { changed, Forward, shortly, valueOf, ZoneRecord } from "#domain/Zone";

const site = HostName.make("shop.example");

// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a record.
const record = Schema.decodeSync(ZoneRecord);
// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a forward.
const forward = Schema.decodeSync(Forward);

const mailbox = (address: string) => ({ address, usedMegabytes: 0, quotaMegabytes: null, suspended: false });

const told = Array.map((one: ZoneRecord) => `${shortly(one)} ${valueOf(one)}`);

const old = [
  record({ _tag: "A", host: "@", ttl: 3600, address: "203.0.113.1" }),
  record({ _tag: "CNAME", host: "www", ttl: 3600, target: "elsewhere.example" }),
  record({ _tag: "A", host: "vpn", ttl: 3600, address: "203.0.113.2" }),
  record({ _tag: "TXT", host: "@", ttl: 3600, text: "owner=lena" }),
  record({ _tag: "MX", host: "@", ttl: 3600, priority: 10, target: "mx.elsewhere.example" }),
];

describe("A domain that leads on to a website", () => {
  it("sends on whoever visits it, and keeps what has nothing to do with that", () => {
    const after = changed(old, redirecting(old, site, "permanent"));
    assert.deepStrictEqual(told(after), [
      "A vpn 203.0.113.2",
      "TXT @ owner=lena",
      "MX @ mx.elsewhere.example",
      "URL @ https://shop.example/",
      "URL www https://shop.example/",
    ]);
  });

  it("changes nothing once it does so, and only how once that is wanted in another way", () => {
    const after = changed(old, redirecting(old, site, "permanent"));
    assert.deepStrictEqual(redirecting(after, site, "permanent"), { removed: [], added: [] });
    const { added, removed } = redirecting(after, site, "temporary");
    assert.deepStrictEqual([added.length, removed.length], [2, 2]);
  });

  it("passes the mail to each name on to the same name, wherever that went before", () => {
    const kept = forward({ mailbox: "boss", target: "boss@elsewhere.example" });
    const gone = forward({ mailbox: "info", target: "old@elsewhere.example" });
    const { added, removed } = passingOn([gone, kept], site, ["info", "sales"]);
    assert.deepStrictEqual(removed, [gone]);
    assert.deepStrictEqual(added, [
      forward({ mailbox: "info", target: "info@shop.example" }),
      forward({ mailbox: "sales", target: "sales@shop.example" }),
    ]);
    assert.deepStrictEqual(passingOn([...added, kept], site, ["info", "sales"]), { removed: [], added: [] });
  });

  it("knows the names of the mailboxes and forwards of the website, and of no other domain there", () => {
    assert.deepStrictEqual(
      namesAt(site, {
        mailboxes: Array.map(["info@shop.example", "info@other.example", "sales@shop.example"], mailbox),
        forwards: [
          forward({ mailbox: "sales", target: "a@example.org" }),
          forward({ mailbox: "hi", target: "b@example.org" }),
        ],
      }),
      ["info", "sales", "hi"],
    );
  });

  it("goes somewhere, or it is no such domain", () => {
    const isLead = Schema.is(SiteLead);
    const serviceId = ServiceId.make("018f2b1c-0000-7000-8000-000000000000");
    assert.isTrue(isLead({ serviceId, web: null, mail: true }));
    assert.isFalse(isLead({ serviceId, web: null, mail: false }));
  });
});
