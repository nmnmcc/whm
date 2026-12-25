/** What somebody may do in an account, in one line. */
import { Array } from "effect";

import type { ContactPermission } from "#domain/Vocabulary";

import type { SharedMessages } from "./Messages.ts";
import type { Words } from "./Words.ts";

export const permissionsIn = (
  { format, messages: { vocabulary } }: Pick<Words<Pick<SharedMessages, "vocabulary">>, "format" | "messages">,
  permissions: ReadonlyArray<ContactPermission>,
): string => format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]));
