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
          hint: "The ID of your own organisation in Enhance, to which the customers belong.",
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
        hint: "Name of a hosting plan of your organisation in Enhance. It holds all limits of the subscription.",
      },
    },
  }),
  "zh-Hans": words({
    label: "Enhance",
    about: "虚拟主机账户",
    access: {
      user: {
        name: { label: "组织 ID", hint: "您在 Enhance 中自己的组织的 ID，客户均属于该组织。" },
        secret: { label: "API 令牌", hint: "角色 SuperAdmin" },
      },
    },
    settings: {
      plan: { label: "服务方案", hint: "您的组织在 Enhance 中的托管方案名称。订阅的所有限制均由该方案决定。" },
    },
  }),
  "zh-Hant": words({
    label: "Enhance",
    about: "虛擬主機帳戶",
    access: {
      user: {
        name: { label: "組織 ID", hint: "您在 Enhance 中自己的組織的 ID，客戶皆屬於該組織。" },
        secret: { label: "API 權杖", hint: "角色 SuperAdmin" },
      },
    },
    settings: {
      plan: { label: "服務方案", hint: "您的組織在 Enhance 中的主機方案名稱。訂閱的所有限制皆由該方案決定。" },
    },
  }),
  ja: words({
    label: "Enhance",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: { label: "組織 ID", hint: "Enhance でのご自身の組織の ID です。顧客はこの組織に属します。" },
        secret: {
          label: "API トークン",
          hint: "SuperAdmin ロール",
        },
      },
    },
    settings: {
      plan: {
        label: "サービスプラン",
        hint: "Enhance でご自身の組織が提供するホスティングプランの名前です。サブスクリプションの制限はすべてプランで決まります。",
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
          hint: "Die ID Ihrer eigenen Organisation in Enhance, zu der die Kundschaft gehört.",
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
        hint: "Name eines Hosting-Plans Ihrer Organisation in Enhance. Er enthält alle Limits des Abonnements.",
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
          hint: "L’identifiant de votre propre organisation dans Enhance, à laquelle appartiennent les clients.",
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
        hint: "Nom d’un plan d’hébergement de votre organisation dans Enhance. Il contient toutes les limites de l’abonnement.",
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
          hint: "O ID da sua própria organização no Enhance, à qual os clientes pertencem.",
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
        hint: "Nome de um plano de hospedagem da sua organização no Enhance. Ele define todos os limites da assinatura.",
      },
    },
  }),
});
