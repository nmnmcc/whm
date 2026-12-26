/**
 * Who has given others something of an account, and whether they could do so still. What a member gives ends with their
 * right to it: whoever has left, was removed or may no more keeps no way in by an address that they named before.
 */
import { Array, Effect } from "effect";

import { type Allowed, mayStill } from "#domain/ContactRights";
import type { UserId } from "#domain/Ids";
import type { HostName } from "#domain/Text";
import type { ContactPermission } from "#domain/Vocabulary";

import { Office } from "./Operation.ts";

/** An account with those who are in it. */
export const ofGivers = {
  columns: { currency: true, name: true, ownerId: true },
  with: { contacts: { columns: { grants: true, rights: true, userId: true } } },
} as const;

interface Member extends Allowed {
  readonly userId: UserId | null;
}

interface Given {
  readonly giverId: UserId;
  readonly customer: { readonly ownerId: UserId | null; readonly contacts: ReadonlyArray<Member> };
  /** The domain or the website that it is about, as a member may get to one only. */
  readonly name: HostName;
}

/** Whether what somebody has given stands, by what they need to give it. */
export const standing = Effect.fnUntraced(function* (needed: ContactPermission) {
  const { now, today } = yield* Office;
  return ({ customer, giverId, name }: Given): boolean =>
    customer.ownerId === giverId ||
    Array.some(
      customer.contacts,
      (member) =>
        member.userId === giverId && mayStill(member, needed, now, today) && (member.rights?.website ?? name) === name,
    );
});
