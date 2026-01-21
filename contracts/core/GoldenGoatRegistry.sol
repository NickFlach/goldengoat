// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";

import "../interfaces/IGoldenGoat.sol";
import "../interfaces/ICrossChainBridge.sol";
import "../libraries/ScoreLib.sol";

/**
 * @title GoldenGoatRegistry
 * @notice Core registry for the GoldenGoat scoring protocol
 * @dev Implements UUPS upgradeable pattern for protocol evolution
 */
contract GoldenGoatRegistry is
    Initializable,
    AccessControlUpgradeable,
    UUPSUpgradeable,
    ReentrancyGuardUpgradeable,
    PausableUpgradeable,
    IGoldenGoat
{
    using ScoreLib for IGoldenGoat.Score;

    // ============ Roles ============

    bytes32 public constant ORACLE_ROLE = keccak256("ORACLE_ROLE");
    bytes32 public constant BRIDGE_ROLE = keccak256("BRIDGE_ROLE");
    bytes32 public constant GOVERNANCE_ROLE = keccak256("GOVERNANCE_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    // ============ State ============

    /// @notice Chain ID for this deployment
    uint32 public chainId;

    /// @notice Current epoch number
    uint256 public currentEpoch;

    /// @notice Epoch duration in seconds
    uint256 public epochDuration;

    /// @notice Epoch start timestamp
    uint256 public epochStartTime;

    /// @notice Current dynamic threshold for GOAT status
    uint256 public goatThreshold;

    /// @notice Base threshold (governance controlled)
    uint256 public baseThreshold;

    /// @notice Maximum score increase per update
    uint256 public maxScoreIncreasePerUpdate;

    /// @notice Required attestations for achievement verification
    uint256 public requiredAttestations;

    /// @notice Category weights (basis points, sum to 10000)
    uint256[5] public categoryWeights;

    /// @notice Cross-chain bridge contract
    ICrossChainBridge public bridge;

    /// @notice Account scores on this chain
    mapping(address => Score) private localScores;

    /// @notice Cross-chain scores by source chain
    mapping(address => mapping(uint32 => Score)) private crossChainScores;

    /// @notice Active chains for each account
    mapping(address => uint32[]) private accountChains;

    /// @notice GOAT status for accounts
    mapping(address => GoatStatus) private goatStatuses;

    /// @notice Achievement records
    mapping(bytes32 => Achievement) private achievements;

    /// @notice Achievement attestations
    mapping(bytes32 => mapping(address => bool)) private attestations;

    /// @notice Attestation count per achievement
    mapping(bytes32 => uint256) private attestationCounts;

    /// @notice Total GOAT count
    uint256 public totalGoatCount;

    /// @notice Total participants
    uint256 public totalParticipants;

    /// @notice Target GOAT rate (basis points)
    uint256 public targetGoatRate;

    // ============ Gaps ============

    /// @dev Storage gap for future upgrades
    uint256[50] private __gap;

    // ============ Initializer ============

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initialize the registry
     * @param _chainId The chain ID
     * @param _admin The admin address
     * @param _bridge The bridge contract address
     * @param _baseThreshold Initial GOAT threshold
     */
    function initialize(
        uint32 _chainId,
        address _admin,
        address _bridge,
        uint256 _baseThreshold
    ) public initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        __Pausable_init();

        chainId = _chainId;
        bridge = ICrossChainBridge(_bridge);
        baseThreshold = _baseThreshold;
        goatThreshold = _baseThreshold;

        // Initialize epoch
        currentEpoch = 1;
        epochDuration = 30 days;
        epochStartTime = block.timestamp;

        // Initialize defaults
        maxScoreIncreasePerUpdate = 100;
        requiredAttestations = 2;
        targetGoatRate = 100; // 1% of participants

        // Equal weights by default (2000 basis points each = 20%)
        categoryWeights = [uint256(2000), 2000, 2000, 2000, 2000];

        // Setup roles
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(GOVERNANCE_ROLE, _admin);
        _grantRole(UPGRADER_ROLE, _admin);
    }

    // ============ External Functions ============

    /// @inheritdoc IGoldenGoat
    function getScore(address account) external view returns (uint256) {
        return _calculateTotalScore(account);
    }

    /// @inheritdoc IGoldenGoat
    function getDetailedScore(address account) external view returns (Score memory) {
        return localScores[account];
    }

    /// @inheritdoc IGoldenGoat
    function getTier(address account) external view returns (Tier) {
        return ScoreLib.determineTier(
            _calculateTotalScore(account),
            goatThreshold,
            goatStatuses[account].isGoat
        );
    }

    /// @inheritdoc IGoldenGoat
    function getGoatStatus(address account) external view returns (GoatStatus memory) {
        return goatStatuses[account];
    }

    /// @inheritdoc IGoldenGoat
    function submitAchievement(
        ScoreCategory category,
        uint256 points,
        string calldata evidenceURI,
        address[] calldata attesters
    ) external whenNotPaused nonReentrant returns (bytes32 achievementId) {
        require(points > 0 && points <= maxScoreIncreasePerUpdate, "Invalid points");
        require(attesters.length >= requiredAttestations, "Not enough attesters");
        require(bytes(evidenceURI).length > 0, "Evidence required");

        achievementId = ScoreLib.generateAchievementId(
            msg.sender,
            category,
            evidenceURI,
            block.timestamp
        );

        require(achievements[achievementId].id == bytes32(0), "Achievement exists");

        achievements[achievementId] = Achievement({
            id: achievementId,
            achiever: msg.sender,
            category: category,
            points: points,
            evidenceURI: evidenceURI,
            attesters: attesters,
            timestamp: block.timestamp,
            verified: false
        });

        // Track new participant
        if (localScores[msg.sender].total == 0) {
            totalParticipants++;
        }

        emit AchievementSubmitted(achievementId, msg.sender, category, points, evidenceURI);
    }

    /// @inheritdoc IGoldenGoat
    function verifyAchievement(bytes32 achievementId, bool approved) external whenNotPaused {
        Achievement storage achievement = achievements[achievementId];
        require(achievement.id != bytes32(0), "Achievement not found");
        require(!achievement.verified, "Already verified");
        require(!attestations[achievementId][msg.sender], "Already attested");

        // Check if caller is an authorized attester
        bool isAuthorized = false;
        for (uint256 i = 0; i < achievement.attesters.length; i++) {
            if (achievement.attesters[i] == msg.sender) {
                isAuthorized = true;
                break;
            }
        }
        require(isAuthorized || hasRole(ORACLE_ROLE, msg.sender), "Not authorized");

        attestations[achievementId][msg.sender] = true;

        emit AchievementVerified(achievementId, msg.sender, approved);

        if (approved) {
            attestationCounts[achievementId]++;

            if (attestationCounts[achievementId] >= requiredAttestations) {
                achievement.verified = true;
                _awardPoints(achievement.achiever, achievement.category, achievement.points);
            }
        }
    }

    /// @inheritdoc IGoldenGoat
    function getCurrentThreshold() external view returns (uint256) {
        return goatThreshold;
    }

    /// @inheritdoc IGoldenGoat
    function getCurrentEpoch() external view returns (uint256) {
        return currentEpoch;
    }

    /// @inheritdoc IGoldenGoat
    function receiveCrossChainScore(
        address account,
        Score calldata score,
        uint32 sourceChainId
    ) external onlyRole(BRIDGE_ROLE) whenNotPaused {
        require(sourceChainId != chainId, "Cannot receive from same chain");

        // Store cross-chain score
        if (crossChainScores[account][sourceChainId].total == 0) {
            accountChains[account].push(sourceChainId);
        }
        crossChainScores[account][sourceChainId] = score;

        // Check for GOAT achievement
        _checkGoatAchievement(account);

        emit CrossChainScoreReceived(account, score.total, sourceChainId);
    }

    /// @inheritdoc IGoldenGoat
    function getAggregatedScore(address account) external view returns (uint256) {
        return _calculateTotalScore(account);
    }

    // ============ Governance Functions ============

    /**
     * @notice Update category weights
     * @param newWeights New weights (must sum to 10000)
     */
    function updateCategoryWeights(uint256[5] calldata newWeights) external onlyRole(GOVERNANCE_ROLE) {
        uint256 sum = 0;
        for (uint256 i = 0; i < 5; i++) {
            sum += newWeights[i];
        }
        require(sum == 10000, "Weights must sum to 10000");
        categoryWeights = newWeights;
    }

    /**
     * @notice Update the base threshold
     * @param _baseThreshold New base threshold
     */
    function updateBaseThreshold(uint256 _baseThreshold) external onlyRole(GOVERNANCE_ROLE) {
        require(_baseThreshold >= 1000, "Threshold too low");
        uint256 oldThreshold = goatThreshold;
        baseThreshold = _baseThreshold;
        _recalculateThreshold();
        emit ThresholdUpdated(oldThreshold, goatThreshold, currentEpoch);
    }

    /**
     * @notice Update required attestations
     * @param _requiredAttestations New requirement
     */
    function updateRequiredAttestations(uint256 _requiredAttestations) external onlyRole(GOVERNANCE_ROLE) {
        require(_requiredAttestations > 0 && _requiredAttestations <= 10, "Invalid value");
        requiredAttestations = _requiredAttestations;
    }

    /**
     * @notice Progress to next epoch
     */
    function advanceEpoch() external onlyRole(GOVERNANCE_ROLE) {
        require(block.timestamp >= epochStartTime + epochDuration, "Epoch not complete");

        currentEpoch++;
        epochStartTime = block.timestamp;
        _recalculateThreshold();
    }

    /**
     * @notice Pause the contract
     */
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    /**
     * @notice Unpause the contract
     */
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    /**
     * @notice Set the bridge contract
     * @param _bridge New bridge address
     */
    function setBridge(address _bridge) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(_bridge != address(0), "Invalid address");
        bridge = ICrossChainBridge(_bridge);
    }

    // ============ Internal Functions ============

    function _awardPoints(
        address account,
        ScoreCategory category,
        uint256 points
    ) internal {
        Score storage score = localScores[account];

        if (category == ScoreCategory.Impact) {
            score.impact += points;
        } else if (category == ScoreCategory.Innovation) {
            score.innovation += points;
        } else if (category == ScoreCategory.Collaboration) {
            score.collaboration += points;
        } else if (category == ScoreCategory.Integrity) {
            score.integrity += points;
        } else if (category == ScoreCategory.Persistence) {
            score.persistence += points;
        }

        score.total += points;
        score.lastUpdated = block.timestamp;
        score.sourceChainId = chainId;

        emit ScoreUpdated(account, category, points, score.total, chainId);

        _checkGoatAchievement(account);

        // Sync to other chains if bridge is set
        if (address(bridge) != address(0)) {
            try bridge.broadcastScore(account, score) {} catch {}
        }
    }

    function _calculateTotalScore(address account) internal view returns (uint256) {
        // Start with local score
        uint256 total = localScores[account].total;

        // Add cross-chain scores
        uint32[] memory chains = accountChains[account];
        for (uint256 i = 0; i < chains.length; i++) {
            total += crossChainScores[account][chains[i]].total;
        }

        return total;
    }

    function _checkGoatAchievement(address account) internal {
        if (goatStatuses[account].isGoat) {
            return; // Already a GOAT
        }

        uint256 totalScore = _calculateTotalScore(account);

        if (totalScore >= goatThreshold) {
            goatStatuses[account] = GoatStatus({
                isGoat: true,
                achievedAt: block.timestamp,
                scoreAtAchievement: totalScore,
                epochNumber: currentEpoch
            });

            totalGoatCount++;

            emit GoatAchieved(account, totalScore, currentEpoch, block.timestamp);

            // Recalculate threshold after new GOAT
            _recalculateThreshold();
        }
    }

    function _recalculateThreshold() internal {
        uint256 oldThreshold = goatThreshold;

        goatThreshold = ScoreLib.calculateDynamicThreshold(
            baseThreshold,
            totalParticipants,
            totalGoatCount,
            epochDuration,
            targetGoatRate
        );

        if (goatThreshold != oldThreshold) {
            emit ThresholdUpdated(oldThreshold, goatThreshold, currentEpoch);
        }
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyRole(UPGRADER_ROLE) {}
}
