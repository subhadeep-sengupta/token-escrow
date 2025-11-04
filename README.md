# Solana Escrow - Safe way to swap between two tokens, with the speed of Solana

## Overview

In the Escrow two parties - a **Maker** and a **Taker**  - come together for a trustless swap of two tokens between. The **Maker** Initiated the escrow with locking offered tokens  with a desired amount of desired tokens. Then the **Taker** comes and if agrees with the offered amount of **Maker**, the swap happens or otherwise the **Maker** will be refunded and the tokens locked in the escrow will moved back to **Maker**'s token account.

### General Flow of the Escrow(with the help of an example)
1. Maker initiates the escrow IK tokens with desired amount of LF tokens.
2. Escrow creates a Vault and locks the offered tokens in it with the desired amount of tokens.
3. Taker comes and if agrees the offered amount of IK tokens, sends their LF tokens to vault.
4. Vault then sends the LF tokens to Maker and sends the IK tokens to Taker, the rent to create the escrow is refunded to Maker.
5. If no one comes to swap the IK tokens the Vault will send the IK tokens back to Maker's token account and refund the rent.


## Demo Proof
![Take Offer Completion](./docs/takeOffer.png)

![Post Swap Token Balances](./docs/tokenBalance.png)

[View the Transaction on Solana Explorer](https://explorer.solana.com/tx/291t6YjmWS8Y6AEzam9HtPoNsCyS4xA7gn8Ns2NNMSRcyRskDcFwK1jrdMJMTzUjVWdzEg5tc91vp7T4BgPMVWX4?cluster=devnet)


## Mint address
- IK Token - [Gc59RHS7UybGB9NWPKZWyGypQU761vZoEQ1AJjgRXjBP](https://explorer.solana.com/address/Gc59RHS7UybGB9NWPKZWyGypQU761vZoEQ1AJjgRXjBP?cluster=devnet)
- LF Token - [HFK6f8gcUUkQ99YG6ibvJGQY3bpKUFizNBNc1Y93QqPQ](https://explorer.solana.com/address/HFK6f8gcUUkQ99YG6ibvJGQY3bpKUFizNBNc1Y93QqPQ?cluster=devnet)

## Transation Signatures

- Make Offer - [5S5zwVHtoEXWvdy4FXYm6XVBs4bAAbDFSaFboLSR1jBUxR2NwcdBbgsy9q3s5E2XaM4TxfChcpjCBPXNLpAAaxb1](https://explorer.solana.com/tx/5S5zwVHtoEXWvdy4FXYm6XVBs4bAAbDFSaFboLSR1jBUxR2NwcdBbgsy9q3s5E2XaM4TxfChcpjCBPXNLpAAaxb1?cluster=devnet)
- Take Offer - [291t6YjmWS8Y6AEzam9HtPoNsCyS4xA7gn8Ns2NNMSRcyRskDcFwK1jrdMJMTzUjVWdzEg5tc91vp7T4BgPMVWX4](https://explorer.solana.com/tx/291t6YjmWS8Y6AEzam9HtPoNsCyS4xA7gn8Ns2NNMSRcyRskDcFwK1jrdMJMTzUjVWdzEg5tc91vp7T4BgPMVWX4?cluster=devnet)
