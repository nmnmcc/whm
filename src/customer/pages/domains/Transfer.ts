/** How a domain leaves: to another provider with its code or its tag, or altogether. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Leaving } from "#components/domain/Leaving";
import { type Effect, Effects } from "#components/Effects";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import * as Revealed from "#components/Revealed";
import { Day, Status } from "#components/Show";
import { Stages } from "#components/Stages";
import { Words } from "#components/Words";
import { DomainId } from "#domain/Ids";
import { OwnDomainView } from "#domain/OwnDomains";
import { forwardedBy } from "#domain/Zone";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { SetLock } from "./Deeds.ts";
import { Tabs } from "./Frame.ts";
import { HandOver } from "./HandOver.ts";
import { GetForwards, GetInformation, GetRecords } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";

class ShowAuthCode extends UiHttpApi.CommandService<ShowAuthCode>()("customer/ShowAuthCode", {
  ...commands,
  group: "domains",
  endpoint: "showAuthCode",
  invalidates: () => [],
}) {}

const LockButton = Action.make("LockButton", Schema.Struct({ id: DomainId, isLocked: Schema.Boolean }), {
  command: SetLock,
  args: ({ id, isLocked }) => ({ params: { id }, payload: { isLocked } }),
});
const TransferCode = Revealed.make("TransferCode", DomainId, {
  command: ShowAuthCode,
  args: (id) => ({ params: { id } }),
  secretOf: Struct.get("code"),
});

export const Transfer = Html.component({
  name: "Transfer",
  props: Schema.Struct({ domain: OwnDomainView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    information: {
      query: GetInformation,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("lock") ? { params: { id: domain.id } } : undefined,
    },
    records: {
      query: GetRecords,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("records") ? { params: { id: domain.id } } : undefined,
    },
    forwards: {
      query: GetForwards,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("forwards") ? { params: { id: domain.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { overview, pageOf, parts, transfer: own } = texts.domains;
      const { domain } = h.props;
      const { actions, autoRenew, expiresOn, handover, id, name, recurring, registrant } = domain;
      const rights = rightsOf(visit, domain);
      const { can } = rights;
      const host = format.host(name);
      const isLocked = Option.getOrNull(AsyncResult.value(h.queries.information))?.isLocked ?? null;
      const zone = Option.getOrNull(AsyncResult.value(h.queries.records));
      const forwarding = Option.getOrNull(AsyncResult.value(h.queries.forwards));

      const records = zone !== null && zone.isServed ? (zone.records ?? []) : [];
      const forwards = forwarding !== null && forwarding.isServed ? forwardedBy(forwarding.forwards ?? []) : [];
      // With another customer here it stays as it is.
      const isLeaving = can("authCode") || can("release") || can("removal");
      const effects: ReadonlyArray<Effect> = [
        ...(Array.isReadonlyArrayEmpty(records)
          ? []
          : [{ icon: "domain" as const, name: own.records, end: format.number(records.length) }]),
        ...(Array.isReadonlyArrayEmpty(forwards)
          ? []
          : [{ icon: "mail" as const, name: own.forwards, end: format.number(forwards.length) }]),
        ...(autoRenew
          ? [
              {
                icon: "renew" as const,
                name: own.renewal,
                end:
                  domain.years === 1
                    ? texts.store.price.annually(format.money(recurring))
                    : texts.products.perYears(format.money(recurring), format.number(domain.years)),
              },
            ]
          : []),
      ];

      return Page(h, {
        props: { title: parts.transfer, headTitle: pageOf(parts.transfer, host), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              state: isLocked !== null && (isLocked ? Status(h, "good", own.locked) : Status(h, "warn", own.unlocked)),
              actions: [
                can("lock") &&
                  isLocked === false &&
                  LockButton(h, { key: "lock", props: { subject: { id, isLocked: true }, label: own.lock } }),
                can("unlock") &&
                  isLocked === true &&
                  LockButton(h, {
                    key: "unlock",
                    props: {
                      subject: { id, isLocked: false },
                      label: own.unlock,
                      look: "main",
                      doubt: { question: own.unlockQuestion(host), consequence: own.unlockConsequence },
                    },
                  }),
              ],
            }),
            Tabs(h, words, texts, rights, domain, "transfer"),
            Figures(h, [[overview.expires, expiresOn === null ? null : Day(h, words, expiresOn)]]),
            can("authCode") &&
              isLocked !== null &&
              Stages(
                h,
                [
                  { key: "unlock", label: own.stages.unlock },
                  { key: "code", label: own.stages.code },
                  { key: "request", label: own.stages.request },
                  { key: "done", label: own.stages.done },
                ],
                isLocked ? "unlock" : "code",
              ),
            h.div.class("beside").children(
              h.div.class("stack stack-l").children(
                can("authCode") &&
                  Part(
                    h,
                    { title: own.code },
                    isLocked === true
                      ? h.p.class("faint").children(own.lockedFirst)
                      : TransferCode(h, {
                          props: { id, object: host, label: own.showCode, nothing: own.mailed(registrant.email) },
                        }),
                  ),
                handover !== null && HandOver(h, { props: { id, offer: handover.offer } }),
                (can("release") || can("removal")) && Leaving(h, { props: { id, name, actions } }),
              ),
              h.aside
                .class("stack stack-l")
                .children(isLeaving && Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects)),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([GetInformation.layer, GetRecords.layer, GetForwards.layer, SetLock.layer, ShowAuthCode.layer]),
  );
