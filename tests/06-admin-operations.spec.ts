import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../target/types/taskmaster_bridge";
import { expect } from "chai";
import {
    findBridgePDA,
    findValidatorSetPDA,
    findAdminSetPDA,
} from "./utils";

describe("06 - Admin Operations", () => {
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;

    let testContext: any;
    let bridgePDA: anchor.web3.PublicKey;
    let validatorSetPDA: anchor.web3.PublicKey;
    let adminSetPDA: anchor.web3.PublicKey;

    before(() => {
        testContext = (global as any).testContext;
        [bridgePDA] = findBridgePDA(program);
        [validatorSetPDA] = findValidatorSetPDA(program, bridgePDA);
        [adminSetPDA] = findAdminSetPDA(program, bridgePDA);
    });

    describe("Pause/Unpause Bridge", () => {
        it("Should pause bridge", async () => {
            await program.methods
                .pauseBridge()
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const bridgeAccount = await program.account.bridge.fetch(bridgePDA);
            expect(bridgeAccount.isPaused).to.be.true;
        });

        it("Should unpause bridge", async () => {
            await program.methods
                .unpauseBridge()
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const bridgeAccount = await program.account.bridge.fetch(bridgePDA);
            expect(bridgeAccount.isPaused).to.be.false;
        });

        it("Should fail if non-admin tries to pause", async () => {
            const nonAdmin = anchor.web3.Keypair.generate();
            const airdropSig = await provider.connection.requestAirdrop(
                nonAdmin.publicKey,
                10 * anchor.web3.LAMPORTS_PER_SOL
            );
            await provider.connection.confirmTransaction(airdropSig);

            try {
                await program.methods
                    .pauseBridge()
                    .accounts({
                        bridge: bridgePDA,
                        adminSet: adminSetPDA,
                        admin: nonAdmin.publicKey,
                    })
                    .signers([nonAdmin])
                    .rpc();

                expect.fail("Should have thrown error for unauthorized user");
            } catch (error) {
                expect(error.message).to.include("Unauthorized");
            }
        });
    });

    describe("Validator Management", () => {
        let newValidator: anchor.web3.Keypair;

        before(() => {
            newValidator = anchor.web3.Keypair.generate();
        });

        it("Should add a new validator", async () => {
            const initialValidatorSet = await program.account.validatorSet.fetch(validatorSetPDA);
            const initialCount = initialValidatorSet.validators.length;

            await program.methods
                .addValidator(newValidator.publicKey)
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const validatorSet = await program.account.validatorSet.fetch(validatorSetPDA);
            expect(validatorSet.validators.length).to.equal(initialCount + 1);
            expect(
                validatorSet.validators[validatorSet.validators.length - 1].toBase58()
            ).to.equal(newValidator.publicKey.toBase58());
        });

        it("Should fail to add duplicate validator", async () => {
            try {
                await program.methods
                    .addValidator(newValidator.publicKey)
                    .accounts({
                        bridge: bridgePDA,
                        validatorSet: validatorSetPDA,
                        adminSet: adminSetPDA,
                        admin: testContext.admins[0].publicKey,
                    })
                    .signers([testContext.admins[0]])
                    .rpc();

                expect.fail("Should have thrown error for duplicate validator");
            } catch (error) {
                expect(error.message).to.include("ValidatorAlreadyExists");
            }
        });

        it("Should remove a validator", async () => {
            const initialValidatorSet = await program.account.validatorSet.fetch(validatorSetPDA);
            const initialCount = initialValidatorSet.validators.length;

            await program.methods
                .removeValidator(newValidator.publicKey)
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const validatorSet = await program.account.validatorSet.fetch(validatorSetPDA);
            expect(validatorSet.validators.length).to.equal(initialCount - 1);
            expect(
                validatorSet.validators.find((v) => v.toBase58() === newValidator.publicKey.toBase58())
            ).to.be.undefined;
        });

        it("Should update validator threshold", async () => {
            const newThreshold = 2;

            await program.methods
                .updateValidatorThreshold(newThreshold)
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const validatorSet = await program.account.validatorSet.fetch(validatorSetPDA);
            expect(validatorSet.threshold).to.equal(newThreshold);

            // Reset to original
            await program.methods
                .updateValidatorThreshold(3)
                .accounts({
                    bridge: bridgePDA,
                    validatorSet: validatorSetPDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();
        });

        it("Should fail to set invalid threshold", async () => {
            const validatorSet = await program.account.validatorSet.fetch(validatorSetPDA);
            const invalidThreshold = validatorSet.validators.length + 1;

            try {
                await program.methods
                    .updateValidatorThreshold(invalidThreshold)
                    .accounts({
                        bridge: bridgePDA,
                        validatorSet: validatorSetPDA,
                        adminSet: adminSetPDA,
                        admin: testContext.admins[0].publicKey,
                    })
                    .signers([testContext.admins[0]])
                    .rpc();

                expect.fail("Should have thrown error for invalid threshold");
            } catch (error) {
                expect(error.message).to.include("InvalidValidatorThreshold");
            }
        });
    });

    describe("Admin Management", () => {
        let newAdmin: anchor.web3.Keypair;

        before(() => {
            newAdmin = anchor.web3.Keypair.generate();
        });

        it("Should add a new admin", async () => {
            const initialAdminSet = await program.account.adminSet.fetch(adminSetPDA);
            const initialCount = initialAdminSet.admins.length;

            await program.methods
                .addAdmin(newAdmin.publicKey)
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const adminSet = await program.account.adminSet.fetch(adminSetPDA);
            expect(adminSet.admins.length).to.equal(initialCount + 1);
            expect(
                adminSet.admins[adminSet.admins.length - 1].toBase58()
            ).to.equal(newAdmin.publicKey.toBase58());
        });

        it("Should fail to add duplicate admin", async () => {
            try {
                await program.methods
                    .addAdmin(newAdmin.publicKey)
                    .accounts({
                        bridge: bridgePDA,
                        adminSet: adminSetPDA,
                        admin: testContext.admins[0].publicKey,
                    })
                    .signers([testContext.admins[0]])
                    .rpc();

                expect.fail("Should have thrown error for duplicate admin");
            } catch (error) {
                expect(error.message).to.include("AdminAlreadyExists");
            }
        });

        it("Should remove an admin", async () => {
            const initialAdminSet = await program.account.adminSet.fetch(adminSetPDA);
            const initialCount = initialAdminSet.admins.length;

            await program.methods
                .removeAdmin(newAdmin.publicKey)
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const adminSet = await program.account.adminSet.fetch(adminSetPDA);
            expect(adminSet.admins.length).to.equal(initialCount - 1);
            expect(
                adminSet.admins.find((a) => a.toBase58() === newAdmin.publicKey.toBase58())
            ).to.be.undefined;
        });
    });

    describe("Fee Management", () => {
        it("Should update fee parameters", async () => {
            const newFeeBasisPoints = 20; // 0.2%
            const newMinFee = new BN(2_000_000);

            await program.methods
                .updateFee(newFeeBasisPoints, newMinFee)
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const bridgeAccount = await program.account.bridge.fetch(bridgePDA);
            expect(bridgeAccount.feeBasisPoints).to.equal(newFeeBasisPoints);
            expect(bridgeAccount.minFeeLamports.toString()).to.equal(newMinFee.toString());

            // Reset to original
            await program.methods
                .updateFee(10, new BN(1_000_000))
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();
        });

        it("Should fail to set excessive fee", async () => {
            const excessiveFee = 1000; // 10% (max is 5%)

            try {
                await program.methods
                    .updateFee(excessiveFee, null)
                    .accounts({
                        bridge: bridgePDA,
                        adminSet: adminSetPDA,
                        admin: testContext.admins[0].publicKey,
                    })
                    .signers([testContext.admins[0]])
                    .rpc();

                expect.fail("Should have thrown error for excessive fee");
            } catch (error) {
                expect(error.message).to.include("FeeExceedsMaximum");
            }
        });

        it("Should update fee collector", async () => {
            const newFeeCollector = anchor.web3.Keypair.generate();

            await program.methods
                .updateFeeCollector()
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                    newFeeCollector: newFeeCollector.publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();

            const bridgeAccount = await program.account.bridge.fetch(bridgePDA);
            expect(bridgeAccount.feeCollector.toBase58()).to.equal(
                newFeeCollector.publicKey.toBase58()
            );

            // Reset to original
            await program.methods
                .updateFeeCollector()
                .accounts({
                    bridge: bridgePDA,
                    adminSet: adminSetPDA,
                    admin: testContext.admins[0].publicKey,
                    newFeeCollector: testContext.feeCollector.publicKey,
                })
                .signers([testContext.admins[0]])
                .rpc();
        });
    });
});


