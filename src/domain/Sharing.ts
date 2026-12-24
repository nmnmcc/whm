/** Networks on which readers can tell others about news. A plain link leads there, so that no network learns of a reader before. */
import { Schema, Struct } from "effect";

import type { Network } from "./Networks.ts";

/** The addresses to which the page and its title are added. */
const networks = {
  bluesky: { page: "https://bsky.app/intent/compose", url: "text" },
  facebook: { page: "https://www.facebook.com/sharer/sharer.php", url: "u" },
  hatena: { page: "https://b.hatena.ne.jp/entry/panel/", url: "url" },
  line: { page: "https://social-plugins.line.me/lineit/share", url: "url" },
  linkedin: { page: "https://www.linkedin.com/sharing/share-offsite/", url: "url" },
  reddit: { page: "https://www.reddit.com/submit", url: "url", title: "title" },
  telegram: { page: "https://t.me/share/url", url: "url", title: "text" },
  weibo: { page: "https://service.weibo.com/share/share.php", url: "url", title: "title" },
  whatsapp: { page: "https://wa.me/", url: "text" },
  x: { page: "https://x.com/intent/post", url: "url", title: "text" },
  xing: { page: "https://www.xing.com/spi/shares/new", url: "url" },
} as const satisfies Partial<Record<Network, { readonly page: string; readonly url: string; readonly title?: string }>>;

export const ShareNetwork = Schema.Literals(Struct.keys(networks));
export type ShareNetwork = typeof ShareNetwork.Type;

interface Shared {
  readonly title: string;
  readonly url: string;
}

/** Begins a mail about a page in the program of the reader. */
export const mailAddress = ({ title, url }: Shared): string =>
  `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`;

/** Where somebody tells others on a network about a page. */
export const shareAddress = (network: ShareNetwork, { title, url }: Shared) => {
  const to = networks[network];
  const address = new URL(to.page);
  address.searchParams.set(to.url, url);
  if ("title" in to) address.searchParams.set(to.title, title);
  return address.href;
};
