/** Where the project is, as its `package.json` says. */
import { String } from "effect";

import packageJson from "../../package.json" with { type: "json" };

/** The address of this site. It ends with a slash. */
export const site = new URL(packageJson.homepage);

export const repository = String.replace(/^git\+(.*)\.git$/, "$1")(packageJson.repository.url);

/** A file of the source, where everyone can read it. */
export const fileAt = (path: string): string => `${repository}/blob/main/${path}`;
