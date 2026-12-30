// Shared domain types for hquizlet web app
// Dev 3 - core types, aligned with OpenAPI contract (Dev 5)

export type HealthStatus = "checking" | "live" | "offline";
export type AuthMode = "login" | "register";
export type AppView = "home" | "dashboard" | "editor" | "study" | "folders" | "live" | "review" | "classes" | "class-detail" | "class-create" | "class-edit" | "class-join" | "activity" | "wallet" | "deposit" | "admin-payments" | "create-type" | "quiz-editor" | "grammar-editor" | "quiz-sessions"
  // Phase 2-4: dashboard + admin console views
  | "overview" | "class-dashboard" | "admin" | "manga" | "videos" | "posts" | "personal-settings" | "readings";

// ── Phase 2: dashboard statistics (GET /v1/me/study-stats) ─────────────

export type StudyDayPoint = { date: string; sessions: number; cards: number; correct: number };

export type RecentSession = {
  studySetId: number;
  studySetTitle: string;
  mode: string;
  score: number;
  total: number;
  completedAt?: string | null;
  createdAt: string;
};

export type ContinueItem = {
  studySetId: number;
  title: string;
  lastMode: string;
  sessions: number;
  bestScore: number;
  lastPlayedAt: string;
};

export type OwnedSetStat = {
  studySetId: number;
  title: string;
  sessions: number;
  learners: number;
  avgScorePct: number;
};

// ── Phase 3: class dashboard (GET /v1/classes/{id}/dashboard) ──────────

export type ClassDashboardSetStat = {
 dueAt?: string;
  studySetId: number;
  title: string;
  sessions: number;
  learners: number;
  completionPct: number;
  avgScorePct: number;
};

export type ClassDashboardStudentRow = {
  userId: number;
  name: string;
  email?: string;
  role?: string;
  sessions: number;
  completedSets: number;
  avgScorePct: number;
  lastActivityAt?: string | null;
};

export type ClassDashboardResponse = {
  classId: number;
  className: string;
  viewerRole: string;
  canViewAll: boolean;
  showLeaderboard: boolean;
  memberCount: number;
  activeMembers7d: number;
  assignedSets: ClassDashboardSetStat[];
  students: ClassDashboardStudentRow[];
  myProgress?: ClassDashboardStudentRow;
  recentActivity?: Array<{ id: number; eventType: string; entityType: string; occurredAt: string; metadata?: Record<string, unknown> }>;
};

export type StudyStats = {
  rangeDays: number;
  streakDays: number;
  studiedToday: boolean;
  sessionsTotal: number;
  sessionsInRange: number;
  cardsInRange: number;
  correctInRange: number;
  accuracyPct: number;
  dueCards: number;
  series: StudyDayPoint[];
  recentSessions: RecentSession[];
  continueLearning: ContinueItem[];
  ownedSets: OwnedSetStat[];
};

export type User = {
  id: number;
  name: string;
  email: string;
  image?: string;
  role: string;
};

export type AuthResponse = {
  authenticated: boolean;
  token: string;
  user: User;
};

export type ServiceHealth = {
  name: string;
  url: string;
  status: string;
};

export type ContentType = "flashcard" | "quiz" | "grammar";
export type Visibility = "public" | "private";

export type GrammarPoint = {
  title: string;
  meaning: string;
  usage?: string;
  examples?: { sentence: string; reading?: string; translation?: string }[];
};

export type StudySet = {
  grammarPoints?: GrammarPoint[];
  id: number;
  title: string;
  description: string;
  thumbnailUrl?: string | null;
  contentType: ContentType;
  termLanguage: string;
  definitionLanguage: string;
  visibility: Visibility;
  flashcards?: Flashcard[];
  quizQuestions?: QuizQuestion[];
  flashcardCount?: number;
};

export type Flashcard = {
  id: number;
  studySetId: number;
  term: string;
  definition: string;
  exampleSentence?: string | null;
  hintExplanation?: string | null;
  synonyms?: string | null;
  imageUrl?: string | null;
  starred: boolean;
};

export type DraftCard = {
  key: string;
  id?: number;
  term: string;
  definition: string;
  exampleSentence?: string;
  hintExplanation?: string;
  synonyms?: string;
  imageUrl?: string | null;
  starred?: boolean;
  imageLocalPreview?: string; // base64 preview, không gửi lên server
};

export type QuizOption = {
  id?: number;
  text: string;
  position: number;
  isCorrect: boolean;
};

export type QuizQuestionType = "multiple_choice" | "true_false" | "written" | "paragraph" | "sorting";

export type QuizQuestion = {
  id?: number;
  studySetId?: number;
  questionText: string;
  questionType: QuizQuestionType;
  correctAnswer?: string;
  timeInSeconds?: number;
  audioUrl?: string;
  srtUrl?: string;
  srtText?: string;
  imageUrl?: string | null;
  answerExplanation?: string;
  paragraphText?: string;
  subQuestions?: unknown;
  tags?: string[];
  options: QuizOption[];
  position: number;
};

// --- Phase 7: Class & Activity Types ---

export type ClassSummary = {
  id: number;
  name: string;
  description: string;
  inviteCode: string;
  memberCount: number;
  studySetCount: number;
  myRole: "owner" | "teacher" | "student";
  createdAt: string;
  updatedAt: string;
};

export type ClassDetail = ClassSummary & {
  maxMembers: number;
};

export type ClassMember = {
 name?:string;
  id: number;
  classId: number;
  userId: number;
  role: "owner" | "teacher" | "student";
  joinedAt: string;
};

export type ClassStudySet = {
 dueAt?: string;
  classId: number;
  studySetId: number;
  title?: string;
  flashcardCount?: number;
  addedByUserId: number;
  addedAt: string;
};

export type JoinClassResponse = {
  classId: number;
  className: string;
  myRole: string;
  joinedAt: string;
};

export type ActivityItem = {
  id: number;
  eventType: string;
  entityType: string;
  entityId?: number;
  classId?: number;
  metadata?: Record<string, unknown>;
  occurredAt: string;
};

export type ActivityFeedResponse = {
  items: ActivityItem[];
  nextCursor?: string;
  hasMore: boolean;
};

// --- Phase 8: Payment, Wallet & Entitlement Types ---

export type WalletBalance = {
  balance: number;
};

export type WalletTransactionItem = {
  id: number;
  type: string;
  direction: string;
  amountVnd: number;
  label: string;
  note?: string;
  createdAt: string;
};

export type WalletTransactionList = {
  items: WalletTransactionItem[];
  total: number;
};

export type PaymentOrder = {
  orderId: number;
  orderCode: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bankName: string;
  amountVnd: number;
  qrCodeUrl: string;
};

export type DepositOrderStatus = {
  orderId: number;
  status: string;
  amountVnd: number;
  createdAt: string;
  qrCodeUrl: string;
};

export type PendingDepositOrder = {
  orderId: number;
  orderCode: string;
  amountVnd: number;
  status: string;
  createdAt: string;
  expiredAt?: string;
};

export type PendingDepositOrderList = {
  items: PendingDepositOrder[];
};

export type StudySetAccessInfo = {
  pricingType: string;
  priceVnd: number;
  hasAccess: boolean;
  requiresPurchase: boolean;
  isOwner: boolean;
  grantedVia?: string;
};

export type PurchaseResult = {
  balance: number;
  priceVnd: number;
};

export type AdminOrderItem = {
  id: number;
  userId: number;
  sepayOrderCode: string;
  amountVnd: number;
  status: string;
  createdAt: string;
};

export type AdminOrderList = {
  items: AdminOrderItem[];
  total: number;
};

export type AdminTxList = {
  items: WalletTransactionItem[];
  total: number;
};
