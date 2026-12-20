/** Where the names below a domain lead, as far as its registrar answers for them. */
import { Array, Option, Schema, SchemaTransformation, String, Struct } from "effect";

import { expects } from "./Problem.ts";
import { Email, HostName, Line, WebAddress } from "./Text.ts";

const folded = SchemaTransformation.transform<string, string>({
  decode: (text) => String.toLowerCase(String.trim(String.normalize("NFKC")(text))),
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

/** The records that a domain shall have. Those that wsctl does not know stay. */
export const ZoneInput = Schema.Struct({
  records: zone.check(
    // Whoever asks for an alias is told of nothing else, so other records beside it would be lost.
    Schema.makeFilter((records) => {
      const of = (host: string) => Array.filter(records, (record) => record.host === host);
      return Array.every(records, ({ _tag, host }) => _tag !== "CNAME" || of(host).length === 1);
    }, expects("alias_alone")),
  ),
});
export type ZoneInput = typeof ZoneInput.Type;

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

/** What the registrar says of the mail of a domain. */
export const Forwarding = Schema.Struct({
  isServed,
  /** Nothing if the registrar keeps none as long as the domain uses other name servers. */
  forwards: Schema.NullOr(Schema.Array(Forward)),
});
export type Forwarding = typeof Forwarding.Type;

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
export const OwnHosts = Schema.Struct({ hosts: Schema.NullOr(Schema.Array(HostInput)) });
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
