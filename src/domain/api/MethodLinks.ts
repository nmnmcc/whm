/** What somebody does who leaves a payment method for a customer with a link. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import { MethodRequest } from "../MethodLinks.ts";
import { GatewayName } from "../Modules.ts";
import { Keeping } from "../Payments.ts";
import { VisitorAccess } from "./Access.ts";

const params = { token: Schema.Redacted(Schema.String.check(Schema.isMaxLength(200))) };

/** A payment method that staff have asked a customer for. Whoever has the link leaves one, and gets at nothing else. */
export class MethodLinksApi extends HttpApiGroup.make("methodLinks")
  .add(
    /** For whom a payment method is asked, and what is charged to it. A link that is no longer good, or never was, is over. */
    HttpApiEndpoint.get("view", "/method-links/:token", { params, success: MethodRequest, error: [Refused, NotFound] }),
    /** Begins to keep a payment method: where it is given, which may be on a page of the payment provider. */
    HttpApiEndpoint.post("keep", "/method-links/:token/payment-methods", {
      params,
      payload: Schema.Struct({ gateway: GatewayName }),
      success: Keeping,
      error: [Refused, NotFound, TooMany],
    }),
  )
  .middleware(VisitorAccess) {}
