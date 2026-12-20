/** What is done with a domain at its registrar. It is the same for customers and staff. */
import { Schema } from "effect";
import { HttpApiEndpoint } from "effect/http-api";

import { Delegation, Information } from "../Domains.ts";
import { NotFound, Refused } from "../Errors.ts";
import { DomainId } from "../Ids.ts";

const error = [Refused, NotFound];
const params = { id: DomainId };

export const registrarEndpoints = [
  /** What the registrar knows of it at this moment. */
  HttpApiEndpoint.get("information", "/domains/:id/information", { params, success: Information, error }),
  HttpApiEndpoint.put("setNameservers", "/domains/:id/nameservers", {
    params,
    payload: Schema.Struct({ nameservers: Delegation }),
    error,
  }),
  /** Locks it against transfers to other registrars, or unlocks it. */
  HttpApiEndpoint.put("setLock", "/domains/:id/lock", {
    params,
    payload: Schema.Struct({ isLocked: Schema.Boolean }),
    error,
  }),
  HttpApiEndpoint.put("setAutoRenew", "/domains/:id/renewal", {
    params,
    payload: Schema.Struct({ isAutomatic: Schema.Boolean }),
    error,
  }),
] as const;

/** Answers with the code that a transfer needs, or with nothing if the registrar mails it to the registrant. */
export const showAuthCode = HttpApiEndpoint.post("showAuthCode", "/domains/:id/auth-code", {
  params,
  success: Schema.Struct({ code: Schema.NullOr(Schema.Redacted(Schema.String)) }),
  error,
});
