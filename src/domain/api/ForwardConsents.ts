/** What somebody does who is asked whether mail of a customer may be forwarded to them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { LinkToken } from "../Credentials.ts";
import { NotFound, Refused } from "../Errors.ts";
import { ForwardAnswer, ForwardRequest } from "../ForwardConsents.ts";
import { VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const params = { token: LinkToken };

/** Links from mails with which whoever reads at an address says whether mail of a customer may go there. */
export class ForwardConsentsApi extends HttpApiGroup.make("forwardConsents")
  .add(
    /** Who wants it, and the mail of which addresses would come. Answers with nothing if the link does not work any more. */
    HttpApiEndpoint.get("view", "/forward-consents/:token", {
      params,
      success: Schema.NullOr(ForwardRequest),
      error,
    }),
    /** Has the mail go there from now on, or forgets that it was wanted. The link does not work again. */
    HttpApiEndpoint.post("answer", "/forward-consents/:token", { params, payload: ForwardAnswer, error }),
  )
  .middleware(VisitorAccess) {}
