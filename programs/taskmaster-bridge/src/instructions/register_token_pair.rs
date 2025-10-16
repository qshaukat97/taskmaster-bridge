use crate::constants::*;
use crate::errors::BridgeError;
use crate::state::*;
use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

/// Register a native token pair (token already exists on Solana)
#[derive(Accounts)]
#[instruction(external_chain_id: u64)]
pub struct RegisterNativeTokenPair<'info> {
    #[account(
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        seeds = [ADMIN_SET_SEED, bridge.key().as_ref()],
        bump = admin_set.bump
    )]
    pub admin_set: Account<'info, AdminSet>,

    #[account(
        init,
        payer = admin,
        space = TokenPair::LEN,
        seeds = [TOKEN_PAIR_SEED, bridge.key().as_ref(), native_mint.key().as_ref(), &external_chain_id.to_le_bytes()],
        bump
    )]
    pub token_pair: Account<'info, TokenPair>,

    /// The native token mint on Solana
    pub native_mint: Account<'info, Mint>,

    /// Vault to hold locked tokens
    #[account(
        init,
        payer = admin,
        token::mint = native_mint,
        token::authority = bridge,
        seeds = [VAULT_SEED, bridge.key().as_ref(), native_mint.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = admin_set.is_admin(&admin.key()) @ BridgeError::Unauthorized
    )]
    pub admin: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

pub fn register_native_token_pair_handler(
    ctx: Context<RegisterNativeTokenPair>,
    external_chain_id: u64,
    external_token_address: String,
) -> Result<()> {
    // Validate inputs
    require!(
        external_chain_id == CHAIN_ID_ETHEREUM
            || external_chain_id == CHAIN_ID_BSC
            || external_chain_id == CHAIN_ID_ARBITRUM,
        BridgeError::InvalidChainId
    );
    require!(
        !external_token_address.is_empty() && external_token_address.len() <= EXTERNAL_ADDRESS_SIZE,
        BridgeError::InvalidExternalAddress
    );

    // Initialize token pair
    let token_pair = &mut ctx.accounts.token_pair;
    token_pair.bridge = ctx.accounts.bridge.key();
    token_pair.solana_token_mint = ctx.accounts.native_mint.key();
    token_pair.external_chain_id = external_chain_id;
    token_pair.external_token_address = external_token_address.clone();
    token_pair.is_native = true;
    token_pair.is_active = true;
    token_pair.total_locked = 0;
    token_pair.total_wrapped = 0;
    token_pair.decimals = ctx.accounts.native_mint.decimals;
    token_pair.bump = ctx.bumps.token_pair;

    msg!("Native token pair registered");
    msg!("Solana mint: {}", ctx.accounts.native_mint.key());
    msg!("External chain ID: {}", external_chain_id);
    msg!("External address: {}", external_token_address);

    Ok(())
}

/// Register a wrapped token pair (create new mint on Solana)
#[derive(Accounts)]
#[instruction(external_chain_id: u64, external_token_address: String, decimals: u8)]
pub struct RegisterWrappedTokenPair<'info> {
    #[account(
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        seeds = [ADMIN_SET_SEED, bridge.key().as_ref()],
        bump = admin_set.bump
    )]
    pub admin_set: Account<'info, AdminSet>,

    #[account(
        init,
        payer = admin,
        space = TokenPair::LEN,
        seeds = [TOKEN_PAIR_SEED, bridge.key().as_ref(), wrapped_mint.key().as_ref(), &external_chain_id.to_le_bytes()],
        bump
    )]
    pub token_pair: Account<'info, TokenPair>,

    /// New wrapped token mint (created by bridge)
    #[account(
        init,
        payer = admin,
        mint::decimals = decimals,
        mint::authority = bridge,
        seeds = [WRAPPED_TOKEN_MINT_SEED, bridge.key().as_ref(), external_token_address.as_bytes(), &external_chain_id.to_le_bytes()],
        bump
    )]
    pub wrapped_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = admin_set.is_admin(&admin.key()) @ BridgeError::Unauthorized
    )]
    pub admin: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

pub fn register_wrapped_token_pair_handler(
    ctx: Context<RegisterWrappedTokenPair>,
    external_chain_id: u64,
    external_token_address: String,
    decimals: u8,
) -> Result<()> {
    // Validate inputs
    require!(
        external_chain_id == CHAIN_ID_ETHEREUM
            || external_chain_id == CHAIN_ID_BSC
            || external_chain_id == CHAIN_ID_ARBITRUM,
        BridgeError::InvalidChainId
    );
    require!(
        !external_token_address.is_empty() && external_token_address.len() <= EXTERNAL_ADDRESS_SIZE,
        BridgeError::InvalidExternalAddress
    );

    // Initialize token pair
    let token_pair = &mut ctx.accounts.token_pair;
    token_pair.bridge = ctx.accounts.bridge.key();
    token_pair.solana_token_mint = ctx.accounts.wrapped_mint.key();
    token_pair.external_chain_id = external_chain_id;
    token_pair.external_token_address = external_token_address.clone();
    token_pair.is_native = false;
    token_pair.is_active = true;
    token_pair.total_locked = 0;
    token_pair.total_wrapped = 0;
    token_pair.decimals = decimals;
    token_pair.bump = ctx.bumps.token_pair;

    msg!("Wrapped token pair registered");
    msg!("Wrapped mint: {}", ctx.accounts.wrapped_mint.key());
    msg!("External chain ID: {}", external_chain_id);
    msg!("External address: {}", external_token_address);

    Ok(())
}

/// Toggle token pair active status
#[derive(Accounts)]
pub struct ToggleTokenPair<'info> {
    #[account(
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        seeds = [ADMIN_SET_SEED, bridge.key().as_ref()],
        bump = admin_set.bump
    )]
    pub admin_set: Account<'info, AdminSet>,

    #[account(
        mut,
        seeds = [TOKEN_PAIR_SEED, bridge.key().as_ref(), token_pair.solana_token_mint.as_ref(), &token_pair.external_chain_id.to_le_bytes()],
        bump = token_pair.bump
    )]
    pub token_pair: Account<'info, TokenPair>,

    #[account(
        constraint = admin_set.is_admin(&admin.key()) @ BridgeError::Unauthorized
    )]
    pub admin: Signer<'info>,
}

pub fn toggle_token_pair_handler(ctx: Context<ToggleTokenPair>) -> Result<()> {
    let token_pair = &mut ctx.accounts.token_pair;
    token_pair.is_active = !token_pair.is_active;

    msg!(
        "Token pair {} {}",
        token_pair.solana_token_mint,
        if token_pair.is_active {
            "activated"
        } else {
            "deactivated"
        }
    );

    Ok(())
}
