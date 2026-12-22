/** Everything wsctl does for browsers and for programs. */
import { HttpApi } from "effect/http-api";

import { CustomerSide } from "./CustomerSide.ts";
import type { GroupsOf } from "./Side.ts";
import { StaffSide } from "./StaffSide.ts";

const all: HttpApi.HttpApi<"wsctl", GroupsOf<typeof CustomerSide> | GroupsOf<typeof StaffSide>> = HttpApi.make("wsctl")
  .addHttpApi(CustomerSide)
  .addHttpApi(StaffSide)
  // What stands in an address is short, so that all that is wrong with it is found at once.
  .annotate(HttpApi.ParamsParseOptions, { errors: "all" })
  .annotate(HttpApi.QueryParseOptions, { errors: "all" });

export class Api extends all {}
