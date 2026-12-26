/** Identities of stored records: UUIDs of version 7, which sort by time. An ID of one kind does not pass for another. */
import { Schema } from "effect";

/** Made anew for each kind, as the description of the API tells them apart by that. */
const id = () => Schema.String.check(Schema.isUUID(7));

export const ActivityId = id().pipe(Schema.brand("ActivityId"));
export type ActivityId = typeof ActivityId.Type;

export const AdminId = id().pipe(Schema.brand("AdminId"));
export type AdminId = typeof AdminId.Type;

export const AffiliateId = id().pipe(Schema.brand("AffiliateId"));
export type AffiliateId = typeof AffiliateId.Type;

export const AnnouncementId = id().pipe(Schema.brand("AnnouncementId"));
export type AnnouncementId = typeof AnnouncementId.Type;

export const ApiKeyId = id().pipe(Schema.brand("ApiKeyId"));
export type ApiKeyId = typeof ApiKeyId.Type;

export const ArticleId = id().pipe(Schema.brand("ArticleId"));
export type ArticleId = typeof ArticleId.Type;

export const AttachmentId = id().pipe(Schema.brand("AttachmentId"));
export type AttachmentId = typeof AttachmentId.Type;

export const LookFileId = id().pipe(Schema.brand("LookFileId"));
export type LookFileId = typeof LookFileId.Type;

export const SavedViewId = id().pipe(Schema.brand("SavedViewId"));
export type SavedViewId = typeof SavedViewId.Type;

export const SessionId = id().pipe(Schema.brand("SessionId"));
export type SessionId = typeof SessionId.Type;
export const BlockId = id().pipe(Schema.brand("BlockId"));
export type BlockId = typeof BlockId.Type;
export const SiteClosingId = id().pipe(Schema.brand("SiteClosingId"));
export type SiteClosingId = typeof SiteClosingId.Type;
export const TrustedNetworkId = id().pipe(Schema.brand("TrustedNetworkId"));
export type TrustedNetworkId = typeof TrustedNetworkId.Type;

export const StaffNoteId = id().pipe(Schema.brand("StaffNoteId"));
export type StaffNoteId = typeof StaffNoteId.Type;
export const StaffNoteVersionId = id().pipe(Schema.brand("StaffNoteVersionId"));
export type StaffNoteVersionId = typeof StaffNoteVersionId.Type;

export const CalendarEventId = id().pipe(Schema.brand("CalendarEventId"));
export type CalendarEventId = typeof CalendarEventId.Type;

/** A change of prices that is planned or was made. */
export const PriceChangeId = id().pipe(Schema.brand("PriceChangeId"));
export type PriceChangeId = typeof PriceChangeId.Type;
/** What a change of prices does to one service or domain. */
export const RepricedItemId = id().pipe(Schema.brand("RepricedItemId"));
export type RepricedItemId = typeof RepricedItemId.Type;

export const CampaignId = id().pipe(Schema.brand("CampaignId"));
export type CampaignId = typeof CampaignId.Type;

export const IdentityProviderId = id().pipe(Schema.brand("IdentityProviderId"));
export type IdentityProviderId = typeof IdentityProviderId.Type;
export const ApplicationId = id().pipe(Schema.brand("ApplicationId"));
export type ApplicationId = typeof ApplicationId.Type;

export const CancelRequestId = id().pipe(Schema.brand("CancelRequestId"));
export type CancelRequestId = typeof CancelRequestId.Type;

export const CannedReplyId = id().pipe(Schema.brand("CannedReplyId"));
export type CannedReplyId = typeof CannedReplyId.Type;

export const CategoryId = id().pipe(Schema.brand("CategoryId"));
export type CategoryId = typeof CategoryId.Type;

export const CommissionId = id().pipe(Schema.brand("CommissionId"));
export type CommissionId = typeof CommissionId.Type;

export const ContactId = id().pipe(Schema.brand("ContactId"));
export type ContactId = typeof ContactId.Type;

export const CreditEntryId = id().pipe(Schema.brand("CreditEntryId"));
export type CreditEntryId = typeof CreditEntryId.Type;

export const CustomerFileId = id().pipe(Schema.brand("CustomerFileId"));
export type CustomerFileId = typeof CustomerFileId.Type;

export const CustomerGroupId = id().pipe(Schema.brand("CustomerGroupId"));
export type CustomerGroupId = typeof CustomerGroupId.Type;

export const CustomerId = id().pipe(Schema.brand("CustomerId"));
export type CustomerId = typeof CustomerId.Type;

export const DailyEntryId = id().pipe(Schema.brand("DailyEntryId"));
export type DailyEntryId = typeof DailyEntryId.Type;

export const DailyRunId = id().pipe(Schema.brand("DailyRunId"));
export type DailyRunId = typeof DailyRunId.Type;

export const HookDeliveryId = id().pipe(Schema.brand("HookDeliveryId"));
export type HookDeliveryId = typeof HookDeliveryId.Type;
export const CustomerNoteId = id().pipe(Schema.brand("CustomerNoteId"));
export type CustomerNoteId = typeof CustomerNoteId.Type;

export const DepartmentId = id().pipe(Schema.brand("DepartmentId"));
export type DepartmentId = typeof DepartmentId.Type;

export const FieldId = id().pipe(Schema.brand("FieldId"));
export type FieldId = typeof FieldId.Type;

export const DomainId = id().pipe(Schema.brand("DomainId"));
export type DomainId = typeof DomainId.Type;

export const DomainNoticeId = id().pipe(Schema.brand("DomainNoticeId"));
export type DomainNoticeId = typeof DomainNoticeId.Type;

export const DomainFindingId = id().pipe(Schema.brand("DomainFindingId"));
export type DomainFindingId = typeof DomainFindingId.Type;

export const DomainExtraId = id().pipe(Schema.brand("DomainExtraId"));
export type DomainExtraId = typeof DomainExtraId.Type;

export const DownloadId = id().pipe(Schema.brand("DownloadId"));
export type DownloadId = typeof DownloadId.Type;
/** The ID of a file that another one took the place of. */
export const FormerFileId = id().pipe(Schema.brand("FormerFileId"));
export type FormerFileId = typeof FormerFileId.Type;

export const EmailLogId = id().pipe(Schema.brand("EmailLogId"));
export type EmailLogId = typeof EmailLogId.Type;

export const ExportId = id().pipe(Schema.brand("ExportId"));
export type ExportId = typeof ExportId.Type;
export const DispatchId = id().pipe(Schema.brand("DispatchId"));
export type DispatchId = typeof DispatchId.Type;

/** Entries of the books that were handed over together. */
export const BooksHandoverId = id().pipe(Schema.brand("BooksHandoverId"));
export type BooksHandoverId = typeof BooksHandoverId.Type;
/** Whatever is booked has the ID of its record: an invoice, a note, a transaction, or an entry of credit. */
export const BookedId = id().pipe(Schema.brand("BookedId"));
export type BookedId = typeof BookedId.Type;

export const FailureId = id().pipe(Schema.brand("FailureId"));
export type FailureId = typeof FailureId.Type;

export const FollowUpId = id().pipe(Schema.brand("FollowUpId"));
export type FollowUpId = typeof FollowUpId.Type;

export const HookId = id().pipe(Schema.brand("HookId"));
export type HookId = typeof HookId.Type;

export const ImportId = id().pipe(Schema.brand("ImportId"));
export type ImportId = typeof ImportId.Type;

export const IncomingMailId = id().pipe(Schema.brand("IncomingMailId"));
export type IncomingMailId = typeof IncomingMailId.Type;

export const InvoiceId = id().pipe(Schema.brand("InvoiceId"));
export type InvoiceId = typeof InvoiceId.Type;

export const CorrectionId = id().pipe(Schema.brand("CorrectionId"));
export type CorrectionId = typeof CorrectionId.Type;

export const DeliveryId = id().pipe(Schema.brand("DeliveryId"));
export type DeliveryId = typeof DeliveryId.Type;

export const DeliveryStepId = id().pipe(Schema.brand("DeliveryStepId"));
export type DeliveryStepId = typeof DeliveryStepId.Type;

export const InvoiceItemId = id().pipe(Schema.brand("InvoiceItemId"));
export type InvoiceItemId = typeof InvoiceItemId.Type;

export const MailAccountId = id().pipe(Schema.brand("MailAccountId"));
export type MailAccountId = typeof MailAccountId.Type;

/** When somebody is reminded that an answer is due. */
export const ReplyReminderId = id().pipe(Schema.brand("ReplyReminderId"));
export type ReplyReminderId = typeof ReplyReminderId.Type;

export const MailFilterId = id().pipe(Schema.brand("MailFilterId"));
export type MailFilterId = typeof MailFilterId.Type;

/** A mail as it was ordered, for however many recipients. */
export const JointPaymentId = id().pipe(Schema.brand("JointPaymentId"));
export type JointPaymentId = typeof JointPaymentId.Type;

export const MailId = id().pipe(Schema.brand("MailId"));
export type MailId = typeof MailId.Type;

export const MentionId = id().pipe(Schema.brand("MentionId"));
export type MentionId = typeof MentionId.Type;

export const MergerId = id().pipe(Schema.brand("MergerId"));
export type MergerId = typeof MergerId.Type;

export const ConnectionTestId = id().pipe(Schema.brand("ConnectionTestId"));
export type ConnectionTestId = typeof ConnectionTestId.Type;

export const MeterId = id().pipe(Schema.brand("MeterId"));
export type MeterId = typeof MeterId.Type;

export const MistakeId = id().pipe(Schema.brand("MistakeId"));
export type MistakeId = typeof MistakeId.Type;

export const ModuleLogId = id().pipe(Schema.brand("ModuleLogId"));
export type ModuleLogId = typeof ModuleLogId.Type;

export const NetworkIssueId = id().pipe(Schema.brand("NetworkIssueId"));
export type NetworkIssueId = typeof NetworkIssueId.Type;

export const IssueUpdateId = id().pipe(Schema.brand("IssueUpdateId"));
export type IssueUpdateId = typeof IssueUpdateId.Type;

export const OptionGroupId = id().pipe(Schema.brand("OptionGroupId"));
export type OptionGroupId = typeof OptionGroupId.Type;

export const OptionId = id().pipe(Schema.brand("OptionId"));
export type OptionId = typeof OptionId.Type;

export const OptionValueId = id().pipe(Schema.brand("OptionValueId"));
export type OptionValueId = typeof OptionValueId.Type;

export const ErrandId = id().pipe(Schema.brand("ErrandId"));
export type ErrandId = typeof ErrandId.Type;

export const OccasionId = id().pipe(Schema.brand("OccasionId"));
export type OccasionId = typeof OccasionId.Type;

export const OrderId = id().pipe(Schema.brand("OrderId"));
export type OrderId = typeof OrderId.Type;

export const PostponementId = id().pipe(Schema.brand("PostponementId"));
export type PostponementId = typeof PostponementId.Type;
export const OrderLabelId = id().pipe(Schema.brand("OrderLabelId"));
export type OrderLabelId = typeof OrderLabelId.Type;
export const OwnTicketStatusId = id().pipe(Schema.brand("OwnTicketStatusId"));
export type OwnTicketStatusId = typeof OwnTicketStatusId.Type;

export const DisputeId = id().pipe(Schema.brand("DisputeId"));
export type DisputeId = typeof DisputeId.Type;
export const OwnProjectStatusId = id().pipe(Schema.brand("OwnProjectStatusId"));
export type OwnProjectStatusId = typeof OwnProjectStatusId.Type;

export const ProjectId = id().pipe(Schema.brand("ProjectId"));
export type ProjectId = typeof ProjectId.Type;

export const ProjectTaskId = id().pipe(Schema.brand("ProjectTaskId"));
export type ProjectTaskId = typeof ProjectTaskId.Type;

export const TimeEntryId = id().pipe(Schema.brand("TimeEntryId"));
export type TimeEntryId = typeof TimeEntryId.Type;

export const ProjectFileId = id().pipe(Schema.brand("ProjectFileId"));
export type ProjectFileId = typeof ProjectFileId.Type;

export const ProjectMessageId = id().pipe(Schema.brand("ProjectMessageId"));
export type ProjectMessageId = typeof ProjectMessageId.Type;

export const TaskListId = id().pipe(Schema.brand("TaskListId"));
export type TaskListId = typeof TaskListId.Type;

export const MethodLinkId = id().pipe(Schema.brand("MethodLinkId"));
export type MethodLinkId = typeof MethodLinkId.Type;

export const PayMethodId = id().pipe(Schema.brand("PayMethodId"));
export type PayMethodId = typeof PayMethodId.Type;

export const PayoutId = id().pipe(Schema.brand("PayoutId"));
export type PayoutId = typeof PayoutId.Type;

export const PayoutRequestId = id().pipe(Schema.brand("PayoutRequestId"));
export type PayoutRequestId = typeof PayoutRequestId.Type;

export const PictureId = id().pipe(Schema.brand("PictureId"));
export type PictureId = typeof PictureId.Type;

export const PortraitId = id().pipe(Schema.brand("PortraitId"));
export type PortraitId = typeof PortraitId.Type;

export const PriceId = id().pipe(Schema.brand("PriceId"));
export type PriceId = typeof PriceId.Type;

export const ProductGroupId = id().pipe(Schema.brand("ProductGroupId"));
export type ProductGroupId = typeof ProductGroupId.Type;

export const ProductId = id().pipe(Schema.brand("ProductId"));
export type ProductId = typeof ProductId.Type;

export const PromotionId = id().pipe(Schema.brand("PromotionId"));
export type PromotionId = typeof PromotionId.Type;

export const BillableId = id().pipe(Schema.brand("BillableId"));
export type BillableId = typeof BillableId.Type;

export const ForwardConsentId = id().pipe(Schema.brand("ForwardConsentId"));
export type ForwardConsentId = typeof ForwardConsentId.Type;

export const AwaitedForwardId = id().pipe(Schema.brand("AwaitedForwardId"));
export type AwaitedForwardId = typeof AwaitedForwardId.Type;

export const PassId = id().pipe(Schema.brand("PassId"));
export type PassId = typeof PassId.Type;

export const StockWaitId = id().pipe(Schema.brand("StockWaitId"));
export type StockWaitId = typeof StockWaitId.Type;

export const QuoteId = id().pipe(Schema.brand("QuoteId"));
export type QuoteId = typeof QuoteId.Type;

export const QuoteMessageId = id().pipe(Schema.brand("QuoteMessageId"));
export type QuoteMessageId = typeof QuoteMessageId.Type;

export const QuoteFileId = id().pipe(Schema.brand("QuoteFileId"));
export type QuoteFileId = typeof QuoteFileId.Type;

export const QuoteItemId = id().pipe(Schema.brand("QuoteItemId"));
export type QuoteItemId = typeof QuoteItemId.Type;

export const ReferralId = id().pipe(Schema.brand("ReferralId"));
export type ReferralId = typeof ReferralId.Type;

export const RoleId = id().pipe(Schema.brand("RoleId"));
export type RoleId = typeof RoleId.Type;

export const SecretId = id().pipe(Schema.brand("SecretId"));
export type SecretId = typeof SecretId.Type;

export const ServerId = id().pipe(Schema.brand("ServerId"));
export type ServerId = typeof ServerId.Type;

export const ServiceId = id().pipe(Schema.brand("ServiceId"));
export type ServiceId = typeof ServiceId.Type;

export const TaxIdCheckId = id().pipe(Schema.brand("TaxIdCheckId"));
export type TaxIdCheckId = typeof TaxIdCheckId.Type;

export const TaxRuleId = id().pipe(Schema.brand("TaxRuleId"));
export type TaxRuleId = typeof TaxRuleId.Type;

export const FormerPasswordId = id().pipe(Schema.brand("FormerPasswordId"));
export type FormerPasswordId = typeof FormerPasswordId.Type;
export const LetInId = id().pipe(Schema.brand("LetInId"));
export type LetInId = typeof LetInId.Type;

export const PasskeyId = id().pipe(Schema.brand("PasskeyId"));
export type PasskeyId = typeof PasskeyId.Type;

export const TicketId = id().pipe(Schema.brand("TicketId"));
export type TicketId = typeof TicketId.Type;

export const TicketPlanId = id().pipe(Schema.brand("TicketPlanId"));
export type TicketPlanId = typeof TicketPlanId.Type;

export const TicketReplyId = id().pipe(Schema.brand("TicketReplyId"));
export type TicketReplyId = typeof TicketReplyId.Type;

export const CostChangeId = id().pipe(Schema.brand("CostChangeId"));
export type CostChangeId = typeof CostChangeId.Type;

export const ExtensionCategoryId = id().pipe(Schema.brand("ExtensionCategoryId"));
export type ExtensionCategoryId = typeof ExtensionCategoryId.Type;

export const TicketRuleId = id().pipe(Schema.brand("TicketRuleId"));
export type TicketRuleId = typeof TicketRuleId.Type;

export const TldPriceId = id().pipe(Schema.brand("TldPriceId"));
export type TldPriceId = typeof TldPriceId.Type;

export const TldFeeId = id().pipe(Schema.brand("TldFeeId"));
export type TldFeeId = typeof TldFeeId.Type;

export const BankAccountId = id().pipe(Schema.brand("BankAccountId"));
export type BankAccountId = typeof BankAccountId.Type;

export const BankEntryId = id().pipe(Schema.brand("BankEntryId"));
export type BankEntryId = typeof BankEntryId.Type;
export const SettlementId = id().pipe(Schema.brand("SettlementId"));
export type SettlementId = typeof SettlementId.Type;

export const TransactionId = id().pipe(Schema.brand("TransactionId"));
export type TransactionId = typeof TransactionId.Type;

/** The ID of what becomes of a service: of a change or of a request to end it. */
export const TransitionId = id().pipe(Schema.brand("TransitionId"));
export type TransitionId = typeof TransitionId.Type;

export const UpgradeId = id().pipe(Schema.brand("UpgradeId"));
export type UpgradeId = typeof UpgradeId.Type;

export const StoreId = id().pipe(Schema.brand("StoreId"));
export type StoreId = typeof StoreId.Type;
export const UserId = id().pipe(Schema.brand("UserId"));
export type UserId = typeof UserId.Type;

export const TemplateFileId = id().pipe(Schema.brand("TemplateFileId"));
export type TemplateFileId = typeof TemplateFileId.Type;

export const TemplateId = id().pipe(Schema.brand("TemplateId"));
export type TemplateId = typeof TemplateId.Type;

export const TemplateVersionId = id().pipe(Schema.brand("TemplateVersionId"));
export type TemplateVersionId = typeof TemplateVersionId.Type;

export const TraitId = id().pipe(Schema.brand("TraitId"));
export type TraitId = typeof TraitId.Type;

export const TicketFeeId = id().pipe(Schema.brand("TicketFeeId"));
export type TicketFeeId = typeof TicketFeeId.Type;

export const TodoId = id().pipe(Schema.brand("TodoId"));
export type TodoId = typeof TodoId.Type;

export const TodoStepId = id().pipe(Schema.brand("TodoStepId"));
export type TodoStepId = typeof TodoStepId.Type;

export const VersionId = id().pipe(Schema.brand("VersionId"));
export type VersionId = typeof VersionId.Type;

/** What a customer pays at once: an invoice, or several of them together. */
export const PayableId = Schema.Union([InvoiceId, JointPaymentId]);
export type PayableId = typeof PayableId.Type;

export const BackupRunId = id().pipe(Schema.brand("BackupRunId"));
export type BackupRunId = typeof BackupRunId.Type;

export const TrialId = id().pipe(Schema.brand("TrialId"));
export type TrialId = typeof TrialId.Type;
