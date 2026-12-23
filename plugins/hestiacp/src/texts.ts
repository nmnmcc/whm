/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { hestiacp: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "HestiaCP",
    about: "Web hosting accounts",
    access: {
      user: {
        name: { label: "Access key", hint: "Access Keys › *" },
        secret: { label: "Secret key" },
      },
    },
    settings: {
      package: { label: "Package" },
      ip: { label: "IP address", hint: "Empty: chosen by HestiaCP" },
    },
  }),
  "zh-Hans": words({
    label: "HestiaCP",
    about: "虚拟主机账户",
    access: {
      user: {
        name: { label: "访问密钥" },
        secret: { label: "密钥" },
      },
    },
    settings: {
      package: { label: "套餐" },
      ip: { label: "IP 地址", hint: "留空：由 HestiaCP 选择" },
    },
  }),
  "zh-Hant": words({
    label: "HestiaCP",
    about: "虛擬主機帳戶",
    access: {
      user: {
        name: { label: "存取金鑰" },
        secret: { label: "金鑰" },
      },
    },
    settings: {
      package: { label: "套裝方案" },
      ip: { label: "IP 位址", hint: "留空：由 HestiaCP 選擇" },
    },
  }),
  ja: words({
    label: "HestiaCP",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: {
          label: "アクセスキー",
        },
        secret: { label: "シークレットキー" },
      },
    },
    settings: {
      package: {
        label: "パッケージ",
      },
      ip: { label: "IP アドレス", hint: "空欄：HestiaCP が選択" },
    },
  }),
  de: words({
    label: "HestiaCP",
    about: "Webhosting-Konten",
    access: {
      user: {
        name: {
          label: "Zugriffsschlüssel",
        },
        secret: { label: "Geheimer Schlüssel" },
      },
    },
    settings: {
      package: { label: "Paket" },
      ip: { label: "IP-Adresse", hint: "Leer: Wahl durch HestiaCP" },
    },
  }),
  fr: words({
    label: "HestiaCP",
    about: "Comptes d’hébergement web",
    access: {
      user: {
        name: {
          label: "Clé d’accès",
        },
        secret: { label: "Clé secrète" },
      },
    },
    settings: {
      package: { label: "Forfait" },
      ip: { label: "Adresse IP", hint: "Vide : choisie par HestiaCP" },
    },
  }),
  "pt-BR": words({
    label: "HestiaCP",
    about: "Contas de hospedagem de sites",
    access: {
      user: {
        name: {
          label: "Chave de acesso",
        },
        secret: { label: "Chave secreta" },
      },
    },
    settings: {
      package: { label: "Pacote" },
      ip: { label: "Endereço IP", hint: "Vazio: escolhido pelo HestiaCP" },
    },
  }),
});
