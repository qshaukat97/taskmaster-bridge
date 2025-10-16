use anchor_lang::prelude::*;
use crate::constants::MAX_ADMINS;

/// Admin set for multi-signature governance
#[account]
pub struct AdminSet {
    /// The bridge this admin set belongs to
    pub bridge: Pubkey,
    
    /// List of admin public keys
    pub admins: Vec<Pubkey>,
    
    /// Number of admin signatures required for privileged operations
    pub threshold: u8,
    
    /// Bump seed for PDA
    pub bump: u8,
}

impl AdminSet {
    pub const LEN: usize = 8 + // discriminator
        32 + // bridge
        4 + (32 * MAX_ADMINS) + // admins vec
        1 + // threshold
        1;  // bump

    /// Check if an address is an admin
    pub fn is_admin(&self, address: &Pubkey) -> bool {
        self.admins.contains(address)
    }

    /// Add a new admin
    pub fn add_admin(&mut self, admin: Pubkey) -> Result<()> {
        require!(
            !self.is_admin(&admin),
            crate::errors::BridgeError::AdminAlreadyExists
        );
        require!(
            self.admins.len() < MAX_ADMINS,
            crate::errors::BridgeError::MaxAdminsReached
        );
        self.admins.push(admin);
        Ok(())
    }

    /// Remove an admin
    pub fn remove_admin(&mut self, admin: &Pubkey) -> Result<()> {
        require!(
            self.admins.len() > 1,
            crate::errors::BridgeError::CannotRemoveLastAdmin
        );
        
        let position = self.admins
            .iter()
            .position(|a| a == admin)
            .ok_or(crate::errors::BridgeError::AdminNotFound)?;
        
        self.admins.remove(position);
        
        // Adjust threshold if necessary
        if self.threshold as usize > self.admins.len() {
            self.threshold = self.admins.len() as u8;
        }
        
        Ok(())
    }

    /// Verify that admin action has sufficient signatures
    pub fn verify_admin_action(&self, signers: &[Pubkey]) -> Result<()> {
        // Check for duplicates
        for i in 0..signers.len() {
            for j in (i + 1)..signers.len() {
                require!(
                    signers[i] != signers[j],
                    crate::errors::BridgeError::DuplicateSignature
                );
            }
        }

        // Count valid admin signatures
        let valid_signatures = signers
            .iter()
            .filter(|signer| self.is_admin(signer))
            .count();

        require!(
            valid_signatures >= self.threshold as usize,
            crate::errors::BridgeError::InsufficientSignatures
        );

        Ok(())
    }
}


