/** The choice of what an administrator gets mails about, and whether each comes at once or all of a day together. */
import { Array, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type { Cell } from "#components/Form";
import { noticeNeeds } from "#domain/Access";
import type { Permission } from "#domain/Permission";
import { NoticeWay, type NoticeWays, StaffNotice } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

const ways = [...NoticeWay.literals, "off"] as const;

export const NoticeFields = <M, Whole extends object>(
  h: Html.H<M>,
  fields: Fields<M, Whole>,
  { profile: { own } }: StaffTexts,
  cell: Cell<NoticeWays, Whole>,
  /** What whoever gets them may do. About what they could not look at they have no mails. */
  may: (permission: Permission) => boolean,
) =>
  h.div.class("notice-ways").children(
    ...Array.map(
      Array.filter(StaffNotice.literals, (notice) => may(noticeNeeds[notice])),
      (notice) =>
        h.div.key(notice).children(
          fields.segments<(typeof ways)[number]>(
            {
              path: `${cell.path}.${notice}`,
              value: cell.value[notice] ?? "off",
              set: (way) =>
                cell.set(way === "off" ? Struct.omit(cell.value, [notice]) : { ...cell.value, [notice]: way }),
            },
            {
              label: own.notice[notice],
              options: Array.map(ways, (value) => ({ value, label: own.ways[value] })),
            },
          ),
        ),
    ),
  );
