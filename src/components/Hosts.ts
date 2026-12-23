/** Names of hosts, each with a button that copies it, as they are entered at another provider. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { HostName } from "#domain/Text";

import { Copyable } from "./Copyable.ts";
import type { Wording } from "./Words.ts";

export const Hosts = <M>(h: Html.H<M>, { format }: Wording, hosts: ReadonlyArray<HostName>) =>
  h.div.children(
    ...Array.map(hosts, (host) =>
      h.div
        .key(host)
        .children(Copyable(h, { key: host, props: { text: format.host(host), copied: host, isName: true } })),
    ),
  );
