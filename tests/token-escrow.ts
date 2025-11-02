import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { TokenEscrow } from "../target/types/token_escrow";
import {
	ASSOCIATED_TOKEN_PROGRAM_ID,
	createMint,
	getAccount,
	getAssociatedTokenAddressSync,
	getOrCreateAssociatedTokenAccount,
	mintTo,
	TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { expect } from "chai";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";

describe("token-escrow", () => {
	const provider = anchor.AnchorProvider.env();
	anchor.setProvider(provider);

	const program = anchor.workspace.TokenEscrow as Program<TokenEscrow>;

	let mintA: anchor.web3.PublicKey;
	let mintB: anchor.web3.PublicKey;

	let makerAtaA: anchor.web3.PublicKey;
	let makerAtaB: anchor.web3.PublicKey;
	let takerAtaA: anchor.web3.PublicKey;
	let takerAtaB: anchor.web3.PublicKey;

	let escrowPda: anchor.web3.PublicKey;
	let escrowBump: number;
	let vaultPda: anchor.web3.PublicKey;

	const maker = anchor.web3.Keypair.generate();
	const taker = anchor.web3.Keypair.generate();

	const seed = new anchor.BN(1);
	const tokenAOfferedAmount = new anchor.BN(1_000_000); // 1 token A (assuming 6 decimals)
	const tokenBExpectedAmount = new anchor.BN(2_000_000);

	before(async () => {
		await provider.connection.requestAirdrop(maker.publicKey, 10 * LAMPORTS_PER_SOL);
		await provider.connection.requestAirdrop(taker.publicKey, 10 * LAMPORTS_PER_SOL);

		await new Promise((resolve) => setTimeout(resolve, 1000));

		mintA = await createMint(
			provider.connection,
			provider.wallet.payer,
			provider.wallet.publicKey,
			null,
			6,
		);
		mintB = await createMint(
			provider.connection,
			provider.wallet.payer,
			provider.wallet.publicKey,
			null,
			6,
		);

		makerAtaA = (
			await getOrCreateAssociatedTokenAccount(provider.connection, maker, mintA, maker.publicKey)
		).address

		makerAtaB = (
			await getOrCreateAssociatedTokenAccount(provider.connection, maker, mintB, maker.publicKey)
		).address

		takerAtaA = (
			await getOrCreateAssociatedTokenAccount(provider.connection, taker, mintA, taker.publicKey)
		).address

		takerAtaB = (
			await getOrCreateAssociatedTokenAccount(provider.connection, taker, mintB, taker.publicKey)
		).address

		await mintTo(provider.connection, maker, mintA, makerAtaA, provider.wallet.payer, 5_000_000);
		await mintTo(provider.connection, taker, mintB, takerAtaB, provider.wallet.payer, 5_000_000);

		[escrowPda, escrowBump] = anchor.web3.PublicKey.findProgramAddressSync(
			[Buffer.from("escrow"), maker.publicKey.toBuffer(), seed.toBuffer("le", 8)],
			program.programId
		);

		// Derive vault PDA (associated token account)
		vaultPda = anchor.utils.token.associatedAddress({
			mint: mintA,
			owner: escrowPda,
		});

	})


	describe("Make Offer", () => {
		it("Should initialize escrow and deposit token A", async () => {
			const tx = await program.methods
				.makeOffer(seed, tokenAOfferedAmount, tokenBExpectedAmount)
				.accountsStrict({
					maker: maker.publicKey,
					mintA: mintA,
					mintB: mintB,
					makerAtaA: makerAtaA,
					escrow: escrowPda,
					vault: vaultPda,
					systemProgram: anchor.web3.SystemProgram.programId,
					tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
					associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
				})
				.signers([maker])
				.rpc();

			console.log(`Make Offer tx: ${tx}`)


			const escrowAccount = await program.account.escrow.fetch(escrowPda);
			expect(escrowAccount.maker).to.eql(maker.publicKey);
			expect(escrowAccount.mintA).to.eql(mintA);
			expect(escrowAccount.mintB).to.eql(mintB);
			expect(escrowAccount.tokenBExpectedAmount.toNumber()).to.equal(
				tokenBExpectedAmount.toNumber()
			);
			expect(escrowAccount.bump).to.equal(escrowBump)

			// Verify vault has the tokens
			const vaultAccount = await getAccount(provider.connection, vaultPda);
			expect(vaultAccount.amount.toString()).to.equal(tokenAOfferedAmount.toString());
		})

	})

	describe("Take Offer", () => {
		it("Should complete the swap: taker sends token B, receives token A", async () => {
			// Verify initial balances
			const takerAtaABefore = await getAccount(provider.connection, takerAtaA);
			const makerAtaBBefore = await getAccount(provider.connection, makerAtaB);

			console.log(`${takerAtaABefore} ${makerAtaBBefore}`)

			const tx = await program.methods
				.takeOffer(seed)
				.accountsStrict({
					taker: taker.publicKey,
					maker: maker.publicKey,
					mintA: mintA,
					mintB: mintB,
					makerAtaA: makerAtaA,
					makerAtaB: makerAtaB,
					takerAtaA: takerAtaA,
					takerAtaB: takerAtaB,
					escrow: escrowPda,
					vault: vaultPda,
					systemProgram: anchor.web3.SystemProgram.programId,
					associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
					tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
				})
				.signers([taker])
				.rpc();

			console.log("Take offer tx:", tx);

			//Verify taker received token A
			const takerAtaAAfter = await getAccount(provider.connection, takerAtaA);
			expect(takerAtaAAfter.amount.toString()).to.equal(
				(BigInt(takerAtaABefore.amount.toString()) + BigInt(tokenAOfferedAmount.toString())).toString()
			);

			// Verify maker received token B
			const makerAtaBAfter = await getAccount(provider.connection, makerAtaB);
			expect(makerAtaBAfter.amount.toString()).to.equal(
				(BigInt(makerAtaBBefore.amount.toString()) + BigInt(tokenBExpectedAmount.toString())).toString()
			);

			// Verify vault is closed
			try {
				await getAccount(provider.connection, vaultPda);
				expect.fail("Vault should be closed");
			} catch (error) {
				// Expected: vault should not exist
			}

			// Verify escrow is closed
			try {
				await program.account.escrow.fetch(escrowPda);
				expect.fail("Escrow should be closed");
			} catch (error) {
				// Expected: escrow should not exist
			}
		});
	});

	describe("Refund Offer", () => {
		it("Should refund token A back to maker and close escrow", async () => {
			// First, create a new offer
			const seed2 = new anchor.BN(2);

			const [escrowPda2, escrowBump2] = anchor.web3.PublicKey.findProgramAddressSync(
				[Buffer.from("escrow"), maker.publicKey.toBuffer(), seed2.toBuffer("le", 8)],
				program.programId
			);

			const vaultPda2 = anchor.utils.token.associatedAddress({
				mint: mintA,
				owner: escrowPda2,
			});

			// Make offer
			await program.methods
				.makeOffer(seed2, tokenAOfferedAmount, tokenBExpectedAmount)
				.accountsStrict({
					maker: maker.publicKey,
					mintA: mintA,
					mintB: mintB,
					makerAtaA: makerAtaA,
					escrow: escrowPda2,
					vault: vaultPda2,
					systemProgram: anchor.web3.SystemProgram.programId,
					associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
					tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
				})
				.signers([maker])
				.rpc();

			// Get balance before refund
			const makerAtaABefore = await getAccount(provider.connection, makerAtaA);

			// Refund
			const tx = await program.methods
				.refund(seed2)
				.accountsStrict({
					maker: maker.publicKey,
					mintA: mintA,
					mintB: mintB,
					makerAtaA: makerAtaA,
					escrow: escrowPda2,
					vault: vaultPda2,
					systemProgram: anchor.web3.SystemProgram.programId,
					associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
					tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
				})
				.signers([maker])
				.rpc();

			console.log("Refund tx:", tx);

			// Verify maker received tokens back
			const makerAtaAAfter = await getAccount(provider.connection, makerAtaA);
			expect(makerAtaAAfter.amount.toString()).to.equal(
				(BigInt(makerAtaABefore.amount.toString()) + BigInt(tokenAOfferedAmount.toString())).toString()
			);

			// Verify vault is closed
			try {
				await getAccount(provider.connection, vaultPda2);
				expect.fail("Vault should be closed");
			} catch (error) {
				// Expected: vault should not exist
			}

			// Verify escrow is closed
			try {
				await program.account.escrow.fetch(escrowPda2);
				expect.fail("Escrow should be closed");
			} catch (error) {
				// Expected: escrow should not exist
			}
		});
	});

	describe("Error Cases", () => {
		it("Should fail if token A and token B are the same", async () => {
			const seed3 = new anchor.BN(3);

			const [escrowPda3] = anchor.web3.PublicKey.findProgramAddressSync(
				[Buffer.from("escrow"), maker.publicKey.toBuffer(), seed3.toBuffer("le", 8)],
				program.programId
			);

			const vaultPda3 = anchor.utils.token.associatedAddress({
				mint: mintA,
				owner: escrowPda3,
			});

			try {
				await program.methods
					.makeOffer(seed3, tokenAOfferedAmount, tokenBExpectedAmount)
					.accountsStrict({
						maker: maker.publicKey,
						mintA: mintA,
						mintB: mintA, // Same mint
						makerAtaA: makerAtaA,
						escrow: escrowPda3,
						vault: vaultPda3,
						systemProgram: anchor.web3.SystemProgram.programId,
						associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
						tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
					})
					.signers([maker])
					.rpc();

				expect.fail("Should have thrown error for same mints");
			} catch (error) {
				expect(error.message).to.include("InvalidTokenMint");
			}
		});

		it("Should fail if offered amount is 0", async () => {
			const seed4 = new anchor.BN(4);

			const [escrowPda4] = anchor.web3.PublicKey.findProgramAddressSync(
				[Buffer.from("escrow"), maker.publicKey.toBuffer(), seed4.toBuffer("le", 8)],
				program.programId
			);

			const vaultPda4 = anchor.utils.token.associatedAddress({
				mint: mintA,
				owner: escrowPda4,
			});

			try {
				await program.methods
					.makeOffer(seed4, tokenAOfferedAmount, new anchor.BN(0))
					.accountsStrict({
						maker: maker.publicKey,
						mintA: mintA,
						mintB: mintB,
						makerAtaA: makerAtaA,
						escrow: escrowPda4,
						vault: vaultPda4,
						systemProgram: anchor.web3.SystemProgram.programId,
						associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
						tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
					})
					.signers([maker])
					.rpc();

				expect.fail("Should have thrown error for zero amount");
			} catch (error) {
				expect(error.message).to.include("InvalidAmount");
			}
		});

		it("Should fail if maker has insufficient balance", async () => {
			const seed5 = new anchor.BN(5);

			const [escrowPda5] = anchor.web3.PublicKey.findProgramAddressSync(
				[Buffer.from("escrow"), maker.publicKey.toBuffer(), seed5.toBuffer("le", 8)],
				program.programId
			);

			const vaultPda5 = anchor.utils.token.associatedAddress({
				mint: mintA,
				owner: escrowPda5,
			});

			try {
				await program.methods
					.makeOffer(seed5, new anchor.BN(100_000_000), tokenAOfferedAmount) // More than available
					.accountsStrict({
						maker: maker.publicKey,
						mintA: mintA,
						mintB: mintB,
						makerAtaA: makerAtaA,
						escrow: escrowPda5,
						vault: vaultPda5,
						systemProgram: anchor.web3.SystemProgram.programId,
						associatedTokenProgram: anchor.utils.token.ASSOCIATED_PROGRAM_ID,
						tokenProgram: anchor.utils.token.TOKEN_PROGRAM_ID,
					})
					.signers([maker])
					.rpc();

				expect.fail("Should have thrown error for insufficient balance");
			} catch (error) {
				expect(error.message).to.include("InsufficientMakerBalance");
			}
		});
	});


});
