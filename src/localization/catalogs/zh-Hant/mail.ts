import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";
import { templates } from "./templates.ts";

const service = "{{product}}{{#domain}}（{{domain}}）{{/domain}}";
const paidMeanwhile = "如果您已付款，請忽略此郵件。";

export const mail: Messages["mail"] = {
  ...templates,
  draft: {
    Welcome: {
      subject: "歡迎使用 {{company}}",
      body: letter("感謝您註冊帳戶。", "您可以使用電子郵件地址 {{email}} 在此登入：\n{{link}}"),
    },
    VerifyEmail: {
      subject: "請驗證您的電子郵件地址",
      body: letter(
        "請在 24 小時內開啟以下連結，驗證您的電子郵件地址：\n{{link}}",
        "如果這不是您本人的操作，請忽略此郵件。",
      ),
    },
    ResetPassword: {
      subject: "重設您的密碼",
      body: letter(
        "我們收到了重設您 {{company}} 帳戶密碼的請求。如果是您本人的操作，請在 1 小時內在此設定新密碼：\n{{link}}",
        "如果不是您本人的操作，請忽略此郵件，您的密碼不會改變。",
      ),
    },
    SignInCode: {
      subject: "您的 {{company}} 驗證碼",
      body: letter(
        "您可以用此驗證碼登入 {{company}}，或在那裡設定新密碼：\n{{code}}",
        "驗證碼 10 分鐘內有效，且僅限申請時使用的瀏覽器。請勿告訴任何人，{{company}} 的員工不會向您索取。",
        "裝置：{{device}}\n網路位址：{{origin}}",
        "如果您沒有申請驗證碼，可以忽略此郵件。沒有驗證碼，任何人都無法登入。",
      ),
    },
    AccountCode: {
      subject: "您的 {{company}} 驗證碼",
      body: letter(
        "您可以用此驗證碼確認電子郵件地址，以便在 {{company}} 新增帳戶：\n{{code}}",
        "驗證碼 10 分鐘內有效，且僅限申請時使用的瀏覽器。請勿告訴任何人，{{company}} 的員工不會向您索取。",
        "裝置：{{device}}\n網路位址：{{origin}}",
        "如果您不需要帳戶，可以忽略此郵件。沒有驗證碼，不會新增帳戶。",
      ),
    },
    PhoneCode: {
      subject: "您與 {{company}} 通話的驗證碼",
      body: letter(
        "有人正在與 {{company}} 通話，並自稱是您。如果是您本人，請現在報出此驗證碼：\n{{code}}",
        "驗證碼 10 分鐘內有效，僅可使用一次。如果您沒有致電我們，無論誰索取，都請勿告知，並請通知我們。",
      ),
    },
    MailCodesOff: {
      subject: "{{company}}：未傳送郵件驗證碼",
      body: letter(
        "有人在 {{company}} 為您的電子郵件地址申請了郵件驗證碼。您已關閉這種登入方式，因此沒有傳送驗證碼。",
        "請使用密碼、通行金鑰或已連結的服務登入。如果這些方式都無法使用，請聯絡我們，我們會協助您。",
        "裝置：{{device}}\n網路位址：{{origin}}",
        "如果不是您本人的操作，則無需處理。沒有人登入成功。",
      ),
    },
    SignInServiceOff: {
      subject: "{{company}}：不再支援使用 {{signInService}} 登入",
      body: letter(
        "您無法再使用 {{signInService}} 帳戶登入 {{company}}。您在 {{company}} 的帳戶保持不變。",
        "登入時請輸入電子郵件地址 {{email}}，我們會透過郵件向您傳送驗證碼：\n{{link}}",
        "登入後，您也可以在「安全」中設定密碼或通行金鑰。",
      ),
    },
    PasswordLocked: {
      subject: "{{company}}：錯誤密碼次數過多",
      body: letter(
        "有人在 {{company}} 為您的電子郵件地址多次輸入錯誤密碼，因此在 {{until}} 之前，不再接受來自該處的密碼。其他登入方式仍可使用。",
        "裝置：{{device}}\n網路位址：{{origin}}",
        "如果不是您本人的操作，則無需處理。沒有人登入成功。",
      ),
    },
    SecondStepLocked: {
      subject: "{{company}}：錯誤驗證碼次數過多",
      body: letter(
        "有人在 {{company}} 通過了您登入的第一步，隨後在第二步多次輸入錯誤的驗證碼。因此在 {{until}} 之前，不再接受來自該處的驗證碼。沒有人登入成功。",
        "裝置：{{device}}\n網路位址：{{origin}}",
        "如果是您本人，則無需任何操作。如果不是，則可能有人知道您的密碼。請設定新密碼：\n{{link}}",
      ),
    },
    SecondStepsEnding: {
      subject: "您的 {{company}} 兩步驟驗證將於 {{until}} 取消",
      body: letter(
        "有人以裝置遺失為由，請我們的員工取消您在 {{company}} 登入時的第二步驗證。它將於 {{until}} 取消，此後僅憑密碼即可登入。",
        "如果不是您本人的操作，則可能有人知道您的密碼。請在此保留第二步驗證，然後更換密碼：\n{{link}}",
        "如果您在此之前使用第二步驗證登入，它也會保留。",
      ),
    },
    Invitation: {
      subject: "您的 {{company}} 帳戶",
      body: letter(
        "我們已為您建立 {{company}} 帳戶。請使用電子郵件地址 {{email}} 登入。",
        "請在 7 天內在此設定密碼：\n{{link}}",
      ),
    },
    AccountInvitation: {
      subject: "邀請您加入 {{customer}} 的帳戶",
      body: letter(
        "{{customer}} 邀請您加入其在 {{company}} 的帳戶。",
        "請在 7 天內開啟以下連結接受邀請。如果您已能登入 {{company}}，登入方式維持不變：\n{{link}}",
        "如果您不清楚這份邀請的來由，請忽略此郵件。",
      ),
    },
    InvitationDeclined: {
      subject: "{{invited}} 拒絕了邀請",
      body: letter(
        "{{invited}} 不加入 {{customer}} 在 {{company}} 的帳戶。",
        "邀請已失效。您可以在成員清單中重新傳送邀請。",
      ),
    },
    InvitationWanted: {
      subject: "{{invited}} 申請新的邀請",
      body: letter(
        "{{invited}} 想接受加入 {{customer}} 帳戶的邀請，但邀請已過期。",
        "您可以在成員清單中重新傳送邀請：\n{{link}}",
        "如果您不再需要對方加入，無需任何操作。",
      ),
    },
    PermissionsRequested: {
      subject: "{{member}} 申請更多權限",
      body: letter(
        "{{member}} 希望在 {{customer}} 的帳戶中取得更多權限。",
        "權限：{{permissions}}\n期限：{{time}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "您可以在 7 天內同意或拒絕：\n{{link}}",
        "如果您不處理，一切維持不變。",
      ),
    },
    PermissionsGranted: {
      subject: "您在 {{customer}} 的帳戶中取得了新權限",
      body: letter(
        "您現在在 {{customer}} 於 {{company}} 的帳戶中擁有以下權限：{{permissions}}。{{#until}}有效期至 {{until}}。{{/until}}",
        "您可以在此處繼續：\n{{link}}",
      ),
    },
    PermissionsDeclined: {
      subject: "{{customer}} 的帳戶：權限申請未獲同意",
      body: letter(
        "您在 {{customer}} 於 {{company}} 的帳戶中未取得以下權限：{{permissions}}。",
        "您現有的權限維持不變。",
      ),
    },
    OwnerChanged: {
      subject: "{{customer}} 的帳戶已更換擁有者",
      body: letter(
        "{{customer}} 在 {{company}} 的帳戶現在歸 {{owner}} 所有。",
        "原擁有者的付款方式已刪除。新增付款方式之前不會自動扣款，新帳單需要手動支付。",
        "如果您對此並不知情，請立即與我們聯絡。",
      ),
    },
    AccountsMerged: {
      subject: "您在 {{company}} 的兩個帳戶已合併",
      body: letter(
        "{{other}} 在 {{company}} 的帳戶（{{email}}）現已併入 {{customer}} 的帳戶。其服務、網域、帳單和工單都在該帳戶中，原先可存取其中任一帳戶的人現在可存取全部內容。",
        "如果您對此並不知情，請立即與我們聯絡。",
      ),
    },
    AccountsSplit: {
      subject: "您在 {{company}} 的帳戶已恢復獨立",
      body: letter(
        "{{customer}} 在 {{company}} 的帳戶與 {{other}} 的帳戶（{{email}}）已重新拆分。服務、網域、帳單和工單已各歸原帳戶，合併前只能存取其中一個帳戶的人，現在又只能存取該帳戶。",
        "如果您對此並不知情，請立即與我們聯絡。",
      ),
    },
    AccountOffered: {
      subject: "{{owner}} 希望將 {{customer}} 的帳戶轉讓給您",
      body: letter(
        "{{owner}} 希望將 {{customer}} 在 {{company}} 的帳戶轉讓給您。",
        "您接受後，帳戶即歸您所有。您可以在 {{until}} 前在此接受或拒絕：\n{{link}}",
      ),
    },
    OfferDeclined: {
      subject: "{{invited}} 不接受帳戶轉讓",
      body: letter(
        "{{invited}} 不接受 {{customer}} 在 {{company}} 的帳戶轉讓。",
        "帳戶仍歸您所有。您可以將帳戶轉讓給其他成員。",
      ),
    },
    AccountClosed: {
      subject: "{{customer}} 的帳戶已關閉",
      body: letter(
        "{{customer}} 在 {{company}} 的帳戶已關閉。任何人都無法再登入，也不會再產生費用。",
        "如果您對此並不知情，請立即與我們聯絡。我們可以重新開啟帳戶。",
      ),
    },
    SignatureWanted: {
      subject: "待簽署：{{file}}",
      body: letter(
        "請簽署「{{file}}」並傳回給我們。",
        given("dueOn", "截止日期為 {{dueOn}}。"),
        "您可以在此下載檔案並上傳已簽署的檔案：\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "您的登入地址已變更",
      body: letter(
        "您現在使用 {{email}} 登入 {{company}}，不再使用此地址。",
        "如果這不是您本人的操作，可能有他人能以您的名義登入，請立即與我們聯絡。",
      ),
    },
    EmailReplaced: {
      subject: "您的登入地址已變更",
      body: letter(
        "您現在使用 {{email}} 登入 {{company}}，不再使用此地址。",
        "如果這不是您本人的操作，請在 {{until}} 之前在此撤回。撤回後，所有裝置都會登出，您需要設定新密碼：\n{{link}}",
      ),
    },
    SignInChanged: {
      subject: "您在 {{company}} 的登入方式已變更",
      body: letter(
        "{{change}}",
        "如果這不是您本人的操作，可能有他人能以您的名義登入。請立即設定新密碼，並與我們聯絡。",
      ),
    },
    NewSignIn: {
      subject: "{{company}} 有新的登入",
      body: letter(
        "有人使用您先前未在 {{company}} 用過、或自所有位置登出以來尚未用過的瀏覽器，以您的名義登入。",
        "時間：{{at}}\n裝置：{{device}}\n網路位址：{{origin}}",
        "如果是您本人，則無需任何操作。如果不是，請立即設定新密碼，並在其他所有位置登出：\n{{link}}",
      ),
    },
    AddressChanged: {
      subject: "您的電子郵件地址已變更",
      body: letter(
        "原先使用此地址的 {{company}} 帳戶現已改用 {{email}}。今後我們不會再寄送郵件至舊地址。",
        "如果這不是您本人的操作，可能有他人進入了該帳戶，請立即與我們聯絡。",
      ),
    },
    OrderConfirmation: {
      subject: "您的訂單 {{order}}",
      body: letter(
        "感謝您的訂購。訂單 {{order}} 的內容如下：",
        "{{items}}",
        "合計：{{total}}",
        given("link", "您可以在此查看帳單：\n{{link}}"),
      ),
    },
    OrderCancelled: {
      subject: "您的訂單 {{order}} 已取消",
      body: letter("您的訂單 {{order}} 已取消。", given("message", "{{message}}"), "您可以在此查看訂單：\n{{link}}"),
    },
    InvoiceCreated: {
      subject: "帳單 {{invoice}}",
      body: letter(
        "您的帳單 {{invoice}} 內容如下：",
        "{{items}}",
        "合計：{{total}}\n待付金額：{{balance}}\n付款期限：{{dueOn}}",
        "您可以在此查看並支付帳單：\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "提醒：帳單 {{invoice}} 將於 {{dueOn}} 到期",
      body: letter(
        "帳單 {{invoice}} 將於 {{dueOn}} 到期，待付金額為 {{balance}}。",
        "您可以在此付款：\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "帳單 {{invoice}} 已逾期",
      body: letter(
        "帳單 {{invoice}} 已於 {{dueOn}} 到期，但尚未付款。這是第 {{notice}} 次逾期通知。",
        "待付金額：{{balance}}\n已逾期：{{daysLate}}",
        given("suspendOn", "如果屆時仍未收到付款，您的服務將於 {{suspendOn}} 暫停。"),
        "請儘快付款，以免服務中斷：\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "已收到帳單 {{invoice}} 的付款",
      body: letter("感謝您的付款。帳單 {{invoice}}（{{total}}）已付清。", "您可以在此查看帳單：\n{{link}}"),
    },
    PaymentPending: {
      subject: "{{invoice}} 的付款正在處理中",
      body: letter(
        "您為 {{invoice}} 支付的款項正在處理中，可能需要幾天才能入帳。",
        "金額：{{balance}}",
        "您無需進行任何操作，也請不要重複付款。款項入帳或付款失敗時，我們會以郵件通知您。我們會等待至 {{awaitedUntil}}，在此之前不會傳送付款提醒。",
        "您可以在此查看進度：\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "扣款失敗：{{invoice}}",
      body: letter(
        "您為 {{invoice}} 支付的款項未能成功。",
        "待付金額：{{balance}}\n付款期限：{{dueOn}}",
        "請檢查該付款方式，或在此付款：\n{{link}}",
      ),
    },
    ChargeAhead: {
      subject: "我們將於 {{day}} 為 {{invoice}} 扣款 {{balance}}",
      body: letter(
        "我們將於 {{day}} 自動為 {{invoice}} 扣款。",
        "金額：{{balance}}\n付款方式：{{description}}",
        "如果您想用其他方式付款，可在此之前在這裡辦理：\n{{link}}",
      ),
    },
    ChargeImpossible: {
      subject: "{{invoice}} 沒有可扣款的付款方式",
      body: letter(
        "我們原本要自動為 {{invoice}} 扣款，但沒有為此儲存任何付款方式。",
        "待付金額：{{balance}}\n付款期限：{{dueOn}}",
        "請在此付款。您也可以在那裡儲存一種付款方式，供下次使用：\n{{link}}",
      ),
    },
    PayMethodEnding: {
      subject: "您的卡 {{description}} 將於本月到期",
      body: letter(
        "您的卡 {{description}} 有效期限至 {{validUntil}}。之後我們將無法再用它為續約扣款。",
        "如果銀行已寄給您新卡，請在此新增新卡或填寫新的有效期限：\n{{link}}",
      ),
    },
    PaymentReminder: {
      subject: "付款提醒：{{invoice}}",
      body: letter(
        "以下帳單仍有款項未付：{{invoice}}。",
        details(["待付金額：", "balance"], ["付款期限：", "dueOn"], ["已逾期：", "daysLate"]),
        given(
          "awaitedUntil",
          "按照約定，我們會等待您在 {{awaitedUntil}} 前付款。在此之前不會暫停服務，也不會再傳送提醒。",
        ),
        given("link", "您可以在此付款：\n{{link}}"),
        paidMeanwhile,
      ),
    },
    PaymentRequested: {
      subject: "合併付款：{{invoice}}",
      body: letter(
        "您可以一次付清以下帳單：{{invoice}}。",
        "應付總額：{{balance}}\n最早付款期限：{{dueOn}}",
        "您可以在此付款：\n{{link}}",
      ),
    },
    PaymentShared: {
      subject: "{{customer}} 的帳單：{{invoice}}",
      body: letter(
        "{{customer}} 請您代為支付：{{invoice}}。",
        given("message", "{{message}}"),
        "應付金額：{{balance}}\n付款期限：{{dueOn}}",
        "{{validUntil}} 之前，您無需帳戶即可在此付款：\n{{link}}",
      ),
    },
    SharedPaid: {
      subject: "已收到 {{invoice}} 的付款",
      body: letter("感謝您的付款。{{customer}} 的 {{invoice}}（{{total}}）已付清。"),
    },
    PaymentRefunded: {
      subject: "帳單 {{invoice}} 的退款",
      body: letter(
        "我們已退還您為帳單 {{invoice}} 支付的 {{amount}}。款項可能需要幾天才能到帳。",
        "您可以在此查看帳單：\n{{link}}",
      ),
    },
    PaymentCredited: {
      subject: "帳單 {{invoice}} 的款項已轉為餘額",
      body: letter(
        "我們已將您為帳單 {{invoice}} 支付的 {{amount}} 轉入您的帳戶餘額，可用於支付其他帳單。",
        "您可以在此查看帳單：\n{{link}}",
      ),
    },
    PaymentRecorded: {
      subject: "已收到付款：{{amount}}{{#invoice}}（帳單 {{invoice}}）{{/invoice}}",
      body: letter(
        "感謝您的付款。我們已收到 {{amount}}。",
        "日期：{{day}}\n交易編號：{{reference}}{{#invoice}}\n帳單：{{invoice}}{{/invoice}}{{#credit}}\n目前餘額：{{credit}}{{/credit}}",
        "您可以在此查看當月的全部收支：\n{{link}}",
      ),
    },
    PayoutRecorded: {
      subject: "已向您付款：{{amount}}",
      body: letter(
        "我們已向您支付 {{amount}}。",
        "日期：{{day}}\n交易編號：{{reference}}{{#credit}}\n目前餘額：{{credit}}{{/credit}}",
        "您可以在此查看當月的全部收支：\n{{link}}",
      ),
    },
    CreditChanged: {
      subject: "您的餘額有變動：{{amount}}",
      body: letter(
        "我們已調整您的帳戶餘額。",
        "變動：{{amount}}\n原因：{{reason}}\n目前餘額：{{credit}}",
        "您可以在此查看全部變動：\n{{link}}",
      ),
    },
    CreditNoteIssued: {
      subject: "帳單 {{invoice}} 的貸項通知單 {{note}}",
      body: letter(
        "這是金額為 {{total}} 的貸項通知單 {{note}}，用於更正帳單 {{invoice}}。",
        "原因：{{reason}}",
        "您可以在此查看帳單：\n{{link}}",
      ),
    },
    DebitNoteIssued: {
      subject: "帳單 {{invoice}} 的借項通知單 {{note}}",
      body: letter(
        "這是金額為 {{total}} 的借項通知單 {{note}}，計入帳單 {{invoice}}。",
        "原因：{{reason}}",
        "待付金額：{{balance}}\n付款期限：{{dueOn}}",
        "您可以在此查看並支付帳單：\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `您的服務已開通：${service}`,
      body: letter(
        `您的服務 ${service} 已開通。`,
        details(
          ["伺服器：", "server"],
          ["IP 位址：", "ip"],
          ["名稱伺服器：", "nameservers"],
          ["使用者名稱：", "username"],
          ["密碼：", "password"],
        ),
        "您可以在此管理服務：\n{{link}}",
      ),
    },
    ServicePassword: {
      subject: `新密碼：${service}`,
      body: letter(`您的服務 ${service} 已設定新密碼。`, "以下連結可顯示一次新密碼，有效期至 {{until}}：\n{{link}}"),
    },
    MailboxSettings: {
      subject: "郵件信箱：{{mailbox}}",
      body: letter(
        "郵件信箱 {{mailbox}} 已建立。郵件程式需要以下設定。",
        details(["使用者名稱：", "mailbox"], ["伺服器：", "server"]),
        "收件：IMAP，連接埠 993，SSL/TLS\n寄件：SMTP，連接埠 465，SSL/TLS",
        "密碼請向建立信箱的人索取。",
      ),
    },
    ServiceSuspended: {
      subject: `服務已暫停：${service}`,
      body: letter(
        `您的服務 ${service} 已暫停。`,
        "原因：{{reason}}",
        given("resumesOn", "服務將於 {{resumesOn}} 恢復。"),
        "您可以在此查看詳情：\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `服務已恢復：${service}`,
      body: letter(`您的服務 ${service} 已恢復。`, "您可以在此管理服務：\n{{link}}"),
    },
    ServiceChanged: {
      subject: `服務已變更：${service}`,
      body: letter(
        `您的服務已變更，現在為 ${service}。{{#price}}價格為 {{price}}（{{cycle}}）。{{/price}}`,
        "您可以在此管理服務：\n{{link}}",
      ),
    },
    PricesChanged: {
      subject: "{{day}} 起的新價格",
      body: letter(
        "自 {{day}} 起，以下價格將有調整：",
        "{{items}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "新價格自該日或之後的首次續費起適用。已付費用不受影響。",
        "您可以在此查看服務和網域：\n{{link}}",
      ),
    },
    UsageWarning: {
      subject: `已使用包含用量的 {{share}}：${service}`,
      body: letter(
        `您的服務 ${service} 已使用每月包含用量的 {{share}}。`,
        "{{metric}}：{{used}}\n已包含：{{included}}",
        "超出部分按方案單價計費，並計入月末之後的帳單。",
        "您可以在此查看用量並設定上限：\n{{link}}",
      ),
    },
    UsageLimitReached: {
      subject: `已達到用量上限：${service}`,
      body: letter(
        `您的服務 ${service} 本月的用量費用已達到您設定的上限。`,
        "目前費用：{{amount}}\n上限：{{limit}}",
        "服務仍會繼續運作，後續用量照常計費。您可以在此修改上限，或設定在達到上限時暫停服務：\n{{link}}",
      ),
    },
    CancellationReceived: {
      subject: `已收到您的取消申請：${service}`,
      body: letter(
        `我們已收到您對 ${service} 的取消申請。{{#endsOn}}服務可使用至 {{endsOn}}，之後將連同所有資料一併刪除。{{/endsOn}}{{^endsOn}}服務及其所有資料正在刪除。{{/endsOn}}`,
        "如果這不是您的本意，請立即聯絡我們：\n{{link}}",
      ),
    },
    ServiceEnding: {
      subject: `服務即將終止：${service}`,
      body: letter(
        `您的服務 ${service} 可使用至 {{endsOn}}，之後將連同所有資料一併刪除。`,
        given("reason", "原因：{{reason}}"),
        "請在此之前儲存您需要的內容。如有疑問，請聯絡我們：\n{{link}}",
      ),
    },
    LastDayAhead: {
      subject: `{{endsOn}} 到期：${service}`,
      body: letter(
        `您的服務 ${service} 可使用至 {{endsOn}}，之後將連同所有資料一併刪除。`,
        given("change", "如需繼續使用，請在此之前更換方案：\n{{change}}"),
        "請在此之前儲存您需要的內容。您的服務在這裡：\n{{link}}",
      ),
    },
    ServiceEnded: {
      subject: `服務已終止：${service}`,
      body: letter(`您的服務 ${service} 已終止，不會再產生費用。`, "如需再次使用或有任何疑問，請聯絡我們。"),
    },
    HoldingsGiven: {
      subject: "已轉移給其他客戶：{{holdings}}",
      body: letter(
        "我們已將以下內容從您的帳戶轉移給其他客戶：{{holdings}}。",
        "今後不再向您收費。您的帳單仍保留在您的帳戶中。",
        "如果您不知道此事，請聯絡我們。",
      ),
    },
    HoldingsTaken: {
      subject: "已轉移到您的帳戶：{{holdings}}",
      body: letter("我們已將以下內容轉移到您的帳戶：{{holdings}}。", "今後由您付費。您可以在此查看詳情：\n{{link}}"),
    },
    DomainRegistered: {
      subject: "網域 {{domain}} 已註冊",
      body: letter(
        "網域 {{domain}} 已為您註冊{{#expiresOn}}，有效期限至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理網域：\n{{link}}",
      ),
    },
    TransferCodeMissing: {
      subject: "轉入網域 {{domain}} 需要轉移碼",
      body: letter(
        "收到轉移碼後，網域 {{domain}} 即可開始轉入。轉移碼由原註冊商提供，也稱為授權碼、Auth Code 或 EPP Code。網域在原註冊商處不能處於鎖定狀態。",
        "您可以在此填寫轉移碼：\n{{link}}",
      ),
    },
    DomainTransferBegun: {
      subject: "網域 {{domain}} 已開始轉入",
      body: letter(
        "我們已申請將網域 {{domain}} 轉入，可能需要數天時間。原註冊商可能會寄送電子郵件請您確認。",
        "轉入完成後我們會通知您。您可以在此查看進度：\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "網域 {{domain}} 已轉入",
      body: letter(
        "網域 {{domain}} 已轉入我們這裡{{#expiresOn}}，有效期限至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理網域：\n{{link}}",
      ),
    },
    DomainTransferFailed: {
      subject: "網域 {{domain}} 轉入失敗",
      body: letter(
        "網域 {{domain}} 未能轉入。{{#reason}}註冊商提供的原因：\n{{reason}}{{/reason}}",
        "常見的原因是網域在原註冊商處仍處於鎖定狀態，或轉移碼已失效。問題解決後，您可以用新的轉移碼重新開始轉入。",
        "您可以在此操作：\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "網域 {{domain}} 已續約",
      body: letter(
        "網域 {{domain}} 已續約{{#expiresOn}}，有效期限延至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理網域：\n{{link}}",
      ),
    },
    DomainFree: {
      subject: "網域 {{domain}} 可以註冊了",
      body: letter(
        "您關注的網域 {{domain}} 當時已被註冊，現在可以註冊了。先下單者先得。",
        "您可以在此註冊：\n{{link}}",
        "此網域只通知這一次。如果被他人搶先註冊，您可以重新開啟通知。",
      ),
    },
    DomainExpiring: {
      subject: "網域 {{domain}} 將於 {{expiresOn}} 到期",
      body: letter(
        "網域 {{domain}} 的註冊有效期限至 {{expiresOn}}。",
        "{{renewal}}",
        given("link", "您可以在此管理網域：\n{{link}}"),
      ),
    },
    DomainExpired: {
      subject: "網域 {{domain}} 已到期",
      body: letter(
        "網域 {{domain}} 已於 {{expiresOn}} 到期。使用該網域的網站和電子郵件地址可能已無法使用。",
        "在 {{renewableUntil}} 之前您仍可續約。逾期後網域可能遺失，並可由他人註冊。",
        "{{renewal}}",
        given("link", "您可以在此管理網域：\n{{link}}"),
      ),
    },
    DomainEnded: {
      subject: "網域 {{domain}} 已無法續約",
      body: letter(
        "網域 {{domain}} 已於 {{expiresOn}} 到期，且未及時續約。我們已無法再為您續約。",
        "註冊局釋出該網域後，任何人都可以註冊。",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter("我們已收到您的請求 {{ticket}}，會儘快答覆。", given("link", "您可以在此查看進度：\n{{link}}")),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter("您的請求 {{ticket}} 有新回覆：", "{{message}}", given("link", "您可以在此回覆：\n{{link}}")),
    },
    TicketFee: {
      subject: "{{subject}}",
      body: letter(
        "關於您的請求 {{ticket}}，您接受後我們即可開始以下工作：",
        "{{description}}\n上限：{{total}}\n有效期限至：{{validUntil}}",
        given("link", "您可以在這裡接受或拒絕：\n{{link}}"),
      ),
    },
    TicketLink: {
      subject: "{{subject}}",
      body: letter(
        "這是您的請求 {{ticket}} 的新連結，有效期限至 {{validUntil}}。先前的連結已失效。",
        given("link", "{{link}}"),
      ),
    },
    TicketClosed: {
      subject: "{{subject}}",
      body: letter(
        "由於一段時間未收到您的回覆，我們已關閉您的請求 {{ticket}}。如果問題尚未解決，直接回覆此郵件即可重新開啟。",
        given("link", "您可以在此檢視全部訊息：\n{{link}}"),
        given("opinion", "您對我們的協助滿意嗎？歡迎在此告訴我們：\n{{opinion}}"),
      ),
    },
    TicketOpinion: {
      subject: "您對我們的協助滿意嗎？{{subject}}",
      body: letter(
        "我們已關閉您的請求 {{ticket}}。您對我們的協助滿意嗎？",
        given("link", "只需一分鐘即可告訴我們：\n{{link}}"),
      ),
    },
    MailRefused: {
      subject: "您的郵件未被接收",
      body: letter("您的郵件{{#subject}}「{{subject}}」{{/subject}}未被接收，沒有人看到它。", "{{reason}}"),
    },
    IssueTold: {
      subject: "{{status}}：{{subject}}",
      body: letter(
        "「{{subject}}」有新進展：{{status}}",
        "{{message}}",
        given("until", "預計結束：{{until}}"),
        given("link", "全部進展請見：\n{{link}}"),
      ),
    },
    WorkAhead: {
      subject: "計劃維護：{{subject}}",
      body: letter(
        "我們將在以下時間維護網路。",
        "開始：{{at}}{{#until}}\n預計結束：{{until}}{{/until}}",
        "{{message}}",
        given("link", "詳情請見：\n{{link}}"),
      ),
    },
    IssueSummary: {
      subject: "事件總結：{{subject}}",
      body: letter(
        "該事件已經結束。以下是原因和我們採取的措施：",
        "{{message}}",
        given("link", "各項措施和全部進展請見：\n{{link}}"),
      ),
    },
    StockWaitInvited: {
      subject: "請確認：{{product}} 的到貨通知",
      body: letter(
        "有人請我們在 {{product}} 到貨時通知此地址。如果是您本人，請在 {{validUntil}} 前開啟此連結：\n{{link}}",
        "如果不是您本人，請忽略此郵件，我們不會再傳送。",
      ),
    },
    StockArrived: {
      subject: "{{product}} 已到貨",
      body: letter(
        "{{product}} 已到貨，並為您保留至 {{until}}。",
        "您可以在此訂購：\n{{link}}",
        "逾期後將保留給下一位登記者。",
      ),
    },
    FollowerInvited: {
      subject: "請確認：{{company}} 的網路狀態通知",
      body: letter(
        "有人請我們向此地址傳送網路通知。如果是您本人，請在 {{validUntil}} 前開啟此連結：\n{{link}}",
        "如果不是您本人，請忽略此郵件，我們不會再傳送。",
      ),
    },
    QuoteDelivered: {
      subject: "報價單 {{quote}}：{{subject}}",
      body: letter(
        "我們為您準備了一份報價單：{{subject}}",
        "{{items}}",
        "合計：{{total}}\n有效期限至：{{validUntil}}",
        given("link", "您可以在此查看並接受報價單：\n{{link}}"),
      ),
    },
    QuoteShared: {
      subject: "{{customer}} 的報價單 {{quote}}：{{subject}}",
      body: letter(
        "{{customer}} 有一份訂單等待決定：{{subject}}",
        given("message", "{{message}}"),
        "{{items}}",
        "合計：{{total}}\n有效期限至：{{validUntil}}",
        given("link", "您可以在此查看並接受報價單：\n{{link}}"),
      ),
    },
    QuoteEnding: {
      subject: "報價單 {{quote}} 有效期限至 {{validUntil}}：{{subject}}",
      body: letter(
        "我們的報價單即將到期：{{subject}}",
        "{{items}}",
        "合計：{{total}}\n有效期限至：{{validUntil}}",
        given("link", "您可以在此查看並接受報價單：\n{{link}}"),
      ),
    },
    QuoteAccepted: {
      subject: "報價單 {{quote}} 已接受：{{subject}}",
      body: letter(
        "感謝您接受報價單 {{quote}}。約定內容如下：{{subject}}",
        "{{items}}",
        `合計：{{total}}\n${details(["預付款：", "deposit"], ["餘款：", "rest"])}`,
        "{{#deposit}}接下來：預付款的付款期限為 {{dueOn}}，餘款為 {{restOn}}。兩份帳單會分別以郵件傳送給您。{{/deposit}}{{^deposit}}接下來：帳單會另外以郵件傳送給您，付款期限為 {{dueOn}}。{{/deposit}}",
        "您可以在此查看並支付帳單：\n{{link}}",
      ),
    },
    QuoteMessage: {
      subject: "報價單 {{quote}}：{{actor}} 的回覆",
      body: letter(
        "{{actor}} 就報價單「{{subject}}」給您留言：",
        "{{message}}",
        "您可以在此查看報價單並回覆：\n{{link}}",
      ),
    },
    ProjectMessage: {
      subject: "{{project}}：{{actor}} 的訊息",
      body: letter("{{actor}} 就專案「{{project}}」給您留言：", "{{message}}", "您可以在此查看專案並回覆：\n{{link}}"),
    },
    TaskWaiting: {
      subject: "{{project}}（待確認：{{task}}）",
      body: letter(
        "專案「{{project}}」中的以下任務等待您確認：{{task}}",
        given("dueOn", "截止日期為 {{dueOn}}。"),
        "您可以在此確認或退回：\n{{link}}",
      ),
    },
    TaskAnswered: {
      subject: "{{project}}（{{event}}：{{task}}）",
      body: letter(
        "以下是對專案「{{project}}」中任務「{{task}}」的答覆。",
        "答覆：{{event}}",
        given("details", "{{details}}"),
        given("message", "備註：{{message}}"),
        "您可以在此查看專案：\n{{link}}",
      ),
    },
    CommissionPaid: {
      subject: "您的佣金：{{amount}}",
      body: letter("我們已將推廣佣金 {{amount}} 計入您的帳戶餘額。感謝您的推薦。"),
    },
    PayoutRequested: {
      subject: "已收到您提取 {{amount}} 的申請",
      body: letter(
        "我們已收到您提取 {{amount}} 的申請。款項將匯至戶名為 {{holder}}、末碼為 {{ending}} 的銀行帳戶，匯出後我們會通知您。",
        "如果這不是您本人的操作，請立即與我們聯絡。",
      ),
    },
    PayoutSent: {
      subject: "{{amount}} 已匯出",
      body: letter("我們已將 {{amount}} 匯至戶名為 {{holder}}、末碼為 {{ending}} 的銀行帳戶。", "備註：{{reference}}"),
    },
    PayoutDeclined: {
      subject: "提取 {{amount}} 的申請未通過",
      body: letter("我們無法辦理您提取 {{amount}} 的申請。", "原因：{{reason}}", "該金額已退回您的帳戶，可再次使用。"),
    },
    AffiliateMonthly: {
      subject: "您的推廣月報：{{period}}",
      body: letter(
        "以下是您在 {{period}} 的推廣數據。",
        "訂購的服務：{{referred}}\n獲得的佣金：{{earned}}\n已發放的佣金：{{paidOut}}",
        "您目前的佣金情況如下。",
        "可支付佣金：{{payable}}\n待確認佣金：{{maturing}}",
        "您可以在此查看詳情：\n{{link}}",
      ),
    },
    Statement: {
      subject: "您的對帳單：{{period}}",
      body: letter(
        "附件是您帳戶 {{period}} 的對帳單。",
        "期末應付：{{closing}}",
        given("link", "您也可以在這裡查看：\n{{link}}"),
      ),
    },
    TaxIdUnknown: {
      subject: "無法確認您的增值稅號",
      body: letter(
        "稅務機關查無您帳戶中的增值稅號 {{taxId}}。",
        "在稅號得到確認之前，我們會像對沒有稅號的客戶一樣收取稅項。",
        "請在此檢查稅號：\n{{link}}",
      ),
    },
    StaffNewOrder: {
      subject: "新訂單 {{order}}",
      body: paragraphs("{{customer}} 送出了訂單 {{order}}：", "{{items}}", "合計：{{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} 在工單 {{ticket}} 中寫道：", "{{message}}", "{{link}}"),
    },
    StaffHeldMail: {
      subject: "{{subject}}",
      body: paragraphs(
        "{{customer}} 就工單 {{ticket}} 寄來郵件，但並非該工單的參與者。在有人將其加入工單之前，只有員工能看到這則訊息：",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAssignment: {
      subject: "{{subject}}",
      body: paragraphs("工單 {{ticket}} 已分配給您。{{customer}} 的最新訊息：", "{{message}}", "{{link}}"),
    },
    StaffProfileChanged: {
      subject: "{{customer}} 變更了資料",
      body: paragraphs("{{customer}} 變更了帳戶資料：", "{{changes}}", "客戶頁面：\n{{link}}"),
    },
    StaffFileReceived: {
      subject: "{{customer}} 上傳了檔案：{{file}}",
      body: paragraphs("{{customer}} 上傳了檔案「{{file}}」。", "客戶的檔案：\n{{link}}"),
    },
    StaffDomains: {
      subject: "與註冊商的差異",
      body: paragraphs("註冊商對以下網域的記錄與此處不同：", "{{items}}", "{{link}}"),
    },
    StaffKeyEnding: {
      subject: "API 金鑰「{{description}}」將於 {{until}} 到期",
      body: paragraphs(
        "您末四位為 {{ending}} 的 API 金鑰「{{description}}」有效期限至 {{until}}，之後使用該金鑰的程式將被拒絕。",
        given("at", "上次使用：{{at}}"),
        "更換後的新金鑰權限相同，舊金鑰會繼續有效幾天，方便您完成替換：\n{{link}}",
      ),
    },
    StaffTicketRule: {
      subject: "工單等待處理：{{subject}}（{{rule}}）",
      body: paragraphs(
        "工單 {{ticket}} 等待過久（規則「{{rule}}」）。{{customer}} 的最新訊息：",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffReplyDue: {
      subject: "回覆期限 {{dueBy}}：{{subject}}",
      body: paragraphs(
        "工單 {{ticket}} 須在 {{dueBy}} 前回覆。等待回覆的訊息來自 {{customer}}：",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAnswerUnsent: {
      subject: "未傳送：對「{{subject}}」的回覆",
      body: paragraphs(
        "您在 {{customer}} 的工單 {{ticket}} 中的回覆沒有傳送，已作為草稿保留在工單中。",
        "原因：{{reason}}",
        "工單中的最新訊息：",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffTicketNews: {
      subject: "動態：{{subject}}",
      body: paragraphs("{{actor}} 更新了您關注的工單 {{ticket}}：", "{{event}}", "{{message}}", "{{link}}"),
    },
    StaffMention: {
      subject: "{{actor}} 提到了您：{{subject}}",
      body: paragraphs("{{actor}} 在工單 {{ticket}} 的備註中提到了您：", "{{message}}", "{{link}}"),
    },
    StaffProjectNews: {
      subject: "動態：{{project}}",
      body: paragraphs("{{actor}} 更新了您關注的專案「{{project}}」：", "{{event}}", "{{link}}"),
    },
    StaffProjectMention: {
      subject: "{{actor}} 提到了您：{{project}}",
      body: paragraphs("{{actor}} 在專案「{{project}}」的訊息中提到了您：", "{{message}}", "{{link}}"),
    },
    StaffCancellation: {
      subject: "取消申請：{{product}}{{#domain}}（{{domain}}）{{/domain}}",
      body: paragraphs(
        "{{customer}} 申請終止以下服務：{{product}}{{#domain}}（{{domain}}）{{/domain}}",
        "終止時間：{{endsOn}}",
        given("reason", "原因：{{reason}}"),
        "{{link}}",
      ),
    },
    StaffQuoteAnswered: {
      subject: "報價單 {{quote}}（{{event}}）",
      body: paragraphs(
        "{{customer}} 已答覆以下報價單：{{subject}}",
        "報價單：{{quote}}\n答覆：{{event}}\n合計：{{total}}",
        "{{link}}",
      ),
    },
    StaffQuoteMessage: {
      subject: "報價單 {{quote}}（{{#event}}{{event}}{{/event}}{{^event}}{{customer}} 的訊息{{/event}}）",
      body: paragraphs(
        "{{customer}} 就此報價單留言：{{subject}}",
        given("event", "{{event}}"),
        given("details", "{{details}}"),
        given("message", "{{message}}"),
        "{{link}}",
      ),
    },
    StaffTodo: {
      subject: "待辦：{{todo}}",
      body: paragraphs(
        "需要處理：{{todo}}",
        given("dueOn", "截止日期：{{dueOn}}"),
        given("details", "{{details}}"),
        "{{link}}",
      ),
    },
    StaffView: {
      subject: "{{view}}：新增 {{count}} 項",
      body: paragraphs("檢視「{{view}}」中新增 {{count}} 項", given("details", "{{details}}"), "{{link}}"),
    },
    StaffReports: {
      subject: "報表：{{period}}",
      body: "期間：{{period}}\n\n{{#reports}}{{report}}\n{{details}}{{#reason}}\n{{reason}}{{/reason}}{{#link}}\n{{link}}{{/link}}\n\n{{/reports}}",
    },
    StaffSummary: {
      subject: "{{day}} 每日工作{{#failures}}：{{failures}} 項失敗{{/failures}}",
      body: paragraphs(
        "{{day}} 完成了以下工作：",
        "{{details}}",
        given("failures", "失敗：{{failures}}"),
        given("heldBack", "等待確認：\n{{heldBack}}"),
        "檢視全部詳情：\n{{link}}",
      ),
    },
    StaffNoteMention: {
      subject: "{{actor}} 提到了您：{{customer}}",
      body: paragraphs("{{actor}} 在關於客戶「{{customer}}」的備註中提到了您：", "{{message}}", "{{link}}"),
    },
    StaffDigest: {
      subject: "{{day}} 通知摘要",
      body: "上次摘要之後的通知：\n\n{{#entries}}{{at}} – {{subject}}\n{{link}}\n\n{{/entries}}",
    },
    StaffFailure: {
      subject: "失敗：{{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "以下工作失敗：{{task}}{{#subject}} – {{subject}}{{/subject}}",
        "原因：{{reason}}",
        "您可以在此重試或放棄該工作：\n{{link}}",
      ),
    },
    StaffDispute: {
      subject: "爭議：{{customer}} 的 {{amount}}",
      body: paragraphs(
        "{{customer}} 對透過 {{provider}} 的付款 {{payment}} 中的 {{amount}} 提出爭議。原因：{{reason}}",
        "{{#dueBy}}您可以在 {{dueBy}} 之前答覆。{{/dueBy}}{{^dueBy}}目前無需答覆。{{/dueBy}}",
        "爭議詳情：\n{{link}}",
      ),
    },
    StaffDisputeDecided: {
      subject: "爭議已有結果：{{customer}} 的 {{amount}}",
      body: paragraphs(
        "{{customer}} 對透過 {{provider}} 的付款 {{payment}} 中的 {{amount}} 提出的爭議已有結果。",
        "{{event}}",
        "爭議詳情：\n{{link}}",
      ),
    },
    StaffRefundFailed: {
      subject: "退款失敗：{{customer}}",
      body: paragraphs(
        "{{customer}} 未收到一筆退款：{{event}}",
        "相關入帳會保留，直到您處理為止。付款詳情：\n{{link}}",
      ),
    },
    StaffDelivery: {
      subject: "{{customer}} 的電子帳單：{{event}}",
      body: paragraphs(
        "{{event}}",
        "客戶：{{customer}}",
        given("reason", "存取點的答覆：{{reason}}"),
        "帳單詳情：\n{{link}}",
      ),
    },
    StaffServer: {
      subject: "{{event}}",
      body: paragraphs("{{event}}", "wsctl 每分鐘都會從其所在的機器嘗試連線到該伺服器。最新結果請見：\n{{link}}"),
    },
    StaffMailReturned: {
      subject: "寄往 {{email}} 的郵件被退回",
      body: paragraphs(
        "有一封郵件無法送達 {{email}}。",
        given("customer", "客戶：{{customer}}"),
        "郵件伺服器的答覆：{{reason}}",
        "寄往該地址的郵件很可能沒有人閱讀。一個月內，該地址再有郵件退回，將不再通知您。郵件詳情：\n{{link}}",
      ),
    },
    StaffCampaignHalted: {
      subject: "郵件活動已停止：{{event}}",
      body: paragraphs(
        "郵件活動「{{event}}」沒有繼續寄送。",
        "原因：{{reason}}",
        "問題解決後，您可以在此開始或繼續寄送：\n{{link}}",
      ),
    },
    StaffVisitorBlocked: {
      subject: "以 {{email}} 登入失敗次數過多",
      body: paragraphs(
        "網路 {{network}} 中有人多次嘗試登入員工後台均告失敗，最近一次使用的是 {{email}}。",
        "在 {{until}} 之前，任何人都無法從該網路使用密碼登入。",
        "如果不是您或同事所為，請查看該網路的其他存取，並在必要時延長封鎖時間：\n{{link}}",
      ),
    },
    StaffEvent: {
      subject: "事件：{{event}}",
      body: paragraphs("{{event}}", "{{details}}", given("link", "請在此查看：\n{{link}}")),
    },
  },
  action: {
    accept_invitation: "接受邀請",
    see_members: "開啟成員清單",
    see_accounts: "開啟帳戶清單",
    answer: "回覆",
    check_details: "核對資料",
    choose_password: "設定密碼",
    keep_second_step: "保留兩步驟驗證",
    take_back: "撤回變更",
    see_password: "查看密碼",
    confirm_address: "確認電子郵件",
    open: "開啟",
    pay: "立即付款",
    rate: "評價服務",
    see_account: "開啟帳戶",
    see_issue: "查看詳情",
    see_blocks: "查看封鎖的網路",
    see_commissions: "查看佣金",
    see_customer: "開啟客戶",
    see_day: "查看每日工作",
    replace_key: "更換金鑰",
    see_differences: "查看差異",
    see_dispute: "開啟爭議",
    see_domain: "查看網域",
    order_domain: "註冊網域",
    order_product: "立即訂購",
    see_failures: "查看失敗的工作",
    see_invoice: "查看帳單",
    see_credit: "查看餘額",
    see_notes: "查看備註",
    see_order: "開啟訂單",
    see_payment: "開啟付款",
    see_pay_methods: "查看付款方式",
    see_project: "查看專案",
    see_files: "檢視檔案",
    see_quote: "查看報價單",
    see_service: "查看服務",
    see_services: "查看服務",
    see_mail: "查看郵件",
    see_campaign: "開啟郵件活動",
    see_servers: "查看伺服器",
    see_statement: "查看對帳單",
    see_ticket: "開啟工單",
    see_todo: "開啟待辦事項",
    see_view: "開啟檢視",
    sign_in: "登入",
    see_sign_ins: "查看登入情況",
  },
  greeting: (name) => (name === null ? "您好！" : `${name}，您好！`),
  signature: (company) => `此致\n${company}`,
  border: "請在此行上方填寫您的回覆",
  refusal: {
    unreadable: "無法讀取這封郵件。",
    too_large: "這封郵件太大。",
    no_sender: "這封郵件沒有寫明寄件人。",
    empty: "這封郵件沒有內容。",
    no_department: "這裡沒有這個電子郵件地址。",
    customers_only: "此地址只接收客戶的郵件。",
    replies_only: "此地址只接收對現有工單的回覆。請透過我們的網站與我們聯絡。",
    ticket_closed: "此工單已關閉。請另寫一封新郵件，主旨中不要帶有它的編號。",
  },
  trial: { subject: "來自 wsctl 的郵件", body: letter("wsctl 透過 {{way}} 寄送了這封郵件。一切正常。") },
  item: (description, amount) => `${description}：${amount}`,
  changed: (what, before, after) => `${what}：${before} → ${after}`,
  findings: { taken: "已採用：", open: "等待您決定：", more: "頁面上還有更多。" },
  fault: "wsctl 發生錯誤；詳情見程式記錄",
  undelivered: (failed, of) => `${of} 封郵件中有 ${failed} 封未送達`,
  repriced: ({ cycle, next, now }) => (cycle === null ? `${next}（原為 ${now}）` : `${next}（原為 ${now}，${cycle}）`),
  renewal: {
    automatic: (price) => `付款後網域即會續約，費用為 ${price}。`,
    paid: "續約款項已支付，我們會為您辦理續約，您無需任何操作。",
    off: "自動續約已關閉。如果您想保留該網域，請及時續約。",
  },
  ending: {
    news: "您收到此郵件，是因為您選擇了接收最新消息和優惠資訊。您可以在此取消訂閱：",
    following: "您可以在此選擇傳送哪些通知、傳送給誰：",
    follower: "您收到此郵件，是因為您訂閱了我們的網路狀態。您可以在此取消訂閱：",
  },
  reports: {
    entries: "筆數",
    tooLarge: "檔案過大，無法隨郵件寄送",
  },
  signInChange: {
    password: "您的密碼已變更",
    password_removed: "您的密碼已移除，今後登入無需密碼",
    mail_codes_on: "已開啟郵件驗證碼登入",
    mail_codes_off: "已關閉郵件驗證碼登入，也無法再透過郵件設定新密碼",
    notices: "根據「登入與安全」中的選擇，您今後收到的登入相關郵件會減少",
    authenticator_added: "已設定驗證器",
    authenticator_removed: "驗證器已移除",
    passkey_added: "已新增一個通行金鑰",
    passkey_removed: "已移除一個通行金鑰",
    identity_added: "已連結另一項服務的帳戶，您可以用它登入",
    identity_removed: "已解除另一項服務帳戶的連結",
    application_allowed:
      "您已允許我們的一個應用程式在您使用此處的登入資訊登入時取得您的身分。您可以在「登入與安全」中撤銷此授權。",
    recovery_codes: "已產生新的復原碼，舊的復原碼不再有效",
    recovery_code_used: "有人使用您的一個復原碼登入",
    second_steps_removed: "您的兩步驟驗證已被取消，現在僅憑密碼即可登入",
    let_in: "您的另一台裝置放行了一個瀏覽器，未經第二步驗證",
  },
  disputeOutcome: {
    won: "爭議已勝訴，款項歸您所有。",
    takenBack: "爭議已敗訴。付款已從帳簿中移除，它所支付的帳單需要重新付款。",
    refunded: "爭議已敗訴。付款平台會退回款項，並記為退款。",
    left: "爭議已敗訴，但由於部分款項先前已退還、客戶只取回了一部分，或由此產生的餘額已被使用，付款仍在帳簿中。請在付款頁面決定如何處理。",
  },
  sample: {
    customer: "陳曉",
    message: "感謝您的來信。\n\n我們已檢查並處理，現在一切恢復正常。",
    name: "陳曉",
    product: "網站代管 M",
    project: "網站改版",
    status: "進行中",
    reason: "逾期未付款",
    event: "優先順序：中 → 高",
    rule: "一天無人回覆",
    subject: "關於我的網站的問題",
  },
};
