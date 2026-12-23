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
    about: "Sets up servers at Hetzner Cloud.",
    access: { key: { label: "API token" } },
    settings: {
      serverType: { label: "Server type", hint: "Such as cpx22. A machine gets its cores, memory and disk from it." },
      image: { label: "Image", hint: "The image from which machines are made and reinstalled, such as ubuntu-24.04." },
      location: { label: "Location", hint: "Where machines are made, such as nbg1." },
    },
  }),
  "zh-Hans": words({
    label: "Hetzner Cloud",
    about: "在 Hetzner Cloud 上创建服务器。",
    access: { key: { label: "API 令牌" } },
    settings: {
      serverType: { label: "服务器类型", hint: "例如 cpx22。机器的核心数、内存和磁盘由它决定。" },
      image: { label: "镜像", hint: "用于创建和重装机器的镜像，例如 ubuntu-24.04。" },
      location: { label: "位置", hint: "创建机器的位置，例如 nbg1。" },
    },
  }),
  "zh-Hant": words({
    label: "Hetzner Cloud",
    about: "在 Hetzner Cloud 上建立伺服器。",
    access: { key: { label: "API 權杖" } },
    settings: {
      serverType: { label: "伺服器類型", hint: "例如 cpx22。機器的核心數、記憶體和磁碟由它決定。" },
      image: { label: "映像檔", hint: "用於建立及重新安裝機器的映像檔，例如 ubuntu-24.04。" },
      location: { label: "位置", hint: "建立機器的位置，例如 nbg1。" },
    },
  }),
  ja: words({
    label: "Hetzner Cloud",
    about: "Hetzner Cloud にサーバーを作成します。",
    access: { key: { label: "API トークン" } },
    settings: {
      serverType: {
        label: "サーバータイプ",
        hint: "例：cpx22。マシンのコア数、メモリー、ディスクはこれで決まります。",
      },
      image: { label: "イメージ", hint: "マシンの作成と再インストールに使うイメージです（例：ubuntu-24.04）。" },
      location: { label: "ロケーション", hint: "マシンを作成する場所です（例：nbg1）。" },
    },
  }),
  de: words({
    label: "Hetzner Cloud",
    about: "Richtet Server bei Hetzner Cloud ein.",
    access: { key: { label: "API-Token" } },
    settings: {
      serverType: {
        label: "Servertyp",
        hint: "Etwa cpx22. Eine Maschine erhält davon ihre Kerne, ihren Arbeitsspeicher und ihre Festplatte.",
      },
      image: {
        label: "Image",
        hint: "Das Image, aus dem Maschinen erstellt und neu installiert werden, etwa ubuntu-24.04.",
      },
      location: { label: "Standort", hint: "Wo Maschinen erstellt werden, etwa nbg1." },
    },
  }),
  fr: words({
    label: "Hetzner Cloud",
    about: "Crée des serveurs chez Hetzner Cloud.",
    access: { key: { label: "Jeton d’API" } },
    settings: {
      serverType: {
        label: "Type de serveur",
        hint: "Par exemple cpx22. Une machine en reçoit ses cœurs, sa mémoire et son disque.",
      },
      image: {
        label: "Image",
        hint: "L’image à partir de laquelle les machines sont créées et réinstallées, par exemple ubuntu-24.04.",
      },
      location: { label: "Emplacement", hint: "L’endroit où les machines sont créées, par exemple nbg1." },
    },
  }),
  "pt-BR": words({
    label: "Hetzner Cloud",
    about: "Cria servidores na Hetzner Cloud.",
    access: { key: { label: "Token de API" } },
    settings: {
      serverType: {
        label: "Tipo de servidor",
        hint: "Como cpx22. Uma máquina recebe dele seus núcleos, sua memória e seu disco.",
      },
      image: {
        label: "Imagem",
        hint: "A imagem com a qual as máquinas são criadas e reinstaladas, como ubuntu-24.04.",
      },
      location: { label: "Localização", hint: "Onde as máquinas são criadas, como nbg1." },
    },
  }),
});
