/** What wsctl must know before anybody can use it. */
import { Schema } from "effect";

import { Address } from "./Address.ts";
import { FirstKey, LinkToken } from "./Credentials.ts";
import { Language } from "./Language.ts";
import { NewPassword } from "./Password.ts";
import { Rate } from "./Rate.ts";
import { CurrencyCode, Email, Line, OptionalLine, ZoneName } from "./Text.ts";

/** The first administrator, who may do everything. */
const administrator = {
  name: Line,
  email: Email,
  /** In which they see the pages of the staff. */
  language: Language,
};

const company = {
  companyName: Line,
  /** The number under which the operator pays taxes. */
  companyTaxId: OptionalLine,
  /** The language of the operator, which visitors get if wsctl does not speak theirs. */
  language: Language,
  /** Decides when a day begins. */
  timeZone: ZoneName,
  /** The currency in which the operator thinks. */
  currency: CurrencyCode,
};

/** What whoever runs the server says at the command line. */
export const Installation = Schema.Struct({
  ...company,
  administrator: Schema.Struct({ ...administrator, password: NewPassword }),
});
export type Installation = typeof Installation.Type;

/** The company as it is entered on a page. */
export const Company = Schema.Struct({
  ...company,
  companyAddress: Address,
  /** The rate of the value added tax that the operator charges where they are. Without one, no taxes are charged. */
  vatRate: Schema.NullOr(Rate),
});
export type Company = typeof Company.Type;

/** The first administrator, before the company is asked for. Without a password, their device makes a passkey in the end. */
export const Administrator = Schema.Struct({ ...administrator, password: Schema.NullOr(NewPassword) });
export type Administrator = typeof Administrator.Type;

/** The same from somebody who shows that they run the server, by the link that it gave them. */
export const AdministratorByLink = Schema.Struct({ token: LinkToken, administrator: Administrator });
export type AdministratorByLink = typeof AdministratorByLink.Type;

/** For whom a device is to make a passkey, from whoever has the link. */
export const FirstPasskeyByLink = Schema.Struct({ token: LinkToken, name: Line, email: Email });
export type FirstPasskeyByLink = typeof FirstPasskeyByLink.Type;

export const InstallationByLink = Schema.Struct({
  token: LinkToken,
  company: Company,
  administrator: Schema.Struct({ ...administrator, key: FirstKey }),
});
export type InstallationByLink = typeof InstallationByLink.Type;

/** What a link to the installation still does. */
export const InstallationLink = Schema.TaggedUnion({
  /** It works until then. */
  Open: { until: Schema.DateTimeUtc },
  /** Its hour is over, or it is none that the server has written. */
  Over: { since: Schema.NullOr(Schema.DateTimeUtc) },
  /** Somebody has set up the installation. */
  Done: {},
});
export type InstallationLink = typeof InstallationLink.Type;
