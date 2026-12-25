/** A page of its own beside a list: with what whoever looks may do on it, and with the ways from there and back. */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Around } from "#components/Place";
import { Rights } from "#components/Rights";
import type { StaffSession } from "#domain/Access";

import { type StaffRoute, usualOn } from "./routes.ts";

export const Beside = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  session: StaffSession | null,
  route: StaffRoute,
  beside: NonNullable<typeof Around.props.Type.beside>,
  page: () => C,
) =>
  Rights(h, {
    props: { granted: session?.permissions ?? [], usual: usualOn(route) },
    view: () => Around(h, { props: { beside }, view: () => h.div.class("as-is").children(page()) }),
  });
