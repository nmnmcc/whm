/** Where browsers and mail programs find the files of the look. */
import { Struct } from "effect";

import { addressOf, type LookFile, type Shown } from "#domain/Look";
import { addressIn } from "#domain/Site";

export const shown = (url: URL, file: LookFile): Shown => ({
  ...Struct.pick(file, ["height", "type", "width"]),
  url: addressIn({ url: url.href }, addressOf(file)),
});
