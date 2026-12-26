/** What a domain is set to, each with its switch or with the way to where it is changed. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { GetSigning, signingLine } from "#components/domain/Signing";
import { SettingLines } from "#components/Lines";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AutoRenewal } from "../renewals/AutoRenewal.ts";
import { hrefOf } from "./Address.ts";
import { LockSwitch, ProtectionSwitch, ResendButton } from "./Deeds.ts";
import { GetInformation, GetVerification, ListExtraOffers } from "./Queries.ts";
import { isSwitched, rightsOf } from "./Rights.ts";

export const Settings = Html.component({
  name: "DomainSettings",
  props: Schema.Struct({
    domain: OwnDomainView,
    /** Whether all of them are shown, or only those that protect it. */
    isWhole: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    information: {
      query: GetInformation,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("lock") ? { params: { id: domain.id } } : undefined,
    },
    verification: {
      query: GetVerification,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("verification") ? { params: { id: domain.id } } : undefined,
    },
    signing: {
      query: GetSigning,
      args: ({ props: { domain, isWhole }, reads: { visit } }) =>
        !isWhole && rightsOf(visit, domain).can("sign") ? { params: { id: domain.id } } : undefined,
    },
    offers: {
      query: ListExtraOffers,
      args: ({ props: { domain }, reads: { visit } }) =>
        domain.status === "active" && rightsOf(visit, domain).may("orders") ? { params: { id: domain.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { settings: own } = texts.domains;
      const { domain, isWhole } = h.props;
      const { extras, id, name, nameservers, outlook, registrant } = domain;
      const { can, may } = rightsOf(visit, domain);
      const host = words.format.host(name);
      const { session } = visit;

      const isLocked = Option.getOrNull(AsyncResult.value(h.queries.information))?.isLocked ?? null;
      const lock = can("lock") && {
        key: "lock",
        name: own.lock,
        about:
          isLocked === null && AsyncResult.isFailure(h.queries.information) ? words.messages.registry.unanswered : "",
        end:
          isLocked !== null &&
          LockSwitch(h, {
            props: {
              subject: id,
              id: `lock-${id}`,
              isOn: isLocked,
              isOff: false,
              isBare: true,
              label: own.lock,
              told: { on: own.locked(host), off: own.unlocked(host) },
            },
          }),
      };

      const held = Option.getOrNull(Array.findFirst(extras, ({ extra }) => extra === "idProtection"));
      const offer = Option.getOrNull(
        Option.flatMap(
          AsyncResult.value(h.queries.offers),
          Array.findFirst(({ extra }) => extra === "idProtection"),
        ),
      );
      const known = held ?? offer;
      const isFree = known !== null && isSwitched(known);
      const protection = (held !== null || isFree) && {
        key: "protection",
        name: words.messages.vocabulary.domainExtra.idProtection,
        about:
          held !== null && held.endsOn !== null
            ? texts.domains.extras.endsOn(words.format.day(held.endsOn))
            : held !== null && !isFree
              ? words.messages.vocabulary.extraStatus[held.status]
              : "",
        end:
          isFree &&
          ProtectionSwitch(h, {
            props: {
              subject: id,
              id: `protection-${id}`,
              isOn: held !== null && held.endsOn === null,
              isOff: !may("orders") || !may("domains.change"),
              isBare: true,
              label: words.messages.vocabulary.domainExtra.idProtection,
              told: { on: own.isProtected(host), off: own.isOpen(host) },
            },
          }),
      };

      const signing = !isWhole && can("sign") && signingLine(h, words, domain, h.queries.signing);

      const { isChanging, isVerified } = Option.getOrElse(AsyncResult.value(h.queries.verification), () => ({
        isChanging: false,
        isVerified: null,
      }));
      const link = (what: string, href: string) =>
        h.a.attrs({ href, "aria-label": common.about(common.edit, what) }).children(common.edit);
      const email = (isWhole || isVerified !== null || isChanging) && {
        key: "email",
        name: own.email,
        about: Array.join(
          [
            registrant.email,
            ...(isChanging
              ? [own.changing]
              : isVerified === null
                ? []
                : [isVerified ? own.confirmed : own.unconfirmed]),
          ],
          " · ",
        ),
        end:
          isChanging || isVerified === false
            ? ResendButton(h, {
                props: {
                  subject: id,
                  label: words.messages.registry.verification.resend,
                  look: "text",
                  success: words.messages.registry.verification.sent,
                },
              })
            : can("contacts") && link(own.email, hrefOf(name, "contacts")),
      };

      const renewal = isWhole &&
        outlook !== null &&
        session !== null && {
          key: "renewal",
          name: texts.renewals.automatic,
          about: "",
          end: AutoRenewal(h, words, texts, session, outlook, true),
        };
      const servers = isWhole &&
        Array.isReadonlyArrayNonEmpty(nameservers) && {
          key: "servers",
          name: own.servers,
          about: Array.join(Array.map(nameservers, words.format.host), ", "),
          end: can("nameservers") && link(own.servers, CustomerRoute.DomainServers.href({ params: { name } })),
        };

      return Part(
        h,
        { title: isWhole ? own.title : own.protection },
        SettingLines(h, [renewal, lock, protection, signing, email, servers]),
      );
    },
  })
  .pipe(Component.provide([GetInformation.layer, GetVerification.layer, GetSigning.layer, ListExtraOffers.layer]));
