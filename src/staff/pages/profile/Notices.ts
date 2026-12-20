/** The choice of what an administrator gets mails about. */
import { Array } from "effect";

import { StaffNotice } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const noticesIn = ({ profile: { own } }: StaffTexts) => ({
  label: own.notices,
  hint: own.noticesHint,
  options: Array.map(StaffNotice.literals, (value) => ({ value, label: own.notice[value] })),
});
