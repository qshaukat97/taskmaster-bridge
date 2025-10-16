use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};
use crate::constants::*;
use crate::errors::BridgeError;
use crate::state::*;

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct UnlockTokens<'info> {
    #[account(
        mut,
        seeds = [BRIDGE_SEED],
        bump = bridge.bump,
        constraint = bridge.is_operational() @ BridgeError::BridgePaused
    )]
    pub bridge: Account<'info, Bridge>,

    #[account(
        seeds = [VALIDATOR_SET_SEED, bridge.key().as_ref()],
        bump = validator_set.bump
    )]
    pub validator_set: Account<'info, ValidatorSet>,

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
        payer = relayer,
        space = BridgeTransaction::LEN,
        seeds = [BRIDGE_TRANSACTION_SEED, bridge.key().as_ref(), &nonce.to_le_bytes()],
        bump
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

    /// Relayer initiating the unlock (must be a validator)
    #[account(
        mut,
        constraint = validator_set.is_validator(&relayer.key()) @ BridgeError::Unauthorized
    )]
    pub relayer: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<UnlockTokens>,
    nonce: u64,
    amount: u64,
    source_chain_id: u64,
    external_tx_hash: String,
    recipient: Pubkey,
) -> Result<()> {
    // Validate inputs
    require!(amount > 0, BridgeError::InvalidAmount);
    require!(
        source_chain_id == CHAIN_ID_ETHEREUM 
        || source_chain_id == CHAIN_ID_BSC 
        || source_chain_id == CHAIN_ID_ARBITRUM,
        BridgeError::InvalidChainId
    );
    require!(
        !external_tx_hash.is_empty(),
        BridgeError::InvalidExternalAddress
    );
    require!(
        nonce == ctx.accounts.bridge.nonce,
        BridgeError::InvalidNonce
    );
    require!(
        ctx.accounts.vault.amount >= amount,
        BridgeError::InsufficientBalance
    );
    require!(
        ctx.accounts.recipient_token_account.owner == recipient,
        BridgeError::Unauthorized
    );

    // Create bridge transaction record (pending verification)
    let bridge_tx = &mut ctx.accounts.bridge_transaction;
    bridge_tx.bridge = ctx.accounts.bridge.key();
    bridge_tx.nonce = nonce;
    bridge_tx.direction = TransactionDirection::Unlock;
    bridge_tx.status = TransactionStatus::Pending;
    bridge_tx.source_chain_id = source_chain_id;
    bridge_tx.destination_chain_id = 0; // 0 represents Solana
    bridge_tx.token_mint = ctx.accounts.token_pair.solana_token_mint;
    bridge_tx.amount = amount;
    bridge_tx.fee = 0;
    bridge_tx.sender = Pubkey::default(); // External sender
    bridge_tx.recipient = recipient.to_string();
    bridge_tx.external_tx_hash = external_tx_hash.clone();
    bridge_tx.signers = vec![ctx.accounts.relayer.key()];
    bridge_tx.timestamp = Clock::get()?.unix_timestamp;
    bridge_tx.bump = ctx.bumps.bridge_transaction;

    // Increment nonce
    ctx.accounts.bridge.nonce = ctx.accounts.bridge.nonce.checked_add(1).ok_or(BridgeError::ArithmeticOverflow)?;

    msg!("Unlock transaction initiated");
    msg!("Amount: {}, Source Chain: {}", amount, source_chain_id);
    msg!("External TX Hash: {}", external_tx_hash);
    msg!("Awaiting validator signatures (1/{})", ctx.accounts.validator_set.threshold);

    Ok(())
}


