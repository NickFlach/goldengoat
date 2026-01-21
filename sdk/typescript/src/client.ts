/**
 * GoldenGoat Client
 * Main entry point for interacting with the GoldenGoat protocol
 */

import { ethers } from 'ethers';
import {
  Score,
  Achievement,
  GoatStatus,
  AggregatedScore,
  SubmitAchievementParams,
  AchievementSubmission,
  CrossChainSyncResult,
  LeaderboardEntry,
  EpochInfo,
  SDKConfig,
  TransactionOptions,
  Tier,
  ScoreCategory,
  EventCallback,
  ScoreUpdatedEvent,
  GoatAchievedEvent,
} from './types';
import { SUPPORTED_CHAINS, getChainConfig, isChainSupported } from './chains';
import { ScoreUtils, TierUtils, IPFSUtils } from './utils';

// Contract ABIs (abbreviated for SDK)
const REGISTRY_ABI = [
  'function getScore(address account) view returns (uint256)',
  'function getDetailedScore(address account) view returns (tuple(uint256 total, uint256 impact, uint256 innovation, uint256 collaboration, uint256 integrity, uint256 persistence, uint256 lastUpdated, uint32 sourceChainId))',
  'function getTier(address account) view returns (uint8)',
  'function getGoatStatus(address account) view returns (tuple(bool isGoat, uint256 achievedAt, uint256 scoreAtAchievement, uint256 epochNumber))',
  'function submitAchievement(uint8 category, uint256 points, string evidenceURI, address[] attesters) returns (bytes32)',
  'function verifyAchievement(bytes32 achievementId, bool approved)',
  'function getCurrentThreshold() view returns (uint256)',
  'function getCurrentEpoch() view returns (uint256)',
  'function getAggregatedScore(address account) view returns (uint256)',
  'event ScoreUpdated(address indexed account, uint8 indexed category, uint256 points, uint256 newTotal, uint32 sourceChainId)',
  'event GoatAchieved(address indexed account, uint256 score, uint256 epochNumber, uint256 timestamp)',
];

const BRIDGE_ABI = [
  'function sendScoreUpdate(address account, tuple(uint256 total, uint256 impact, uint256 innovation, uint256 collaboration, uint256 integrity, uint256 persistence, uint256 lastUpdated, uint32 sourceChainId) score, uint32 destinationChainId) payable returns (bytes32)',
  'function broadcastScore(address account, tuple(uint256 total, uint256 impact, uint256 innovation, uint256 collaboration, uint256 integrity, uint256 persistence, uint256 lastUpdated, uint32 sourceChainId) score) payable returns (bytes32[])',
  'function estimateFee(uint32 destinationChainId, uint256 payloadSize) view returns (uint256)',
  'function getActiveChains() view returns (uint32[])',
];

export class GoldenGoatClient {
  private provider: ethers.Provider | null = null;
  private signer: ethers.Signer | null = null;
  private config: SDKConfig;
  private registryContracts: Map<number, ethers.Contract> = new Map();
  private bridgeContracts: Map<number, ethers.Contract> = new Map();
  private scoreCache: Map<string, { score: AggregatedScore; timestamp: number }> = new Map();

  constructor(config: SDKConfig = {}) {
    this.config = {
      defaultChainId: config.defaultChainId || 1,
      ipfsGateway: config.ipfsGateway || 'https://ipfs.io/ipfs/',
      cacheEnabled: config.cacheEnabled ?? true,
      cacheTTL: config.cacheTTL || 60000, // 1 minute
      ...config,
    };
  }

  /**
   * Connect to a provider
   */
  async connect(providerOrSigner: ethers.Provider | ethers.Signer): Promise<void> {
    if ('provider' in providerOrSigner && providerOrSigner.provider) {
      this.signer = providerOrSigner as ethers.Signer;
      this.provider = providerOrSigner.provider;
    } else {
      this.provider = providerOrSigner as ethers.Provider;
    }

    // Initialize contracts for the current chain
    const network = await this.provider.getNetwork();
    await this.initializeChain(Number(network.chainId));
  }

  /**
   * Initialize contracts for a specific chain
   */
  async initializeChain(chainId: number): Promise<void> {
    if (!isChainSupported(chainId)) {
      throw new Error(`Chain ${chainId} is not supported`);
    }

    const chainConfig = getChainConfig(chainId)!;

    if (!chainConfig.registryAddress) {
      console.warn(`Registry not deployed on chain ${chainId}`);
      return;
    }

    const provider = this.provider || new ethers.JsonRpcProvider(chainConfig.rpcUrl);

    const registry = new ethers.Contract(
      chainConfig.registryAddress,
      REGISTRY_ABI,
      this.signer || provider
    );
    this.registryContracts.set(chainId, registry);

    if (chainConfig.bridgeAddress) {
      const bridge = new ethers.Contract(
        chainConfig.bridgeAddress,
        BRIDGE_ABI,
        this.signer || provider
      );
      this.bridgeContracts.set(chainId, bridge);
    }
  }

  // ============ Read Functions ============

  /**
   * Get score for an account on a specific chain
   */
  async getScore(account: string, chainId?: number): Promise<bigint> {
    const contract = this.getRegistry(chainId);
    return contract.getScore(account);
  }

  /**
   * Get detailed score breakdown
   */
  async getDetailedScore(account: string, chainId?: number): Promise<Score> {
    const contract = this.getRegistry(chainId);
    const result = await contract.getDetailedScore(account);
    return {
      total: result.total,
      impact: result.impact,
      innovation: result.innovation,
      collaboration: result.collaboration,
      integrity: result.integrity,
      persistence: result.persistence,
      lastUpdated: result.lastUpdated,
      sourceChainId: result.sourceChainId,
    };
  }

  /**
   * Get aggregated score across all chains
   */
  async getAggregatedScore(account: string): Promise<AggregatedScore> {
    // Check cache
    const cacheKey = `agg_${account}`;
    if (this.config.cacheEnabled) {
      const cached = this.scoreCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < this.config.cacheTTL!) {
        return cached.score;
      }
    }

    const chainScores = new Map<number, Score>();
    let totalScore = 0n;

    // Fetch from all supported chains
    const chains = Object.keys(SUPPORTED_CHAINS).map(Number);
    const promises = chains.map(async (chainId) => {
      try {
        const score = await this.getDetailedScore(account, chainId);
        chainScores.set(chainId, score);
        return score.total;
      } catch {
        return 0n;
      }
    });

    const scores = await Promise.all(promises);
    totalScore = scores.reduce((a, b) => a + b, 0n);

    // Get GOAT status from primary chain
    const goatStatus = await this.getGoatStatus(account);
    const tier = TierUtils.determineTier(totalScore, goatStatus.isGoat);

    const aggregated: AggregatedScore = {
      totalScore,
      chainScores,
      tier,
      goatStatus,
    };

    // Update cache
    if (this.config.cacheEnabled) {
      this.scoreCache.set(cacheKey, { score: aggregated, timestamp: Date.now() });
    }

    return aggregated;
  }

  /**
   * Get current tier for an account
   */
  async getTier(account: string, chainId?: number): Promise<Tier> {
    const contract = this.getRegistry(chainId);
    return contract.getTier(account);
  }

  /**
   * Get GOAT status
   */
  async getGoatStatus(account: string, chainId?: number): Promise<GoatStatus> {
    const contract = this.getRegistry(chainId);
    const result = await contract.getGoatStatus(account);
    return {
      isGoat: result.isGoat,
      achievedAt: result.achievedAt,
      scoreAtAchievement: result.scoreAtAchievement,
      epochNumber: result.epochNumber,
    };
  }

  /**
   * Get current GOAT threshold
   */
  async getCurrentThreshold(chainId?: number): Promise<bigint> {
    const contract = this.getRegistry(chainId);
    return contract.getCurrentThreshold();
  }

  /**
   * Get current epoch info
   */
  async getEpochInfo(chainId?: number): Promise<EpochInfo> {
    const contract = this.getRegistry(chainId);
    const [epochNumber, threshold] = await Promise.all([
      contract.getCurrentEpoch(),
      contract.getCurrentThreshold(),
    ]);

    return {
      epochNumber,
      startTime: 0n, // Would need additional contract call
      duration: 0n,
      currentThreshold: threshold,
      totalGoats: 0n,
      totalParticipants: 0n,
    };
  }

  // ============ Write Functions ============

  /**
   * Submit an achievement for verification
   */
  async submitAchievement(
    params: SubmitAchievementParams,
    options?: TransactionOptions,
    chainId?: number
  ): Promise<AchievementSubmission> {
    if (!this.signer) {
      throw new Error('Signer required for write operations');
    }

    const contract = this.getRegistry(chainId);
    const tx = await contract.submitAchievement(
      params.category,
      params.points,
      params.evidenceURI,
      params.attesters,
      { ...options }
    );

    const receipt = await tx.wait();
    const achievementId = receipt.logs[0]?.topics[1] || '';

    return {
      achievementId,
      transactionHash: receipt.hash,
      chainId: chainId || this.config.defaultChainId!,
    };
  }

  /**
   * Verify/attest to an achievement
   */
  async verifyAchievement(
    achievementId: string,
    approved: boolean,
    options?: TransactionOptions,
    chainId?: number
  ): Promise<string> {
    if (!this.signer) {
      throw new Error('Signer required for write operations');
    }

    const contract = this.getRegistry(chainId);
    const tx = await contract.verifyAchievement(achievementId, approved, { ...options });
    const receipt = await tx.wait();
    return receipt.hash;
  }

  /**
   * Sync score to other chains
   */
  async syncScoreCrossChain(
    account: string,
    targetChains?: number[],
    chainId?: number
  ): Promise<CrossChainSyncResult> {
    if (!this.signer) {
      throw new Error('Signer required for write operations');
    }

    const bridge = this.getBridge(chainId);
    const score = await this.getDetailedScore(account, chainId);

    if (targetChains && targetChains.length === 1) {
      // Single chain sync
      const fee = await bridge.estimateFee(targetChains[0], 256);
      const tx = await bridge.sendScoreUpdate(account, score, targetChains[0], { value: fee });
      const receipt = await tx.wait();

      return {
        messageIds: [receipt.logs[0]?.topics[1] || ''],
        targetChains,
        fees: [fee],
      };
    } else {
      // Broadcast to all chains
      const activeChains = await bridge.getActiveChains();
      const totalFee = await this.estimateBroadcastFee(chainId);
      const tx = await bridge.broadcastScore(account, score, { value: totalFee });
      const receipt = await tx.wait();

      return {
        messageIds: [], // Would parse from logs
        targetChains: activeChains,
        fees: [totalFee],
      };
    }
  }

  /**
   * Estimate fee for cross-chain sync
   */
  async estimateSyncFee(destinationChainId: number, chainId?: number): Promise<bigint> {
    const bridge = this.getBridge(chainId);
    return bridge.estimateFee(destinationChainId, 256);
  }

  /**
   * Estimate total fee for broadcasting to all chains
   */
  async estimateBroadcastFee(chainId?: number): Promise<bigint> {
    const bridge = this.getBridge(chainId);
    const activeChains: number[] = await bridge.getActiveChains();

    let totalFee = 0n;
    for (const destChain of activeChains) {
      const fee = await bridge.estimateFee(destChain, 256);
      totalFee += fee;
    }

    return totalFee;
  }

  // ============ Event Subscriptions ============

  /**
   * Subscribe to score updates
   */
  onScoreUpdated(
    callback: EventCallback<ScoreUpdatedEvent>,
    account?: string,
    chainId?: number
  ): () => void {
    const contract = this.getRegistry(chainId);

    const filter = account
      ? contract.filters.ScoreUpdated(account)
      : contract.filters.ScoreUpdated();

    const handler = (
      accountAddr: string,
      category: number,
      points: bigint,
      newTotal: bigint,
      sourceChainId: number,
      event: ethers.EventLog
    ) => {
      callback({
        account: accountAddr,
        category: category as ScoreCategory,
        points,
        newTotal,
        sourceChainId,
        blockNumber: BigInt(event.blockNumber),
        transactionHash: event.transactionHash,
      });
    };

    contract.on(filter, handler);

    return () => {
      contract.off(filter, handler);
    };
  }

  /**
   * Subscribe to GOAT achievements
   */
  onGoatAchieved(
    callback: EventCallback<GoatAchievedEvent>,
    chainId?: number
  ): () => void {
    const contract = this.getRegistry(chainId);
    const filter = contract.filters.GoatAchieved();

    const handler = (
      account: string,
      score: bigint,
      epochNumber: bigint,
      timestamp: bigint,
      event: ethers.EventLog
    ) => {
      callback({
        account,
        score,
        epochNumber,
        timestamp,
        blockNumber: BigInt(event.blockNumber),
        transactionHash: event.transactionHash,
      });
    };

    contract.on(filter, handler);

    return () => {
      contract.off(filter, handler);
    };
  }

  // ============ Utility Functions ============

  /**
   * Upload evidence to IPFS
   */
  async uploadEvidence(data: object | string): Promise<string> {
    return IPFSUtils.upload(data, this.config.ipfsGateway!);
  }

  /**
   * Get evidence from IPFS
   */
  async getEvidence<T>(uri: string): Promise<T> {
    return IPFSUtils.fetch<T>(uri, this.config.ipfsGateway!);
  }

  /**
   * Clear the score cache
   */
  clearCache(): void {
    this.scoreCache.clear();
  }

  // ============ Private Helpers ============

  private getRegistry(chainId?: number): ethers.Contract {
    const id = chainId || this.config.defaultChainId!;
    const contract = this.registryContracts.get(id);
    if (!contract) {
      throw new Error(`Registry not initialized for chain ${id}`);
    }
    return contract;
  }

  private getBridge(chainId?: number): ethers.Contract {
    const id = chainId || this.config.defaultChainId!;
    const contract = this.bridgeContracts.get(id);
    if (!contract) {
      throw new Error(`Bridge not initialized for chain ${id}`);
    }
    return contract;
  }
}
