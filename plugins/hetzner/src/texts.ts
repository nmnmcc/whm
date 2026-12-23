/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { hetzner: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Hetzner Cloud",
    about: "Cloud servers",
    access: { key: { label: "API token" } },
    settings: {
      serverType: { label: "Server type", hint: "Such as cpx22" },
      image: { label: "Image", hint: "Such as ubuntu-24.04" },
      location: { label: "Location", hint: "Such as nbg1" },
    },
  }),
  "zh-Hans": words({
    label: "Hetzner Cloud",
    about: "云服务器",
    access: { key: { label: "API 令牌" } },
    settings: {
      serverType: { label: "服务器类型", hint: "例如 cpx22" },
      image: { label: "镜像", hint: "例如 ubuntu-24.04" },
      location: { label: "位置", hint: "例如 nbg1" },
    },
  }),
  "zh-Hant": words({
    label: "Hetzner Cloud",
    about: "雲端伺服器",
    access: { key: { label: "API 權杖" } },
    settings: {
      serverType: { label: "伺服器類型", hint: "例如 cpx22" },
      image: { label: "映像檔", hint: "例如 ubuntu-24.04" },
      location: { label: "位置", hint: "例如 nbg1" },
    },
  }),
  ja: words({
    label: "Hetzner Cloud",
    about: "クラウドサーバー",
    access: { key: { label: "API トークン" } },
    settings: {
      serverType: {
        label: "サーバータイプ",
        hint: "例：cpx22",
      },
      image: { label: "イメージ", hint: "例：ubuntu-24.04" },
      location: { label: "ロケーション", hint: "例：nbg1" },
    },
  }),
  de: words({
    label: "Hetzner Cloud",
    about: "Cloudserver",
    access: { key: { label: "API-Token" } },
    settings: {
      serverType: {
        label: "Servertyp",
        hint: "Zum Beispiel cpx22",
      },
      image: {
        label: "Image",
        hint: "Zum Beispiel ubuntu-24.04",
      },
      location: { label: "Standort", hint: "Zum Beispiel nbg1" },
    },
  }),
  fr: words({
    label: "Hetzner Cloud",
    about: "Serveurs cloud",
    access: { key: { label: "Jeton d’API" } },
    settings: {
      serverType: {
        label: "Type de serveur",
        hint: "Par exemple cpx22",
      },
      image: {
        label: "Image",
        hint: "Par exemple ubuntu-24.04",
      },
      location: { label: "Emplacement", hint: "Par exemple nbg1" },
    },
  }),
  "pt-BR": words({
    label: "Hetzner Cloud",
    about: "Servidores em nuvem",
    access: { key: { label: "Token de API" } },
    settings: {
      serverType: {
        label: "Tipo de servidor",
        hint: "Por exemplo cpx22",
      },
      image: {
        label: "Imagem",
        hint: "Por exemplo ubuntu-24.04",
      },
      location: { label: "Localização", hint: "Por exemplo nbg1" },
    },
  }),
});
