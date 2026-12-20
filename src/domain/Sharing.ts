/** Networks on which readers can tell others about news. A plain link leads there, so that no network learns of a reader before. */
import { Schema, Struct } from "effect";

/** Their names, and the addresses to which the page and its title are added. */
const networks = {
  bluesky: { name: "Bluesky", page: "https://bsky.app/intent/compose", url: "text" },
  facebook: { name: "Facebook", page: "https://www.facebook.com/sharer/sharer.php", url: "u" },
  hatena: { name: "Hatena Bookmark", page: "https://b.hatena.ne.jp/entry/panel/", url: "url" },
  line: { name: "LINE", page: "https://social-plugins.line.me/lineit/share", url: "url" },
  linkedin: { name: "LinkedIn", page: "https://www.linkedin.com/sharing/share-offsite/", url: "url" },
  reddit: { name: "Reddit", page: "https://www.reddit.com/submit", url: "url", title: "title" },
  telegram: { name: "Telegram", page: "https://t.me/share/url", url: "url", title: "text" },
  weibo: { name: "Weibo", page: "https://service.weibo.com/share/share.php", url: "url", title: "title" },
  whatsapp: { name: "WhatsApp", page: "https://wa.me/", url: "text" },
  x: { name: "X", page: "https://x.com/intent/post", url: "url", title: "text" },
  xing: { name: "XING", page: "https://www.xing.com/spi/shares/new", url: "url" },
} as const satisfies Readonly<
  Record<string, { readonly name: string; readonly page: string; readonly url: string; readonly title?: string }>
>;

export const ShareNetwork = Schema.Literals(Struct.keys(networks));
export type ShareNetwork = typeof ShareNetwork.Type;

export const networkName = (network: ShareNetwork): string => networks[network].name;

/** Where somebody tells others on a network about a page. */
export const shareAddress = (
  network: ShareNetwork,
  { title, url }: { readonly title: string; readonly url: string },
) => {
  const to = networks[network];
  const address = new URL(to.page);
  address.searchParams.set(to.url, url);
  if ("title" in to) address.searchParams.set(to.title, title);
  return address.href;
};
