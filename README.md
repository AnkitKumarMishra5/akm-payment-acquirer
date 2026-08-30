# AKM Bank: Acquirer

The acquiring bank. Holds the merchant's account, forwards authorisations to a
simulated issuer, keeps its own double-entry ledger, and produces the settlement
files the processor reconciles against.

**This service, in three tiers**

![Three tiers: the processor calling in, the bank service, and its own database.](./docs/images/architecture.svg)

**This service, inside the wider platform**

![Where the acquiring bank sits in the four-service platform.](./docs/images/system-context.svg)

Runs on port **4300**. Called only by the processor.

## Responsibilities

- **Issuer simulation.** Decisions are keyed on the test PAN, so every scenario is
  reproducible.
- **Authorisation holds.** An approved authorisation posts *nothing* to the ledger.
  It is a hold on the cardholder's funds, not a movement of money.
- **Capture.** The financial event. This is where entries are written.
- **Settlement batching.** Produces the file that states what the bank agrees it owes.
- **Its own ledger**, deliberately separate from the processor's.

## Chart of accounts

Positive is a debit, negative a credit. One signed column makes "does this balance"
a single `SUM = 0`.

| Account | Type | On capture of `gross` with `interchange` |
| --- | --- | --- |
| `ASSETS:ISSUER_RECEIVABLE` | Asset | debit `gross` |
| `LIABILITIES:PROCESSOR_PAYABLE` | Liability | credit `gross − interchange` |
| `REVENUE:INTERCHANGE` | Revenue | credit `interchange` |
| `ASSETS:SETTLEMENT_CASH` | Asset | moves on batch transmission |

`SETTLEMENT_CASH` goes negative in the demo, and that is correct: the bank settles to
the processor while `ISSUER_RECEIVABLE` is still outstanding from the network. It is
fronting the money, which is what an acquirer does, and why it charges interchange.
With no opening capital modelled, that float shows up as a negative cash position.

## Endpoints

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth` | HMAC | Idempotent on `processorRef` |
| `POST` | `/api/v1/capture` | HMAC | `SELECT … FOR UPDATE` on the authorisation |
| `POST` | `/api/v1/reversal` | HMAC | Order-independent; tombstones an unknown reference |
| `POST` | `/api/v1/refund` | HMAC | Returns interchange proportionally |
| `POST` | `/api/v1/settlement/close` | HMAC | Closes a batch, emits the settlement file |
| `GET` | `/api/v1/ledger` | open | Balances, derived from entries |
| `GET` | `/api/v1/trace/:traceId` | open | This service's slice of a trace |
| `GET` | `/api/v1/health` | open | Readiness, including the database |

## Test cards

| Last four | Behaviour |
| --- | --- |
| `4242` and most others | Approve |
| `0002` | Decline, insufficient funds |
| `0003` | Decline, do not honour |
| `0004` | Decline, expired card |
| `0005` | Decline, stolen card |
| `0119` | Sleep past the caller's timeout, then approve |

Amounts above 500,000.00 also decline, giving the demo a lever that needs no special
card.

## The interesting parts

**Concurrent capture.** Two captures arriving together would both read
`capturedAmount = 0` and both write. The row lock serialises them; the second
re-reads the committed row and finds no headroom. Verified in
`scripts/verify-scenarios.mjs`.

**Reversal tombstones.** A reversal can arrive before the authorisation it cancels -
the processor times out while the issuer is still deciding. Recording the intent
means a late approval is released on arrival rather than stranding a hold.

**Nothing here stores a PAN.** The acquirer receives only a brand, the last four
digits, and a fingerprint. The vault lives at the gateway.

## Run it

```bash
cp .env.example .env
npm install && npm run db:push && npm run db:seed && npm run dev
```
