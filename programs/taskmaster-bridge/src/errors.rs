use anchor_lang::prelude::*;

#[error_code]
pub enum BridgeError {
    #[msg("Bridge is currently paused")]
    BridgePaused,

    #[msg("Bridge is not paused")]
    BridgeNotPaused,

    #[msg("Unauthorized: caller is not an admin")]
    Unauthorized,

    #[msg("Invalid validator threshold")]
    InvalidValidatorThreshold,

    #[msg("Invalid admin threshold")]
    InvalidAdminThreshold,

    #[msg("Validator already exists in the set")]
    ValidatorAlreadyExists,

    #[msg("Validator not found in the set")]
    ValidatorNotFound,

    #[msg("Admin already exists in the set")]
    AdminAlreadyExists,

    #[msg("Admin not found in the set")]
    AdminNotFound,

    #[msg("Maximum number of validators reached")]
    MaxValidatorsReached,

    #[msg("Maximum number of admins reached")]
    MaxAdminsReached,

    #[msg("Insufficient validator signatures")]
    InsufficientSignatures,

    #[msg("Duplicate validator signature")]
    DuplicateSignature,

    #[msg("Invalid validator signature")]
    InvalidSignature,

    #[msg("Token pair not registered")]
    TokenPairNotRegistered,

    #[msg("Token pair already registered")]
    TokenPairAlreadyRegistered,

    #[msg("Invalid chain ID")]
    InvalidChainId,

    #[msg("Invalid amount: must be greater than zero")]
    InvalidAmount,

    #[msg("Fee exceeds maximum allowed")]
    FeeExceedsMaximum,

    #[msg("Transaction already processed (replay protection)")]
    TransactionAlreadyProcessed,

    #[msg("Invalid transaction nonce")]
    InvalidNonce,

    #[msg("Transaction not found")]
    TransactionNotFound,

    #[msg("Transaction already executed")]
    TransactionAlreadyExecuted,

    #[msg("Invalid transaction status")]
    InvalidTransactionStatus,

    #[msg("Arithmetic overflow")]
    ArithmeticOverflow,

    #[msg("Arithmetic underflow")]
    ArithmeticUnderflow,

    #[msg("Invalid external address format")]
    InvalidExternalAddress,

    #[msg("Token not whitelisted")]
    TokenNotWhitelisted,

    #[msg("Cannot remove last validator")]
    CannotRemoveLastValidator,

    #[msg("Cannot remove last admin")]
    CannotRemoveLastAdmin,

    #[msg("Invalid token mint")]
    InvalidTokenMint,

    #[msg("Insufficient balance")]
    InsufficientBalance,
}


