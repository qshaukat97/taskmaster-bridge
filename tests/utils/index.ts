import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../../target/types/taskmaster_bridge";
import {
    createMint,
    getOrCreateAssociatedTokenAccount,
    mintTo,
    TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";

export const CHAIN_ID_ETHEREUM = new BN(1);
export const CHAIN_ID_BSC = new BN(56);
export const CHAIN_ID_ARBITRUM = new BN(42161);

export const DEFAULT_FEE_BASIS_POINTS = 10; // 0.1%
export const MIN_FEE_LAMPORTS = 1_000_000; // 0.001 SOL

/**
 * Generate a random Ethereum-like address
 */
export function generateEthAddress(): string {
    const hex = "0x" + Array.from({ length: 40 }, () =>
        Math.floor(Math.random() * 16).toString(16)
    ).join("");
    return hex;
}

/**
 * Generate a random Ethereum transaction hash
 */
export function generateEthTxHash(): string {
    const hex = "0x" + Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 16).toString(16)
    ).join("");
    return hex;
}

/**
 * Find PDA for bridge account
 */
export function findBridgePDA(program: Program<TaskmasterBridge>): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
        [Buffer.from("bridge")],
        program.programId
    );
}

/**
 * Find PDA for validator set
 */
export function findValidatorSetPDA(
    program: Program<TaskmasterBridge>,
    bridge: PublicKey
): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
        [Buffer.from("validator_set"), bridge.toBuffer()],
        program.programId
    );
}

/**
 * Find PDA for admin set
 */
export function findAdminSetPDA(
    program: Program<TaskmasterBridge>,
    bridge: PublicKey
): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
        [Buffer.from("admin_set"), bridge.toBuffer()],
        program.programId
    );
}

/**
 * Find PDA for token pair
 */
export function findTokenPairPDA(
    program: Program<TaskmasterBridge>,
    bridge: PublicKey,
    mint: PublicKey,
    chainId: BN
): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
        [
            Buffer.from("token_pair"),
            bridge.toBuffer(),
            mint.toBuffer(),
            chainId.toArrayLike(Buffer, "le", 8),
        ],
        program.programId
    );
}

/**
 * Find PDA for bridge transaction
 */
export function findBridgeTransactionPDA(
    program: Program<TaskmasterBridge>,
    bridge: PublicKey,
    nonce: BN
): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
        [
            Buffer.from("bridge_tx"),
            bridge.toBuffer(),
            nonce.toArrayLike(Buffer, "le", 8),
        ],
        program.programId
    );
}

/**
 * Find PDA for vault
 */
export function findVaultPDA(
    program: Program<TaskmasterBridge>,
    bridge: PublicKey,
    mint: PublicKey
): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
        [Buffer.from("vault"), bridge.toBuffer(), mint.toBuffer()],
        program.programId
    );
}

/**
 * Find PDA for wrapped token mint
 */
export function findWrappedMintPDA(
    program: Program<TaskmasterBridge>,
    bridge: PublicKey,
    externalAddress: string,
    chainId: BN
): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
        [
            Buffer.from("wrapped_mint"),
            bridge.toBuffer(),
            Buffer.from(externalAddress),
            chainId.toArrayLike(Buffer, "le", 8),
        ],
        program.programId
    );
}

/**
 * Create a test token mint
 */
export async function createTestToken(
    provider: anchor.AnchorProvider,
    decimals: number = 9
): Promise<PublicKey> {
    const mint = await createMint(
        provider.connection,
        (provider.wallet as anchor.Wallet).payer,
        provider.wallet.publicKey,
        null,
        decimals
    );
    return mint;
}

/**
 * Mint tokens to an account
 */
export async function mintTestTokens(
    provider: anchor.AnchorProvider,
    mint: PublicKey,
    destination: PublicKey,
    amount: number | BN
): Promise<void> {
    const amountBN = typeof amount === "number" ? new BN(amount) : amount;
    await mintTo(
        provider.connection,
        (provider.wallet as anchor.Wallet).payer,
        mint,
        destination,
        provider.wallet.publicKey,
        BigInt(amountBN.toString())
    );
}

/**
 * Setup test accounts and token accounts
 */
export async function setupTestAccounts(
    provider: anchor.AnchorProvider,
    mint: PublicKey,
    users: Keypair[]
) {
    const accounts = [];

    for (const user of users) {
        // Airdrop SOL to user
        const airdropSig = await provider.connection.requestAirdrop(
            user.publicKey,
            10 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(airdropSig);

        // Create token account
        const tokenAccount = await getOrCreateAssociatedTokenAccount(
            provider.connection,
            (provider.wallet as anchor.Wallet).payer,
            mint,
            user.publicKey
        );

        accounts.push({
            user,
            tokenAccount: tokenAccount.address,
        });
    }

    return accounts;
}

/**
 * Get current bridge nonce
 */
export async function getBridgeNonce(
    program: Program<TaskmasterBridge>,
    bridge: PublicKey
): Promise<BN> {
    const bridgeAccount = await program.account.bridge.fetch(bridge);
    return bridgeAccount.nonce;
}

/**
 * Wait for transaction confirmation
 */
export async function confirmTx(
    provider: anchor.AnchorProvider,
    signature: string
) {
    const latestBlockhash = await provider.connection.getLatestBlockhash();
    await provider.connection.confirmTransaction({
        signature,
        ...latestBlockhash,
    });
}

/**
 * Calculate expected fee
 */
export function calculateExpectedFee(
    amount: BN,
    feeBasisPoints: number,
    minFeeLamports: number
): BN {
    const percentageFee = amount.mul(new BN(feeBasisPoints)).div(new BN(10000));
    const minFee = new BN(minFeeLamports);
    return BN.max(percentageFee, minFee);
}

/**
 * Transaction Status enum matching the program
 */
export enum TransactionStatus {
    Pending = 0,
    Verified = 1,
    Executed = 2,
    Failed = 3,
}

/**
 * Transaction Direction enum matching the program
 */
export enum TransactionDirection {
    Lock = 0,
    Unlock = 1,
    MintWrapped = 2,
    BurnWrapped = 3,
}

/**
 * Assert transaction status
 */
export async function assertTransactionStatus(
    program: Program<TaskmasterBridge>,
    txPDA: PublicKey,
    expectedStatus: TransactionStatus
) {
    const txAccount = await program.account.bridgeTransaction.fetch(txPDA);
    const statusValue = Object.values(txAccount.status)[0];
    if (statusValue !== expectedStatus) {
        throw new Error(
            `Expected status ${expectedStatus} but got ${statusValue}`
        );
    }
}


