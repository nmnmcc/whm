/** What other programs ask for to get into a service: its name there, its server, and its password. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Hosts } from "#components/Hosts";
import * as Revealed from "#components/Revealed";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import type { OwnServiceView } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands } from "../../Client.ts";

export class ShowPassword extends UiHttpApi.CommandService<ShowPassword>()("customer/ShowServicePassword", {
  ...commands,
  group: "services",
  endpoint: "showPassword",
  invalidates: () => [],
}) {}

const AccountPassword = Revealed.make("AccountPassword", ServiceId, {
  command: ShowPassword,
  args: (id) => ({ params: { id } }),
  secretOf: ({ password }) => password,
});

/** Accounts without an address of their own share that of their server. */
export const addressOf = ({ ip, server }: Pick<OwnServiceView, "ip" | "server">): string =>
  ip === "" ? (server?.ip ?? "") : ip;

export const Access = <M>(
  h: Html.H<M>,
  words: Wording,
  { services: { pieces, service: own } }: CustomerTexts,
  service: OwnServiceView,
  /** Whether whoever looks may see its password. */
  seesPassword: boolean,
) => {
  const { id, server, sshKey, username } = service;
  const copied = (key: string, text: string) => (text === "" ? null : Copyable(h, { key, props: { text } }));
  return Facts(h, [
    [own.username, copied("username", username)],
    [own.password, seesPassword ? AccountPassword(h, { props: { id, label: pieces.show } }) : null],
    [words.messages.machine.sshKey, copied("sshKey", sshKey ?? "")],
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
