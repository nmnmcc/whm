/** The domains of customers, for staff: their records, and what is done at their registrars. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Answers } from "../CustomFields.ts";
import {
  DomainEdit,
  DomainFinding,
  DomainFindingFilter,
  StaffDomainEntry,
  StaffDomainFilter,
  StaffDomainView,
} from "../Domains.ts";
import { NotFound, Refused } from "../Errors.ts";
import { Handover } from "../Holdings.ts";
import { DomainId } from "../Ids.ts";
import { DomainJob } from "../Job.ts";
import { Page } from "../Page.ts";
import { HostName } from "../Text.ts";
import { DomainRecord } from "../Whois.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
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
const params = { id: DomainId };

export class StaffDomainsApi extends HttpApiGroup.make("staffDomains")
  .add(...registrarWork, setContacts, release, remove)
  .annotateEndpoints(NeedsOfStaff, "services.commands")
  .add(
    /** The domains, the newest first. */
    HttpApiEndpoint.get("list", "/domains", { query: StaffDomainFilter, success: Page(StaffDomainEntry), error }),
    /** A domain, and what can be done with it. */
    HttpApiEndpoint.get("get", "/domains/:id", { params, success: StaffDomainView, error }),
    /** Changes the record, and nothing at the registrar. */
    HttpApiEndpoint.put("edit", "/domains/:id", { params, payload: DomainEdit, error }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
    /** Answers what its registry asks beside the registrant. The registrar is told of it where the registry takes it. */
    HttpApiEndpoint.put("answerRegistry", "/domains/:id/registry", {
      params,
      payload: Schema.Struct({ answers: Answers }),
      error,
    }).annotate(NeedsOfStaff, "services.commands"),
    /** Gives it to another customer, with the time that is paid for. The registrar is told nothing. */
    HttpApiEndpoint.put("handOver", "/domains/:id/customer", { params, payload: Handover, error })
      .annotate(NeedsOfStaff, "services.passwords")
      .middleware(Confirmed),
    /** Deletes the record of one that is not here any more, if no invoice was paid for it or is to be. */
    HttpApiEndpoint.delete("removeRecord", "/domains/:id", { params, error }).annotate(NeedsOfStaff, "services.change"),
    /** `sync` brings the record up to date with the registrar. */
    HttpApiEndpoint.post("work", "/domains/:id/work", {
      params,
      payload: Schema.Struct({ work: DomainJob }),
      error,
    }).annotate(NeedsOfStaff, "services.commands"),
    /** Where registrars knew something else than what was recorded. A record follows its registrar with `sync`. */
    HttpApiEndpoint.get("findings", "/domain-findings", {
      query: DomainFindingFilter,
      success: Page(DomainFinding),
      error,
    }),
    /** What the registry of its extension says of any name, whoever has it. */
    HttpApiEndpoint.get("whois", "/whois/:name", { params: { name: HostName }, success: DomainRecord, error }),
    lookOfDomain,
    ...registrarViews,
    setAutoRenew.annotate(NeedsOfStaff, "services.change"),
    showAuthCode.annotate(NeedsOfStaff, "services.passwords").middleware(Confirmed),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
