/** Words, numbers and dates for someone in particular, and the operator's own texts in their language. */
import { inUse } from "#domain/OwnWords";
import type { Settings } from "#domain/Settings";
import { catalogs } from "#localization/Catalogs";
import { inOwnWords } from "#localization/OwnWords";
import * as Words from "#localization/Words";

export type { Reads } from "#localization/Words";

export const wordingFor = (reads: Words.Reads, settings: Settings) =>
  Words.make(
    reads,
    settings,
    inOwnWords(reads.language, inUse(settings.ownWords[reads.language]), catalogs[reads.language]),
  );
export type Wording = ReturnType<typeof wordingFor>;
