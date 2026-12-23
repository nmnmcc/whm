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
    about: "Sets up web hosting accounts on servers with HestiaCP.",
    access: {
      user: {
        name: { label: "Access key", hint: "Made by the first administrator under Access Keys, for all commands." },
        secret: { label: "Secret key" },
      },
    },
    settings: {
      package: { label: "Package", hint: "Name of a package in HestiaCP. It holds all limits of the account." },
      ip: { label: "IP address", hint: "Leave it empty to let HestiaCP choose the address." },
    },
  }),
  "zh-Hans": words({
    label: "HestiaCP",
    about: "在装有 HestiaCP 的服务器上开通虚拟主机账户。",
    access: {
      user: {
        name: { label: "访问密钥", hint: "由首个管理员在“Access Keys”中生成，并允许所有命令。" },
        secret: { label: "密钥" },
      },
    },
    settings: {
      package: { label: "套餐", hint: "HestiaCP 中套餐的名称。账户的所有限制均由套餐决定。" },
      ip: { label: "IP 地址", hint: "留空则由 HestiaCP 选择地址。" },
    },
  }),
  "zh-Hant": words({
    label: "HestiaCP",
    about: "在裝有 HestiaCP 的伺服器上開通虛擬主機帳戶。",
    access: {
      user: {
        name: { label: "存取金鑰", hint: "由第一位管理員在「Access Keys」中產生，並允許所有指令。" },
        secret: { label: "金鑰" },
      },
    },
    settings: {
      package: { label: "套裝方案", hint: "HestiaCP 中套裝方案的名稱。帳戶的所有限制皆由套裝方案決定。" },
      ip: { label: "IP 位址", hint: "留空則由 HestiaCP 選擇位址。" },
    },
  }),
  ja: words({
    label: "HestiaCP",
    about: "HestiaCP を備えたサーバーに、レンタルサーバーのアカウントを作成します。",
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
      ip: { label: "IP アドレス", hint: "空欄の場合は、HestiaCP がアドレスを選びます。" },
    },
  }),
  de: words({
    label: "HestiaCP",
    about: "Richtet Webhosting-Konten auf Servern mit HestiaCP ein.",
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
      ip: { label: "IP-Adresse", hint: "Lassen Sie das Feld leer, damit HestiaCP die Adresse wählt." },
    },
  }),
  fr: words({
    label: "HestiaCP",
    about: "Crée des comptes d’hébergement web sur des serveurs équipés de HestiaCP.",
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
      ip: { label: "Adresse IP", hint: "Laissez ce champ vide pour que HestiaCP choisisse l’adresse." },
    },
  }),
  "pt-BR": words({
    label: "HestiaCP",
    about: "Cria contas de hospedagem de sites em servidores com HestiaCP.",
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
      ip: { label: "Endereço IP", hint: "Deixe em branco para que o HestiaCP escolha o endereço." },
    },
  }),
});
