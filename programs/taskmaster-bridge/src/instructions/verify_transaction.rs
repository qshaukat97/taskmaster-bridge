use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer, MintTo};
use crate::constants::*;
use crate::errors::BridgeError;
use crate::state::*;

#[derive(Accounts)]
#[instruction(tx_nonce: u64)]
pub struct VerifyTransaction<'info> {
    #[account(
        mut,
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        seeds = [VALIDATOR_SET_SEED, bridge.key().as_ref()],
        bump = validator_set.bump
    )]
    pub validator_set: Account<'info, ValidatorSet>,

    #[account(
        mut,
        seeds = [BRIDGE_TRANSACTION_SEED, bridge.key().as_ref(), &tx_nonce.to_le_bytes()],
        bump = bridge_transaction.bump,
        constraint = bridge_transaction.status == TransactionStatus::Pending @ BridgeError::InvalidTransactionStatus
    )]
    pub bridge_transaction: Account<'info, BridgeTransaction>,

    /// Validator signing the transaction
    #[account(
        constraint = validator_set.is_validator(&validator.key()) @ BridgeError::Unauthorized
    )]
    pub validator: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<VerifyTransaction>, tx_nonce: u64) -> Result<()> {
    let bridge_tx = &mut ctx.accounts.bridge_transaction;
    
    // Add validator signature
    bridge_tx.add_signer(ctx.accounts.validator.key())?;

    // Check if we have enough signatures
    let signers_count = bridge_tx.signers.len();
    let threshold = ctx.accounts.validator_set.threshold as usize;

    msg!("Signature added. Current signatures: {}/{}", signers_count, threshold);

    // If threshold is met, mark as verified
    if signers_count >= threshold {
        bridge_tx.update_status(TransactionStatus::Verified)?;
        msg!("Transaction verified successfully");
    }

    Ok(())
}

/// Execute a verified unlock transaction
#[derive(Accounts)]
#[instruction(tx_nonce: u64)]
pub struct ExecuteUnlock<'info> {
    #[account(
        mut,
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        mut,
        seeds = [TOKEN_PAIR_SEED, bridge.key().as_ref(), token_pair.solana_token_mint.as_ref(), &token_pair.external_chain_id.to_le_bytes()],
        bump = token_pair.bump
    )]
    pub token_pair: Account<'info, TokenPair>,

    #[account(
        mut,
        seeds = [BRIDGE_TRANSACTION_SEED, bridge.key().as_ref(), &tx_nonce.to_le_bytes()],
        bump = bridge_transaction.bump,
        constraint = bridge_transaction.status == TransactionStatus::Verified @ BridgeError::InvalidTransactionStatus,
        constraint = bridge_transaction.direction == TransactionDirection::Unlock @ BridgeError::InvalidTransactionStatus
    )]
    pub bridge_transaction: Account<'info, BridgeTransaction>,

    /// Bridge vault holding locked tokens
    #[account(
        mut,
        seeds = [VAULT_SEED, bridge.key().as_ref(), token_pair.solana_token_mint.as_ref()],
        bump,
        constraint = vault.mint == token_pair.solana_token_mint @ BridgeError::InvalidTokenMint
    )]
    pub vault: Account<'info, TokenAccount>,

    /// Recipient's token account
    #[account(
        mut,
        constraint = recipient_token_account.mint == token_pair.solana_token_mint @ BridgeError::InvalidTokenMint
    )]
    pub recipient_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub executor: Signer<'info>,

    pub token_program: Program<'info, Token>,
}

pub fn execute_unlock_handler(ctx: Context<ExecuteUnlock>, tx_nonce: u64) -> Result<()> {
    let bridge_tx = &mut ctx.accounts.bridge_transaction;
    let amount = bridge_tx.amount;

    // Transfer tokens from vault to recipient using PDA signer
    let bridge_key = ctx.accounts.bridge.key();
    let seeds = &[
        BRIDGE_SEED,
        &[ctx.accounts.bridge.bump],
    ];
    let signer_seeds = &[&seeds[..]];

    let transfer_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        Transfer {
            from: ctx.accounts.vault.to_account_info(),
            to: ctx.accounts.recipient_token_account.to_account_info(),
            authority: ctx.accounts.bridge.to_account_info(),
        },
        signer_seeds,
    );
    token::transfer(transfer_ctx, amount)?;

    // Update token pair
    ctx.accounts.token_pair.decrease_locked(amount)?;

    // Update bridge state
    ctx.accounts.bridge.total_transactions = ctx.accounts.bridge.total_transactions
        .checked_add(1)
        .ok_or(BridgeError::ArithmeticOverflow)?;
    ctx.accounts.bridge.total_value_locked = ctx.accounts.bridge.total_value_locked
        .checked_sub(amount)
        .ok_or(BridgeError::ArithmeticUnderflow)?;

    // Update transaction status
    bridge_tx.update_status(TransactionStatus::Executed)?;

    msg!("Unlock executed successfully");
    msg!("Amount: {}, Recipient: {}", amount, ctx.accounts.recipient_token_account.key());

    Ok(())
}

/// Execute a verified mint wrapped transaction
#[derive(Accounts)]
#[instruction(tx_nonce: u64)]
pub struct ExecuteMintWrapped<'info> {
    #[account(
        mut,
        seeds = [BRIDGE_SEED],
        bump = bridge.bump
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        mut,
        seeds = [TOKEN_PAIR_SEED, bridge.key().as_ref(), token_pair.solana_token_mint.as_ref(), &token_pair.external_chain_id.to_le_bytes()],
        bump = token_pair.bump
    )]
    pub token_pair: Account<'info, TokenPair>,

    #[account(
        mut,
        seeds = [BRIDGE_TRANSACTION_SEED, bridge.key().as_ref(), &tx_nonce.to_le_bytes()],
        bump = bridge_transaction.bump,
        constraint = bridge_transaction.status == TransactionStatus::Verified @ BridgeError::InvalidTransactionStatus,
        constraint = bridge_transaction.direction == TransactionDirection::MintWrapped @ BridgeError::InvalidTransactionStatus
    )]
    pub bridge_transaction: Account<'info, BridgeTransaction>,

    /// Wrapped token mint (controlled by bridge)
    #[account(
        mut,
        seeds = [WRAPPED_TOKEN_MINT_SEED, bridge.key().as_ref(), token_pair.external_token_address.as_bytes(), &token_pair.external_chain_id.to_le_bytes()],
        bump,
        constraint = wrapped_mint.key() == token_pair.solana_token_mint @ BridgeError::InvalidTokenMint
    )]
    pub wrapped_mint: Account<'info, Mint>,

    /// Recipient's token account
    #[account(
        mut,
        constraint = recipient_token_account.mint == wrapped_mint.key() @ BridgeError::InvalidTokenMint
    )]
    pub recipient_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub executor: Signer<'info>,

    pub token_program: Program<'info, Token>,
}

pub fn execute_mint_wrapped_handler(ctx: Context<ExecuteMintWrapped>, tx_nonce: u64) -> Result<()> {
    let bridge_tx = &mut ctx.accounts.bridge_transaction;
    let amount = bridge_tx.amount;

    // Mint wrapped tokens to recipient using PDA signer
    let bridge_key = ctx.accounts.bridge.key();
    let seeds = &[
        BRIDGE_SEED,
        &[ctx.accounts.bridge.bump],
    ];
    let signer_seeds = &[&seeds[..]];

    let mint_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        MintTo {
            mint: ctx.accounts.wrapped_mint.to_account_info(),
            to: ctx.accounts.recipient_token_account.to_account_info(),
            authority: ctx.accounts.bridge.to_account_info(),
        },
        signer_seeds,
    );
    token::mint_to(mint_ctx, amount)?;

    // Update token pair
    ctx.accounts.token_pair.increase_wrapped(amount)?;

    // Update bridge state
    ctx.accounts.bridge.total_transactions = ctx.accounts.bridge.total_transactions
        .checked_add(1)
        .ok_or(BridgeError::ArithmeticOverflow)?;

    // Update transaction status
    bridge_tx.update_status(TransactionStatus::Executed)?;

    msg!("Mint wrapped executed successfully");
    msg!("Amount: {}, Recipient: {}", amount, ctx.accounts.recipient_token_account.key());

    Ok(())
}


