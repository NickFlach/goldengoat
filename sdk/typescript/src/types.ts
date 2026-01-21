/**
 * GoldenGoat Type Definitions
 */

export enum ScoreCategory {
  Impact = 0,
  Innovation = 1,
  Collaboration = 2,
  Integrity = 3,
  Persistence = 4,
}

export enum Tier {
  Newcomer = 0,
  Contributor = 1,
  Leader = 2,
  Champion = 3,
  GoldenGoat = 4,
}

export interface Score {
  total: bigint;
  impact: bigint;
  innovation: bigint;
  collaboration: bigint;
  integrity: bigint;
  persistence: bigint;
  lastUpdated: bigint;
  sourceChainId: number;
}

export interface Achievement {
  id: string;
  achiever: string;
  category: ScoreCategory;
  points: bigint;
  evidenceURI: string;
  attesters: string[];
  timestamp: bigint;
  verified: boolean;
}

export interface GoatStatus {
  isGoat: boolean;
  achievedAt: bigint;
  scoreAtAchievement: bigint;
  epochNumber: bigint;
}

export interface ChainConfig {
  chainId: number;
  name: string;
  rpcUrl: string;
  registryAddress: string;
  bridgeAddress: string;
  explorerUrl: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
}

export interface AggregatedScore {
  totalScore: bigint;
  chainScores: Map<number, Score>;
  tier: Tier;
  goatStatus: GoatStatus;
}

export interface SubmitAchievementParams {
  category: ScoreCategory;
  points: bigint;
  evidenceURI: string;
  attesters: string[];
}

export interface AchievementSubmission {
  achievementId: string;
  transactionHash: string;
  chainId: number;
}

export interface CrossChainSyncResult {
  messageIds: string[];
  targetChains: number[];
  fees: bigint[];
}

export interface LeaderboardEntry {
  address: string;
  score: bigint;
  tier: Tier;
  rank: number;
  isGoat: boolean;
}

export interface EpochInfo {
  epochNumber: bigint;
  startTime: bigint;
  duration: bigint;
  currentThreshold: bigint;
  totalGoats: bigint;
  totalParticipants: bigint;
}

export interface SDKConfig {
  defaultChainId?: number;
  apiKey?: string;
  indexerUrl?: string;
  ipfsGateway?: string;
  cacheEnabled?: boolean;
  cacheTTL?: number;
}

export interface TransactionOptions {
  gasLimit?: bigint;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
  nonce?: number;
}

export type EventCallback<T> = (event: T) => void;

export interface ScoreUpdatedEvent {
  account: string;
  category: ScoreCategory;
  points: bigint;
  newTotal: bigint;
  sourceChainId: number;
  blockNumber: bigint;
  transactionHash: string;
}

export interface GoatAchievedEvent {
  account: string;
  score: bigint;
  epochNumber: bigint;
  timestamp: bigint;
  blockNumber: bigint;
  transactionHash: string;
}

export interface AchievementVerifiedEvent {
  achievementId: string;
  verifier: string;
  approved: boolean;
  blockNumber: bigint;
  transactionHash: string;
}
