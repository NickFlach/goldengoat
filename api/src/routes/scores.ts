/**
 * Score Routes
 */

import { Router, Request, Response, NextFunction } from 'express';
import { GoldenGoatService } from '../services/GoldenGoatService';

export function scoreRoutes(service: GoldenGoatService): Router {
  const router = Router();

  /**
   * GET /scores/:address
   * Get score for an address on a specific chain
   */
  router.get('/:address', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;
      const chainId = parseInt(req.query.chainId as string) || 1;

      const score = await service.getScore(address, chainId);

      res.json({
        success: true,
        data: {
          address,
          chainId,
          score: score.toString(),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /scores/:address/detailed
   * Get detailed score breakdown
   */
  router.get('/:address/detailed', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;
      const chainId = parseInt(req.query.chainId as string) || 1;

      const score = await service.getDetailedScore(address, chainId);

      res.json({
        success: true,
        data: {
          address,
          chainId,
          score: {
            total: score.total.toString(),
            impact: score.impact.toString(),
            innovation: score.innovation.toString(),
            collaboration: score.collaboration.toString(),
            integrity: score.integrity.toString(),
            persistence: score.persistence.toString(),
            lastUpdated: score.lastUpdated.toString(),
            sourceChainId: score.sourceChainId,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /scores/:address/aggregated
   * Get aggregated score across all chains
   */
  router.get('/:address/aggregated', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;

      const aggregated = await service.getAggregatedScore(address);

      // Convert chain scores map to object
      const chainScores: Record<string, string> = {};
      aggregated.chainScores.forEach((score, chainId) => {
        chainScores[chainId.toString()] = score.total.toString();
      });

      res.json({
        success: true,
        data: {
          address,
          totalScore: aggregated.totalScore.toString(),
          tier: aggregated.tier,
          tierName: getTierName(aggregated.tier),
          isGoat: aggregated.goatStatus.isGoat,
          chainScores,
          goatStatus: aggregated.goatStatus.isGoat ? {
            achievedAt: aggregated.goatStatus.achievedAt.toString(),
            scoreAtAchievement: aggregated.goatStatus.scoreAtAchievement.toString(),
            epochNumber: aggregated.goatStatus.epochNumber.toString(),
          } : null,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /scores/:address/tier
   * Get current tier for an address
   */
  router.get('/:address/tier', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;
      const chainId = parseInt(req.query.chainId as string) || 1;

      const tier = await service.getTier(address, chainId);

      res.json({
        success: true,
        data: {
          address,
          chainId,
          tier,
          tierName: getTierName(tier),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /scores/:address/goat-status
   * Get GOAT status for an address
   */
  router.get('/:address/goat-status', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;
      const chainId = parseInt(req.query.chainId as string) || 1;

      const status = await service.getGoatStatus(address, chainId);

      res.json({
        success: true,
        data: {
          address,
          chainId,
          isGoat: status.isGoat,
          achievedAt: status.isGoat ? status.achievedAt.toString() : null,
          scoreAtAchievement: status.isGoat ? status.scoreAtAchievement.toString() : null,
          epochNumber: status.isGoat ? status.epochNumber.toString() : null,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * GET /scores/threshold
   * Get current GOAT threshold
   */
  router.get('/threshold', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const chainId = parseInt(req.query.chainId as string) || 1;

      const threshold = await service.getCurrentThreshold(chainId);

      res.json({
        success: true,
        data: {
          chainId,
          threshold: threshold.toString(),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

function getTierName(tier: number): string {
  const names = ['Newcomer', 'Contributor', 'Leader', 'Champion', 'GoldenGoat'];
  return names[tier] || 'Unknown';
}
