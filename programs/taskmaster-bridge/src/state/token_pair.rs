use anchor_lang::prelude::*;
use crate::constants::EXTERNAL_ADDRESS_SIZE;

/// Token pair mapping between Solana and external chains
#[account]
pub struct TokenPair {
    /// The bridge this token pair belongs to
    pub bridge: Pubkey,
    
    /// Token mint on Solana (native or wrapped)
    pub solana_token_mint: Pubkey,
    
    /// External chain ID (Ethereum=1, BSC=56, Arbitrum=42161)
    pub external_chain_id: u64,
    
    /// External token address (e.g., Ethereum contract address)
    pub external_token_address: String,
    
    /// Whether this is a native token (true) or wrapped token (false)
    pub is_native: bool,
    
    /// Whether this token pair is active
    pub is_active: bool,
    
    /// Total amount locked on Solana
    pub total_locked: u64,
    
    /// Total amount of wrapped tokens minted
    pub total_wrapped: u64,
    
    /// Token decimals on Solana
    pub decimals: u8,
    
    /// Bump seed for PDA
    pub bump: u8,
}

impl TokenPair {
    pub const LEN: usize = 8 + // discriminator
        32 + // bridge
        32 + // solana_token_mint
        8 +  // external_chain_id
        4 + EXTERNAL_ADDRESS_SIZE + // external_token_address (String)
        1 +  // is_native
        1 +  // is_active
        8 +  // total_locked
        8 +  // total_wrapped
        1 +  // decimals
        1;   // bump

    /// Check if token pair is operational
    pub fn is_operational(&self) -> bool {
        self.is_active
    }

    /// Increase locked amount
    pub fn increase_locked(&mut self, amount: u64) -> Result<()> {
        self.total_locked = self.total_locked
            .checked_add(amount)
            .ok_or(crate::errors::BridgeError::ArithmeticOverflow)?;
        Ok(())
    }

    /// Decrease locked amount
    pub fn decrease_locked(&mut self, amount: u64) -> Result<()> {
        self.total_locked = self.total_locked
            .checked_sub(amount)
            .ok_or(crate::errors::BridgeError::ArithmeticUnderflow)?;
        Ok(())
    }

    /// Increase wrapped amount
    pub fn increase_wrapped(&mut self, amount: u64) -> Result<()> {
        self.total_wrapped = self.total_wrapped
            .checked_add(amount)
            .ok_or(crate::errors::BridgeError::ArithmeticOverflow)?;
        Ok(())
    }

    /// Decrease wrapped amount
    pub fn decrease_wrapped(&mut self, amount: u64) -> Result<()> {
        self.total_wrapped = self.total_wrapped
            .checked_sub(amount)
            .ok_or(crate::errors::BridgeError::ArithmeticUnderflow)?;
        Ok(())
    }
}


