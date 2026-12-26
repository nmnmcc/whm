/** What the drivers of registrars have in common. */
import { Array, Effect, Equal, HashSet, Option, pipe, Predicate, Schema, Stream, String } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { Information } from "#domain/Domains";
import * as Phone from "#domain/Phone";
import type { RecordedContacts, Registrant } from "#domain/Registrant";
import { CountryCode, type HostName } from "#domain/Text";
import { isComingDomain } from "#domain/Vocabulary";
import type { ZoneRecord } from "#domain/Zone";

import { linesOf, placeOf } from "../../Places.ts";
import { isRefusal, type ModuleError } from "../ModuleError.ts";
import type { Holding } from "../Registrar.ts";

/** The first label of a domain and what follows it: `example` and `co.uk`. */
export const split = (name: HostName): readonly [label: string, extension: string] => {
  const [label, ...others] = String.split(".")(name);
  return [label, Array.join(others, ".")];
};

const countries = new Intl.DisplayNames("en", { type: "region" });

/** What is usually entered for places without postcodes. */
const noPostcode = "00000";

/**
 * A registrant as registrars want to be told of one. They demand each of these
 * from everyone, although some people have one name only and some places have
 * no provinces, cities or postcodes. What is missing is filled with what comes
 * nearest, so that nobody is turned away for it.
 */
export const contactOf = ({ address, email, familyName, givenName, organization, phone }: Registrant) => {
  const { callingCode, national } = Phone.split(phone);
  // Of an address with nothing but an area the name of the area is left, or
  // its code where that is what the post of the country wants.
  const nothingElse = { locality: "", district: "", postcode: "", sortingCode: "", lines: [] };
  const area = Array.join(linesOf({ ...address, ...nothingElse }), " ");
  const city = address.locality || area || (countries.of(address.country) ?? address.country);
  const others = [...Array.drop(address.lines, 1), address.district, address.sortingCode];
  return {
    givenName,
    familyName: familyName || givenName,
    organization,
    email,
    /** Written `+81.312345678`. */
    phone: `+${callingCode}.${national}`,
    street: Array.join(Array.take(address.lines, 1), ""),
    /** The other lines, if there are any, and what has no field of its own. */
    streetMore: pipe(others, Array.filter(String.isNonEmpty), Array.join(", ")),
    city,
    state: area || city,
    postcode: address.postcode || noPostcode,
    country: address.country,
  };
};

/** A contact as `contactOf` writes it, in the form of wsctl and without what was only filled in. */
export const recordedOf = (
  contact: Readonly<Record<keyof ReturnType<typeof contactOf>, string>>,
): RecordedContacts["registrant"] => {
  const { city, country, email, familyName, givenName, organization, phone, postcode, state, street, streetMore } =
    contact;
  const areas = Option.match(Schema.decodeOption(CountryCode)(country), {
    onNone: () => [],
    onSome: (code) => placeOf(code).areas,
  });
  const area = Array.findFirst(areas, ({ code, latinName, name }) => Array.contains([code, name, latinName], state));
  return {
    givenName,
    familyName: familyName === givenName ? "" : familyName,
    organization,
    email,
    phone: String.startsWith("+")(phone) ? `+${String.replaceAll(/\D/g, "")(phone)}` : phone,
    address: {
      country,
      area: Option.match(area, { onNone: () => (state === city ? "" : state), onSome: ({ code }) => code }),
      locality: city,
      district: "",
      postcode: postcode === noPostcode ? "" : postcode,
      sortingCode: "",
      lines: Array.filter([street, streetMore], String.isNonEmpty),
    },
  };
};

/** Whether two lists have the same entries in any order. */
export const haveSame = <A>(some: ReadonlyArray<A>, others: ReadonlyArray<A>): boolean =>
  Array.isReadonlyArrayEmpty([...Array.difference(some, others), ...Array.difference(others, some)]);

/** What is known of a domain that is on its way to the operator's account. */
export const onItsWay: Information = {
  status: "pending_transfer",
  expiresOn: null,
  nameservers: [],
  isLocked: null,
};

/** What is known of a domain that the registry has not given to the account yet. */
export const beingRegistered: Information = { ...onItsWay, status: "pending_registration" };

/** What is known of a domain whose transfer came to nothing. */
export const didNotCome = (reason: string): Information => ({ ...onItsWay, status: "cancelled", reason });

/**
 * What is known of a domain, also while it is on its way and the account does
 * not have it yet, or if it did not come. A refusal to tell of a transfer means
 * that there is none.
 */
export const findOrAwait = (
  details: Effect.Effect<Information, ModuleError>,
  transfer: Effect.Effect<Option.Option<Information>, ModuleError>,
): Effect.Effect<Information, ModuleError> =>
  Effect.catchIf(details, isRefusal, (refusal) =>
    transfer.pipe(
      Effect.catchIf(isRefusal, () => Effect.succeedNone),
      Effect.flatMap((known) => Effect.mapError(Effect.fromOption(known), () => refusal)),
    ),
  );

/**
 * Orders a domain, unless the account has it or awaits it already: then the
 * answer to an earlier order got lost, and there is none. This is looked up
 * first, because it is not certain that a registrar refuses a second order and
 * its price.
 */
export const orderOnce = <A>(
  find: Effect.Effect<Information, ModuleError>,
  order: Effect.Effect<A, ModuleError>,
): Effect.Effect<Option.Option<A>, ModuleError> =>
  find.pipe(
    Effect.map(({ status }) => status === "active" || isComingDomain(status)),
    Effect.catchIf(isRefusal, () => Effect.succeed(false)),
    Effect.flatMap((isOurs) => (isOurs ? Effect.succeedNone : Effect.asSome(order))),
  );

/**
 * Whether a domain that was to be renewed from a day on has got its years
 * already. Registrars may be a day off, being in another time zone, but a
 * renewal adds a year at least.
 */
export const isRenewed = (
  expiresOn: CalendarDate.CalendarDate,
  expiresNow: CalendarDate.CalendarDate | null,
): boolean => Predicate.isNotNull(expiresNow) && CalendarDate.daysUntil(expiresOn, expiresNow) > 180;

/** One page of what a registrar has, and how many there are on all of them, if it says so. */
interface Holdings<A> {
  readonly some: ReadonlyArray<A>;
  readonly total?: number | undefined;
}

/**
 * Everything that a registrar has, which it tells by pages, from the first on. A page with nothing new is the last one,
 * whatever the registrar says of their number, as some give the same page for any.
 */
export const everyPage = <A extends Holding, E, R>(ask: (page: number) => Effect.Effect<Holdings<A>, E, R>) =>
  Stream.paginate({ page: 1, known: HashSet.empty<HostName>() }, ({ known, page }) =>
    Effect.map(ask(page), ({ some, total = Infinity }) => {
      const fresh = Array.filter(some, ({ name }) => !HashSet.has(known, name));
      const all = HashSet.union(known, HashSet.fromIterable(Array.map(fresh, ({ name }) => name)));
      const isLast = Array.isReadonlyArrayEmpty(fresh) || HashSet.size(all) >= total;
      return [fresh, isLast ? Option.none() : Option.some({ page: page + 1, known: all })] as const;
    }),
  ).pipe(Stream.runCollect);

const isAlias = ({ _tag }: ZoneRecord): boolean => _tag === "CNAME";

/** Whether two records differ in nothing but their time or their priority, so that a name cannot have both. */
export const isAlike = (one: ZoneRecord, other: ZoneRecord): boolean =>
  Equal.equals({ ...one, ttl: 0, priority: 0 }, { ...other, ttl: 0, priority: 0 });

/** Whether a record can only be had by changing one that is there. A name has one alias. */
export const replaces = (wanted: ZoneRecord, present: ZoneRecord): boolean =>
  isAlias(wanted) ? isAlias(present) && present.host === wanted.host : isAlike(wanted, present);

/** Whether two records cannot be there together, as whoever asks for an alias is told of nothing else. */
export const excludes = (wanted: ZoneRecord, present: ZoneRecord): boolean =>
  wanted.host === present.host && (isAlias(wanted) || isAlias(present));
