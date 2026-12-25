/** What the list of the administrators and the page of one of them share. */
import { DateTime } from "effect";
import type { Html } from "effect/ui/html";

import { Icon } from "#components/Icon";
import { Status } from "#components/Show";
import type { Wording } from "#components/Words";
import type { StaffVisit } from "#domain/Site";
import type { AdminView, WorkKind } from "#domain/Staff";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { portraitAt } from "../../Client.ts";
import type { AdminState } from "../../routes.ts";

/** How it stands with an account. An invitation can be over, and is an invitation all the same. */
export const stateOf = ({ disabled, hasJoined, leavesAt }: AdminView): AdminState =>
  disabled ? "shut" : leavesAt !== null ? "leaving" : hasJoined ? "active" : "invited";

export const AdminBadge = <M>(
  h: Html.H<M>,
  { format, openedAt }: Wording,
  { setup: { admins: own } }: StaffTexts,
  admin: AdminView,
) => {
  const { invitedUntil, leavesAt } = admin;
  if (admin.disabled) return Status(h, "bad", own.shut);
  if (leavesAt !== null) return Status(h, "warn", own.leavesAt(format.instant(leavesAt)));
  if (admin.hasJoined) return Status(h, "good", own.active);
  return invitedUntil !== null && DateTime.isGreaterThan(invitedUntil, openedAt)
    ? Status(h, "warn", own.invited)
    : Status(h, "bad", own.invitationOver);
};

/** The picture of an administrator, or what stands for one. */
export const Face = <M>(h: Html.H<M>, { site }: Pick<StaffVisit, "site">, { picture }: Pick<AdminView, "picture">) =>
  picture === null
    ? h.span.class("face").children(Icon(h, "customer"))
    : h.img.class("face").attrs({ src: portraitAt(site, picture), alt: "" });

/** What work is called of which somebody has some. */
export const workNames = ({ frame, titles }: StaffTexts): Readonly<Record<WorkKind, string>> => ({
  tickets: titles.Tickets,
  todos: titles.Todos,
  projects: titles.Projects,
  waiting: frame.areas.overview,
});
