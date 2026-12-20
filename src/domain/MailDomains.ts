/** The domains of e-mail addresses with which nobody can make an account, such as those of throwaway mailboxes. */
import { Schema } from "effect";

import { HostName } from "./Text.ts";

export const MailDomainInput = Schema.Struct({ domain: HostName });
export type MailDomainInput = typeof MailDomainInput.Type;

export const MailDomainView = Schema.Struct({
  ...MailDomainInput.fields,
  /** How often somebody has tried to make an account with such an address. */
  attempts: Schema.Int,
  lastAttemptAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type MailDomainView = typeof MailDomainView.Type;
