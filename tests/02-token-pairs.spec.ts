import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../target/types/taskmaster_bridge";
import { expect } from "chai";
import {
    findBridgePDA,
    findAdminSetPDA,
    findTokenPairPDA,
    findVaultPDA,
    findWrappedMintPDA,
    createTestToken,
    generateEthAddress,
    CHAIN_ID_ETHEREUM,
    CHAIN_ID_BSC,
} from "./utils";
import { getAccount } from "@solana/spl-token";

describe("02 - Token Pair Registration", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;

    let testContext: any;
    let bridgePDA: anchor.web3.PublicKey;
    let adminSetPDA: anchor.web3.PublicKey;
    let nativeTokenMint: anchor.web3.PublicKey;

    before(async () => {
        testContext = (global as any).testContext;
        [bridgePDA] = findBridgePDA(program);
        [adminSetPDA] = findAdminSetPDA(program, bridgePDA);

        // Create a test token for native token pair
        nativeTokenMint = await createTestToken(provider, 9);
    });

    describe("Register Native Token Pair", () => {
        let tokenPairPDA: anchor.web3.PublicKey;
        let vaultPDA: anchor.web3.PublicKey;
        const externalAddress = generateEthAddress();

        it("Should register a native token pair", async () => {
            [tokenPairPDA] = findTokenPairPDA(
                program,
                bridgePDA,
                nativeTokenMint,
                CHAIN_ID_ETHEREUM
            );
            [vaultPDA] = findVaultPDA(program, bridgePDA, nativeTokenMint);

            await program.methods
                .registerNativeTokenPair(CHAIN_ID_ETHEREUM, externalAddress)
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    tokenPair: tokenPairPDA,
                    nativeMint: nativeTokenMint,
                    vault: vaultPDA,
                    admin: testContext.admins[0].publicKey,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    systemProgram: anchor.web3.SystemProgram.programId,
                    rent: anchor.web3.SYSVAR_RENT_PUBKEY,
                })
                .signers([testContext.admins[0]])
                .rpc();

            // Verify token pair account
            const tokenPairAccount = await program.account.tokenPair.fetch(tokenPairPDA);
            expect(tokenPairAccount.bridge.toBase58()).to.equal(bridgePDA.toBase58());
            expect(tokenPairAccount.solanaTokenMint.toBase58()).to.equal(nativeTokenMint.toBase58());
            expect(tokenPairAccount.externalChainId.toString()).to.equal(CHAIN_ID_ETHEREUM.toString());
            expect(tokenPairAccount.externalTokenAddress).to.equal(externalAddress);
            expect(tokenPairAccount.isNative).to.be.true;
            expect(tokenPairAccount.isActive).to.be.true;
            expect(tokenPairAccount.totalLocked.toNumber()).to.equal(0);
            expect(tokenPairAccount.totalWrapped.toNumber()).to.equal(0);

            // Verify vault account
            const vaultAccount = await getAccount(provider.connection, vaultPDA);
            expect(vaultAccount.mint.toBase58()).to.equal(nativeTokenMint.toBase58());
            expect(vaultAccount.owner.toBase58()).to.equal(bridgePDA.toBase58());
        });

        it("Should fail to register native token pair with invalid chain ID", async () => {
            const invalidChainId = new BN(999);
            const [invalidTokenPairPDA] = findTokenPairPDA(
                program,
                bridgePDA,
                nativeTokenMint,
                invalidChainId
            );

            try {
                await program.methods
                    .registerNativeTokenPair(invalidChainId, externalAddress)
                    .accounts({
                        bridge: bridgePDA,
                        adminSet: adminSetPDA,
                        tokenPair: invalidTokenPairPDA,
                        nativeMint: nativeTokenMint,
                        vault: vaultPDA,
                        admin: testContext.admins[0].publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                        rent: anchor.web3.SYSVAR_RENT_PUBKEY,
                    })
                    .signers([testContext.admins[0]])
                    .rpc();

                expect.fail("Should have thrown error for invalid chain ID");
            } catch (error) {
                expect(error.message).to.include("InvalidChainId");
            }
        });

        it("Should fail if non-admin tries to register token pair", async () => {
            const nonAdmin = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                nonAdmin.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            const newMint = await createTestToken(provider, 9);
            const [newTokenPairPDA] = findTokenPairPDA(
                program,
                bridgePDA,
                newMint,
                CHAIN_ID_BSC
            );
            const [newVaultPDA] = findVaultPDA(program, bridgePDA, newMint);

            try {
                await program.methods
                    .registerNativeTokenPair(CHAIN_ID_BSC, generateEthAddress())
                    .accounts({
                        bridge: bridgePDA,
                        adminSet: adminSetPDA,
                        tokenPair: newTokenPairPDA,
                        nativeMint: newMint,
                        vault: newVaultPDA,
                        admin: nonAdmin.publicKey,
                        tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                        systemProgram: anchor.web3.SystemProgram.programId,
                        rent: anchor.web3.SYSVAR_RENT_PUBKEY,
                    })
                    .signers([nonAdmin])
                    .rpc();

                expect.fail("Should have thrown error for unauthorized user");
            } catch (error) {
                expect(error.message).to.include("Unauthorized");
            }
        });
    });

    describe("Register Wrapped Token Pair", () => {
        const externalAddress = generateEthAddress();
        let wrappedMintPDA: anchor.web3.PublicKey;
        let tokenPairPDA: anchor.web3.PublicKey;

        it("Should register a wrapped token pair", async () => {
            [wrappedMintPDA] = findWrappedMintPDA(
                program,
                bridgePDA,
                externalAddress,
                CHAIN_ID_ETHEREUM
            );

            [tokenPairPDA] = findTokenPairPDA(
                program,
                bridgePDA,
                wrappedMintPDA,
                CHAIN_ID_ETHEREUM
            );

            await program.methods
                .registerWrappedTokenPair(CHAIN_ID_ETHEREUM, externalAddress, 18)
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

            // Verify token pair account
            const tokenPairAccount = await program.account.tokenPair.fetch(tokenPairPDA);
            expect(tokenPairAccount.bridge.toBase58()).to.equal(bridgePDA.toBase58());
            expect(tokenPairAccount.solanaTokenMint.toBase58()).to.equal(wrappedMintPDA.toBase58());
            expect(tokenPairAccount.externalChainId.toString()).to.equal(CHAIN_ID_ETHEREUM.toString());
            expect(tokenPairAccount.externalTokenAddress).to.equal(externalAddress);
            expect(tokenPairAccount.isNative).to.be.false;
            expect(tokenPairAccount.isActive).to.be.true;
            expect(tokenPairAccount.decimals).to.equal(18);
        });
    });

    describe("Toggle Token Pair", () => {
        it("Should toggle token pair active status", async () => {
            const [tokenPairPDA] = findTokenPairPDA(
                program,
                bridgePDA,
                nativeTokenMint,
                CHAIN_ID_ETHEREUM
            );

            // Get initial status
            let tokenPairAccount = await program.account.tokenPair.fetch(tokenPairPDA);
            const initialStatus = tokenPairAccount.isActive;

            // Toggle status
            await program.methods
                .toggleTokenPair()
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    tokenPair: tokenPairPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            // Verify status changed
            tokenPairAccount = await program.account.tokenPair.fetch(tokenPairPDA);
            expect(tokenPairAccount.isActive).to.equal(!initialStatus);

            // Toggle back
            await program.methods
                .toggleTokenPair()
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    tokenPair: tokenPairPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            // Verify status restored
            tokenPairAccount = await program.account.tokenPair.fetch(tokenPairPDA);
            expect(tokenPairAccount.isActive).to.equal(initialStatus);
        });
    });

    // Export for use in other test files
    after(() => {
        (global as any).testContext = {
            ...testContext,
            nativeTokenMint,
        };
    });
});


