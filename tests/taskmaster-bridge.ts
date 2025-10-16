/**
 * Taskmaster Bridge Test Suite
 * 
 * This is the main test entry point. Individual test suites are organized in separate files:
 * 
 * - 01-initialize.spec.ts      : Bridge initialization tests
 * - 02-token-pairs.spec.ts     : Token pair registration tests
 * - 03-lock-tokens.spec.ts     : Lock native tokens tests
 * - 04-unlock-tokens.spec.ts   : Unlock with multi-sig verification tests
 * - 05-wrapped-tokens.spec.ts  : Mint and burn wrapped tokens tests
 * - 06-admin-operations.spec.ts: Admin functions tests
 * - 07-security.spec.ts        : Security and access control tests
 * 
 * Run tests with: anchor test
 */

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../target/types/taskmaster_bridge";

describe("taskmaster-bridge", () => {
    anchor.setProvider(anchor.AnchorProvider.env());
    const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;

    it("Program deployed successfully", () => {
        console.log("Program ID:", program.programId.toString());
        console.log("Running comprehensive test suite...");
    });
});

