use anchor_lang::prelude::*;
use crate::constants::*;
use crate::errors::BridgeError;
use crate::state::*;

#[derive(Accounts)]
pub struct UpdateFee<'info> {
    #[account(
        mut,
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
        constraint = admin_set.is_admin(&admin.key()) @ BridgeError::Unauthorized
    )]
    pub admin: Signer<'info>,
}

pub fn update_fee_handler(
    ctx: Context<UpdateFee>,
    new_fee_basis_points: Option<u16>,
    new_min_fee_lamports: Option<u64>,
) -> Result<()> {
    let bridge = &mut ctx.accounts.bridge;

    if let Some(fee_bp) = new_fee_basis_points {
        require!(
            fee_bp <= MAX_FEE_BASIS_POINTS,
            BridgeError::FeeExceedsMaximum
        );
        bridge.fee_basis_points = fee_bp;
        msg!("Fee basis points updated to: {}", fee_bp);
    }

    if let Some(min_fee) = new_min_fee_lamports {
        bridge.min_fee_lamports = min_fee;
        msg!("Minimum fee updated to: {} lamports", min_fee);
    }

    Ok(())
}

#[derive(Accounts)]
pub struct UpdateFeeCollector<'info> {
    #[account(
        mut,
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
        constraint = admin_set.is_admin(&admin.key()) @ BridgeError::Unauthorized
    )]
    pub admin: Signer<'info>,

    /// New fee collector
    /// CHECK: Can be any account
    pub new_fee_collector: UncheckedAccount<'info>,
}

pub fn update_fee_collector_handler(ctx: Context<UpdateFeeCollector>) -> Result<()> {
    let bridge = &mut ctx.accounts.bridge;
    bridge.fee_collector = ctx.accounts.new_fee_collector.key();
    
    msg!("Fee collector updated to: {}", ctx.accounts.new_fee_collector.key());
    
    Ok(())
}


