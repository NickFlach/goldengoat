// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../interfaces/IGoldenGoat.sol";

/**
 * @title ScoreLib
 * @notice Library for score calculations and tier determinations
 */
library ScoreLib {
    // Tier thresholds (base values, can be overridden by governance)
    uint256 constant CONTRIBUTOR_THRESHOLD = 100;
    uint256 constant LEADER_THRESHOLD = 500;
    uint256 constant CHAMPION_THRESHOLD = 1000;

    // Category weight basis points (10000 = 100%)
    uint256 constant BASIS_POINTS = 10000;

    /**
     * @notice Calculate weighted total score from category scores
     * @param score The score struct with category breakdown
     * @param weights Array of weights for each category [impact, innovation, collaboration, integrity, persistence]
     * @return total The weighted total score
     */
    function calculateWeightedTotal(
        IGoldenGoat.Score memory score,
        uint256[5] memory weights
    ) internal pure returns (uint256 total) {
        total = (score.impact * weights[0] +
            score.innovation * weights[1] +
            score.collaboration * weights[2] +
            score.integrity * weights[3] +
            score.persistence * weights[4]) / BASIS_POINTS;
    }

    /**
     * @notice Determine tier based on score and dynamic threshold
     * @param totalScore The total score
     * @param dynamicThreshold The current GOAT threshold
     * @param isAlreadyGoat Whether account has already achieved GOAT
     * @return tier The determined tier
     */
    function determineTier(
        uint256 totalScore,
        uint256 dynamicThreshold,
        bool isAlreadyGoat
    ) internal pure returns (IGoldenGoat.Tier tier) {
        // Once a GOAT, always a GOAT
        if (isAlreadyGoat) {
            return IGoldenGoat.Tier.GoldenGoat;
        }

        if (totalScore >= dynamicThreshold) {
            return IGoldenGoat.Tier.GoldenGoat;
        } else if (totalScore >= CHAMPION_THRESHOLD) {
            return IGoldenGoat.Tier.Champion;
        } else if (totalScore >= LEADER_THRESHOLD) {
            return IGoldenGoat.Tier.Leader;
        } else if (totalScore >= CONTRIBUTOR_THRESHOLD) {
            return IGoldenGoat.Tier.Contributor;
        }
        return IGoldenGoat.Tier.Newcomer;
    }

    /**
     * @notice Calculate dynamic threshold based on participation metrics
     * @param baseThreshold Starting threshold
     * @param totalParticipants Number of active participants
     * @param currentGoatCount Number of current GOATs
     * @param epochDuration Duration of current epoch
     * @param targetGoatRate Target rate of new GOATs per epoch
     * @return newThreshold Adjusted threshold
     */
    function calculateDynamicThreshold(
        uint256 baseThreshold,
        uint256 totalParticipants,
        uint256 currentGoatCount,
        uint256 epochDuration,
        uint256 targetGoatRate
    ) internal pure returns (uint256 newThreshold) {
        // If participation is low, lower the threshold to encourage engagement
        if (totalParticipants < 100) {
            return baseThreshold;
        }

        // Calculate expected GOATs based on target rate
        uint256 expectedGoats = (totalParticipants * targetGoatRate) / BASIS_POINTS;

        // Adjust threshold based on actual vs expected
        if (currentGoatCount < expectedGoats) {
            // Too few GOATs, lower threshold (min 80% of base)
            uint256 adjustment = ((expectedGoats - currentGoatCount) * BASIS_POINTS) / expectedGoats;
            uint256 reduction = (baseThreshold * adjustment) / (BASIS_POINTS * 5); // Max 20% reduction
            newThreshold = baseThreshold > reduction ? baseThreshold - reduction : (baseThreshold * 80) / 100;
        } else if (currentGoatCount > expectedGoats * 2) {
            // Too many GOATs, raise threshold
            uint256 increase = ((currentGoatCount - expectedGoats) * baseThreshold) / (expectedGoats * 10);
            newThreshold = baseThreshold + increase;
        } else {
            newThreshold = baseThreshold;
        }
    }

    /**
     * @notice Merge scores from multiple chains
     * @param scores Array of scores from different chains
     * @return merged The merged score
     */
    function mergeScores(
        IGoldenGoat.Score[] memory scores
    ) internal pure returns (IGoldenGoat.Score memory merged) {
        for (uint256 i = 0; i < scores.length; i++) {
            merged.impact += scores[i].impact;
            merged.innovation += scores[i].innovation;
            merged.collaboration += scores[i].collaboration;
            merged.integrity += scores[i].integrity;
            merged.persistence += scores[i].persistence;

            if (scores[i].lastUpdated > merged.lastUpdated) {
                merged.lastUpdated = scores[i].lastUpdated;
            }
        }

        merged.total = merged.impact + merged.innovation + merged.collaboration +
                       merged.integrity + merged.persistence;
    }

    /**
     * @notice Validate score update to prevent gaming
     * @param currentScore Current score
     * @param newScore Proposed new score
     * @param maxIncreasePerUpdate Maximum allowed increase per update
     * @return valid Whether the update is valid
     */
    function validateScoreUpdate(
        uint256 currentScore,
        uint256 newScore,
        uint256 maxIncreasePerUpdate
    ) internal pure returns (bool valid) {
        // Score can only increase
        if (newScore < currentScore) {
            return false;
        }

        // Check max increase limit
        if (newScore - currentScore > maxIncreasePerUpdate) {
            return false;
        }

        return true;
    }

    /**
     * @notice Generate achievement ID
     * @param achiever The account submitting achievement
     * @param category The score category
     * @param evidenceURI The evidence URI
     * @param timestamp The submission timestamp
     * @return id The unique achievement ID
     */
    function generateAchievementId(
        address achiever,
        IGoldenGoat.ScoreCategory category,
        string memory evidenceURI,
        uint256 timestamp
    ) internal pure returns (bytes32 id) {
        return keccak256(abi.encodePacked(achiever, category, evidenceURI, timestamp));
    }
}
