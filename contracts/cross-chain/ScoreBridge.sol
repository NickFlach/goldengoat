// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";

import "../interfaces/IGoldenGoat.sol";
import "../interfaces/ICrossChainBridge.sol";

/**
 * @title ScoreBridge
 * @notice Cross-chain bridge for synchronizing GoldenGoat scores
 * @dev Abstraction layer supporting multiple bridge backends (LayerZero, CCIP, Axelar)
 */
contract ScoreBridge is
    Initializable,
    AccessControlUpgradeable,
    UUPSUpgradeable,
    ReentrancyGuardUpgradeable,
    ICrossChainBridge
{
    // ============ Roles ============

    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");

    // ============ Enums ============

    enum BridgeBackend {
        LayerZero,
        ChainlinkCCIP,
        Axelar,
        Wormhole,
        Custom
    }

    // ============ State ============

    /// @notice This chain's ID
    uint32 public localChainId;

    /// @notice The score registry on this chain
    IGoldenGoat public registry;

    /// @notice Active bridge backend
    BridgeBackend public activeBackend;

    /// @notice Chain configurations
    mapping(uint32 => ChainConfig) private chainConfigs;

    /// @notice Array of registered chain IDs
    uint32[] private registeredChains;

    /// @notice Message nonce per destination
    mapping(uint32 => uint256) public messageNonces;

    /// @notice Processed messages (replay protection)
    mapping(bytes32 => bool) public processedMessages;

    /// @notice Backend-specific endpoints
    mapping(BridgeBackend => address) public backendEndpoints;

    /// @notice Gas price oracle for fee estimation
    address public gasPriceOracle;

    /// @notice Base fee for cross-chain messages
    uint256 public baseFee;

    // ============ Events ============

    event BackendUpdated(BridgeBackend indexed oldBackend, BridgeBackend indexed newBackend);
    event RegistryUpdated(address indexed oldRegistry, address indexed newRegistry);
    event MessageRetried(bytes32 indexed messageId, uint256 attempt);

    // ============ Initializer ============

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        uint32 _localChainId,
        address _registry,
        address _admin,
        BridgeBackend _backend
    ) public initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();

        localChainId = _localChainId;
        registry = IGoldenGoat(_registry);
        activeBackend = _backend;
        baseFee = 0.001 ether;

        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(ADMIN_ROLE, _admin);
    }

    // ============ External Functions ============

    /// @inheritdoc ICrossChainBridge
    function sendScoreUpdate(
        address account,
        IGoldenGoat.Score calldata score,
        uint32 destinationChainId
    ) external payable nonReentrant returns (bytes32 messageId) {
        require(chainConfigs[destinationChainId].isActive, "Chain not supported");
        require(msg.value >= estimateFee(destinationChainId, 256), "Insufficient fee");

        messageNonces[destinationChainId]++;

        CrossChainMessage memory message = CrossChainMessage({
            messageId: keccak256(abi.encodePacked(
                localChainId,
                destinationChainId,
                account,
                messageNonces[destinationChainId]
            )),
            sender: msg.sender,
            sourceChainId: localChainId,
            destinationChainId: destinationChainId,
            payload: abi.encode(account, score),
            timestamp: block.timestamp,
            nonce: messageNonces[destinationChainId]
        });

        messageId = message.messageId;

        _sendMessage(message);

        emit MessageSent(messageId, destinationChainId, msg.sender, message.payload);

        return messageId;
    }

    /// @inheritdoc ICrossChainBridge
    function broadcastScore(
        address account,
        IGoldenGoat.Score calldata score
    ) external payable nonReentrant returns (bytes32[] memory messageIds) {
        uint32[] memory activeChains = getActiveChains();
        messageIds = new bytes32[](activeChains.length);

        uint256 feePerChain = msg.value / activeChains.length;

        for (uint256 i = 0; i < activeChains.length; i++) {
            if (activeChains[i] != localChainId) {
                messageIds[i] = _sendScoreInternal(account, score, activeChains[i], feePerChain);
            }
        }

        return messageIds;
    }

    /// @inheritdoc ICrossChainBridge
    function receiveMessage(
        CrossChainMessage calldata message
    ) external onlyRole(RELAYER_ROLE) nonReentrant {
        require(!processedMessages[message.messageId], "Already processed");
        require(chainConfigs[message.sourceChainId].isActive, "Unknown source chain");

        processedMessages[message.messageId] = true;

        // Decode and process
        (address account, IGoldenGoat.Score memory score) = abi.decode(
            message.payload,
            (address, IGoldenGoat.Score)
        );

        // Forward to registry
        registry.receiveCrossChainScore(account, score, message.sourceChainId);

        emit MessageReceived(
            message.messageId,
            message.sourceChainId,
            message.sender,
            message.payload
        );
    }

    /// @inheritdoc ICrossChainBridge
    function estimateFee(
        uint32 destinationChainId,
        uint256 payloadSize
    ) public view returns (uint256 fee) {
        ChainConfig memory config = chainConfigs[destinationChainId];
        require(config.isActive, "Chain not supported");

        // Base fee + gas estimate
        fee = baseFee + (config.gasLimit * 1 gwei);

        // Add payload size factor
        fee += (payloadSize / 32) * 100 wei;

        return fee;
    }

    /// @inheritdoc ICrossChainBridge
    function registerChain(ChainConfig calldata config) external onlyRole(ADMIN_ROLE) {
        require(config.chainId != 0, "Invalid chain ID");
        require(config.scoreRegistry != address(0), "Invalid registry");

        bool isNew = chainConfigs[config.chainId].chainId == 0;

        chainConfigs[config.chainId] = config;

        if (isNew) {
            registeredChains.push(config.chainId);
        }

        emit ChainRegistered(config.chainId, config.scoreRegistry, config.bridgeEndpoint);
    }

    /// @inheritdoc ICrossChainBridge
    function getChainConfig(uint32 chainId) external view returns (ChainConfig memory) {
        return chainConfigs[chainId];
    }

    /// @inheritdoc ICrossChainBridge
    function getActiveChains() public view returns (uint32[] memory) {
        uint256 activeCount = 0;
        for (uint256 i = 0; i < registeredChains.length; i++) {
            if (chainConfigs[registeredChains[i]].isActive) {
                activeCount++;
            }
        }

        uint32[] memory activeChains = new uint32[](activeCount);
        uint256 index = 0;
        for (uint256 i = 0; i < registeredChains.length; i++) {
            if (chainConfigs[registeredChains[i]].isActive) {
                activeChains[index] = registeredChains[i];
                index++;
            }
        }

        return activeChains;
    }

    /// @inheritdoc ICrossChainBridge
    function isChainSupported(uint32 chainId) external view returns (bool) {
        return chainConfigs[chainId].isActive;
    }

    // ============ Admin Functions ============

    /**
     * @notice Deactivate a chain
     * @param chainId The chain to deactivate
     */
    function deactivateChain(uint32 chainId) external onlyRole(ADMIN_ROLE) {
        chainConfigs[chainId].isActive = false;
        emit ChainDeactivated(chainId);
    }

    /**
     * @notice Update the active bridge backend
     * @param backend The new backend to use
     * @param endpoint The endpoint address for this backend
     */
    function setBackend(BridgeBackend backend, address endpoint) external onlyRole(ADMIN_ROLE) {
        BridgeBackend oldBackend = activeBackend;
        activeBackend = backend;
        backendEndpoints[backend] = endpoint;
        emit BackendUpdated(oldBackend, backend);
    }

    /**
     * @notice Update the registry reference
     * @param _registry The new registry address
     */
    function setRegistry(address _registry) external onlyRole(ADMIN_ROLE) {
        address oldRegistry = address(registry);
        registry = IGoldenGoat(_registry);
        emit RegistryUpdated(oldRegistry, _registry);
    }

    /**
     * @notice Update base fee
     * @param _baseFee New base fee
     */
    function setBaseFee(uint256 _baseFee) external onlyRole(ADMIN_ROLE) {
        baseFee = _baseFee;
    }

    /**
     * @notice Withdraw accumulated fees
     * @param recipient Address to receive fees
     */
    function withdrawFees(address payable recipient) external onlyRole(ADMIN_ROLE) {
        uint256 balance = address(this).balance;
        require(balance > 0, "No fees to withdraw");
        recipient.transfer(balance);
    }

    // ============ Internal Functions ============

    function _sendScoreInternal(
        address account,
        IGoldenGoat.Score calldata score,
        uint32 destinationChainId,
        uint256 fee
    ) internal returns (bytes32 messageId) {
        messageNonces[destinationChainId]++;

        CrossChainMessage memory message = CrossChainMessage({
            messageId: keccak256(abi.encodePacked(
                localChainId,
                destinationChainId,
                account,
                messageNonces[destinationChainId]
            )),
            sender: msg.sender,
            sourceChainId: localChainId,
            destinationChainId: destinationChainId,
            payload: abi.encode(account, score),
            timestamp: block.timestamp,
            nonce: messageNonces[destinationChainId]
        });

        _sendMessage(message);

        emit MessageSent(message.messageId, destinationChainId, msg.sender, message.payload);
        emit ScoreSynced(account, localChainId, destinationChainId, score.total);

        return message.messageId;
    }

    function _sendMessage(CrossChainMessage memory message) internal {
        // Backend-specific sending logic
        // This is abstracted to support multiple bridge implementations

        address endpoint = backendEndpoints[activeBackend];
        ChainConfig memory destConfig = chainConfigs[message.destinationChainId];

        if (activeBackend == BridgeBackend.LayerZero) {
            _sendViaLayerZero(endpoint, destConfig, message);
        } else if (activeBackend == BridgeBackend.ChainlinkCCIP) {
            _sendViaCCIP(endpoint, destConfig, message);
        } else if (activeBackend == BridgeBackend.Axelar) {
            _sendViaAxelar(endpoint, destConfig, message);
        } else {
            // Custom or direct relayer
            _sendViaRelayer(message);
        }
    }

    function _sendViaLayerZero(
        address endpoint,
        ChainConfig memory destConfig,
        CrossChainMessage memory message
    ) internal {
        // LayerZero-specific implementation
        // Interface: ILayerZeroEndpoint(endpoint).send(...)
        // For now, emit event for off-chain relayer
        // Production would integrate with LZ endpoint
    }

    function _sendViaCCIP(
        address endpoint,
        ChainConfig memory destConfig,
        CrossChainMessage memory message
    ) internal {
        // Chainlink CCIP implementation
        // Interface: IRouterClient(endpoint).ccipSend(...)
    }

    function _sendViaAxelar(
        address endpoint,
        ChainConfig memory destConfig,
        CrossChainMessage memory message
    ) internal {
        // Axelar implementation
        // Interface: IAxelarGateway(endpoint).callContract(...)
    }

    function _sendViaRelayer(CrossChainMessage memory message) internal {
        // Simple off-chain relayer mode
        // Message is already emitted, relayer picks it up
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyRole(ADMIN_ROLE) {}

    // ============ Receive ============

    receive() external payable {}
}
