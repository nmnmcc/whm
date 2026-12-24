/** What other programs ask for to get into a service: its name there, its server, and its password. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Hosts } from "#components/Hosts";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import type { OwnServiceView } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** Accounts without an address of their own share that of their server. */
export const addressOf = ({ ip, server }: Pick<OwnServiceView, "ip" | "server">): string =>
  ip === "" ? (server?.ip ?? "") : ip;

export const Access = <M>(
  h: Html.H<M>,
  words: Wording,
  { services: { service: own } }: CustomerTexts,
  service: OwnServiceView,
) => {
  const { server, username } = service;
  const copied = (key: string, text: string) => (text === "" ? null : Copyable(h, { key, props: { text } }));
  return Facts(h, [
    [own.username, copied("username", username)],
    [
      own.server,
      server === null
        ? null
        : Copyable(h, {
            key: "server",
            props: { text: words.format.host(server.hostname), copied: server.hostname, isName: true },
          }),
    ],
    [own.ip, copied("ip", addressOf(service))],
    [
      own.nameservers,
      server === null || Array.isReadonlyArrayEmpty(server.nameservers) ? null : Hosts(h, words, server.nameservers),
    ],
  ]);
};
