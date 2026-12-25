import { assert, describe, it } from "@effect/vitest";
import { Array, Schema, String } from "effect";

import { HostName } from "#domain/Text";
import { recordKey, ZoneRecord } from "#domain/Zone";
import * as ZoneFile from "#domain/ZoneFile";

const name = HostName.make("example.com");
// oxlint-disable-next-line effecttsgo/schema-sync -- What tests write here is a record.
const record = Schema.decodeSync(ZoneRecord);
const { usualTtl } = ZoneFile;

const kept = [
  record({ _tag: "A", host: "@", ttl: 3600, address: "203.0.113.7" }),
  record({ _tag: "AAAA", host: "@", ttl: 3600, address: "2001:db8::7" }),
  record({ _tag: "CNAME", host: "www", ttl: 300, target: "example.com" }),
  record({ _tag: "MX", host: "@", ttl: 3600, target: "mail.example.net", priority: 10 }),
  record({ _tag: "TXT", host: "note", ttl: 3600, text: 'says "hello"; and a \\ too' }),
  record({ _tag: "TXT", host: "k1._domainkey", ttl: 3600, text: `v=DKIM1; p=${String.repeat(110)("MIIB")}` }),
  record({ _tag: "SRV", host: "_sip._tcp", ttl: 3600, target: "sip.example.net", priority: 1, weight: 2, port: 5060 }),
];

const reads = (text: string) => {
  const { records, skipped } = ZoneFile.read(name, text);
  return { records: Array.map(records, (each) => `${each.ttl} ${recordKey(each)}`), skipped };
};

describe("A zone file", () => {
  it("gives back all that was written to it", () => {
    const text = ZoneFile.write(name, kept, []);
    assert.deepStrictEqual(ZoneFile.read(name, text), { records: kept, skipped: [] });
    // No name server takes a text in one part that is longer.
    for (const [part] of String.matchAll(/"(?:[^"\\]|\\.)*"/gu)(text)) assert.isAtMost(part.length, 257);
  });

  it("only tells of what other name servers do not know, in lines of its own", () => {
    const blog = record({ _tag: "Redirect", host: "blog", ttl: 3600, url: "https://example.org/", isPermanent: true });
    const text = ZoneFile.write(name, [blog], ['CAA @ 0 issue "ca.example"\n@ IN A 203.0.113.66']);
    assert.deepStrictEqual(ZoneFile.read(name, text), { records: [], skipped: [] });
    assert.include(text, "; blog -> https://example.org/");
    assert.include(text, "; CAA @ 0 issue");
  });

  it("is read as name servers write it", () => {
    const text = `
; what the old provider had
$ORIGIN example.com.
$TTL 1h
@        IN SOA ns1.example.net. root.example.com. (
              2026010101 ; the serial
              7200 3600 1209600 3600 )
         IN NS  ns1.example.net.
         IN A   203.0.113.7
         IN MX  10 mail
WWW 1d30m IN CNAME @
mail     IN 600 A 203.0.113.8
note     TXT "two " "parts"
$ORIGIN shop.example.com.
@        A 203.0.113.9
cart     A 203.0.113.9`;
    assert.deepStrictEqual(reads(text), {
      records: [
        "3600 A @ 203.0.113.7",
        "3600 MX @ mail.example.com",
        "88200 CNAME www example.com",
        "600 A mail 203.0.113.8",
        "3600 TXT note two parts",
        "3600 A shop 203.0.113.9",
        "3600 A cart.shop 203.0.113.9",
      ],
      skipped: [
        "@ IN SOA ns1.example.net. root.example.com. 2026010101 7200 3600 1209600 3600",
        "IN NS ns1.example.net.",
      ],
    });
  });

  // A pattern that can split digits in many ways takes twice as long for each one more, and a tab stands still.
  it("is read at once, whatever a word of it looks like", { timeout: 1000 }, () => {
    const word = `${String.repeat(30)("0")}x`;
    const before = performance.now();
    assert.deepStrictEqual(reads(`www ${word} A 203.0.113.7`).records, []);
    assert.deepStrictEqual(reads(`$TTL ${word}\nwww 1h30m A 203.0.113.7`).records, ["5400 A www 203.0.113.7"]);
    assert.isBelow(performance.now() - before, 500);
  });

  it("says which of its lines are nothing that can be kept, and takes each record once", () => {
    const wrong = [
      "www A 203.0.113.256",
      "other.example.net. A 203.0.113.7",
      "mail MX ten mail.example.net.",
      "@ CAA 0",
      "<script>",
    ];
    assert.deepStrictEqual(reads(Array.join([...wrong, "@ A 203.0.113.7", "example.com. A 203.0.113.7"], "\n")), {
      records: [`${usualTtl} A @ 203.0.113.7`],
      skipped: wrong,
    });
    assert.deepStrictEqual(reads(""), { records: [], skipped: [] });
  });
});
