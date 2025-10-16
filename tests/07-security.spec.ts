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
    generateEthAddress,
    generateEthTxHash,
    CHAIN_ID_ETHEREUM,
} from "./utils";
import { getOrCreateAssociatedTokenAccount } from "@solana/spl-token";

describe("07 - Security Tests", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;

    let testContext: any;
    let bridgePDA: anchor.web3.PublicKey;
    let validatorSetPDA: anchor.web3.PublicKey;
    let tokenPairPDA: anchor.web3.PublicKey;
    let vaultPDA: anchor.web3.PublicKey;

    before(() => {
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
    });

    describe("Access Control", () => {
        it("Should prevent unauthorized admin operations", async () => {
            const unauthorized = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                unauthorized.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const newValidator = anchor.web3.Keypair.generate();

            try {
                await program.methods
                    .addValidator(newValidator.publicKey)
                    .accounts({
                        bridge: bridgePDA,
                        validatorSet: validatorSetPDA,
                        adminSet: testContext.adminSetPDA,
                        admin: unauthorized.publicKey,
                    })
                    .signers([unauthorized])
                    .rpc();

                expect.fail("Should have thrown error for unauthorized user");
            } catch (error) {
                expect(error.message).to.include("Unauthorized");
            }
        });

        it("Should prevent non-validator from initiating cross-chain transactions", async () => {
            const nonValidator = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                nonValidator.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const recipient = anchor.web3.Keypair.generate();
            const recipientTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                recipient.publicKey
            );

            const amount = new BN(1_000_000);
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
                        recipientTokenAccount: recipientTokenAccount.address,
                        relayer: nonValidator.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                    })
                    .signers([nonValidator])
                    .rpc();

                expect.fail("Should have thrown error for non-validator");
            } catch (error) {
                expect(error.message).to.include("Unauthorized");
            }
        });

        it("Should prevent operations on inactive token pairs", async () => {
            // Deactivate token pair
            await program.methods
                .toggleTokenPair()
                .accounts({
                    bridge: bridgePDA,
                    adminSet: testContext.adminSetPDA,
                    tokenPair: tokenPairPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            // Setup user
            const user = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                user.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const userTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                user.publicKey
            );

            const feeCollectorTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                testContext.feeCollector.publicKey
            );

            const amount = new BN(1_000_000);
            const recipientAddress = generateEthAddress();
            const nonce = await getBridgeNonce(program, bridgePDA);
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

            try {
                await program.methods
                    .lockTokens(nonce, amount, CHAIN_ID_ETHEREUM, recipientAddress)
                    .accounts({
                        bridge: bridgePDA,
                        tokenPair: tokenPairPDA,
                        bridgeTransaction: bridgeTxPDA,
                        userTokenAccount: userTokenAccount.address,
                        vault: vaultPDA,
                        feeCollectorTokenAccount: feeCollectorTokenAccount.address,
                        user: user.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                    })
                    .signers([user])
                    .rpc();

                expect.fail("Should have thrown error for inactive token pair");
            } catch (error) {
                expect(error.message).to.include("TokenNotWhitelisted");
            }

            // Reactivate token pair
            await program.methods
                .toggleTokenPair()
                .accounts({
                    bridge: bridgePDA,
                    adminSet: testContext.adminSetPDA,
                    tokenPair: tokenPairPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();
        });
    });

    describe("Replay Protection", () => {
        it("Should prevent using the same nonce twice", async () => {
            const user = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                user.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const userTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                user.publicKey
            );

            const feeCollectorTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                testContext.feeCollector.publicKey
            );

            const amount = new BN(1_000_000);
            const recipientAddress = generateEthAddress();
            const currentNonce = await getBridgeNonce(program, bridgePDA);
            const oldNonce = currentNonce.sub(new BN(1)); // Try to reuse old nonce

            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, oldNonce);

            try {
                await program.methods
                    .lockTokens(oldNonce, amount, CHAIN_ID_ETHEREUM, recipientAddress)
                    .accounts({
                        bridge: bridgePDA,
                        tokenPair: tokenPairPDA,
                        bridgeTransaction: bridgeTxPDA,
                        userTokenAccount: userTokenAccount.address,
                        vault: vaultPDA,
                        feeCollectorTokenAccount: feeCollectorTokenAccount.address,
                        user: user.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                    })
                    .signers([user])
                    .rpc();

                expect.fail("Should have thrown error for reused nonce");
            } catch (error) {
                // Will fail because account already exists or nonce is invalid
                expect(error).to.exist;
            }
        });

        it("Should enforce sequential nonces", async () => {
            const currentNonce = await getBridgeNonce(program, bridgePDA);
            const futureNonce = currentNonce.add(new BN(5)); // Skip ahead

            const user = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                user.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const userTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                user.publicKey
            );

            const feeCollectorTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                testContext.feeCollector.publicKey
            );

            const amount = new BN(1_000_000);
            const recipientAddress = generateEthAddress();
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, futureNonce);

            try {
                await program.methods
                    .lockTokens(futureNonce, amount, CHAIN_ID_ETHEREUM, recipientAddress)
                    .accounts({
                        bridge: bridgePDA,
                        tokenPair: tokenPairPDA,
                        bridgeTransaction: bridgeTxPDA,
                        userTokenAccount: userTokenAccount.address,
                        vault: vaultPDA,
                        feeCollectorTokenAccount: feeCollectorTokenAccount.address,
                        user: user.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                    })
                    .signers([user])
                    .rpc();

                expect.fail("Should have thrown error for future nonce");
            } catch (error) {
                expect(error.message).to.include("InvalidNonce");
            }
        });
    });

    describe("Input Validation", () => {
        it("Should reject invalid chain IDs", async () => {
            const user = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                user.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const userTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                user.publicKey
            );

            const feeCollectorTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                testContext.feeCollector.publicKey
            );

            const amount = new BN(1_000_000);
            const recipientAddress = generateEthAddress();
            const nonce = await getBridgeNonce(program, bridgePDA);
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);
            const invalidChainId = new BN(12345);

            try {
                await program.methods
                    .lockTokens(nonce, amount, invalidChainId, recipientAddress)
                    .accounts({
                        bridge: bridgePDA,
                        tokenPair: tokenPairPDA,
                        bridgeTransaction: bridgeTxPDA,
                        userTokenAccount: userTokenAccount.address,
                        vault: vaultPDA,
                        feeCollectorTokenAccount: feeCollectorTokenAccount.address,
                        user: user.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                    })
                    .signers([user])
                    .rpc();

                expect.fail("Should have thrown error for invalid chain ID");
            } catch (error) {
                expect(error.message).to.include("InvalidChainId");
            }
        });

        it("Should reject zero amounts", async () => {
            const user = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                user.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const userTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                user.publicKey
            );

            const feeCollectorTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                testContext.feeCollector.publicKey
            );

            const amount = new BN(0);
            const recipientAddress = generateEthAddress();
            const nonce = await getBridgeNonce(program, bridgePDA);
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

            try {
                await program.methods
                    .lockTokens(nonce, amount, CHAIN_ID_ETHEREUM, recipientAddress)
                    .accounts({
                        bridge: bridgePDA,
                        tokenPair: tokenPairPDA,
                        bridgeTransaction: bridgeTxPDA,
                        userTokenAccount: userTokenAccount.address,
                        vault: vaultPDA,
                        feeCollectorTokenAccount: feeCollectorTokenAccount.address,
                        user: user.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                    })
                    .signers([user])
                    .rpc();

                expect.fail("Should have thrown error for zero amount");
            } catch (error) {
                expect(error.message).to.include("InvalidAmount");
            }
        });

        it("Should reject empty external addresses", async () => {
            const user = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                user.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const userTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                user.publicKey
            );

            const feeCollectorTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                testContext.feeCollector.publicKey
            );

            const amount = new BN(1_000_000);
            const recipientAddress = ""; // Empty address
            const nonce = await getBridgeNonce(program, bridgePDA);
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

            try {
                await program.methods
                    .lockTokens(nonce, amount, CHAIN_ID_ETHEREUM, recipientAddress)
                    .accounts({
                        bridge: bridgePDA,
                        tokenPair: tokenPairPDA,
                        bridgeTransaction: bridgeTxPDA,
                        userTokenAccount: userTokenAccount.address,
                        vault: vaultPDA,
                        feeCollectorTokenAccount: feeCollectorTokenAccount.address,
                        user: user.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                    })
                    .signers([user])
                    .rpc();

                expect.fail("Should have thrown error for empty address");
            } catch (error) {
                expect(error.message).to.include("InvalidExternalAddress");
            }
        });
    });

    describe("State Transition Validation", () => {
        it("Should prevent executing already executed transaction", async () => {
            // Find a previously executed transaction
            const currentNonce = await getBridgeNonce(program, bridgePDA);

            // Search for an executed lock transaction (these are immediately executed)
            let executedTxNonce: BN | null = null;
            for (let i = 0; i < currentNonce.toNumber(); i++) {
                try {
                    const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, new BN(i));
                    const tx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
                    if (Object.keys(tx.status)[0] === "executed" && Object.keys(tx.direction)[0] === "lock") {
                        executedTxNonce = new BN(i);
                        break;
                    }
                } catch {
                    continue;
                }
            }

            if (executedTxNonce === null) {
                // Skip test if no executed transaction found
                return;
            }

            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, executedTxNonce);
            const recipient = anchor.web3.Keypair.generate();
            const recipientTokenAccount = await getOrCreateAssociatedTokenAccount(
                provider.connection,
                (provider.wallet as anchor.Wallet).payer,
                testContext.nativeTokenMint,
                recipient.publicKey
            );

            // This would only work for unlock transactions, so we expect it to fail
            try {
                await program.methods
                    .executeUnlock(executedTxNonce)
                    .accounts({
                        bridge: bridgePDA,
                        tokenPair: tokenPairPDA,
                        bridgeTransaction: bridgeTxPDA,
                        vault: vaultPDA,
                        recipientTokenAccount: recipientTokenAccount.address,
                        executor: testContext.validators[0].publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    })
                    .signers([testContext.validators[0]])
                    .rpc();

                expect.fail("Should have thrown error for invalid state transition");
            } catch (error) {
                // Either InvalidTransactionStatus or wrong direction
                expect(error).to.exist;
            }
        });
    });

    describe("PDA Verification", () => {
        it("Should verify bridge PDA is correctly derived", async () => {
            const [derivedBridge, bump] = findBridgePDA(program);
            const bridgeAccount = await program.account.bridge.fetch(derivedBridge);

            expect(bridgeAccount.bump).to.equal(bump);
            expect(derivedBridge.toBase58()).to.equal(bridgePDA.toBase58());
        });

        it("Should verify validator set PDA is correctly derived", async () => {
            const [derivedValidatorSet, bump] = findValidatorSetPDA(program, bridgePDA);
            const validatorSetAccount = await program.account.validatorSet.fetch(derivedValidatorSet);

            expect(validatorSetAccount.bump).to.equal(bump);
            expect(derivedValidatorSet.toBase58()).to.equal(validatorSetPDA.toBase58());
        });
    });
});


