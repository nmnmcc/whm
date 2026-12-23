/** The keys of programs that use the API, as administrators see their own, and those who manage the staff see all. */
import { Array } from "effect";
import { IpNetwork } from "effect/net";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { ApiKeyId } from "#domain/Ids";
import type { ApiKeyView } from "#domain/Staff";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { PermissionList } from "./Permissions.ts";
import { StaffRoute } from "./routes.ts";

type Key = typeof ApiKeyView.Type;

/** What programs did with a key. */
const usesOf = ({ admin, description }: Key): string =>
  StaffRoute.Activities.href({ search: { adminId: admin.id, program: description } });

export const KeyTable = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  keys: ReadonlyArray<Key>,
  {
    hasOwners,
    remove,
    hasLog,
  }: {
    /** Whether they belong to different people. */
    readonly hasOwners: boolean;
    /** Whether whoever looks gets to what was done with them. */
    readonly hasLog: boolean;
    /** The button that removes one. */
    readonly remove: (
      id: ApiKeyId,
      props: {
        readonly label: string;
        readonly look: "plain";
        readonly doubt: { readonly question: string; readonly consequence: string };
      },
    ) => C;
  },
) => {
  const { profile, setup } = texts;
  const { keys: own } = profile;
  return Table(h, words, {
    rows: keys,
    key: ({ id }) => id,
    empty: { add: null },
    columns: [
      { name: own.description, cell: ({ description }) => description },
      ...(hasOwners ? [{ name: setup.keys.admin, cell: ({ admin }: Key) => admin.name }] : []),
      { name: own.permissions, cell: ({ permissions }: Key) => PermissionList(h, words, texts, permissions) },
      {
        name: own.networks,
        cell: ({ networks }: Key) =>
          Array.isReadonlyArrayEmpty(networks)
            ? own.anywhere
            : words.format.list(Array.map(networks, IpNetwork.format)),
      },
      { name: own.createdAt, needsName: true, cell: ({ createdAt }: Key) => Moment(h, words, createdAt) },
      {
        name: own.lastUsedAt,
        needsName: true,
        cell: (key: Key) =>
          h.div(
            key.lastUsedAt === null ? own.never : Moment(h, words, key.lastUsedAt),
            hasLog && h.div(h.a.attr("href", usesOf(key)).children(own.uses)),
          ),
      },
      {
        name: null,
        cell: ({ description, id }: Key) =>
          remove(id, {
            label: words.messages.common.remove,
            look: "plain",
            doubt: { question: own.question(description), consequence: own.consequence },
          }),
      },
    ],
  });
};
