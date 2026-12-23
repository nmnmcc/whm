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
    about: "Sets up web hosting accounts on servers with Enhance.",
    access: {
      user: {
        name: {
          label: "Organisation ID",
          hint: "The ID of your own organisation in Enhance, to which the customers belong.",
        },
        secret: {
          label: "API token",
          hint: "An access token with the role SuperAdmin, made in the control panel of Enhance.",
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
    about: "在装有 Enhance 的服务器上开通虚拟主机账户。",
    access: {
      user: {
        name: { label: "组织 ID", hint: "您在 Enhance 中自己的组织的 ID，客户均属于该组织。" },
        secret: { label: "API 令牌", hint: "在 Enhance 控制面板中创建、角色为 SuperAdmin 的访问令牌。" },
      },
    },
    settings: {
      plan: { label: "服务方案", hint: "您的组织在 Enhance 中的托管方案名称。订阅的所有限制均由该方案决定。" },
    },
  }),
  "zh-Hant": words({
    label: "Enhance",
    about: "在裝有 Enhance 的伺服器上開通虛擬主機帳戶。",
    access: {
      user: {
        name: { label: "組織 ID", hint: "您在 Enhance 中自己的組織的 ID，客戶皆屬於該組織。" },
        secret: { label: "API 權杖", hint: "在 Enhance 控制台中建立、角色為 SuperAdmin 的存取權杖。" },
      },
    },
    settings: {
      plan: { label: "服務方案", hint: "您的組織在 Enhance 中的主機方案名稱。訂閱的所有限制皆由該方案決定。" },
    },
  }),
  ja: words({
    label: "Enhance",
    about: "Enhance を備えたサーバーに、レンタルサーバーのアカウントを作成します。",
    access: {
      user: {
        name: { label: "組織 ID", hint: "Enhance でのご自身の組織の ID です。顧客はこの組織に属します。" },
        secret: {
          label: "API トークン",
          hint: "Enhance のコントロールパネルで、SuperAdmin ロールを付けて作成したアクセストークンです。",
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
    about: "Richtet Webhosting-Konten auf Servern mit Enhance ein.",
    access: {
      user: {
        name: {
          label: "Organisations-ID",
          hint: "Die ID Ihrer eigenen Organisation in Enhance, zu der die Kundschaft gehört.",
        },
        secret: {
          label: "API-Token",
          hint: "Ein Zugriffstoken mit der Rolle SuperAdmin, im Control Panel von Enhance erstellt.",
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
    about: "Crée des comptes d’hébergement web sur des serveurs équipés de Enhance.",
    access: {
      user: {
        name: {
          label: "ID de l’organisation",
          hint: "L’identifiant de votre propre organisation dans Enhance, à laquelle appartiennent les clients.",
        },
        secret: {
          label: "Jeton d’API",
          hint: "Un jeton d’accès avec le rôle SuperAdmin, créé dans le panneau de contrôle d’Enhance.",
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
    about: "Cria contas de hospedagem de sites em servidores com Enhance.",
    access: {
      user: {
        name: {
          label: "ID da organização",
          hint: "O ID da sua própria organização no Enhance, à qual os clientes pertencem.",
        },
        secret: {
          label: "Token de API",
          hint: "Um token de acesso com a função SuperAdmin, criado no painel de controle do Enhance.",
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
