/** What wsctl must know before anybody can use it. */
import { Schema } from "effect";

import { Address } from "./Address.ts";
import { LinkToken } from "./Credentials.ts";
import { Language } from "./Language.ts";
import { NewPassword } from "./Password.ts";
import { CurrencyCode, Email, Line, ZoneName } from "./Text.ts";

export const Installation = Schema.Struct({
  companyName: Line,
  /** It can be said later, as nothing needs it before there are invoices and mails. */
  companyAddress: Schema.NullOr(Address),
  /** The language of the operator, which visitors get if wsctl does not speak theirs. */
  language: Language,
  /** Decides when a day begins. */
  timeZone: ZoneName,
  /** The currency in which the operator thinks. */
  currency: CurrencyCode,
  /** The first administrator, who may do everything. */
  admin: Schema.Struct({ name: Line, email: Email, password: NewPassword }),
});
export type Installation = typeof Installation.Type;

/** The same from somebody who shows that they run the server, by the link that it gave them. */
export const InstallationByLink = Schema.Struct({ token: LinkToken, ...Installation.fields });
export type InstallationByLink = typeof InstallationByLink.Type;
