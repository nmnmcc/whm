/** Leads to a page of staff without a link. */
import { Option } from "effect";
import { Command, Router } from "effect/ui";

import { StaffRoute } from "./routes.ts";

/** As a link does, for what is chosen by a key. An address that is none of these pages leads nowhere. */
export const going = (href: string) =>
  Option.map(StaffRoute.parse(href), (route) => Router.push(StaffRoute, route).pipe(Command.asNoop));
