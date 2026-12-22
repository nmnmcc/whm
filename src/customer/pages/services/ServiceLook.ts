/**
 * Where the domain of a hosting service leads, and the certificate of its
 * website. If it leads elsewhere, its customer reads what to enter where.
 */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LookFacts } from "#components/HostedLook";
import { Hosts } from "#components/Hosts";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { DomainId, ServiceId } from "#domain/Ids";
import { HostName } from "#domain/Text";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetLook extends UiHttpApi.QueryService<GetLook>()("customer/GetLook", {
  ...queries,
  group: "hosted",
  endpoint: "look",
}) {}

export const ServiceLook = Html.component({
  name: "ServiceLook",
  props: Schema.Struct({
    id: ServiceId,
    domain: HostName,
    /** The address that its records should have. */
    ip: Schema.String,
    /** The name servers that it should have. */
    nameservers: Schema.Array(HostName),
    /** Its registration, if the reader can change its name servers here. */
    registration: Schema.NullOr(DomainId),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { look: { query: GetLook, args: ({ props }) => ({ params: { id: props.id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { hosted } = words.messages.registry;
      const { look: own } = texts.services;
      const { domain, ip, nameservers, registration } = h.props;
      const hasNameservers = Array.isReadonlyArrayNonEmpty(nameservers);
      const remedy = h.div.class("notice notice-warn stack").children(
        h.p(own.astray(words.format.host(domain))),
        registration !== null &&
          h.div.children(
            LinkButton(h, {
              label: texts.domains.nameservers.change,
              color: "outlined",
              href: CustomerRoute.Domain.href({ params: { id: registration }, search: { edit: "nameservers" } }),
            }),
          ),
        registration === null && !hasNameservers && h.p(hosted.astray),
        registration === null && hasNameservers && h.p(own.enter),
        registration === null && hasNameservers && Hosts(h, words, nameservers),
        registration === null && hasNameservers && ip !== "" && h.p(own.record(ip)),
      );
      return Part(
        h,
        { title: hosted.title },
        Loaded(h, words, h.queries.look, (look) => LookFacts(h, words, look, remedy)),
      );
    },
  })
  .pipe(Component.provide(GetLook.layer));
