/** What only the page of a machine has: how one gets in, what the machine does at the moment, its key, and what it is. */
import { Array, Option, String } from "effect";
import type { Html } from "effect/ui/html";

import { Meter } from "#components/Control";
import { Copyable } from "#components/Copyable";
import { Part } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import type { MachineRead } from "#domain/Machines";
import type { OwnServiceView, Usage } from "#domain/Services";
import type { NamedKey } from "#domain/SshKey";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { AccountPassword } from "./Access.ts";
import { deedOf, hrefOf } from "./Address.ts";
import { planOf } from "./Frame.ts";
import type { ServiceRights } from "./Rights.ts";
import { nearlyAll, sizeOf, usedOf } from "./Used.ts";

/** The addresses of a machine, or the one that is known of it as long as its panel tells nothing. */
const addressesOf = ({ ip }: OwnServiceView, machine: MachineRead | null): ReadonlyArray<string> => {
  const told = Array.map(machine?.addresses ?? [], ({ address }) => address);
  return Array.isReadonlyArrayEmpty(told) && ip !== "" ? [ip] : told;
};

const isOfSix = String.includes(":");
/** What the addresses in a network begin with. Nothing for an address. */
export const networkIn = (address: string): string | null => {
  const [beginning, size] = String.split(address, "/");
  return size === undefined ? null : beginning;
};

/** What a program asks for that signs in to it. */
export const SignIn = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  service: OwnServiceView,
  machine: MachineRead | null,
  { password, seesPassword }: ServiceRights,
) => {
  const { machine: own, pieces, service: its } = texts.services;
  const { domain, id, username } = service;
  const addresses = addressesOf(service, machine);
  const entrance = Array.findFirst(addresses, (address) => networkIn(address) === null);
  const copied = (text: string) => Copyable(h, { key: text, props: { text } });
  const several = (some: ReadonlyArray<string>) =>
    Array.isReadonlyArrayEmpty(some) ? null : h.div(...Array.map(some, copied));
  return Part(
    h,
    { title: texts.services.panel.access },
    Facts(h, [
      [
        "SSH",
        username === ""
          ? null
          : Option.getOrNull(Option.map(entrance, (address) => copied(`ssh ${username}@${address}`))),
      ],
      [
        texts.store.domain.hostname,
        domain === null
          ? null
          : Copyable(h, { key: "host", props: { text: words.format.host(domain), copied: domain } }),
      ],
      ["IPv4", several(Array.filter(addresses, (address) => !isOfSix(address)))],
      ["IPv6", several(Array.filter(addresses, isOfSix))],
      [
        its.password,
        seesPassword || password !== null
          ? h.div.class("row-apart").children(
              seesPassword && AccountPassword(h, { props: { id, label: pieces.show } }),
              password !== null &&
                h.a
                  .attrs({
                    href: hrefOf(service, "access"),
                    "aria-label": words.messages.common.about(own.changePassword, its.password),
                  })
                  .children(own.changePassword),
            )
          : null,
      ],
    ]),
  );
};

/** What it uses at the moment of what it has. What its panel does not tell is left out, or stands there without a bar. */
export const Doing = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  machine: MachineRead,
  /** What its panel has told last of its traffic, which it does not count anew every minute. */
  last: Usage | null,
) => {
  const { machine: own, usage } = texts.services;
  const { cores, diskLimit, diskMegabytes, load, memoryLimit, memoryMegabytes } = machine;
  const { format } = words;
  const size = (label: string, used: number | null, limit: number | null, isBad = false) =>
    used === null
      ? limit !== null && Meter(h, { label, end: sizeOf(words, limit), value: 0, most: null })
      : Meter(h, { label, end: usedOf(words, texts, used, limit), value: used, most: limit, isBad });
  return h.div.class("stack").children(
    cores !== null &&
      Meter(h, {
        label: own.processor(format.count(cores)),
        end: load === null ? "" : format.share(load, 1),
        value: (load ?? 0) * 100,
        most: load === null ? null : 100,
      }),
    size(own.memory, memoryMegabytes, memoryLimit),
    size(
      own.disk,
      diskMegabytes,
      diskLimit,
      diskMegabytes !== null && diskLimit !== null && diskMegabytes >= diskLimit * nearlyAll,
    ),
    last !== null && size(usage.traffic, last.trafficMegabytes, last.trafficLimit),
  );
};

/** When its panel was asked, and the way to how much it was before. */
export const AsOf = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  service: OwnServiceView,
  { readAt }: MachineRead,
) =>
  h.div.class("row").children(
    h.span.class("small faint").children(Moment(h, words, readAt)),
    h.a
      .attrs({
        href: hrefOf(service, "usage"),
        "aria-label": words.messages.common.about(texts.home.allOffers, texts.services.parts.usage),
      })
      .children(texts.home.allOffers),
  );

/** The key that gets into it, as people tell keys apart. */
export const Key = <M>(
  h: Html.H<M>,
  words: Wording,
  {
    services: {
      machine: { key: own },
    },
  }: CustomerTexts,
  sshKey: NamedKey,
) =>
  Part(
    h,
    { title: words.messages.machine.sshKey },
    Rows(h, words, {
      rows: [sshKey],
      key: ({ fingerprint }) => fingerprint,
      columns: [
        { name: own.name, cell: ({ name, type }) => (name === "" ? type : name) },
        { name: own.type, cell: ({ type }) => type },
        {
          name: own.fingerprint,
          cell: ({ fingerprint }) => Copyable(h, { key: fingerprint, props: { text: fingerprint, isName: true } }),
        },
      ],
    }),
  );

/** What it is, each with what one can do about that. */
export const System = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  service: OwnServiceView,
  machine: MachineRead | null,
  { actions, changesPlan, names }: Pick<ServiceRights, "actions" | "changesPlan" | "names">,
) => {
  const { machine: own, pieces } = texts.services;
  const { format, messages, translate } = words;
  const { system } = service;
  // An address without a name is only there for whoever can give it one.
  const addresses = Array.filter(machine?.addresses ?? [], ({ reverse }) => names || reverse !== null);
  const specs =
    machine === null || machine.cores === null || machine.memoryLimit === null || machine.diskLimit === null
      ? null
      : own.specs(format.count(machine.cores), sizeOf(words, machine.memoryLimit), sizeOf(words, machine.diskLimit));
  return Part(
    h,
    { title: own.system },
    Facts(h, [
      [
        system === null ? "" : translate(system.name),
        system === null
          ? null
          : h.div
              .class("row-apart")
              .children(
                h.span(translate(system.value)),
                Array.contains(actions, "reinstall") &&
                  h.a
                    .attr("href", deedOf(service, { do: "reinstall" }))
                    .children(messages.vocabulary.machineAction.reinstall),
              ),
      ],
      [
        texts.home.plan,
        h.div
          .class("row-apart")
          .children(
            h.div(planOf(words, service), specs !== null && h.div.class("small faint").children(specs)),
            changesPlan && h.a.attr("href", hrefOf(service, "plan")).children(pieces.changePlan),
          ),
      ],
      [
        own.reverse,
        Array.isReadonlyArrayEmpty(addresses)
          ? null
          : h.div.class("stack").children(
              ...Array.map(addresses, ({ address, reverse }) =>
                h.div
                  .key(address)
                  .class("row-apart")
                  .children(
                    h.div(
                      h.div(reverse === null ? "–" : format.host(reverse)),
                      h.div.class("small faint").children(address),
                    ),
                    names &&
                      h.a
                        .attrs({
                          href: deedOf(service, { reverse: address }),
                          "aria-label": messages.common.about(messages.common.edit, address),
                        })
                        .children(messages.common.edit),
                  ),
              ),
            ),
      ],
    ]),
  );
};
