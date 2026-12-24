/** Leads to a page of staff without a link. */
import { Option } from "effect";
import { Command, type Component, Router } from "effect/ui";

import type { Around } from "#components/Place";

import { StaffRoute } from "./routes.ts";

/** As a link does, for what is chosen by a key. An address that is none of these pages leads nowhere. */
export const going = (href: string) =>
  Option.map(StaffRoute.parse(href), (route) => Router.push(StaffRoute, route).pipe(Command.asNoop));

/** Goes on once the thing of a page is gone: with the next one of the list that the page stands beside, or to the list of such things. */
export const leaving = ({ beside }: Component.Shared.Value<typeof Around>, list: StaffRoute) =>
  Router.replace(
    StaffRoute,
    Option.getOrElse(
      Option.flatMap(Option.fromNullOr(beside), (one) => StaffRoute.parse(one.next)),
      () => list,
    ),
  ).pipe(Command.asNoop);
