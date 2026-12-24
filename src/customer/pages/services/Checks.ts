/** What the domain of a website should have, beside what was found when it was looked at last. */
import { Array, Equal, HashSet } from "effect";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { CertificateBadge } from "#components/Status";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { CertificateState, HostedLook } from "#domain/Hosted";
import type { OwnServiceView } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { addressOf } from "./Access.ts";

interface Check {
  readonly item: string;
  readonly expected: ReadonlyArray<string>;
  readonly found: ReadonlyArray<string>;
  readonly isMet: boolean;
  /** What says more than that it is met or not. */
  readonly certificate?: CertificateState;
}

/** One of several addresses is enough, and name servers have to be the same, in whatever order. */
export const checksOf = (
  { format, messages }: Pick<Wording, "format" | "messages">,
  { services: { checks: own, service: texts } }: CustomerTexts,
  service: Pick<OwnServiceView, "ip" | "server">,
  look: HostedLook,
): ReadonlyArray<Check> => {
  const ip = addressOf(service);
  const expected = service.server?.nameservers ?? [];
  const found = look.nameservers ?? [];
  const { certificate, certificateState: state } = look;
  return [
    ...(ip === ""
      ? []
      : [
          {
            item: `${own.address}, ${format.host(look.domain)}`,
            expected: [ip],
            found: look.addresses,
            isMet: look.leading === "here",
          },
        ]),
    ...(Array.isReadonlyArrayEmpty(expected) || look.nameservers === null
      ? []
      : [
          {
            item: texts.nameservers,
            expected: Array.map(expected, format.host),
            found: Array.map(found, format.host),
            isMet: Equal.equals(HashSet.fromIterable(expected), HashSet.fromIterable(found)),
          },
        ]),
    {
      item: messages.registry.hosted.certificate,
      expected: [],
      found: certificate._tag === "Shown" ? [certificate.issuer] : [],
      isMet: state === "valid" || state === "expiring",
      certificate: state,
    },
  ];
};

const several = <M>(h: Html.H<M>, all: ReadonlyArray<string>, isMet = true) =>
  Array.isReadonlyArrayNonEmpty(all) &&
  h.div.class(!isMet && "late").children(...Array.map(all, (each) => h.div.key(each).children(each)));

export const Checks = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  service: Pick<OwnServiceView, "ip" | "server">,
  look: HostedLook,
) => {
  const { checks: own } = texts.services;
  return Part(
    h,
    { title: own.title },
    Table(h, words, {
      rows: checksOf(words, texts, service, look),
      key: ({ item }) => item,
      empty: { add: null },
      columns: [
        { name: own.item, cell: ({ item }) => item },
        { name: own.expected, cell: ({ expected }) => several(h, expected) },
        { name: own.found, cell: ({ found, isMet }) => several(h, found, isMet) },
        {
          name: texts.services.list.status,
          cell: ({ certificate, isMet }) =>
            certificate === undefined
              ? Status(h, isMet ? "good" : "bad", isMet ? own.same : own.differs)
              : CertificateBadge(h, words, certificate),
        },
      ],
    }),
  );
};
