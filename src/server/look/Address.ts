/** Where the files of the look are. Another file has another address, so that browsers can keep each of them. */
import { String, Struct } from "effect";

import type { LookFile, LookFileKind, Shown } from "#domain/Look";
import { addressIn } from "#domain/Site";

export const versionOf = ({ storedAs }: LookFile): string => String.slice(0, 8)(storedAs);

/** The address without its version leads to the one that is in use. */
export const pathOf = (kind: LookFileKind, file: LookFile): `/${string}` => `/look/${kind}?v=${versionOf(file)}`;

export const shown = (url: URL, kind: LookFileKind, file: LookFile): Shown => ({
  ...Struct.pick(file, ["height", "type", "width"]),
  url: addressIn({ url: url.href }, pathOf(kind, file)),
});
