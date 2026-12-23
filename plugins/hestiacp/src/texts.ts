/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { hestiacp: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "HestiaCP",
    about: "Web hosting accounts",
    access: {
      user: {
        name: { label: "Access key", hint: "Made by the first administrator under Access Keys, for all commands." },
        secret: { label: "Secret key" },
      },
    },
    settings: {
      package: { label: "Package", hint: "Name of a package in HestiaCP. It holds all limits of the account." },
      ip: { label: "IP address", hint: "Empty: chosen by HestiaCP" },
    },
  }),
  "zh-Hans": words({
    label: "HestiaCP",
    about: "虚拟主机账户",
    access: {
      user: {
        name: { label: "访问密钥", hint: "由首个管理员在“Access Keys”中生成，并允许所有命令。" },
        secret: { label: "密钥" },
      },
    },
    settings: {
      package: { label: "套餐", hint: "HestiaCP 中套餐的名称。账户的所有限制均由套餐决定。" },
      ip: { label: "IP 地址", hint: "留空：由 HestiaCP 选择" },
    },
  }),
  "zh-Hant": words({
    label: "HestiaCP",
    about: "虛擬主機帳戶",
    access: {
      user: {
        name: { label: "存取金鑰", hint: "由第一位管理員在「Access Keys」中產生，並允許所有指令。" },
        secret: { label: "金鑰" },
      },
    },
    settings: {
      package: { label: "套裝方案", hint: "HestiaCP 中套裝方案的名稱。帳戶的所有限制皆由套裝方案決定。" },
      ip: { label: "IP 位址", hint: "留空：由 HestiaCP 選擇" },
    },
  }),
  ja: words({
    label: "HestiaCP",
    about: "レンタルサーバーのアカウント",
    access: {
      user: {
        name: {
          label: "アクセスキー",
          hint: "最初の管理者が「Access Keys」で、すべてのコマンドを許可して作成します。",
        },
        secret: { label: "シークレットキー" },
      },
    },
    settings: {
      package: {
        label: "パッケージ",
        hint: "HestiaCP のパッケージの名前です。アカウントの制限はすべてパッケージで決まります。",
      },
      ip: { label: "IP アドレス", hint: "空欄：HestiaCP が選択" },
    },
  }),
  de: words({
    label: "HestiaCP",
    about: "Webhosting-Konten",
    access: {
      user: {
        name: {
          label: "Zugriffsschlüssel",
          hint: "Mit dem ersten Administrationskonto unter „Access Keys“ erstellt, für alle Befehle.",
        },
        secret: { label: "Geheimer Schlüssel" },
      },
    },
    settings: {
      package: { label: "Paket", hint: "Name eines Pakets in HestiaCP. Es enthält alle Limits des Kontos." },
      ip: { label: "IP-Adresse", hint: "Leer: Wahl durch HestiaCP" },
    },
  }),
  fr: words({
    label: "HestiaCP",
    about: "Comptes d’hébergement web",
    access: {
      user: {
        name: {
          label: "Clé d’accès",
          hint: "Créée avec le premier compte d’administration sous « Access Keys », pour toutes les commandes.",
        },
        secret: { label: "Clé secrète" },
      },
    },
    settings: {
      package: { label: "Forfait", hint: "Nom d’un forfait dans HestiaCP. Il contient toutes les limites du compte." },
      ip: { label: "Adresse IP", hint: "Vide : choisie par HestiaCP" },
    },
  }),
  "pt-BR": words({
    label: "HestiaCP",
    about: "Contas de hospedagem de sites",
    access: {
      user: {
        name: {
          label: "Chave de acesso",
          hint: "Criada pelo primeiro administrador em “Access Keys”, para todos os comandos.",
        },
        secret: { label: "Chave secreta" },
      },
    },
    settings: {
      package: { label: "Pacote", hint: "Nome de um pacote no HestiaCP. Ele define todos os limites da conta." },
      ip: { label: "Endereço IP", hint: "Vazio: escolhido pelo HestiaCP" },
    },
  }),
});
