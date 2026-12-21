/** What was seen of the domain of a hosting service: where its name leads, and the certificate of its website. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { HostedLook } from "#domain/Hosted";

import { Facts, Moment } from "./Show.ts";
import { CertificateBadge, LeadingBadge } from "./Status.ts";
import type { Wording } from "./Words.ts";

export const HostedLookFacts = <M>(h: Html.H<M>, words: Wording, look: HostedLook | null) => {
  const { hosted: own } = words.messages.registry;
  if (look === null) return h.p(own.notYet);
  const { addresses, certificate, certificateState, checkedAt, leading } = look;
  const isAstray = leading === "elsewhere" || leading === "nowhere";
  const shown = certificate._tag === "Shown" ? certificate : null;
  const missing = certificate._tag === "Missing" ? certificate : null;
  return h.div.class("stack").children(
    isAstray && h.p.class("notice notice-warn").children(own.astray),
    certificateState !== "valid" && h.p.class("notice notice-warn").children(own.unsafe),
    Facts(h, [
      [own.leads, LeadingBadge(h, words, leading)],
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
