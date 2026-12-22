/** What the pages for customers and those for staff both need. */
import { HttpApi } from "effect/http-api";

import { SameOrigin } from "./Access.ts";
import { GatewaysApi } from "./Billing.ts";
import { EntranceApi } from "./Entrance.ts";
import { PlacesApi } from "./Places.ts";
import { Protocol } from "./Protocol.ts";

export class SharedSide extends HttpApi.make("shared")
  .add(EntranceApi, PlacesApi, GatewaysApi)
  .middleware(SameOrigin)
  .middleware(Protocol)
  .prefix("/api") {}
