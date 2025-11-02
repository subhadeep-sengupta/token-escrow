use anchor_lang::prelude::*;
pub mod error;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("8bBoQGGtXE1Qh4GN1QGJPtfThovXjkx7Ay1VK2dbRJPH");

#[program]
pub mod token_escrow {

    use super::*;

    pub fn make_offer(
        ctx: Context<Make>,
        seed: u64,
        token_a_offered_amount: u64,
        token_b_expected_amount: u64,
    ) -> Result<()> {
        ctx.accounts.make_offer(
            &ctx.bumps,
            seed,
            token_b_expected_amount,
            token_a_offered_amount,
        )
    }

    pub fn take_offer(ctx: Context<Take>, seed: u64) -> Result<()> {
        ctx.accounts.take_offer()
    }
    pub fn refund(ctx: Context<Refund>, seed: u64) -> Result<()> {
        ctx.accounts.refund()
    }
}
