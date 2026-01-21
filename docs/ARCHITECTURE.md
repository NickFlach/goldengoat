# GoldenGoat Protocol Architecture

## Overview

GoldenGoat is a decentralized, cross-chain humanitarian scoring protocol that recognizes and rewards positive contributions to humanity. The protocol operates across multiple blockchains, applications, and platforms to create a unified reputation system based on community-defined values.

## Design Principles

### 1. Decentralization
- No single entity controls the scoring system
- Governance through DAO with GOAT status providing voting weight
- Community determines value weights and thresholds

### 2. Cross-Chain Native
- Scores are synchronized across all supported chains
- Users maintain a unified identity regardless of chain
- Bridge contracts enable trustless score propagation

### 3. Sybil Resistance
- Multiple attestation requirements for achievements
- Dynamic thresholds that adjust based on participation
- Integration with identity protocols (Gitcoin Passport, ENS, etc.)

### 4. Upgradability
- UUPS proxy pattern for all core contracts
- Governance-controlled upgrades with timelock
- Backward-compatible data migrations

## Architecture Components

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              APPLICATION LAYER                              │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐   │
│   │   Web App   │   │   Mobile    │   │   Discord   │   │   GitHub    │   │
│   │   Frontend  │   │   App       │   │   Bot       │   │   Action    │   │
│   └──────┬──────┘   └──────┬──────┘   └──────┬──────┘   └──────┬──────┘   │
│          │                 │                 │                 │           │
│          └────────────────┬┴─────────────────┴─────────────────┘           │
│                           │                                                 │
│                    ┌──────▼──────┐                                         │
│                    │     SDK     │                                         │
│                    │ TypeScript/ │                                         │
│                    │ Python/Rust │                                         │
│                    └──────┬──────┘                                         │
│                           │                                                 │
└───────────────────────────┼─────────────────────────────────────────────────┘
                            │
┌───────────────────────────┼─────────────────────────────────────────────────┐
│                      SERVICE LAYER                                          │
├───────────────────────────┼─────────────────────────────────────────────────┤
│                           │                                                 │
│   ┌───────────────────────▼───────────────────────┐                        │
│   │                   API Gateway                  │                        │
│   │              (REST / GraphQL)                  │                        │
│   └───────────────────────┬───────────────────────┘                        │
│                           │                                                 │
│   ┌───────────┬───────────┼───────────┬───────────┐                        │
│   │           │           │           │           │                        │
│   ▼           ▼           ▼           ▼           ▼                        │
│ ┌─────┐   ┌───────┐   ┌───────┐   ┌───────┐   ┌───────┐                   │
│ │Cache│   │Indexer│   │Oracle │   │Bridge │   │Queue  │                   │
│ │Redis│   │Service│   │Service│   │Relayer│   │Worker │                   │
│ └──┬──┘   └───┬───┘   └───┬───┘   └───┬───┘   └───┬───┘                   │
│    │          │           │           │           │                        │
│    └──────────┴───────────┴───────────┴───────────┘                        │
│                           │                                                 │
└───────────────────────────┼─────────────────────────────────────────────────┘
                            │
┌───────────────────────────┼─────────────────────────────────────────────────┐
│                      PROTOCOL LAYER                                         │
├───────────────────────────┼─────────────────────────────────────────────────┤
│                           │                                                 │
│   ┌───────────────────────▼───────────────────────┐                        │
│   │              Cross-Chain Bridge               │                        │
│   │    (LayerZero / CCIP / Axelar / Wormhole)     │                        │
│   └───────────────────────┬───────────────────────┘                        │
│                           │                                                 │
│   ┌───────────────────────┼───────────────────────┐                        │
│   │                       │                       │                        │
│   ▼                       ▼                       ▼                        │
│ ┌──────────────┐   ┌──────────────┐   ┌──────────────┐                    │
│ │   Ethereum   │   │   Polygon    │   │  Arbitrum    │   ... more chains  │
│ │  ┌────────┐  │   │  ┌────────┐  │   │  ┌────────┐  │                    │
│ │  │Registry│  │   │  │Registry│  │   │  │Registry│  │                    │
│ │  └────────┘  │   │  └────────┘  │   │  └────────┘  │                    │
│ │  ┌────────┐  │   │  ┌────────┐  │   │  ┌────────┐  │                    │
│ │  │ Bridge │  │   │  │ Bridge │  │   │  │ Bridge │  │                    │
│ │  └────────┘  │   │  └────────┘  │   │  └────────┘  │                    │
│ │  ┌────────┐  │   │  ┌────────┐  │   │  ┌────────┐  │                    │
│ │  │  DAO   │  │   │  │  DAO   │  │   │  │  DAO   │  │                    │
│ │  └────────┘  │   │  └────────┘  │   │  └────────┘  │                    │
│ └──────────────┘   └──────────────┘   └──────────────┘                    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Smart Contract Architecture

### GoldenGoatRegistry (Core)

The central contract for score management:

```solidity
// Key state
mapping(address => Score) localScores;
mapping(address => mapping(uint32 => Score)) crossChainScores;
mapping(address => GoatStatus) goatStatuses;
mapping(bytes32 => Achievement) achievements;

// Key functions
submitAchievement() - Submit achievement for verification
verifyAchievement() - Attest to an achievement
receiveCrossChainScore() - Receive score from other chains
getAggregatedScore() - Get total cross-chain score
```

### ScoreBridge (Cross-Chain)

Handles cross-chain score synchronization:

```solidity
// Supported backends
enum BridgeBackend { LayerZero, ChainlinkCCIP, Axelar, Wormhole, Custom }

// Key functions
sendScoreUpdate() - Send score to specific chain
broadcastScore() - Sync to all chains
receiveMessage() - Process incoming cross-chain message
```

### GoldenGoatDAO (Governance)

DAO with score-weighted voting:

```solidity
// GOAT multiplier
uint256 goatVotingMultiplier = 20000; // 2x voting power for GOATs

// Proposal categories
mapping(bytes32 => ProposalCategory) proposalCategories;
```

## Score Categories

| Category | Description | Example Achievements |
|----------|-------------|---------------------|
| **Impact** | Real-world positive change | Charitable donations, volunteer work, environmental actions |
| **Innovation** | Novel solutions | Open source contributions, research, inventions |
| **Collaboration** | Helping others | Code reviews, mentoring, community building |
| **Integrity** | Ethical behavior | Long-term reputation, honest dealings |
| **Persistence** | Sustained effort | Consistent contributions over time |

## Achievement Flow

```
User                    Contract              Oracle              Attesters
  │                        │                    │                     │
  │─── submitAchievement ──►│                    │                     │
  │    (category, points,   │                    │                     │
  │     evidenceURI,        │                    │                     │
  │     attesters)          │                    │                     │
  │                        │                    │                     │
  │                        │◄── Listen Event ───│                     │
  │                        │                    │                     │
  │                        │                    │── Verify Evidence ──►│
  │                        │                    │                     │
  │                        │                    │◄── Attestation ─────│
  │                        │                    │                     │
  │                        │◄─ verifyAchievement│                     │
  │                        │                    │                     │
  │                        │── Award Points ────►                     │
  │                        │                    │                     │
  │                        │── Broadcast Score ─►                     │
  │                        │   (Cross-Chain)    │                     │
  │                        │                    │                     │
```

## Cross-Chain Synchronization

### Score Propagation

1. User accumulates score on Chain A
2. Registry broadcasts update to bridge
3. Bridge sends message to all registered chains
4. Each chain's registry receives and stores cross-chain score
5. Aggregated score calculated on-demand

### Message Format

```solidity
struct CrossChainMessage {
    bytes32 messageId;
    address sender;
    uint32 sourceChainId;
    uint32 destinationChainId;
    bytes payload;  // Encoded Score struct
    uint256 timestamp;
    uint256 nonce;
}
```

## Dynamic Threshold

The GOAT threshold adjusts based on:

- Total participant count
- Current GOAT count
- Target GOAT rate (governance parameter)
- Epoch duration

```solidity
function calculateDynamicThreshold(
    uint256 baseThreshold,
    uint256 totalParticipants,
    uint256 currentGoatCount,
    uint256 epochDuration,
    uint256 targetGoatRate
) returns (uint256 newThreshold)
```

This ensures:
- Not too many GOATs (maintains exclusivity)
- Not too few (achievable goal)
- Adapts to growth

## Integration Points

### GitHub Integration

```typescript
// GitHub Action
- name: Award GoldenGoat Points
  uses: goldengoat/github-action@v1
  with:
    event: pull_request_merged
    contributor: ${{ github.actor }}
    points: 10
```

### Discord Integration

```typescript
// Bot command
/goldengoat score @user
/goldengoat leaderboard
/goldengoat nominate @user category reason
```

### Web Application

```typescript
import { GoldenGoat } from '@goldengoat/sdk';

const gg = new GoldenGoat({ chainId: 1 });
const score = await gg.getAggregatedScore(address);
```

## Security Considerations

### Smart Contract Security

- OpenZeppelin upgradeable contracts
- UUPS proxy with access control
- Reentrancy guards on state-changing functions
- Role-based access control

### Cross-Chain Security

- Message replay protection (nonce + processed mapping)
- Chain verification (registered chains only)
- Timeout mechanisms for stale messages

### Anti-Gaming

- Maximum score increase per update
- Multiple attestation requirements
- Oracle verification of evidence
- Dynamic threshold prevents score inflation

## Upgrade Path

### Contract Upgrades

1. Governance proposal submitted
2. Voting period (7 days by default)
3. Timelock delay (2 days)
4. Upgrade executed

### Data Migration

New storage slots added at end of storage layout:
```solidity
uint256[50] private __gap; // Reserved for future variables
```

## Future Enhancements

1. **Soul-Bound Tokens**: NFT badges for achievements
2. **Prediction Markets**: Bet on who becomes GOAT
3. **Quadratic Scoring**: Diminishing returns for repeated actions
4. **Cross-Protocol Integration**: Interop with other reputation systems
5. **Privacy Features**: ZK proofs for private achievements
