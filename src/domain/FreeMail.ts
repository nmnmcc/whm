/** Providers with whom anybody opens a mailbox in a minute, so that an address there says little of whoever has it. */
import { Array, String } from "effect";

/** Those that have the same name under many countries, such as `yahoo.co.jp`. */
const everywhere = ["aol", "gmx", "hotmail", "live", "outlook", "yahoo", "yandex"];

const others = new Set([
  "126.com",
  "139.com",
  "163.com",
  "189.cn",
  "aliyun.com",
  "bol.com.br",
  "daum.net",
  "duck.com",
  "foxmail.com",
  "free.fr",
  "freenet.de",
  "gmail.com",
  "googlemail.com",
  "hanmail.net",
  "icloud.com",
  "ig.com.br",
  "inbox.lv",
  "interia.pl",
  "kakao.com",
  "laposte.net",
  "libero.it",
  "mac.com",
  "mail.com",
  "mail.ru",
  "me.com",
  "msn.com",
  "naver.com",
  "o2.pl",
  "onet.pl",
  "pm.me",
  "proton.me",
  "protonmail.com",
  "qq.com",
  "rediffmail.com",
  "rocketmail.com",
  "seznam.cz",
  "sina.cn",
  "sina.com",
  "sohu.com",
  "terra.com.br",
  "tuta.com",
  "tuta.io",
  "tutanota.com",
  "uol.com.br",
  "virgilio.it",
  "web.de",
  "wp.pl",
  "yeah.net",
  "ymail.com",
  "zoho.com",
]);

/** The domain of an address, if it is one of those providers. */
export const freeMailboxAt = (email: string): string | null => {
  const domain = Array.lastNonEmpty(String.split(String.toLowerCase(email), "@"));
  const [name, ...country] = String.split(domain, ".");
  const isRegional = Array.isReadonlyArrayNonEmpty(country) && country.length <= 2 && Array.contains(everywhere, name);
  return isRegional || others.has(domain) ? domain : null;
};
