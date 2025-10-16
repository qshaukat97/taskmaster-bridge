use anchor_lang::prelude::*;
use crate::constants::*;
use crate::errors::BridgeError;
use crate::state::*;

#[derive(Accounts)]
pub struct AddValidator<'info> {
    #[account(
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        mut,
        seeds = [VALIDATOR_SET_SEED, bridge.key().as_ref()],
        bump = validator_set.bump
    )]
    pub validator_set: Account<'info, ValidatorSet>,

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

pub fn add_validator_handler(ctx: Context<AddValidator>, new_validator: Pubkey) -> Result<()> {
    ctx.accounts.validator_set.add_validator(new_validator)?;
    
    msg!("Validator added: {}", new_validator);
    msg!("Total validators: {}", ctx.accounts.validator_set.validators.len());
    
    Ok(())
}

#[derive(Accounts)]
pub struct RemoveValidator<'info> {
    #[account(
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        mut,
        seeds = [VALIDATOR_SET_SEED, bridge.key().as_ref()],
        bump = validator_set.bump
    )]
    pub validator_set: Account<'info, ValidatorSet>,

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

pub fn remove_validator_handler(ctx: Context<RemoveValidator>, validator_to_remove: Pubkey) -> Result<()> {
    ctx.accounts.validator_set.remove_validator(&validator_to_remove)?;
    
    msg!("Validator removed: {}", validator_to_remove);
    msg!("Total validators: {}", ctx.accounts.validator_set.validators.len());
    
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateValidatorThreshold<'info> {
    #[account(
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        mut,
        seeds = [VALIDATOR_SET_SEED, bridge.key().as_ref()],
        bump = validator_set.bump
    )]
    pub validator_set: Account<'info, ValidatorSet>,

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

pub fn update_validator_threshold_handler(ctx: Context<UpdateValidatorThreshold>, new_threshold: u8) -> Result<()> {
    require!(
        new_threshold > 0 && new_threshold as usize <= ctx.accounts.validator_set.validators.len(),
        BridgeError::InvalidValidatorThreshold
    );
    
    ctx.accounts.validator_set.threshold = new_threshold;
    
    msg!("Validator threshold updated to: {}", new_threshold);
    
    Ok(())
}

#[derive(Accounts)]
pub struct AddAdmin<'info> {
    #[account(
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        mut,
        seeds = [ADMIN_SET_SEED, bridge.key().as_ref()],
        bump = admin_set.bump
    )]
    pub admin_set: Account<'info, AdminSet>,

    #[account(
        constraint = admin_set.is_admin(&admin.key()) @ BridgeError::Unauthorized
    )]
    pub admin: Signer<'info>,
}

pub fn add_admin_handler(ctx: Context<AddAdmin>, new_admin: Pubkey) -> Result<()> {
    ctx.accounts.admin_set.add_admin(new_admin)?;
    
    msg!("Admin added: {}", new_admin);
    msg!("Total admins: {}", ctx.accounts.admin_set.admins.len());
    
    Ok(())
}

#[derive(Accounts)]
pub struct RemoveAdmin<'info> {
    #[account(
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        mut,
        seeds = [ADMIN_SET_SEED, bridge.key().as_ref()],
        bump = admin_set.bump
    )]
    pub admin_set: Account<'info, AdminSet>,

    #[account(
        constraint = admin_set.is_admin(&admin.key()) @ BridgeError::Unauthorized
    )]
    pub admin: Signer<'info>,
}

pub fn remove_admin_handler(ctx: Context<RemoveAdmin>, admin_to_remove: Pubkey) -> Result<()> {
    ctx.accounts.admin_set.remove_admin(&admin_to_remove)?;
    
    msg!("Admin removed: {}", admin_to_remove);
    msg!("Total admins: {}", ctx.accounts.admin_set.admins.len());
    
    Ok(())
}


