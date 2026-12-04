export type AuthStatus = "unknown" | "valid" | "expired" | "checking";

export type MinerStatus =
  | "idle"
  | "starting"
  | "running"
  | "stopping"
  | "completed"
  | "error";

export type PowerAction = "none" | "stop_mining" | "shutdown" | "sleep";

export interface GlobalConfig {
  sharedRoomIds: number[];
  sharedTaskIds: string[];
  defaultThreadCount: number;
  reconnectDelaySeconds: number;
  taskQueryIntervalSeconds: number;
  staggerMs: number;
  notifyUrls: string[];
  notifyOnTaskComplete: boolean;
  notifyOnAuthExpired: boolean;
  autoClaimRewards: boolean;
  powerAction: PowerAction;
  powerActionDelaySeconds: number;
  minimizeToTray: boolean;
  theme: string;
  developerMode?: boolean;
  verboseLogs?: boolean;
  autoCheckUpdates?: boolean;
}

export interface AccountProfile {
  uid: number;
  uname: string;
  face: string;
  avatarDataUrl: string | null;
  level: number;
  vipStatus: number;
}

export interface AccountSummary {
  id: string;
  label: string;
  notes: string;
  enabled: boolean;
  useGlobalConfig: boolean;
  roomIds: number[];
  taskIds: string[];
  threadCount: number;
  autoClaimOverride: boolean | null;
  profile: AccountProfile | null;
  authStatus: AuthStatus;
  hasCookie: boolean;
  cookieSavedAt: string | null;
  createdAt: string;
}

export interface AccountUpdatePayload {
  id: string;
  label?: string;
  notes?: string;
  enabled?: boolean;
  useGlobalConfig?: boolean;
  roomIds?: number[];
  taskIds?: string[];
  threadCount?: number;
  autoClaimOverride?: boolean | null;
}

export interface RoomRuntimeStats {
  roomId: number;
  title: string;
  uname: string;
  liveStatus: number;
  targetSessions: number;
  activeSessions: number;
  heartbeatsOk: number;
  heartbeatsErr: number;
  watchBaselineSecs: number | null;
  watchCurrentSecs: number | null;
  watchGainedSecs: number;
  speedMultiplier: number;
  lastHeartbeatAt: string | null;
}

export interface TaskCheckpointProgress {
  sid: string;
  alias: string;
  status: number;
  curValue: number;
  limitValue: number;
  awardName: string;
  awardCount: number;
  isCompleted: boolean;
  isClaimed: boolean;
}

export interface TaskProgress {
  taskId: string;
  taskName: string;
  status: number;
  curValue: number;
  limitValue: number;
  checkPoints: TaskCheckpointProgress[];
  isCompleted: boolean;
  isClaimed: boolean;
  taskType: number;
  statisticType: number;
  periodType: number;
  awardType: number;
}

export interface WatchHistoryPoint {
  timestamp: number;
  gainedSecs: number;
  speedMultiplier: number;
  taskMaxCur: number;
}

export interface AccountRuntimeSnapshot {
  accountId: string;
  status: MinerStatus;
  errorMessage: string | null;
  startedAt: number | null;
  targetSessions: number;
  activeSessions: number;
  totalHeartbeatsOk: number;
  totalHeartbeatsErr: number;
  avgLatencyMs: number;
  totalWatchGainedSecs: number;
  avgSpeedMultiplier: number;
  zeroGrowthWarning: boolean;
  rooms: RoomRuntimeStats[];
  tasks: TaskProgress[];
  lastTaskSyncAt: string | null;
  history: WatchHistoryPoint[];
}

export interface MissionRewardClaimResult {
  accountId: string;
  taskId: string;
  taskName: string;
  rewardName: string;
  status: number;
  message: string;
  success: boolean;
  skipped: boolean;
  code: number | null;
}

export interface TaskGroupCandidate {
  label: string;
  taskIds: string[];
  active: boolean;
  previewNames: string[];
}

export interface LogEntry {
  id: number;
  timestamp: string;
  level: string;
  accountId: string | null;
  accountLabel: string | null;
  message: string;
}

export interface QrChallengeDto {
  sessionId: string;
  url: string;
  svg: string;
}

export interface QrPollDto {
  status: "unscanned" | "scanned" | "expired" | "success";
  account: AccountSummary | null;
  message: string | null;
}

export interface PowerCountdownState {
  active: boolean;
  action: PowerAction;
  remainingSeconds: number;
  reason: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string | null;
  domesticDownloadUrl?: string;
  domesticDownloadPassword?: string;
  assetName: string | null;
  assetSizeBytes: number | null;
  publishedAt: string | null;
}

export interface AppBootstrapState {
  appVersion: string;
  config: GlobalConfig;
  accounts: AccountSummary[];
  runtimes: Record<string, AccountRuntimeSnapshot>;
  logs: LogEntry[];
  powerCountdown: PowerCountdownState | null;
}
