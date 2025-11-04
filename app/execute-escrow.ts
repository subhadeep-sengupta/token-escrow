import * as anchor from "@coral-xyz/anchor";
import { TokenEscrow } from "../target/types/token_escrow";
import {
	ASSOCIATED_TOKEN_PROGRAM_ID,
	getAssociatedTokenAddressSync,
	getOrCreateAssociatedTokenAccount,
	TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, clusterApiUrl } from "@solana/web3.js";
import wallet1 from "../../../phantom-wallet/id.json"
import wallet2 from "../../../phantom-wallet-2/id.json"
import idl from "../target/idl/token_escrow.json"


const connection = new Connection(clusterApiUrl("devnet"), "confirmed");
const escrowInterface = JSON.parse(JSON.stringify(idl));

const tokenMintA = new PublicKey("Gc59RHS7UybGB9NWPKZWyGypQU761vZoEQ1AJjgRXjBP");
const tokenMintB = new PublicKey("HFK6f8gcUUkQ99YG6ibvJGQY3bpKUFizNBNc1Y93QqPQ");

async function execute() {

	try {

		const maker = Keypair.fromSecretKey(Uint8Array.from(wallet1));
		const taker = Keypair.fromSecretKey(Uint8Array.from(wallet2));
		const provider = new anchor.AnchorProvider(
			connection,
			new anchor.Wallet(maker),
			{ preflightCommitment: "confirmed" })

		console.log(`Maker: ${maker.publicKey.toBase58()}`);
		console.log(`Taker: ${taker.publicKey.toBase58()}`);

		console.log("\n> Using IK as Token A:", tokenMintA.toBase58());
		console.log("> Using LF as Token B:", tokenMintB.toBase58());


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

		const takerAtaB = await getOrCreateAssociatedTokenAccount(
			connection,
			taker,
			tokenMintB,
			taker.publicKey,
			false,
			"confirmed",
			undefined,
			TOKEN_2022_PROGRAM_ID,
		)
		console.log(`Taker ATA B: ${takerAtaB.address.toBase58()}`);

		const escrowSeed = new anchor.BN(Date.now() % (2 ** 53));
		const [escrowPda] = PublicKey.findProgramAddressSync(
			[
				Buffer.from("escrow"),
				maker.publicKey.toBuffer(),
				escrowSeed.toArrayLike(Buffer, "le", 8)
			],
			program.programId
		);

		const vault = getAssociatedTokenAddressSync(tokenMintA, escrowPda, true, TOKEN_2022_PROGRAM_ID);

		console.log(`\n Escrow PDA: ${escrowPda.toBase58()}`);

		console.log(`Vault: ${vault.toBase58()}`);

		const depositAmount = 10_000_000_000;
		const receiveAmount = 5_000_000_000;

		const makerAtaB = getAssociatedTokenAddressSync(tokenMintB, maker.publicKey, true, TOKEN_2022_PROGRAM_ID);

		const takerAtaA = getAssociatedTokenAddressSync(tokenMintA, taker.publicKey, true, TOKEN_2022_PROGRAM_ID);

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
				tokenProgram: TOKEN_2022_PROGRAM_ID,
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
				takerAtaB: takerAtaB.address,
				makerAtaB: makerAtaB,
				makerAtaA: makerAtaA.address,
				escrow: escrowPda,
				vault,
				tokenProgram: TOKEN_2022_PROGRAM_ID,
				associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
				systemProgram: anchor.web3.SystemProgram.programId,
			})
			.signers([taker])
			.rpc()

		console.log(`Take offer tx: ${takeOfferTx}`)

		console.log("\n> Verifying final balances...");
		const takerBalanceA = await connection.getTokenAccountBalance(takerAtaA);
		console.log("> Taker IK Balance:", takerBalanceA.value.uiAmount);

		const makerBalanceB = await connection.getTokenAccountBalance(makerAtaB);
		console.log("> Maker LF Balance:", makerBalanceB.value.uiAmount);

		console.log("> Escrow execution completed successfully!");
	} catch (e) {
		console.error("> Error executing escrow:", e);
		throw e;
	}
}

execute();
