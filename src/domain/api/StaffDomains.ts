/** The domains of customers, for staff: their records, and what is done at their registrars. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { DomainEdit, StaffDomainEntry, StaffDomainFilter, StaffDomainView } from "../Domains.ts";
import { NotFound, Refused } from "../Errors.ts";
import { Handover } from "../Holdings.ts";
import { DomainId } from "../Ids.ts";
import { DomainJob } from "../Job.ts";
import { Page } from "../Page.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { registrarEndpoints } from "./Registrar.ts";

const error = [Refused, NotFound];
const params = { id: DomainId };

export class StaffDomainsApi extends HttpApiGroup.make("staffDomains")
  .add(
    HttpApiEndpoint.get("list", "/domains", { query: StaffDomainFilter, success: Page(StaffDomainEntry), error }),
    HttpApiEndpoint.get("get", "/domains/:id", { params, success: StaffDomainView, error }),
    /** Changes the record, and nothing at the registrar. */
    HttpApiEndpoint.put("edit", "/domains/:id", { params, payload: DomainEdit, error }),
    /** Gives it to another customer, with the time that is paid for. The registrar is told nothing. */
    HttpApiEndpoint.put("handOver", "/domains/:id/customer", { params, payload: Handover, error }),
    /** Deletes the record of one that is not here any more, if no invoice was paid for it or is to be. */
    HttpApiEndpoint.delete("remove", "/domains/:id", { params, error }),
    /** `sync` brings the record up to date with the registrar. */
    HttpApiEndpoint.post("work", "/domains/:id/work", {
      params,
      payload: Schema.Struct({ work: DomainJob }),
      error,
    }),
    ...registrarEndpoints,
  )
  .annotate(NeedsOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
