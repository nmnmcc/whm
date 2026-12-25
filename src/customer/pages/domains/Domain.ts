/** The pages about one domain. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Missing } from "#components/Missing";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";
import { isComingDomain } from "#domain/Vocabulary";

import { Visit } from "../../Visit.ts";
import { DomainRoute } from "./Address.ts";
import { Dns } from "./Dns.ts";
import { Forwarding } from "./Forwarding.ts";
import { Hosts } from "./Hosts.ts";
import { Incoming } from "./Incoming.ts";
import { Protection } from "./Protection.ts";
import { GetDomain } from "./Queries.ts";
import { Registrants } from "./Registrants.ts";
import { partsOf, rightsOf } from "./Rights.ts";
import { Servers } from "./Servers.ts";
import { Summary } from "./Summary.ts";
import { Transfer } from "./Transfer.ts";

/** The page about it that was asked for. */
const Asked = Html.component({
  name: "AskedDomainPart",
  props: Schema.Struct({ route: DomainRoute, domain: OwnDomainView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { domain, route } = h.props;
    const props = { domain };
    const rights = rightsOf(h.reads.visit, domain);
    if (route._tag === "Domain")
      return domain.status === "pending" || isComingDomain(domain.status)
        ? Incoming(h, { props })
        : Summary(h, { props });
    if (route._tag === "DomainServers") return rights.can("nameservers") ? Servers(h, { props }) : Missing(h, {});
    if (route._tag === "DomainHosts") return rights.can("hosts") ? Hosts(h, { props }) : Missing(h, {});
    const { params, search } = route;
    // Whoever comes to a page that says nothing about this domain learns that there is none.
    if (!Array.contains(partsOf(rights, domain), params.part)) return Missing(h, {});
    return {
      dns: () => Dns(h, { props: { domain, search } }),
      forwarding: () => Forwarding(h, { props: { domain, search } }),
      contacts: () => Registrants(h, { props }),
      security: () => Protection(h, { props }),
      transfer: () => Transfer(h, { props }),
    }[params.part]();
  },
});

export const Domain = Html.component({
  name: "Domain",
  props: Schema.Struct({ route: DomainRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { domain: { query: GetDomain, args: ({ props }) => ({ params: { name: props.route.params.name } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      LoadedPage(h, h.reads.words, h.queries.domain, (domain) => Asked(h, { props: { route: h.props.route, domain } })),
  })
  .pipe(Component.provide(GetDomain.layer));
