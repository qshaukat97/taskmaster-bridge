# Testing Guide - Taskmaster Bridge

This document provides comprehensive information about testing the Taskmaster Bridge smart contract.

## Test Suite Overview

The test suite is organized into 7 main test files, each focusing on different aspects of the bridge:

### 01 - Bridge Initialization (`01-initialize.spec.ts`)
- ✅ Bridge initialization with validators and admins
- ✅ Validator and admin set configuration
- ✅ Fee structure setup
- ✅ Invalid parameter rejection
- ✅ Threshold validation

### 02 - Token Pair Registration (`02-token-pairs.spec.ts`)
- ✅ Register native token pairs (Lock/Unlock)
- ✅ Register wrapped token pairs (Mint/Burn)
- ✅ Create vault accounts for native tokens
- ✅ Create wrapped token mints
- ✅ Toggle token pair active status
- ✅ Admin authorization checks

### 03 - Lock Tokens (`03-lock-tokens.spec.ts`)
- ✅ Lock native tokens for bridging to external chains
- ✅ Fee calculation and collection
- ✅ Token transfer to vault
- ✅ Transaction record creation
- ✅ Bridge state updates
- ✅ Nonce management
- ✅ Pause state enforcement
- ✅ Input validation

### 04 - Unlock Tokens (`04-unlock-tokens.spec.ts`)
- ✅ Validator initiates unlock transaction
- ✅ Multi-signature verification process
- ✅ Threshold-based approval (3-of-5)
- ✅ Transaction status transitions
- ✅ Execute verified transactions
- ✅ Token release from vault
- ✅ Duplicate signature prevention
- ✅ Unauthorized access prevention

### 05 - Wrapped Tokens (`05-wrapped-tokens.spec.ts`)
- ✅ Mint wrapped tokens (External → Solana)
- ✅ Multi-sig verification for minting
- ✅ Execute mint transactions
- ✅ Burn wrapped tokens (Solana → External)
- ✅ Fee handling for burns
- ✅ Token supply management
- ✅ Prevent mixing native/wrapped operations

### 06 - Admin Operations (`06-admin-operations.spec.ts`)
- ✅ Pause and unpause bridge
- ✅ Add/remove validators
- ✅ Add/remove admins
- ✅ Update validator threshold
- ✅ Update admin threshold
- ✅ Update fee parameters
- ✅ Update fee collector
- ✅ Admin authorization checks
- ✅ Invalid parameter rejection

### 07 - Security Tests (`07-security.spec.ts`)
- ✅ Access control enforcement
- ✅ Unauthorized operation prevention
- ✅ Replay attack protection
- ✅ Sequential nonce enforcement
- ✅ Input validation (chain IDs, amounts, addresses)
- ✅ Inactive token pair prevention
- ✅ State transition validation
- ✅ PDA derivation verification

## Running Tests

### Prerequisites

1. **Install Dependencies**
```bash
npm install
# or
yarn install
```

2. **Build the Program**
```bash
anchor build
```

3. **Start Local Validator** (in a separate terminal)
```bash
solana-test-validator
```

### Run All Tests
```bash
anchor test
```

### Run Specific Test File
```bash
anchor test tests/01-initialize.spec.ts
anchor test tests/02-token-pairs.spec.ts
# ... and so on
```

### Run Tests with Logs
```bash
anchor test -- --features "test-logs"
```

## Test Architecture

### Test Utilities (`tests/utils/index.ts`)
Helper functions used across all tests:

- **PDA Finders**: `findBridgePDA`, `findValidatorSetPDA`, etc.
- **Account Setup**: `setupTestAccounts`, `createTestToken`
- **Token Operations**: `mintTestTokens`
- **Calculations**: `calculateExpectedFee`
- **Generators**: `generateEthAddress`, `generateEthTxHash`
- **Assertions**: `assertTransactionStatus`
- **Constants**: Chain IDs, fee parameters

### Test Data Sharing
Tests use a global `testContext` object to share data between test files:
- Validators and admins keypairs
- Bridge, validator set, and admin set PDAs
- Token mints and accounts

### Test Flow

```
01-initialize.spec.ts
    ↓ (creates bridge, validator set, admin set)
02-token-pairs.spec.ts
    ↓ (registers native and wrapped token pairs)
03-lock-tokens.spec.ts
    ↓ (tests outbound native token flow)
04-unlock-tokens.spec.ts
    ↓ (tests inbound native token flow with multi-sig)
05-wrapped-tokens.spec.ts
    ↓ (tests wrapped token mint and burn)
06-admin-operations.spec.ts
    ↓ (tests all admin functions)
07-security.spec.ts
    ↓ (tests security features and edge cases)
```

## Test Coverage

### Positive Test Cases ✅
- All main functionalities work as expected
- Multi-signature verification process
- Fee calculation and collection
- State management and updates
- Token transfers (lock, unlock, mint, burn)
- Admin operations

### Negative Test Cases ✅
- Unauthorized access attempts
- Invalid parameters (amounts, chain IDs, addresses)
- Bridge paused state
- Inactive token pairs
- Invalid nonces (replay protection)
- Duplicate signatures
- Invalid thresholds
- Excessive fees

### Edge Cases ✅
- Zero amounts
- Empty addresses
- Future nonces
- Threshold exceeding validator count
- Removing last validator/admin
- State transition validation
- Already executed transactions

## Test Metrics

### Expected Test Results
```
Bridge Initialization: 4 tests
Token Pair Registration: 4 tests  
Lock Tokens: 5 tests
Unlock Tokens: 6 tests
Wrapped Tokens: 3 tests
Admin Operations: 10 tests
Security Tests: 10+ tests

Total: 42+ comprehensive tests
```

### Coverage Areas
- ✅ State Management
- ✅ Access Control
- ✅ Multi-signature Verification
- ✅ Token Operations (SPL Token Program)
- ✅ Fee Calculations
- ✅ Nonce Management
- ✅ PDA Derivations
- ✅ Error Handling
- ✅ Input Validation
- ✅ State Transitions

## Writing New Tests

### Test Template
```typescript
import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { TaskmasterBridge } from "../target/types/taskmaster_bridge";
import { expect } from "chai";
import { findBridgePDA, /* other utils */ } from "./utils";

describe("Test Suite Name", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.TaskmasterBridge as Program<TaskmasterBridge>;
  
  let testContext: any;
  // ... other variables

  before(async () => {
    testContext = (global as any).testContext;
    // Setup
  });

  it("Should do something", async () => {
    // Test implementation
    expect(result).to.equal(expected);
  });

  after(() => {
    // Cleanup or save context
  });
});
```

### Best Practices

1. **Isolation**: Each test should be independent
2. **Cleanup**: Always clean up resources
3. **Descriptive Names**: Use clear, descriptive test names
4. **Assertions**: Use appropriate chai assertions
5. **Error Messages**: Provide helpful error messages
6. **Context**: Share data through testContext when needed

## Debugging Tests

### Enable Verbose Logging
```bash
RUST_LOG=debug anchor test
```

### Print Program Logs
```typescript
const tx = await program.methods.someMethod()...rpc();
const logs = await provider.connection.getTransaction(tx, {
  commitment: "confirmed"
});
console.log(logs?.meta?.logMessages);
```

### Inspect Account Data
```typescript
const account = await program.account.bridge.fetch(bridgePDA);
console.log("Bridge:", JSON.stringify(account, null, 2));
```

### Common Issues

1. **Insufficient Funds**: Ensure accounts have enough SOL
2. **Timing Issues**: Add proper confirmation waits
3. **Account Already Exists**: Check if PDA was already created
4. **Invalid Signer**: Verify correct keypair is signing

## CI/CD Integration

### GitHub Actions Example
```yaml
name: Test

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - name: Install Solana
        run: |
          sh -c "$(curl -sSfL https://release.solana.com/v1.18.0/install)"
      - name: Install Anchor
        run: |
          cargo install --git https://github.com/coral-xyz/anchor anchor-cli --locked
      - name: Run tests
        run: anchor test
```

## Performance Considerations

- Tests run on local validator (fast)
- Each test file can run independently
- Parallel execution possible with proper isolation
- Average test suite completion: 2-5 minutes

## Next Steps

1. **Add Integration Tests**: Test with real external chain interactions
2. **Stress Testing**: Test with high transaction volumes
3. **Fuzzing**: Random input testing for edge cases
4. **Gas Optimization**: Measure and optimize transaction costs
5. **Upgrade Tests**: Test program upgrade scenarios

## Resources

- [Anchor Testing](https://www.anchor-lang.com/docs/testing)
- [Solana Web3.js](https://solana-labs.github.io/solana-web3.js/)
- [Chai Assertions](https://www.chaijs.com/api/bdd/)
- [Mocha Documentation](https://mochajs.org/)

## Support

For test-related issues:
1. Check test logs for detailed error messages
2. Review account states before and after operations
3. Verify all prerequisites are met
4. Consult the main README.md and ARCHITECTURE.md


