/** The domains of the account, and what their customer does with them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  DomainEntry,
  DomainFilter,
  DomainView,
  ExtraOffer,
  ManyDomains,
  needOfDomainAction,
  Renewable,
  RenewableFilter,
  RenewalChoice,
} from "../Domains.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { DomainId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { InvoiceName } from "../Reference.ts";
import { DomainExtra } from "../Vocabulary.ts";
import { AreaOfCustomer, Confirmed, CustomerAccess, NeedsOfCustomer } from "./Access.ts";
import { lookOfDomain } from "./Hosted.ts";
import {
  registrarViews,
  registrarWork,
  release,
  remove,
  setAutoRenew,
  setContacts,
  showAuthCode,
} from "./Registrar.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { id: DomainId };

export class DomainsApi extends HttpApiGroup.make("domains")
  .add(...registrarWork)
  .annotateEndpoints(NeedsOfCustomer, "domains.change")
  .add(
    /** The domains of the account. */
    HttpApiEndpoint.get("list", "/domains", { query: DomainFilter, success: Page(DomainEntry), error }),
    /** A domain, and what can be done with it. */
    HttpApiEndpoint.get("get", "/domains/:id", { params, success: DomainView, error }),
    /** What can be renewed, the domains that expire first before the others. A renewal is ordered in a cart. */
    HttpApiEndpoint.get("renewals", "/domains/renewals", {
      query: RenewableFilter,
      success: Page(Renewable),
      error,
    }).annotate(NeedsOfCustomer, "orders"),
    /** For each of these domains the shortest renewal that can be ordered today, if there is one, to put into a cart. */
    HttpApiEndpoint.post("renewMany", "/domains/renewals", {
      payload: Schema.Struct({ ids: ManyDomains }),
      success: Schema.Array(RenewalChoice),
      error,
    }).annotate(NeedsOfCustomer, "orders"),
    lookOfDomain,
    ...registrarViews,
    setAutoRenew.annotate(NeedsOfCustomer, "domains.change"),
    setContacts.annotate(NeedsOfCustomer, needOfDomainAction("contacts")),
    release.annotate(NeedsOfCustomer, needOfDomainAction("release")),
    remove.annotate(NeedsOfCustomer, needOfDomainAction("removal")),
    showAuthCode.annotate(NeedsOfCustomer, needOfDomainAction("authCode")).middleware(Confirmed),
    /** What a domain can still get beside its name, with what each costs until the domain is renewed. */
    HttpApiEndpoint.get("extras", "/domains/:id/extras", {
      params,
      success: Schema.Array(ExtraOffer),
      error,
    }).annotate(NeedsOfCustomer, "orders"),
    /** Answers with the invoice after whose payment it is switched on, or with nothing if there is nothing to pay. */
    HttpApiEndpoint.post("orderExtra", "/domains/:id/extras", {
      params,
      payload: Schema.Struct({ extra: DomainExtra }),
      success: Schema.NullOr(InvoiceName),
      error: limited,
    }).annotate(NeedsOfCustomer, "orders"),
    /** Ends it with the term that is paid for, or at once if it costs nothing. */
    HttpApiEndpoint.delete("endExtra", "/domains/:id/extras/:extra", {
      params: { ...params, extra: DomainExtra },
      error,
    }).annotate(NeedsOfCustomer, "domains.change"),
  )
  .annotate(AreaOfCustomer, "domains")
  .middleware(CustomerAccess) {}
