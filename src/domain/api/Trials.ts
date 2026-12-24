/** Trials of the setup of products: an account at a server for an hour, which nobody has ordered. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { ProductId, TrialId } from "../Ids.ts";
import { TrialInput, TrialView } from "../Trials.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const params = { id: ProductId };
const one = { ...params, trial: TrialId };

export class TrialsApi extends HttpApiGroup.make("trials")
  .add(
    /** The last trials of a product, the latest first. */
    HttpApiEndpoint.get("trials", "/products/:id/trials", {
      params,
      success: Schema.Array(TrialView),
      error: NotFound,
    }),
    /** How a trial went, step by step. */
    HttpApiEndpoint.get("trial", "/products/:id/trials/:trial", { params: one, success: TrialView, error: NotFound }),
    /**
     * Has the panel set up an account as the product says, with what waits to be published, and asks for it what a
     * customer would ask first. Answers with the ID of the trial when all of that is done, whether it went well or not.
     * The account is deleted after an hour, and the one of an earlier trial at once.
     */
    HttpApiEndpoint.post("tryProduct", "/products/:id/trials", {
      params,
      payload: TrialInput,
      success: TrialId,
      error: [Refused, NotFound],
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Deletes the account of a trial before its time. */
    HttpApiEndpoint.delete("endTrial", "/products/:id/trials/:trial/account", {
      params: one,
      error: [Refused, NotFound],
    }).annotate(NeedsOfStaff, "catalog.change"),
  )
  .annotate(AreaOfStaff, "catalog")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
