/** What the pages for customers and those for staff both need. */
import { HttpApi, HttpApiMiddleware } from "effect/http-api";

import { SameOrigin } from "./Access.ts";
import { GatewaysApi } from "./Billing.ts";
import { EntranceApi } from "./Entrance.ts";
import { PlacesApi } from "./Places.ts";

export class SharedSide extends HttpApi.make("shared")
  .add(EntranceApi, PlacesApi, GatewaysApi)
  .middleware(SameOrigin)
  .middleware(HttpApiMiddleware.ProblemDetails)
  .prefix("/api") {}
