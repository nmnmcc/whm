/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { solusvm2: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "SolusVM 2",
    about: "Sets up virtual machines with SolusVM 2.",
    access: { key: { label: "API token" } },
    settings: {
      projectId: {
        label: "Project ID",
        hint: "A project of the user whose token wsctl uses. All machines are made in it.",
      },
      planId: { label: "Plan ID" },
      locationId: { label: "Location ID" },
      osId: { label: "Operating system ID", hint: "The OS image from which machines are made and reinstalled." },
    },
  }),
  "zh-Hans": words({
    label: "SolusVM 2",
    about: "使用 SolusVM 2 创建虚拟机。",
    access: { key: { label: "API 令牌" } },
    settings: {
      projectId: { label: "项目 ID", hint: "wsctl 所用令牌对应用户的项目。所有机器都在该项目中创建。" },
      planId: { label: "方案 ID" },
      locationId: { label: "位置 ID" },
      osId: { label: "操作系统 ID", hint: "用于创建和重装机器的操作系统镜像。" },
    },
  }),
  "zh-Hant": words({
    label: "SolusVM 2",
    about: "使用 SolusVM 2 建立虛擬機器。",
    access: { key: { label: "API 權杖" } },
    settings: {
      projectId: { label: "專案 ID", hint: "wsctl 所用權杖對應使用者的專案。所有機器都在該專案中建立。" },
      planId: { label: "方案 ID" },
      locationId: { label: "位置 ID" },
      osId: { label: "作業系統 ID", hint: "用於建立及重新安裝機器的作業系統映像檔。" },
    },
  }),
  ja: words({
    label: "SolusVM 2",
    about: "SolusVM 2 で仮想マシンを作成します。",
    access: { key: { label: "API トークン" } },
    settings: {
      projectId: {
        label: "プロジェクト ID",
        hint: "wsctl が使うトークンのユーザーのプロジェクトです。すべてのマシンがこのプロジェクトに作成されます。",
      },
      planId: { label: "プラン ID" },
      locationId: { label: "ロケーション ID" },
      osId: { label: "OS の ID", hint: "マシンの作成と再インストールに使う OS イメージです。" },
    },
  }),
  de: words({
    label: "SolusVM 2",
    about: "Richtet virtuelle Maschinen mit SolusVM 2 ein.",
    access: { key: { label: "API-Token" } },
    settings: {
      projectId: {
        label: "Projekt-ID",
        hint: "Ein Projekt des Benutzerkontos, dessen Token wsctl verwendet. Alle Maschinen werden darin erstellt.",
      },
      planId: { label: "Plan-ID" },
      locationId: { label: "Standort-ID" },
      osId: {
        label: "Betriebssystem-ID",
        hint: "Das Betriebssystem-Image, aus dem Maschinen erstellt und neu installiert werden.",
      },
    },
  }),
  fr: words({
    label: "SolusVM 2",
    about: "Crée des machines virtuelles avec SolusVM 2.",
    access: { key: { label: "Jeton d’API" } },
    settings: {
      projectId: {
        label: "Identifiant du projet",
        hint: "Un projet de l’utilisateur dont wsctl utilise le jeton. Toutes les machines y sont créées.",
      },
      planId: { label: "Identifiant du plan" },
      locationId: { label: "Identifiant de l’emplacement" },
      osId: {
        label: "Identifiant du système d’exploitation",
        hint: "L’image de système d’exploitation à partir de laquelle les machines sont créées et réinstallées.",
      },
    },
  }),
  "pt-BR": words({
    label: "SolusVM 2",
    about: "Cria máquinas virtuais com SolusVM 2.",
    access: { key: { label: "Token de API" } },
    settings: {
      projectId: {
        label: "ID do projeto",
        hint: "Um projeto do usuário cujo token o wsctl usa. Todas as máquinas são criadas nele.",
      },
      planId: { label: "ID do plano" },
      locationId: { label: "ID da localização" },
      osId: {
        label: "ID do sistema operacional",
        hint: "A imagem de sistema operacional com a qual as máquinas são criadas e reinstaladas.",
      },
    },
  }),
});
