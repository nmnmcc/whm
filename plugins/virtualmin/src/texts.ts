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
        hint: "Name of an account plan in Virtualmin. A new server gets its features and limits, a change only its limits.",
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
        hint: "Virtualmin 中账户方案（Account Plan）的名称。新服务器会获得该方案的功能和限制，更改时只应用其限制。",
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
        hint: "Virtualmin 中帳戶方案（Account Plan）的名稱。新伺服器會取得該方案的功能與限制，變更時只套用其限制。",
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
        hint: "Virtualmin のアカウントプランの名前です。新しいサーバーにはその機能と制限が、変更時には制限だけが適用されます。",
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
        hint: "Name eines Kontoplans (Account Plan) in Virtualmin. Ein neuer Server erhält seine Funktionen und Limits, eine Änderung nur seine Limits.",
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
        hint: "Nom d’un plan de compte (Account Plan) dans Virtualmin. Un nouveau serveur en reçoit les fonctionnalités et les limites ; une modification, les limites seulement.",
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
        hint: "Nome de um plano de conta (Account Plan) no Virtualmin. Um servidor novo recebe os recursos e os limites dele; uma alteração, só os limites.",
      },
    },
  }),
});
