import * as anchor from "@coral-xyz/anchor";
import { Program, AnchorProvider } from "@coral-xyz/anchor";
import { TokenEscrow } from "../target/types/token_escrow";
import {
	ASSOCIATED_TOKEN_PROGRAM_ID,
	getAssociatedTokenAddressSync,
	getOrCreateAssociatedTokenAccount,
	TOKEN_PROGRAM_ID,
	TOKEN_2022_PROGRAM_ID,
	NATIVE_MINT,
	mintTo,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL, clusterApiUrl } from "@solana/web3.js";
import wallet1 from "../../../phantom-wallet/id.json"
import idl from "../target/idl/token_escrow.json"



const connection = new Connection(clusterApiUrl("devnet"), "confirmed");
const escrowInterface = JSON.parse(JSON.stringify(idl));

const tokenMintA = new PublicKey("Gc59RHS7UybGB9NWPKZWyGypQU761vZoEQ1AJjgRXjBP");

async function execute() {

	const maker = Keypair.fromSecretKey(Uint8Array.from(wallet1));
	const taker = Keypair.generate();
	const provider = new anchor.AnchorProvider(
		connection,
		new anchor.Wallet(maker),
		{ preflightCommitment: "confirmed" }
	);
	try {

		console.log(`Maker: ${maker.publicKey.toBase58()}`);
		console.log(`Taker: ${taker.publicKey.toBase58()}`);

		await provider.connection.requestAirdrop(maker.publicKey, 10 * LAMPORTS_PER_SOL);
		await provider.connection.requestAirdrop(taker.publicKey, 10 * LAMPORTS_PER_SOL);

		console.log("\n> Using IK as Token A:", tokenMintA.toBase58());
		console.log("> Using Wrapped SOL as Token B:", NATIVE_MINT.toBase58());

		const tokenMintB = NATIVE_MINT;

		const program = new anchor.Program(
			escrowInterface,
			provider,
		) as anchor.Program<TokenEscrow>;

		const makerAtaA = await getOrCreateAssociatedTokenAccount(
			connection,
			maker,
			tokenMintA,
			maker.publicKey,
			false,
			"confirmed",
			undefined,
			TOKEN_2022_PROGRAM_ID,
		)
		console.log(`Maker ATA A: ${makerAtaA.address.toBase58()}`);


		const depositAmount = 10_000_000_000;
		const receiveAmount = 500_000_000;

		console.log(`Maker ATA A: ${makerAtaA.address.toBase58()}`);

		// Mint tokens to the maker's ATA here so they have enough balance to offer

		// Wait for confirmation/network finality
		await new Promise(r => setTimeout(r, 2000));

		const wrapAmount = receiveAmount * 2;

		const takerWSolAta = await getOrCreateAssociatedTokenAccount(
			provider.connection,
			taker,
			NATIVE_MINT, // This is WSOL's mint
			taker.publicKey,
			false,
			"confirmed",
			undefined,
			TOKEN_PROGRAM_ID // Original program, not Token-2022!
		);

		const { SystemProgram, Transaction, sendAndConfirmTransaction } = require("@solana/web3.js");
		const { createSyncNativeInstruction } = require("@solana/spl-token");

		const wrapTx = new Transaction().add(
			SystemProgram.transfer({
				fromPubkey: taker.publicKey,
				toPubkey: takerWSolAta.address,
				lamports: receiveAmount,
			}),
			createSyncNativeInstruction(takerWSolAta.address)
		);
		await sendAndConfirmTransaction(connection, wrapTx, [taker]);
		console.log("✅ Taker WSOL ATA funded");

		const escrowSeed = new anchor.BN(6);
		const [escrowPda] = PublicKey.findProgramAddressSync(
			[
				Buffer.from("escrow"),
				maker.publicKey.toBuffer(),
				escrowSeed.toArrayLike(Buffer, "le", 8)
			],
			program.programId
		);

		const vault = getAssociatedTokenAddressSync(tokenMintA, escrowPda, true);

		console.log(`\n Escrow PDA: ${escrowPda.toBase58()}`);

		console.log(`Vault: ${vault.toBase58()}`);

		const makerAtaB = getAssociatedTokenAddressSync(NATIVE_MINT, maker.publicKey);

		const takerAtaA = getAssociatedTokenAddressSync(tokenMintA, taker.publicKey);

		console.log(`Making offer`);

		const makeOfferTx = await program.methods
			.makeOffer(escrowSeed, new anchor.BN(depositAmount), new anchor.BN(receiveAmount))
			.accountsStrict({
				maker: maker.publicKey,
				mintA: tokenMintA,
				mintB: tokenMintB,
				makerAtaA: makerAtaA.address,
				escrow: escrowPda,
				vault,
				associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
				tokenProgram: TOKEN_PROGRAM_ID,
				systemProgram: anchor.web3.SystemProgram.programId,
			})
			.signers([maker])
			.rpc()

		console.log(`Make Offer tx: ${makeOfferTx}`);

		const escrowAccount = await program.account.escrow.fetch(escrowPda);
		console.log("> Maker:", escrowAccount.maker.toBase58());
		console.log("> Token A (IK):", escrowAccount.mintA.toBase58());
		console.log("> Token B (wSOL):", escrowAccount.mintB.toBase58());
		console.log(
			"> Expected Amount B:",
			escrowAccount.tokenBExpectedAmount.toString()
		);


		console.log(`Taking offer`);
		const takeOfferTx = await program.methods
			.takeOffer(escrowSeed)
			.accountsStrict({
				taker: taker.publicKey,
				maker: maker.publicKey,
				mintA: tokenMintA,
				mintB: tokenMintB,
				takerAtaA: takerAtaA,
				takerAtaB: takerWSolAta.address,
				makerAtaB: makerAtaB,
				makerAtaA: makerAtaA.address,
				escrow: escrowPda,
				vault,
				tokenProgram: TOKEN_PROGRAM_ID,
				associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
				systemProgram: anchor.web3.SystemProgram.programId,
			})
			.signers([taker])
			.rpc()

		console.log(`Take offer tx: ${takeOfferTx}`)

		console.log("\n> Verifying final balances...");
		const takerBalanceA = await connection.getTokenAccountBalance(takerAtaA);
		console.log("> Taker DRT Balance:", takerBalanceA.value.uiAmount);

		const makerBalanceB = await connection.getTokenAccountBalance(makerAtaB);
		console.log("> Maker wSOL Balance:", makerBalanceB.value.uiAmount, "SOL");

		console.log("> Escrow execution completed successfully!");
	} catch (e) {
		console.error("> Error executing escrow:", e);
		throw e;
	}
}

execute();
