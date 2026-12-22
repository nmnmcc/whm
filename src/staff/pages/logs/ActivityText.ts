import type { Wording } from "#components/Words";
import type { Activity } from "#domain/Activity";
import { activityText as told } from "#localization/ActivityText";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** What someone did, in the words of the reader. */
export const activityText = (
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  activity: Activity,
): string => told(activity, texts, words.format, words.naming);
