use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};
use crate::constants::*;
use crate::errors::BridgeError;
use crate::state::*;

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct LockTokens<'info> {
    #[account(
        mut,
        seeds = [BRIDGE_SEED],
        bump = bridge.bump,
        constraint = bridge.is_operational() @ BridgeError::BridgePaused
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        mut,
        seeds = [TOKEN_PAIR_SEED, bridge.key().as_ref(), token_pair.solana_token_mint.as_ref(), &token_pair.external_chain_id.to_le_bytes()],
        bump = token_pair.bump,
        constraint = token_pair.is_operational() @ BridgeError::TokenNotWhitelisted,
        constraint = token_pair.is_native @ BridgeError::InvalidTokenMint
    )]
    pub token_pair: Account<'info, TokenPair>,

    #[account(
        init,
        payer = user,
        space = BridgeTransaction::LEN,
        seeds = [BRIDGE_TRANSACTION_SEED, bridge.key().as_ref(), &nonce.to_le_bytes()],
        bump
    )]
    pub bridge_transaction: Account<'info, BridgeTransaction>,

    /// User's token account
    #[account(
        mut,
        constraint = user_token_account.mint == token_pair.solana_token_mint @ BridgeError::InvalidTokenMint,
        constraint = user_token_account.owner == user.key() @ BridgeError::Unauthorized
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    /// Bridge vault to hold locked tokens
    #[account(
        mut,
        seeds = [VAULT_SEED, bridge.key().as_ref(), token_pair.solana_token_mint.as_ref()],
        bump,
        constraint = vault.mint == token_pair.solana_token_mint @ BridgeError::InvalidTokenMint
    )]
    pub vault: Account<'info, TokenAccount>,

    /// Fee collector token account
    #[account(
        mut,
        constraint = fee_collector_token_account.mint == token_pair.solana_token_mint @ BridgeError::InvalidTokenMint,
        constraint = fee_collector_token_account.owner == bridge.fee_collector @ BridgeError::Unauthorized
    )]
    pub fee_collector_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<LockTokens>,
    nonce: u64,
    amount: u64,
    destination_chain_id: u64,
    recipient_address: String,
) -> Result<()> {
    // Validate inputs
    require!(amount > 0, BridgeError::InvalidAmount);
    require!(
        destination_chain_id == CHAIN_ID_ETHEREUM 
        || destination_chain_id == CHAIN_ID_BSC 
        || destination_chain_id == CHAIN_ID_ARBITRUM,
        BridgeError::InvalidChainId
    );
    require!(
        !recipient_address.is_empty() && recipient_address.len() <= EXTERNAL_ADDRESS_SIZE,
        BridgeError::InvalidExternalAddress
    );
    require!(
        nonce == ctx.accounts.bridge.nonce,
        BridgeError::InvalidNonce
    );

    // Calculate fee
    let fee = calculate_fee(
        amount,
        ctx.accounts.bridge.fee_basis_points,
        ctx.accounts.bridge.min_fee_lamports,
    )?;
    let amount_after_fee = amount.checked_sub(fee).ok_or(BridgeError::ArithmeticUnderflow)?;

    // Transfer tokens from user to vault
    let transfer_ctx = CpiContext::new(
        ctx.accounts.token_program.to_account_info(),
        Transfer {
            from: ctx.accounts.user_token_account.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
            authority: ctx.accounts.user.to_account_info(),
        },
    );
    token::transfer(transfer_ctx, amount_after_fee)?;

    // Transfer fee to fee collector
    if fee > 0 {
        let fee_transfer_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.user_token_account.to_account_info(),
                to: ctx.accounts.fee_collector_token_account.to_account_info(),
                authority: ctx.accounts.user.to_account_info(),
            },
        );
        token::transfer(fee_transfer_ctx, fee)?;
    }

    // Update token pair
    ctx.accounts.token_pair.increase_locked(amount_after_fee)?;

    // Update bridge state
    let bridge = &mut ctx.accounts.bridge;
    bridge.nonce = bridge.nonce.checked_add(1).ok_or(BridgeError::ArithmeticOverflow)?;
    bridge.total_transactions = bridge.total_transactions.checked_add(1).ok_or(BridgeError::ArithmeticOverflow)?;
    bridge.total_value_locked = bridge.total_value_locked.checked_add(amount_after_fee).ok_or(BridgeError::ArithmeticOverflow)?;

    // Create bridge transaction record
    let bridge_tx = &mut ctx.accounts.bridge_transaction;
    bridge_tx.bridge = bridge.key();
    bridge_tx.nonce = nonce;
    bridge_tx.direction = TransactionDirection::Lock;
    bridge_tx.status = TransactionStatus::Executed; // Lock is immediately executed
    bridge_tx.source_chain_id = 0; // 0 represents Solana
    bridge_tx.destination_chain_id = destination_chain_id;
    bridge_tx.token_mint = ctx.accounts.token_pair.solana_token_mint;
    bridge_tx.amount = amount_after_fee;
    bridge_tx.fee = fee;
    bridge_tx.sender = ctx.accounts.user.key();
    bridge_tx.recipient = recipient_address.clone();
    bridge_tx.external_tx_hash = String::new(); // Will be filled by relayer
    bridge_tx.signers = Vec::new();
    bridge_tx.timestamp = Clock::get()?.unix_timestamp;
    bridge_tx.bump = ctx.bumps.bridge_transaction;

    msg!("Tokens locked successfully");
    msg!("Amount: {}, Fee: {}, Destination Chain: {}", amount_after_fee, fee, destination_chain_id);
    msg!("Recipient: {}", recipient_address);

    Ok(())
}

fn calculate_fee(amount: u64, fee_basis_points: u16, min_fee: u64) -> Result<u64> {
    let percentage_fee = (amount as u128)
        .checked_mul(fee_basis_points as u128)
        .ok_or(BridgeError::ArithmeticOverflow)?
        .checked_div(BASIS_POINTS_DENOMINATOR as u128)
        .ok_or(BridgeError::ArithmeticOverflow)? as u64;

    Ok(std::cmp::max(percentage_fee, min_fee))
}


