// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/governance/GovernorUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorSettingsUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorCountingSimpleUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorVotesUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorVotesQuorumFractionUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorTimelockControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

import "../interfaces/IGoldenGoat.sol";

/**
 * @title GoldenGoatDAO
 * @notice Governance contract for the GoldenGoat protocol
 * @dev Voting power is based on participation and GOAT status, not token holdings
 */
contract GoldenGoatDAO is
    Initializable,
    GovernorUpgradeable,
    GovernorSettingsUpgradeable,
    GovernorCountingSimpleUpgradeable,
    GovernorVotesUpgradeable,
    GovernorVotesQuorumFractionUpgradeable,
    GovernorTimelockControlUpgradeable,
    UUPSUpgradeable,
    OwnableUpgradeable
{
    // ============ Structs ============

    struct ProposalCategory {
        string name;
        uint256 quorumMultiplier; // Basis points (10000 = 1x)
        uint256 votingPeriodMultiplier;
    }

    // ============ State ============

    /// @notice Reference to the score registry
    IGoldenGoat public registry;

    /// @notice Proposal categories
    mapping(bytes32 => ProposalCategory) public proposalCategories;

    /// @notice Proposal to category mapping
    mapping(uint256 => bytes32) public proposalToCategory;

    /// @notice GOAT voting weight multiplier (basis points)
    uint256 public goatVotingMultiplier;

    /// @notice Minimum score required to create proposals
    uint256 public proposalThreshold;

    // ============ Events ============

    event CategoryCreated(bytes32 indexed categoryId, string name);
    event GoatMultiplierUpdated(uint256 oldMultiplier, uint256 newMultiplier);

    // ============ Initializer ============

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        IVotes _token,
        TimelockControllerUpgradeable _timelock,
        address _registry,
        address _owner
    ) public initializer {
        __Governor_init("GoldenGoat DAO");
        __GovernorSettings_init(
            1 days,      // Voting delay
            7 days,      // Voting period
            0            // Proposal threshold (we use score-based)
        );
        __GovernorCountingSimple_init();
        __GovernorVotes_init(_token);
        __GovernorVotesQuorumFraction_init(4); // 4% quorum
        __GovernorTimelockControl_init(_timelock);
        __UUPSUpgradeable_init();
        __Ownable_init(_owner);

        registry = IGoldenGoat(_registry);
        goatVotingMultiplier = 20000; // 2x voting power for GOATs
        proposalThreshold = 100; // Minimum score to propose

        // Initialize default categories
        _createCategory("value_weights", "Value Weight Changes", 15000, 15000);
        _createCategory("threshold", "Threshold Adjustments", 12000, 12000);
        _createCategory("treasury", "Treasury Actions", 20000, 20000);
        _createCategory("upgrade", "Protocol Upgrades", 25000, 25000);
        _createCategory("general", "General Proposals", 10000, 10000);
    }

    // ============ Proposal Functions ============

    /**
     * @notice Create a categorized proposal
     * @param categoryId The category for this proposal
     * @param targets Target addresses
     * @param values ETH values
     * @param calldatas Call data
     * @param description Proposal description
     */
    function proposeWithCategory(
        bytes32 categoryId,
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        string memory description
    ) public virtual returns (uint256) {
        require(proposalCategories[categoryId].quorumMultiplier > 0, "Invalid category");

        // Check proposer score
        uint256 proposerScore = registry.getScore(msg.sender);
        require(proposerScore >= proposalThreshold, "Insufficient score to propose");

        uint256 proposalId = propose(targets, values, calldatas, description);
        proposalToCategory[proposalId] = categoryId;

        return proposalId;
    }

    // ============ Voting Power ============

    /**
     * @notice Get voting power for an account
     * @dev GOATs receive multiplied voting power
     */
    function _getVotes(
        address account,
        uint256 timepoint,
        bytes memory params
    ) internal view virtual override(GovernorUpgradeable, GovernorVotesUpgradeable) returns (uint256) {
        uint256 baseVotes = super._getVotes(account, timepoint, params);

        // Apply GOAT multiplier if applicable
        IGoldenGoat.GoatStatus memory status = registry.getGoatStatus(account);
        if (status.isGoat) {
            return (baseVotes * goatVotingMultiplier) / 10000;
        }

        return baseVotes;
    }

    // ============ Quorum ============

    /**
     * @notice Get quorum for a proposal
     * @dev Quorum varies by proposal category
     */
    function quorum(uint256 proposalId) public view virtual override(GovernorUpgradeable, GovernorVotesQuorumFractionUpgradeable) returns (uint256) {
        bytes32 categoryId = proposalToCategory[proposalId];
        if (categoryId == bytes32(0)) {
            return super.quorum(proposalSnapshot(proposalId));
        }

        uint256 baseQuorum = super.quorum(proposalSnapshot(proposalId));
        return (baseQuorum * proposalCategories[categoryId].quorumMultiplier) / 10000;
    }

    // ============ Admin Functions ============

    /**
     * @notice Create a new proposal category
     */
    function createCategory(
        bytes32 categoryId,
        string memory name,
        uint256 quorumMultiplier,
        uint256 votingPeriodMultiplier
    ) external onlyOwner {
        _createCategory(categoryId, name, quorumMultiplier, votingPeriodMultiplier);
    }

    function _createCategory(
        bytes32 categoryId,
        string memory name,
        uint256 quorumMultiplier,
        uint256 votingPeriodMultiplier
    ) internal {
        require(quorumMultiplier >= 5000 && quorumMultiplier <= 50000, "Invalid quorum");
        require(votingPeriodMultiplier >= 5000 && votingPeriodMultiplier <= 50000, "Invalid period");

        proposalCategories[categoryId] = ProposalCategory({
            name: name,
            quorumMultiplier: quorumMultiplier,
            votingPeriodMultiplier: votingPeriodMultiplier
        });

        emit CategoryCreated(categoryId, name);
    }

    /**
     * @notice Update GOAT voting multiplier
     */
    function setGoatVotingMultiplier(uint256 _multiplier) external onlyOwner {
        require(_multiplier >= 10000 && _multiplier <= 50000, "Invalid multiplier");
        uint256 oldMultiplier = goatVotingMultiplier;
        goatVotingMultiplier = _multiplier;
        emit GoatMultiplierUpdated(oldMultiplier, _multiplier);
    }

    /**
     * @notice Update proposal threshold
     */
    function setProposalThreshold(uint256 _threshold) external onlyOwner {
        proposalThreshold = _threshold;
    }

    /**
     * @notice Update registry reference
     */
    function setRegistry(address _registry) external onlyOwner {
        require(_registry != address(0), "Invalid address");
        registry = IGoldenGoat(_registry);
    }

    // ============ Required Overrides ============

    function votingDelay() public view override(GovernorUpgradeable, GovernorSettingsUpgradeable) returns (uint256) {
        return super.votingDelay();
    }

    function votingPeriod() public view override(GovernorUpgradeable, GovernorSettingsUpgradeable) returns (uint256) {
        return super.votingPeriod();
    }

    function state(uint256 proposalId)
        public
        view
        override(GovernorUpgradeable, GovernorTimelockControlUpgradeable)
        returns (ProposalState)
    {
        return super.state(proposalId);
    }

    function proposalNeedsQueuing(uint256 proposalId)
        public
        view
        override(GovernorUpgradeable, GovernorTimelockControlUpgradeable)
        returns (bool)
    {
        return super.proposalNeedsQueuing(proposalId);
    }

    function proposalThreshold() public view override(GovernorUpgradeable, GovernorSettingsUpgradeable) returns (uint256) {
        return super.proposalThreshold();
    }

    function _queueOperations(
        uint256 proposalId,
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        bytes32 descriptionHash
    ) internal override(GovernorUpgradeable, GovernorTimelockControlUpgradeable) returns (uint48) {
        return super._queueOperations(proposalId, targets, values, calldatas, descriptionHash);
    }

    function _executeOperations(
        uint256 proposalId,
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        bytes32 descriptionHash
    ) internal override(GovernorUpgradeable, GovernorTimelockControlUpgradeable) {
        super._executeOperations(proposalId, targets, values, calldatas, descriptionHash);
    }

    function _cancel(
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        bytes32 descriptionHash
    ) internal override(GovernorUpgradeable, GovernorTimelockControlUpgradeable) returns (uint256) {
        return super._cancel(targets, values, calldatas, descriptionHash);
    }

    function _executor()
        internal
        view
        override(GovernorUpgradeable, GovernorTimelockControlUpgradeable)
        returns (address)
    {
        return super._executor();
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {}
}
