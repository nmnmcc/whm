/** What was seen of a domain: where its name leads, and the certificate of its website. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { DomainLook } from "#domain/Hosted";

import { Facts, Moment, Status } from "./Show.ts";
import { CertificateBadge, LeadingBadge } from "./Status.ts";
import type { Wording } from "./Words.ts";

/** Whether the name leads somewhere else than to its service. */
const isAstray = ({ leading }: DomainLook) => leading === "elsewhere" || leading === "nowhere";

/** A name without a website here may well have none, and without an address there is nothing to warn of. */
const isUnsafe = ({ certificateState, leading }: DomainLook) =>
  leading !== null && leading !== "nowhere" && (certificateState === "invalid" || certificateState === "missing");

/** What has to be done about it, if anything. */
export const LookWarnings = <M, C extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  words: Wording,
  look: DomainLook,
  /** What helps if it leads elsewhere, where that can be said more exactly. */
  remedy?: C,
) => {
  const { hosted: own } = words.messages.registry;
  return h.div
    .class("stack")
    .children(
      isAstray(look) && (remedy ?? h.p.class("notice notice-warn").children(own.astray)),
      isUnsafe(look) && h.p.class("notice notice-warn").children(own.unsafe),
    );
};

/** The same in few words, for a page about more than that. What explains a problem is there only with one. */
export const lookFacts = <M>(h: Html.H<M>, words: Wording, look: DomainLook) => {
  const { hosted: own } = words.messages.registry;
  const { addresses, certificate, certificateState, checkedAt, leading } = look;
  const shown = certificate._tag === "Shown" ? certificate : null;
  const missing = certificate._tag === "Missing" ? certificate : null;
  const unsafe = isUnsafe(look);
  return [
    [own.leads, leading === null ? null : LeadingBadge(h, words, leading)],
    [own.addresses, isAstray(look) ? words.format.list(addresses) : null],
    [
      own.certificate,
      shown === null || certificateState === "invalid"
        ? CertificateBadge(h, words, certificateState)
        : Status(
            h,
            certificateState === "expiring" ? "warn" : "good",
            own.until(words.format.day(words.format.dayOf(shown.validUntil))),
          ),
    ],
    [own.problem, unsafe ? (shown?.problem ?? null) : null],
    [own.why, unsafe && missing !== null ? words.messages.vocabulary.unread[missing.reason] : null],
    [own.detail, unsafe ? (missing?.detail ?? null) : null],
    [own.checkedAt, Moment(h, words, checkedAt)],
  ] as const;
};

export const LookFacts = <M, C extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  words: Wording,
  look: DomainLook | null,
  /** What helps if it leads elsewhere, where that can be said more exactly. */
  remedy?: C,
) => {
  const { hosted: own } = words.messages.registry;
  if (look === null) return h.p(own.notYet);
  const { addresses, certificate, certificateState, checkedAt, leading } = look;
  const shown = certificate._tag === "Shown" ? certificate : null;
  const missing = certificate._tag === "Missing" ? certificate : null;
  return h.div.class("stack").children(
    LookWarnings(h, words, look, remedy),
    Facts(h, [
      [own.leads, leading === null ? null : LeadingBadge(h, words, leading)],
      [
        own.addresses,
        Array.isReadonlyArrayEmpty(addresses)
          ? null
          : h.div.children(...Array.map(addresses, (address) => h.div.key(address).children(address))),
      ],
      [own.certificate, CertificateBadge(h, words, certificateState)],
      [own.issuer, shown?.issuer ?? null],
      [own.validUntil, shown === null ? null : Moment(h, words, shown.validUntil)],
      [own.problem, shown?.problem ?? null],
      [own.why, missing === null ? null : words.messages.vocabulary.unread[missing.reason]],
      [own.detail, missing?.detail ?? null],
      [own.checkedAt, Moment(h, words, checkedAt)],
    ]),
  );
};
