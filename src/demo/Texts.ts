/** What the demo says, apart from what wsctl says in it. */
import { Array } from "effect";

import type { Language } from "#domain/Language";
import { languageFor } from "#localization/Negotiation";

import type { Channel, Step } from "./Stage.ts";

export interface Texts {
  readonly title: string;
  /** The three places that a visitor looks at: as a customer, as one of the staff, and the mails of everyone. */
  readonly shop: string;
  readonly office: string;
  readonly mails: string;
  readonly about: string;
  /** Who someone can be, and what they sign in with. */
  readonly people: (password: string) => string;
  /** Told while the world opens: what it is, who someone will be in each place, and what is done just now. */
  readonly opening: {
    readonly title: string;
    readonly about: string;
    readonly places: Readonly<Record<"shop" | "office" | "mails", string>>;
    readonly time: string;
    readonly steps: Readonly<Record<Step, string>>;
    /** Asked once everything is there. */
    readonly where: string;
  };
  readonly failed: string;
  readonly help: string;
  /** The place where it says what has happened, and the button that closes that. */
  readonly notifications: string;
  readonly close: string;
  /** The group of buttons that let time pass. */
  readonly time: string;
  readonly nextDay: string;
  readonly nextMonth: string;
  /** Said while days pass. */
  readonly passing: string;
  /** What wsctl has done in the days that have passed. Its numbers come as they are written. */
  readonly meanwhile: (done: Readonly<Record<"invoices" | "payments" | "mails", string>>) => string;
  readonly startOver: string;
  readonly noMails: string;
  readonly website: string;
  /** The telephone of the customer, which pays what waits on the screen to be scanned. */
  readonly phone: {
    readonly title: string;
    readonly about: string;
    readonly none: string;
    readonly pay: (amount: string) => string;
    readonly channels: Readonly<Record<Channel, string>>;
  };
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
    opening: {
      title: "A whole hosting company, in this tab",
      about:
        "It has customers on four continents, some months of business behind it, and you on both sides of the counter.",
      places: {
        shop: "You are Lena, a customer. Order something, pay a bill, ask for help.",
        office: "You are Ada from the staff. Answer a ticket, look at the books, change any setting.",
        mails: "Read everything that wsctl writes, exactly as it arrives.",
      },
      time: "Time is yours too: let a day or a month pass, and wsctl does what is due meanwhile.",
      steps: {
        files: "Loading the files",
        database: "Starting PostgreSQL",
        server: "Starting wsctl",
        guests: "Signing you in",
      },
      where: "Where would you like to begin?",
    },
    failed: "The demo cannot run in this browser. It needs service workers, which private windows may lack.",
    help: "About this demo",
    notifications: "What happened meanwhile",
    close: "Close",
    time: "Time",
    nextDay: "Next day",
    nextMonth: "30 days later",
    passing: "Time passes",
    meanwhile: ({ invoices, mails, payments }) =>
      `Meanwhile – invoices: ${invoices}, payments: ${payments}, mails: ${mails}`,
    startOver: "Start over",
    noMails: "The mails that wsctl sends from now on arrive here. Place an order, or let some days pass.",
    website: "About wsctl",
    phone: {
      title: "Phone",
      about:
        "Hold it to the screen: it sees the codes that wait there to be scanned, and pays one as the customer would in the app.",
      none: "No code waits to be scanned. As Lena, pay an invoice with Alipay or WeChat Pay.",
      pay: (amount) => `Pay ${amount}`,
      channels: { "alipay-global": "Alipay", "wechat-pay-global": "WeChat Pay" },
    },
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
    opening: {
      title: "Eine ganze Hostingfirma, in diesem Tab",
      about: "Mit Kundschaft auf vier Kontinenten, einigen Monaten Geschäft und Ihnen auf beiden Seiten der Theke.",
      places: {
        shop: "Sie sind Lena und haben hier ein Kundenkonto. Bestellen Sie etwas, bezahlen Sie eine Rechnung, bitten Sie um Hilfe.",
        office:
          "Sie sind Ada aus dem Team. Beantworten Sie eine Anfrage, sehen Sie in die Bücher, ändern Sie jede Einstellung.",
        mails: "Lesen Sie alles, was wsctl schreibt, genau so, wie es ankommt.",
      },
      time: "Auch die Zeit gehört Ihnen: Lassen Sie einen Tag oder einen Monat vergehen, und wsctl erledigt, was inzwischen ansteht.",
      steps: {
        files: "Dateien laden",
        database: "PostgreSQL starten",
        server: "wsctl starten",
        guests: "Sie anmelden",
      },
      where: "Wo möchten Sie beginnen?",
    },
    failed:
      "Die Demo läuft in diesem Browser nicht. Sie braucht Service Worker, die in privaten Fenstern fehlen können.",
    help: "Über diese Demo",
    notifications: "Was inzwischen geschah",
    close: "Schließen",
    time: "Zeit",
    nextDay: "Nächster Tag",
    nextMonth: "30 Tage später",
    passing: "Die Zeit vergeht",
    meanwhile: ({ invoices, mails, payments }) =>
      `Inzwischen – Rechnungen: ${invoices}, Zahlungen: ${payments}, E-Mails: ${mails}`,
    startOver: "Von vorn beginnen",
    noMails:
      "Hier kommen die E-Mails an, die wsctl von jetzt an sendet. Bestellen Sie etwas, oder lassen Sie ein paar Tage vergehen.",
    website: "Über wsctl",
    phone: {
      title: "Smartphone",
      about:
        "Halten Sie es vor den Bildschirm: Es erkennt die Codes, die dort zum Scannen bereitstehen, und bezahlt einen davon wie in der App.",
      none: "Kein Code wartet darauf, gescannt zu werden. Bezahlen Sie als Lena eine Rechnung mit Alipay oder WeChat Pay.",
      pay: (amount) => `${amount} bezahlen`,
      channels: { "alipay-global": "Alipay", "wechat-pay-global": "WeChat Pay" },
    },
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
    opening: {
      title: "Tout un hébergeur, dans cet onglet",
      about: "Des clients sur quatre continents, quelques mois d’activité, et vous des deux côtés du comptoir.",
      places: {
        shop: "Vous êtes Lena, une cliente. Commandez, réglez une facture, demandez de l’aide.",
        office:
          "Vous êtes Ada, de l’équipe. Répondez à une demande, consultez les comptes, changez n’importe quel paramètre.",
        mails: "Lisez tout ce que wsctl écrit, exactement comme cela arrive.",
      },
      time: "Le temps est aussi à vous : laissez passer un jour ou un mois, et wsctl fait entre-temps ce qu’il y a à faire.",
      steps: {
        files: "Chargement des fichiers",
        database: "Démarrage de PostgreSQL",
        server: "Démarrage de wsctl",
        guests: "Ouverture de vos sessions",
      },
      where: "Par où voulez-vous commencer ?",
    },
    failed:
      "La démo ne fonctionne pas dans ce navigateur. Elle a besoin des service workers, parfois absents des fenêtres privées.",
    help: "À propos de cette démo",
    notifications: "Ce qui s’est passé entre-temps",
    close: "Fermer",
    time: "Temps",
    nextDay: "Demain",
    nextMonth: "Dans 30 jours",
    passing: "Le temps passe",
    meanwhile: ({ invoices, mails, payments }) =>
      `Entre-temps – factures : ${invoices}, paiements : ${payments}, e-mails : ${mails}`,
    startOver: "Recommencer",
    noMails:
      "Les e-mails que wsctl envoie à partir de maintenant arrivent ici. Passez une commande, ou laissez passer quelques jours.",
    website: "À propos de wsctl",
    phone: {
      title: "Téléphone",
      about:
        "Approchez-le de l’écran : il voit les codes qui y attendent d’être scannés, et en paie un comme on le ferait dans l’application.",
      none: "Aucun code n’attend d’être scanné. En tant que Lena, payez une facture avec Alipay ou WeChat Pay.",
      pay: (amount) => `Payer ${amount}`,
      channels: { "alipay-global": "Alipay", "wechat-pay-global": "WeChat Pay" },
    },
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
    opening: {
      title: "Uma empresa de hospedagem inteira, nesta aba",
      about: "Com clientes em quatro continentes, alguns meses de atividade e você dos dois lados do balcão.",
      places: {
        shop: "Você é Lena, uma cliente. Faça um pedido, pague uma fatura, peça ajuda.",
        office: "Você é Ada, da equipe. Responda a um chamado, confira as contas, mude qualquer configuração.",
        mails: "Leia tudo o que o wsctl escreve, exatamente como chega.",
      },
      time: "O tempo também é seu: deixe passar um dia ou um mês, e o wsctl faz o que for preciso nesse meio-tempo.",
      steps: {
        files: "Carregando os arquivos",
        database: "Iniciando o PostgreSQL",
        server: "Iniciando o wsctl",
        guests: "Entrando nas suas contas",
      },
      where: "Por onde você quer começar?",
    },
    failed:
      "A demonstração não funciona neste navegador. Ela precisa de service workers, que podem faltar em janelas privadas.",
    help: "Sobre esta demonstração",
    notifications: "O que aconteceu nesse meio-tempo",
    close: "Fechar",
    time: "Tempo",
    nextDay: "Próximo dia",
    nextMonth: "30 dias depois",
    passing: "O tempo está passando",
    meanwhile: ({ invoices, mails, payments }) =>
      `Nesse meio-tempo – faturas: ${invoices}, pagamentos: ${payments}, e-mails: ${mails}`,
    startOver: "Recomeçar",
    noMails: "Os e-mails que o wsctl enviar a partir de agora chegam aqui. Faça um pedido ou deixe passar alguns dias.",
    website: "Sobre o wsctl",
    phone: {
      title: "Celular",
      about:
        "Aproxime-o da tela: ele vê os códigos que esperam ali para ser lidos e paga um deles como se faria no aplicativo.",
      none: "Nenhum código espera para ser lido. Como Lena, pague uma fatura com Alipay ou WeChat Pay.",
      pay: (amount) => `Pagar ${amount}`,
      channels: { "alipay-global": "Alipay", "wechat-pay-global": "WeChat Pay" },
    },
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
    opening: {
      title: "このタブの中に、ホスティング会社がまるごと",
      about: "顧客は 4 つの大陸に。数か月分の取引もあります。カウンターの両側に立ってみてください。",
      places: {
        shop: "あなたは顧客の Lena です。注文や支払い、お問い合わせを試せます。",
        office: "あなたはスタッフの Ada です。お問い合わせに返信し、帳簿を見て、どの設定も変えられます。",
        mails: "wsctl が書いたメールを、届いたままの姿で読めます。",
      },
      time: "時間も思いのままです。1 日でも 1 か月でも進めると、その間に必要な処理を wsctl が済ませます。",
      steps: {
        files: "ファイルを読み込んでいます",
        database: "PostgreSQL を起動しています",
        server: "wsctl を起動しています",
        guests: "ログインしています",
      },
      where: "どこから始めますか？",
    },
    failed:
      "このブラウザーではデモを実行できません。Service Worker が必要ですが、プライベートウィンドウでは使えないことがあります。",
    help: "このデモについて",
    notifications: "この間の出来事",
    close: "閉じる",
    time: "時間",
    nextDay: "翌日へ",
    nextMonth: "30 日後へ",
    passing: "時間を進めています",
    meanwhile: ({ invoices, mails, payments }) =>
      `この間の件数：請求書 ${invoices}、お支払い ${payments}、メール ${mails}`,
    startOver: "最初からやり直す",
    noMails: "これから wsctl が送るメールがここに届きます。注文するか、日付を進めてみてください。",
    website: "wsctl について",
    phone: {
      title: "スマートフォン",
      about:
        "画面にかざすと、読み取りを待っているコードが表示されます。アプリと同じように、そのうちの 1 件を支払えます。",
      none: "読み取りを待っているコードはありません。Lena として、Alipay または WeChat Pay で請求書を支払ってください。",
      pay: (amount) => `${amount} を支払う`,
      channels: { "alipay-global": "Alipay", "wechat-pay-global": "WeChat Pay" },
    },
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
    opening: {
      title: "一整家主机公司，就在这个标签页里",
      about: "它的客户遍布四大洲，已经营业数月。柜台两边，都由您来坐。",
      places: {
        shop: "您是客户 Lena。下个订单，付张账单，提个问题。",
        office: "您是员工 Ada。回复工单，查看账目，任何设置都可以改。",
        mails: "阅读 wsctl 写的每一封邮件，与收件人看到的一模一样。",
      },
      time: "时间也由您掌握：让一天或一个月过去，wsctl 会把这期间该做的事做完。",
      steps: {
        files: "正在加载文件",
        database: "正在启动 PostgreSQL",
        server: "正在启动 wsctl",
        guests: "正在为您登录",
      },
      where: "您想从哪里开始？",
    },
    failed: "此浏览器无法运行演示。演示需要 Service Worker，而无痕窗口中可能没有。",
    help: "关于此演示",
    notifications: "在此期间发生的事",
    close: "关闭",
    time: "时间",
    nextDay: "下一天",
    nextMonth: "30 天后",
    passing: "时间正在过去",
    meanwhile: ({ invoices, mails, payments }) => `在此期间：账单 ${invoices}，付款 ${payments}，邮件 ${mails}`,
    startOver: "重新开始",
    noMails: "wsctl 从现在起发出的邮件会出现在这里。请下一个订单，或让时间过去几天。",
    website: "关于 wsctl",
    phone: {
      title: "手机",
      about: "将手机对准屏幕，即可看到等待扫码的二维码，并像在应用中一样支付其中一笔。",
      none: "目前没有等待扫码的二维码。请以 Lena 的身份，用支付宝或微信支付支付一张账单。",
      pay: (amount) => `支付 ${amount}`,
      channels: { "alipay-global": "支付宝", "wechat-pay-global": "微信支付" },
    },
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
    opening: {
      title: "一整家主機公司，就在這個分頁裡",
      about: "它的客戶遍布四大洲，已經營業數月。櫃檯兩邊，都由您來坐。",
      places: {
        shop: "您是客戶 Lena。下一張訂單，付一張帳單，提一個問題。",
        office: "您是員工 Ada。回覆工單，查看帳目，任何設定都可以改。",
        mails: "閱讀 wsctl 寫的每一封郵件，與收件人看到的一模一樣。",
      },
      time: "時間也由您掌握：讓一天或一個月過去，wsctl 會把這段期間該做的事做完。",
      steps: {
        files: "正在載入檔案",
        database: "正在啟動 PostgreSQL",
        server: "正在啟動 wsctl",
        guests: "正在為您登入",
      },
      where: "您想從哪裡開始？",
    },
    failed: "此瀏覽器無法執行示範。示範需要 Service Worker，而無痕視窗中可能沒有。",
    help: "關於此示範",
    notifications: "在此期間發生的事",
    close: "關閉",
    time: "時間",
    nextDay: "下一天",
    nextMonth: "30 天後",
    passing: "時間正在過去",
    meanwhile: ({ invoices, mails, payments }) => `在此期間：帳單 ${invoices}，付款 ${payments}，郵件 ${mails}`,
    startOver: "重新開始",
    noMails: "wsctl 從現在起寄出的郵件會出現在這裡。請下一張訂單，或讓時間過去幾天。",
    website: "關於 wsctl",
    phone: {
      title: "手機",
      about: "將手機對準螢幕，即可看到等待掃描的 QR 碼，並像在應用程式中一樣支付其中一筆。",
      none: "目前沒有等待掃描的 QR 碼。請以 Lena 的身分，用支付寶或微信支付支付一張帳單。",
      pay: (amount) => `支付 ${amount}`,
      channels: { "alipay-global": "支付寶", "wechat-pay-global": "微信支付" },
    },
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
