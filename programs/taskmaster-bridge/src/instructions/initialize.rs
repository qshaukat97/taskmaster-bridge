use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token};
use crate::constants::*;
use crate::errors::BridgeError;
use crate::state::*;

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = authority,
        space = Bridge::LEN,
        seeds = [BRIDGE_SEED],
        bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        init,
        payer = authority,
        space = ValidatorSet::LEN,
        seeds = [VALIDATOR_SET_SEED, bridge.key().as_ref()],
        bump
    )]
    pub validator_set: Account<'info, ValidatorSet>,

    #[account(
        init,
        payer = authority,
        space = AdminSet::LEN,
        seeds = [ADMIN_SET_SEED, bridge.key().as_ref()],
        bump
    )]
    pub admin_set: Account<'info, AdminSet>,

    #[account(mut)]
    pub authority: Signer<'info>,

    /// Fee collector address
    /// CHECK: Can be any account to receive fees
    pub fee_collector: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub rent: Sysvar<'info, Rent>,
}

pub fn handler(
    ctx: Context<Initialize>,
    initial_validators: Vec<Pubkey>,
    validator_threshold: u8,
    initial_admins: Vec<Pubkey>,
    admin_threshold: u8,
    fee_basis_points: u16,
) -> Result<()> {
    // Validate inputs
    require!(
        !initial_validators.is_empty() && initial_validators.len() <= MAX_VALIDATORS,
        BridgeError::InvalidValidatorThreshold
    );
    require!(
        validator_threshold > 0 && validator_threshold as usize <= initial_validators.len(),
        BridgeError::InvalidValidatorThreshold
    );
    require!(
        !initial_admins.is_empty() && initial_admins.len() <= MAX_ADMINS,
        BridgeError::InvalidAdminThreshold
    );
    require!(
        admin_threshold > 0 && admin_threshold as usize <= initial_admins.len(),
        BridgeError::InvalidAdminThreshold
    );
    require!(
        fee_basis_points <= MAX_FEE_BASIS_POINTS,
        BridgeError::FeeExceedsMaximum
    );

    // Initialize bridge
    let bridge = &mut ctx.accounts.bridge;
    bridge.authority = ctx.accounts.authority.key();
    bridge.admin_set = ctx.accounts.admin_set.key();
    bridge.validator_set = ctx.accounts.validator_set.key();
    bridge.fee_basis_points = fee_basis_points;
    bridge.min_fee_lamports = MIN_FEE_LAMPORTS;
    bridge.fee_collector = ctx.accounts.fee_collector.key();
    bridge.is_paused = false;
    bridge.nonce = 0;
    bridge.total_transactions = 0;
    bridge.total_value_locked = 0;
    bridge.bump = ctx.bumps.bridge;

    // Initialize validator set
    let validator_set = &mut ctx.accounts.validator_set;
    validator_set.bridge = bridge.key();
    validator_set.validators = initial_validators;
    validator_set.threshold = validator_threshold;
    validator_set.bump = ctx.bumps.validator_set;

    // Initialize admin set
    let admin_set = &mut ctx.accounts.admin_set;
    admin_set.bridge = bridge.key();
    admin_set.admins = initial_admins;
    admin_set.threshold = admin_threshold;
    admin_set.bump = ctx.bumps.admin_set;

    msg!("Bridge initialized successfully");
    msg!("Validators: {}, Threshold: {}", validator_set.validators.len(), validator_threshold);
    msg!("Admins: {}, Threshold: {}", admin_set.admins.len(), admin_threshold);

    Ok(())
}


