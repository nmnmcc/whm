import type { Wording } from "#components/Words";
import { Activity } from "#domain/Activity";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

/** What someone did, in the words of the reader. */
export const activityText = (
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  activity: Activity,
): string =>
  Activity.match(
    // The log keeps the name by which wsctl knows a processor.
    "gateway" in activity ? { ...activity, gateway: moduleName(activity.gateway, texts.modules) } : activity,
    texts.activity(words.format),
  );
