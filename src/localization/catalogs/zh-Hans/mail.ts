import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";
import { templates } from "./templates.ts";

const service = "{{product}}{{#domain}}（{{domain}}）{{/domain}}";
const paidMeanwhile = "如果您已付款，请忽略此邮件。";

export const mail: Messages["mail"] = {
  ...templates,
  draft: {
    Welcome: {
      subject: "欢迎使用 {{company}}",
      body: letter("感谢您注册账户。", "您可以使用邮箱 {{email}} 在此登录：\n{{link}}"),
    },
    VerifyEmail: {
      subject: "请验证您的电子邮箱",
      body: letter(
        "请在 24 小时内打开以下链接，验证您的电子邮箱：\n{{link}}",
        "如果这不是您本人的操作，请忽略此邮件。",
      ),
    },
    ResetPassword: {
      subject: "重置您的密码",
      body: letter(
        "我们收到了重置您 {{company}} 账户密码的请求。如果是您本人的操作，请在 1 小时内在此设置新密码：\n{{link}}",
        "如果不是您本人的操作，请忽略此邮件，您的密码不会改变。",
      ),
    },
    SignInCode: {
      subject: "您的 {{company}} 验证码",
      body: letter(
        "您可以用此验证码登录 {{company}}，或在那里设置新密码：\n{{code}}",
        "验证码 10 分钟内有效，且仅限申请时使用的浏览器。请勿告诉任何人，{{company}} 的员工不会向您索要。",
        "设备：{{device}}\n网络地址：{{origin}}",
        "如果您没有申请验证码，可以忽略此邮件。没有验证码，任何人都无法登录。",
      ),
    },
    AccountCode: {
      subject: "您的 {{company}} 验证码",
      body: letter(
        "您可以用此验证码确认邮箱，以便在 {{company}} 新建账户：\n{{code}}",
        "验证码 10 分钟内有效，且仅限申请时使用的浏览器。请勿告诉任何人，{{company}} 的员工不会向您索要。",
        "设备：{{device}}\n网络地址：{{origin}}",
        "如果您不需要账户，可以忽略此邮件。没有验证码，不会新建账户。",
      ),
    },
    PhoneCode: {
      subject: "您与 {{company}} 通话的验证码",
      body: letter(
        "有人正在与 {{company}} 通话，并自称是您。如果是您本人，请现在报出此验证码：\n{{code}}",
        "验证码 10 分钟内有效，仅可使用一次。如果您没有致电我们，无论谁索要，都请勿告知，并请通知我们。",
      ),
    },
    MailCodesOff: {
      subject: "{{company}}：未发送邮件验证码",
      body: letter(
        "有人在 {{company}} 为您的电子邮箱申请了邮件验证码。您已关闭这种登录方式，因此没有发送验证码。",
        "请使用密码、通行密钥或已关联的服务登录。如果这些方式都无法使用，请联系我们，我们会协助您。",
        "设备：{{device}}\n网络地址：{{origin}}",
        "如果不是您本人的操作，则无需处理。没有人登录成功。",
      ),
    },
    SignInServiceOff: {
      subject: "{{company}}：不再支持使用 {{signInService}} 登录",
      body: letter(
        "您无法再使用 {{signInService}} 账户登录 {{company}}。您在 {{company}} 的账户保持不变。",
        "登录时请输入电子邮箱 {{email}}，我们会通过邮件向您发送验证码：\n{{link}}",
        "登录后，您也可以在“安全”中设置密码或通行密钥。",
      ),
    },
    PasswordLocked: {
      subject: "{{company}}：错误密码次数过多",
      body: letter(
        "有人在 {{company}} 为您的电子邮箱多次输入错误密码，因此在 {{until}} 之前，不再接受来自该处的密码。其他登录方式仍可使用。",
        "设备：{{device}}\n网络地址：{{origin}}",
        "如果不是您本人的操作，则无需处理。没有人登录成功。",
      ),
    },
    SecondStepLocked: {
      subject: "{{company}}：错误验证码次数过多",
      body: letter(
        "有人在 {{company}} 通过了您登录的第一步，随后在第二步多次输入错误的验证码。因此在 {{until}} 之前，不再接受来自该处的验证码。没有人登录成功。",
        "设备：{{device}}\n网络地址：{{origin}}",
        "如果是您本人，则无需任何操作。如果不是，则可能有人知道您的密码。请设置新密码：\n{{link}}",
      ),
    },
    SecondStepsEnding: {
      subject: "您的 {{company}} 两步验证将于 {{until}} 取消",
      body: letter(
        "有人以设备丢失为由，请我们的员工取消您在 {{company}} 登录时的第二步验证。它将于 {{until}} 取消，此后仅凭密码即可登录。",
        "如果不是您本人的操作，则可能有人知道您的密码。请在此保留第二步验证，然后更换密码：\n{{link}}",
        "如果您在此之前使用第二步验证登录，它也会保留。",
      ),
    },
    Invitation: {
      subject: "您的 {{company}} 账户",
      body: letter(
        "我们已为您创建了 {{company}} 账户。请使用邮箱 {{email}} 登录。",
        "请在 7 天内在此设置密码：\n{{link}}",
      ),
    },
    AccountInvitation: {
      subject: "邀请您加入 {{customer}} 的账户",
      body: letter(
        "{{customer}} 邀请您加入其在 {{company}} 的账户。",
        "请在 7 天内打开以下链接接受邀请。如果您已能登录 {{company}}，登录方式保持不变：\n{{link}}",
        "如果您不清楚这份邀请的来由，请忽略此邮件。",
      ),
    },
    InvitationDeclined: {
      subject: "{{invited}} 拒绝了邀请",
      body: letter(
        "{{invited}} 不加入 {{customer}} 在 {{company}} 的账户。",
        "邀请已失效。您可以在成员列表中重新发送邀请。",
      ),
    },
    InvitationWanted: {
      subject: "{{invited}} 申请新的邀请",
      body: letter(
        "{{invited}} 想接受加入 {{customer}} 账户的邀请，但邀请已过期。",
        "您可以在成员列表中重新发送邀请：\n{{link}}",
        "如果您不再需要对方加入，无需任何操作。",
      ),
    },
    PermissionsRequested: {
      subject: "{{member}} 申请更多权限",
      body: letter(
        "{{member}} 希望在 {{customer}} 的账户中获得更多权限。",
        "权限：{{permissions}}\n期限：{{time}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "您可以在 7 天内同意或拒绝：\n{{link}}",
        "如果您不处理，一切保持不变。",
      ),
    },
    PermissionsGranted: {
      subject: "您在 {{customer}} 的账户中获得了新权限",
      body: letter(
        "您现在在 {{customer}} 于 {{company}} 的账户中拥有以下权限：{{permissions}}。{{#until}}有效期至 {{until}}。{{/until}}",
        "您可以在此处继续：\n{{link}}",
      ),
    },
    PermissionsDeclined: {
      subject: "{{customer}} 的账户：权限申请未获同意",
      body: letter(
        "您在 {{customer}} 于 {{company}} 的账户中未获得以下权限：{{permissions}}。",
        "您现有的权限保持不变。",
      ),
    },
    OwnerChanged: {
      subject: "{{customer}} 的账户已更换所有者",
      body: letter(
        "{{customer}} 在 {{company}} 的账户现在归 {{owner}} 所有。",
        "原所有者的付款方式已删除。添加新的付款方式之前不会自动扣款，新账单需要手动支付。",
        "如果您对此并不知情，请立即与我们联系。",
      ),
    },
    AccountsMerged: {
      subject: "您在 {{company}} 的两个账户已合并",
      body: letter(
        "{{other}} 在 {{company}} 的账户（{{email}}）现已并入 {{customer}} 的账户。其服务、域名、账单和工单都在该账户中，原先可访问其中任一账户的人现在可访问全部内容。",
        "如果您对此并不知情，请立即与我们联系。",
      ),
    },
    AccountsSplit: {
      subject: "您在 {{company}} 的账户已重新独立",
      body: letter(
        "{{customer}} 在 {{company}} 的账户与 {{other}} 的账户（{{email}}）已重新拆分。服务、域名、账单和工单已各归原账户，合并前只能访问其中一个账户的人，现在又只能访问该账户。",
        "如果您对此并不知情，请立即与我们联系。",
      ),
    },
    AccountOffered: {
      subject: "{{owner}} 希望将 {{customer}} 的账户转让给您",
      body: letter(
        "{{owner}} 希望将 {{customer}} 在 {{company}} 的账户转让给您。",
        "您接受后，账户即归您所有。您可以在 {{until}} 前在此接受或拒绝：\n{{link}}",
      ),
    },
    OfferDeclined: {
      subject: "{{invited}} 不接受账户转让",
      body: letter(
        "{{invited}} 不接受 {{customer}} 在 {{company}} 的账户转让。",
        "账户仍归您所有。您可以将账户转让给其他成员。",
      ),
    },
    AccountClosed: {
      subject: "{{customer}} 的账户已关闭",
      body: letter(
        "{{customer}} 在 {{company}} 的账户已关闭。任何人都无法再登录，也不会再产生费用。",
        "如果您对此并不知情，请立即与我们联系。我们可以重新开启账户。",
      ),
    },
    SignatureWanted: {
      subject: "待签署：{{file}}",
      body: letter(
        "请签署“{{file}}”并发回给我们。",
        given("dueOn", "截止日期为 {{dueOn}}。"),
        "您可以在此下载文件并上传已签署的文件：\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "您的登录邮箱已更改",
      body: letter(
        "您现在使用 {{email}} 登录 {{company}}，不再使用此邮箱。",
        "如果这不是您本人的操作，可能有他人能够以您的名义登录，请立即与我们联系。",
      ),
    },
    EmailReplaced: {
      subject: "您的登录邮箱已更改",
      body: letter(
        "您现在使用 {{email}} 登录 {{company}}，不再使用此邮箱。",
        "如果这不是您本人的操作，请在 {{until}} 之前在此撤回。撤回后，所有设备都会退出登录，您需要设置新密码：\n{{link}}",
      ),
    },
    SignInChanged: {
      subject: "您在 {{company}} 的登录方式已更改",
      body: letter(
        "{{change}}",
        "如果这不是您本人的操作，可能有他人能够以您的名义登录。请立即设置新密码，并与我们联系。",
      ),
    },
    NewSignIn: {
      subject: "{{company}} 有新的登录",
      body: letter(
        "有人使用您此前未在 {{company}} 用过、或自所有位置退出登录以来尚未用过的浏览器，以您的名义登录。",
        "时间：{{at}}\n设备：{{device}}\n网络地址：{{origin}}",
        "如果是您本人，则无需任何操作。如果不是，请立即设置新密码，并在其他所有位置退出登录：\n{{link}}",
      ),
    },
    AddressChanged: {
      subject: "您的电子邮箱已更改",
      body: letter(
        "原先使用此邮箱的 {{company}} 账户现已改用 {{email}}。今后我们不会再向旧邮箱发送邮件。",
        "如果这不是您本人的操作，可能有他人进入了该账户，请立即与我们联系。",
      ),
    },
    OrderConfirmation: {
      subject: "您的订单 {{order}}",
      body: letter(
        "感谢您的订购。订单 {{order}} 的内容如下：",
        "{{items}}",
        "合计：{{total}}",
        given("link", "您可以在此查看账单：\n{{link}}"),
      ),
    },
    OrderCancelled: {
      subject: "您的订单 {{order}} 已取消",
      body: letter("您的订单 {{order}} 已取消。", given("message", "{{message}}"), "您可以在此查看订单：\n{{link}}"),
    },
    InvoiceCreated: {
      subject: "账单 {{invoice}}",
      body: letter(
        "您的账单 {{invoice}} 内容如下：",
        "{{items}}",
        "合计：{{total}}\n待付金额：{{balance}}\n付款期限：{{dueOn}}",
        "您可以在此查看并支付账单：\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "提醒：账单 {{invoice}} 将于 {{dueOn}} 到期",
      body: letter(
        "账单 {{invoice}} 将于 {{dueOn}} 到期，待付金额为 {{balance}}。",
        "您可以在此付款：\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "账单 {{invoice}} 已逾期",
      body: letter(
        "账单 {{invoice}} 已于 {{dueOn}} 到期，但尚未付款。这是第 {{notice}} 次逾期通知。",
        "待付金额：{{balance}}\n已逾期：{{daysLate}}",
        given("suspendOn", "如果届时仍未收到付款，您的服务将于 {{suspendOn}} 暂停。"),
        "请尽快付款，以免服务中断：\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "已收到账单 {{invoice}} 的付款",
      body: letter("感谢您的付款。账单 {{invoice}}（{{total}}）已付清。", "您可以在此查看账单：\n{{link}}"),
    },
    PaymentPending: {
      subject: "{{invoice}} 的付款正在处理中",
      body: letter(
        "您为 {{invoice}} 支付的款项正在处理中，可能需要几天才能到账。",
        "金额：{{balance}}",
        "您无需进行任何操作，也请不要重复付款。款项到账或付款失败时，我们会通过邮件通知您。我们会等待至 {{awaitedUntil}}，在此之前不会发送付款提醒。",
        "您可以在此查看进度：\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "扣款失败：{{invoice}}",
      body: letter(
        "您为 {{invoice}} 支付的款项未能成功。",
        "待付金额：{{balance}}\n付款期限：{{dueOn}}",
        "请检查该付款方式，或在此付款：\n{{link}}",
      ),
    },
    ChargeAhead: {
      subject: "我们将于 {{day}} 为 {{invoice}} 扣款 {{balance}}",
      body: letter(
        "我们将于 {{day}} 自动为 {{invoice}} 扣款。",
        "金额：{{balance}}\n付款方式：{{description}}",
        "如果您想用其他方式付款，可在此之前在这里办理：\n{{link}}",
      ),
    },
    ChargeImpossible: {
      subject: "{{invoice}} 没有可扣款的付款方式",
      body: letter(
        "我们本想自动为 {{invoice}} 扣款，但没有为此保存任何付款方式。",
        "待付金额：{{balance}}\n付款期限：{{dueOn}}",
        "请在此付款。您也可以在那里保存一种付款方式，供下次使用：\n{{link}}",
      ),
    },
    PayMethodEnding: {
      subject: "您的卡 {{description}} 将于本月到期",
      body: letter(
        "您的卡 {{description}} 有效期至 {{validUntil}}。此后我们将无法再用它为续费扣款。",
        "如果银行已给您寄来新卡，请在此添加新卡或填写新的有效期：\n{{link}}",
      ),
    },
    PaymentReminder: {
      subject: "付款提醒：{{invoice}}",
      body: letter(
        "以下账单仍有款项未付：{{invoice}}。",
        details(["待付金额：", "balance"], ["付款期限：", "dueOn"], ["已逾期：", "daysLate"]),
        given(
          "awaitedUntil",
          "按照约定，我们会等待您在 {{awaitedUntil}} 前付款。在此之前不会暂停服务，也不会再发送提醒。",
        ),
        given("link", "您可以在此付款：\n{{link}}"),
        paidMeanwhile,
      ),
    },
    PaymentRequested: {
      subject: "合并付款：{{invoice}}",
      body: letter(
        "您可以一次付清以下账单：{{invoice}}。",
        "应付总额：{{balance}}\n最早付款期限：{{dueOn}}",
        "您可以在此付款：\n{{link}}",
      ),
    },
    PaymentShared: {
      subject: "{{customer}} 的账单：{{invoice}}",
      body: letter(
        "{{customer}} 请您代为支付：{{invoice}}。",
        given("message", "{{message}}"),
        "应付金额：{{balance}}\n付款期限：{{dueOn}}",
        "{{validUntil}} 之前，您无需账户即可在此付款：\n{{link}}",
      ),
    },
    SharedPaid: {
      subject: "已收到 {{invoice}} 的付款",
      body: letter("感谢您的付款。{{customer}} 的 {{invoice}}（{{total}}）已付清。"),
    },
    PaymentRefunded: {
      subject: "账单 {{invoice}} 的退款",
      body: letter(
        "我们已退还您为账单 {{invoice}} 支付的 {{amount}}。款项可能需要几天才能到账。",
        "您可以在此查看账单：\n{{link}}",
      ),
    },
    PaymentCredited: {
      subject: "账单 {{invoice}} 的款项已转为余额",
      body: letter(
        "我们已将您为账单 {{invoice}} 支付的 {{amount}} 转入您的账户余额，可用于支付其他账单。",
        "您可以在此查看账单：\n{{link}}",
      ),
    },
    PaymentRecorded: {
      subject: "已收到付款：{{amount}}{{#invoice}}（账单 {{invoice}}）{{/invoice}}",
      body: letter(
        "感谢您的付款。我们已收到 {{amount}}。",
        "日期：{{day}}\n交易号：{{reference}}{{#invoice}}\n账单：{{invoice}}{{/invoice}}{{#credit}}\n当前余额：{{credit}}{{/credit}}",
        "您可以在此查看当月的全部收支：\n{{link}}",
      ),
    },
    PayoutRecorded: {
      subject: "已向您付款：{{amount}}",
      body: letter(
        "我们已向您支付 {{amount}}。",
        "日期：{{day}}\n交易号：{{reference}}{{#credit}}\n当前余额：{{credit}}{{/credit}}",
        "您可以在此查看当月的全部收支：\n{{link}}",
      ),
    },
    CreditChanged: {
      subject: "您的余额有变动：{{amount}}",
      body: letter(
        "我们已调整您的账户余额。",
        "变动：{{amount}}\n原因：{{reason}}\n当前余额：{{credit}}",
        "您可以在此查看全部变动：\n{{link}}",
      ),
    },
    CreditNoteIssued: {
      subject: "账单 {{invoice}} 的贷项通知单 {{note}}",
      body: letter(
        "这是金额为 {{total}} 的贷项通知单 {{note}}，用于更正账单 {{invoice}}。",
        "原因：{{reason}}",
        "您可以在此查看账单：\n{{link}}",
      ),
    },
    DebitNoteIssued: {
      subject: "账单 {{invoice}} 的借项通知单 {{note}}",
      body: letter(
        "这是金额为 {{total}} 的借项通知单 {{note}}，计入账单 {{invoice}}。",
        "原因：{{reason}}",
        "待付金额：{{balance}}\n付款期限：{{dueOn}}",
        "您可以在此查看并支付账单：\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `您的服务已开通：${service}`,
      body: letter(
        `您的服务 ${service} 已开通。`,
        details(
          ["服务器：", "server"],
          ["IP 地址：", "ip"],
          ["域名服务器：", "nameservers"],
          ["用户名：", "username"],
          ["密码：", "password"],
        ),
        "您可以在此管理服务：\n{{link}}",
      ),
    },
    ServicePassword: {
      subject: `新密码：${service}`,
      body: letter(`您的服务 ${service} 已设置新密码。`, "以下链接可显示一次新密码，有效期至 {{until}}：\n{{link}}"),
    },
    MailboxSettings: {
      subject: "邮箱：{{mailbox}}",
      body: letter(
        "邮箱 {{mailbox}} 已创建。邮件程序需要以下设置。",
        details(["用户名：", "mailbox"], ["服务器：", "server"]),
        "收件：IMAP，端口 993，SSL/TLS\n发件：SMTP，端口 465，SSL/TLS",
        "密码请向创建邮箱的人索取。",
      ),
    },
    ServiceSuspended: {
      subject: `服务已暂停：${service}`,
      body: letter(
        `您的服务 ${service} 已暂停。`,
        "原因：{{reason}}",
        given("resumesOn", "服务将于 {{resumesOn}} 恢复。"),
        "您可以在此查看详情：\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `服务已恢复：${service}`,
      body: letter(`您的服务 ${service} 已恢复。`, "您可以在此管理服务：\n{{link}}"),
    },
    ServiceChanged: {
      subject: `服务已变更：${service}`,
      body: letter(
        `您的服务已变更，现在为 ${service}。{{#price}}价格为 {{price}}（{{cycle}}）。{{/price}}`,
        "您可以在此管理服务：\n{{link}}",
      ),
    },
    PricesChanged: {
      subject: "{{day}} 起的新价格",
      body: letter(
        "自 {{day}} 起，以下价格将有调整：",
        "{{items}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "新价格自该日或之后的首次续费起适用。已付费用不受影响。",
        "您可以在此查看服务和域名：\n{{link}}",
      ),
    },
    UsageWarning: {
      subject: `已使用包含用量的 {{share}}：${service}`,
      body: letter(
        `您的服务 ${service} 已使用每月包含用量的 {{share}}。`,
        "{{metric}}：{{used}}\n已包含：{{included}}",
        "超出部分按套餐单价计费，并计入月末之后的账单。",
        "您可以在此查看用量并设置上限：\n{{link}}",
      ),
    },
    UsageLimitReached: {
      subject: `已达到用量上限：${service}`,
      body: letter(
        `您的服务 ${service} 本月的用量费用已达到您设置的上限。`,
        "目前费用：{{amount}}\n上限：{{limit}}",
        "服务仍会继续运行，后续用量照常计费。您可以在此修改上限，或设置在达到上限时暂停服务：\n{{link}}",
      ),
    },
    CancellationReceived: {
      subject: `已收到您的取消申请：${service}`,
      body: letter(
        `我们已收到您对 ${service} 的取消申请。{{#endsOn}}服务可使用至 {{endsOn}}，之后将连同所有数据一并删除。{{/endsOn}}{{^endsOn}}服务及其所有数据正在删除。{{/endsOn}}`,
        "如果这不是您的本意，请立即联系我们：\n{{link}}",
      ),
    },
    ServiceEnding: {
      subject: `服务即将终止：${service}`,
      body: letter(
        `您的服务 ${service} 可使用至 {{endsOn}}，之后将连同所有数据一并删除。`,
        given("reason", "原因：{{reason}}"),
        "请在此之前保存您需要的内容。如有疑问，请联系我们：\n{{link}}",
      ),
    },
    LastDayAhead: {
      subject: `{{endsOn}} 到期：${service}`,
      body: letter(
        `您的服务 ${service} 可使用至 {{endsOn}}，之后将连同所有数据一并删除。`,
        given("change", "如需继续使用，请在此之前更换套餐：\n{{change}}"),
        "请在此之前保存您需要的内容。您的服务在这里：\n{{link}}",
      ),
    },
    ServiceEnded: {
      subject: `服务已终止：${service}`,
      body: letter(`您的服务 ${service} 已终止，不会再产生费用。`, "如需再次使用或有任何疑问，请联系我们。"),
    },
    HoldingsGiven: {
      subject: "已转移给其他客户：{{holdings}}",
      body: letter(
        "我们已将以下内容从您的账户转移给其他客户：{{holdings}}。",
        "今后不再向您收费。您的账单仍保留在您的账户中。",
        "如果您不知道此事，请联系我们。",
      ),
    },
    HoldingsTaken: {
      subject: "已转移到您的账户：{{holdings}}",
      body: letter("我们已将以下内容转移到您的账户：{{holdings}}。", "今后由您付费。您可以在此查看详情：\n{{link}}"),
    },
    DomainRegistered: {
      subject: "域名 {{domain}} 已注册",
      body: letter(
        "域名 {{domain}} 已为您注册{{#expiresOn}}，有效期至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理域名：\n{{link}}",
      ),
    },
    TransferCodeMissing: {
      subject: "转入域名 {{domain}} 需要转移码",
      body: letter(
        "收到转移码后，域名 {{domain}} 即可开始转入。转移码由原注册商提供，也称授权码、Auth Code 或 EPP Code。域名在原注册商处不能处于锁定状态。",
        "您可以在此填写转移码：\n{{link}}",
      ),
    },
    DomainTransferBegun: {
      subject: "域名 {{domain}} 已开始转入",
      body: letter(
        "我们已申请将域名 {{domain}} 转入，可能需要几天时间。原注册商可能会发邮件请您确认。",
        "转入完成后我们会通知您。您可以在此查看进展：\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "域名 {{domain}} 已转入",
      body: letter(
        "域名 {{domain}} 已转入我们这里{{#expiresOn}}，有效期至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理域名：\n{{link}}",
      ),
    },
    DomainTransferFailed: {
      subject: "域名 {{domain}} 转入失败",
      body: letter(
        "域名 {{domain}} 未能转入。{{#reason}}注册商给出的原因：\n{{reason}}{{/reason}}",
        "常见的原因是域名在原注册商处仍处于锁定状态，或转移码已失效。问题解决后，您可以用新的转移码重新开始转入。",
        "您可以在此操作：\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "域名 {{domain}} 已续费",
      body: letter(
        "域名 {{domain}} 已续费{{#expiresOn}}，有效期延至 {{expiresOn}}{{/expiresOn}}。",
        "您可以在此管理域名：\n{{link}}",
      ),
    },
    DomainFree: {
      subject: "域名 {{domain}} 可以注册了",
      body: letter(
        "您关注的域名 {{domain}} 当时已被注册，现在可以注册了。先下单者先得。",
        "您可以在此注册：\n{{link}}",
        "此域名只通知这一次。如果被他人抢先注册，您可以重新开启通知。",
      ),
    },
    DomainExpiring: {
      subject: "域名 {{domain}} 将于 {{expiresOn}} 到期",
      body: letter(
        "域名 {{domain}} 的注册有效期至 {{expiresOn}}。",
        "{{renewal}}",
        given("link", "您可以在此管理域名：\n{{link}}"),
      ),
    },
    DomainExpired: {
      subject: "域名 {{domain}} 已到期",
      body: letter(
        "域名 {{domain}} 已于 {{expiresOn}} 到期。使用该域名的网站和邮箱可能已无法使用。",
        "在 {{renewableUntil}} 之前您仍可续费。逾期后域名可能丢失，并可被他人注册。",
        "{{renewal}}",
        given("link", "您可以在此管理域名：\n{{link}}"),
      ),
    },
    DomainEnded: {
      subject: "域名 {{domain}} 已无法续费",
      body: letter(
        "域名 {{domain}} 已于 {{expiresOn}} 到期，且未及时续费。我们已无法再为您续费。",
        "注册局释放该域名后，任何人都可以注册。",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter("我们已收到您的请求 {{ticket}}，会尽快答复。", given("link", "您可以在此查看进展：\n{{link}}")),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter("您的请求 {{ticket}} 有新回复：", "{{message}}", given("link", "您可以在此回复：\n{{link}}")),
    },
    TicketFee: {
      subject: "{{subject}}",
      body: letter(
        "关于您的请求 {{ticket}}，您接受后我们即可开始以下工作：",
        "{{description}}\n上限：{{total}}\n有效期至：{{validUntil}}",
        given("link", "您可以在这里接受或拒绝：\n{{link}}"),
      ),
    },
    TicketLink: {
      subject: "{{subject}}",
      body: letter(
        "这是您的请求 {{ticket}} 的新链接，有效期至 {{validUntil}}。之前的链接已失效。",
        given("link", "{{link}}"),
      ),
    },
    TicketClosed: {
      subject: "{{subject}}",
      body: letter(
        "由于一段时间未收到您的回复，我们已关闭您的请求 {{ticket}}。如果问题尚未解决，直接回复此邮件即可重新打开。",
        given("link", "您可以在此查看全部消息：\n{{link}}"),
        given("opinion", "您对我们的帮助满意吗？欢迎在此告诉我们：\n{{opinion}}"),
      ),
    },
    TicketOpinion: {
      subject: "您对我们的帮助满意吗？{{subject}}",
      body: letter(
        "我们已关闭您的请求 {{ticket}}。您对我们的帮助满意吗？",
        given("link", "只需一分钟即可告诉我们：\n{{link}}"),
      ),
    },
    MailRefused: {
      subject: "您的邮件未被接收",
      body: letter("您的邮件{{#subject}}“{{subject}}”{{/subject}}未被接收，没有人看到它。", "{{reason}}"),
    },
    IssueTold: {
      subject: "{{status}}：{{subject}}",
      body: letter(
        "“{{subject}}”有新进展：{{status}}",
        "{{message}}",
        given("until", "预计结束：{{until}}"),
        given("link", "全部进展见此处：\n{{link}}"),
      ),
    },
    WorkAhead: {
      subject: "计划维护：{{subject}}",
      body: letter(
        "我们将在以下时间维护网络。",
        "开始：{{at}}{{#until}}\n预计结束：{{until}}{{/until}}",
        "{{message}}",
        given("link", "详情见此处：\n{{link}}"),
      ),
    },
    IssueSummary: {
      subject: "事件总结：{{subject}}",
      body: letter(
        "该事件已经结束。以下是原因和我们采取的措施：",
        "{{message}}",
        given("link", "各项措施和全部进展见此处：\n{{link}}"),
      ),
    },
    StockWaitInvited: {
      subject: "请确认：{{product}} 的到货通知",
      body: letter(
        "有人请我们在 {{product}} 到货时通知此地址。如果是您本人，请在 {{validUntil}} 前打开此链接：\n{{link}}",
        "如果不是您本人，请忽略此邮件，我们不会再发送。",
      ),
    },
    StockArrived: {
      subject: "{{product}} 已到货",
      body: letter(
        "{{product}} 已到货，并为您保留至 {{until}}。",
        "您可以在此订购：\n{{link}}",
        "逾期后将保留给下一位登记者。",
      ),
    },
    FollowerInvited: {
      subject: "请确认：{{company}} 的网络状态通知",
      body: letter(
        "有人请我们向此地址发送网络通知。如果是您本人，请在 {{validUntil}} 前打开此链接：\n{{link}}",
        "如果不是您本人，请忽略此邮件，我们不会再发送。",
      ),
    },
    QuoteDelivered: {
      subject: "报价单 {{quote}}：{{subject}}",
      body: letter(
        "我们为您准备了一份报价单：{{subject}}",
        "{{items}}",
        "合计：{{total}}\n有效期至：{{validUntil}}",
        given("link", "您可以在此查看并接受报价单：\n{{link}}"),
      ),
    },
    QuoteShared: {
      subject: "{{customer}} 的报价单 {{quote}}：{{subject}}",
      body: letter(
        "{{customer}} 有一份订单等待决定：{{subject}}",
        given("message", "{{message}}"),
        "{{items}}",
        "合计：{{total}}\n有效期至：{{validUntil}}",
        given("link", "您可以在此查看并接受报价单：\n{{link}}"),
      ),
    },
    QuoteEnding: {
      subject: "报价单 {{quote}} 有效期至 {{validUntil}}：{{subject}}",
      body: letter(
        "我们的报价单即将到期：{{subject}}",
        "{{items}}",
        "合计：{{total}}\n有效期至：{{validUntil}}",
        given("link", "您可以在此查看并接受报价单：\n{{link}}"),
      ),
    },
    QuoteAccepted: {
      subject: "报价单 {{quote}} 已接受：{{subject}}",
      body: letter(
        "感谢您接受报价单 {{quote}}。约定内容如下：{{subject}}",
        "{{items}}",
        `合计：{{total}}\n${details(["预付款：", "deposit"], ["余款：", "rest"])}`,
        "{{#deposit}}接下来：预付款的付款期限为 {{dueOn}}，余款为 {{restOn}}。两份账单会分别通过邮件发送给您。{{/deposit}}{{^deposit}}接下来：账单会另外通过邮件发送给您，付款期限为 {{dueOn}}。{{/deposit}}",
        "您可以在此查看并支付账单：\n{{link}}",
      ),
    },
    QuoteMessage: {
      subject: "报价单 {{quote}}：{{actor}} 的回复",
      body: letter(
        "{{actor}} 就报价单“{{subject}}”给您留言：",
        "{{message}}",
        "您可以在此查看报价单并回复：\n{{link}}",
      ),
    },
    ProjectMessage: {
      subject: "{{project}}：{{actor}} 的消息",
      body: letter("{{actor}} 就项目“{{project}}”给您留言：", "{{message}}", "您可以在此查看项目并回复：\n{{link}}"),
    },
    TaskWaiting: {
      subject: "{{project}}（待确认：{{task}}）",
      body: letter(
        "项目“{{project}}”中的以下任务等待您确认：{{task}}",
        given("dueOn", "截止日期为 {{dueOn}}。"),
        "您可以在此确认或退回：\n{{link}}",
      ),
    },
    TaskAnswered: {
      subject: "{{project}}（{{event}}：{{task}}）",
      body: letter(
        "以下是对项目“{{project}}”中任务“{{task}}”的答复。",
        "答复：{{event}}",
        given("details", "{{details}}"),
        given("message", "备注：{{message}}"),
        "您可以在此查看项目：\n{{link}}",
      ),
    },
    CommissionPaid: {
      subject: "您的佣金：{{amount}}",
      body: letter("我们已将推广佣金 {{amount}} 计入您的账户余额。感谢您的推荐。"),
    },
    PayoutRequested: {
      subject: "已收到您提取 {{amount}} 的申请",
      body: letter(
        "我们已收到您提取 {{amount}} 的申请。款项将汇至户名为 {{holder}}、尾号为 {{ending}} 的银行账户，汇出后我们会通知您。",
        "如果这不是您本人的操作，请立即与我们联系。",
      ),
    },
    PayoutSent: {
      subject: "{{amount}} 已汇出",
      body: letter("我们已将 {{amount}} 汇至户名为 {{holder}}、尾号为 {{ending}} 的银行账户。", "附言：{{reference}}"),
    },
    PayoutDeclined: {
      subject: "提取 {{amount}} 的申请未通过",
      body: letter("我们无法办理您提取 {{amount}} 的申请。", "原因：{{reason}}", "该金额已退回您的账户，可再次使用。"),
    },
    AffiliateMonthly: {
      subject: "您的推广月报：{{period}}",
      body: letter(
        "以下是您在 {{period}} 的推广数据。",
        "订购的服务：{{referred}}\n获得的佣金：{{earned}}\n已发放的佣金：{{paidOut}}",
        "您目前的佣金情况如下。",
        "可支付佣金：{{payable}}\n待确认佣金：{{maturing}}",
        "您可以在此查看详情：\n{{link}}",
      ),
    },
    Statement: {
      subject: "您的对账单：{{period}}",
      body: letter(
        "附件是您账户 {{period}} 的对账单。",
        "期末应付：{{closing}}",
        given("link", "您也可以在这里查看：\n{{link}}"),
      ),
    },
    TaxIdUnknown: {
      subject: "无法确认您的增值税号",
      body: letter(
        "税务机关查无您账户中的增值税号 {{taxId}}。",
        "在税号得到确认之前，我们会像对没有税号的客户一样收取税费。",
        "请在此检查税号：\n{{link}}",
      ),
    },
    StaffNewOrder: {
      subject: "新订单 {{order}}",
      body: paragraphs("{{customer}} 提交了订单 {{order}}：", "{{items}}", "合计：{{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} 在工单 {{ticket}} 中写道：", "{{message}}", "{{link}}"),
    },
    StaffHeldMail: {
      subject: "{{subject}}",
      body: paragraphs(
        "{{customer}} 就工单 {{ticket}} 发来邮件，但并非该工单的参与者。在有人将其加入工单之前，只有员工能看到这条消息：",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAssignment: {
      subject: "{{subject}}",
      body: paragraphs("工单 {{ticket}} 已分配给您。{{customer}} 的最新消息：", "{{message}}", "{{link}}"),
    },
    StaffProfileChanged: {
      subject: "{{customer}} 更改了资料",
      body: paragraphs("{{customer}} 更改了账户资料：", "{{changes}}", "客户页面：\n{{link}}"),
    },
    StaffFileReceived: {
      subject: "{{customer}} 上传了文件：{{file}}",
      body: paragraphs("{{customer}} 上传了文件“{{file}}”。", "客户的文件：\n{{link}}"),
    },
    StaffDomains: {
      subject: "与注册商的差异",
      body: paragraphs("注册商对以下域名的记录与此处不同：", "{{items}}", "{{link}}"),
    },
    StaffKeyEnding: {
      subject: "API 密钥“{{description}}”将于 {{until}} 到期",
      body: paragraphs(
        "您末四位为 {{ending}} 的 API 密钥“{{description}}”有效期至 {{until}}，之后使用该密钥的程序将被拒绝。",
        given("at", "上次使用：{{at}}"),
        "更换后的新密钥权限相同，旧密钥会继续有效几天，方便您完成替换：\n{{link}}",
      ),
    },
    StaffTicketRule: {
      subject: "工单等待处理：{{subject}}（{{rule}}）",
      body: paragraphs(
        "工单 {{ticket}} 等待过久（规则“{{rule}}”）。{{customer}} 的最新消息：",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffReplyDue: {
      subject: "回复期限 {{dueBy}}：{{subject}}",
      body: paragraphs(
        "工单 {{ticket}} 须在 {{dueBy}} 前回复。等待回复的消息来自 {{customer}}：",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAnswerUnsent: {
      subject: "未发送：对“{{subject}}”的回复",
      body: paragraphs(
        "您在 {{customer}} 的工单 {{ticket}} 中的回复没有发送，已作为草稿保留在工单中。",
        "原因：{{reason}}",
        "工单中的最新消息：",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffTicketNews: {
      subject: "动态：{{subject}}",
      body: paragraphs("{{actor}} 更新了您关注的工单 {{ticket}}：", "{{event}}", "{{message}}", "{{link}}"),
    },
    StaffMention: {
      subject: "{{actor}} 提到了您：{{subject}}",
      body: paragraphs("{{actor}} 在工单 {{ticket}} 的备注中提到了您：", "{{message}}", "{{link}}"),
    },
    StaffProjectNews: {
      subject: "动态：{{project}}",
      body: paragraphs("{{actor}} 更新了您关注的项目“{{project}}”：", "{{event}}", "{{link}}"),
    },
    StaffProjectMention: {
      subject: "{{actor}} 提到了您：{{project}}",
      body: paragraphs("{{actor}} 在项目“{{project}}”的消息中提到了您：", "{{message}}", "{{link}}"),
    },
    StaffCancellation: {
      subject: "取消申请：{{product}}{{#domain}}（{{domain}}）{{/domain}}",
      body: paragraphs(
        "{{customer}} 申请终止以下服务：{{product}}{{#domain}}（{{domain}}）{{/domain}}",
        "终止时间：{{endsOn}}",
        given("reason", "原因：{{reason}}"),
        "{{link}}",
      ),
    },
    StaffQuoteAnswered: {
      subject: "报价单 {{quote}}（{{event}}）",
      body: paragraphs(
        "{{customer}} 已答复以下报价单：{{subject}}",
        "报价单：{{quote}}\n答复：{{event}}\n合计：{{total}}",
        "{{link}}",
      ),
    },
    StaffQuoteMessage: {
      subject: "报价单 {{quote}}（{{#event}}{{event}}{{/event}}{{^event}}{{customer}} 的消息{{/event}}）",
      body: paragraphs(
        "{{customer}} 就此报价单留言：{{subject}}",
        given("event", "{{event}}"),
        given("details", "{{details}}"),
        given("message", "{{message}}"),
        "{{link}}",
      ),
    },
    StaffTodo: {
      subject: "待办：{{todo}}",
      body: paragraphs(
        "需要处理：{{todo}}",
        given("dueOn", "截止日期：{{dueOn}}"),
        given("details", "{{details}}"),
        "{{link}}",
      ),
    },
    StaffView: {
      subject: "{{view}}：新增 {{count}} 项",
      body: paragraphs("视图“{{view}}”中新增 {{count}} 项", given("details", "{{details}}"), "{{link}}"),
    },
    StaffReports: {
      subject: "报表：{{period}}",
      body: "期间：{{period}}\n\n{{#reports}}{{report}}\n{{details}}{{#reason}}\n{{reason}}{{/reason}}{{#link}}\n{{link}}{{/link}}\n\n{{/reports}}",
    },
    StaffSummary: {
      subject: "{{day}} 每日任务{{#failures}}：{{failures}} 项失败{{/failures}}",
      body: paragraphs(
        "{{day}} 完成了以下工作：",
        "{{details}}",
        given("failures", "失败：{{failures}}"),
        given("heldBack", "等待确认：\n{{heldBack}}"),
        "查看全部详情：\n{{link}}",
      ),
    },
    StaffNoteMention: {
      subject: "{{actor}} 提到了您：{{customer}}",
      body: paragraphs("{{actor}} 在关于客户“{{customer}}”的备注中提到了您：", "{{message}}", "{{link}}"),
    },
    StaffDigest: {
      subject: "{{day}} 通知摘要",
      body: "上次摘要之后的通知：\n\n{{#entries}}{{at}} – {{subject}}\n{{link}}\n\n{{/entries}}",
    },
    StaffFailure: {
      subject: "失败：{{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "以下任务失败：{{task}}{{#subject}} – {{subject}}{{/subject}}",
        "原因：{{reason}}",
        "您可以在此重试或放弃该任务：\n{{link}}",
      ),
    },
    StaffDispute: {
      subject: "争议：{{customer}} 的 {{amount}}",
      body: paragraphs(
        "{{customer}} 对通过 {{provider}} 的付款 {{payment}} 中的 {{amount}} 提出争议。原因：{{reason}}",
        "{{#dueBy}}您可以在 {{dueBy}} 之前答复。{{/dueBy}}{{^dueBy}}目前无需答复。{{/dueBy}}",
        "争议详情：\n{{link}}",
      ),
    },
    StaffDisputeDecided: {
      subject: "争议已有结果：{{customer}} 的 {{amount}}",
      body: paragraphs(
        "{{customer}} 对通过 {{provider}} 的付款 {{payment}} 中的 {{amount}} 提出的争议已有结果。",
        "{{event}}",
        "争议详情：\n{{link}}",
      ),
    },
    StaffRefundFailed: {
      subject: "退款失败：{{customer}}",
      body: paragraphs(
        "{{customer}} 未收到一笔退款：{{event}}",
        "相关入账会保留，直到您处理为止。付款详情：\n{{link}}",
      ),
    },
    StaffDelivery: {
      subject: "{{customer}} 的电子账单：{{event}}",
      body: paragraphs(
        "{{event}}",
        "客户：{{customer}}",
        given("reason", "接入点的答复：{{reason}}"),
        "账单详情：\n{{link}}",
      ),
    },
    StaffServer: {
      subject: "{{event}}",
      body: paragraphs("{{event}}", "wsctl 每分钟都会从其所在的机器尝试连接该服务器。最新结果请见：\n{{link}}"),
    },
    StaffMailReturned: {
      subject: "发往 {{email}} 的邮件被退回",
      body: paragraphs(
        "有一封邮件无法送达 {{email}}。",
        given("customer", "客户：{{customer}}"),
        "邮件服务器的答复：{{reason}}",
        "发往该地址的邮件很可能没有人阅读。一个月内，该地址再有邮件退回，将不再通知您。邮件详情：\n{{link}}",
      ),
    },
    StaffCampaignHalted: {
      subject: "邮件活动已停止：{{event}}",
      body: paragraphs(
        "邮件活动“{{event}}”没有继续发送。",
        "原因：{{reason}}",
        "问题解决后，您可以在此开始或继续发送：\n{{link}}",
      ),
    },
    StaffVisitorBlocked: {
      subject: "以 {{email}} 登录失败次数过多",
      body: paragraphs(
        "网络 {{network}} 中有人多次尝试登录员工后台均告失败，最近一次使用的是 {{email}}。",
        "在 {{until}} 之前，任何人都无法从该网络使用密码登录。",
        "如果不是您或同事所为，请查看该网络的其他访问，并在必要时延长屏蔽时间：\n{{link}}",
      ),
    },
    StaffEvent: {
      subject: "事件：{{event}}",
      body: paragraphs("{{event}}", "{{details}}", given("link", "请在此查看：\n{{link}}")),
    },
  },
  action: {
    accept_invitation: "接受邀请",
    see_members: "打开成员列表",
    see_accounts: "打开账户列表",
    answer: "回复",
    check_details: "核对资料",
    choose_password: "设置密码",
    keep_second_step: "保留两步验证",
    take_back: "撤回更换",
    see_password: "查看密码",
    confirm_address: "确认邮箱",
    open: "打开",
    pay: "立即付款",
    rate: "评价服务",
    see_account: "打开账户",
    see_issue: "查看详情",
    see_blocks: "查看屏蔽的网络",
    see_commissions: "查看佣金",
    see_customer: "打开客户",
    see_day: "查看每日任务",
    replace_key: "更换密钥",
    see_differences: "查看差异",
    see_dispute: "打开争议",
    see_domain: "查看域名",
    order_domain: "注册域名",
    order_product: "立即订购",
    see_failures: "查看失败的任务",
    see_invoice: "查看账单",
    see_credit: "查看余额",
    see_notes: "查看备注",
    see_order: "打开订单",
    see_payment: "打开付款",
    see_pay_methods: "查看付款方式",
    see_project: "查看项目",
    see_files: "查看文件",
    see_quote: "查看报价单",
    see_service: "查看服务",
    see_services: "查看服务",
    see_mail: "查看邮件",
    see_campaign: "打开邮件活动",
    see_servers: "查看服务器",
    see_statement: "查看对账单",
    see_ticket: "打开工单",
    see_todo: "打开待办事项",
    see_view: "打开视图",
    sign_in: "登录",
    see_sign_ins: "查看登录情况",
  },
  greeting: (name) => (name === null ? "您好！" : `${name}，您好！`),
  signature: (company) => `此致\n${company}`,
  border: "请在此行上方填写您的回复",
  refusal: {
    unreadable: "无法读取这封邮件。",
    too_large: "这封邮件太大。",
    no_sender: "这封邮件没有写明发件人。",
    empty: "这封邮件没有内容。",
    no_department: "这里没有这个电子邮箱。",
    customers_only: "此地址只接收客户的邮件。",
    replies_only: "此地址只接收对现有工单的回复。请通过我们的网站联系我们。",
    ticket_closed: "此工单已关闭。请另写一封新邮件，主题中不要带有它的编号。",
  },
  trial: { subject: "来自 wsctl 的邮件", body: letter("wsctl 通过 {{way}} 发送了这封邮件。一切正常。") },
  item: (description, amount) => `${description}：${amount}`,
  changed: (what, before, after) => `${what}：${before} → ${after}`,
  findings: { taken: "已采用：", open: "等待您决定：", more: "页面上还有更多。" },
  fault: "wsctl 出错；详情见程序日志",
  undelivered: (failed, of) => `${of} 封邮件中有 ${failed} 封未送达`,
  repriced: ({ cycle, next, now }) => (cycle === null ? `${next}（原为 ${now}）` : `${next}（原为 ${now}，${cycle}）`),
  renewal: {
    automatic: (price) => `付款后域名即会续费，费用为 ${price}。`,
    paid: "续费款项已支付，我们会为您办理续费，您无需任何操作。",
    off: "自动续费已关闭。如果您想保留该域名，请及时续费。",
  },
  ending: {
    news: "您收到此邮件，是因为您选择了接收新闻和优惠信息。您可以在此退订：",
    following: "您可以在此选择发送哪些通知、发给谁：",
    follower: "您收到此邮件，是因为您订阅了我们的网络状态。您可以在此退订：",
  },
  reports: {
    entries: "条数",
    tooLarge: "文件过大，无法随邮件发送",
  },
  signInChange: {
    password: "您的密码已更改",
    password_removed: "您的密码已移除，今后登录无需密码",
    mail_codes_on: "已开启邮件验证码登录",
    mail_codes_off: "已关闭邮件验证码登录，也无法再通过邮件设置新密码",
    notices: "根据“登录与安全”中的选择，您今后收到的登录相关邮件会减少",
    authenticator_added: "已设置身份验证器",
    authenticator_removed: "身份验证器已移除",
    passkey_added: "已添加一个通行密钥",
    passkey_removed: "已移除一个通行密钥",
    identity_added: "已关联另一项服务的账户，您可以用它登录",
    identity_removed: "已解除另一项服务账户的关联",
    application_allowed:
      "您已允许我们的一个应用在您使用此处的登录信息登录时获取您的身份。您可以在“登录与安全”中撤销此授权。",
    recovery_codes: "已生成新的恢复码，旧的恢复码不再有效",
    recovery_code_used: "有人使用您的一个恢复码登录",
    second_steps_removed: "您的两步验证已被取消，现在仅凭密码即可登录",
    let_in: "您的另一台设备放行了一个浏览器，未经第二步验证",
  },
  disputeOutcome: {
    won: "争议已胜诉，款项归您所有。",
    takenBack: "争议已败诉。付款已从账簿中移除，它所支付的账单需要重新付款。",
    refunded: "争议已败诉。支付平台会退回款项，并记为退款。",
    left: "争议已败诉，但由于部分款项此前已退还、客户只收回了一部分，或由此产生的余额已被使用，付款仍在账簿中。请在付款页面决定如何处理。",
  },
  sample: {
    customer: "陈晓",
    message: "感谢您的来信。\n\n我们已检查并处理，现在一切恢复正常。",
    name: "陈晓",
    product: "网站托管 M",
    project: "网站改版",
    status: "进行中",
    reason: "逾期未付款",
    event: "优先级：中 → 高",
    rule: "一天无人回复",
    subject: "关于我的网站的问题",
  },
};
