import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../target/types/taskmaster_bridge";
import { expect } from "chai";
import {
    findBridgePDA,
    findValidatorSetPDA,
    findAdminSetPDA,
    findTokenPairPDA,
    findWrappedMintPDA,
    findBridgeTransactionPDA,
    getBridgeNonce,
    setupTestAccounts,
    generateEthAddress,
    generateEthTxHash,
    assertTransactionStatus,
    CHAIN_ID_BSC,
    TransactionStatus,
} from "./utils";
import { getOrCreateAssociatedTokenAccount, getAccount, getMint } from "@solana/spl-token";

describe("05 - Wrapped Tokens (Mint/Burn)", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;

    let testContext: any;
    let bridgePDA: anchor.web3.PublicKey;
    let validatorSetPDA: anchor.web3.PublicKey;
    let adminSetPDA: anchor.web3.PublicKey;
    let wrappedMintPDA: anchor.web3.PublicKey;
    let tokenPairPDA: anchor.web3.PublicKey;
    let user: anchor.web3.Keypair;
    let userTokenAccount: anchor.web3.PublicKey;
    let feeCollectorTokenAccount: anchor.web3.PublicKey;

    const externalAddress = generateEthAddress();

    before(async () => {
        testContext = (global as any).testContext;
        [bridgePDA] = findBridgePDA(program);
        [validatorSetPDA] = findValidatorSetPDA(program, bridgePDA);
        [adminSetPDA] = findAdminSetPDA(program, bridgePDA);

        // Register wrapped token pair
        [wrappedMintPDA] = findWrappedMintPDA(
            program,
            bridgePDA,
            externalAddress,
            CHAIN_ID_BSC
        );
        [tokenPairPDA] = findTokenPairPDA(
            program,
            bridgePDA,
            wrappedMintPDA,
            CHAIN_ID_BSC
        );

        await program.methods
            .registerWrappedTokenPair(CHAIN_ID_BSC, externalAddress, 18)
            .accounts({
                bridge: bridgePDA,
                adminSet: adminSetPDA,
                tokenPair: tokenPairPDA,
                wrappedMint: wrappedMintPDA,
                admin: testContext.admins[0].publicKey,
                tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                systemProgram: anchor.web3.SystemProgram.programId,
                rent: anchor.web3.SYSVAR_RENT_PUBKEY,
            })
            .signers([testContext.admins[0]])
            .rpc();

        // Setup user
        user = anchor.web3.Keypair.generate();
        const airdropSig = await provider.connection.requestAirdrop(
            user.publicKey,
            10 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(airdropSig);

        // Create user token account for wrapped tokens
        const userAccount = await getOrCreateAssociatedTokenAccount(
            provider.connection,
            (provider.wallet as anchor.Wallet).payer,
            wrappedMintPDA,
            user.publicKey
        );
        userTokenAccount = userAccount.address;

        // Create fee collector token account
        const feeCollectorAccount = await getOrCreateAssociatedTokenAccount(
            provider.connection,
            (provider.wallet as anchor.Wallet).payer,
            wrappedMintPDA,
            testContext.feeCollector.publicKey
        );
        feeCollectorTokenAccount = feeCollectorAccount.address;
    });

    describe("Mint Wrapped Tokens", () => {
        it("Should initiate mint wrapped transaction", async () => {
            const amount = new BN("1000000000000000000"); // 1 token (18 decimals)
            const externalTxHash = generateEthTxHash();
            const nonce = await getBridgeNonce(program, bridgePDA);
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

            await program.methods
                .mintWrapped(
                    nonce,
                    amount,
                    CHAIN_ID_BSC,
                    externalTxHash,
                    user.publicKey
                )
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    tokenPair: tokenPairPDA,
                    bridgeTransaction: bridgeTxPDA,
                    wrappedMint: wrappedMintPDA,
                    recipientTokenAccount: userTokenAccount,
                    relayer: testContext.validators[0].publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    systemProgram: anchor.web3.SystemProgram.programId,
                })
                .signers([testContext.validators[0]])
                .rpc();

            // Verify transaction is pending
            await assertTransactionStatus(program, bridgeTxPDA, TransactionStatus.Pending);

            const bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
            expect(bridgeTx.amount.toString()).to.equal(amount.toString());
            expect(bridgeTx.externalTxHash).to.equal(externalTxHash);
            expect(Object.keys(bridgeTx.direction)[0]).to.equal("mintWrapped");
        });

        it("Should verify and execute mint wrapped transaction", async () => {
            const currentNonce = await getBridgeNonce(program, bridgePDA);
            const txNonce = currentNonce.sub(new BN(1));
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, txNonce);

            // Get transaction amount
            const bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
            const amount = bridgeTx.amount;

            // Validators verify (need 3 total including initiator)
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

            // Verify status is verified
            await assertTransactionStatus(program, bridgeTxPDA, TransactionStatus.Verified);

            // Get initial balance
            const initialBalance = (await getAccount(provider.connection, userTokenAccount)).amount;

            // Execute mint
            await program.methods
                .executeMintWrapped(txNonce)
                .accounts({
                    bridge: bridgePDA,
                    tokenPair: tokenPairPDA,
                    bridgeTransaction: bridgeTxPDA,
                    wrappedMint: wrappedMintPDA,
                    recipientTokenAccount: userTokenAccount,
                    executor: testContext.validators[0].publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                })
                .signers([testContext.validators[0]])
                .rpc();

            // Verify tokens minted
            const finalBalance = (await getAccount(provider.connection, userTokenAccount)).amount;
            expect(finalBalance.toString()).to.equal(
                (BigInt(initialBalance.toString()) + BigInt(amount.toString())).toString()
            );

            // Verify status is executed
            await assertTransactionStatus(program, bridgeTxPDA, TransactionStatus.Executed);

            // Verify token pair updated
            const tokenPair = await program.account.tokenPair.fetch(tokenPairPDA);
            expect(tokenPair.totalWrapped.toString()).to.equal(amount.toString());
        });
    });

    describe("Burn Wrapped Tokens", () => {
        it("Should burn wrapped tokens successfully", async () => {
            const amount = new BN("500000000000000000"); // 0.5 token (18 decimals)
            const recipientAddress = generateEthAddress();
            const nonce = await getBridgeNonce(program, bridgePDA);
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

            // Get initial balances
            const initialUserBalance = (await getAccount(provider.connection, userTokenAccount)).amount;
            const initialSupply = (await getMint(provider.connection, wrappedMintPDA)).supply;

            // Burn tokens
            await program.methods
                .burnWrapped(nonce, amount, CHAIN_ID_BSC, recipientAddress)
                .accounts({
                    bridge: bridgePDA,
                    tokenPair: tokenPairPDA,
                    bridgeTransaction: bridgeTxPDA,
                    wrappedMint: wrappedMintPDA,
                    userTokenAccount,
                    feeCollectorTokenAccount,
                    user: user.publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    systemProgram: anchor.web3.SystemProgram.programId,
                })
                .signers([user])
                .rpc();

            // Get expected fee (minimum fee applies)
            const feeBasisPoints = 10;
            const calculatedFee = amount.mul(new BN(feeBasisPoints)).div(new BN(10000));
            const minFee = new BN(1_000_000);
            const expectedFee = BN.max(calculatedFee, minFee);
            const expectedAmountAfterFee = amount.sub(expectedFee);

            // Verify user balance decreased
            const finalUserBalance = (await getAccount(provider.connection, userTokenAccount)).amount;
            expect(finalUserBalance.toString()).to.equal(
                (BigInt(initialUserBalance.toString()) - BigInt(amount.toString())).toString()
            );

            // Verify supply decreased (tokens burned)
            const finalSupply = (await getMint(provider.connection, wrappedMintPDA)).supply;
            expect(finalSupply.toString()).to.equal(
                (BigInt(initialSupply.toString()) - BigInt(expectedAmountAfterFee.toString())).toString()
            );

            // Verify transaction record
            const bridgeTx = await program.account.bridgeTransaction.fetch(bridgeTxPDA);
            expect(Object.keys(bridgeTx.direction)[0]).to.equal("burnWrapped");
            expect(Object.keys(bridgeTx.status)[0]).to.equal("executed");
            expect(bridgeTx.amount.toString()).to.equal(expectedAmountAfterFee.toString());
            expect(bridgeTx.recipient).to.equal(recipientAddress);
        });

        it("Should fail to burn more than balance", async () => {
            const userBalance = (await getAccount(provider.connection, userTokenAccount)).amount;
            const excessiveAmount = new BN(userBalance.toString()).add(new BN(1_000_000_000));
            const recipientAddress = generateEthAddress();
            const nonce = await getBridgeNonce(program, bridgePDA);
            const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

            try {
                await program.methods
                    .burnWrapped(nonce, excessiveAmount, CHAIN_ID_BSC, recipientAddress)
                    .accounts({
                        bridge: bridgePDA,
                        tokenPair: tokenPairPDA,
                        bridgeTransaction: bridgeTxPDA,
                        wrappedMint: wrappedMintPDA,
                        userTokenAccount,
                        feeCollectorTokenAccount,
                        user: user.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                    })
                    .signers([user])
                    .rpc();

                expect.fail("Should have thrown error for insufficient balance");
            } catch (error) {
                // SPL Token error for insufficient balance
                expect(error).to.exist;
            }
        });
    });

    it("Should prevent burning native token through wrapped token instruction", async () => {
        // Try to use burn wrapped with native token mint
        const nativeTokenPairPDA = findTokenPairPDA(
            program,
            bridgePDA,
            testContext.nativeTokenMint,
            CHAIN_ID_BSC
        )[0];

        const amount = new BN(1_000_000);
        const recipientAddress = generateEthAddress();
        const nonce = await getBridgeNonce(program, bridgePDA);
        const [bridgeTxPDA] = findBridgeTransactionPDA(program, bridgePDA, nonce);

        try {
            await program.methods
                .burnWrapped(nonce, amount, CHAIN_ID_BSC, recipientAddress)
                .accounts({
                    bridge: bridgePDA,
                    tokenPair: nativeTokenPairPDA,
                    bridgeTransaction: bridgeTxPDA,
                    wrappedMint: testContext.nativeTokenMint,
                    userTokenAccount,
                    feeCollectorTokenAccount,
                    user: user.publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    systemProgram: anchor.web3.SystemProgram.programId,
                })
                .signers([user])
                .rpc();

            expect.fail("Should have thrown error for using native token");
        } catch (error) {
            expect(error.message).to.include("InvalidTokenMint");
        }
    });
});


