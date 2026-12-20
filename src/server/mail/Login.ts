/** How wsctl gets into a mail server, be it to read mails or to send them. */
import { Option, Redacted, Schema } from "effect";

import type { Encryption } from "#domain/MailAccounts";

import { ModuleError } from "../modules/ModuleError.ts";

export interface Login {
  readonly hostname: string;
  readonly port: number;
  readonly encryption: Encryption;
  /** Nothing for a server that lets everyone in, such as one of the own network. */
  readonly as: {
    readonly user: string;
    /** A token shows that whoever the account belongs to has consented. */
    readonly proof: { readonly _tag: "Password" | "Token"; readonly secret: Redacted.Redacted };
  } | null;
}

/** What the libraries that speak to mail servers want to be told. */
export const authOf = ({ as }: Login) => {
  if (as === null) return {};
  const secret = Redacted.value(as.proof.secret);
  return as.proof._tag === "Password"
    ? { auth: { user: as.user, pass: secret } }
    : { auth: { type: "OAuth2" as const, user: as.user, accessToken: secret } };
};

/**
 * How long wsctl waits for a connection, for the first word of the server, and for each further one, in milliseconds.
 */
export const patience = { connectionTimeout: 30_000, greetingTimeout: 30_000, socketTimeout: 60_000 };

/** What has failed, as the schema of a library says it. */
export const explainedBy =
  <A>(failure: Schema.Codec<A, unknown>, explain: (failure: A) => ModuleError) =>
  (error: unknown): ModuleError =>
    Option.match(Schema.decodeUnknownOption(failure)(error), {
      onNone: () => new ModuleError({ reason: "Unreachable", detail: "The mail server cannot be spoken to." }),
      onSome: explain,
    });
