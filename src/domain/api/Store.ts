/** The store: what is on sale and what it costs, for everyone. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { WantedDomain } from "../DomainIdeas.ts";
import { ListedNames } from "../DomainList.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import {
  CartQuote,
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
