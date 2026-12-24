/** Where the project is, as its `package.json` says. */
import { String } from "effect";

import packageJson from "../../package.json" with { type: "json" };

/** The name, which is the same in every language. Each one puts its own brackets around the short one. */
export const name = packageJson.productName;

/** The name in full. Everywhere else the short one is enough. */
export const fullName = `${name} (wsctl)`;

export const { version } = packageJson;

/** The address of this site. It ends with a slash. */
export const site = new URL(packageJson.homepage);

export const repository = String.replace(/^git\+(.*)\.git$/, "$1")(packageJson.repository.url);

/** A file of the source, where everyone can read it. */
export const fileAt = (path: string): string => `${repository}/blob/main/${path}`;
