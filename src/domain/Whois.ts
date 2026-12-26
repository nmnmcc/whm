/**
 * What the registry of an extension says of a name: whether somebody has it, since when and until when. Whoever wants
 * one that is taken can have it watched, and is told once it is free.
 */
import { Array, Schema } from "effect";

import { addDays, CalendarDate, isAfter } from "./CalendarDate.ts";
import { HostName, isGeneric } from "./Text.ts";

/** A text of the registry. It is shown as it is, and never read as markup. */
const Said = Schema.String.check(Schema.isMaxLength(300));

/** So many characters of an answer are shown. */
export const longestAnswer = 64 * 1024;

const whole = {
  /** All that the registry has answered, as it wrote it. */
  answer: Schema.String.check(Schema.isMaxLength(longestAnswer)),
  askedAt: Schema.DateTimeUtc,
};

export const DomainRecord = Schema.Union([
  /** The registry does not know the name. */
  Schema.TaggedStruct("Unregistered", { name: HostName }),
  /** What an RDAP server says, in parts. Most registries hide who has a name. */
  Schema.TaggedStruct("Registered", {
    name: HostName,
    ...whole,
    registrar: Schema.NullOr(Said),
    /** Where the registrar hears of misuse, which is an e-mail address where registries keep to their rules. */
    abuseContact: Schema.NullOr(Said),
    registrant: Schema.NullOr(Said),
    registeredOn: Schema.NullOr(CalendarDate),
    changedOn: Schema.NullOr(CalendarDate),
    /** When it went to another registrar last. */
    transferredOn: Schema.NullOr(CalendarDate),
    expiresOn: Schema.NullOr(CalendarDate),
    /** Such as `client transfer prohibited`, as RFC 8056 names them. */
    statuses: Schema.Array(Said).check(Schema.isMaxLength(40)),
    nameservers: Schema.Array(HostName).check(Schema.isMaxLength(40)),
    /** Whether the answers of its name servers are signed (DNSSEC). */
    isSigned: Schema.Boolean,
  }),
  /** What a WHOIS server answers. Each writes it in its own way, so there are no parts of it. */
  Schema.TaggedStruct("Written", { name: HostName, ...whole }),
  /** Nobody knows where to ask about the name, or the registry did not answer. */
  Schema.TaggedStruct("Unknown", { name: HostName }),
]);
export type DomainRecord = typeof DomainRecord.Type;

/** So many names can be watched for one account. */
export const mostWatched = 50;

/** A name that somebody else has, and that is wanted once it is free. */
export const WatchedName = Schema.Struct({ name: HostName, since: Schema.DateTimeUtc });
export type WatchedName = typeof WatchedName.Type;

/** What hinders a registry from letting a name go to another registrar, in its words. */
const locks = ["client transfer prohibited", "server transfer prohibited", "pending transfer"];
const endings = ["redemption period", "pending delete"];

/** So many days after its registration or its last transfer a name stays where it is, by the rules of ICANN. */
const settling = 60;

/** One thing that decides whether a name can go to another registrar today. */
export interface TransferCheck {
  readonly check: "expiry" | "lock" | "registered" | "transferred";
  readonly day: CalendarDate | null;
  /** What the registry says that keeps the name. */
  readonly hindrances: ReadonlyArray<string>;
  readonly isPassed: boolean;
}

/** Whether a name can go to another registrar today, as far as its registry tells. */
export const transferChecks = (
  { expiresOn, name, registeredOn, statuses, transferredOn }: Extract<DomainRecord, { readonly _tag: "Registered" }>,
  today: CalendarDate,
): ReadonlyArray<TransferCheck> => {
  const byStatus = (check: "expiry" | "lock", day: CalendarDate | null, hindering: ReadonlyArray<string>) => {
    const hindrances = Array.intersection(statuses, hindering);
    return { check, day, hindrances, isPassed: Array.isReadonlyArrayEmpty(hindrances) };
  };
  const byDay = (check: "registered" | "transferred", day: CalendarDate | null) => ({
    check,
    day,
    hindrances: [],
    // The registry of a country has rules of its own.
    isPassed: day === null || !isGeneric(name) || !isAfter(addDays(day, settling), today),
  });
  return [
    byStatus("lock", null, locks),
    byDay("registered", registeredOn),
    byDay("transferred", transferredOn),
    byStatus("expiry", expiresOn, endings),
  ];
};
