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

type Key = typeof ApiKeyView.Type;

export const KeyTable = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  { profile, setup }: StaffTexts,
  keys: ReadonlyArray<Key>,
  {
    hasOwners,
    remove,
  }: {
    /** Whether they belong to different people. */
    readonly hasOwners: boolean;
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
  const { keys: own } = profile;
  return Table(h, words, {
    rows: keys,
    key: ({ id }) => id,
    columns: [
      { name: own.description, cell: ({ description }) => description },
      ...(hasOwners ? [{ name: setup.keys.admin, cell: ({ admin }: Key) => admin.name }] : []),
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
        cell: ({ lastUsedAt }: Key) => (lastUsedAt === null ? own.never : Moment(h, words, lastUsedAt)),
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
