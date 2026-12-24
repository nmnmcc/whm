/**
 * The words for the reader of the page. A component that shows any reads them
 * here, so that none comes from elsewhere than a catalog.
 */
import { DateTime, Predicate, Schema } from "effect";
import { Component } from "effect/ui";

import * as CalendarDate from "#domain/CalendarDate";
import { Reading, SiteView } from "#domain/Site";
import type { CountryCode } from "#domain/Text";
import type { Naming } from "#localization/Cells";
import type { SharedMessages } from "#localization/Messages";
import * as Reader from "#localization/Words";

/** Messages are functions and never travel with a page: the server and the browser each load the catalog. */
export const catalog = <Messages>() => Schema.declare((value): value is Messages => Predicate.isObject(value));

/** What a component reads of `Words`. */
export interface Wording extends Reader.Words<SharedMessages> {
  readonly openedAt: DateTime.Utc;
  /** The day of the operator at that moment. */
  readonly today: CalendarDate.CalendarDate;
  /** Where the operator is, if they have said it. */
  readonly companyCountry: CountryCode | null;
  /** How long a password has to be that someone chooses here. */
  readonly passwordLength: number;
  /** What names the modules of plugins that payments and answers name. */
  readonly naming: Naming;
}

/** What the words for a reader are made of. */
interface Read {
  readonly site: SiteView;
  readonly reading: Reading;
  readonly openedAt: DateTime.Utc;
  readonly messages: SharedMessages;
}

export const wordingOf = ({ messages, openedAt, reading, site }: Read): Wording => {
  const reader = Reader.make(reading, site, messages);
  return {
    ...reader,
    openedAt,
    today: CalendarDate.ofInstant(DateTime.setZone(openedAt, site.timeZone)),
    companyCountry: site.companyCountry,
    passwordLength: site.passwordLength,
    naming: { modules: site.modules, translate: reader.translate },
  };
};

export const Words = Component.define({
  name: "Words",
  props: Schema.Struct({
    site: SiteView,
    reading: Reading,
    openedAt: Schema.DateTimeUtc,
    messages: catalog<SharedMessages>(),
  }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }): Wording => wordingOf(props),
}).make({ init: () => null, update: ($) => $.model });
