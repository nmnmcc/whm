/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { virtualmin: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Virtualmin",
    about: "Web hosting accounts",
    access: {
      user: {
        name: {
          label: "User name",
          hint: "Master administrator, such as root",
        },
        secret: { label: "Password" },
      },
    },
    settings: {
      plan: {
        label: "Service plan",
      },
    },
  }),
  "zh-Hans": words({
    label: "Virtualmin",
    about: "虚拟主机账户",
    access: {
      user: {
        name: { label: "用户名", hint: "主管理员，例如 root" },
        secret: { label: "密码" },
      },
    },
    settings: {
      plan: {
        label: "服务方案",
      },
    },
  }),
  "zh-Hant": words({
    label: "Virtualmin",
    about: "虛擬主機帳戶",
    access: {
      user: {
        name: { label: "使用者名稱", hint: "主管理員，例如 root" },
        secret: { label: "密碼" },
      },
    },
    settings: {
      plan: {
        label: "服務方案",
      },
    },
  }),
  ja: words({
    label: "Virtualmin",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: {
          label: "ユーザー名",
          hint: "マスター管理者（例：root）",
        },
        secret: { label: "パスワード" },
      },
    },
    settings: {
      plan: {
        label: "サービスプラン",
      },
    },
  }),
  de: words({
    label: "Virtualmin",
    about: "Webhosting-Konten",
    access: {
      user: {
        name: {
          label: "Benutzername",
          hint: "Master-Administrationskonto, zum Beispiel root",
        },
        secret: { label: "Passwort" },
      },
    },
    settings: {
      plan: {
        label: "Serviceplan",
      },
    },
  }),
  fr: words({
    label: "Virtualmin",
    about: "Comptes d’hébergement web",
    access: {
      user: {
        name: {
          label: "Nom d’utilisateur",
          hint: "Compte d’administration principal, par exemple root",
        },
        secret: { label: "Mot de passe" },
      },
    },
    settings: {
      plan: {
        label: "Plan de service",
      },
    },
  }),
  "pt-BR": words({
    label: "Virtualmin",
    about: "Contas de hospedagem de sites",
    access: {
      user: {
        name: {
          label: "Nome de usuário",
          hint: "Conta de administração principal, por exemplo root",
        },
        secret: { label: "Senha" },
      },
    },
    settings: {
      plan: {
        label: "Plano de serviço",
      },
    },
  }),
});
