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
    about: "Virtual machines",
    access: { key: { label: "API token" } },
    settings: {
      projectId: {
        label: "Project ID",
        hint: "For all machines",
      },
      planId: { label: "Plan ID" },
      locationId: { label: "Location ID" },
      osId: { label: "Operating system ID" },
    },
  }),
  "zh-Hans": words({
    label: "SolusVM 2",
    about: "虚拟机",
    access: { key: { label: "API 令牌" } },
    settings: {
      projectId: { label: "项目 ID", hint: "用于所有虚拟机" },
      planId: { label: "方案 ID" },
      locationId: { label: "位置 ID" },
      osId: { label: "操作系统 ID" },
    },
  }),
  "zh-Hant": words({
    label: "SolusVM 2",
    about: "虛擬機器",
    access: { key: { label: "API 權杖" } },
    settings: {
      projectId: { label: "專案 ID", hint: "用於所有虛擬機器" },
      planId: { label: "方案 ID" },
      locationId: { label: "位置 ID" },
      osId: { label: "作業系統 ID" },
    },
  }),
  ja: words({
    label: "SolusVM 2",
    about: "仮想マシン",
    access: { key: { label: "API トークン" } },
    settings: {
      projectId: {
        label: "プロジェクト ID",
        hint: "すべてのマシン用",
      },
      planId: { label: "プラン ID" },
      locationId: { label: "ロケーション ID" },
      osId: { label: "OS の ID" },
    },
  }),
  de: words({
    label: "SolusVM 2",
    about: "Virtuelle Maschinen",
    access: { key: { label: "API-Token" } },
    settings: {
      projectId: {
        label: "Projekt-ID",
        hint: "Für alle Maschinen",
      },
      planId: { label: "Plan-ID" },
      locationId: { label: "Standort-ID" },
      osId: {
        label: "Betriebssystem-ID",
      },
    },
  }),
  fr: words({
    label: "SolusVM 2",
    about: "Machines virtuelles",
    access: { key: { label: "Jeton d’API" } },
    settings: {
      projectId: {
        label: "Identifiant du projet",
        hint: "Pour toutes les machines",
      },
      planId: { label: "Identifiant du plan" },
      locationId: { label: "Identifiant de l’emplacement" },
      osId: {
        label: "Identifiant du système d’exploitation",
      },
    },
  }),
  "pt-BR": words({
    label: "SolusVM 2",
    about: "Máquinas virtuais",
    access: { key: { label: "Token de API" } },
    settings: {
      projectId: {
        label: "ID do projeto",
        hint: "Para todas as máquinas",
      },
      planId: { label: "ID do plano" },
      locationId: { label: "ID da localização" },
      osId: {
        label: "ID do sistema operacional",
      },
    },
  }),
});
