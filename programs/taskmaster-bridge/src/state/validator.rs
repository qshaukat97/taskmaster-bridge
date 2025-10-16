use anchor_lang::prelude::*;
use crate::constants::MAX_VALIDATORS;

/// Validator set configuration
#[account]
pub struct ValidatorSet {
    /// The bridge this validator set belongs to
    pub bridge: Pubkey,
    
    /// List of validator public keys
    pub validators: Vec<Pubkey>,
    
    /// Number of signatures required to validate a cross-chain transaction
    pub threshold: u8,
    
    /// Bump seed for PDA
    pub bump: u8,
}

impl ValidatorSet {
    pub const LEN: usize = 8 + // discriminator
        32 + // bridge
        4 + (32 * MAX_VALIDATORS) + // validators vec
        1 + // threshold
        1;  // bump

    /// Check if an address is a validator
    pub fn is_validator(&self, address: &Pubkey) -> bool {
        self.validators.contains(address)
    }

    /// Add a new validator
    pub fn add_validator(&mut self, validator: Pubkey) -> Result<()> {
        require!(
            !self.is_validator(&validator),
            crate::errors::BridgeError::ValidatorAlreadyExists
        );
        require!(
            self.validators.len() < MAX_VALIDATORS,
            crate::errors::BridgeError::MaxValidatorsReached
        );
        self.validators.push(validator);
        Ok(())
    }

    /// Remove a validator
    pub fn remove_validator(&mut self, validator: &Pubkey) -> Result<()> {
        require!(
            self.validators.len() > 1,
            crate::errors::BridgeError::CannotRemoveLastValidator
        );
        
        let position = self.validators
            .iter()
            .position(|v| v == validator)
            .ok_or(crate::errors::BridgeError::ValidatorNotFound)?;
        
        self.validators.remove(position);
        
        // Adjust threshold if necessary
        if self.threshold as usize > self.validators.len() {
            self.threshold = self.validators.len() as u8;
        }
        
        Ok(())
    }

    /// Verify that signatures meet the threshold requirement
    pub fn verify_threshold(&self, signers: &[Pubkey]) -> Result<()> {
        // Check for duplicates
        for i in 0..signers.len() {
            for j in (i + 1)..signers.len() {
                require!(
                    signers[i] != signers[j],
                    crate::errors::BridgeError::DuplicateSignature
                );
            }
        }

        // Count valid signatures
        let valid_signatures = signers
            .iter()
            .filter(|signer| self.is_validator(signer))
            .count();

        require!(
            valid_signatures >= self.threshold as usize,
            crate::errors::BridgeError::InsufficientSignatures
        );

        Ok(())
    }
}


