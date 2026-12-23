/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { enhance: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Enhance",
    about: "Web hosting accounts",
    access: {
      user: {
        name: {
          label: "Organisation ID",
        },
        secret: {
          label: "API token",
          hint: "Role SuperAdmin",
        },
      },
    },
    settings: {
      plan: {
        label: "Service plan",
      },
    },
  }),
  "zh-Hans": words({
    label: "Enhance",
    about: "虚拟主机账户",
    access: {
      user: {
        name: { label: "组织 ID" },
        secret: { label: "API 令牌", hint: "角色 SuperAdmin" },
      },
    },
    settings: {
      plan: { label: "服务方案" },
    },
  }),
  "zh-Hant": words({
    label: "Enhance",
    about: "虛擬主機帳戶",
    access: {
      user: {
        name: { label: "組織 ID" },
        secret: { label: "API 權杖", hint: "角色 SuperAdmin" },
      },
    },
    settings: {
      plan: { label: "服務方案" },
    },
  }),
  ja: words({
    label: "Enhance",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: { label: "組織 ID" },
        secret: {
          label: "API トークン",
          hint: "SuperAdmin ロール",
        },
      },
    },
    settings: {
      plan: {
        label: "サービスプラン",
      },
    },
  }),
  de: words({
    label: "Enhance",
    about: "Webhosting-Konten",
    access: {
      user: {
        name: {
          label: "Organisations-ID",
        },
        secret: {
          label: "API-Token",
          hint: "Rolle SuperAdmin",
        },
      },
    },
    settings: {
      plan: {
        label: "Serviceplan",
      },
    },
  }),
  fr: words({
    label: "Enhance",
    about: "Comptes d’hébergement web",
    access: {
      user: {
        name: {
          label: "ID de l’organisation",
        },
        secret: {
          label: "Jeton d’API",
          hint: "Rôle SuperAdmin",
        },
      },
    },
    settings: {
      plan: {
        label: "Plan de service",
      },
    },
  }),
  "pt-BR": words({
    label: "Enhance",
    about: "Contas de hospedagem de sites",
    access: {
      user: {
        name: {
          label: "ID da organização",
        },
        secret: {
          label: "Token de API",
          hint: "Função SuperAdmin",
        },
      },
    },
    settings: {
      plan: {
        label: "Plano de serviço",
      },
    },
  }),
});
