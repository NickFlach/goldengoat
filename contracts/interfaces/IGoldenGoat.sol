// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title IGoldenGoat
 * @notice Core interface for the GoldenGoat scoring protocol
 * @dev All implementations must support cross-chain score aggregation
 */
interface IGoldenGoat {
    // ============ Enums ============

    enum ScoreCategory {
        Impact,
        Innovation,
        Collaboration,
        Integrity,
        Persistence
    }

    enum Tier {
        Newcomer,      // 0-99
        Contributor,   // 100-499
        Leader,        // 500-999
        Champion,      // 1000-threshold
        GoldenGoat     // >= dynamic threshold (permanent)
    }

    // ============ Structs ============

    struct Score {
        uint256 total;
        uint256 impact;
        uint256 innovation;
        uint256 collaboration;
        uint256 integrity;
        uint256 persistence;
        uint256 lastUpdated;
        uint32 sourceChainId;
    }

    struct Achievement {
        bytes32 id;
        address achiever;
        ScoreCategory category;
        uint256 points;
        string evidenceURI;
        address[] attesters;
        uint256 timestamp;
        bool verified;
    }

    struct GoatStatus {
        bool isGoat;
        uint256 achievedAt;
        uint256 scoreAtAchievement;
        uint256 epochNumber;
    }

    // ============ Events ============

    event ScoreUpdated(
        address indexed account,
        ScoreCategory indexed category,
        uint256 points,
        uint256 newTotal,
        uint32 sourceChainId
    );

    event AchievementSubmitted(
        bytes32 indexed achievementId,
        address indexed achiever,
        ScoreCategory category,
        uint256 points,
        string evidenceURI
    );

    event AchievementVerified(
        bytes32 indexed achievementId,
        address indexed verifier,
        bool approved
    );

    event GoatAchieved(
        address indexed account,
        uint256 score,
        uint256 epochNumber,
        uint256 timestamp
    );

    event ThresholdUpdated(
        uint256 oldThreshold,
        uint256 newThreshold,
        uint256 epochNumber
    );

    event RewardDistributed(
        address indexed recipient,
        uint256 amount,
        uint256 epochNumber
    );

    event CrossChainScoreReceived(
        address indexed account,
        uint256 score,
        uint32 sourceChainId
    );

    // ============ Core Functions ============

    /**
     * @notice Get the total score for an account
     * @param account The address to query
     * @return The total aggregated score
     */
    function getScore(address account) external view returns (uint256);

    /**
     * @notice Get detailed score breakdown for an account
     * @param account The address to query
     * @return score The full Score struct with category breakdown
     */
    function getDetailedScore(address account) external view returns (Score memory score);

    /**
     * @notice Get the current tier for an account
     * @param account The address to query
     * @return The current tier
     */
    function getTier(address account) external view returns (Tier);

    /**
     * @notice Check if an account has achieved GoldenGoat status
     * @param account The address to query
     * @return status The GoatStatus struct
     */
    function getGoatStatus(address account) external view returns (GoatStatus memory status);

    /**
     * @notice Submit an achievement for verification
     * @param category The score category
     * @param points The points to award if verified
     * @param evidenceURI IPFS URI containing evidence
     * @param attesters Addresses who can attest to this achievement
     * @return achievementId The unique ID for this achievement
     */
    function submitAchievement(
        ScoreCategory category,
        uint256 points,
        string calldata evidenceURI,
        address[] calldata attesters
    ) external returns (bytes32 achievementId);

    /**
     * @notice Verify/attest to a submitted achievement
     * @param achievementId The achievement to verify
     * @param approved Whether to approve the achievement
     */
    function verifyAchievement(bytes32 achievementId, bool approved) external;

    /**
     * @notice Get the current dynamic threshold for GOAT status
     * @return The current threshold score
     */
    function getCurrentThreshold() external view returns (uint256);

    /**
     * @notice Get the current epoch number
     * @return The epoch number
     */
    function getCurrentEpoch() external view returns (uint256);

    // ============ Cross-Chain Functions ============

    /**
     * @notice Receive score update from another chain
     * @param account The account to update
     * @param score The score data from source chain
     * @param sourceChainId The originating chain ID
     */
    function receiveCrossChainScore(
        address account,
        Score calldata score,
        uint32 sourceChainId
    ) external;

    /**
     * @notice Get aggregated score across all chains
     * @param account The address to query
     * @return The total aggregated cross-chain score
     */
    function getAggregatedScore(address account) external view returns (uint256);
}
