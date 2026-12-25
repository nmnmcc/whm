/** What a member has asked for: what they want to do, for how long, why, and until when somebody can answer. */
import type { Html } from "effect/ui/html";

import { Facts, Moment } from "#components/Show";
import type { Wording } from "#components/Words";
import type { OpenRequest } from "#domain/ContactRights";
import { permissionsIn } from "#localization/Allowed";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

export const Requested = <M>(
  h: Html.H<M>,
  words: Wording,
  own: CustomerTexts["account"]["access"],
  { askedAt, expiresAt, note, permissions, time }: OpenRequest,
) =>
  Facts(h, [
    [words.messages.rights.permissions, permissionsIn(words, permissions)],
    [own.time, words.messages.vocabulary.permissionTime[time]],
    [own.note, note],
    [own.askedOn, Moment(h, words, askedAt)],
    [own.lapses, Moment(h, words, expiresAt)],
  ]);
