/**
 * What registries say of names, asked without a registrar between: whether a
 * name is free where no registrar can tell, and who has one that is taken.
 * Staff can say where to ask for each extension; otherwise wsctl asks the RDAP
 * server that IANA lists for its top-level domain.
 */
import { Array, Effect, Option, pipe, Schema, Stream, String } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { Lookup } from "#domain/Extensions";
import { type Extension, extensionOf, HostName } from "#domain/Text";
import type { DomainRecord } from "#domain/Whois";

import { Database } from "./database/Database.ts";
import { isSuccess, json } from "./modules/Http.ts";
import { type ModuleError, unreachable } from "./modules/ModuleError.ts";
import { Registries } from "./modules/Registries.ts";
import { inquiry } from "./Operation.ts";

/** A domain as RDAP describes it (RFC 9083), as far as it is shown here. */
const RdapDomain = Schema.Struct({
  status: Schema.optionalKey(Schema.Array(Schema.String)),
  events: Schema.optionalKey(Schema.Array(Schema.Struct({ eventAction: Schema.String, eventDate: Schema.String }))),
  entities: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        roles: Schema.optionalKey(Schema.Array(Schema.String)),
        vcardArray: Schema.optionalKey(Schema.Tuple([Schema.String, Schema.Array(Schema.Array(Schema.Unknown))])),
      }),
    ),
  ),
  nameservers: Schema.optionalKey(Schema.Array(Schema.Struct({ ldhName: Schema.String }))),
  secureDNS: Schema.optionalKey(Schema.Struct({ delegationSigned: Schema.optionalKey(Schema.Boolean) })),
});
type RdapDomain = typeof RdapDomain.Type;

/** The entry of a vCard in jCard (RFC 7095) that holds the name of a person or an organisation. */
const FormattedName = Schema.Tuple([Schema.Literal("fn"), Schema.Unknown, Schema.Unknown, Schema.String]);

const said = (text: string) => String.slice(0, 300)(String.trim(text));

/** The name of whoever has a role, if the registry shows it. */
const nameIn = ({ entities = [] }: RdapDomain, role: string): string | null =>
  pipe(
    Array.findFirst(entities, ({ roles = [] }) => Array.contains(roles, role)),
    Option.flatMap(({ vcardArray }) =>
      Array.findFirst(vcardArray?.[1] ?? [], (entry) => Schema.decodeUnknownOption(FormattedName)(entry)),
    ),
    Option.map(([, , , name]) => said(name)),
    Option.filter(String.isNonEmpty),
    Option.getOrNull,
  );

/** The day of an event, as the registry wrote it. */
const dayOf = ({ events = [] }: RdapDomain, action: string): CalendarDate | null =>
  pipe(
    Array.findFirst(events, ({ eventAction }) => eventAction === action),
    Option.flatMap(({ eventDate }) => Schema.decodeOption(CalendarDate)(String.slice(0, 10)(eventDate))),
    Option.getOrNull,
  );

const recordOf = (name: HostName, domain: RdapDomain): DomainRecord => ({
  _tag: "Registered",
  name,
  registrar: nameIn(domain, "registrar"),
  registrant: nameIn(domain, "registrant"),
  registeredOn: dayOf(domain, "registration"),
  changedOn: dayOf(domain, "last changed"),
  transferredOn: dayOf(domain, "transfer"),
  expiresOn: dayOf(domain, "expiration"),
  statuses: Array.take(Array.map(domain.status ?? [], said), 40),
  nameservers: pipe(
    domain.nameservers ?? [],
    Array.map(({ ldhName }) => Schema.decodeOption(HostName)(ldhName)),
    Array.getSomes,
    Array.take(40),
  ),
  isSigned: domain.secureDNS?.delegationSigned ?? false,
});

/** Asks the server of a registry, and reads what it says. */
const ask = Effect.fnUntraced(function* (
  name: HostName,
  lookup: Lookup,
): Effect.fn.Return<DomainRecord, ModuleError, Registries> {
  const registries = yield* Registries;
  if (lookup._tag === "rdap") {
    const answer = yield* registries.rdap(lookup.server, name);
    if (answer.status === 404) return { _tag: "Unregistered", name };
    if (!isSuccess(answer)) return yield* unreachable(`The registry answered with status ${answer.status}.`);
    return recordOf(name, yield* json(RdapDomain)(answer));
  }
  const text = yield* registries.whois(lookup.server, name);
  const lower = String.toLowerCase(text);
  if (String.includes(String.toLowerCase(lookup.free))(lower)) return { _tag: "Unregistered", name };
  // An answer that names neither is none, such as one that refuses to say more today.
  return String.includes(name)(lower)
    ? { _tag: "Written", name, text }
    : yield* unreachable("The answer does not name the domain.");
});

/** Where to ask about names of an extension: where staff said, or else the RDAP server of its top-level domain. */
const lookupOf = Effect.fn("Whois.lookupOf")(function* (extension: Extension) {
  const { read } = yield* Database;
  const registries = yield* Registries;
  const own = yield* inquiry(read.query.tlds.findFirst({ columns: { lookup: true }, where: { tld: extension } })).pipe(
    Effect.map((found) => Option.fromNullishOr(found?.lookup)),
  );
  if (Option.isSome(own)) return own;
  const server = yield* registries.rdapServer(Array.lastNonEmpty(String.split(extension, ".")));
  return Option.map(server, (address): Lookup => ({ _tag: "rdap", server: address }));
});

/** Whether there is a registry to ask about names of an extension. */
export const isKnown = (extension: Extension) =>
  lookupOf(extension).pipe(
    Effect.map(Option.isSome),
    Effect.catchTag("ModuleError", (error) =>
      Effect.as(Effect.logWarning("Nobody told where to ask about an extension.", extension, error), false),
    ),
  );

/** What the registry says of a name. Without an answer, the record is `Unknown`. */
export const record = Effect.fn("Whois.record")(function* (name: HostName) {
  return yield* Effect.transposeOption(Option.map(extensionOf(name), lookupOf)).pipe(
    Effect.map(Option.flatten),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeed<DomainRecord>({ _tag: "Unknown", name }),
        onSome: (server) => ask(name, server),
      }),
    ),
    Effect.catchTag("ModuleError", (error) =>
      Effect.as(Effect.logWarning("A registry did not tell about a name.", name, error), {
        _tag: "Unknown",
        name,
      } as const),
    ),
  );
});

const states = {
  Unregistered: "available",
  Registered: "taken",
  Written: "taken",
  Unknown: "unknown",
} as const satisfies Record<DomainRecord["_tag"], string>;

const stateOf = (name: HostName) =>
  Effect.map(record(name), ({ _tag }) => ({ name, status: states[_tag], isPremium: false, costs: null }));

/** Registries limit how often they are asked. */
const politely = { concurrency: 4 };

/** Whether names are free, as soon as the registry of each says so. */
export const availability = (names: ReadonlyArray<HostName>) =>
  Stream.fromIterable(names).pipe(Stream.mapEffect(stateOf, { ...politely, unordered: true }));

/** About how many names registries are asked for ideas that nobody has written. */
const mostAsked = 20;

/** The first names that are free, as their registries say, which are asked only until there are enough. */
export const firstFree = (names: ReadonlyArray<HostName>, most: number) =>
  Stream.fromIterable(Array.take(names, mostAsked)).pipe(
    Stream.mapEffect(stateOf, politely),
    Stream.filter(({ status }) => status === "available"),
    Stream.take(most),
    Stream.runCollect,
  );
