/** The keys of programs that use the API, as administrators see their own, and those who manage the staff see all. */
import { Array } from "effect";
import { IpNetwork } from "effect/net";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Day, Status } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { ApiKeyId } from "#domain/Ids";
import { type ApiKeyView, keyStateAt } from "#domain/Staff";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { PermissionList } from "./Permissions.ts";
import { StaffRoute } from "./routes.ts";

/** What programs did with a key. */
const usesOf = ({ admin, description }: ApiKeyView): string =>
  StaffRoute.Activities.href({ search: { adminId: admin.id, program: description } });

export const KeyTable = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  keys: ReadonlyArray<ApiKeyView>,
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
        readonly look: "text";
        readonly doubt: { readonly question: string; readonly consequence: string };
      },
    ) => C;
  },
) => {
  const { profile, setup } = texts;
  const { keys: own } = profile;
  const { dayOf } = words.format;
  return Table(h, words, {
    rows: keys,
    key: ({ id }) => id,
    empty: { add: null },
    columns: [
      { name: own.description, cell: ({ description }) => description },
      // Whose it is counts more than since when, and there is no room for both.
      hasOwners
        ? { name: setup.keys.admin, cell: ({ admin }: ApiKeyView) => admin.name }
        : { name: own.createdAt, cell: ({ createdAt }: ApiKeyView) => Day(h, words, dayOf(createdAt)), isShort: true },
      {
        name: own.permissions,
        cell: ({ permissions }: ApiKeyView) => PermissionList(h, words, texts, permissions, own.asOwner),
      },
      {
        name: own.networks,
        cell: ({ networks }: ApiKeyView) =>
          Array.isReadonlyArrayEmpty(networks)
            ? own.anywhere
            : words.format.list(Array.map(networks, IpNetwork.format)),
      },
      {
        name: own.expiresAt,
        isShort: true,
        cell: ({ expiresAt }: ApiKeyView) => {
          const state = keyStateAt(words.openedAt, expiresAt);
          return h.div(
            expiresAt === null ? own.endless : Day(h, words, dayOf(expiresAt)),
            state === "expiring" && h.div(Status(h, "warn", own.ending)),
            state === "expired" && h.div(Status(h, "bad", own.ended)),
          );
        },
      },
      {
        name: own.lastUsedAt,
        isShort: true,
        cell: (key: ApiKeyView) =>
          h.div(
            key.lastUsedAt === null ? own.never : Day(h, words, dayOf(key.lastUsedAt)),
            hasLog && h.div(h.a.attr("href", usesOf(key)).children(own.uses)),
          ),
      },
      {
        name: null,
        isShort: true,
        cell: ({ description, id }: ApiKeyView) =>
          remove(id, {
            label: words.messages.common.remove,
            look: "text",
            doubt: { question: own.question(description), consequence: own.consequence },
          }),
      },
    ],
  });
};
