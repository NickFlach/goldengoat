/**
 * GoldenGoat Service
 * Backend service for interacting with the GoldenGoat protocol
 */

import { ethers } from 'ethers';
import { CacheService } from './CacheService';

// Types
interface Score {
  total: bigint;
  impact: bigint;
  innovation: bigint;
  collaboration: bigint;
  integrity: bigint;
  persistence: bigint;
  lastUpdated: bigint;
  sourceChainId: number;
}

interface GoatStatus {
  isGoat: boolean;
  achievedAt: bigint;
  scoreAtAchievement: bigint;
  epochNumber: bigint;
}

interface AggregatedScore {
  totalScore: bigint;
  chainScores: Map<number, Score>;
  tier: number;
  goatStatus: GoatStatus;
}

// Chain configurations
const CHAINS: Record<number, { rpcUrl: string; registryAddress: string }> = {
  1: {
    rpcUrl: process.env.ETH_RPC_URL || 'https://eth.llamarpc.com',
    registryAddress: process.env.ETH_REGISTRY_ADDRESS || '',
  },
  137: {
    rpcUrl: process.env.POLYGON_RPC_URL || 'https://polygon.llamarpc.com',
    registryAddress: process.env.POLYGON_REGISTRY_ADDRESS || '',
  },
  42161: {
    rpcUrl: process.env.ARBITRUM_RPC_URL || 'https://arb1.arbitrum.io/rpc',
    registryAddress: process.env.ARBITRUM_REGISTRY_ADDRESS || '',
  },
};

// Contract ABI (minimal)
const REGISTRY_ABI = [
  'function getScore(address account) view returns (uint256)',
  'function getDetailedScore(address account) view returns (tuple(uint256 total, uint256 impact, uint256 innovation, uint256 collaboration, uint256 integrity, uint256 persistence, uint256 lastUpdated, uint32 sourceChainId))',
  'function getTier(address account) view returns (uint8)',
  'function getGoatStatus(address account) view returns (tuple(bool isGoat, uint256 achievedAt, uint256 scoreAtAchievement, uint256 epochNumber))',
  'function getCurrentThreshold() view returns (uint256)',
  'function getCurrentEpoch() view returns (uint256)',
];

export class GoldenGoatService {
  private providers: Map<number, ethers.Provider> = new Map();
  private contracts: Map<number, ethers.Contract> = new Map();
  private cache: CacheService;

  constructor(cache: CacheService) {
    this.cache = cache;
    this.initializeProviders();
  }

  private initializeProviders(): void {
    for (const [chainIdStr, config] of Object.entries(CHAINS)) {
      const chainId = parseInt(chainIdStr);
      if (config.registryAddress) {
        const provider = new ethers.JsonRpcProvider(config.rpcUrl);
        this.providers.set(chainId, provider);

        const contract = new ethers.Contract(
          config.registryAddress,
          REGISTRY_ABI,
          provider
        );
        this.contracts.set(chainId, contract);
      }
    }
  }

  private getContract(chainId: number): ethers.Contract {
    const contract = this.contracts.get(chainId);
    if (!contract) {
      throw new Error(`Chain ${chainId} not configured`);
    }
    return contract;
  }

  async getScore(address: string, chainId: number): Promise<bigint> {
    const cacheKey = `score:${chainId}:${address}`;
    const cached = await this.cache.get<string>(cacheKey);
    if (cached) {
      return BigInt(cached);
    }

    const contract = this.getContract(chainId);
    const score = await contract.getScore(address);

    await this.cache.set(cacheKey, score.toString(), 60); // Cache for 1 minute

    return score;
  }

  async getDetailedScore(address: string, chainId: number): Promise<Score> {
    const cacheKey = `detailed:${chainId}:${address}`;
    const cached = await this.cache.get<Score>(cacheKey);
    if (cached) {
      return cached;
    }

    const contract = this.getContract(chainId);
    const result = await contract.getDetailedScore(address);

    const score: Score = {
      total: result.total,
      impact: result.impact,
      innovation: result.innovation,
      collaboration: result.collaboration,
      integrity: result.integrity,
      persistence: result.persistence,
      lastUpdated: result.lastUpdated,
      sourceChainId: result.sourceChainId,
    };

    await this.cache.set(cacheKey, score, 60);

    return score;
  }

  async getAggregatedScore(address: string): Promise<AggregatedScore> {
    const cacheKey = `aggregated:${address}`;
    const cached = await this.cache.get<AggregatedScore>(cacheKey);
    if (cached) {
      // Restore Map from cached object
      cached.chainScores = new Map(Object.entries(cached.chainScores || {}));
      return cached;
    }

    const chainScores = new Map<number, Score>();
    let totalScore = 0n;

    // Fetch from all configured chains in parallel
    const chainIds = Array.from(this.contracts.keys());
    const results = await Promise.allSettled(
      chainIds.map(async (chainId) => {
        const score = await this.getDetailedScore(address, chainId);
        return { chainId, score };
      })
    );

    for (const result of results) {
      if (result.status === 'fulfilled') {
        const { chainId, score } = result.value;
        chainScores.set(chainId, score);
        totalScore += score.total;
      }
    }

    // Get GOAT status from primary chain
    const goatStatus = await this.getGoatStatus(address, 1).catch(() => ({
      isGoat: false,
      achievedAt: 0n,
      scoreAtAchievement: 0n,
      epochNumber: 0n,
    }));

    const tier = this.determineTier(totalScore, goatStatus.isGoat);

    const aggregated: AggregatedScore = {
      totalScore,
      chainScores,
      tier,
      goatStatus,
    };

    // Cache with serializable chain scores
    const cacheValue = {
      ...aggregated,
      chainScores: Object.fromEntries(chainScores),
    };
    await this.cache.set(cacheKey, cacheValue, 60);

    return aggregated;
  }

  async getTier(address: string, chainId: number): Promise<number> {
    const contract = this.getContract(chainId);
    return contract.getTier(address);
  }

  async getGoatStatus(address: string, chainId: number): Promise<GoatStatus> {
    const contract = this.getContract(chainId);
    const result = await contract.getGoatStatus(address);

    return {
      isGoat: result.isGoat,
      achievedAt: result.achievedAt,
      scoreAtAchievement: result.scoreAtAchievement,
      epochNumber: result.epochNumber,
    };
  }

  async getCurrentThreshold(chainId: number): Promise<bigint> {
    const contract = this.getContract(chainId);
    return contract.getCurrentThreshold();
  }

  async getCurrentEpoch(chainId: number): Promise<bigint> {
    const contract = this.getContract(chainId);
    return contract.getCurrentEpoch();
  }

  private determineTier(score: bigint, isGoat: boolean): number {
    if (isGoat) return 4; // GoldenGoat
    if (score >= 1000n) return 3; // Champion
    if (score >= 500n) return 2; // Leader
    if (score >= 100n) return 1; // Contributor
    return 0; // Newcomer
  }

  // Leaderboard methods
  async getLeaderboard(
    chainId: number,
    limit: number = 100,
    offset: number = 0
  ): Promise<{ address: string; score: bigint; tier: number }[]> {
    // This would typically query an indexer database
    // For now, return empty array - would be populated by IndexerService
    return [];
  }

  async getGoatList(chainId: number): Promise<{ address: string; achievedAt: bigint }[]> {
    // Query from indexer database
    return [];
  }

  // Achievement methods
  async getAchievement(achievementId: string, chainId: number): Promise<any> {
    // Fetch from contract or indexer
    return null;
  }

  async getPendingAchievements(address: string, chainId: number): Promise<any[]> {
    // Query from indexer
    return [];
  }
}
