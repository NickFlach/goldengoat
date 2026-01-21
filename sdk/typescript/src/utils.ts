/**
 * GoldenGoat Utility Functions
 */

import { Score, Tier, ScoreCategory, LeaderboardEntry } from './types';

// Tier thresholds
const TIER_THRESHOLDS = {
  CONTRIBUTOR: 100n,
  LEADER: 500n,
  CHAMPION: 1000n,
};

export const ScoreUtils = {
  /**
   * Calculate weighted total from category scores
   */
  calculateWeightedTotal(
    score: Score,
    weights: [bigint, bigint, bigint, bigint, bigint]
  ): bigint {
    const BASIS_POINTS = 10000n;
    return (
      (score.impact * weights[0] +
        score.innovation * weights[1] +
        score.collaboration * weights[2] +
        score.integrity * weights[3] +
        score.persistence * weights[4]) /
      BASIS_POINTS
    );
  },

  /**
   * Calculate percentage to next tier
   */
  progressToNextTier(currentScore: bigint, currentTier: Tier): number {
    let nextThreshold: bigint;
    let currentThreshold: bigint;

    switch (currentTier) {
      case Tier.Newcomer:
        currentThreshold = 0n;
        nextThreshold = TIER_THRESHOLDS.CONTRIBUTOR;
        break;
      case Tier.Contributor:
        currentThreshold = TIER_THRESHOLDS.CONTRIBUTOR;
        nextThreshold = TIER_THRESHOLDS.LEADER;
        break;
      case Tier.Leader:
        currentThreshold = TIER_THRESHOLDS.LEADER;
        nextThreshold = TIER_THRESHOLDS.CHAMPION;
        break;
      case Tier.Champion:
        // Progress to GOAT depends on dynamic threshold
        return 0;
      case Tier.GoldenGoat:
        return 100;
    }

    const progress = currentScore - currentThreshold;
    const range = nextThreshold - currentThreshold;

    return Number((progress * 100n) / range);
  },

  /**
   * Format score for display
   */
  formatScore(score: bigint): string {
    if (score >= 1000000n) {
      return `${(Number(score) / 1000000).toFixed(1)}M`;
    }
    if (score >= 1000n) {
      return `${(Number(score) / 1000).toFixed(1)}K`;
    }
    return score.toString();
  },

  /**
   * Calculate category distribution percentages
   */
  getCategoryDistribution(score: Score): Record<ScoreCategory, number> {
    const total = Number(score.total) || 1;
    return {
      [ScoreCategory.Impact]: (Number(score.impact) / total) * 100,
      [ScoreCategory.Innovation]: (Number(score.innovation) / total) * 100,
      [ScoreCategory.Collaboration]: (Number(score.collaboration) / total) * 100,
      [ScoreCategory.Integrity]: (Number(score.integrity) / total) * 100,
      [ScoreCategory.Persistence]: (Number(score.persistence) / total) * 100,
    };
  },

  /**
   * Merge scores from multiple chains
   */
  mergeScores(scores: Score[]): Score {
    const merged: Score = {
      total: 0n,
      impact: 0n,
      innovation: 0n,
      collaboration: 0n,
      integrity: 0n,
      persistence: 0n,
      lastUpdated: 0n,
      sourceChainId: 0,
    };

    for (const score of scores) {
      merged.impact += score.impact;
      merged.innovation += score.innovation;
      merged.collaboration += score.collaboration;
      merged.integrity += score.integrity;
      merged.persistence += score.persistence;

      if (score.lastUpdated > merged.lastUpdated) {
        merged.lastUpdated = score.lastUpdated;
        merged.sourceChainId = score.sourceChainId;
      }
    }

    merged.total =
      merged.impact +
      merged.innovation +
      merged.collaboration +
      merged.integrity +
      merged.persistence;

    return merged;
  },
};

export const TierUtils = {
  /**
   * Determine tier from score
   */
  determineTier(score: bigint, isGoat: boolean, dynamicThreshold?: bigint): Tier {
    if (isGoat) return Tier.GoldenGoat;
    if (dynamicThreshold && score >= dynamicThreshold) return Tier.GoldenGoat;
    if (score >= TIER_THRESHOLDS.CHAMPION) return Tier.Champion;
    if (score >= TIER_THRESHOLDS.LEADER) return Tier.Leader;
    if (score >= TIER_THRESHOLDS.CONTRIBUTOR) return Tier.Contributor;
    return Tier.Newcomer;
  },

  /**
   * Get tier name
   */
  getTierName(tier: Tier): string {
    const names = ['Newcomer', 'Contributor', 'Leader', 'Champion', 'GoldenGoat'];
    return names[tier];
  },

  /**
   * Get tier color (for UI)
   */
  getTierColor(tier: Tier): string {
    const colors = [
      '#6B7280', // Newcomer - Gray
      '#10B981', // Contributor - Green
      '#3B82F6', // Leader - Blue
      '#8B5CF6', // Champion - Purple
      '#F59E0B', // GoldenGoat - Gold
    ];
    return colors[tier];
  },

  /**
   * Get tier emoji
   */
  getTierEmoji(tier: Tier): string {
    const emojis = ['🌱', '⭐', '🌟', '💫', '🐐'];
    return emojis[tier];
  },

  /**
   * Get threshold for tier
   */
  getThreshold(tier: Tier): bigint {
    switch (tier) {
      case Tier.Newcomer:
        return 0n;
      case Tier.Contributor:
        return TIER_THRESHOLDS.CONTRIBUTOR;
      case Tier.Leader:
        return TIER_THRESHOLDS.LEADER;
      case Tier.Champion:
        return TIER_THRESHOLDS.CHAMPION;
      case Tier.GoldenGoat:
        return 0n; // Dynamic
    }
  },
};

export const CategoryUtils = {
  /**
   * Get category name
   */
  getCategoryName(category: ScoreCategory): string {
    const names = ['Impact', 'Innovation', 'Collaboration', 'Integrity', 'Persistence'];
    return names[category];
  },

  /**
   * Get category description
   */
  getCategoryDescription(category: ScoreCategory): string {
    const descriptions = [
      'Real-world positive change and measurable outcomes',
      'Novel solutions and creative approaches to problems',
      'Helping others succeed and building community',
      'Consistent ethical behavior and trustworthiness',
      'Long-term commitment and sustained effort',
    ];
    return descriptions[category];
  },

  /**
   * Get category icon
   */
  getCategoryIcon(category: ScoreCategory): string {
    const icons = ['🌍', '💡', '🤝', '🎯', '🔥'];
    return icons[category];
  },

  /**
   * Get all categories
   */
  getAllCategories(): ScoreCategory[] {
    return [
      ScoreCategory.Impact,
      ScoreCategory.Innovation,
      ScoreCategory.Collaboration,
      ScoreCategory.Integrity,
      ScoreCategory.Persistence,
    ];
  },
};

export const IPFSUtils = {
  /**
   * Convert IPFS URI to HTTP URL
   */
  toHttpUrl(uri: string, gateway: string): string {
    if (uri.startsWith('ipfs://')) {
      const cid = uri.replace('ipfs://', '');
      return `${gateway}${cid}`;
    }
    return uri;
  },

  /**
   * Upload data to IPFS (placeholder - would use pinning service)
   */
  async upload(data: object | string, gateway: string): Promise<string> {
    // In production, this would upload to a pinning service like Pinata, Infura, or web3.storage
    // For now, return a placeholder
    const content = typeof data === 'string' ? data : JSON.stringify(data);
    const hash = await hashContent(content);
    return `ipfs://${hash}`;
  },

  /**
   * Fetch data from IPFS
   */
  async fetch<T>(uri: string, gateway: string): Promise<T> {
    const url = IPFSUtils.toHttpUrl(uri, gateway);
    const response = await fetch(url);
    return response.json();
  },
};

export const AddressUtils = {
  /**
   * Shorten address for display
   */
  shorten(address: string, chars = 4): string {
    return `${address.slice(0, chars + 2)}...${address.slice(-chars)}`;
  },

  /**
   * Check if valid Ethereum address
   */
  isValid(address: string): boolean {
    return /^0x[a-fA-F0-9]{40}$/.test(address);
  },

  /**
   * Checksum address
   */
  toChecksum(address: string): string {
    // Simplified - in production use ethers.getAddress
    return address;
  },
};

export const TimeUtils = {
  /**
   * Format timestamp to relative time
   */
  formatRelative(timestamp: bigint): string {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const diff = now - timestamp;

    if (diff < 60n) return 'just now';
    if (diff < 3600n) return `${diff / 60n}m ago`;
    if (diff < 86400n) return `${diff / 3600n}h ago`;
    if (diff < 604800n) return `${diff / 86400n}d ago`;
    if (diff < 2592000n) return `${diff / 604800n}w ago`;
    return `${diff / 2592000n}mo ago`;
  },

  /**
   * Format timestamp to date string
   */
  formatDate(timestamp: bigint): string {
    return new Date(Number(timestamp) * 1000).toLocaleDateString();
  },

  /**
   * Get epoch end time
   */
  getEpochEnd(epochStart: bigint, duration: bigint): bigint {
    return epochStart + duration;
  },

  /**
   * Time remaining in epoch
   */
  epochTimeRemaining(epochStart: bigint, duration: bigint): bigint {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const end = epochStart + duration;
    return end > now ? end - now : 0n;
  },
};

// Simple hash function for demo purposes
async function hashContent(content: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(content);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return 'Qm' + hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 44);
}

export default {
  ScoreUtils,
  TierUtils,
  CategoryUtils,
  IPFSUtils,
  AddressUtils,
  TimeUtils,
};
