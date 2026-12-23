/** What was seen of a domain: where its name leads, and the certificate of its website. */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { DomainLook } from "#domain/Hosted";

import { Facts, Moment } from "./Show.ts";
import { CertificateBadge, LeadingBadge } from "./Status.ts";
import type { Wording } from "./Words.ts";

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
  const isAstray = leading === "elsewhere" || leading === "nowhere";
  const shown = certificate._tag === "Shown" ? certificate : null;
  const missing = certificate._tag === "Missing" ? certificate : null;
  return h.div.class("stack").children(
    isAstray && (remedy ?? h.p.class("notice notice-warn").children(own.astray)),
    // A name without a website here may well have none, and without an address there is nothing to warn of.
    leading !== null &&
      leading !== "nowhere" &&
      certificateState !== "valid" &&
      h.p.class("notice notice-warn").children(own.unsafe),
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
