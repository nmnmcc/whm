/** What is done with a domain at its registrar. It is the same for customers and staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiSchema } from "effect/http-api";

import { Delegation, DomainOutcome, DomainsChange, Information, ManyDomains, Verification } from "../Domains.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { DomainId } from "../Ids.ts";
import { ContactsInput, DomainContacts } from "../Registrant.ts";
import { Signing, SigningInput } from "../Signing.ts";
import {
  Compared,
  ForwardingView,
  ForwardsChange,
  ForwardsInput,
  HostInput,
  HostLabel,
  OwnHosts,
  RegistryTag,
  ZoneChange,
  ZoneInput,
  ZoneView,
} from "../Zone.ts";
import { Confirmed } from "./Access.ts";

const error = [Refused, NotFound, TooMany];
const params = { id: DomainId };

/** What is asked of the registrar, which changes nothing. */
export const registrarViews = [
  /** What the registrar knows of it at this moment. */
  HttpApiEndpoint.get("information", "/domains/:id/information", { params, success: Information, error }),
  /** The contacts as the registry has them. */
  HttpApiEndpoint.get("contacts", "/domains/:id/contacts", { params, success: DomainContacts, error }),
  /** Whether the registrant has confirmed their e-mail address, as ICANN demands. */
  HttpApiEndpoint.get("verification", "/domains/:id/verification", { params, success: Verification, error }),
  /** Where the names below the domain lead while it uses the name servers of the registrar. An extra of the domain. */
  HttpApiEndpoint.get("records", "/domains/:id/records", { params, success: ZoneView, error }),
  /** The same as a zone file, which other name servers read. */
  HttpApiEndpoint.get("zoneFile", "/domains/:id/records/file", {
    params,
    success: Schema.String.pipe(HttpApiSchema.asText({ contentType: "text/dns" })),
    error,
  }),
  /** What these name servers answer for each of the records, for whoever wants to lead the domain to them. */
  HttpApiEndpoint.get("comparison", "/domains/:id/records/comparison", {
    params,
    query: { nameservers: Delegation },
    success: Schema.Array(Compared),
    error,
  }),
  /** To whom the mail of the domain goes on. An extra of the domain. */
  HttpApiEndpoint.get("forwards", "/domains/:id/forwards", { params, success: ForwardingView, error }),
  /** The name servers below the domain, whose addresses the registry tells. */
  HttpApiEndpoint.get("hosts", "/domains/:id/hosts", { params, success: OwnHosts, error }),
  /** The keys with which it is signed (DNSSEC), as its registry and its name servers have them at this moment. */
  HttpApiEndpoint.get("signing", "/domains/:id/signing", { params, success: Signing, error }),
] as const;

/** Does the same with each of these domains, as with each alone, and tells how it went with each. */
export const changeMany = HttpApiEndpoint.post("changeMany", "/domains/many", {
  payload: Schema.Struct({ ids: ManyDomains, change: DomainsChange }),
  success: Schema.Array(DomainOutcome),
  error,
}).middleware(Confirmed);

/** What the registrar does with one domain. */
export const registrarWork = [
  /** Leads it to these name servers, or to those of the registrar if there are none. */
  HttpApiEndpoint.put("setNameservers", "/domains/:id/nameservers", {
    params,
    payload: Schema.Struct({ nameservers: Schema.NullOr(Delegation) }),
    error,
  }).middleware(Confirmed),
  /** Locks it against transfers to other registrars, or unlocks it. */
  HttpApiEndpoint.put("setLock", "/domains/:id/lock", {
    params,
    payload: Schema.Struct({ isLocked: Schema.Boolean }),
    error,
  }),
  /** Has the registrar send the mail again in which the owner of a domain confirms their address. */
  HttpApiEndpoint.post("resendVerification", "/domains/:id/verification", { params, error }),
  /** Makes these the records of the domain. Others of the same kinds are gone then. */
  HttpApiEndpoint.put("setRecords", "/domains/:id/records", { params, payload: ZoneInput, error }).middleware(
    Confirmed,
  ),
  /** Puts records in the place of others, and leaves all that it does not name. */
  HttpApiEndpoint.post("changeRecords", "/domains/:id/records/changes", {
    params,
    payload: ZoneChange,
    error,
  }).middleware(Confirmed),
  /**
   * Makes these the forwards of the domain. Others are gone then. One that a customer sends to somebody outside the
   * account waits until whoever reads there has agreed, and goes on until then to nobody.
   */
  HttpApiEndpoint.put("setForwards", "/domains/:id/forwards", { params, payload: ForwardsInput, error }).middleware(
    Confirmed,
  ),
  /**
   * Puts forwards in the place of others, and leaves all that it does not name. As with all of them at once, some may
   * wait for their readers. One that waits is taken back by naming it as removed.
   */
  HttpApiEndpoint.post("changeForwards", "/domains/:id/forwards/changes", {
    params,
    payload: ForwardsChange,
    error,
  }).middleware(Confirmed),
  /** Registers one, or gives it other addresses. */
  HttpApiEndpoint.put("setHost", "/domains/:id/hosts", { params, payload: HostInput, error }).middleware(Confirmed),
  /** Deletes a name server that has its name in the domain itself, unless domains of the account use it. */
  HttpApiEndpoint.delete("removeHost", "/domains/:id/hosts/:label", {
    params: { ...params, label: HostLabel },
    error,
  }).middleware(Confirmed),
  /**
   * Has the registry know these keys and no others, so that answers for the domain are checked. It is refused unless the
   * name servers of the domain sign with each of them.
   */
  HttpApiEndpoint.put("sign", "/domains/:id/signing", { params, payload: SigningInput, error }),
  /** Has the registry forget every key. Its name servers can be changed once nobody remembers them, which takes a day. */
  HttpApiEndpoint.delete("unsign", "/domains/:id/signing", { params, error }),
] as const;

/** Changes who holds it. Where the operator looks after all domains, customers only change the registrant. */
export const setContacts = HttpApiEndpoint.put("setContacts", "/domains/:id/contacts", {
  params,
  payload: ContactsInput,
  error,
}).middleware(Confirmed);

/** Gives a domain of the United Kingdom to the registrar that has this tag. */
export const release = HttpApiEndpoint.post("release", "/domains/:id/release", {
  params,
  payload: Schema.Struct({ tag: RegistryTag }),
  error,
}).middleware(Confirmed);

/** Has the registry delete it before it expires. */
export const remove = HttpApiEndpoint.post("remove", "/domains/:id/removal", { params, error }).middleware(Confirmed);

/** Only wsctl keeps it, and renews the domain at the registrar or does not. */
export const setAutoRenew = HttpApiEndpoint.put("setAutoRenew", "/domains/:id/renewal", {
  params,
  payload: Schema.Struct({ isAutomatic: Schema.Boolean }),
  error,
});

/** Answers with the code that a transfer needs, or with nothing if the registrar mails it to the registrant. */
export const showAuthCode = HttpApiEndpoint.post("showAuthCode", "/domains/:id/auth-code", {
  params,
  success: Schema.Struct({ code: Schema.NullOr(Schema.Redacted(Schema.String)) }),
  error,
});
