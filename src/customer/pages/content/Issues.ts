/** What the pages say of outages and planned work, and of the services that these concern. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Icon } from "#components/Icon";
import { foreign } from "#components/Prose";
import type { Wording } from "#components/Words";
import type { NetworkIssueId } from "#domain/Ids";
import type { NetworkIssueView } from "#domain/NetworkIssues";
import { addressIn, type CustomerVisit } from "#domain/Site";

import { addresses } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";

export const IssueLink = <M>(h: Html.H<M>, words: Wording, { id, title }: Pick<NetworkIssueView, "id" | "title">) =>
  h.a
    .attrs({ href: CustomerRoute.NetworkIssue.href({ params: { id } }), lang: foreign(words, title) })
    .children(title.text);

/** The services of the reader that something is about, or a dash if there are none. */
export const OwnServices = <M>(h: Html.H<M>, { format, translate }: Wording, services: NetworkIssueView["services"]) =>
  Array.isReadonlyArrayEmpty(services)
    ? "–"
    : h.ul.children(
        ...Array.map(services, ({ domain, id, product }) =>
          h.li
            .key(id)
            .children(
              h.a
                .attr("href", CustomerRoute.Service.href({ params: { id } }))
                .children(domain === null ? translate(product) : format.host(domain)),
            ),
        ),
      );

/** The way of planned work into the calendar of the reader. */
export const MaintenanceLink = <M>(
  h: Html.H<M>,
  { language }: Wording,
  { site }: Pick<CustomerVisit, "site">,
  issue: NetworkIssueId,
) =>
  h.a
    .class("with-icon")
    .attrs({
      href: addressIn(site, addresses.content.maintenanceCalendar({ query: { language, issue } })),
      rel: "external",
    })
    .children(Icon(h, "calendar"), "iCal");
