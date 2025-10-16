use anchor_lang::prelude::*;
use crate::constants::EXTERNAL_ADDRESS_SIZE;

/// Direction of the bridge transaction
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum TransactionDirection {
    /// Locking tokens on Solana to send to external chain
    Lock,
    /// Unlocking tokens on Solana from external chain
    Unlock,
    /// Minting wrapped tokens on Solana
    MintWrapped,
    /// Burning wrapped tokens on Solana
    BurnWrapped,
}

/// Transaction status
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum TransactionStatus {
    /// Transaction initiated, awaiting validator signatures
    Pending,
    /// Transaction verified by validators
    Verified,
    /// Transaction executed successfully
    Executed,
    /// Transaction failed
    Failed,
}

/// Bridge transaction record
#[account]
pub struct BridgeTransaction {
    /// The bridge this transaction belongs to
    pub bridge: Pubkey,
    
    /// Unique transaction nonce
    pub nonce: u64,
    
    /// Transaction direction
    pub direction: TransactionDirection,
    
    /// Transaction status
    pub status: TransactionStatus,
    
    /// Source chain ID
    pub source_chain_id: u64,
    
    /// Destination chain ID
    pub destination_chain_id: u64,
    
    /// Token mint involved in the transaction
    pub token_mint: Pubkey,
    
    /// Amount being bridged
    pub amount: u64,
    
    /// Fee charged for this transaction
    pub fee: u64,
    
    /// Sender address on Solana
    pub sender: Pubkey,
    
    /// Recipient address (Solana or external depending on direction)
    pub recipient: String,
    
    /// External transaction hash (for unlock/mint operations)
    pub external_tx_hash: String,
    
    /// Validators who signed this transaction
    pub signers: Vec<Pubkey>,
    
    /// Timestamp when transaction was created
    pub timestamp: i64,
    
    /// Bump seed for PDA
    pub bump: u8,
}

impl BridgeTransaction {
    pub const MAX_SIGNERS: usize = 10;
    
    pub const LEN: usize = 8 + // discriminator
        32 + // bridge
        8 +  // nonce
        1 +  // direction (enum)
        1 +  // status (enum)
        8 +  // source_chain_id
        8 +  // destination_chain_id
        32 + // token_mint
        8 +  // amount
        8 +  // fee
        32 + // sender
        4 + EXTERNAL_ADDRESS_SIZE + // recipient (String)
        4 + 66 + // external_tx_hash (String, max 66 chars for eth tx hash)
        4 + (32 * Self::MAX_SIGNERS) + // signers vec
        8 +  // timestamp
        1;   // bump

    /// Add a validator signature
    pub fn add_signer(&mut self, signer: Pubkey) -> Result<()> {
        require!(
            !self.signers.contains(&signer),
            crate::errors::BridgeError::DuplicateSignature
        );
        self.signers.push(signer);
        Ok(())
    }

    /// Update transaction status
    pub fn update_status(&mut self, new_status: TransactionStatus) -> Result<()> {
        // Validate state transitions
        match (self.status, new_status) {
            (TransactionStatus::Pending, TransactionStatus::Verified) => {},
            (TransactionStatus::Verified, TransactionStatus::Executed) => {},
            (TransactionStatus::Pending | TransactionStatus::Verified, TransactionStatus::Failed) => {},
            _ => return Err(crate::errors::BridgeError::InvalidTransactionStatus.into()),
        }
        
        self.status = new_status;
        Ok(())
    }

    /// Check if transaction is finalized
    pub fn is_finalized(&self) -> bool {
        matches!(self.status, TransactionStatus::Executed | TransactionStatus::Failed)
    }
}


