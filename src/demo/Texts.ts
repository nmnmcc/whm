/** What the demo says, apart from what wsctl says in it. */
import { Array } from "effect";

import type { Language } from "#domain/Language";
import { languageFor } from "#localization/Negotiation";

export interface Texts {
  readonly title: string;
  /** The three places that a visitor looks at: as a customer, as one of the staff, and the mails of everyone. */
  readonly shop: string;
  readonly office: string;
  readonly mails: string;
  readonly about: string;
  /** Who someone can be, and what they sign in with. */
  readonly people: (password: string) => string;
  readonly opening: string;
  readonly failed: string;
  readonly today: (day: string) => string;
  readonly nextDay: string;
  readonly nextMonth: string;
  readonly startOver: string;
  readonly noMails: string;
  readonly website: string;
  readonly bill: {
    readonly title: string;
    readonly about: string;
    readonly pay: (amount: string) => string;
    readonly cancel: string;
  };
  readonly panel: { readonly title: (username: string) => string; readonly about: string };
}

/** Where the website has its first page in a language, seen from its root. The demo is in a directory of it. */
export const homeIn = (language: Language): string => (language === "en" ? "" : `${language}/`);

export const texts: Record<Language, Texts> = {
  en: {
    title: "wsctl demo",
    shop: "Customer",
    office: "Staff",
    mails: "Mails",
    about:
      "This is the server of wsctl with a PostgreSQL database, and both run in this tab. Nothing you do leaves your computer. The panel, the registrar and the payment provider are only played.",
    people: (password) =>
      `You are signed in as the customer Lena and as Ada from the staff. A link in a mail is opened by whoever the mail is for. Everyone has the password “${password}”.`,
    opening: "The database starts in your browser …",
    failed: "The demo cannot run in this browser. It needs service workers, which private windows may lack.",
    today: (day) => `Today is ${day}`,
    nextDay: "Next day",
    nextMonth: "30 days later",
    startOver: "Start over",
    noMails: "The mails that wsctl sends from now on arrive here. Place an order, or let some days pass.",
    website: "About wsctl",
    bill: {
      title: "Payment provider of the demo",
      about: "Here a customer would enter a card. In the demo no card is needed, and no money moves.",
      pay: (amount) => `Pay ${amount}`,
      cancel: "Cancel",
    },
    panel: {
      title: (username) => `Panel of the demo: ${username}`,
      about: "With a real server, the customer would now be signed in to the control panel.",
    },
  },
  de: {
    title: "wsctl-Demo",
    shop: "Kundschaft",
    office: "Team",
    mails: "E-Mails",
    about:
      "Das ist der Server von wsctl mit einer PostgreSQL-Datenbank, und beide laufen in diesem Tab. Nichts, was Sie tun, verlässt Ihren Computer. Panel, Registrar und Zahlungsanbieter werden nur gespielt.",
    people: (password) =>
      `Angemeldet sind Sie als Lena aus der Kundschaft und als Ada aus dem Team. Einen Link in einer E-Mail öffnet, wer die E-Mail bekommen hat. Alle haben das Passwort „${password}“.`,
    opening: "Die Datenbank startet in Ihrem Browser …",
    failed:
      "Die Demo läuft in diesem Browser nicht. Sie braucht Service Worker, die in privaten Fenstern fehlen können.",
    today: (day) => `Heute ist der ${day}`,
    nextDay: "Nächster Tag",
    nextMonth: "30 Tage später",
    startOver: "Von vorn beginnen",
    noMails:
      "Hier kommen die E-Mails an, die wsctl von jetzt an sendet. Bestellen Sie etwas, oder lassen Sie ein paar Tage vergehen.",
    website: "Über wsctl",
    bill: {
      title: "Zahlungsanbieter der Demo",
      about: "Hier würde eine Karte angegeben. In der Demo ist keine nötig, und es fließt kein Geld.",
      pay: (amount) => `${amount} bezahlen`,
      cancel: "Abbrechen",
    },
    panel: {
      title: (username) => `Panel der Demo: ${username}`,
      about: "Mit einem echten Server wäre man jetzt im Control-Panel angemeldet.",
    },
  },
  fr: {
    title: "Démo de wsctl",
    shop: "Client",
    office: "Équipe",
    mails: "E-mails",
    about:
      "Voici le serveur de wsctl avec une base de données PostgreSQL, et les deux fonctionnent dans cet onglet. Rien de ce que vous faites ne quitte votre ordinateur. Le panneau, le bureau d’enregistrement et le prestataire de paiement sont simulés.",
    people: (password) =>
      `La session ouverte est celle de Lena côté client et celle d’Ada côté équipe. Un lien dans un e-mail s’ouvre au nom de son destinataire. Tout le monde a le mot de passe « ${password} ».`,
    opening: "La base de données démarre dans votre navigateur…",
    failed:
      "La démo ne fonctionne pas dans ce navigateur. Elle a besoin des service workers, parfois absents des fenêtres privées.",
    today: (day) => `Nous sommes le ${day}`,
    nextDay: "Jour suivant",
    nextMonth: "30 jours plus tard",
    startOver: "Recommencer",
    noMails:
      "Les e-mails que wsctl envoie à partir de maintenant arrivent ici. Passez une commande, ou laissez passer quelques jours.",
    website: "À propos de wsctl",
    bill: {
      title: "Prestataire de paiement de la démo",
      about: "Ici, on saisirait une carte. Dans la démo, aucune carte n’est nécessaire et aucun argent ne circule.",
      pay: (amount) => `Payer ${amount}`,
      cancel: "Annuler",
    },
    panel: {
      title: (username) => `Panneau de la démo : ${username}`,
      about: "Avec un vrai serveur, le client serait maintenant connecté au panneau de contrôle.",
    },
  },
  "pt-BR": {
    title: "Demonstração do wsctl",
    shop: "Cliente",
    office: "Equipe",
    mails: "E-mails",
    about:
      "Este é o servidor do wsctl com um banco de dados PostgreSQL, e os dois rodam nesta aba. Nada do que você faz sai do seu computador. O painel, o registrador e o provedor de pagamento são apenas simulados.",
    people: (password) =>
      `A sessão aberta é a de Lena, do lado do cliente, e a de Ada, da equipe. Um link em um e-mail é aberto em nome de quem o recebeu. A senha de todos é “${password}”.`,
    opening: "O banco de dados está iniciando no seu navegador…",
    failed:
      "A demonstração não funciona neste navegador. Ela precisa de service workers, que podem faltar em janelas privadas.",
    today: (day) => `Hoje é ${day}`,
    nextDay: "Próximo dia",
    nextMonth: "30 dias depois",
    startOver: "Recomeçar",
    noMails: "Os e-mails que o wsctl enviar a partir de agora chegam aqui. Faça um pedido ou deixe passar alguns dias.",
    website: "Sobre o wsctl",
    bill: {
      title: "Provedor de pagamento da demonstração",
      about: "Aqui o cliente informaria um cartão. Na demonstração não é preciso, e nenhum dinheiro é movimentado.",
      pay: (amount) => `Pagar ${amount}`,
      cancel: "Cancelar",
    },
    panel: {
      title: (username) => `Painel da demonstração: ${username}`,
      about: "Com um servidor de verdade, o cliente já estaria no painel de controle.",
    },
  },
  ja: {
    title: "wsctl デモ",
    shop: "お客様",
    office: "スタッフ",
    mails: "メール",
    about:
      "wsctl のサーバーと PostgreSQL データベースが、どちらもこのタブの中で動いています。操作の内容がお使いのコンピューターの外に出ることはありません。コントロールパネル、レジストラ、決済サービスは模擬のものです。",
    people: (password) =>
      `お客様の Lena とスタッフの Ada としてログインしています。メール内のリンクは、そのメールの受信者として開きます。パスワードは全員「${password}」です。`,
    opening: "ブラウザーの中でデータベースを起動しています…",
    failed:
      "このブラウザーではデモを実行できません。Service Worker が必要ですが、プライベートウィンドウでは使えないことがあります。",
    today: (day) => `今日は ${day} です`,
    nextDay: "翌日へ",
    nextMonth: "30 日後へ",
    startOver: "最初からやり直す",
    noMails: "これから wsctl が送るメールがここに届きます。注文するか、日付を進めてみてください。",
    website: "wsctl について",
    bill: {
      title: "デモ用の決済サービス",
      about: "本来はここでカードを入力します。デモではカードは不要で、お金も動きません。",
      pay: (amount) => `${amount} を支払う`,
      cancel: "キャンセル",
    },
    panel: {
      title: (username) => `デモ用のコントロールパネル：${username}`,
      about: "実際のサーバーでは、ここでコントロールパネルにログインした状態になります。",
    },
  },
  "zh-Hans": {
    title: "wsctl 演示",
    shop: "客户",
    office: "员工",
    mails: "邮件",
    about:
      "wsctl 的服务端和 PostgreSQL 数据库都在这个标签页里运行，您的任何操作都不会离开您的电脑。控制面板、注册商和支付平台是模拟的。",
    people: (password) =>
      `您已分别以客户 Lena 和员工 Ada 的身份登录。点击邮件中的链接，会以该邮件收件人的身份打开。所有人的密码都是“${password}”。`,
    opening: "正在您的浏览器中启动数据库……",
    failed: "此浏览器无法运行演示。演示需要 Service Worker，而无痕窗口中可能没有。",
    today: (day) => `今天是 ${day}`,
    nextDay: "下一天",
    nextMonth: "30 天后",
    startOver: "重新开始",
    noMails: "wsctl 从现在起发出的邮件会出现在这里。请下一个订单，或让时间过去几天。",
    website: "关于 wsctl",
    bill: {
      title: "演示用支付平台",
      about: "客户本应在这里填写银行卡。演示中不需要银行卡，也不会有资金往来。",
      pay: (amount) => `支付 ${amount}`,
      cancel: "取消",
    },
    panel: {
      title: (username) => `演示用控制面板：${username}`,
      about: "如果是真实的服务器，客户此时已登录控制面板。",
    },
  },
  "zh-Hant": {
    title: "wsctl 示範",
    shop: "客戶",
    office: "員工",
    mails: "郵件",
    about:
      "wsctl 的伺服器和 PostgreSQL 資料庫都在這個分頁裡執行，您的任何操作都不會離開您的電腦。控制面板、註冊商和付款平台是模擬的。",
    people: (password) =>
      `您已分別以客戶 Lena 和員工 Ada 的身分登入。點選郵件中的連結，會以該郵件收件人的身分開啟。所有人的密碼都是「${password}」。`,
    opening: "正在您的瀏覽器中啟動資料庫……",
    failed: "此瀏覽器無法執行示範。示範需要 Service Worker，而無痕視窗中可能沒有。",
    today: (day) => `今天是 ${day}`,
    nextDay: "下一天",
    nextMonth: "30 天後",
    startOver: "重新開始",
    noMails: "wsctl 從現在起寄出的郵件會出現在這裡。請下一張訂單，或讓時間過去幾天。",
    website: "關於 wsctl",
    bill: {
      title: "示範用付款平台",
      about: "客戶本應在這裡填寫信用卡。示範中不需要信用卡，也不會有資金往來。",
      pay: (amount) => `支付 ${amount}`,
      cancel: "取消",
    },
    panel: {
      title: (username) => `示範用控制面板：${username}`,
      about: "如果是真實的伺服器，客戶此時已登入控制面板。",
    },
  },
};

/** The language for whoever looks: the one that a link asks for, or else the best of those that the browser names. */
export const languageOf = (search: string, preferred: ReadonlyArray<string>): Language =>
  languageFor([...Array.fromNullishOr(new URLSearchParams(search).get("language")), ...preferred], "en");
