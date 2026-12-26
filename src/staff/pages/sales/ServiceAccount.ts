/**
 * The account of a service at its server: how one gets in, where its domain leads, and how much of its space and traffic
 * is used. The panel tells the latter, which may take a while or fail.
 */
import { Array, Option, Order, pipe, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Meter } from "#components/Control";
import { lookFacts, LookWarnings } from "#components/HostedLook";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import * as Revealed from "#components/Revealed";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { PanelAbilities, StaffServiceView } from "#domain/Services";

import { commands, outside, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AgainButton } from "./ServiceMenu.ts";

export class GetUsageDays extends UiHttpApi.QueryService<GetUsageDays>()("staff/GetUsageDays", {
  ...queries,
  group: "staffServices",
  endpoint: "usageDays",
}) {}
class GetUsage extends UiHttpApi.QueryService<GetUsage>()("staff/GetUsage", {
  ...outside,
  group: "staffServices",
  endpoint: "usage",
  staleTime: "5 minutes",
}) {}
class GetLook extends UiHttpApi.QueryService<GetLook>()("staff/GetLook", {
  ...queries,
  group: "staffHosted",
  endpoint: "look",
}) {}
class ShowPassword extends UiHttpApi.CommandService<ShowPassword>()("staff/ShowPassword", {
  ...commands,
  group: "staffServices",
  endpoint: "showPassword",
}) {}

const StoredPassword = Revealed.make("StoredPassword", ServiceId, {
  command: ShowPassword,
  needs: "services.passwords",
  args: (id) => ({ params: { id } }),
  secretOf: ({ password }) => password,
});

/** What is used up is red from here on. */
const nearlyAll = 0.9;

export const ServiceAccount = Html.component({
  name: "ServiceAccount",
  props: Schema.Struct({ service: StaffServiceView, abilities: PanelAbilities }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    usage: {
      query: GetUsage,
      args: ({ props: { abilities, service } }) => (abilities.usage ? { params: { id: service.id } } : undefined),
    },
    days: {
      query: GetUsageDays,
      args: ({ props: { abilities, service } }) => (abilities.usage ? { params: { id: service.id } } : undefined),
    },
    look: {
      query: GetLook,
      // Only the domains of services that run are looked at.
      args: ({ props: { service }, reads: { visit } }) =>
        service.status === "active" && service.domain !== null && visit.site.looksAtDomains
          ? { params: { id: service.id } }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { catalog, sales, titles } = texts;
      const own = sales.service;
      const { abilities, service } = h.props;
      const { account, hasPassword, id, ip, panel, server, serverId, sshKey, username } = service;
      const look = Option.getOrNull(AsyncResult.value(h.queries.look));
      const isEmpty =
        server === null && ip === "" && username === "" && !hasPassword && sshKey === null && look === null;

      const isApplicable =
        panel !== null && visit.may("services.commands") && Array.contains(service.actions, "change");
      if (isEmpty && !isApplicable && !abilities.usage) return h.span.attr("hidden", "");

      const hostname = server === null ? null : format.host(server.hostname);
      const size = (megabytes: number) => format.fileSize(megabytes * 2 ** 20);
      const meter = (label: string, value: number | null, most: number | null) =>
        value !== null &&
        Meter(h, {
          label,
          end: most === null ? own.unlimited(size(value)) : own.ofLimit(size(value), size(most)),
          value,
          most,
          isBad: most !== null && value >= most * nearlyAll,
        });
      const days = Option.getOrElse(AsyncResult.value(h.queries.days), () => []);
      const most = (sizes: ReadonlyArray<number | null>) =>
        pipe(
          Array.filter(sizes, Predicate.isNotNull),
          Array.match({ onEmpty: () => null, onNonEmpty: (all) => size(Array.max(all, Order.Number)) }),
        );

      return Part(
        h,
        {
          title: own.account,
          more:
            isApplicable &&
            AgainButton(h, { props: { subject: id, label: own.change, look: "text", success: own.changed } }),
        },
        look !== null && LookWarnings(h, words, look),
        h.div.class("columns").children(
          Facts(h, [
            [
              titles.Server,
              serverId !== null && visit.sees("Server")
                ? h.a.attr("href", StaffRoute.Server.href({ params: { id: serverId } })).children(hostname)
                : hostname,
            ],
            [catalog.packages.package, account === null ? null : (account.packageName ?? account.usualPackage) || null],
            [sales.username, username === "" ? null : h.code(username)],
            [own.storedPassword, hasPassword ? StoredPassword(h, { props: { id, label: own.showPassword } }) : null],
            [words.messages.machine.sshKey, sshKey === null ? null : h.code(sshKey.key)],
            [sales.ip, ip === "" ? null : h.code(ip)],
          ]),
          look !== null && Facts(h, lookFacts(h, words, look)),
        ),
        abilities.usage &&
          Loaded(h, words, h.queries.usage, ({ diskLimit, diskMegabytes, trafficLimit, trafficMegabytes }) =>
            h.div
              .class("columns")
              .children(meter(own.disk, diskMegabytes, diskLimit), meter(own.traffic, trafficMegabytes, trafficLimit)),
          ),
        // What was kept day by day is known even while the panel does not answer.
        Array.isReadonlyArrayNonEmpty(days) &&
          h.div
            .class("columns")
            .children(
              Facts(h, [[own.mostDisk, most(Array.map(days, ({ diskMegabytes }) => diskMegabytes))]]),
              Facts(h, [[own.mostTraffic, most(Array.map(days, ({ trafficMegabytes }) => trafficMegabytes))]]),
            ),
        panel === null && h.p.class("faint").children(own.noPanel),
      );
    },
  })
  .pipe(Component.provide([GetUsage.layer, GetUsageDays.layer, GetLook.layer, ShowPassword.layer]));
