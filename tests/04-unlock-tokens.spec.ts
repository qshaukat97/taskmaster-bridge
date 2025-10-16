import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../target/types/taskmaster_bridge";
import { expect } from "chai";
import {
    findBridgePDA,
    findValidatorSetPDA,
    findTokenPairPDA,
    findVaultPDA,
    findBridgeTransactionPDA,
    getBridgeNonce,
    setupTestAccounts,
    mintTestTokens,
    generateEthTxHash,
    assertTransactionStatus,
    CHAIN_ID_ETHEREUM,
    TransactionStatus,
} from "./utils";
import { getOrCreateAssociatedTokenAccount, getAccount } from "@solana/spl-token";

describe("04 - Unlock Tokens (Multi-sig Verification)", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;

    let testContext: any;
    let bridgePDA: anchor.web3.PublicKey;
    let validatorSetPDA: anchor.web3.PublicKey;
    let tokenPairPDA: anchor.web3.PublicKey;
    let vaultPDA: anchor.web3.PublicKey;
    let recipient: anchor.web3.Keypair;
    let recipientTokenAccount: anchor.web3.PublicKey;

    before(async () => {
        testContext = (global as any).testContext;
        [bridgePDA] = findBridgePDA(program);
        [validatorSetPDA] = findValidatorSetPDA(program, bridgePDA);
        [tokenPairPDA] = findTokenPairPDA(
            program,
            bridgePDA,
            testContext.nativeTokenMint,
            CHAIN_ID_ETHEREUM
        );
        [vaultPDA] = findVaultPDA(program, bridgePDA, testContext.nativeTokenMint);

        // Setup recipient
        recipient = anchor.web3.Keypair.generate();
        const accounts = await setupTestAccounts(
            provider,
            testContext.nativeTokenMint,
            [recipient]
        );
        recipientTokenAccount = accounts[0].tokenAccount;

        // Fund vault with tokens (simulate previous locks)
        await mintTestTokens(
            provider,
            testContext.nativeTokenMint,
            vaultPDA,
            new BN(1_000_000_000) // 1 token
        );
    });

    it("Should initiate unlock transaction by validator", async () => {
        const amount = new BN(50_000_000); // 0.05 token
        const externalTxHash = generateEthTxHash();
        const nonce = await getBridgeNonce(program, bridgePDA);

        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

        // Validator initiates unlock
        await program.methods
            .unlockTokens(
                nonce,
                amount,
                CHAIN_ID_ETHEREUM,
                externalTxHash,
                recipient.publicKey
            )
            .accounts({
                bridge: bridgePDA,
                validatorSet: validatorSetPDA,
                tokenPair: tokenPairPDA,
                bridgeTransaction: bridgeTxPDA,
                vault: vaultPDA,
                recipientTokenAccount,
                relayer: testContext.validators[0].publicKey,
                tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .signers([testContext.validators[0]])
            .rpc();

        // Verify transaction is pending
        await assertTransactionStatus(program, bridgeTxPDA, TransactionStatus.Pending);

        // Verify transaction details
        const bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
        expect(bridgeTx.amount.toString()).to.equal(amount.toString());
        expect(bridgeTx.externalTxHash).to.equal(externalTxHash);
        expect(bridgeTx.signers.length).to.equal(1);
        expect(bridgeTx.signers[0].toBase58()).to.equal(testContext.validators[0].publicKey.toBase58());
        expect(Object.keys(bridgeTx.direction)[0]).to.equal("unlock");
    });

    it("Should allow validators to verify transaction", async () => {
        const currentNonce = await getBridgeNonce(program, bridgePDA);
        const txNonce = currentNonce.sub(new BN(1)); // Previous transaction
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, txNonce);

        // Get initial signer count
        let bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
        const initialSignerCount = bridgeTx.signers.length;

        // Second validator verifies
        await program.methods
            .verifyTransaction(txNonce)
            .accounts({
                bridge: bridgePDA,
                validatorSet: validatorSetPDA,
                bridgeTransaction: bridgeTxPDA,
                validator: testContext.validators[1].publicKey,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .signers([testContext.validators[1]])
            .rpc();

        // Verify signer added
        bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
        expect(bridgeTx.signers.length).to.equal(initialSignerCount + 1);
        expect(bridgeTx.signers[1].toBase58()).to.equal(testContext.validators[1].publicKey.toBase58());

        // Status should still be pending (need 3 signatures)
        await assertTransactionStatus(program, bridgeTxPDA, TransactionStatus.Pending);
    });

    it("Should mark transaction as verified when threshold is met", async () => {
        const currentNonce = await getBridgeNonce(program, bridgePDA);
        const txNonce = currentNonce.sub(new BN(1)); // Previous transaction
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, txNonce);

        // Third validator verifies (reaches threshold of 3)
        await program.methods
            .verifyTransaction(txNonce)
            .accounts({
                bridge: bridgePDA,
                validatorSet: validatorSetPDA,
                bridgeTransaction: bridgeTxPDA,
                validator: testContext.validators[2].publicKey,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .signers([testContext.validators[2]])
            .rpc();

        // Status should now be verified
        await assertTransactionStatus(program, bridgeTxPDA, TransactionStatus.Verified);

        // Verify all signers
        const bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
        expect(bridgeTx.signers.length).to.equal(3);
    });

    it("Should execute verified unlock transaction", async () => {
        const currentNonce = await getBridgeNonce(program, bridgePDA);
        const txNonce = currentNonce.sub(new BN(1)); // Previous transaction
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, txNonce);

        // Get transaction details
        const bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
        const amount = bridgeTx.amount;

        // Get initial balances
        const initialRecipientBalance = (await getAccount(provider.connection, recipientTokenAccount)).amount;
        const initialVaultBalance = (await getAccount(provider.connection, vaultPDA)).amount;

        // Anyone can execute (we'll use a validator)
        await program.methods
            .executeUnlock(txNonce)
            .accounts({
                bridge: bridgePDA,
                tokenPair: tokenPairPDA,
                bridgeTransaction: bridgeTxPDA,
                vault: vaultPDA,
                recipientTokenAccount,
                executor: testContext.validators[0].publicKey,
                tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
            })
            .signers([testContext.validators[0]])
            .rpc();

        // Verify balances updated
        const finalRecipientBalance = (await getAccount(provider.connection, recipientTokenAccount)).amount;
        const finalVaultBalance = (await getAccount(provider.connection, vaultPDA)).amount;

        expect(finalRecipientBalance.toString()).to.equal(
            (BigInt(initialRecipientBalance.toString()) + BigInt(amount.toString())).toString()
        );
        expect(finalVaultBalance.toString()).to.equal(
            (BigInt(initialVaultBalance.toString()) - BigInt(amount.toString())).toString()
        );

        // Verify status is executed
        await assertTransactionStatus(program, bridgeTxPDA, TransactionStatus.Executed);
    });

    it("Should prevent duplicate validator signatures", async () => {
        const amount = new BN(10_000_000);
        const externalTxHash = generateEthTxHash();
        const nonce = await getBridgeNonce(program, bridgePDA);
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

        // Validator initiates unlock
        await program.methods
            .unlockTokens(
                nonce,
                amount,
                CHAIN_ID_ETHEREUM,
                externalTxHash,
                recipient.publicKey
            )
            .accounts({
                bridge: bridgePDA,
                validatorSet: validatorSetPDA,
                tokenPair: tokenPairPDA,
                bridgeTransaction: bridgeTxPDA,
                vault: vaultPDA,
                recipientTokenAccount,
                relayer: testContext.validators[0].publicKey,
                tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .signers([testContext.validators[0]])
            .rpc();

        // Same validator tries to verify again
        try {
            await program.methods
                .verifyTransaction(nonce)
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    bridgeTransaction: bridgeTxPDA,
                    validator: testContext.validators[0].publicKey,
                    systemProgram: anchor.web3.SystemProgram.programId,
                })
                .signers([testContext.validators[0]])
                .rpc();

            expect.fail("Should have thrown error for duplicate signature");
        } catch (error) {
            expect(error.message).to.include("DuplicateSignature");
        }
    });

    it("Should prevent non-validator from initiating unlock", async () => {
        const nonValidator = anchor.web3.Keypair.generate();
        const airdropSig = await provider.connection.requestAirdrop(
            nonValidator.publicKey,
            10 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(airdropSig);

        const amount = new BN(10_000_000);
        const externalTxHash = generateEthTxHash();
        const nonce = await getBridgeNonce(program, bridgePDA);
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

        try {
            await program.methods
                .unlockTokens(
                    nonce,
                    amount,
                    CHAIN_ID_ETHEREUM,
                    externalTxHash,
                    recipient.publicKey
                )
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    tokenPair: tokenPairPDA,
                    bridgeTransaction: bridgeTxPDA,
                    vault: vaultPDA,
                    recipientTokenAccount,
                    relayer: nonValidator.publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    systemProgram: anchor.web3.SystemProgram.programId,
                })
                .signers([nonValidator])
                .rpc();

            expect.fail("Should have thrown error for unauthorized validator");
        } catch (error) {
            expect(error.message).to.include("Unauthorized");
        }
    });

    it("Should prevent executing transaction before verification", async () => {
        const amount = new BN(10_000_000);
        const externalTxHash = generateEthTxHash();
        const nonce = await getBridgeNonce(program, bridgePDA);
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

        // Initiate unlock (status: pending)
        await program.methods
            .unlockTokens(
                nonce,
                amount,
                CHAIN_ID_ETHEREUM,
                externalTxHash,
                recipient.publicKey
            )
            .accounts({
                bridge: bridgePDA,
                validatorSet: validatorSetPDA,
                tokenPair: tokenPairPDA,
                bridgeTransaction: bridgeTxPDA,
                vault: vaultPDA,
                recipientTokenAccount,
                relayer: testContext.validators[0].publicKey,
                tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .signers([testContext.validators[0]])
            .rpc();

        // Try to execute before verification
        try {
            await program.methods
                .executeUnlock(nonce)
                .accounts({
                    bridge: bridgePDA,
                    tokenPair: tokenPairPDA,
                    bridgeTransaction: bridgeTxPDA,
                    vault: vaultPDA,
                    recipientTokenAccount,
                    executor: testContext.validators[0].publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                })
                .signers([testContext.validators[0]])
                .rpc();

            expect.fail("Should have thrown error for unverified transaction");
        } catch (error) {
            expect(error.message).to.include("InvalidTransactionStatus");
        }
    });
});


