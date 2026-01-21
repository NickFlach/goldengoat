// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./IGoldenGoat.sol";

/**
 * @title ICrossChainBridge
 * @notice Interface for cross-chain score synchronization
 * @dev Supports multiple bridge implementations (LayerZero, Chainlink CCIP, Axelar, etc.)
 */
interface ICrossChainBridge {
    // ============ Structs ============

    struct CrossChainMessage {
        bytes32 messageId;
        address sender;
        uint32 sourceChainId;
        uint32 destinationChainId;
        bytes payload;
        uint256 timestamp;
        uint256 nonce;
    }

    struct ChainConfig {
        uint32 chainId;
        address scoreRegistry;
        address bridgeEndpoint;
        bool isActive;
        uint256 gasLimit;
    }

    // ============ Events ============

    event MessageSent(
        bytes32 indexed messageId,
        uint32 indexed destinationChainId,
        address indexed sender,
        bytes payload
    );

    event MessageReceived(
        bytes32 indexed messageId,
        uint32 indexed sourceChainId,
        address indexed sender,
        bytes payload
    );

    event ChainRegistered(
        uint32 indexed chainId,
        address scoreRegistry,
        address bridgeEndpoint
    );

    event ChainDeactivated(uint32 indexed chainId);

    event ScoreSynced(
        address indexed account,
        uint32 indexed sourceChainId,
        uint32 indexed destinationChainId,
        uint256 score
    );

    // ============ Core Functions ============

    /**
     * @notice Send score update to another chain
     * @param account The account whose score is being synced
     * @param score The score data to sync
     * @param destinationChainId The target chain ID
     * @return messageId The unique message identifier
     */
    function sendScoreUpdate(
        address account,
        IGoldenGoat.Score calldata score,
        uint32 destinationChainId
    ) external payable returns (bytes32 messageId);

    /**
     * @notice Broadcast score to all registered chains
     * @param account The account whose score is being synced
     * @param score The score data to sync
     * @return messageIds Array of message identifiers
     */
    function broadcastScore(
        address account,
        IGoldenGoat.Score calldata score
    ) external payable returns (bytes32[] memory messageIds);

    /**
     * @notice Receive and process incoming cross-chain message
     * @param message The incoming message
     */
    function receiveMessage(CrossChainMessage calldata message) external;

    /**
     * @notice Get fee estimate for cross-chain message
     * @param destinationChainId The target chain
     * @param payloadSize Size of the payload in bytes
     * @return fee The estimated fee in native token
     */
    function estimateFee(
        uint32 destinationChainId,
        uint256 payloadSize
    ) external view returns (uint256 fee);

    /**
     * @notice Register a new chain endpoint
     * @param config The chain configuration
     */
    function registerChain(ChainConfig calldata config) external;

    /**
     * @notice Get configuration for a chain
     * @param chainId The chain ID to query
     * @return config The chain configuration
     */
    function getChainConfig(uint32 chainId) external view returns (ChainConfig memory config);

    /**
     * @notice Get all active chain IDs
     * @return chainIds Array of active chain IDs
     */
    function getActiveChains() external view returns (uint32[] memory chainIds);

    /**
     * @notice Check if a chain is supported
     * @param chainId The chain ID to check
     * @return True if the chain is active and supported
     */
    function isChainSupported(uint32 chainId) external view returns (bool);
}
