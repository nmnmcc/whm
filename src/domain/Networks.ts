/** Networks, in many places of the world, where a company has accounts and where readers tell others about its pages. */
import { Schema, Struct } from "effect";

const networks = {
  bilibili: "Bilibili",
  bluesky: "Bluesky",
  discord: "Discord",
  facebook: "Facebook",
  github: "GitHub",
  gitlab: "GitLab",
  hatena: "Hatena Bookmark",
  instagram: "Instagram",
  kakaotalk: "KakaoTalk",
  line: "LINE",
  linkedin: "LinkedIn",
  mastodon: "Mastodon",
  matrix: "Matrix",
  pinterest: "Pinterest",
  reddit: "Reddit",
  telegram: "Telegram",
  threads: "Threads",
  tiktok: "TikTok",
  wechat: "WeChat",
  weibo: "Weibo",
  whatsapp: "WhatsApp",
  x: "X",
  xiaohongshu: "Xiaohongshu",
  xing: "XING",
  youtube: "YouTube",
} as const;

export const Network = Schema.Literals(Struct.keys(networks));
export type Network = typeof Network.Type;

export const nameOfNetwork = (network: Network): string => networks[network];
