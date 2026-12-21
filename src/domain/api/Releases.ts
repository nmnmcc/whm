/** Whether a newer release of wsctl is out. Updating is for whoever runs the installation, so only who may do everything is told. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { NewRelease } from "../Releases.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

export class ReleasesApi extends HttpApiGroup.make("releases")
  .add(
    /** As the repository told when it was last asked, which is once a day. Nothing while there is no newer one. */
    HttpApiEndpoint.get("newRelease", "/releases/new", {
      success: Schema.NullOr(NewRelease),
      error: [Refused, NotFound],
    }),
  )
  .annotate(NeedsOfStaff, "all")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
