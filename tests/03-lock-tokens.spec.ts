import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../target/types/taskmaster_bridge";
import { expect } from "chai";
import {
    findBridgePDA,
    findTokenPairPDA,
    findVaultPDA,
    findBridgeTransactionPDA,
    getBridgeNonce,
    setupTestAccounts,
    mintTestTokens,
    generateEthAddress,
    calculateExpectedFee,
    CHAIN_ID_ETHEREUM,
    DEFAULT_FEE_BASIS_POINTS,
    MIN_FEE_LAMPORTS,
    TransactionStatus,
    TransactionDirection,
} from "./utils";
import { getOrCreateAssociatedTokenAccount, getAccount } from "@solana/spl-token";

describe("03 - Lock Tokens", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;

    let testContext: any;
    let bridgePDA: anchor.web3.PublicKey;
    let tokenPairPDA: anchor.web3.PublicKey;
    let vaultPDA: anchor.web3.PublicKey;
    let user: anchor.web3.Keypair;
    let userTokenAccount: anchor.web3.PublicKey;
    let feeCollectorTokenAccount: anchor.web3.PublicKey;

    before(async () => {
        testContext = (global as any).testContext;
        [bridgePDA] = findBridgePDA(program);
        [tokenPairPDA] = findTokenPairPDA(
            program,
            bridgePDA,
            testContext.nativeTokenMint,
            CHAIN_ID_ETHEREUM
        );
        [vaultPDA] = findVaultPDA(program, bridgePDA, testContext.nativeTokenMint);

        // Setup user
        user = anchor.web3.Keypair.generate();
        const accounts = await setupTestAccounts(
            provider,
            testContext.nativeTokenMint,
            [user]
        );
        userTokenAccount = accounts[0].tokenAccount;

        // Mint tokens to user
        await mintTestTokens(
            provider,
            testContext.nativeTokenMint,
            userTokenAccount,
            new BN(1_000_000_000) // 1 token (9 decimals)
        );

        // Create fee collector token account
        const feeCollectorAccount = await getOrCreateAssociatedTokenAccount(
            provider.connection,
            (provider.wallet as anchor.Wallet).payer,
            testContext.nativeTokenMint,
            testContext.feeCollector.publicKey
        );
        feeCollectorTokenAccount = feeCollectorAccount.address;
    });

    it("Should lock tokens successfully", async () => {
        const amount = new BN(100_000_000); // 0.1 token
        const recipientAddress = generateEthAddress();
        const nonce = await getBridgeNonce(program, bridgePDA);

        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

        // Get initial balances
        const initialUserBalance = (await getAccount(provider.connection, userTokenAccount)).amount;
        const initialVaultBalance = (await getAccount(provider.connection, vaultPDA)).amount;
        const initialFeeCollectorBalance = (await getAccount(provider.connection, feeCollectorTokenAccount)).amount;

        // Calculate expected fee
        const expectedFee = calculateExpectedFee(
            amount,
            DEFAULT_FEE_BASIS_POINTS,
            MIN_FEE_LAMPORTS
        );
        const expectedAmountAfterFee = amount.sub(expectedFee);

        // Lock tokens
        await program.methods
            .lockTokens(nonce, amount, CHAIN_ID_ETHEREUM, recipientAddress)
            .accounts({
                bridge: bridgePDA,
                tokenPair: tokenPairPDA,
                bridgeTransaction: bridgeTxPDA,
                userTokenAccount,
                vault: vaultPDA,
                feeCollectorTokenAccount,
                user: user.publicKey,
                tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .signers([user])
            .rpc();

        // Verify balances
        const finalUserBalance = (await getAccount(provider.connection, userTokenAccount)).amount;
        const finalVaultBalance = (await getAccount(provider.connection, vaultPDA)).amount;
        const finalFeeCollectorBalance = (await getAccount(provider.connection, feeCollectorTokenAccount)).amount;

        expect(finalUserBalance.toString()).to.equal(
            (BigInt(initialUserBalance.toString()) - BigInt(amount.toString())).toString()
        );
        expect(finalVaultBalance.toString()).to.equal(
            (BigInt(initialVaultBalance.toString()) + BigInt(expectedAmountAfterFee.toString())).toString()
        );
        expect(finalFeeCollectorBalance.toString()).to.equal(
            (BigInt(initialFeeCollectorBalance.toString()) + BigInt(expectedFee.toString())).toString()
        );

        // Verify bridge transaction
        const bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
        expect(bridgeTx.nonce.toString()).to.equal(nonce.toString());
        expect(Object.keys(bridgeTx.direction)[0]).to.equal("lock");
        expect(Object.keys(bridgeTx.status)[0]).to.equal("executed");
        expect(bridgeTx.amount.toString()).to.equal(expectedAmountAfterFee.toString());
        expect(bridgeTx.fee.toString()).to.equal(expectedFee.toString());
        expect(bridgeTx.sender.toBase58()).to.equal(user.publicKey.toBase58());
        expect(bridgeTx.recipient).to.equal(recipientAddress);
        expect(bridgeTx.destinationChainId.toString()).to.equal(CHAIN_ID_ETHEREUM.toString());

        // Verify bridge nonce incremented
        const newNonce = await getBridgeNonce(program, bridgePDA);
        expect(newNonce.toString()).to.equal(nonce.add(new BN(1)).toString());

        // Verify token pair updated
        const tokenPair = await program.account.tokenPair.fetch(tokenPairPDA);
        expect(tokenPair.totalLocked.toString()).to.equal(expectedAmountAfterFee.toString());
    });

    it("Should fail to lock tokens when bridge is paused", async () => {
        // Pause the bridge
        await program.methods
            .pauseBridge()
            .accounts({
                bridge: bridgePDA,
                adminSet: testContext.adminSetPDA,
                admin: testContext.admins[0].publicKey,
            })
            .signers([testContext.admins[0]])
            .rpc();

        const amount = new BN(10_000_000);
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
                    userTokenAccount,
                    vault: vaultPDA,
                    feeCollectorTokenAccount,
                    user: user.publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    systemProgram: anchor.web3.SystemProgram.programId,
                })
                .signers([user])
                .rpc();

            expect.fail("Should have thrown error for paused bridge");
        } catch (error) {
            expect(error.message).to.include("BridgePaused");
        }

        // Unpause the bridge
        await program.methods
            .unpauseBridge()
            .accounts({
                bridge: bridgePDA,
                adminSet: testContext.adminSetPDA,
                admin: testContext.admins[0].publicKey,
            })
            .signers([testContext.admins[0]])
            .rpc();
    });

    it("Should fail to lock with invalid nonce", async () => {
        const amount = new BN(10_000_000);
        const recipientAddress = generateEthAddress();
        const currentNonce = await getBridgeNonce(program, bridgePDA);
        const invalidNonce = currentNonce.add(new BN(10)); // Future nonce
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, invalidNonce);

        try {
            await program.methods
                .lockTokens(invalidNonce, amount, CHAIN_ID_ETHEREUM, recipientAddress)
                .accounts({
                    bridge: bridgePDA,
                    tokenPair: tokenPairPDA,
                    bridgeTransaction: bridgeTxPDA,
                    userTokenAccount,
                    vault: vaultPDA,
                    feeCollectorTokenAccount,
                    user: user.publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    systemProgram: anchor.web3.SystemProgram.programId,
                })
                .signers([user])
                .rpc();

            expect.fail("Should have thrown error for invalid nonce");
        } catch (error) {
            expect(error.message).to.include("InvalidNonce");
        }
    });

    it("Should fail to lock zero amount", async () => {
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
                    userTokenAccount,
                    vault: vaultPDA,
                    feeCollectorTokenAccount,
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

    it("Should fail with invalid chain ID", async () => {
        const amount = new BN(10_000_000);
        const recipientAddress = generateEthAddress();
        const nonce = await getBridgeNonce(program, bridgePDA);
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);
        const invalidChainId = new BN(999);

        try {
            await program.methods
                .lockTokens(nonce, amount, invalidChainId, recipientAddress)
                .accounts({
                    bridge: bridgePDA,
                    tokenPair: tokenPairPDA,
                    bridgeTransaction: bridgeTxPDA,
                    userTokenAccount,
                    vault: vaultPDA,
                    feeCollectorTokenAccount,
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
});


