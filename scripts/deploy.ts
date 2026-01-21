/**
 * GoldenGoat Deployment Script
 * Deploys the protocol contracts with UUPS proxy pattern
 */

import { ethers, upgrades, network } from "hardhat";

interface DeploymentResult {
  registry: string;
  bridge: string;
  dao: string;
  timelock: string;
  chainId: number;
}

async function main(): Promise<DeploymentResult> {
  const [deployer] = await ethers.getSigners();
  const chainId = network.config.chainId || 31337;

  console.log("╔═══════════════════════════════════════════════════════════════╗");
  console.log("║           GoldenGoat Protocol Deployment                      ║");
  console.log("╠═══════════════════════════════════════════════════════════════╣");
  console.log(`║ Network:     ${network.name.padEnd(48)}║`);
  console.log(`║ Chain ID:    ${chainId.toString().padEnd(48)}║`);
  console.log(`║ Deployer:    ${deployer.address.slice(0, 42).padEnd(48)}║`);
  console.log("╚═══════════════════════════════════════════════════════════════╝");
  console.log("");

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Deployer balance: ${ethers.formatEther(balance)} ETH`);
  console.log("");

  // Configuration
  const BASE_THRESHOLD = ethers.parseUnits("2000", 0); // Base GOAT threshold
  const TIMELOCK_DELAY = 2 * 24 * 60 * 60; // 2 days in seconds

  // Step 1: Deploy TimelockController for governance
  console.log("1. Deploying TimelockController...");
  const TimelockController = await ethers.getContractFactory("TimelockController");
  const timelock = await TimelockController.deploy(
    TIMELOCK_DELAY,
    [deployer.address], // proposers
    [deployer.address], // executors
    deployer.address    // admin
  );
  await timelock.waitForDeployment();
  const timelockAddress = await timelock.getAddress();
  console.log(`   TimelockController deployed to: ${timelockAddress}`);

  // Step 2: Deploy ScoreBridge (upgradeable)
  console.log("2. Deploying ScoreBridge (UUPS Proxy)...");
  const ScoreBridge = await ethers.getContractFactory("ScoreBridge");
  const bridge = await upgrades.deployProxy(
    ScoreBridge,
    [
      chainId,
      ethers.ZeroAddress, // Registry - will be set after registry deployment
      deployer.address,
      0 // Custom backend (off-chain relayer for now)
    ],
    { kind: "uups" }
  );
  await bridge.waitForDeployment();
  const bridgeAddress = await bridge.getAddress();
  console.log(`   ScoreBridge deployed to: ${bridgeAddress}`);

  // Step 3: Deploy GoldenGoatRegistry (upgradeable)
  console.log("3. Deploying GoldenGoatRegistry (UUPS Proxy)...");
  const GoldenGoatRegistry = await ethers.getContractFactory("GoldenGoatRegistry");
  const registry = await upgrades.deployProxy(
    GoldenGoatRegistry,
    [
      chainId,
      deployer.address,
      bridgeAddress,
      BASE_THRESHOLD
    ],
    { kind: "uups" }
  );
  await registry.waitForDeployment();
  const registryAddress = await registry.getAddress();
  console.log(`   GoldenGoatRegistry deployed to: ${registryAddress}`);

  // Step 4: Update bridge with registry address
  console.log("4. Configuring ScoreBridge with Registry...");
  const bridgeContract = await ethers.getContractAt("ScoreBridge", bridgeAddress);
  await bridgeContract.setRegistry(registryAddress);
  console.log("   Bridge registry updated");

  // Step 5: Grant bridge role to ScoreBridge
  console.log("5. Granting BRIDGE_ROLE to ScoreBridge...");
  const BRIDGE_ROLE = ethers.keccak256(ethers.toUtf8Bytes("BRIDGE_ROLE"));
  const registryContract = await ethers.getContractAt("GoldenGoatRegistry", registryAddress);
  await registryContract.grantRole(BRIDGE_ROLE, bridgeAddress);
  console.log("   BRIDGE_ROLE granted");

  // Step 6: Deploy GovernanceToken (for DAO voting)
  console.log("6. Deploying GovernanceToken...");
  // Note: In production, you'd deploy an ERC20Votes token
  // For now, we'll skip this and configure DAO later
  const daoAddress = ethers.ZeroAddress; // Placeholder

  console.log("");
  console.log("╔═══════════════════════════════════════════════════════════════╗");
  console.log("║                    Deployment Complete!                       ║");
  console.log("╠═══════════════════════════════════════════════════════════════╣");
  console.log(`║ Registry:    ${registryAddress.padEnd(48)}║`);
  console.log(`║ Bridge:      ${bridgeAddress.padEnd(48)}║`);
  console.log(`║ Timelock:    ${timelockAddress.padEnd(48)}║`);
  console.log("╚═══════════════════════════════════════════════════════════════╝");

  // Save deployment addresses
  const deployment: DeploymentResult = {
    registry: registryAddress,
    bridge: bridgeAddress,
    dao: daoAddress,
    timelock: timelockAddress,
    chainId,
  };

  // Write to deployments file
  const fs = await import("fs");
  const deploymentsDir = "./deployments";
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir);
  }
  fs.writeFileSync(
    `${deploymentsDir}/${network.name}.json`,
    JSON.stringify(deployment, null, 2)
  );
  console.log(`\nDeployment saved to: ${deploymentsDir}/${network.name}.json`);

  return deployment;
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
