/** The domains of the account, and what their customer does with them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { DomainOfferInput, DomainTerms, OfferedDomain } from "../DomainOffers.ts";
import {
  DomainEntry,
  DomainFilter,
  ExtraOffer,
  needOfDomainAction,
  Renewable,
  RenewableFilter,
  TransferCode,
} from "../Domains.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { DomainId } from "../Ids.ts";
import { OwnDomainView } from "../OwnDomains.ts";
import { Page } from "../Page.ts";
import { InvoiceName } from "../Reference.ts";
import { HostName } from "../Text.ts";
import { DomainExtra } from "../Vocabulary.ts";
import { WatchedName } from "../Whois.ts";
import {
  AreaOfCustomer,
  Confirmed,
  CustomerAccess,
  CustomerInPerson,
  NeedsOfCustomer,
  WithinWebsite,
} from "./Access.ts";
import { lookOfDomain } from "./Hosted.ts";
import {
  changeMany,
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
  .add(changeMany.annotate(WithinWebsite, "itself"), ...registrarWork)
  .annotateEndpoints(NeedsOfCustomer, "domains.change")
  .add(
    /** The domains of the account. */
    HttpApiEndpoint.get("list", "/domains", { query: DomainFilter, success: Page(DomainEntry), error }).annotate(
      WithinWebsite,
      "itself",
    ),
    /** A domain, and what can be done with it. */
    HttpApiEndpoint.get("get", "/domains/:id", { params, success: OwnDomainView, error }),
    /** The same by its name. If the account had it more than once, the one that goes on. */
    HttpApiEndpoint.get("named", "/domains/named/:name", {
      params: { name: HostName },
      success: OwnDomainView,
      error,
    }).annotate(WithinWebsite, "website"),
    /** What can be renewed, the domains that expire first before the others. A renewal is ordered by itself or in a cart. */
    HttpApiEndpoint.get("renewals", "/domains/renewals", {
      query: RenewableFilter,
      success: Page(Renewable),
      error,
    }).annotate(NeedsOfCustomer, "orders"),
    /**
     * The names that somebody else has, and of which the account hears once they are free. The registry is asked for each
     * once a day.
     */
    HttpApiEndpoint.get("watched", "/domains/watched", { success: Schema.Array(WatchedName), error }).annotate(
      NeedsOfCustomer,
      "orders",
    ),
    /**
     * Has a mail sent on the first day on which a name is free, and after that the name is not watched any more. There
     * can be 50 of them for an account, with extensions that are on sale.
     */
    HttpApiEndpoint.put("watch", "/domains/watched/:name", { params: { name: HostName }, error }).annotate(
      NeedsOfCustomer,
      "orders",
    ),
    /** Leaves a name alone again that was watched. */
    HttpApiEndpoint.delete("forget", "/domains/watched/:name", { params: { name: HostName }, error }).annotate(
      NeedsOfCustomer,
      "orders",
    ),
    /**
     * The domains of other customers that whoever is signed in can take over into the account, as they were offered to
     * the address with which they sign in.
     */
    HttpApiEndpoint.get("offered", "/domains/offers", { success: Schema.Array(OfferedDomain), error }).annotate(
      NeedsOfCustomer,
      "orders",
    ),
    /**
     * Takes one of them over with all that belongs to it. What was paid for stays paid, and from then on the account pays
     * what is sent with this, as it was read before. If that has changed since, nothing happens.
     */
    HttpApiEndpoint.post("takeOver", "/domains/offers/:id/acceptance", { params, payload: DomainTerms, error })
      .annotate(NeedsOfCustomer, "orders")
      .middleware(CustomerInPerson),
    /** Declines one of them. The customer who has it is told. */
    HttpApiEndpoint.delete("declineOffer", "/domains/offers/:id", { params, error })
      .annotate(NeedsOfCustomer, "orders")
      .middleware(CustomerInPerson),
    /**
     * Offers a domain for 14 days to whoever reads the mails of an address, in the place of an offer from before. Nothing
     * changes before they accept, and nothing tells whether they have an account yet.
     */
    HttpApiEndpoint.put("offer", "/domains/:id/offer", { params, payload: DomainOfferInput, error: limited })
      .annotate(NeedsOfCustomer, "domains.transfer")
      .middleware(Confirmed),
    /** Takes the offer back. */
    HttpApiEndpoint.delete("withdrawOffer", "/domains/:id/offer", { params, error }).annotate(
      NeedsOfCustomer,
      "domains.transfer",
    ),
    lookOfDomain,
    ...registrarViews,
    setAutoRenew.annotate(NeedsOfCustomer, "domains.change"),
    setContacts.annotate(NeedsOfCustomer, needOfDomainAction("contacts")),
    release.annotate(NeedsOfCustomer, needOfDomainAction("release")),
    remove.annotate(NeedsOfCustomer, needOfDomainAction("removal")),
    /**
     * Has the transfer of a domain begin that was ordered without its code, or begin again after it came to nothing. The
     * code comes from the present registrar. If the order is not paid or accepted yet, the transfer begins with that.
     */
    HttpApiEndpoint.post("beginTransfer", "/domains/:id/transfer", {
      params,
      payload: TransferCode,
      error: limited,
    }).annotate(NeedsOfCustomer, needOfDomainAction("transfer")),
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
  .annotate(WithinWebsite, "domain")
  .middleware(CustomerAccess) {}
