/** Where the names below a domain lead, as far as its registrar answers for them. */
import { Array, Equal, Option, Schema, SchemaTransformation, String, Struct } from "effect";

import { awaiting } from "./ForwardConsents.ts";
import { expects } from "./Problem.ts";
import { Email, HostName, Line, WebAddress } from "./Text.ts";
import { normalized } from "./Unicode.ts";

const folded = SchemaTransformation.transform<string, string>({
  decode: (text) => String.toLowerCase(String.trim(normalized("NFKC")(text))),
  encode: (text) => text,
});

export const Ipv4 = Schema.String.pipe(Schema.decode(folded))
  .check(Schema.isPattern(/^((25[0-5]|2[0-4]\d|1?\d?\d)(\.(?!$)|$)){4}$/, expects("ipv4_address")))
  .pipe(Schema.brand("Ipv4"));
export type Ipv4 = typeof Ipv4.Type;

export const Ipv6 = Schema.String.pipe(Schema.decode(folded))
  .check(
    Schema.makeFilter(
      (text) => /^[0-9a-f:.]+$/.test(text) && URL.canParse(`http://[${text}]/`),
      expects("ipv6_address"),
    ),
  )
  .pipe(Schema.brand("Ipv6"));
export type Ipv6 = typeof Ipv6.Type;

const part = "[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?";

/** A name before the domain, such as `www` or `_sip._tcp`. `@` is the domain itself, and `*` whatever has no record. */
const Before = Schema.String.pipe(Schema.decode(folded)).check(
  Schema.isMaxLength(200),
  Schema.isPattern(new RegExp(`^(@|\\*|(\\*\\.)?${part}(\\.${part})*)$`), expects("host")),
);

const Whole = (least: number, most: number) => Schema.Int.check(Schema.isBetween({ minimum: least, maximum: most }));
const Port = Whole(0, 65_535);

const ofAll = {
  host: Before,
  /** For how many seconds others may remember it. */
  ttl: Whole(60, 604_800),
};

/** An entry of the domain name system, or an address on the web to which the registrar sends those who ask for a name. */
export const ZoneRecord = Schema.TaggedUnion({
  A: { ...ofAll, address: Ipv4 },
  AAAA: { ...ofAll, address: Ipv6 },
  CNAME: { ...ofAll, target: HostName },
  MX: { ...ofAll, target: HostName, priority: Port },
  TXT: { ...ofAll, text: Line },
  SRV: { ...ofAll, target: HostName, priority: Port, weight: Port, port: Port },
  /** Leads on to another address, for good or for now. */
  Redirect: { ...ofAll, url: WebAddress, isPermanent: Schema.Boolean },
  /** Shows another address within a frame. */
  Frame: { ...ofAll, url: WebAddress },
});
export type ZoneRecord = typeof ZoneRecord.Type;

export const RecordKind = Schema.Literals(Struct.keys(ZoneRecord.cases));
export type RecordKind = typeof RecordKind.Type;

const zone = Schema.Array(ZoneRecord).check(Schema.isMaxLength(200));

/**
 * The records beside which another cannot stand. Whoever asks for an alias is told of nothing else, so other records of
 * its name would be lost, and nothing is there twice.
 */
export const hindering = (records: ReadonlyArray<ZoneRecord>, wanted: ZoneRecord): ReadonlyArray<ZoneRecord> =>
  Array.filter(
    records,
    (record) =>
      record.host === wanted.host &&
      (record._tag === "CNAME" || wanted._tag === "CNAME" || recordKey(record) === recordKey(wanted)),
  );

/** The records that a domain shall have. Those that wsctl does not know stay. */
export const ZoneInput = Schema.Struct({
  records: zone.check(
    Schema.makeFilter(
      (records) => Array.every(records, (record) => record._tag !== "CNAME" || hindering(records, record).length === 1),
      expects("alias_alone"),
    ),
  ),
});
export type ZoneInput = typeof ZoneInput.Type;

/** What becomes of the records of a domain. All that it does not name stays as it is. */
export const ZoneChange = Schema.Struct({
  /** Records that go, each as it is now. If one of them is not there as it is given, nothing is changed. */
  removed: zone,
  added: zone,
});
export type ZoneChange = typeof ZoneChange.Type;

const without = (records: ReadonlyArray<ZoneRecord>, others: ReadonlyArray<ZoneRecord>) =>
  Array.filter(records, (record) => !Array.some(others, (other) => Equal.equals(other, record)));

/** What makes the second records of the first. */
export const differenceOf = (before: ReadonlyArray<ZoneRecord>, after: ReadonlyArray<ZoneRecord>): ZoneChange => ({
  removed: without(before, after),
  added: without(after, before),
});

/** What records are after a change. */
export const changed = (records: ReadonlyArray<ZoneRecord>, { added, removed }: ZoneChange) => [
  ...without(records, removed),
  ...added,
];

/** What records were before some changes, the latest of which comes first, as far as nobody else has changed them. */
export const before = (records: ReadonlyArray<ZoneRecord>, changes: ReadonlyArray<ZoneChange>) =>
  Array.reduce(changes, records, (now, { added, removed }) =>
    changed(now, { removed: added, added: without(removed, now) }),
  );

/** The kind of a record as people write it. What only the registrar leads on has none in the domain name system. */
export const typeOf = ({ _tag }: ZoneRecord): string => (_tag === "Redirect" || _tag === "Frame" ? "URL" : _tag);

/** A record in short, such as `A www`. */
export const shortly = (record: ZoneRecord): string => `${typeOf(record)} ${record.host}`;

/** What a record says of its name, as tables show it. */
export const valueOf: (record: ZoneRecord) => string = ZoneRecord.match({
  A: ({ address }) => address,
  AAAA: ({ address }) => address,
  CNAME: ({ target }) => target,
  MX: ({ target }) => target,
  TXT: ({ text }) => text,
  SRV: ({ port, target, weight }) => `${weight} ${port} ${target}`,
  Redirect: ({ url }) => url.href,
  Frame: ({ url }) => url.href,
});

/** What tells a record from all others of its domain, as nothing is there twice. */
export const recordKey = (record: ZoneRecord): string => `${shortly(record)} ${valueOf(record)}`;

/** What a change does, and to which records. One that takes the place of another of its kind and name counts once. */
export const outlineOf = ({ added, removed }: ZoneChange) =>
  ({
    way: removed.length === 0 ? "added" : added.length === 0 ? "removed" : "changed",
    named: Array.dedupe(Array.map([...removed, ...added], shortly)),
  }) as const;
export type ZoneOutline = ReturnType<typeof outlineOf>;

const mailHosts = ["autoconfig", "autodiscover", "imap", "mail", "mx", "pop", "pop3", "smtp", "webmail"];

/** What records are kept for, by what they say. */
export const RecordUse = Schema.Literals(["website", "mail", "other"]);
export type RecordUse = typeof RecordUse.Type;

export const useOf = (record: ZoneRecord): RecordUse => {
  const [first] = String.split(record.host, ".");
  if (
    record._tag === "MX" ||
    (record._tag === "TXT" && /^v=(spf1|dkim1|dmarc1)\b/i.test(record.text)) ||
    Array.contains(mailHosts, first) ||
    /^_(autodiscover|caldavs?|carddavs?|imaps?|pop3s?|smtps?|submissions?)\._tcp/.test(record.host)
  ) {
    return "mail";
  }
  return (record.host === "@" || record.host === "www") && record._tag !== "TXT" ? "website" : "other";
};

/** Whether the domain uses the name servers of the registrar. Elsewhere nothing has an effect that the registrar keeps for it. */
const isServed = Schema.Boolean;

/** What the registrar says of a domain whose names it answers for. */
export const Zone = Schema.Struct({
  isServed,
  /** Nothing if the registrar keeps none as long as the domain uses other name servers. */
  records: Schema.NullOr(Schema.Array(ZoneRecord)),
  /** Records of kinds that wsctl does not change, in one line each. */
  others: Schema.Array(Schema.String),
});
export type Zone = typeof Zone.Type;

/** The same for whoever edits it, with the kinds of records that the registrar keeps. */
export const ZoneView = Schema.Struct({ ...Zone.fields, kinds: Schema.Array(RecordKind) });
export type ZoneView = typeof ZoneView.Type;

/** What other name servers answer for a record. */
export const Compared = Schema.Struct({
  record: ZoneRecord,
  /** What they say of the same name and kind. Nothing if none of them answered. */
  found: Schema.NullOr(Schema.Array(ZoneRecord)),
});
export type Compared = typeof Compared.Type;

/** Whether they say what the record does, beside whatever else they say. For how long it is remembered does not matter. */
export const isAnswered = ({ found, record }: Compared): boolean =>
  found !== null && Array.some(found, (other) => Equal.equals({ ...other, ttl: record.ttl }, record));

/** Sends the mail for an address of the domain to another. `*` stands for all that have no other target. */
export const Forward = Schema.Struct({
  mailbox: Schema.String.pipe(Schema.decode(folded)).check(
    Schema.isPattern(/^(\*|[a-z0-9!#$%&'+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'+/=?^_`{|}~-]+)*)$/, expects("mailbox")),
    Schema.isMaxLength(64),
  ),
  target: Email,
});
export type Forward = typeof Forward.Type;

export const ForwardsInput = Schema.Struct({
  forwards: Schema.Array(Forward).check(
    Schema.isMaxLength(100),
    Schema.makeFilter(
      (all) => Array.dedupeWith(all, (a, b) => a.mailbox === b.mailbox && a.target === b.target).length === all.length,
      expects("unique"),
    ),
  ),
});
export type ForwardsInput = typeof ForwardsInput.Type;

/** What becomes of the forwards of a domain, in the same way as with its records. */
export const ForwardsChange = Schema.Struct({
  removed: ForwardsInput.fields.forwards,
  added: ForwardsInput.fields.forwards,
});
export type ForwardsChange = typeof ForwardsChange.Type;

/** What the registrar says of the mail of a domain. */
export const Forwarding = Schema.Struct({
  isServed,
  /** Nothing if the registrar keeps none as long as the domain uses other name servers. */
  forwards: Schema.NullOr(Schema.Array(Forward)),
});
export type Forwarding = typeof Forwarding.Type;

/** The same with what waits for whoever would read it. */
export const ForwardingView = Schema.Struct({ ...Forwarding.fields, ...awaiting });
export type ForwardingView = typeof ForwardingView.Type;

/** The addresses whose mail goes on to others. Each has as many forwards as it has targets. */
export const forwardedBy = (forwards: ReadonlyArray<Forward>): ReadonlyArray<string> =>
  Array.dedupe(Array.map(forwards, ({ mailbox }) => mailbox));

const addresses = Schema.Array(Schema.Union([Ipv4, Ipv6])).check(Schema.isMinLength(1), Schema.isMaxLength(10));

/** A name server below the domain itself, whose addresses the registry has to tell. */
export const Host = Schema.Struct({ name: HostName, addresses });
export type Host = typeof Host.Type;

/** What such a name server is called before the name of its domain, such as `ns1`. */
export const HostLabel = Schema.String.pipe(Schema.decode(folded))
  .check(
    Schema.isMaxLength(63),
    Schema.isPattern(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/, expects("host")),
  )
  .pipe(Schema.brand("HostLabel"));
export type HostLabel = typeof HostLabel.Type;

export const HostInput = Schema.Struct({ label: HostLabel, addresses });
export type HostInput = typeof HostInput.Type;

/** The name servers below a domain. Nothing if its registrar has no list of them. */
export const OwnHosts = Schema.Struct({
  hosts: Schema.NullOr(
    Schema.Array(
      Schema.Struct({
        ...HostInput.fields,
        /** How many domains of the account use it. */
        domains: Schema.Int,
      }),
    ),
  ),
});
export type OwnHosts = typeof OwnHosts.Type;

export const hostBelow = (label: HostLabel, domain: HostName): HostName => HostName.make(`${label}.${domain}`);

/** What a name server is called before the name of its domain, if it is below that. */
export const labelOf = (name: HostName, domain: HostName): Option.Option<HostLabel> =>
  String.endsWith(`.${domain}`)(name)
    ? Schema.decodeOption(HostLabel)(String.slice(0, -domain.length - 1)(name))
    : Option.none();

/** The name of a registrar at the registry of the United Kingdom. */
export const RegistryTag = Schema.String.pipe(
  Schema.decode(
    SchemaTransformation.transform<string, string>({
      decode: (text) => String.toUpperCase(String.trim(text)),
      encode: (text) => text,
    }),
  ),
).check(Schema.isPattern(/^[A-Z0-9][A-Z0-9-]{1,15}$/, expects("registry_tag")));
export type RegistryTag = typeof RegistryTag.Type;
