/** The packages that the operator has set up at the panel of a server, of which staff make products. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { ProductId, ServerId } from "../Ids.ts";
import { PackageImport, PackageReading, Packages, PackageServer } from "../Packages.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: ServerId };

export class PackagesApi extends HttpApiGroup.make("packages")
  .add(
    /** Asks the server for its packages, what each allows and how many accounts have it. */
    HttpApiEndpoint.get("packages", "/servers/:id/packages", { params, success: Packages, error }),
    /** The servers on which products are set up, with the packages of each. They are asked every night. */
    HttpApiEndpoint.get("packageServers", "/packages", { success: Schema.Array(PackageServer), error }),
    /** Asks all servers of a panel for their packages now. What one tells is kept, even if another does not answer. */
    HttpApiEndpoint.post("readPackages", "/packages", { payload: PackageReading, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** Makes a draft of a product of each of some packages, and answers with their IDs in the same order. */
    HttpApiEndpoint.post("importPackages", "/servers/:id/packages", {
      params,
      payload: PackageImport,
      success: Schema.Array(ProductId),
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
  )
  .annotate(AreaOfStaff, "catalog")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
