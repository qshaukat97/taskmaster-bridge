/// Bridge configuration constants

/// Maximum number of validators in the validator set
pub const MAX_VALIDATORS: usize = 10;

/// Default validator threshold (3 out of 5)
pub const DEFAULT_VALIDATOR_THRESHOLD: u8 = 3;

/// Maximum number of admins in the admin set
pub const MAX_ADMINS: usize = 10;

/// Default admin threshold (3 out of 5)
pub const DEFAULT_ADMIN_THRESHOLD: u8 = 3;

/// Bridge fee in basis points (0.1% = 10 basis points)
pub const DEFAULT_FEE_BASIS_POINTS: u16 = 10;

/// Maximum fee that can be set (5% = 500 basis points)
pub const MAX_FEE_BASIS_POINTS: u16 = 500;

/// Basis points denominator (10000 = 100%)
pub const BASIS_POINTS_DENOMINATOR: u64 = 10000;

/// Minimum bridge fee in lamports (0.001 SOL)
pub const MIN_FEE_LAMPORTS: u64 = 1_000_000;

/// Chain IDs for supported networks
pub const CHAIN_ID_ETHEREUM: u64 = 1;
pub const CHAIN_ID_BSC: u64 = 56;
pub const CHAIN_ID_ARBITRUM: u64 = 42161;

/// Seeds for PDAs
pub const BRIDGE_SEED: &[u8] = b"bridge";
pub const VALIDATOR_SET_SEED: &[u8] = b"validator_set";
pub const TOKEN_PAIR_SEED: &[u8] = b"token_pair";
pub const BRIDGE_TRANSACTION_SEED: &[u8] = b"bridge_tx";
pub const ADMIN_SET_SEED: &[u8] = b"admin_set";
pub const WRAPPED_TOKEN_MINT_SEED: &[u8] = b"wrapped_mint";
pub const VAULT_SEED: &[u8] = b"vault";

/// Maximum size for external addresses (Ethereum addresses)
pub const EXTERNAL_ADDRESS_SIZE: usize = 42; // "0x" + 40 hex characters

/// Transaction status
pub const TX_STATUS_PENDING: u8 = 0;
pub const TX_STATUS_VERIFIED: u8 = 1;
pub const TX_STATUS_EXECUTED: u8 = 2;
pub const TX_STATUS_FAILED: u8 = 3;

