import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "会社",
    look: "外観",
    front: "トップページ",
    frame: "メニューとフッター",
    web: "検索・統計・スクリプト",
    documents: "書類",
    maintenance: "メンテナンス",
    invoices: "請求書",
    services: "注文とサービス",
    domains: "ドメイン",
    taxes: "税金",
    accounts: "アカウント",
    security: "ログインとセキュリティ",
    retention: "データの保存期間",
    affiliates: "アフィリエイト",
    support: "サポート",
    content: "ヘルプ・お知らせ・ネットワーク",
    mails: "メール",
    automation: "自動処理",
    projects: "プロジェクト",
    books: "帳簿",
    einvoicing: "電子請求書",
  },
  setting: {
    companyName: { label: "会社名", help: "請求書、メール、各ページの上部に表示されます。" },
    companyEmail: {
      label: "会社のメールアドレス",
      help: "顧客からの返信と、ほかに受け取る人がいないスタッフ宛ての通知が届きます。",
    },
    companyAddress: {
      label: "会社の住所",
      help: "請求書と各メールの末尾に、入力した行のとおりに記載されます。同じ国・地域の住所には、その名称を記載しません。",
    },
    companyTaxId: { label: "税務上の登録番号", help: "請求書に記載されます。ない場合は空欄にしてください。" },
    language: {
      label: "既定の言語",
      help: "対応していない言語の閲覧者、翻訳のない文章、および記録に使われます。",
    },
    footerLinks: { label: "各ページ下部のリンク", help: "法律で必要とされる事業者の表示などに使います。" },
    timeZone: { label: "タイムゾーン", help: "一日の始まりと期限の基準になります。" },
    termsUrl: { label: "利用規約", help: "顧客が注文時に同意するページのアドレスです。" },
    privacyUrl: {
      label: "プライバシーポリシーのアドレス",
      help: "各ページの下部と、訪問者に同意を求める場所に表示されます。",
    },
    brandColor: {
      label: "色",
      help: "ページとメールのほかの色はすべてこの色から作られるため、昼も夜も読みやすくなります。",
    },
    brandPalette: {
      label: "色合い",
      help: "ほかの色をどのように作るか。",
    },
    brandCorners: {
      label: "角",
      help: "ボタン、カード、入力欄の角の形。",
    },
    ownStyles: {
      label: "独自のスタイルシート",
      help: "顧客向けページに最後に適用される CSS です。スタッフのページには適用されないので、誤りがあっても操作できなくなることはありません。",
    },
    startHeadline: {
      label: "見出し",
      help: "空欄の場合は、会社名での歓迎の言葉が表示されます。",
    },
    startText: {
      label: "本文",
      help: "最初に伝えたいことを書きます。",
    },
    startParts: {
      label: "ページの構成",
      help: "上から順に表示されます。",
    },
    startPanels: {
      label: "独自のパネル",
      help: "選ばれる理由などを書けます。それぞれにリンクも付けられます。",
    },
    menu: {
      label: "メニュー",
      help: "ページの上部に、この順番で表示されます。",
    },
    socialAccounts: {
      label: "SNS のアカウント",
      help: "それぞれ、各ページの下部にアイコンで表示されます。",
    },
    pageHeader: {
      label: "各ページの上のテキスト",
      help: "顧客と訪問者に表示されます。キャンペーンのお知らせなどに使えます。",
    },
    pageFooter: {
      label: "各ページの下のテキスト",
      help: "フッターのリンクの上に表示されます。",
    },
    indexed: {
      label: "検索エンジンへの掲載を許可する",
      help: "誰でも読めるページだけが対象です。wsctl が検索エンジン用のサイトマップを作ります。",
    },
    statistics: {
      label: "アクセス解析",
      help: "訪問数を数えるサービスです。スクリプトは wsctl が作成し、支払い済みの注文を、注文者を伏せて伝えます。",
    },
    statisticsAsks: {
      label: "先に訪問者の同意を得る",
      help: "同意した人だけが数えられます。顧客の居住地でこのサービスに同意が不要な場合を除き、オンのままにしてください。",
    },
    ownScript: {
      label: "外部サービスのスクリプト",
      help: "チャットのスクリプトなど。顧客向けのページでのみ動作し、スタッフのページでは動作しません。",
    },
    websites: {
      label: "自社のウェブサイト",
      help: "https://example.com のように 1 行に 1 つずつ入力します。これらのサイトのページにストアの価格を表示できます。",
    },
    maintenance: {
      label: "顧客向けページを閉じる",
      help: "ログイン中のスタッフには引き続き表示されます。API、メール、ジョブ、支払いは止まりません。",
    },
    maintenanceText: {
      label: "その間に表示する文章",
      help: "空欄の場合は、後でもう一度アクセスするよう案内します。",
    },
    maintenanceUrl: {
      label: "別のアドレスに転送する",
      help: "ステータスページなどのアドレスです。入力すると、上の文章は表示されません。",
    },
    documentPaper: {
      label: "用紙",
      help: "PDF の請求書と見積書の用紙サイズです。",
    },
    documentLogoWidth: {
      label: "ロゴの幅",
      help: "10～120 ミリメートル。高さが 30 を超えるロゴは、幅が狭くなります。",
    },
    documentHeader: {
      label: "上部のテキスト",
      help: "1 ページ目のロゴの横に表示されます。",
    },
    documentFooter: {
      label: "下部のテキスト",
      help: "各ページに最大 8 行。法令で必要な会社情報などを書けます。",
    },
    payTo: {
      label: "お支払い先",
      help: "銀行口座など。まだ支払われていない請求書に表示されます。",
    },
    documentFileName: {
      label: "ファイル名",
      help: "{{number}} は必須です。{{title}}、{{date}}、{{company}} も使えます。",
    },
    mailsCarryDocuments: {
      label: "メールに PDF を添付する",
      help: "オフの場合は、請求書や見積書のページへのリンクだけを送ります。",
    },

    invoiceNumbers: {
      label: "請求書番号",
      help: "{NUMBER} は欠番のない通し番号、{YEAR}、{MONTH}、{DAY} は請求日に置き換わります。",
    },
    proformaNumbers: {
      label: "仮請求書",
      help: "有効にすると、顧客にはまず独自の番号の仮請求書が届きます。支払われると、次の請求書番号と支払日が付いた請求書になります。",
    },
    creditNoteNumbers: {
      label: "返還請求書の番号",
      help: "返還請求書は、請求書の全部または一部を取り消します。発行済みの請求書そのものは変わりません。",
    },
    debitNoteNumbers: { label: "追加請求書の番号", help: "追加請求書は、延滞料などを請求書に加えるものです。" },
    invoiceDaysBefore: { label: "更新の請求書を発行する時期", help: "支払いの時間を確保するためです。" },
    invoiceDaysFor: {
      label: "支払周期ごとの請求書の発行",
      help: "空欄の場合は上の日数を使います。年払いの顧客には、より早い発行が喜ばれます。",
    },
    onlyOneUnpaid: {
      label: "未払いの請求書は 1 件まで",
      help: "以前の請求書が未払いの間は、同じサービスの新しい請求書を発行しません。未請求の期間は、その後 1 日に 1 期間ずつ請求します。オフの場合は、期間ごとに通常どおり請求します。",
    },
    remindDaysBefore: { label: "支払い期限の前にお知らせする", help: "未払いの請求書をメールでお知らせします。" },
    billOnRegistrationDay: {
      label: "登録日に合わせて請求する",
      help: "お客様が登録した日を、毎月のお支払い日にします。商品の請求日より優先されます。ドメインと追加オプションには適用されません。",
    },
    renewAhead: {
      label: "期日前の更新を認める",
      help: "請求書が届く前に、お客様がサービスの次の期間の料金を支払えます。そのサービスに未払いの請求書があるときや、解約の申し込みがあるときは更新できません。",
    },
    renewAheadDays: {
      label: "更新できる時期",
      help: "請求サイクルごとに指定します。0にすると、そのサイクルのサービスは前もって更新できません。商品ごとに別の日数も指定できます。",
    },
    overdueNoticeDays: {
      label: "督促",
      help: "1, 3, 7 のように指定した各日に督促を送ります。何も指定しない場合は送りません。",
    },
    applyCredit: {
      label: "クレジット残高で支払う",
      help: "新しい請求書を、顧客のクレジット残高の範囲で支払います。",
    },
    creditMinimum: {
      label: "残高追加の最低額",
      help: "顧客が 1 回に追加できる最低額です（既定の通貨）。空欄にすると制限しません。",
    },
    creditMaximum: {
      label: "残高追加の上限額",
      help: "顧客が 1 回に追加できる上限額です（既定の通貨）。空欄にすると制限しません。",
    },
    creditLimit: {
      label: "購入できる残高の上限",
      help: "顧客はこの金額まで残高を追加できます。返金や過払いによる残高も含めて数えますが、それらが拒否されることはありません。空欄にすると制限しません。",
    },
    creditNeedsOrder: {
      label: "有効な注文のある顧客だけが残高を追加できる",
      help: "見知らぬ人が盗難カードを試すことを防ぎます。",
    },
    groupLines: {
      label: "同じ明細をまとめる",
      help: "請求書には同じ明細を 5 行並べる代わりに「ウェブホスティング × 5」のように記載します。顧客やグループごとにオフにできます。",
    },
    jointPayments: {
      label: "請求書のまとめ払いを許可する",
      help: "顧客は未払いの請求書を選び、合計額を 1 回で支払えます。請求書はそれぞれ残り、入金が割り当てられます。スタッフはこの設定に関係なく案内できます。",
    },
    chargeDaysBefore: {
      label: "登録済みのお支払い方法で決済する時期",
      help: "0 の場合は支払い期限の当日に決済します。",
    },
    cancelInvoicesAfter: {
      label: "未払いの請求書を取り消す",
      help: "入金がまったくない請求書が対象です。継続中のサービスやドメインの請求書は残ります。",
    },
    chargeAgain: {
      label: "拒否された後に再度決済する",
      help: "最初の試行から数えます。決済サービスは拒否された試行を数えるため、毎日は行いません。",
    },
    gatewayChoice: {
      label: "請求書ごとに別の決済サービスを顧客が選べるようにする",
      help: "サービスや注文の請求書は、それに選ばれた決済サービスで支払われます。オフにすると、顧客はその決済サービスで支払い、変更できるのはスタッフだけです。",
    },
    payMethodsRemovable: {
      label: "保存されたお支払い方法の削除を顧客に許可する",
      help: "許可しない場合は、更新が取り決めどおりに決済されるよう、スタッフだけが削除できます。顧客はいつでも別のお支払い方法を追加し、決済に使うものを選べます。",
    },
    endingNoticeDay: {
      label: "今月でカードの有効期限が切れる顧客に知らせる",
      help: "毎月この日に、カードごとにメールを送ります。",
    },
    keepExpiredMethods: {
      label: "有効期限が切れたカードを残す",
      help: "残さない場合、カードは最後の月の翌月に、ここと決済サービスの両方から削除されます。",
    },
    lateFee: { label: "延滞料を請求する", help: "未払いのままの請求書に一度だけ加算します。" },

    suspendAfter: {
      label: "未払いのサービスを停止する",
      help: "停止したサービスは使えなくなりますが、データは残ります。",
    },
    unsuspendWhenPaid: {
      label: "支払い後に再開する",
      help: "未払いで停止したサービスを、支払いが済みしだい再開します。",
    },
    terminateAfter: {
      label: "未払いのままのサービスを削除する",
      help: "すべてのデータとともに削除します。停止より後の日にしてください。",
    },
    cancelOrdersAfter: {
      label: "未払いのままの注文を取り消す",
      help: "取り消さない場合、支払いまたは手動の取消まで残ります。",
    },
    restAfter: {
      label: "顧客を未利用とするまでの日数",
      help: "稼働中のサービスも未処理の請求もない顧客を、最終ログインから何日後に未利用とするか。注文があると有効に戻ります。空欄の場合はスタッフが手動で設定します。",
    },
    creditDowngrades: {
      label: "下位プランへの変更時に残高へ戻す",
      help: "安いプランへ変更した顧客に、支払い済みの残り期間の差額をクレジット残高として付与します。",
    },
    customerActions: {
      label: "お客様がご自身のマシンに対して行える操作",
      help: "マシンのコントロールパネルが対応している場合に限ります。再インストールするとマシン上のデータはすべて削除されます。",
    },
    handWork: {
      label: "手作業を担当する部署",
      help: "コントロールパネルのない商品では、サービスのセットアップ、停止、再開、削除、変更が必要になると、スタッフ自身が行った場合を除き、wsctl がこの部署にチケットを作成します。なしの場合は誰にも通知されません。",
    },
    accountNames: {
      label: "アカウント名の作り方",
      help: "独自の上限を持つコントロールパネルでは短くなる場合があります。",
    },
    panelPasswordLength: {
      label: "新しいパスワードの長さ",
      help: "コントロールパネルのアカウント用です。小文字、大文字、数字を含みます。",
    },
    panelPasswordSigns: {
      label: "新しいパスワードに記号を含める",
      help: "! や % などです。一部のコントロールパネルやお客様のソフトウェアでは正しく扱われないことがあります。",
    },
    acceptPaidOrders: {
      label: "支払い済みの注文を自動で承認する",
      help: "オフにすると、スタッフが注文を一件ずつ承認します。承認後に開設する商品は、承認されるまで開設されません。",
    },
    checkNewCustomers: {
      label: "新規顧客の注文を確認する",
      help: "稼働中のサービスがない顧客の注文は、支払い済みでも、スタッフが承認するまで待ちます。それまで開設も登録も行われません。",
    },
    afterOrder: {
      label: "注文後に表示するもの",
      help: "顧客に最初に表示する画面です。決済サービスへは、注文時に選ばれている場合だけ移動します。それ以外は請求書が表示されます。",
    },
    mailFirstInvoice: {
      label: "最初の請求書をメールで送る",
      help: "注文の請求書をメールでも送るかどうかです。送らない場合も、請求書のページと注文確認メールから確認できます。",
    },
    firstInvoiceDays: {
      label: "注文のお支払い期限",
      help: "注文から何日後を請求書の支払期限にするかです。",
    },
    cancellation: {
      label: "顧客による解約",
      help: "顧客がサービスの解約を申し込めるようにします。即時か、支払い済み期間の終了時かを選べます。",
    },
    panelLinks: {
      label: "サービスのコントロールパネルに表示するリンク",
      help: "cPanel の各アカウントにこの順序で表示され、ここの各ページに移動します。お客様をログインさせるリンクが許可されている場合は、アカウントの所有者としてログインします。",
    },

    taxes: { label: "税金を請求する", help: "税率ルールに従って計算されます。" },
    taxInclusive: {
      label: "税込価格",
      help: "税金を支払わない顧客には、自社の国の税を除いた金額を請求します。オフにすると、価格に税金が加算されます。",
    },
    taxCompound: {
      label: "二つ目の税を一つ目の税にも課す",
      help: "二つ目の税を、一つ目の税を含む金額に対して計算します。",
    },
    taxPerLine: {
      label: "税額を明細ごとに端数処理する",
      help: "税ごとに明細単位で端数を処理してから合計します。オフにすると、請求書ごとに1回だけ端数を処理します。",
    },
    taxDomains: { label: "ドメインに課税する", help: "ドメインの登録、移管、更新に課税します。" },
    taxLateFees: { label: "延滞料に課税する", help: "課税が必要かどうかは、適用される法律によって異なります。" },
    taxWrittenLines: {
      label: "手入力の明細に課税する",
      help: "請求書や見積書に手入力する明細を、最初から課税対象にするかどうかを決めます。明細ごとに変更できます。",
    },

    registration: {
      label: "アカウントを作成できる人",
      help: "スタッフはいつでも顧客のアカウントを作成できます。",
    },
    verifyEmail: {
      label: "メールアドレスの確認を必須にする",
      help: "顧客は、届いたメールのリンクを開いた後に注文できるようになります。",
    },
    requiredFields: {
      label: "顧客の必須入力項目",
      help: "氏名とメールアドレスは常に必須です。税額は住所をもとに計算されます。",
    },
    lockedFields: {
      label: "顧客が自分で変更できない項目",
      help: "空欄は顧客が入力できます。入力後に変更できるのはスタッフだけです。",
    },
    askForConsent: {
      label: "登録時にお知らせ・ご案内の希望を確認する",
      help: "チェックボックスを表示します。ご本人が選択した場合だけ、同意とみなされます。",
    },
    consentText: {
      label: "チェックボックスの文言",
      help: "何をどのくらいの頻度で送るかを書いてください。空欄の場合は wsctl の文言を使います。同意した文言は顧客の履歴に残ります。",
    },
    chooseMails: {
      label: "受信するメールを顧客が選ぶ",
      help: "請求書やサービスなどのメールを受け取るかどうかを、アカウントの所有者が決めます。ドメインのメールには必ず受取人が必要です。パスワードとログインに関するメールは常に送られます。",
    },
    staffSecondStep: {
      label: "スタッフに 2 段階認証を必須にする",
      help: "まだ設定していない人は、ご自身も含め、設定が済むまでほかの操作ができません。API キーは引き続き使えます。",
    },
    customerSecondStep: {
      label: "顧客に 2 段階認証を必須にする",
      help: "顧客側にログインするすべてのユーザーは、設定が済むまでアカウントに入れません。",
    },
    passwordLength: {
      label: "パスワードの最小文字数",
      help: "12～64 文字。今後設定されるパスワードに適用されます。",
    },
    passwordHistory: {
      label: "再利用できない過去のパスワードの数",
      help: "現在のパスワードに加えて、それより前のこの数だけ対象になります。wsctl が保存するのはハッシュだけです。",
    },
    askForLeaks: {
      label: "漏えいしたパスワードを Have I Been Pwned に照会する",
      help: "wsctl に付属するリストよりはるかに多くの漏えい情報があります。送信するのは、多数のパスワードに共通するハッシュの先頭 5 文字だけで、パスワードは送信しません。応答がない場合は wsctl のリストだけで判断します。",
    },
    entryLinks: {
      label: "顧客を自動でログインさせるリンク",
      help: "ポータルなどの自社プログラムが、パスワードなしでログインできるリンクを API で取得できます。顧客はこれを拒否できます。",
    },
    phonePin: {
      label: "電話用 PIN",
      help: "顧客はアカウントに表示される PIN を電話で伝えます。スタッフがその方のページで入力すると、正しいかどうかだけが表示されます。",
    },
    staffReset: {
      label: "スタッフがパスワード再設定リンクを請求できるようにする",
      help: "無効にすると、メールを読めるだけではログインできなくなります。同僚による送信やコマンドラインでの発行は引き続き可能です。",
    },
    blockStaffAfter: {
      label: "スタッフのログイン失敗の上限",
      help: "停止する時間と同じ長さの間に、1つのネットワークからこの回数失敗すると停止します。空欄の場合は停止しません。",
    },
    blockStaffFor: {
      label: "停止する時間（分）",
      help: "この間、そのネットワークからは誰もスタッフとしてログインできません。",
    },
    trustedNetworks: {
      label: "ブロックしないネットワーク",
      help: "1行に1つ入力してください（例：オフィスのネットワーク）。ブロックしたネットワークの一覧にかかわらず、常にアクセスできます。",
    },

    projects: {
      label: "プロジェクト",
      help: "スタッフが顧客のための作業を、タスク、作業時間、ファイル、メッセージとともにプロジェクトで管理します。オフにすると、誰にも表示されません。",
    },
    projectRate: {
      label: "時間単価",
      help: "作業時間を請求するときの 1 時間あたりの料金です。スタッフが別の単価を入力した場合はそちらが使われます。別の通貨で支払う顧客には換算して適用されます。",
    },
    projectsShown: {
      label: "顧客にプロジェクトを表示",
      help: "お客様はご自身のプロジェクトの状況と、選択した項目を閲覧できます。スタッフ同士のメッセージは表示されません。",
    },
    affiliates: {
      label: "アフィリエイトプログラム",
      help: "顧客は、自分のリンクからの注文に対して報酬を受け取れます。",
    },
    commission: {
      label: "報酬",
      help: "支払いごとの割合、または既定の通貨での定額です。今後参加する顧客に適用されます。",
    },
    commissionMaturesAfter: {
      label: "確定までの期間",
      help: "返金されることもあるため、報酬を支払えるのはこの期間の後です。",
    },
    minimumPayout: {
      label: "最低支払額",
      help: "顧客が報酬を受け取れるようになる残高を、既定の通貨で指定します。",
    },

    closeTicketsAfter: {
      label: "返信のないお問い合わせを自動で終了する",
      help: "顧客の返信待ちを表すステータスのお問い合わせに返信がない場合、終了します。終了すると顧客にメールが届きます。",
    },
    ticketNumbers: {
      label: "お問い合わせ番号",
      help: "{{code}} は推測できないコード、{{number}} は連番です。{{year}}、{{month}}、{{day}} のほか、英大文字、数字、ハイフンを組み合わせられます（例：HELP-{{year}}-{{number}}）。既存のお問い合わせの番号は変わりません。",
    },
    keepPlaceInQueue: {
      label: "順番を保持する",
      help: "対応待ちのお問い合わせを、まだ返信していない最初のメッセージの順に並べます。続けて書いても順番は後ろになりません。オフの場合は最後のメッセージの順になります。",
    },
    latestMessageFirst: {
      label: "新しいメッセージを上に表示",
      help: "お問い合わせのメッセージを、スタッフと顧客の両方で新しい順に表示します。オフの場合は書かれた順に表示します。",
    },
    reopenByMail: {
      label: "メールが届いたら終了したお問い合わせを再開する",
      help: "オフにするとメールは受け付けられず、新しいメールを送るよう差出人に案内します。",
    },
    copiesByMail: {
      label: "メールの CC に含まれる宛先にも写しを送る",
      help: "以後、その宛先にもすべての返信が届き、お問い合わせに投稿できるようになります。メールサーバーが差出人を確認している場合にのみ有効にしてください。",
    },
    attachmentTypes: {
      label: "添付できるファイルの種類",
      help: "お問い合わせに添付できるファイルの拡張子です（例：.pdf）。",
    },
    attachmentMegabytes: { label: "ファイルの最大サイズ", help: "お問い合わせに添付するファイルごとの上限です。" },

    networkReaders: {
      label: "ネットワーク状況の公開範囲",
      help: "顧客が利用中のサーバーに関する情報は、この設定にかかわらず顧客のアカウントに表示されます。",
    },
    shareOn: {
      label: "お知らせの共有先",
      help: "お知らせの下に、選んだサービスへのリンクが表示されます。リンクが開かれるまで、閲覧者の情報が渡ることはありません。",
    },
    downloadMegabytes: {
      label: "ダウンロード用ファイルの最大サイズ",
      help: "スタッフがお客様向けに用意するファイルの上限です。wsctlの前段にあるウェブサーバーも、このサイズのリクエストを通すように設定してください。",
    },
    sendMails: {
      label: "メールを送信する",
      help: "オフにすると、wsctl はメールを記録するだけで送信しません。顧客データの移行中などに便利です。",
    },
    copyOfAll: {
      label: "すべてのメールのコピー",
      help: "すべてのメールをこのアドレスにも送ります。受信者には表示されません。パスワードや、アカウントに入れるリンクは省かれます。",
    },
    staffSender: {
      label: "スタッフ宛メールの差出人名",
      help: "空欄の場合は貴社の名称になります。",
    },
    mailHeader: {
      label: "メールの先頭に入れる文",
      help: "顧客宛のすべてのメールで、本文の上に表示されます。ページのアドレスはリンクになります。",
    },
    mailSignature: {
      label: "署名",
      help: "すべてのメールで {{signature}} の代わりに入ります。空欄の場合は、貴社の名称を添えた短い結びの言葉になります。",
    },
    mailFooter: {
      label: "メールの末尾に入れる文",
      help: "顧客宛のすべてのメールで、貴社の名称と住所の後に表示されます。法律で定められた表示などに使えます。",
    },
    dailyHour: {
      label: "日次処理の開始時刻",
      help: "更新、お知らせ、停止などの処理を、設定したタイムゾーンのこの時刻以降に一日一回行います。",
    },
    ratesDaily: {
      label: "欧州中央銀行の為替レートを毎日取り込む",
      help: "毎日の処理とともに行います。営業日に約 30 通貨が公表されます。それ以外の通貨は、入力したレートのままです。",
    },
    pricesFollowRates: {
      label: "価格を為替レートに追従させる",
      help: "レートを取り込むたびに、他の通貨の価格を既定の通貨の価格から計算し直します。対象は商品、アドオン、オプション、ドメインです。他の通貨にしかない価格はそのままです。",
    },
    domainNoticesBefore: {
      label: "期限前のお知らせ",
      help: "有効期限の何日前に顧客と登録者に知らせるかを指定します（例：30 と 7）。ICANN は、汎用ドメインについて約 1 か月前と約 1 週間前の通知を義務付けています。",
    },
    domainNoticesAfter: {
      label: "期限後のお知らせ",
      help: "有効期限の何日後に知らせるかを指定します（例：3）。ICANN は、汎用ドメインについて 5 日以内の通知を義務付けています。",
    },
    domainsDueBefore: {
      label: "ドメイン更新の支払期日",
      help: "0 にすると、ドメインの有効期限の当日が支払期日になります。更新が遅れると追加費用がかかったり、ドメインを失ったりすることがあるため、数日の余裕を設けられます。",
    },
    syncDomainsEvery: { label: "ドメインを照合する間隔", help: "各ドメインをレジストラの情報と照合します。" },
    syncComingEvery: {
      label: "手続き中のドメインを照合する間隔",
      help: "時間のかかる登録や移管について、同様に指定します。手続きが完了すると、すぐに顧客へ通知します。",
    },
    followRegistrars: {
      label: "レジストラの情報を反映する",
      help: "有効期限、状態、ネームサーバーがレジストラ側と異なる場合に、記録を更新します。オフにすると、差異が一覧に表示され、スタッフが 1 件ずつ判断します。",
    },
    internationalNames: {
      label: "他の文字の名前を販売する",
      help: "例：bücher.example や 例え.example。ドメイン拡張子のレジストラが登録に対応している場合に限ります。一部のレジストリが求めるため、顧客が名前の言語を指定します。",
    },
    nameservers: {
      label: "既定のネームサーバー",
      help: "顧客が指定しなかった場合に、新しいドメインに使われます。空欄の場合は、レジストラのものが使われます。",
    },
    domainContact: {
      label: "すべてのドメインの担当者",
      help: "レジストリに対して、すべてのドメインの管理、技術、経理を担当する連絡先です。指定しない場合は、各ドメインの登録者が担当します。",
    },
    lateRenewals: {
      label: "期限切れのドメインも更新できるようにする",
      help: "拡張子ごとの期間内であれば、設定された手数料で更新できます。オフにすると、期限の翌日にドメインは失効扱いになります。",
    },
    customersRelease: {
      label: "顧客によるドメインの引き渡しを許可",
      help: "英国のドメインを、ほかのレジストラのタグに引き渡せます。許可しない場合は、スタッフだけが行えます。",
    },
    customersRemove: {
      label: "顧客によるドメインの削除を許可",
      help: "レジストラが対応していれば、期限前にドメインを削除できます。許可しない場合は、スタッフだけが行えます。",
    },
    premiumDomains: {
      label: "プレミアムドメインを販売する",
      help: "一部のドメインには、レジストリが通常より高い料金を設定しています。有効にすると、レジストラの料金に利益を加えた金額がストアに表示され、1 年ごとに注文・更新できます。無効の場合は、お問い合わせの案内が表示されます。",
    },
    spotlight: {
      label: "優先して表示する拡張子",
      help: "1 行に 1 つ、最大 8 個です。どのドメインを検索しても、料金とともに結果の先頭に表示されます。",
    },
    suggestions: {
      label: "候補の表示数",
      help: "検索したときに、ほかに取得できるドメインをいくつ提案するかを指定します。0 にすると提案しません。",
    },
    suggestedExtensions: {
      label: "候補に使う拡張子",
      help: "1 行に 1 つずつ入力します。空欄の場合は、販売中の拡張子のうち、wsctl が空き状況を確認できる先頭の 4 つを使います。",
    },
    keepModuleLogs: {
      label: "モジュールの呼び出し記録の保存期間",
      help: "パネル、レジストラ、決済サービスへの呼び出し、失敗した処理、wsctl のエラー、送信した通知、日次処理の記録です。",
    },
    deleteActivitiesAfter: {
      label: "操作履歴を削除するまでの期間",
      help: "30 日以上。それより前に顧客やスタッフが行った操作は確認できなくなります。",
    },
    deleteMailsAfter: {
      label: "送信済みメールを削除するまでの期間",
      help: "30 日以上。スタッフの記録からも顧客のアカウントからも消えます。",
    },
    deleteAttachmentsAfter: {
      label: "添付ファイルを削除するまでの期間",
      help: "30 日以上。終了したお問い合わせの最後のメッセージから数えます。メッセージは残ります。",
    },
    deleteTicketsAfter: {
      label: "終了したお問い合わせを削除するまでの期間",
      help: "30 日以上。最後のメッセージから数えます。メッセージ、メモ、添付ファイルも削除されます。",
    },
    eraseAccountsAfter: {
      label: "未利用のアカウントと閉鎖したアカウントの消去",
      help: "最後に支払われた請求書またはお支払いから数えます。一度も支払いのないアカウントはすぐに消去されます。請求書、返還請求書、お支払いは法律に従って保持されます。",
    },
    eraseLoneUsers: {
      label: "ほかのアカウントのないユーザーも消去",
      help: "このアカウントにだけログインするユーザーは、アカウントと一緒に消去されます。",
    },
    keepIncomingMails: {
      label: "受信メールの保存期間",
      help: "部署に届いたメールです。お問い合わせの内容はそのまま残ります。",
    },
    askForReleases: {
      label: "GitHub に新しいリリースを確認する",
      help: "wsctl の起動時と 1 日 1 回確認します。GitHub に伝わるのは問い合わせ元だけです。オフにすると、新しいリリースが出ても概要に表示されません。",
    },
    watchServers: {
      label: "サーバーを毎分確認する",
      help: "各サーバーの設定に従い、応答の有無とステータス アドレスの内容を確認します。オフにすると、どのサーバーにも問い合わせません。",
    },
    lookAtHostedDomains: {
      label: "ホスティング中のドメインを毎日確認する",
      help: "ドメイン名の向き先と、Web サイトが提示する証明書を確認します。オフにすると何も問い合わせず、前回の結果がそのまま残ります。",
    },
    bookAccounts: {
      label: "帳簿の勘定科目",
      help: "仕訳帳と DATEV が、お金の種類ごとに計上する勘定科目です。勘定科目表と同じく、すべて同じ桁数にします。",
    },
    datev: {
      label: "DATEV",
      help: "税理士があなたを管理している番号と、会計年度が始まる月です。",
    },
    invoiceFormat: {
      label: "顧客が受け取る形式",
      help: "アカウントが自分で選ばない場合の形式です。どの形式にも PDF が付きます。",
    },
    companyRegistration: {
      label: "商業登記番号",
      help: "貴社に VAT 番号がない場合、電子請求書に必要です。",
    },
    invoiceContact: {
      label: "請求書の担当者",
      help: "買い手が問い合わせできる担当者または部署です。XRechnung に必要です。",
    },
    invoicePhone: {
      label: "請求書の電話番号",
      help: "貴社のメールアドレスとともに XRechnung に必要です。「+」と国番号がない場合は、貴社の所在国で使う番号とみなします。",
    },
    bankAccount: {
      label: "銀行口座",
      help: "顧客が振り込む IBAN または口座番号です。",
    },
    bankCode: {
      label: "BIC",
      help: "振込に必要な場合の、貴社の銀行のコードです。",
    },
    untaxedCategory: {
      label: "税のない明細",
      help: "税率ルールで課税されない明細を、電子請求書でどう呼ぶかです。",
    },
    untaxedReason: {
      label: "課税されない理由",
      help: "免税の根拠となる法律など、電子請求書でこれらの明細の横に記載されます。",
    },
    peppolId: {
      label: "Peppol ID",
      help: "貴社が Peppol で書類を受け取り、また送信する際の ID です。",
    },
  },
  lookFile: {
    logo: {
      label: "ロゴ",
      help: "各ページの上部に、会社名の代わりに表示されます。SVG、PNG、JPEG。",
    },
    darkLogo: {
      label: "暗い画面用のロゴ",
      help: "ない場合は、もう一方のロゴが表示されます。",
    },
    paperLogo: {
      label: "メールと書類のロゴ",
      help: "メールソフトは SVG を表示しないため、PNG か JPEG を使います。ない場合、ページのロゴがこの形式であればそれを使います。",
    },
    icon: {
      label: "アイコン",
      help: "ブラウザーのタブと、アプリとして追加したときに表示されます。正方形の SVG、または 192 ピクセル以上の PNG。ない場合は会社名の最初の文字になります。",
    },
    typeface: {
      label: "書体",
      help: "すべてのページで使う WOFF2 ファイル。すべての太さを含むものが最適です。含まれない文字は別の書体で表示されます。",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "銀行振込",
  setting: {
    accessToken: "アクセストークン",
    account: "アカウント",
    apiKey: "API キー",
    apiLoginId: "API ログイン ID",
    apiUser: "API ユーザー",
    bridge: "ネットワークブリッジ",
    clientId: "クライアント ID",
    clientSecret: "クライアントシークレット",
    clientIp: "このサーバーの IP アドレス",
    clone: "複製元の仮想マシン",
    cloudInit: "cloud-init を使う",
    allocations: "追加ポート数",
    backups: "バックアップ数",
    cpuPercent: "CPU（%）",
    databases: "データベース数",
    diskMegabytes: "ディスク（MB）",
    dockerImage: "Docker イメージ",
    eggId: "Egg ID",
    environment: "変数",
    io: "ブロック I/O の重み",
    startup: "起動コマンド",
    swapMegabytes: "スワップ（MB）",
    cores: "CPU コア数",
    currency: "通貨",
    customerId: "顧客 ID",
    dedicatedIp: "専用 IP アドレス",
    diskGigabytes: "ディスク（GB）",
    guest: "ゲストの種類",
    instructions: "お支払いのご案内",
    ip: "IP アドレス",
    image: "イメージ",
    ips: "IPv4 アドレス数",
    keepDns: "DNS ゾーンを残す",
    keepMethods: "更新用にお支払い方法を保存する",
    location: "ロケーション",
    locationId: "ロケーション ID",
    memoryMegabytes: "メモリ（MB）",
    node: "ノード",
    nodeGroup: "ノードグループ ID",
    osId: "OS の ID",
    osTemplate: "OS のテンプレート",
    package: "パッケージ",
    plan: "サービスプラン",
    planId: "プラン ID",
    planName: "プラン名",
    projectId: "プロジェクト ID",
    publishableKey: "公開可能キー",
    serverType: "サーバータイプ",
    reseller: "リセラーアカウント",
    resellerAccounts: "リセラーのアカウント数",
    resellerDiskGigabytes: "リセラーのディスク容量（GB）",
    resellerTrafficGigabytes: "リセラーの転送量（GB）",
    oversell: "オーバーセル",
    resellerId: "リセラー ID",
    sandbox: "テスト環境",
    secret: "シークレット",
    secretKey: "シークレットキー",
    serverId: "サーバー ID",
    start: "作成後に起動する",
    storage: "ストレージ",
    template: "コンテナのテンプレート",
    virtualization: "仮想化方式",
    transactionKey: "トランザクションキー",
    webhookId: "Webhook ID",
    webhookSecret: "Webhook の署名シークレット",
  },
  help: {
    "authorizenet.apiLoginId":
      "Merchant Interface の Account › Settings › API Credentials and Keys で、新しいトランザクションキーと一緒に確認できます。",
    "authorizenet.currency":
      "Authorize.net のアカウントで使える唯一の通貨です。ほかの通貨の請求書は、この支払い方法で換算する場合にだけ支払えます。",
    "authorizenet.keepMethods":
      "保存されたカードと銀行口座は Authorize.net の顧客プロファイルに保管され、更新料金は自動で請求されます。",
    "authorizenet.sandbox": "apitest.authorize.net を使います。別のアカウントが必要です。",
    "banktransfer.instructions":
      "銀行名、支店名、口座名義、口座番号または IBAN など、振込に必要な情報を入力してください。",
    "cpanel.dedicatedIp": "アカウントごとに、サーバーの空いている IP アドレスを割り当てます。",
    "cpanel.keepDns":
      "アカウントを削除しても、そのドメインはサーバーの DNS に残ります。メールを別の場所で運用する場合などに使います。",
    "cpanel.oversell":
      "リセラーは、自身の割り当てを超えるディスク容量と転送量をお客様に提供できます。両方に上限がある場合のみ有効です。",
    "cpanel.package": "WHM でのパッケージ名です。リセラーの接頭辞がある場合は、それも含めます（例：reseller_basic）。",
    "cpanel.reseller": "顧客が自分でアカウントを作成し、管理できるようになります。",
    "einvoicebe.apiKey":
      "e-invoice.be の会社の API settings にあります。サンドボックスの会社のキーでは、すべての書類が Peppol ではなくメールで会社に送られます。",
    "directadmin.ip": "空欄の場合は、サーバーの IP アドレスを使います。",
    "directadmin.reseller":
      "顧客が自分でアカウントを作成し、管理できるようになります。この場合、パッケージにはリセラーパッケージを指定し、IP アドレスは空欄のままにします。",
    "enhance.plan":
      "Enhance でご自身の組織が提供するホスティングプランの名前です。サブスクリプションの制限はすべてプランで決まります。",
    "gocardless.accessToken": "読み取りと書き込みの権限を持つ GoCardless のアクセストークンです。",
    "gocardless.sandbox": "api-sandbox.gocardless.com を使います。別のアカウントが必要です。",
    "gocardless.webhookSecret":
      "GoCardless で上記のアドレスを使って Webhook のエンドポイントを作成し、そのシークレットをコピーしてください。",
    "hestiacp.ip": "空欄の場合は、HestiaCP がアドレスを選びます。",
    "hestiacp.package": "HestiaCP のパッケージの名前です。アカウントの制限はすべてパッケージで決まります。",
    "hetzner.image": "マシンの作成と再インストールに使うイメージです（例：ubuntu-24.04）。",
    "hetzner.location": "マシンを作成する場所です（例：nbg1）。",
    "hetzner.serverType": "例：cpx22。マシンのコア数、メモリー、ディスクはこれで決まります。",
    "hmrc.clientId":
      "HMRC Developer Hub のアプリケーションに、シークレットとともに表示されます。API「Check a UK VAT number」のバージョン 2 が必要です。",
    "hmrc.sandbox": "test-api.service.hmrc.gov.uk を使います。架空の番号しか登録されていません。",
    "interworx.ip": "空欄の場合は、サーバーの IP アドレスを使います。",
    "interworx.package": "NodeWorx にある SiteWorx パッケージの名前です。その制限がアカウントにコピーされます。",
    "mollie.apiKey":
      "Mollie ダッシュボードの Developers › API keys にあります。test_ で始まるテストキーでは、試しの支払いだけが行われます。",
    "mollie.keepMethods":
      "顧客の最初の支払いで Mollie に委任が残り、以後の更新料金はそこから自動で請求されます。このとき Mollie は再び請求できる支払い方法だけを表示し、支払いなしで追加されたカードは 0 円の支払いで確認します。",
    "namecheap.account": "ドメインを登録するアカウントです。API ユーザーのものと同じ場合は空欄にしてください。",
    "namecheap.apiKey": "Namecheap のアカウントの Profile > Tools > API Access にあります。",
    "namecheap.clientIp":
      "このサーバーのグローバル IPv4 アドレスです。API Access のホワイトリストにも登録してください。",
    "namecheap.sandbox": "sandbox.namecheap.com を使います。別のアカウントが必要です。",
    "namesilo.apiKey":
      "NameSilo のアカウントの API Manager で作成します。キーの利用をこのサーバーの IP アドレスに限定してください。",
    "namesilo.sandbox": "ote.namesilo.com を使います。別の API キーが必要です。",
    "paypal.keepMethods":
      "顧客が承認した PayPal アカウントは PayPal に保管され、更新の請求は自動で引き落とされます。PayPal がアプリにお支払い方法の保存を許可している必要があります。",
    "paypal.clientId": "PayPal Developer Dashboard の Apps & Credentials に、シークレットとともに表示されます。",
    "paypal.webhookId":
      "同じアプリで、上のアドレスとイベントを指定して Webhook を作成し、その ID をコピーしてください。",
    "plesk.ip": "空欄の場合は、サーバーの IP アドレスを使います。",
    "plesk.reseller":
      "顧客が自分の顧客を作成し、管理できるようになります。この場合、サービスプランにはリセラープランを指定し、IP アドレスは空欄のままにします。",
    "proxmox.clone": "複製元のテンプレートの ID です。",
    "proxmox.cloudInit":
      "テンプレートに cloud-init ドライブがある場合のみ使えます。ユーザー名とパスワードを設定します。",
    "proxmox.template": "テンプレートのボリュームです（例：local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst）。",
    "pterodactyl.cpuPercent": "1 コアにつき 100 です。0 にすると制限がなくなります。",
    "pterodactyl.diskMegabytes": "0 にすると制限がなくなります。",
    "pterodactyl.environment": 'Egg の変数を JSON オブジェクトで指定します（例：{"SERVER_JARFILE": "server.jar"}）。',
    "pterodactyl.io": "10 から 1000 までです。",
    "pterodactyl.locationId": "Pterodactyl がこのロケーションからノードと空きポートを選びます。",
    "pterodactyl.swapMegabytes": "-1 にすると制限がなくなり、0 にするとスワップを使いません。",
    "resellerclub.apiKey":
      "ResellerClub の管理画面の Settings > API にあります。このサーバーの IP アドレスも許可してください。",
    "resellerclub.customerId": "すべてのドメインの登録先となる、ResellerClub 上の顧客です。",
    "resellerclub.resellerId": "ResellerClub の管理画面のプロフィールに表示されます。",
    "resellerclub.sandbox": "test.httpapi.com を使います。デモアカウントが必要です。",
    "solusvm1.node": "マシンを作成するノードの名前です。ノードグループを使う場合は空欄にします。",
    "solusvm1.nodeGroup": "ノードを指定しない場合、SolusVM がこのグループからノードを選びます。",
    "solusvm1.osTemplate":
      "テンプレートのファイル名を拡張子なしで入力します（例：centos-7-x86_64）。マシンの作成と再インストールに使います。",
    "solusvm1.planName": "SolusVM のプラン名です。マシンのリソースはこのプランから取られます。",
    "solusvm2.osId": "マシンの作成と再インストールに使う OS イメージです。",
    "solusvm2.projectId":
      "wsctl が使うトークンのユーザーのプロジェクトです。すべてのマシンがこのプロジェクトに作成されます。",
    "stripe.keepMethods": "顧客が支払いに使ったカードや銀行口座を Stripe に保存し、以後の更新を自動で決済します。",
    "stripe.publishableKey":
      "シークレットキーの隣にあり、pk_ で始まります。設定すると、顧客はこのサイトのページ上の Stripe のフォームで支払い、金額と国に応じて Stripe が提供する方法を選べます。設定しない場合は Stripe のページで支払います。",
    "stripe.secretKey": "Stripe ダッシュボードの Developers > API keys にあります。sk_ または rk_ で始まります。",
    "stripe.webhookSecret":
      "Stripe ダッシュボードで、上のアドレスとイベントを指定して Webhook エンドポイントを作成し、whsec_ で始まる署名シークレットをコピーしてください。",
    "virtualizor.cores": "空欄の場合は、プランの値を使います。",
    "virtualizor.memoryMegabytes": "空欄の場合は、プランの値を使います。",
    "virtualizor.osId": "マシンの作成と再インストールに使う OS テンプレートです。",
    "virtualizor.planId": "Virtualizor のプランです。商品で設定していない項目は、すべてこのプランから取られます。",
    "virtualizor.serverId": "マシンを作成するサーバーです。マスターは 0 です。",
    "virtualmin.plan":
      "Virtualmin のアカウントプランの名前です。新しいサーバーにはその機能と制限が、変更時には制限だけが適用されます。",
  },
  guest: {
    lxc: "コンテナ（LXC）",
    qemu: "仮想マシン（QEMU）",
    openvz: "OpenVZ",
    xen: "Xen",
    "xen hvm": "Xen HVM",
    kvm: "KVM",
  },
  limit: {
    disk: "ディスク容量（GB）",
    traffic: "月間転送量（GB）",
    domains: "ドメイン",
    subdomains: "サブドメイン",
    parkedDomains: "パークドメイン",
    mailboxes: "メールボックス",
    forwarders: "メール転送",
    mailingLists: "メーリングリスト",
    autoresponders: "自動応答",
    databases: "データベース",
    ftpAccounts: "FTP アカウント",
    anonymousFtp: "匿名 FTP（1 または 0）",
    cgi: "CGI スクリプト（1 または 0）",
    php: "PHP（1 または 0）",
    shell: "シェルアクセス（1 または 0）",
    cron: "cron ジョブ（1 または 0）",
    ssl: "SSL（1 または 0）",
    spamFilter: "スパムフィルター（1 または 0）",
    dnsControl: "DNS レコード（1 または 0）",
    systemInfo: "システム情報（1 または 0）",
  },
  addons: "アドオンプラン",
};
