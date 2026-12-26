/** The store: what is on sale and what it costs, for everyone. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { WantedDomain } from "../DomainIdeas.ts";
import { ListedNames } from "../DomainList.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { ProductId, StockWaitId } from "../Ids.ts";
import { KeptStock, StrangerWait, WaitPlace } from "../StockWaits.ts";
import {
  CartQuote,
  DomainDirection,
  FoundDomains,
  FoundSoFar,
  ListLook,
  Look,
  Narrowing,
  QuoteRequest,
  StoreExtensions,
  Storefront,
  StoreProduct,
  StoreSection,
} from "../Store.ts";
import { HostName, Slug } from "../Text.ts";
import { DomainRecord } from "../Whois.ts";
import { HumanCheck, ProvenHuman, VisitorAccess, WhileLooking } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { slug: Slug };

export class StoreApi extends HttpApiGroup.make("store")
  .add(
    /** The front of the shop: the groups that have something for sale, with their products and prices. */
    HttpApiEndpoint.get("front", "/", { query: ListLook, success: Storefront, error }),
    /** One group, also if it is hidden from the front. */
    HttpApiEndpoint.get("section", "/groups/:slug", { params, query: ListLook, success: StoreSection, error }),
    /** A product with its prices and everything that can be chosen. */
    HttpApiEndpoint.get("product", "/products/:slug", { params, query: Look, success: StoreProduct, error }),
    /**
     * What the records of a domain say that somebody has elsewhere, and what they have to say for a product. A kind is
     * missing if that is known only once the product is set up, or if a name below a domain has no such records.
     */
    HttpApiEndpoint.get("directions", "/products/:id/directions", {
      params: { id: ProductId },
      query: { name: HostName },
      success: Schema.Array(DomainDirection),
      error: limited,
    }),
    /** The extensions of domains that can be ordered, with their prices. */
    HttpApiEndpoint.get("extensions", "/extensions", { query: ListLook, success: StoreExtensions, error }),
    /** Whether a domain can be had, and the same name with other extensions, with what each costs. */
    HttpApiEndpoint.get("findDomains", "/domains", {
      query: { ...Look.fields, ...Narrowing.fields, wanted: WantedDomain },
      success: FoundDomains,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["domainSearch"]),
    /**
     * The same as it becomes known, in lines of JSON: at first all names with what they cost, and then those of which a
     * registrar or a registry has told more.
     */
    HttpApiEndpoint.get("followDomains", "/domains/answers", {
      query: { ...Look.fields, ...Narrowing.fields, wanted: WantedDomain },
      success: HttpApiSchema.StreamNdjson({ schema: FoundSoFar }),
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["domainSearch"]),
    /**
     * Whether each name of a list can be had, and what it costs, for up to 200 of them. The answer comes in lines of JSON
     * like that for a single name. An hour has room for 20 lists.
     */
    HttpApiEndpoint.post("followNames", "/domains/answers", {
      query: Look.fields,
      payload: Schema.Struct({ names: ListedNames }),
      success: HttpApiSchema.StreamNdjson({ schema: FoundSoFar }),
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["domainSearch"])
      .annotate(WhileLooking, true),
    /** Other names that are free and come near to the wanted one. */
    HttpApiEndpoint.get("suggestDomains", "/suggestions", {
      query: { ...Look.fields, ...Narrowing.fields, wanted: WantedDomain },
      success: FoundDomains,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["domainSearch"]),
    /** What the registry says of a name with an extension that is on sale, such as who has it. */
    HttpApiEndpoint.get("whois", "/whois/:name", { params: { name: HostName }, success: DomainRecord, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["domainSearch"]),
    /**
     * Asks an address by mail whether somebody there wants to wait for a product that is sold out, without having an
     * account. The answer does not tell whether somebody does already.
     */
    HttpApiEndpoint.post("awaitStock", "/products/:id/waits", {
      params: { id: ProductId },
      payload: StrangerWait,
      error: limited,
    }),
    /** Has an address wait for the product, with the link that was sent there, and tells its place among all who wait. */
    HttpApiEndpoint.post("confirmWait", "/waits/confirmation", {
      payload: Schema.Struct({ token: Schema.Redacted(Schema.String.check(Schema.isMaxLength(4000))) }),
      success: WaitPlace,
      error,
    }),
    /**
     * What is kept of a product for whoever has waited for it, and nothing once that is over. The ID is in the link of the
     * mail about it.
     */
    HttpApiEndpoint.get("keptStock", "/waits/:id", {
      params: { id: StockWaitId },
      success: Schema.NullOr(KeptStock),
      error,
    }),
    /** What a cart costs, as far as it can be ordered. Whatever cannot says why. Nothing is ordered. */
    HttpApiEndpoint.post("quote", "/quotes", {
      query: Look,
      payload: QuoteRequest,
      success: CartQuote,
      error: limited,
    }).annotate(WhileLooking, true),
  )
  .middleware(VisitorAccess)
  .prefix("/store") {}
