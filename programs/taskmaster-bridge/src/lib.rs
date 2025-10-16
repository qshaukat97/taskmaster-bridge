use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("HGmJHy7n3rC51yq7rFCy2LN1UF33Fg6gB3HREK5D3ts");

#[program]
pub mod taskmaster_bridge {
    use super::*;

    /// Initialize the bridge with admin and validator sets
    pub fn initialize(
        ctx: Context<Initialize>,
        initial_validators: Vec<Pubkey>,
        validator_threshold: u8,
        initial_admins: Vec<Pubkey>,
        admin_threshold: u8,
        fee_basis_points: u16,
    ) -> Result<()> {
        instructions::initialize::handler(
            ctx,
            initial_validators,
            validator_threshold,
            initial_admins,
            admin_threshold,
            fee_basis_points,
        )
    }

    /// Lock native tokens to bridge to external chain
    pub fn lock_tokens(
        ctx: Context<LockTokens>,
        nonce: u64,
        amount: u64,
        destination_chain_id: u64,
        recipient_address: String,
    ) -> Result<()> {
        instructions::lock_tokens::handler(
            ctx,
            nonce,
            amount,
            destination_chain_id,
            recipient_address,
        )
    }

    /// Unlock native tokens from external chain (initiated by validator)
    pub fn unlock_tokens(
        ctx: Context<UnlockTokens>,
        nonce: u64,
        amount: u64,
        source_chain_id: u64,
        external_tx_hash: String,
        recipient: Pubkey,
    ) -> Result<()> {
        instructions::unlock_tokens::handler(
            ctx,
            nonce,
            amount,
            source_chain_id,
            external_tx_hash,
            recipient,
        )
    }

    /// Mint wrapped tokens from external chain (initiated by validator)
    pub fn mint_wrapped(
        ctx: Context<MintWrapped>,
        nonce: u64,
        amount: u64,
        source_chain_id: u64,
        external_tx_hash: String,
        recipient: Pubkey,
    ) -> Result<()> {
        instructions::mint_wrapped::handler(
            ctx,
            nonce,
            amount,
            source_chain_id,
            external_tx_hash,
            recipient,
        )
    }

    /// Burn wrapped tokens to bridge back to external chain
    pub fn burn_wrapped(
        ctx: Context<BurnWrapped>,
        nonce: u64,
        amount: u64,
        destination_chain_id: u64,
        recipient_address: String,
    ) -> Result<()> {
        instructions::burn_wrapped::handler(
            ctx,
            nonce,
            amount,
            destination_chain_id,
            recipient_address,
        )
    }

    /// Validator signs a pending transaction
    pub fn verify_transaction(ctx: Context<VerifyTransaction>, tx_nonce: u64) -> Result<()> {
        instructions::verify_transaction::handler(ctx, tx_nonce)
    }

    /// Execute a verified unlock transaction
    pub fn execute_unlock(ctx: Context<ExecuteUnlock>, tx_nonce: u64) -> Result<()> {
        instructions::verify_transaction::execute_unlock_handler(ctx, tx_nonce)
    }

    /// Execute a verified mint wrapped transaction
    pub fn execute_mint_wrapped(ctx: Context<ExecuteMintWrapped>, tx_nonce: u64) -> Result<()> {
        instructions::verify_transaction::execute_mint_wrapped_handler(ctx, tx_nonce)
    }

    /// Register a native token pair (lock/unlock)
    pub fn register_native_token_pair(
        ctx: Context<RegisterNativeTokenPair>,
        external_chain_id: u64,
        external_token_address: String,
    ) -> Result<()> {
        instructions::register_token_pair::register_native_token_pair_handler(
            ctx,
            external_chain_id,
            external_token_address,
        )
    }

    /// Register a wrapped token pair (mint/burn)
    pub fn register_wrapped_token_pair(
        ctx: Context<RegisterWrappedTokenPair>,
        external_chain_id: u64,
        external_token_address: String,
        decimals: u8,
    ) -> Result<()> {
        instructions::register_token_pair::register_wrapped_token_pair_handler(
            ctx,
            external_chain_id,
            external_token_address,
            decimals,
        )
    }

    /// Toggle token pair active status
    pub fn toggle_token_pair(ctx: Context<ToggleTokenPair>) -> Result<()> {
        instructions::register_token_pair::toggle_token_pair_handler(ctx)
    }

    /// Pause the bridge (emergency stop)
    pub fn pause_bridge(ctx: Context<PauseBridge>) -> Result<()> {
        instructions::pause::pause_handler(ctx)
    }

    /// Unpause the bridge
    pub fn unpause_bridge(ctx: Context<UnpauseBridge>) -> Result<()> {
        instructions::pause::unpause_handler(ctx)
    }

    /// Add a new validator
    pub fn add_validator(ctx: Context<AddValidator>, new_validator: Pubkey) -> Result<()> {
        instructions::update_validators::add_validator_handler(ctx, new_validator)
    }

    /// Remove a validator
    pub fn remove_validator(
        ctx: Context<RemoveValidator>,
        validator_to_remove: Pubkey,
    ) -> Result<()> {
        instructions::update_validators::remove_validator_handler(ctx, validator_to_remove)
    }

    /// Update validator threshold
    pub fn update_validator_threshold(
        ctx: Context<UpdateValidatorThreshold>,
        new_threshold: u8,
    ) -> Result<()> {
        instructions::update_validators::update_validator_threshold_handler(ctx, new_threshold)
    }

    /// Add a new admin
    pub fn add_admin(ctx: Context<AddAdmin>, new_admin: Pubkey) -> Result<()> {
        instructions::update_validators::add_admin_handler(ctx, new_admin)
    }

    /// Remove an admin
    pub fn remove_admin(ctx: Context<RemoveAdmin>, admin_to_remove: Pubkey) -> Result<()> {
        instructions::update_validators::remove_admin_handler(ctx, admin_to_remove)
    }

    /// Update bridge fee parameters
    pub fn update_fee(
        ctx: Context<UpdateFee>,
        new_fee_basis_points: Option<u16>,
        new_min_fee_lamports: Option<u64>,
    ) -> Result<()> {
        instructions::update_fee::update_fee_handler(
            ctx,
            new_fee_basis_points,
            new_min_fee_lamports,
        )
    }

    /// Update fee collector address
    pub fn update_fee_collector(ctx: Context<UpdateFeeCollector>) -> Result<()> {
        instructions::update_fee::update_fee_collector_handler(ctx)
    }
}
