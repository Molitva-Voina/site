export interface ApiMeta {
  requestId?: string
  nextCursor?: string | null
  page?: number
  limit?: number
  total?: number
  totalPages?: number
  [key: string]: unknown
}

export interface ApiEnvelope<T> {
  data: T
  meta?: ApiMeta
}

export interface ApiErrorBody {
  error?: {
    code?: string
    message?: string
    details?: Array<{ field?: string, message?: string }>
    requestId?: string
  }
}

export interface ApiErrorShape {
  status: number
  code: string
  message: string
  details: Array<{ field?: string, message?: string }>
  requestId?: string
  retryAfterSeconds?: number
}

export class ApiError extends Error implements ApiErrorShape {
  status: number
  code: string
  details: Array<{ field?: string, message?: string }>
  requestId?: string
  retryAfterSeconds?: number

  constructor(input: ApiErrorShape) {
    super(input.message)
    this.name = 'ApiError'
    this.status = input.status
    this.code = input.code
    this.details = input.details
    this.requestId = input.requestId
    this.retryAfterSeconds = input.retryAfterSeconds
  }
}

export interface CommunityDto {
  tagIds?: number[]
  founderName?: string
  hasCover?: boolean
  id: string
  name: string
  description: string | null
  groupType: string
  timezone: string | null
  allowComments: boolean
  autoPrayerSchedule: boolean
  isChurchCommunity: boolean
  avatarUrl: string | null
  coverUrl: string | null
  memberCount: number
  postCount: number
  createdAt: string
  updatedAt: string
  membership?: CommunityPermissions & {
    role: 'OWNER' | 'MODERATOR' | 'MEMBER' | string
    status: 'ACTIVE' | string
  } | null
}

export interface CommunityPermissions {
  canPublish: boolean
  canCreatePrayer: boolean
  canManageSettings: boolean
  canEditSchedule: boolean
  canFulfillPrayerRequests: boolean
}

export interface CommunityMemberDto extends CommunityPermissions {
  user: { id: string, displayName: string, avatarUrl: string | null }
  role: 'OWNER' | 'MODERATOR' | 'MEMBER' | string
}

export interface PrayerSessionMemberDto {
  userId: string
  role: 'host' | 'moderator' | 'member' | string
  voiceRole: 'speaker' | 'listener' | string
  status: 'active' | 'invited' | 'left' | 'banned' | string
  online: boolean
  joinedAt: string | null
  profile?: { id?: string, displayName?: string, avatarUrl?: string | null } | null
}

export interface PrayerSpeakerRequestDto {
  id: string
  sessionId: string
  userId: string
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | string
  createdAt?: string
}

export interface PrayerMessageDto {
  id: string
  sessionId: string
  authorUserId?: string
  body: string
  status: 'published' | 'hidden' | 'deleted' | string
  createdAt: string
}

export interface CommunityPostDto {
  id: string
  group?: { id: string, name: string, avatarUrl: string | null }
  author?: { id?: string, userId?: string, displayName: string, avatarUrl: string | null }
  title: string
  body: string
  commentsHidden: boolean
  commentsAllowed: boolean
  createdAt: string
  updatedAt: string
  editedAt?: string | null
  commentCount?: number
  likeCount: number
  likedByMe: boolean
  attachments?: Array<{
    id: string
    originalName: string
    mimeType: string
    sizeBytes: number | string
    sortOrder: number
    url: string | null
  }>
}

export interface CommunityCommentDto {
  id: string
  postId: string
  author: { id: string, displayName: string, avatarUrl: string | null }
  body: string
  createdAt: string
  updatedAt: string
  editedAt?: string | null
}

export interface WeeklySchedulePayload {
  timezone: string
  autoPrayerSchedule: boolean
  windows: Array<{ weekday: number, startMinute: number, endMinute: number, label: string | null, prayerTextId: string | null }>
}

export interface CommunityScheduleWindowDto {
  prayerTextId: string | null
  prayerName: string | null
  id: string
  weekday: number
  startMinute: number
  endMinute: number
  label: string | null
}

export interface CommunityScheduleDto {
  groupId: string
  timezone: string
  windows: CommunityScheduleWindowDto[]
}

export interface PrayerRequestTopicDto {
  id: string
  code: string
  name: string
  description: string | null
}

export interface PrayerRequestTopicAdminDto extends PrayerRequestTopicDto {
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface PrayerRequestDto {
  id: string
  group: { id: string, name: string }
  topic: PrayerRequestTopicDto | null
  text: string
  status: 'PENDING' | 'OPEN' | 'REJECTED' | 'CLOSED' | 'FULFILLED'
  createdAt: string
  requester?: { id: string, displayName: string, avatarUrl: string | null }
  moderationReason?: string | null
  moderatedAt?: string | null
  closedAt?: string | null
}

export interface MiracleDto {
  tagIds: number[]
  id: string
  title: string
  body: string
  status: 'PENDING' | 'PUBLISHED' | 'REJECTED'
  trustedAuthor: boolean
  publishedByPlatform: boolean
  authorAccountKind: 'LAYPERSON' | 'CLERGY' | 'CHURCH' | null
  author: { id: string, displayName: string, avatarUrl: string | null }
  publishedAt: string | null
  createdAt: string
  moderationReason?: string | null
  moderatedAt?: string | null
}

export interface PrayerSessionDto {
  tagIds?: number[]
  prayerCategoryId?: string | null
  id: string
  communityId: string | null
  name: string
  description: string | null
  visibility: 'public' | 'private' | 'invite_only'
  format: string
  urgency: string
  status: 'draft' | 'scheduled' | 'live' | 'finished' | 'cancelled'
  coverAssetId: string | null
  prayerTextId?: string | null
  coverUrl?: string | null
  plannedAt: string | null
  plannedEndAt: string | null
  startedAt: string | null
  endedAt: string | null
  interestCount: number
  interested?: boolean
  guestOnlineCount: number
  guestCapacity?: { limit: number, used: number, remaining: number }
  createdAt: string
  updatedAt: string
  contentRevision?: number
  createdByUserId?: string
  prayerSource?: string
  prayer?: { name: string | null, text: string | null, categoryName: string | null }
  chatSettings?: { enabled: boolean, slowModeSeconds: number }
  approval?: { status: string, reason?: string | null } | null
  integration?: { provider: string, status: string, updatedAt: string } | null
  me?: { role: string, voiceRole: string, status: string, mediaAccessVersion: string } | null
  capabilities?: { edit?: boolean, join?: boolean, moderate?: boolean, delete?: boolean, start?: boolean, guestListen?: boolean }
  initialInvitation?: { id: string, token: string, expiresAt: string | null, maxUses: number | null, useCount: number } | null
}

export interface PrayerNotificationDto {
  id: string
  type: 'prayer.session-reminder' | string
  title: string
  body: string
  actionUrl: string | null
  payload: {
    sessionId?: string
    contentRevision?: number
    plannedAt?: string
    audience?: 'owner' | 'interested' | string
    [key: string]: unknown
  }
  readAt: string | null
  createdAt: string
  expiresAt: string | null
}

export interface PrayerCategoryDto {
  id: string
  parentId: string | null
  name: string
  slug: string
  description: string | null
  sortOrder: number
  prayersCount: number
  childrenCount: number
}

export interface PrayerCatalogItemDto {
  tagIds?: number[]
  id: string
  name: string
  body: string
  bodyHtml: string | null
  sortOrder: number
}

export type PersonalPrayerKind = 'PRAYER' | 'AKATHIST' | 'MOLEBEN'

export interface PersonalPrayerDto {
  id: string
  kind: PersonalPrayerKind
  name: string
  body: string
  bodyHtml: string | null
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface PrayerConnectionDto {
  connectionId: string
  heartbeatIntervalSeconds: number
  presenceTtlSeconds: number
}

export interface PrayerConnectionHeartbeatDto {
  connectionId: string
  status: 'active'
  voiceRole: 'speaker' | 'listener'
  mediaAccessVersion: string
}

export interface PrayerMediaAccessDto {
  websocketUrl: string
  roomID: number
  pin: string
  coturn_user: string
  coturn_pass: string
  role: 'speaker' | 'listener'
  capabilities: { subscribe: boolean, publish: boolean }
  expiresAt: string
}

export interface LibraryBookDto {
  tagIds?: number[]
  id: string
  name: string
  description: string | null
  categoryId: string | null
  category: null | { id: string, name: string, slug: string, sortOrder: number }
  publishedAt: string | null
  updatedAt: string
  cover: null | { id: string, mimeType: string, sizeBytes: number }
  document: null | { id: string, originalFilename: string, mimeType: string, sizeBytes: number }
}

export interface LibraryCategoryDto {
  id: string
  name: string
  slug: string
  sortOrder: number
  isActive: boolean
}

export interface LegalDocumentDto {
  id: string
  code: string
  name: string
  version: string
  body: string
  effectiveAt?: string | null
}

export interface AuthTokenDto {
  accessToken: string
  expiresIn: number
  tokenType: 'Bearer'
  roles: string[]
  permissions: string[]
  user?: {
    id: string
    status: string
    accountKind: string
  }
}

export type AccountKind = 'LAYPERSON' | 'CLERGY' | 'CHURCH'

export interface UserProfileDto {
  displayName: string
  avatarUrl?: string | null
  phone?: string | null
  address?: string | null
  dioceseId?: string | null
  churchName?: string | null
  churchAddress?: string | null
  supervisorName?: string | null
  supervisorPhone?: string | null
  socialLinks?: Record<string, string>
  [key: string]: unknown
}

export interface CurrentUserDto {
  id: string
  email?: string
  status: string
  accountKind: AccountKind
  profile: UserProfileDto
  roles: string[]
  permissions: string[]
  accountReview?: { status?: string } | null
}

export interface RegistrationStatusDto {
  status: string
  emailVerified: boolean
  accountKind: string
  review?: {
    status?: 'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'REJECTED'
    rejectionReason?: string | null
  } | null
}

export type CmsPageStatus = 'DRAFT' | 'IN_REVIEW' | 'REJECTED' | 'PUBLISHED' | 'ARCHIVED'

export interface CmsPageTypeDto {
  id: string
  code: string
  name: string
  isActive: boolean
}

export interface CmsSeoDomainDto {
  id: string
  domainName: string
  robotsTxtAllow: boolean
}

export interface CmsPageDto {
  id: string
  domainId: string
  pageTypeId: string
  slug: string
  name: string
  title: string
  description: string | null
  body: string | null
  status: CmsPageStatus
  updatedAt: string
  domain?: CmsSeoDomainDto
  pageType?: CmsPageTypeDto
}

export interface PublishedCmsPageDto {
  id: string
  slug: string
  name: string
  title: string
  description: string | null
  revision?: number
  schemaVersion?: number
  document?: LandingContentDocument
  body: string | null
  seo?: Record<string, unknown>
  checksum?: string
  publishedAt: string | null
  updatedAt: string
}

export interface LandingContentEntry {
  kind: 'text' | 'image'
  value?: string
  assetId?: string
}

export interface LandingContentDocumentV1 {
  schemaVersion: 1
  entries: Record<string, LandingContentEntry>
  rolePoints: Array<Array<{ id: string, text: string }>>
}

export interface LandingContentSection {
  id: string
  type: 'hero' | 'dynamic-collection' | 'role-cards' | 'statistics' | 'rich-text' | 'cta'
  enabled: boolean
  order: number
  variant?: string
  props: Record<string, unknown>
  dataSource?: Record<string, unknown>
  states?: Record<string, unknown>
}

export interface LandingContentDocumentV2 {
  schemaVersion: 2
  settings: Record<string, unknown>
  content?: Record<string, Record<string, unknown>>
  sections: LandingContentSection[]
}

export type LandingContentDocument = LandingContentDocumentV1 | LandingContentDocumentV2

export interface LandingPageRevisionDto {
  id: string
  pageId: string
  revisionNumber: number
  schemaVersion: number
  status: CmsPageStatus
  document: LandingContentDocument
  seo: Record<string, unknown>
  checksum: string
  version: number
  basedOnRevisionId?: string | null
  createdAt: string
  updatedAt: string
  publishedAt?: string | null
}

export interface LandingEditorDto {
  page: {
    id: string
    domainId: string
    pageTypeId: string
    slug: string
    internalName: string
    domain: CmsSeoDomainDto
    pageType: CmsPageTypeDto
  }
  publishedRevision: LandingPageRevisionDto | null
  draftRevision: LandingPageRevisionDto | null
  permissions: string[]
  sectionTypes: Array<{ type: string, variants: string[] }>
  serverVersion: string
}

export interface CmsAssetDto {
  id: string
  kind: string
  originalFilename: string
  mimeType: string
  sizeBytes: number
}

export interface CmsAssetPublicUrlDto {
  assetId: string
  url: string
  expiresIn: number
  mimeType: string
}

export interface CmsUploadSessionDto {
  uploadId: string
  storageKey: string
  uploadUrl: string
  requiredHeaders: Record<string, string>
  expiresAt: string
}
