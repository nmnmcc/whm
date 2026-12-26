import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";
import { templates } from "./templates.ts";

const service = "{{product}}{{#domain}}（{{domain}}）{{/domain}}";
const paidMeanwhile = "行き違いですでにお支払いいただいている場合は、ご容赦ください。";

export const mail: Messages["mail"] = {
  ...templates,
  draft: {
    Welcome: {
      subject: "{{company}} へようこそ",
      body: letter(
        "アカウントをご登録いただき、ありがとうございます。",
        "メールアドレス {{email}} で、こちらからログインできます。\n{{link}}",
      ),
    },
    VerifyEmail: {
      subject: "メールアドレスの確認をお願いします",
      body: letter(
        "24 時間以内に次のリンクを開いて、メールアドレスの確認を完了してください。\n{{link}}",
        "お心当たりがない場合は、このメールを無視してください。",
      ),
    },
    ResetPassword: {
      subject: "パスワードの再設定",
      body: letter(
        "{{company}} のアカウントについて、パスワード再設定の申請を受け付けました。ご本人による申請の場合は、1 時間以内にこちらで新しいパスワードを設定してください。\n{{link}}",
        "お心当たりがない場合は、このメールを無視してください。パスワードは変更されません。",
      ),
    },
    SignInCode: {
      subject: "{{company}} の確認コード",
      body: letter(
        "{{company}} へのログイン、または新しいパスワードの設定に使うコードです。\n{{code}}",
        "有効期限は 10 分で、コードを申請したブラウザーでのみ使えます。ほかの人に教えないでください。{{company}} の担当者がコードをお尋ねすることはありません。",
        "端末：{{device}}\nネットワークアドレス：{{origin}}",
        "コードを申請していない場合は、このメールを無視してください。コードがなければ誰もログインできません。",
      ),
    },
    AccountCode: {
      subject: "{{company}} の確認コード",
      body: letter(
        "{{company}} の新しいアカウントのために、メールアドレスを確認するコードです。\n{{code}}",
        "有効期限は 10 分で、コードを申請したブラウザーでのみ使えます。ほかの人に教えないでください。{{company}} の担当者がコードをお尋ねすることはありません。",
        "端末：{{device}}\nネットワークアドレス：{{origin}}",
        "アカウントを希望されない場合は、このメールを無視してください。コードがなければアカウントは作成されません。",
      ),
    },
    PhoneCode: {
      subject: "{{company}} とのお電話用のコード",
      body: letter(
        "{{company}} に、お客様ご本人と名乗る方からお電話をいただいています。ご本人の場合は、このコードを今お伝えください。\n{{code}}",
        "コードは 10 分以内に 1 回だけ使えます。お電話をされていない場合は、誰に尋ねられてもコードを教えず、当社までお知らせください。",
      ),
    },
    MailCodesOff: {
      subject: "{{company}} ではメールのコードを使えません",
      body: letter(
        "{{company}} で、お客様のメールアドレスにコードが申請されました。メールのコードによるログインはお客様の設定でオフになっているため、コードはお送りしていません。",
        "パスワード、パスキー、または連携しているサービスでログインしてください。いずれも使えない場合は、当社までお問い合わせください。",
        "端末：{{device}}\nネットワークアドレス：{{origin}}",
        "お心当たりがない場合も、お手続きは必要ありません。ログインは行われていません。",
      ),
    },
    SignInServiceOff: {
      subject: "{{company}} での {{signInService}} によるログインの終了",
      body: letter(
        "{{company}} では、{{signInService}} のアカウントによるログインをご利用いただけなくなりました。{{company}} のアカウントはそのままお使いいただけます。",
        "ログインの際にメールアドレス {{email}} を入力してください。コードをメールでお送りします。\n{{link}}",
        "ログイン後、「セキュリティ」でパスワードやパスキーを設定することもできます。",
      ),
    },
    PasswordLocked: {
      subject: "{{company}} で誤ったパスワードが何度も入力されました",
      body: letter(
        "{{company}} で、お客様のメールアドレスに対して誤ったパスワードが何度も入力されました。そのため、{{until}} までは同じ場所からのパスワードを受け付けません。ほかの方法では引き続きログインできます。",
        "端末：{{device}}\nネットワークアドレス：{{origin}}",
        "お心当たりがない場合も、お手続きは必要ありません。ログインは行われていません。",
      ),
    },
    SecondStepLocked: {
      subject: "{{company}} で誤ったコードが何度も入力されました",
      body: letter(
        "{{company}} で、お客様のログインの 1 段階目が通過され、その後 2 段階目で誤ったコードが何度も入力されました。そのため、{{until}} までは同じ場所からのコードを受け付けません。ログインは行われていません。",
        "端末：{{device}}\nネットワークアドレス：{{origin}}",
        "ご本人による操作の場合、お手続きは必要ありません。お心当たりがない場合は、ほかの人がパスワードを知っている可能性があります。新しいパスワードを設定してください。\n{{link}}",
      ),
    },
    SecondStepsEnding: {
      subject: "{{company}} の 2 段階認証は {{until}} に解除されます",
      body: letter(
        "{{company}} でのログインの 2 段階目を紛失したとして、解除の依頼がスタッフに寄せられました。{{until}} に解除されます。その後は、パスワードだけでログインできるようになります。",
        "お心当たりがない場合は、ほかの人がパスワードを知っている可能性があります。こちらで 2 段階認証を維持し、その後パスワードを変更してください。\n{{link}}",
        "それまでに 2 段階認証でログインされた場合も、解除は取り消されます。",
      ),
    },
    Invitation: {
      subject: "{{company}} のアカウントのご案内",
      body: letter(
        "{{company}} にお客様のアカウントが作成されました。ログインにはメールアドレス {{email}} をお使いください。",
        "7 日以内にこちらでパスワードを設定してください。\n{{link}}",
      ),
    },
    AccountInvitation: {
      subject: "{{customer}} 様のアカウントへのご招待",
      body: letter(
        "{{customer}} 様から、{{company}} のアカウントへの招待が届いています。",
        "7 日以内に次のリンクを開いて、招待をお受けください。{{company}} にすでにログインされている場合は、これまでどおりの方法でログインできます。\n{{link}}",
        "お心当たりがない場合は、このメールを無視してください。",
      ),
    },
    InvitationDeclined: {
      subject: "{{invited}} 様が招待を辞退されました",
      body: letter(
        "{{invited}} 様は、{{company}} の {{customer}} 様のアカウントへの招待を辞退されました。",
        "この招待は無効になりました。メンバーの一覧から、新しい招待を送信できます。",
      ),
    },
    InvitationWanted: {
      subject: "{{invited}} 様が新しい招待を希望されています",
      body: letter(
        "{{invited}} 様が {{customer}} 様のアカウントへの招待を承諾しようとされましたが、有効期限が切れていました。",
        "メンバーの一覧から、招待を再送信できます。\n{{link}}",
        "招待を取りやめる場合、必要な操作はありません。",
      ),
    },
    PermissionsRequested: {
      subject: "{{member}} 様が権限を申請されています",
      body: letter(
        "{{member}} 様が、{{customer}} 様のアカウントでの権限の追加を希望されています。",
        "権限：{{permissions}}\n期間：{{time}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "7 日以内に、許可または却下をお選びいただけます。\n{{link}}",
        "何もされない場合、現在のまま変わりません。",
      ),
    },
    PermissionsGranted: {
      subject: "{{customer}} 様のアカウントの権限が追加されました",
      body: letter(
        "{{company}} における {{customer}} 様のアカウントで、次の権限をご利用いただけるようになりました：{{permissions}}。{{#until}}{{until}} に終了します。{{/until}}",
        "こちらから続けられます。\n{{link}}",
      ),
    },
    PermissionsDeclined: {
      subject: "{{customer}} 様のアカウントの権限の申請が却下されました",
      body: letter(
        "{{company}} における {{customer}} 様のアカウントで、次の権限は許可されませんでした：{{permissions}}。",
        "現在の権限に変更はありません。",
      ),
    },
    OwnerChanged: {
      subject: "{{customer}} 様のアカウントの所有者が変わりました",
      body: letter(
        "{{company}} における {{customer}} 様のアカウントの所有者が、{{owner}} 様に変わりました。",
        "これまでの所有者のお支払い方法は削除されました。新しいお支払い方法が追加されるまで自動引き落としは行われませんので、新しい請求書は手動でお支払いください。",
        "お心当たりがない場合は、至急ご連絡ください。",
      ),
    },
    AccountsMerged: {
      subject: "{{company}} の 2 つのアカウントが 1 つになりました",
      body: letter(
        "{{company}} における {{other}} 様のアカウント（{{email}}）は、{{customer}} 様のアカウントに統合されました。サービス・ドメイン・請求書・お問い合わせはそちらにあり、どちらか一方を利用できた方は、すべてを利用できるようになりました。",
        "お心当たりがない場合は、至急ご連絡ください。",
      ),
    },
    AccountsSplit: {
      subject: "{{company}} のアカウントの統合が解除されました",
      body: letter(
        "{{company}} における {{customer}} 様のアカウントと {{other}} 様のアカウント（{{email}}）の統合が解除されました。サービス・ドメイン・請求書・お問い合わせはそれぞれ元のアカウントに戻り、統合前に一方だけを利用できた方は、再びその一方だけを利用できます。",
        "お心当たりがない場合は、至急ご連絡ください。",
      ),
    },
    AccountOffered: {
      subject: "{{customer}} 様のアカウントの譲渡のお申し出",
      body: letter(
        "{{owner}} 様が、{{company}} の {{customer}} 様のアカウントをお客様に譲渡したいと希望されています。",
        "承諾された時点で、アカウントはお客様のものになります。{{until}}まで、こちらで承諾または辞退できます。\n{{link}}",
      ),
    },
    OfferDeclined: {
      subject: "{{invited}} 様がアカウントの譲受を辞退されました",
      body: letter(
        "{{invited}} 様は、{{company}} の {{customer}} 様のアカウントの譲受を辞退されました。",
        "アカウントは引き続きお客様のものです。ほかのメンバーに譲渡を申し出ることができます。",
      ),
    },
    AccountClosed: {
      subject: "{{customer}} 様のアカウントを閉鎖しました",
      body: letter(
        "{{company}} における {{customer}} 様のアカウントを閉鎖しました。今後はどなたもログインできず、料金も発生しません。",
        "お心当たりがない場合は、至急ご連絡ください。アカウントを再開できます。",
      ),
    },
    SignatureWanted: {
      subject: "署名のお願い：{{file}}",
      body: letter(
        "「{{file}}」にご署名のうえ、ご返送ください。",
        given("dueOn", "期限は {{dueOn}} です。"),
        "ファイルのダウンロードと、署名済みファイルのアップロードはこちらから行えます。\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "ログイン用のメールアドレスが変更されました",
      body: letter(
        "{{company}} へのログインに使うメールアドレスが、このアドレスから {{email}} に変更されました。",
        "お心当たりがない場合は、第三者がお客様の名前でログインできるおそれがあります。至急ご連絡ください。",
      ),
    },
    EmailReplaced: {
      subject: "ログイン用のメールアドレスが変更されました",
      body: letter(
        "{{company}} へのログインに使うメールアドレスが、このアドレスから {{email}} に変更されました。",
        "お心当たりがない場合は、{{until}} までにこちらで変更を取り消してください。すべてのデバイスがログアウトされ、新しいパスワードを設定していただきます。\n{{link}}",
      ),
    },
    SignInChanged: {
      subject: "{{company}} のログイン方法が変更されました",
      body: letter(
        "{{change}}",
        "お心当たりがない場合は、第三者がお客様の名前でログインできるおそれがあります。至急、新しいパスワードを設定し、当社までご連絡ください。",
      ),
    },
    NewSignIn: {
      subject: "{{company}} への新しいログイン",
      body: letter(
        "これまで {{company}} で使われたことのないブラウザー、またはすべての場所でログアウトされてからまだ使われていないブラウザーから、お客様の名前でログインがありました。",
        "日時：{{at}}\n端末：{{device}}\nネットワークアドレス：{{origin}}",
        "ご本人によるログインの場合、お手続きは必要ありません。お心当たりがない場合は、至急、新しいパスワードを設定し、ほかのすべての場所でログアウトしてください。\n{{link}}",
      ),
    },
    AddressChanged: {
      subject: "メールアドレスが変更されました",
      body: letter(
        "このメールアドレスをお使いだった {{company}} のアカウントのメールアドレスが、{{email}} に変更されました。今後、以前のアドレスにはお送りしません。",
        "お心当たりがない場合は、第三者がアカウントにアクセスしているおそれがあります。至急ご連絡ください。",
      ),
    },
    OrderConfirmation: {
      subject: "ご注文 {{order}} の確認",
      body: letter(
        "ご注文ありがとうございます。ご注文 {{order}} の内容は次のとおりです。",
        "{{items}}",
        "合計：{{total}}",
        given("link", "請求書はこちらでご確認いただけます。\n{{link}}"),
      ),
    },
    OrderCancelled: {
      subject: "ご注文 {{order}} の取り消し",
      body: letter(
        "ご注文 {{order}} は取り消されました。",
        given("message", "{{message}}"),
        "ご注文はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    InvoiceCreated: {
      subject: "請求書 {{invoice}}",
      body: letter(
        "請求書 {{invoice}} をお送りします。",
        "{{items}}",
        "合計：{{total}}\nお支払い残額：{{balance}}\nお支払い期限：{{dueOn}}",
        "ご確認とお支払いはこちらからお願いします。\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "請求書 {{invoice}} のお支払い期限は {{dueOn}} です",
      body: letter(
        "請求書 {{invoice}} のお支払い期限は {{dueOn}} です。お支払い残額は {{balance}} です。",
        "お支払いはこちらからお願いします。\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "請求書 {{invoice}} のお支払い期限が過ぎています",
      body: letter(
        "請求書 {{invoice}} のお支払い期限（{{dueOn}}）を過ぎておりますが、ご入金を確認できておりません。本メールは {{notice}} 回目のお知らせです。",
        "お支払い残額：{{balance}}\n超過日数：{{daysLate}}",
        given("suspendOn", "それまでにご入金を確認できない場合、{{suspendOn}} にサービスを停止いたします。"),
        "サービスが停止されないよう、お早めにお支払いください。\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "請求書 {{invoice}} のご入金を確認しました",
      body: letter(
        "お支払いいただき、ありがとうございます。請求書 {{invoice}}（{{total}}）のお支払いが完了しました。",
        "請求書はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    PaymentPending: {
      subject: "{{invoice}} のお支払いを処理しています",
      body: letter(
        "{{invoice}} のお支払いを処理しています。ご入金の確認までに数日かかることがあります。",
        "金額：{{balance}}",
        "お手続きは必要ありません。重ねてお支払いにならないようご注意ください。ご入金を確認したとき、またはお支払いが完了しなかったときは、メールでお知らせします。{{awaitedUntil}} まではご入金をお待ちし、お支払いのお知らせはお送りしません。",
        "状況はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "決済に失敗しました：{{invoice}}",
      body: letter(
        "{{invoice}} のお支払いを完了できませんでした。",
        "お支払い残額：{{balance}}\nお支払い期限：{{dueOn}}",
        "お支払い方法をご確認いただくか、こちらからお支払いください。\n{{link}}",
      ),
    },
    ChargeAhead: {
      subject: "{{day}} に {{invoice}} の {{balance}} を決済します",
      body: letter(
        "{{day}} に {{invoice}} を自動で決済します。",
        "金額：{{balance}}\nお支払い方法：{{description}}",
        "別の方法でのお支払いをご希望の場合は、それまでにこちらからお手続きください。\n{{link}}",
      ),
    },
    ChargeImpossible: {
      subject: "{{invoice}} の自動決済に使えるお支払い方法がありません",
      body: letter(
        "{{invoice}} を自動で決済しようとしましたが、そのためのお支払い方法が保存されていません。",
        "お支払い残額：{{balance}}\nお支払い期限：{{dueOn}}",
        "こちらからお支払いください。次回のためにお支払い方法を保存することもできます。\n{{link}}",
      ),
    },
    PayMethodEnding: {
      subject: "カード {{description}} の有効期限が今月で切れます",
      body: letter(
        "カード {{description}} の有効期限は {{validUntil}} です。それ以降は、このカードで更新料金を決済できません。",
        "カード会社から新しいカードが届いている場合は、こちらで追加するか、新しい有効期限を入力してください。\n{{link}}",
      ),
    },
    PaymentReminder: {
      subject: "お支払いのお願い：{{invoice}}",
      body: letter(
        "次の請求書に未払いの金額がございます：{{invoice}}",
        details(["お支払い残額：", "balance"], ["お支払い期限：", "dueOn"], ["超過日数：", "daysLate"]),
        given(
          "awaitedUntil",
          "お約束のとおり、{{awaitedUntil}} までお支払いをお待ちします。それまではサービスを停止せず、お支払いのお知らせもお送りしません。",
        ),
        given("link", "お支払いはこちらからお願いします。\n{{link}}"),
        paidMeanwhile,
      ),
    },
    PaymentRequested: {
      subject: "まとめてのお支払いのご案内：{{invoice}}",
      body: letter(
        "次の請求書を 1 回でまとめてお支払いいただけます：{{invoice}}",
        "お支払い合計：{{balance}}\n最初のお支払い期限：{{dueOn}}",
        "お支払いはこちらからお願いします。\n{{link}}",
      ),
    },
    PaymentShared: {
      subject: "{{customer}} の請求書のお支払い：{{invoice}}",
      body: letter(
        "{{customer}} から、次の請求書のお支払いの依頼がありました：{{invoice}}",
        given("message", "{{message}}"),
        "お支払い金額：{{balance}}\nお支払い期限：{{dueOn}}",
        "{{validUntil}}まで、アカウントなしでこちらからお支払いいただけます。\n{{link}}",
      ),
    },
    SharedPaid: {
      subject: "{{invoice}} のご入金を確認しました",
      body: letter(
        "お支払いいただき、ありがとうございます。{{customer}} の {{invoice}}（{{total}}）のお支払いが完了しました。",
      ),
    },
    PaymentRefunded: {
      subject: "請求書 {{invoice}} の返金のお知らせ",
      body: letter(
        "請求書 {{invoice}} のお支払いのうち {{amount}} を返金いたしました。お手元に届くまで数日かかる場合があります。",
        "請求書はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    PaymentCredited: {
      subject: "請求書 {{invoice}} から残高への振替のお知らせ",
      body: letter(
        "請求書 {{invoice}} のお支払いのうち {{amount}} をアカウントの残高に加えました。ほかの請求書のお支払いにご利用いただけます。",
        "請求書はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    PaymentRecorded: {
      subject: "ご入金を確認しました：{{amount}}{{#invoice}}（請求書 {{invoice}}）{{/invoice}}",
      body: letter(
        "お支払いいただき、ありがとうございます。{{amount}} のご入金を確認しました。",
        "日付：{{day}}\n取引番号：{{reference}}{{#invoice}}\n請求書：{{invoice}}{{/invoice}}{{#credit}}\n現在の残高：{{credit}}{{/credit}}",
        "この月のお取引はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    PayoutRecorded: {
      subject: "お支払いのお知らせ：{{amount}}",
      body: letter(
        "{{amount}} をお支払いしました。",
        "日付：{{day}}\n取引番号：{{reference}}{{#credit}}\n現在の残高：{{credit}}{{/credit}}",
        "この月のお取引はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    CreditChanged: {
      subject: "残高変更のお知らせ：{{amount}}",
      body: letter(
        "お客様のアカウントの残高を変更しました。",
        "変更額：{{amount}}\n理由：{{reason}}\n現在の残高：{{credit}}",
        "残高の履歴はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    CreditNoteIssued: {
      subject: "返還請求書 {{note}}（請求書 {{invoice}}）",
      body: letter(
        "請求書 {{invoice}} を訂正する返還請求書 {{note}}（{{total}}）をお送りします。",
        "理由：{{reason}}",
        "請求書はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    DebitNoteIssued: {
      subject: "追加請求書 {{note}}（請求書 {{invoice}}）",
      body: letter(
        "請求書 {{invoice}} に加える追加請求書 {{note}}（{{total}}）をお送りします。",
        "理由：{{reason}}",
        "お支払い残額：{{balance}}\nお支払い期限：{{dueOn}}",
        "ご確認とお支払いはこちらからお願いします。\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `サービスのご利用を開始できます：${service}`,
      body: letter(
        `${service} の準備が整いました。`,
        details(
          ["サーバー：", "server"],
          ["IP アドレス：", "ip"],
          ["ネームサーバー：", "nameservers"],
          ["ユーザー名：", "username"],
          ["パスワード：", "password"],
        ),
        "サービスの管理はこちらから行えます。\n{{link}}",
      ),
    },
    ServicePassword: {
      subject: `新しいパスワード：${service}`,
      body: letter(
        `${service} のパスワードを変更しました。`,
        "新しいパスワードは、次のリンクで {{until}} まで 1 回だけ表示できます。\n{{link}}",
      ),
    },
    MailboxSettings: {
      subject: "メールボックス：{{mailbox}}",
      body: letter(
        "メールボックス {{mailbox}} を作成しました。メールソフトには次の設定が必要です。",
        details(["ユーザー名：", "mailbox"], ["サーバー：", "server"]),
        "受信：IMAP、ポート 993、SSL/TLS\n送信：SMTP、ポート 465、SSL/TLS",
        "パスワードは、メールボックスを作成した方にご確認ください。",
      ),
    },
    ServiceSuspended: {
      subject: `サービスを停止しました：${service}`,
      body: letter(
        `${service} を停止しました。`,
        "理由：{{reason}}",
        given("resumesOn", "{{resumesOn}} に再開します。"),
        "詳細はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `サービスを再開しました：${service}`,
      body: letter(`${service} を再開しました。`, "サービスの管理はこちらから行えます。\n{{link}}"),
    },
    ServiceChanged: {
      subject: `サービスを変更しました：${service}`,
      body: letter(
        `サービスの変更が完了しました。現在のサービスは ${service} です。{{#price}}料金は {{price}}（{{cycle}}）です。{{/price}}`,
        "サービスの管理はこちらから行えます。\n{{link}}",
      ),
    },
    PricesChanged: {
      subject: "{{day}} からの新しい料金",
      body: letter(
        "{{day}} から、ご利用中の料金が次のとおり変わります。",
        "{{items}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "新しい料金は、この日以降の最初の更新から適用されます。お支払い済みの分は変わりません。",
        "ご利用中のサービスとドメインはこちらでご確認いただけます。\n{{link}}",
      ),
    },
    UsageWarning: {
      subject: `無料分の {{share}} を使用しました：${service}`,
      body: letter(
        `${service} は、1 か月の無料分の {{share}} を使用しました。`,
        "{{metric}}：{{used}}\n無料分：{{included}}",
        "無料分を超えた使用量には、プランの単価で料金がかかります。月末の後の請求書でご請求いたします。",
        "使用量の確認と上限の設定は、こちらから行えます。\n{{link}}",
      ),
    },
    UsageLimitReached: {
      subject: `使用料金が上限に達しました：${service}`,
      body: letter(
        `${service} の今月の使用料金が、設定された上限に達しました。`,
        "現在の料金：{{amount}}\n上限：{{limit}}",
        "サービスは継続し、今後の使用量にも料金がかかります。上限の変更や、上限に達したときにサービスを停止する設定は、こちらから行えます。\n{{link}}",
      ),
    },
    CancellationReceived: {
      subject: `解約を受け付けました：${service}`,
      body: letter(
        `${service} の解約を受け付けました。{{#endsOn}}サービスは{{endsOn}}までご利用いただけます。その後、すべてのデータとともに削除されます。{{/endsOn}}{{^endsOn}}サービスはすべてのデータとともに直ちに削除されます。{{/endsOn}}`,
        "お心当たりのない場合は、すぐにお問い合わせください。\n{{link}}",
      ),
    },
    ServiceEnding: {
      subject: `サービスの終了予定：${service}`,
      body: letter(
        `${service} は{{endsOn}}までご利用いただけます。その後、すべてのデータとともに削除されます。`,
        given("reason", "理由：{{reason}}"),
        "必要なデータは、それまでに保存してください。ご不明な点は、こちらからお問い合わせください。\n{{link}}",
      ),
    },
    LastDayAhead: {
      subject: `{{endsOn}}に終了します：${service}`,
      body: letter(
        `${service} は{{endsOn}}までご利用いただけます。その後、すべてのデータとともに削除されます。`,
        given("change", "継続してご利用になる場合は、それまでにプランを変更してください。\n{{change}}"),
        "必要なデータは、それまでに保存してください。サービスはこちらです。\n{{link}}",
      ),
    },
    ServiceEnded: {
      subject: `サービスが終了しました：${service}`,
      body: letter(
        `${service} は終了しました。今後のご請求はありません。`,
        "再度ご利用になりたい場合やご不明な点がある場合は、お問い合わせください。",
      ),
    },
    HoldingsGiven: {
      subject: "別のお客様への移管：{{holdings}}",
      body: letter(
        "以下を別のお客様のアカウントへ移管しました。\n{{holdings}}",
        "今後のご請求はありません。これまでの請求書は、引き続きお客様のアカウントでご確認いただけます。",
        "お心当たりがない場合は、お問い合わせください。",
      ),
    },
    HoldingsTaken: {
      subject: "お客様のアカウントへの移管：{{holdings}}",
      body: letter(
        "以下をお客様のアカウントへ移管しました。\n{{holdings}}",
        "今後のご請求はお客様宛てとなります。詳しくはこちらからご確認いただけます。\n{{link}}",
      ),
    },
    DomainRegistered: {
      subject: "ドメイン {{domain}} の登録が完了しました",
      body: letter(
        "ドメイン {{domain}} の登録が完了しました。{{#expiresOn}}有効期限は {{expiresOn}} です。{{/expiresOn}}",
        "ドメインの管理はこちらから行えます。\n{{link}}",
      ),
    },
    TransferCodeMissing: {
      subject: "ドメイン {{domain}} の移管に認証コードが必要です",
      body: letter(
        "ドメイン {{domain}} の当社への移管は、認証コードをいただき次第、開始できます。認証コードは現在のレジストラから取得できます。Auth コードや EPP コードと呼ばれることもあります。現在のレジストラでドメインのロックを解除しておく必要があります。",
        "認証コードはこちらで入力できます。\n{{link}}",
      ),
    },
    DomainTransferBegun: {
      subject: "ドメイン {{domain}} の移管を開始しました",
      body: letter(
        "ドメイン {{domain}} の当社への移管を申請しました。完了まで数日かかることがあります。現在のレジストラから、承認を求めるメールが届く場合があります。",
        "完了しましたら、あらためてお知らせします。状況はこちらでご確認いただけます。\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "ドメイン {{domain}} の移管が完了しました",
      body: letter(
        "ドメイン {{domain}} の当社への移管が完了しました。{{#expiresOn}}有効期限は {{expiresOn}} です。{{/expiresOn}}",
        "ドメインの管理はこちらから行えます。\n{{link}}",
      ),
    },
    DomainTransferFailed: {
      subject: "ドメイン {{domain}} の移管に失敗しました",
      body: letter(
        "ドメイン {{domain}} を当社へ移管できませんでした。{{#reason}}レジストラから次の理由が示されています。\n{{reason}}{{/reason}}",
        "現在のレジストラでドメインがロックされたままになっているか、認証コードの有効期限が切れていることがよくあります。解決しましたら、新しい認証コードで移管をあらためて開始できます。",
        "こちらから操作できます。\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "ドメイン {{domain}} を更新しました",
      body: letter(
        "ドメイン {{domain}} を更新しました。{{#expiresOn}}新しい有効期限は {{expiresOn}} です。{{/expiresOn}}",
        "ドメインの管理はこちらから行えます。\n{{link}}",
      ),
    },
    DomainFree: {
      subject: "ドメイン {{domain}} を登録できます",
      body: letter(
        "通知のご依頼時に使用されていたドメイン {{domain}} が、登録できるようになりました。先に注文された方が登録できます。",
        "登録はこちらからお手続きいただけます。\n{{link}}",
        "このドメインについてのお知らせは今回限りです。ほかの方が先に登録した場合は、もう一度通知を設定できます。",
      ),
    },
    DomainExpiring: {
      subject: "ドメイン {{domain}} の有効期限は {{expiresOn}} です",
      body: letter(
        "ドメイン {{domain}} の有効期限は {{expiresOn}} です。",
        "{{renewal}}",
        given("link", "ドメインの管理はこちらから行えます。\n{{link}}"),
      ),
    },
    DomainExpired: {
      subject: "ドメイン {{domain}} の有効期限が切れました",
      body: letter(
        "ドメイン {{domain}} は {{expiresOn}} に有効期限を迎えました。このドメインを使うウェブサイトやメールアドレスは、利用できなくなっている可能性があります。",
        "{{renewableUntil}} までは更新できます。それを過ぎるとドメインが失われ、ほかの人が登録できるようになることがあります。",
        "{{renewal}}",
        given("link", "ドメインの管理はこちらから行えます。\n{{link}}"),
      ),
    },
    DomainEnded: {
      subject: "ドメイン {{domain}} は更新できなくなりました",
      body: letter(
        "ドメイン {{domain}} は {{expiresOn}} に有効期限を迎え、期間内に更新されませんでした。当社で更新することはできなくなりました。",
        "レジストリがドメインを解放すると、誰でも登録できるようになります。",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter(
        "お問い合わせ {{ticket}} を受け付けました。順次ご返信しますので、しばらくお待ちください。",
        given("link", "対応状況はこちらでご確認いただけます。\n{{link}}"),
      ),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter(
        "お問い合わせ {{ticket}} に返信がありました。",
        "{{message}}",
        given("link", "ご返信はこちらからお願いします。\n{{link}}"),
      ),
    },
    TicketFee: {
      subject: "{{subject}}",
      body: letter(
        "お問い合わせ {{ticket}} について、ご承諾いただけましたら次の作業を承ります。",
        "{{description}}\n上限：{{total}}\n有効期限：{{validUntil}}",
        given("link", "承諾または辞退はこちらからお願いいたします：\n{{link}}"),
      ),
    },
    TicketLink: {
      subject: "{{subject}}",
      body: letter(
        "お問い合わせ {{ticket}} の新しいリンクをお送りします。{{validUntil}}まで有効です。以前のリンクはご利用いただけなくなりました。",
        given("link", "{{link}}"),
      ),
    },
    TicketClosed: {
      subject: "{{subject}}",
      body: letter(
        "しばらくご返信がなかったため、お問い合わせ {{ticket}} を終了しました。まだ解決していないことがございましたら、このメールにご返信ください。お問い合わせを再開いたします。",
        given("link", "これまでのやり取りはこちらでご覧いただけます。\n{{link}}"),
        given("opinion", "サポートはいかがでしたか？こちらからお聞かせください。\n{{opinion}}"),
      ),
    },
    TicketOpinion: {
      subject: "サポートはいかがでしたか？{{subject}}",
      body: letter(
        "お問い合わせ {{ticket}} を終了しました。サポートはいかがでしたか？",
        given("link", "1 分ほどでお答えいただけます。\n{{link}}"),
      ),
    },
    MailRefused: {
      subject: "メールは受け付けられませんでした",
      body: letter(
        "お送りいただいたメール{{#subject}}「{{subject}}」{{/subject}}は受け付けられず、担当者には届いていません。",
        "{{reason}}",
      ),
    },
    IssueTold: {
      subject: "{{status}}：{{subject}}",
      body: letter(
        "「{{subject}}」についてお知らせします。現在の状況：{{status}}",
        "{{message}}",
        given("until", "終了予定：{{until}}"),
        given("link", "これまでの経過はこちらでご確認いただけます。\n{{link}}"),
      ),
    },
    WorkAhead: {
      subject: "メンテナンスのお知らせ：{{subject}}",
      body: letter(
        "ネットワークの作業を次の日時に行います。",
        "開始：{{at}}{{#until}}\n終了予定：{{until}}{{/until}}",
        "{{message}}",
        given("link", "詳細はこちらでご確認いただけます。\n{{link}}"),
      ),
    },
    IssueSummary: {
      subject: "障害の総括：{{subject}}",
      body: letter(
        "障害は解消しました。原因と今後の対策をお知らせします。",
        "{{message}}",
        given("link", "対策とこれまでの経過はこちらでご確認いただけます。\n{{link}}"),
      ),
    },
    StockWaitInvited: {
      subject: "ご確認ください：{{product}} の入荷通知",
      body: letter(
        "{{product}} が入荷したらこのアドレスにお知らせするよう、お申し込みがありました。お客様ご本人の場合は、{{validUntil}} までに次のリンクを開いてください。\n{{link}}",
        "お心当たりがない場合は、このメッセージを無視してください。今後お送りすることはありません。",
      ),
    },
    StockArrived: {
      subject: "{{product}} が入荷しました",
      body: letter(
        "{{product}} が入荷しました。{{until}} まで、お客様のために取り置いています。",
        "ご注文はこちらからお手続きいただけます。\n{{link}}",
        "期限を過ぎると、次にお待ちの方にご案内します。",
      ),
    },
    FollowerInvited: {
      subject: "ご確認ください：{{company}} のネットワーク状況のお知らせ",
      body: letter(
        "このアドレスにネットワークのお知らせを送るよう、お申し込みがありました。お客様ご本人の場合は、{{validUntil}} までに次のリンクを開いてください。\n{{link}}",
        "お心当たりがない場合は、このメッセージを無視してください。今後お送りすることはありません。",
      ),
    },
    QuoteDelivered: {
      subject: "見積書 {{quote}}：{{subject}}",
      body: letter(
        "「{{subject}}」の見積書をご用意しました。",
        "{{items}}",
        "合計：{{total}}\n有効期限：{{validUntil}}",
        given("link", "ご確認とご承諾はこちらからお願いします。\n{{link}}"),
      ),
    },
    QuoteShared: {
      subject: "{{customer}} の見積書 {{quote}}：{{subject}}",
      body: letter(
        "{{customer}} のご注文内容について、ご判断をお願いします：{{subject}}",
        given("message", "{{message}}"),
        "{{items}}",
        "合計：{{total}}\n有効期限：{{validUntil}}",
        given("link", "ご確認とご承諾はこちらからお願いします。\n{{link}}"),
      ),
    },
    QuoteEnding: {
      subject: "見積書 {{quote}} の有効期限は {{validUntil}} です：{{subject}}",
      body: letter(
        "「{{subject}}」の見積書は、まもなく有効期限を迎えます。",
        "{{items}}",
        "合計：{{total}}\n有効期限：{{validUntil}}",
        given("link", "ご確認とご承諾はこちらからお願いします。\n{{link}}"),
      ),
    },
    QuoteAccepted: {
      subject: "見積書 {{quote}} のご承諾：{{subject}}",
      body: letter(
        "見積書 {{quote}}「{{subject}}」をご承諾いただき、ありがとうございます。内容は次のとおりです。",
        "{{items}}",
        `合計：{{total}}\n${details(["前払い金：", "deposit"], ["残金：", "rest"])}`,
        "{{#deposit}}今後の流れ：お支払い期限は、前払い金が {{dueOn}}、残金が {{restOn}} です。それぞれの請求書を別のメールでお送りします。{{/deposit}}{{^deposit}}今後の流れ：請求書を別のメールでお送りします。お支払い期限は {{dueOn}} です。{{/deposit}}",
        "請求書のご確認とお支払いはこちらからお願いします。\n{{link}}",
      ),
    },
    QuoteMessage: {
      subject: "見積書 {{quote}}：{{actor}} からの回答",
      body: letter(
        "見積書「{{subject}}」について、{{actor}} からメッセージが届いています。",
        "{{message}}",
        "見積書の確認と返信はこちらから行えます。\n{{link}}",
      ),
    },
    ProjectMessage: {
      subject: "{{project}}：{{actor}} からのメッセージ",
      body: letter(
        "プロジェクト「{{project}}」について、{{actor}} からメッセージが届いています。",
        "{{message}}",
        "プロジェクトの確認と返信はこちらから行えます。\n{{link}}",
      ),
    },
    TaskWaiting: {
      subject: "{{project}}（確認のお願い：{{task}}）",
      body: letter(
        "プロジェクト「{{project}}」で、次のタスクがお客様の確認をお待ちしています：{{task}}",
        given("dueOn", "期限は {{dueOn}} です。"),
        "確認または差し戻しはこちらから行えます。\n{{link}}",
      ),
    },
    TaskAnswered: {
      subject: "{{project}}（{{event}}：{{task}}）",
      body: letter(
        "プロジェクト「{{project}}」のタスク「{{task}}」への回答をお知らせします。",
        "回答：{{event}}",
        given("details", "{{details}}"),
        given("message", "備考：{{message}}"),
        "プロジェクトはこちらからご確認いただけます。\n{{link}}",
      ),
    },
    CommissionPaid: {
      subject: "アフィリエイト報酬：{{amount}}",
      body: letter(
        "アフィリエイト報酬 {{amount}} をアカウント残高に加算しました。ご紹介いただき、ありがとうございます。",
      ),
    },
    PayoutRequested: {
      subject: "{{amount}} のお支払いの申請を受け付けました",
      body: letter(
        "{{amount}} のお支払いの申請を受け付けました。{{holder}} 名義、末尾 {{ending}} の銀行口座へ送金し、手続きが済みましたらご連絡いたします。",
        "お心当たりがない場合は、至急ご連絡ください。",
      ),
    },
    PayoutSent: {
      subject: "{{amount}} を送金しました",
      body: letter(
        "{{holder}} 名義、末尾 {{ending}} の銀行口座へ {{amount}} を送金しました。",
        "振込時の記載事項：{{reference}}",
      ),
    },
    PayoutDeclined: {
      subject: "{{amount}} のお支払いについて",
      body: letter(
        "申請いただいた {{amount}} のお支払いは、承ることができませんでした。",
        "理由：{{reason}}",
        "この金額は、アカウントで再びご利用いただけます。",
      ),
    },
    AffiliateMonthly: {
      subject: "アフィリエイト月次報告：{{period}}",
      body: letter(
        "{{period}} のアフィリエイトの実績をお知らせします。",
        "注文されたサービス：{{referred}}\n発生した報酬：{{earned}}\n支払われた報酬：{{paidOut}}",
        "現在の報酬の状況は次のとおりです。",
        "支払い可能な報酬：{{payable}}\n確定前の報酬：{{maturing}}",
        "詳しくはこちらでご確認いただけます。\n{{link}}",
      ),
    },
    Statement: {
      subject: "取引明細書：{{period}}",
      body: letter(
        "{{period}} の取引明細書を添付いたします。",
        "期末差引残高：{{closing}}",
        given("link", "こちらからもご確認いただけます：\n{{link}}"),
      ),
    },
    TaxIdUnknown: {
      subject: "VAT 番号を確認できませんでした",
      body: letter(
        "アカウントにご登録の VAT 番号 {{taxId}} は、税務当局に登録がないとの回答でした。",
        "番号が確認されるまでは、番号をお持ちでない場合と同じく税金を請求いたします。",
        "こちらで番号をご確認ください。\n{{link}}",
      ),
    },
    StaffNewOrder: {
      subject: "新規注文 {{order}}",
      body: paragraphs("{{customer}} 様からの注文 {{order}}", "{{items}}", "合計：{{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} 様がお問い合わせ {{ticket}} に投稿しました。", "{{message}}", "{{link}}"),
    },
    StaffHeldMail: {
      subject: "{{subject}}",
      body: paragraphs(
        "{{customer}} からお問い合わせ {{ticket}} 宛てにメールが届きましたが、このお問い合わせの関係者ではありません。スタッフが追加するまで、メッセージはスタッフだけに表示されます。",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAssignment: {
      subject: "{{subject}}",
      body: paragraphs(
        "お問い合わせ {{ticket}} の担当になりました。{{customer}} 様からの最新のメッセージは次のとおりです。",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffProfileChanged: {
      subject: "{{customer}} 様が登録情報を変更しました",
      body: paragraphs(
        "{{customer}} 様がアカウントの登録情報を変更しました。",
        "{{changes}}",
        "顧客のページはこちらです。\n{{link}}",
      ),
    },
    StaffFileReceived: {
      subject: "{{customer}} 様からのファイル：{{file}}",
      body: paragraphs(
        "{{customer}} 様がファイル「{{file}}」をアップロードしました。",
        "顧客のファイルはこちらです。\n{{link}}",
      ),
    },
    StaffDomains: {
      subject: "レジストラとの差異",
      body: paragraphs("次のドメインについて、記録と異なる情報がレジストラにあります。", "{{items}}", "{{link}}"),
    },
    StaffKeyEnding: {
      subject: "API キー「{{description}}」の有効期限は {{until}} です",
      body: paragraphs(
        "末尾が {{ending}} の API キー「{{description}}」は {{until}} まで有効です。それ以降、このキーを使うプログラムは拒否されます。",
        given("at", "最終使用：{{at}}"),
        "交換後の新しいキーには同じ権限があります。これまでのキーも数日間は有効なので、その間に新しいキーを設定できます。\n{{link}}",
      ),
    },
    StaffTicketRule: {
      subject: "未対応のお問い合わせ：{{subject}}（{{rule}}）",
      body: paragraphs(
        "お問い合わせ {{ticket}} が対応されないまま残っています（ルール「{{rule}}」）。{{customer}} 様からの最新のメッセージは次のとおりです。",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffReplyDue: {
      subject: "回答期限 {{dueBy}}：{{subject}}",
      body: paragraphs(
        "お問い合わせ {{ticket}} の回答期限は {{dueBy}} です。回答をお待ちいただいている {{customer}} 様からのメッセージは次のとおりです。",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAnswerUnsent: {
      subject: "未送信の回答：{{subject}}",
      body: paragraphs(
        "{{customer}} 様からのお問い合わせ {{ticket}} への回答は送信されませんでした。下書きとして残っています。",
        "理由：{{reason}}",
        "お問い合わせの最新のメッセージは次のとおりです。",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffTicketNews: {
      subject: "更新：{{subject}}",
      body: paragraphs(
        "ウォッチ中のお問い合わせ {{ticket}} に {{actor}} による更新がありました。",
        "{{event}}",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffMention: {
      subject: "{{actor}} からの指名：{{subject}}",
      body: paragraphs(
        "お問い合わせ {{ticket}} のメモで {{actor}} があなたを指名しました。",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffProjectNews: {
      subject: "更新：{{project}}",
      body: paragraphs(
        "ウォッチ中のプロジェクト「{{project}}」に {{actor}} による更新がありました。",
        "{{event}}",
        "{{link}}",
      ),
    },
    StaffProjectMention: {
      subject: "{{actor}} からの指名：{{project}}",
      body: paragraphs(
        "プロジェクト「{{project}}」のメッセージで {{actor}} があなたを指名しました。",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffCancellation: {
      subject: "解約の申請：{{product}}{{#domain}}（{{domain}}）{{/domain}}",
      body: paragraphs(
        "{{customer}} 様から次のサービスの解約申請がありました：{{product}}{{#domain}}（{{domain}}）{{/domain}}",
        "終了時期：{{endsOn}}",
        given("reason", "理由：{{reason}}"),
        "{{link}}",
      ),
    },
    StaffQuoteAnswered: {
      subject: "見積書 {{quote}}（{{event}}）",
      body: paragraphs(
        "{{customer}} 様から次の見積書に回答がありました：{{subject}}",
        "見積書：{{quote}}\n回答：{{event}}\n合計：{{total}}",
        "{{link}}",
      ),
    },
    StaffQuoteMessage: {
      subject: "見積書 {{quote}}（{{#event}}{{event}}{{/event}}{{^event}}{{customer}} 様からのメッセージ{{/event}}）",
      body: paragraphs(
        "{{customer}} 様からこの見積書についてメッセージがありました：{{subject}}",
        given("event", "{{event}}"),
        given("details", "{{details}}"),
        given("message", "{{message}}"),
        "{{link}}",
      ),
    },
    StaffTodo: {
      subject: "タスク：{{todo}}",
      body: paragraphs(
        "次の作業をお願いします：{{todo}}",
        given("dueOn", "期限：{{dueOn}}"),
        given("details", "{{details}}"),
        "{{link}}",
      ),
    },
    StaffView: {
      subject: "{{view}}：新着 {{count}} 件",
      body: paragraphs("ビュー「{{view}}」の新着：{{count}} 件", given("details", "{{details}}"), "{{link}}"),
    },
    StaffReports: {
      subject: "レポート：{{period}}",
      body: "期間：{{period}}\n\n{{#reports}}{{report}}\n{{details}}{{#reason}}\n{{reason}}{{/reason}}{{#link}}\n{{link}}{{/link}}\n\n{{/reports}}",
    },
    StaffSummary: {
      subject: "{{day}}の日次処理{{#failures}}（失敗：{{failures}}）{{/failures}}",
      body: paragraphs(
        "{{day}}に次の処理を行いました。",
        "{{details}}",
        given("failures", "失敗：{{failures}}"),
        given("heldBack", "承認待ち：\n{{heldBack}}"),
        "詳細はこちらをご覧ください。\n{{link}}",
      ),
    },
    StaffNoteMention: {
      subject: "{{actor}} からの指名：{{customer}}",
      body: paragraphs("顧客「{{customer}}」のメモで {{actor}} があなたを指名しました。", "{{message}}", "{{link}}"),
    },
    StaffDigest: {
      subject: "{{day}} の通知のまとめ",
      body: "前回のまとめ以降の通知：\n\n{{#entries}}{{at}} – {{subject}}\n{{link}}\n\n{{/entries}}",
    },
    StaffFailure: {
      subject: "失敗：{{task}}{{#subject}}（{{subject}}）{{/subject}}",
      body: paragraphs(
        "次の処理に失敗しました：{{task}}{{#subject}}（{{subject}}）{{/subject}}",
        "理由：{{reason}}",
        "再実行または破棄はこちらから行えます。\n{{link}}",
      ),
    },
    StaffDispute: {
      subject: "異議申し立て：{{customer}} の {{amount}}",
      body: paragraphs(
        "{{customer}} が {{provider}} での支払い {{payment}} のうち {{amount}} に異議を申し立てました。理由：{{reason}}",
        "{{#dueBy}}{{dueBy}} まで回答できます。{{/dueBy}}{{^dueBy}}現時点で回答は不要です。{{/dueBy}}",
        "異議申し立てはこちらです。\n{{link}}",
      ),
    },
    StaffDisputeDecided: {
      subject: "異議申し立ての結果：{{customer}} の {{amount}}",
      body: paragraphs(
        "{{provider}} での支払い {{payment}} のうち {{amount}} に対する {{customer}} の異議申し立ての結果が出ました。",
        "{{event}}",
        "異議申し立てはこちらです。\n{{link}}",
      ),
    },
    StaffRefundFailed: {
      subject: "返金の失敗：{{customer}}",
      body: paragraphs(
        "{{customer}} への返金が届きませんでした。{{event}}",
        "記帳済みの内容は、対応されるまでそのまま残ります。支払いはこちらです。\n{{link}}",
      ),
    },
    StaffDelivery: {
      subject: "{{customer}} の電子請求書：{{event}}",
      body: paragraphs(
        "{{event}}",
        "顧客：{{customer}}",
        given("reason", "アクセスポイントからの回答：{{reason}}"),
        "請求書はこちらです。\n{{link}}",
      ),
    },
    StaffServer: {
      subject: "{{event}}",
      body: paragraphs(
        "{{event}}",
        "wsctl は、稼働しているマシンからサーバーへの接続を 1 分ごとに試みています。最新の結果はこちらです。\n{{link}}",
      ),
    },
    StaffMailReturned: {
      subject: "{{email}} 宛のメールが届きませんでした",
      body: paragraphs(
        "{{email}} 宛のメールを配信できませんでした。",
        given("customer", "顧客：{{customer}}"),
        "メールサーバーからの回答：{{reason}}",
        "このアドレスに送ったメールは、誰にも読まれていない可能性があります。同じアドレスからほかのメールが返送されても、1 か月間はお知らせしません。メールはこちらです。\n{{link}}",
      ),
    },
    StaffCampaignHalted: {
      subject: "キャンペーンの停止：{{event}}",
      body: paragraphs(
        "キャンペーン「{{event}}」の配信が止まっています。",
        "理由：{{reason}}",
        "問題を解決したら、こちらから開始または再開できます。\n{{link}}",
      ),
    },
    StaffVisitorBlocked: {
      subject: "{{email}} でのログイン失敗が続いています",
      body: paragraphs(
        "ネットワーク {{network}} から、スタッフとしてのログインの失敗が続きました。最後に試されたアドレスは {{email}} です。",
        "{{until}} まで、このネットワークからは誰もパスワードでログインできません。",
        "ご自身や同僚によるものでない場合は、同じネットワークからのほかのアクセスを確認し、必要に応じてブロックの期間を延ばしてください。\n{{link}}",
      ),
    },
    StaffEvent: {
      subject: "お知らせ：{{event}}",
      body: paragraphs("{{event}}", "{{details}}", given("link", "詳しくはこちらをご覧ください。\n{{link}}")),
    },
  },
  action: {
    accept_invitation: "招待を承認",
    see_members: "メンバーを開く",
    see_accounts: "アカウント一覧を開く",
    answer: "返信する",
    check_details: "登録情報を確認",
    choose_password: "パスワードを設定",
    keep_second_step: "2 段階認証を維持",
    take_back: "変更を取り消す",
    see_password: "パスワードを表示",
    confirm_address: "メールアドレスを確認",
    open: "開く",
    pay: "支払う",
    rate: "対応を評価",
    see_account: "アカウントを開く",
    see_issue: "詳細を見る",
    see_blocks: "ブロックしたネットワークを表示",
    see_commissions: "報酬を表示",
    see_customer: "顧客を開く",
    see_day: "日次処理を表示",
    replace_key: "キーを交換",
    see_differences: "相違を表示",
    see_dispute: "異議申し立てを開く",
    see_domain: "ドメインを表示",
    order_domain: "ドメインを登録",
    order_product: "注文する",
    see_failures: "失敗した処理を表示",
    see_invoice: "請求書を表示",
    see_credit: "残高を表示",
    see_notes: "メモを表示",
    see_order: "注文を開く",
    see_payment: "支払いを開く",
    see_pay_methods: "お支払い方法を表示",
    see_project: "プロジェクトを表示",
    see_files: "ファイルを見る",
    see_quote: "見積書を表示",
    see_service: "サービスを表示",
    see_services: "サービスを表示",
    see_mail: "メールを表示",
    see_campaign: "キャンペーンを開く",
    see_servers: "サーバーを表示",
    see_statement: "取引明細を表示",
    see_ticket: "お問い合わせを開く",
    see_todo: "タスクを開く",
    see_view: "ビューを開く",
    sign_in: "ログイン",
    see_sign_ins: "ログイン状況を確認する",
  },
  greeting: (name) => (name === null ? "お客様" : `${name} 様`),
  signature: (company) => `今後ともよろしくお願いいたします。\n${company}`,
  border: "返信はこの行より上にご記入ください",
  refusal: {
    unreadable: "このメールは読み取れません。",
    too_large: "メールのサイズが大きすぎます。",
    no_sender: "このメールには差出人がありません。",
    empty: "メールの内容がありません。",
    no_department: "このメールアドレスは使われていません。",
    customers_only: "このメールアドレスは、ご契約中のお客様専用です。",
    replies_only:
      "このアドレスでは、既存のお問い合わせへの返信のみを受け付けています。お手数ですが、ウェブサイトからお問い合わせください。",
    ticket_closed: "このお問い合わせは終了しています。件名に番号を入れず、新しいメールでお送りください。",
  },
  trial: {
    subject: "wsctl からのテストメール",
    body: letter("このメールは、wsctl が {{way}} を経由して送信しました。正しく動作しています。"),
  },
  item: (description, amount) => `${description}：${amount}`,
  changed: (what, before, after) => `${what}：${before} → ${after}`,
  findings: { taken: "反映済み：", open: "判断待ち：", more: "ほかの差異はページでご覧ください。" },
  fault: "wsctl の内部エラー。詳細はプログラムのログ",
  undelivered: (failed, of) => `${of} 件中 ${failed} 件のメールが未達`,
  repriced: ({ cycle, next, now }) => (cycle === null ? `${next}（現在 ${now}）` : `${next}（現在 ${now}、${cycle}）`),
  renewal: {
    automatic: (price) => `更新料のお支払いが確認でき次第、更新されます。更新料は ${price} です。`,
    paid: "更新料はお支払い済みで、まもなく更新されます。お手続きは必要ありません。",
    off: "自動更新はオフになっています。ドメインを引き続きご利用になる場合は、期限までに更新してください。",
  },
  ending: {
    news: "このメールは、お知らせとご案内の受け取りを希望された方にお送りしています。配信の停止はこちらから行えます。",
    following: "どのお知らせをどなたにお送りするかは、こちらで設定できます。",
    follower:
      "このメールは、ネットワーク状況のお知らせを購読されている方にお送りしています。購読の解除はこちらから行えます。",
  },
  reports: {
    entries: "件数",
    tooLarge: "ファイルはメールで送れる大きさを超えるため、添付していません",
  },
  signInChange: {
    password: "パスワードが変更されました",
    password_removed: "パスワードが削除されました。今後はパスワードなしでログインします。",
    mail_codes_on: "メールのコードによるログインがオンになりました",
    mail_codes_off:
      "メールのコードによるログインがオフになりました。メールで新しいパスワードを設定することもできません。",
    notices: "「ログインとセキュリティ」での選択により、ログインに関するメールの一部が届かなくなります",
    authenticator_added: "認証アプリが設定されました",
    authenticator_removed: "認証アプリが解除されました",
    passkey_added: "パスキーが追加されました",
    passkey_removed: "パスキーが削除されました",
    identity_added: "別のサービスのアカウントが連携されました。そのアカウントでログインできます。",
    identity_removed: "別のサービスのアカウントの連携が解除されました",
    application_allowed:
      "当社のアプリケーションに、ここでのログイン情報でログインした際にお客様の情報を提供することを許可しました。許可は「ログインとセキュリティ」で取り消せます。",
    recovery_codes: "新しいリカバリーコードが作成されました。以前のコードは使えません。",
    recovery_code_used: "リカバリーコードを使ったログインがありました",
    second_steps_removed: "2 段階認証が解除され、パスワードだけでログインできるようになりました",
    let_in: "お客様の別の端末から、2 段階目の認証なしでブラウザーのログインが許可されました",
  },
  disputeOutcome: {
    won: "異議申し立てに勝訴しました。代金はそのまま受け取れます。",
    takenBack:
      "異議申し立ては敗訴しました。支払いは帳簿から外れ、この支払いで支払われた請求書は再度お支払いが必要です。",
    refunded: "異議申し立ては敗訴しました。決済サービスが返金し、返金として記帳されます。",
    left: "異議申し立ては敗訴しましたが、一部が返金済みである、顧客が一部のみを取り戻した、または支払いによる残高が使用済みであるため、支払いは帳簿に残っています。支払いの画面で扱いを決めてください。",
  },
  sample: {
    customer: "佐藤 薫",
    message: "お問い合わせいただき、ありがとうございます。\n\n確認のうえ対応し、現在はすべて正常に動作しています。",
    name: "佐藤 薫",
    product: "ウェブホスティング M",
    project: "Web サイトのリニューアル",
    status: "作業中",
    reason: "お支払い期限を過ぎているため",
    event: "優先度：中 → 高",
    rule: "1日以上返信がない",
    subject: "ウェブサイトについての質問",
  },
};
