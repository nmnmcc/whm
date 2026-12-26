/** The pages about one service: a website, a server, or anything else that a customer has. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Missing } from "#components/Missing";
import { Words } from "#components/Words";
import { OwnServiceView } from "#domain/Services";

import { Visit } from "../../Visit.ts";
import { ServiceRoute } from "./Address.ts";
import { Backups } from "./Backups.ts";
import { Cancel } from "./Cancel.ts";
import { Mailboxes } from "./Mailboxes.ts";
import { Panel } from "./Panel.ts";
import { Plan } from "./Plan.ts";
import { GetService, GetSite } from "./Queries.ts";
import { partsOf, rightsOf } from "./Rights.ts";
import { Setup } from "./Setup.ts";
import { Summary } from "./Summary.ts";
import { UsagePage } from "./Usage.ts";

/** The page about it that was asked for. */
const Asked = Html.component({
  name: "AskedPart",
  props: Schema.Struct({ route: ServiceRoute, service: OwnServiceView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route, service } = h.props;
    const props = { service };
    if (route._tag === "Service" || route._tag === "Site") {
      const deeds = route._tag === "Service" ? route.search : {};
      return service.status === "pending" ? Setup(h, { props }) : Summary(h, { props: { service, deeds } });
    }
    const { params, search } = route;
    // Whoever comes to a page that says nothing about this service learns that there is none.
    if (!Array.contains(partsOf(rightsOf(h.reads.visit, service), service), params.part)) return Missing(h, {});
    return {
      mail: () => Mailboxes(h, { props: { service, search } }),
      backups: () => Backups(h, { props: { service, chosen: search.backup ?? null } }),
      usage: () => UsagePage(h, { props: { service, isLimiting: search.form === "limit" } }),
      access: () => Panel(h, { props }),
      plan: () => Plan(h, { props }),
      cancel: () => Cancel(h, { props }),
    }[params.part]();
  },
});

export const Service = Html.component({
  name: "Service",
  props: Schema.Struct({ route: ServiceRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    service: {
      query: GetService,
      args: ({ props: { route } }) =>
        route._tag === "Service" || route._tag === "ServicePart" ? { params: { id: route.params.id } } : undefined,
    },
    site: {
      query: GetSite,
      args: ({ props: { route } }) =>
        route._tag === "Site" || route._tag === "SitePart" ? { params: { domain: route.params.domain } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { route } = h.props;
      const found = route._tag === "Service" || route._tag === "ServicePart" ? h.queries.service : h.queries.site;
      return LoadedPage(h, h.reads.words, found, (service) => Asked(h, { props: { route, service } }));
    },
  })
  .pipe(Component.provide([GetService.layer, GetSite.layer]));
