/**
 * Chain Configurations for GoldenGoat Protocol
 */

import { ChainConfig } from './types';

export const CHAIN_IDS = {
  ETHEREUM: 1,
  POLYGON: 137,
  ARBITRUM: 42161,
  OPTIMISM: 10,
  BASE: 8453,
  AVALANCHE: 43114,
  BSC: 56,
  SEPOLIA: 11155111,
  POLYGON_MUMBAI: 80001,
  ARBITRUM_SEPOLIA: 421614,
} as const;

export const SUPPORTED_CHAINS: Record<number, ChainConfig> = {
  [CHAIN_IDS.ETHEREUM]: {
    chainId: CHAIN_IDS.ETHEREUM,
    name: 'Ethereum Mainnet',
    rpcUrl: 'https://eth.llamarpc.com',
    registryAddress: '', // To be deployed
    bridgeAddress: '',
    explorerUrl: 'https://etherscan.io',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  [CHAIN_IDS.POLYGON]: {
    chainId: CHAIN_IDS.POLYGON,
    name: 'Polygon PoS',
    rpcUrl: 'https://polygon.llamarpc.com',
    registryAddress: '',
    bridgeAddress: '',
    explorerUrl: 'https://polygonscan.com',
    nativeCurrency: {
      name: 'MATIC',
      symbol: 'MATIC',
      decimals: 18,
    },
  },
  [CHAIN_IDS.ARBITRUM]: {
    chainId: CHAIN_IDS.ARBITRUM,
    name: 'Arbitrum One',
    rpcUrl: 'https://arb1.arbitrum.io/rpc',
    registryAddress: '',
    bridgeAddress: '',
    explorerUrl: 'https://arbiscan.io',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  [CHAIN_IDS.OPTIMISM]: {
    chainId: CHAIN_IDS.OPTIMISM,
    name: 'Optimism',
    rpcUrl: 'https://mainnet.optimism.io',
    registryAddress: '',
    bridgeAddress: '',
    explorerUrl: 'https://optimistic.etherscan.io',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  [CHAIN_IDS.BASE]: {
    chainId: CHAIN_IDS.BASE,
    name: 'Base',
    rpcUrl: 'https://mainnet.base.org',
    registryAddress: '',
    bridgeAddress: '',
    explorerUrl: 'https://basescan.org',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  [CHAIN_IDS.AVALANCHE]: {
    chainId: CHAIN_IDS.AVALANCHE,
    name: 'Avalanche C-Chain',
    rpcUrl: 'https://api.avax.network/ext/bc/C/rpc',
    registryAddress: '',
    bridgeAddress: '',
    explorerUrl: 'https://snowtrace.io',
    nativeCurrency: {
      name: 'AVAX',
      symbol: 'AVAX',
      decimals: 18,
    },
  },
  // Testnets
  [CHAIN_IDS.SEPOLIA]: {
    chainId: CHAIN_IDS.SEPOLIA,
    name: 'Sepolia Testnet',
    rpcUrl: 'https://rpc.sepolia.org',
    registryAddress: '',
    bridgeAddress: '',
    explorerUrl: 'https://sepolia.etherscan.io',
    nativeCurrency: {
      name: 'Sepolia ETH',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  [CHAIN_IDS.ARBITRUM_SEPOLIA]: {
    chainId: CHAIN_IDS.ARBITRUM_SEPOLIA,
    name: 'Arbitrum Sepolia',
    rpcUrl: 'https://sepolia-rollup.arbitrum.io/rpc',
    registryAddress: '',
    bridgeAddress: '',
    explorerUrl: 'https://sepolia.arbiscan.io',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
};

export function getChainConfig(chainId: number): ChainConfig | undefined {
  return SUPPORTED_CHAINS[chainId];
}

export function isChainSupported(chainId: number): boolean {
  return chainId in SUPPORTED_CHAINS;
}

export function getSupportedChainIds(): number[] {
  return Object.keys(SUPPORTED_CHAINS).map(Number);
}

export function getMainnetChains(): ChainConfig[] {
  return Object.values(SUPPORTED_CHAINS).filter(
    (chain) => chain.chainId < 10000
  );
}

export function getTestnetChains(): ChainConfig[] {
  return Object.values(SUPPORTED_CHAINS).filter(
    (chain) => chain.chainId >= 10000
  );
}
