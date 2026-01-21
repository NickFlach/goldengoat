/**
 * GoldenGoat Oracle Service
 * Verifies off-chain achievements and provides attestation data
 */

import { ethers } from 'ethers';

interface OracleConfig {
  privateKey: string;
  rpcUrls: Record<number, string>;
  registryAddresses: Record<number, string>;
  supportedIntegrations: string[];
}

interface AchievementVerification {
  achievementId: string;
  chainId: number;
  verified: boolean;
  score: number;
  category: number;
  evidence: any;
  timestamp: number;
}

interface IntegrationData {
  source: string;
  userId: string;
  metrics: Record<string, number>;
  timestamp: number;
  signature?: string;
}

// Supported integrations for cross-application scoring
const INTEGRATIONS = {
  GITHUB: 'github',
  DISCORD: 'discord',
  TWITTER: 'twitter',
  LENS: 'lens',
  FARCASTER: 'farcaster',
  GITCOIN: 'gitcoin',
  ENS: 'ens',
  POAP: 'poap',
} as const;

class GoldenGoatOracle {
  private config: OracleConfig;
  private signer: ethers.Wallet;
  private providers: Map<number, ethers.Provider> = new Map();
  private verificationQueue: AchievementVerification[] = [];

  constructor(config: OracleConfig) {
    this.config = config;
    this.signer = new ethers.Wallet(config.privateKey);
    this.initializeProviders();
  }

  private initializeProviders(): void {
    for (const [chainIdStr, rpcUrl] of Object.entries(this.config.rpcUrls)) {
      const chainId = parseInt(chainIdStr);
      this.providers.set(chainId, new ethers.JsonRpcProvider(rpcUrl));
    }
  }

  /**
   * Start the oracle service
   */
  async start(): Promise<void> {
    console.log('🐐 GoldenGoat Oracle starting...');
    console.log(`   Supported integrations: ${this.config.supportedIntegrations.join(', ')}`);

    // Start listening for verification requests
    this.startEventListeners();

    // Start processing queue
    this.startQueueProcessor();

    console.log('🐐 GoldenGoat Oracle running');
  }

  /**
   * Listen for achievement verification requests
   */
  private startEventListeners(): void {
    for (const [chainId, address] of Object.entries(this.config.registryAddresses)) {
      const provider = this.providers.get(parseInt(chainId));
      if (!provider || !address) continue;

      // Listen for AchievementSubmitted events
      const filter = {
        address,
        topics: [
          ethers.id('AchievementSubmitted(bytes32,address,uint8,uint256,string)'),
        ],
      };

      provider.on(filter, (log) => {
        this.handleAchievementSubmitted(log, parseInt(chainId));
      });

      console.log(`   Listening on chain ${chainId}`);
    }
  }

  /**
   * Handle achievement submission events
   */
  private async handleAchievementSubmitted(log: ethers.Log, chainId: number): Promise<void> {
    try {
      // Decode event
      const iface = new ethers.Interface([
        'event AchievementSubmitted(bytes32 indexed achievementId, address indexed achiever, uint8 category, uint256 points, string evidenceURI)',
      ]);
      const decoded = iface.parseLog(log);

      if (!decoded) return;

      const { achievementId, achiever, category, points, evidenceURI } = decoded.args;

      console.log(`\n📝 New achievement submitted:`);
      console.log(`   ID: ${achievementId}`);
      console.log(`   Achiever: ${achiever}`);
      console.log(`   Category: ${category}`);
      console.log(`   Points: ${points}`);

      // Fetch and verify evidence
      const verification = await this.verifyAchievement(
        achievementId,
        achiever,
        Number(category),
        Number(points),
        evidenceURI,
        chainId
      );

      this.verificationQueue.push(verification);
    } catch (error) {
      console.error('Error handling achievement submission:', error);
    }
  }

  /**
   * Verify an achievement
   */
  private async verifyAchievement(
    achievementId: string,
    achiever: string,
    category: number,
    points: number,
    evidenceURI: string,
    chainId: number
  ): Promise<AchievementVerification> {
    try {
      // Fetch evidence from IPFS
      const evidence = await this.fetchEvidence(evidenceURI);

      // Verify based on integration type
      let verified = false;
      let computedScore = 0;

      if (evidence.source) {
        switch (evidence.source) {
          case INTEGRATIONS.GITHUB:
            ({ verified, score: computedScore } = await this.verifyGitHubAchievement(evidence));
            break;
          case INTEGRATIONS.DISCORD:
            ({ verified, score: computedScore } = await this.verifyDiscordAchievement(evidence));
            break;
          case INTEGRATIONS.GITCOIN:
            ({ verified, score: computedScore } = await this.verifyGitcoinAchievement(evidence));
            break;
          default:
            // Generic verification
            ({ verified, score: computedScore } = await this.verifyGenericAchievement(evidence));
        }
      }

      // Check if claimed points are reasonable
      if (computedScore > 0 && points <= computedScore) {
        verified = true;
      } else if (points > computedScore) {
        verified = false; // Overclaimed
      }

      return {
        achievementId,
        chainId,
        verified,
        score: computedScore,
        category,
        evidence,
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('Verification error:', error);
      return {
        achievementId,
        chainId,
        verified: false,
        score: 0,
        category,
        evidence: null,
        timestamp: Date.now(),
      };
    }
  }

  /**
   * Fetch evidence from IPFS
   */
  private async fetchEvidence(uri: string): Promise<any> {
    const httpUrl = uri.replace('ipfs://', 'https://ipfs.io/ipfs/');
    const response = await fetch(httpUrl);
    return response.json();
  }

  /**
   * Verify GitHub-based achievements
   */
  private async verifyGitHubAchievement(
    evidence: IntegrationData
  ): Promise<{ verified: boolean; score: number }> {
    // Verify GitHub metrics
    // In production, this would call GitHub API
    const { metrics } = evidence;

    let score = 0;

    // Score based on contributions
    if (metrics.commits) score += Math.min(metrics.commits, 100);
    if (metrics.pullRequests) score += metrics.pullRequests * 5;
    if (metrics.issues) score += metrics.issues * 2;
    if (metrics.reviews) score += metrics.reviews * 3;

    return { verified: score > 0, score };
  }

  /**
   * Verify Discord-based achievements
   */
  private async verifyDiscordAchievement(
    evidence: IntegrationData
  ): Promise<{ verified: boolean; score: number }> {
    const { metrics } = evidence;

    let score = 0;

    // Score based on community participation
    if (metrics.messages) score += Math.min(metrics.messages / 10, 50);
    if (metrics.helpfulResponses) score += metrics.helpfulResponses * 5;
    if (metrics.eventsAttended) score += metrics.eventsAttended * 10;

    return { verified: score > 0, score };
  }

  /**
   * Verify Gitcoin-based achievements
   */
  private async verifyGitcoinAchievement(
    evidence: IntegrationData
  ): Promise<{ verified: boolean; score: number }> {
    const { metrics } = evidence;

    let score = 0;

    // Score based on Gitcoin participation
    if (metrics.donationsCount) score += metrics.donationsCount * 5;
    if (metrics.grantsSupported) score += metrics.grantsSupported * 10;
    if (metrics.passportScore) score += Math.min(metrics.passportScore, 50);

    return { verified: score > 0, score };
  }

  /**
   * Verify generic achievements
   */
  private async verifyGenericAchievement(
    evidence: IntegrationData
  ): Promise<{ verified: boolean; score: number }> {
    // Basic verification - check for required fields
    const hasValidData = evidence.userId && evidence.timestamp;
    return { verified: hasValidData, score: hasValidData ? 10 : 0 };
  }

  /**
   * Process verification queue
   */
  private startQueueProcessor(): void {
    setInterval(async () => {
      if (this.verificationQueue.length === 0) return;

      const verification = this.verificationQueue.shift();
      if (!verification) return;

      try {
        await this.submitVerification(verification);
      } catch (error) {
        console.error('Failed to submit verification:', error);
        // Re-queue with backoff
        this.verificationQueue.push(verification);
      }
    }, 5000); // Process every 5 seconds
  }

  /**
   * Submit verification to contract
   */
  private async submitVerification(verification: AchievementVerification): Promise<void> {
    const provider = this.providers.get(verification.chainId);
    const registryAddress = this.config.registryAddresses[verification.chainId];

    if (!provider || !registryAddress) {
      console.error(`Chain ${verification.chainId} not configured`);
      return;
    }

    const connectedSigner = this.signer.connect(provider);

    const registry = new ethers.Contract(
      registryAddress,
      ['function verifyAchievement(bytes32 achievementId, bool approved) external'],
      connectedSigner
    );

    console.log(`\n✅ Submitting verification:`);
    console.log(`   Achievement: ${verification.achievementId}`);
    console.log(`   Verified: ${verification.verified}`);
    console.log(`   Score: ${verification.score}`);

    const tx = await registry.verifyAchievement(
      verification.achievementId,
      verification.verified
    );
    await tx.wait();

    console.log(`   Transaction: ${tx.hash}`);
  }

  /**
   * Aggregate cross-application scores for a user
   */
  async aggregateCrossAppScore(walletAddress: string): Promise<Record<string, number>> {
    const scores: Record<string, number> = {};

    // In production, this would query each integration
    // For now, return placeholder structure

    for (const integration of this.config.supportedIntegrations) {
      try {
        const score = await this.getIntegrationScore(walletAddress, integration);
        scores[integration] = score;
      } catch (error) {
        scores[integration] = 0;
      }
    }

    return scores;
  }

  /**
   * Get score from specific integration
   */
  private async getIntegrationScore(walletAddress: string, integration: string): Promise<number> {
    // Would call integration-specific APIs
    // Return mock data for now
    return Math.floor(Math.random() * 100);
  }
}

// Main entry point
async function main() {
  const config: OracleConfig = {
    privateKey: process.env.ORACLE_PRIVATE_KEY || '',
    rpcUrls: {
      1: process.env.ETH_RPC_URL || 'https://eth.llamarpc.com',
      137: process.env.POLYGON_RPC_URL || 'https://polygon.llamarpc.com',
      42161: process.env.ARBITRUM_RPC_URL || 'https://arb1.arbitrum.io/rpc',
    },
    registryAddresses: {
      1: process.env.ETH_REGISTRY_ADDRESS || '',
      137: process.env.POLYGON_REGISTRY_ADDRESS || '',
      42161: process.env.ARBITRUM_REGISTRY_ADDRESS || '',
    },
    supportedIntegrations: Object.values(INTEGRATIONS),
  };

  const oracle = new GoldenGoatOracle(config);
  await oracle.start();
}

main().catch(console.error);

export { GoldenGoatOracle, INTEGRATIONS };
