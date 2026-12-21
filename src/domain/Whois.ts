/** What the registry of an extension says of a name: whether somebody has it, since when and until when. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { HostName } from "./Text.ts";

/** A text of the registry. It is shown as it is, and never read as markup. */
const Said = Schema.String.check(Schema.isMaxLength(300));

export const DomainRecord = Schema.Union([
  /** The registry does not know the name. */
  Schema.TaggedStruct("Unregistered", { name: HostName }),
  /** What an RDAP server says, in parts. Most registries hide who has a name. */
  Schema.TaggedStruct("Registered", {
    name: HostName,
    registrar: Schema.NullOr(Said),
    registrant: Schema.NullOr(Said),
    registeredOn: Schema.NullOr(CalendarDate),
    changedOn: Schema.NullOr(CalendarDate),
    expiresOn: Schema.NullOr(CalendarDate),
    /** Such as `client transfer prohibited`, as RFC 8056 names them. */
    statuses: Schema.Array(Said).check(Schema.isMaxLength(40)),
    nameservers: Schema.Array(HostName).check(Schema.isMaxLength(40)),
    /** Whether the answers of its name servers are signed (DNSSEC). */
    isSigned: Schema.Boolean,
  }),
  /** What a WHOIS server answers, as it wrote it. */
  Schema.TaggedStruct("Written", { name: HostName, text: Schema.String.check(Schema.isMaxLength(64 * 1024)) }),
  /** Nobody knows where to ask about the name, or the registry did not answer. */
  Schema.TaggedStruct("Unknown", { name: HostName }),
]);
export type DomainRecord = typeof DomainRecord.Type;
