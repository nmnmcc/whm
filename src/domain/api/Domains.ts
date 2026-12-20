/** The domains of the account, and what their customer does with them. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { DomainEntry, DomainFilter, DomainView } from "../Domains.ts";
import { NotFound, Refused } from "../Errors.ts";
import { DomainId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { CustomerAccess, NeedsOfCustomer } from "./Access.ts";
import { registrarEndpoints, showAuthCode } from "./Registrar.ts";

const error = [Refused, NotFound];
const params = { id: DomainId };

export class DomainsApi extends HttpApiGroup.make("domains")
  .add(
    HttpApiEndpoint.get("list", "/domains", { query: DomainFilter, success: Page(DomainEntry), error }),
    HttpApiEndpoint.get("get", "/domains/:id", { params, success: DomainView, error }),
    ...registrarEndpoints,
    showAuthCode,
  )
  .annotate(NeedsOfCustomer, "domains")
  .middleware(CustomerAccess) {}
