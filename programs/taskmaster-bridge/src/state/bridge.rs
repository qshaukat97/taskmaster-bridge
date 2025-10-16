use anchor_lang::prelude::*;

/// Main bridge configuration account
#[account]
pub struct Bridge {
    /// Authority that initialized the bridge
    pub authority: Pubkey,
    
    /// Admin set account (multi-sig)
    pub admin_set: Pubkey,
    
    /// Validator set account
    pub validator_set: Pubkey,
    
    /// Fee in basis points (e.g., 10 = 0.1%)
    pub fee_basis_points: u16,
    
    /// Minimum fee in lamports
    pub min_fee_lamports: u64,
    
    /// Fee collector address
    pub fee_collector: Pubkey,
    
    /// Whether the bridge is paused
    pub is_paused: bool,
    
    /// Global transaction nonce (increments with each transaction)
    pub nonce: u64,
    
    /// Total number of transactions processed
    pub total_transactions: u64,
    
    /// Total value locked (in lamports)
    pub total_value_locked: u64,
    
    /// Bump seed for PDA
    pub bump: u8,
}

impl Bridge {
    pub const LEN: usize = 8 + // discriminator
        32 + // authority
        32 + // admin_set
        32 + // validator_set
        2 +  // fee_basis_points
        8 +  // min_fee_lamports
        32 + // fee_collector
        1 +  // is_paused
        8 +  // nonce
        8 +  // total_transactions
        8 +  // total_value_locked
        1;   // bump

    /// Increment and return the next nonce
    pub fn get_next_nonce(&mut self) -> u64 {
        let current = self.nonce;
        self.nonce = self.nonce.checked_add(1).unwrap();
        current
    }

    /// Check if the bridge is operational
    pub fn is_operational(&self) -> bool {
        !self.is_paused
    }
}


