/** Everything whm does for browsers and for programs. */
import { HttpApi, OpenApi } from "effect/http-api";

import { CustomerSide } from "./CustomerSide.ts";
import { StaffSide } from "./StaffSide.ts";

export class Api extends HttpApi.make("whm")
  .addHttpApi(CustomerSide)
  .addHttpApi(StaffSide)
  .annotateMerge(OpenApi.annotations({ title: "whm", description: "Billing, provisioning and support." })) {}
