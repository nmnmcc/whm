/** What the drivers of registrars have in common. */
import { Array, Effect, type Option, pipe, Predicate, String } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { Information } from "#domain/Domains";
import * as Phone from "#domain/Phone";
import type { Registrant } from "#domain/Registrant";
import type { HostName } from "#domain/Text";

import { addressLines } from "../../Places.ts";
import { isRefusal, type ModuleError } from "../ModuleError.ts";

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
  const area = Array.join(addressLines({ ...address, ...nothingElse }), " ");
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

/** What is known of a domain that is on its way to the operator's account. */
export const onItsWay: Information = {
  status: "pending_transfer",
  expiresOn: null,
  nameservers: [],
  isLocked: null,
};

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
 * answer to an earlier order got lost. This is looked up first, because it is
 * not certain that a registrar refuses a second order and its price.
 */
export const orderOnce = (
  find: Effect.Effect<Information, ModuleError>,
  order: Effect.Effect<unknown, ModuleError>,
): Effect.Effect<void, ModuleError> =>
  find.pipe(
    Effect.map(({ status }) => status === "active" || status === "pending_transfer"),
    Effect.catchIf(isRefusal, () => Effect.succeed(false)),
    Effect.flatMap((isOurs) => (isOurs ? Effect.void : Effect.asVoid(order))),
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
