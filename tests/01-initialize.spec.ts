import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../target/types/taskmaster_bridge";
import { Keypair } from "@solana/web3.js";
import { expect } from "chai";
import {
    findBridgePDA,
    findValidatorSetPDA,
    findAdminSetPDA,
    DEFAULT_FEE_BASIS_POINTS,
    MIN_FEE_LAMPORTS,
} from "./utils";

describe("01 - Bridge Initialization", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;

    let authority: Keypair;
    let feeCollector: Keypair;
    let validators: Keypair[];
    let admins: Keypair[];

    let bridgePDA: anchor.web3.PublicKey;
    let validatorSetPDA: anchor.web3.PublicKey;
    let adminSetPDA: anchor.web3.PublicKey;

    before(async () => {
        // Setup test accounts
        authority = Keypair.generate();
        feeCollector = Keypair.generate();

        // Create 5 validators
        validators = Array.from({ length: 5 }, () => Keypair.generate());

        // Create 5 admins
        admins = Array.from({ length: 5 }, () => Keypair.generate());

        // Airdrop SOL to authority
        const airdropSig = await provider.connection.requestAirdrop(
            authority.publicKey,
            10 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(airdropSig);

        // Find PDAs
        [bridgePDA] = findBridgePDA(program);
        [validatorSetPDA] = findValidatorSetPDA(program, bridgePDA);
        [adminSetPDA] = findAdminSetPDA(program, bridgePDA);
    });

    it("Should initialize bridge with correct parameters", async () => {
        const validatorPubkeys = validators.map((v) => v.publicKey);
        const adminPubkeys = admins.map((a) => a.publicKey);
        const validatorThreshold = 3;
        const adminThreshold = 3;

        await program.methods
            .initialize(
                validatorPubkeys,
                validatorThreshold,
                adminPubkeys,
                adminThreshold,
                DEFAULT_FEE_BASIS_POINTS
            )
            .accounts({
                bridge: bridgePDA,
                validatorSet: validatorSetPDA,
                adminSet: adminSetPDA,
                authority: authority.publicKey,
                feeCollector: feeCollector.publicKey,
                systemProgram: anchor.web3.SystemProgram.programId,
                tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                rent: anchor.web3.SYSVAR_RENT_PUBKEY,
            })
            .signers([authority])
            .rpc();

        // Verify bridge account
        const bridgeAccount = await program.account.bridge.fetch(bridgePDA);
        expect(bridgeAccount.authority.toBase58()).to.equal(authority.publicKey.toBase58());
        expect(bridgeAccount.feeCollector.toBase58()).to.equal(feeCollector.publicKey.toBase58());
        expect(bridgeAccount.feeBasisPoints).to.equal(DEFAULT_FEE_BASIS_POINTS);
        expect(bridgeAccount.minFeeLamports.toNumber()).to.equal(MIN_FEE_LAMPORTS);
        expect(bridgeAccount.isPaused).to.be.false;
        expect(bridgeAccount.nonce.toNumber()).to.equal(0);
        expect(bridgeAccount.totalTransactions.toNumber()).to.equal(0);
        expect(bridgeAccount.totalValueLocked.toNumber()).to.equal(0);

        // Verify validator set
        const validatorSetAccount = await program.account.validatorSet.fetch(validatorSetPDA);
        expect(validatorSetAccount.validators.length).to.equal(5);
        expect(validatorSetAccount.threshold).to.equal(validatorThreshold);
        validatorSetAccount.validators.forEach((validator, idx) => {
            expect(validator.toBase58()).to.equal(validatorPubkeys[idx].toBase58());
        });

        // Verify admin set
        const adminSetAccount = await program.account.adminSet.fetch(adminSetPDA);
        expect(adminSetAccount.admins.length).to.equal(5);
        expect(adminSetAccount.threshold).to.equal(adminThreshold);
        adminSetAccount.admins.forEach((admin, idx) => {
            expect(admin.toBase58()).to.equal(adminPubkeys[idx].toBase58());
        });
    });

    it("Should fail to initialize with invalid validator threshold", async () => {
        const newAuthority = Keypair.generate();
        const airdropSig = await provider.connection.requestAirdrop(
            newAuthority.publicKey,
            10 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(airdropSig);

        const validatorPubkeys = validators.map((v) => v.publicKey);
        const adminPubkeys = admins.map((a) => a.publicKey);

        try {
            await program.methods
                .initialize(
                    validatorPubkeys,
                    0, // Invalid: threshold must be > 0
                    adminPubkeys,
                    3,
                    DEFAULT_FEE_BASIS_POINTS
                )
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    adminSet: adminSetPDA,
                    authority: newAuthority.publicKey,
                    feeCollector: feeCollector.publicKey,
                    systemProgram: anchor.web3.SystemProgram.programId,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    rent: anchor.web3.SYSVAR_RENT_PUBKEY,
                })
                .signers([newAuthority])
                .rpc();

            expect.fail("Should have thrown error for invalid validator threshold");
        } catch (error) {
            expect(error.message).to.include("InvalidValidatorThreshold");
        }
    });

    it("Should fail to initialize with threshold exceeding validators count", async () => {
        const newAuthority = Keypair.generate();
        const airdropSig = await provider.connection.requestAirdrop(
            newAuthority.publicKey,
            10 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(airdropSig);

        const validatorPubkeys = validators.map((v) => v.publicKey);
        const adminPubkeys = admins.map((a) => a.publicKey);

        try {
            await program.methods
                .initialize(
                    validatorPubkeys,
                    10, // Invalid: threshold > validators count
                    adminPubkeys,
                    3,
                    DEFAULT_FEE_BASIS_POINTS
                )
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    adminSet: adminSetPDA,
                    authority: newAuthority.publicKey,
                    feeCollector: feeCollector.publicKey,
                    systemProgram: anchor.web3.SystemProgram.programId,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    rent: anchor.web3.SYSVAR_RENT_PUBKEY,
                })
                .signers([newAuthority])
                .rpc();

            expect.fail("Should have thrown error for threshold exceeding count");
        } catch (error) {
            expect(error.message).to.include("InvalidValidatorThreshold");
        }
    });

    it("Should fail to initialize with excessive fee", async () => {
        const newAuthority = Keypair.generate();
        const airdropSig = await provider.connection.requestAirdrop(
            newAuthority.publicKey,
            10 * anchor.web3.LAMPORTS_PER_SOL
        );
        await provider.connection.confirmTransaction(airdropSig);

        const validatorPubkeys = validators.map((v) => v.publicKey);
        const adminPubkeys = admins.map((a) => a.publicKey);

        try {
            await program.methods
                .initialize(
                    validatorPubkeys,
                    3,
                    adminPubkeys,
                    3,
                    1000 // Invalid: 10% exceeds max of 5%
                )
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    adminSet: adminSetPDA,
                    authority: newAuthority.publicKey,
                    feeCollector: feeCollector.publicKey,
                    systemProgram: anchor.web3.SystemProgram.programId,
                    tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
                    rent: anchor.web3.SYSVAR_RENT_PUBKEY,
                })
                .signers([newAuthority])
                .rpc();

            expect.fail("Should have thrown error for excessive fee");
        } catch (error) {
            expect(error.message).to.include("FeeExceedsMaximum");
        }
    });

    // Export for use in other test files
    after(() => {
        (global as any).testContext = {
            authority,
            feeCollector,
            validators,
            admins,
            bridgePDA,
            validatorSetPDA,
            adminSetPDA,
        };
    });
});


