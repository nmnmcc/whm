/** The store: what is on sale and what it costs, for everyone. Orders need an account. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Cart } from "../Cart.ts";
import { WantedDomain } from "../DomainIdeas.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import {
  CartQuote,
  FoundDomains,
  Look,
  Narrowing,
  StoreExtensions,
  Storefront,
  StoreProduct,
  StoreSection,
} from "../Store.ts";
import { HostName, Slug } from "../Text.ts";
import { DomainRecord } from "../Whois.ts";
import { HumanCheck, ProvenHuman, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { slug: Slug };

export class StoreApi extends HttpApiGroup.make("store")
  .add(
    HttpApiEndpoint.get("front", "/", { query: Look, success: Storefront, error }),
    /** One group, also if it is hidden from the front. */
    HttpApiEndpoint.get("section", "/groups/:slug", { params, query: Look, success: StoreSection, error }),
    HttpApiEndpoint.get("product", "/products/:slug", { params, query: Look, success: StoreProduct, error }),
    HttpApiEndpoint.get("extensions", "/extensions", { query: Look, success: StoreExtensions, error }),
    HttpApiEndpoint.get("findDomains", "/domains", {
      query: { ...Look.fields, ...Narrowing.fields, wanted: WantedDomain },
      success: FoundDomains,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "domainSearch"),
    /** Other names that are free and come near to the wanted one. */
    HttpApiEndpoint.get("suggestDomains", "/suggestions", {
      query: { ...Look.fields, ...Narrowing.fields, wanted: WantedDomain },
      success: FoundDomains,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "domainSearch"),
    /** What the registry says of a name with an extension that is on sale, such as who has it. */
    HttpApiEndpoint.get("whois", "/whois/:name", { params: { name: HostName }, success: DomainRecord, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "domainSearch"),
    /** What a cart costs. Nothing is ordered. */
    HttpApiEndpoint.post("quote", "/quotes", { query: Look, payload: Cart, success: CartQuote, error: limited }),
  )
  .middleware(VisitorAccess)
  .prefix("/store") {}
