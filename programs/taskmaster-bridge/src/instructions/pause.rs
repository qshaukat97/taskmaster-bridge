use anchor_lang::prelude::*;
use crate::constants::*;
use crate::errors::BridgeError;
use crate::state::*;

#[derive(Accounts)]
pub struct PauseBridge<'info> {
    #[account(
        mut,
        seeds = [BRIDGE_SEED],
        bump = bridge.bump,
        constraint = !bridge.is_paused @ BridgeError::BridgePaused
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

pub fn pause_handler(ctx: Context<PauseBridge>) -> Result<()> {
    ctx.accounts.bridge.is_paused = true;
    
    msg!("Bridge paused by admin: {}", ctx.accounts.admin.key());
    
    Ok(())
}

#[derive(Accounts)]
pub struct UnpauseBridge<'info> {
    #[account(
        mut,
        seeds = [BRIDGE_SEED],
        bump = bridge.bump,
        constraint = bridge.is_paused @ BridgeError::BridgeNotPaused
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

pub fn unpause_handler(ctx: Context<UnpauseBridge>) -> Result<()> {
    ctx.accounts.bridge.is_paused = false;
    
    msg!("Bridge unpaused by admin: {}", ctx.accounts.admin.key());
    
    Ok(())
}


