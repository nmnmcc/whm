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
    about: "Sets up web hosting accounts on servers with Virtualmin.",
    access: {
      user: {
        name: {
          label: "User name",
          hint: "The master administrator, such as root. Virtualmin lets nobody else use its remote API.",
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
    about: "在装有 Virtualmin 的服务器上开通虚拟主机账户。",
    access: {
      user: {
        name: { label: "用户名", hint: "主管理员，例如 root。Virtualmin 的远程 API 仅限主管理员使用。" },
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
    about: "在裝有 Virtualmin 的伺服器上開通虛擬主機帳戶。",
    access: {
      user: {
        name: { label: "使用者名稱", hint: "主管理員，例如 root。Virtualmin 的遠端 API 僅限主管理員使用。" },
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
    about: "Virtualmin を備えたサーバーに、レンタルサーバーのアカウントを作成します。",
    access: {
      user: {
        name: {
          label: "ユーザー名",
          hint: "root などのマスター管理者です。Virtualmin のリモート API はマスター管理者しか使えません。",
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
    about: "Richtet Webhosting-Konten auf Servern mit Virtualmin ein.",
    access: {
      user: {
        name: {
          label: "Benutzername",
          hint: "Das Master-Administrationskonto, etwa root. Nur ihm erlaubt Virtualmin die Remote-API.",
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
    about: "Crée des comptes d’hébergement web sur des serveurs équipés de Virtualmin.",
    access: {
      user: {
        name: {
          label: "Nom d’utilisateur",
          hint: "Le compte d’administration principal, par exemple root. Virtualmin ne permet à aucun autre compte d’utiliser son API distante.",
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
    about: "Cria contas de hospedagem de sites em servidores com Virtualmin.",
    access: {
      user: {
        name: {
          label: "Nome de usuário",
          hint: "A conta de administração principal, como root. O Virtualmin não deixa nenhuma outra conta usar a API remota.",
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
