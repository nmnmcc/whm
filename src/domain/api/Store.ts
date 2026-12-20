/** The store: what is on sale and what it costs, for everyone. Orders need an account. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Cart } from "../Cart.ts";
import { NotFound, Refused } from "../Errors.ts";
import {
  CartQuote,
  FoundDomains,
  Look,
  StoreExtensions,
  Storefront,
  StoreProduct,
  StoreSection,
  WantedDomain,
} from "../Store.ts";
import { Slug } from "../Text.ts";
import { HumanCheck, ProvenHuman, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const params = { slug: Slug };

export class StoreApi extends HttpApiGroup.make("store")
  .add(
    HttpApiEndpoint.get("front", "/", { query: Look, success: Storefront, error }),
    /** One group, also if it is hidden from the front. */
    HttpApiEndpoint.get("section", "/groups/:slug", { params, query: Look, success: StoreSection, error }),
    HttpApiEndpoint.get("product", "/products/:slug", { params, query: Look, success: StoreProduct, error }),
    HttpApiEndpoint.get("extensions", "/extensions", { query: Look, success: StoreExtensions, error }),
    HttpApiEndpoint.get("findDomains", "/domains", {
      query: { ...Look.fields, wanted: WantedDomain },
      success: FoundDomains,
      error,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "domainSearch"),
    /** What a cart costs. Nothing is ordered. */
    HttpApiEndpoint.post("quote", "/quotes", { query: Look, payload: Cart, success: CartQuote, error }),
  )
  .middleware(VisitorAccess)
  .prefix("/store") {}
