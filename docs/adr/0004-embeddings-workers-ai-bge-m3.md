# ADR-0004: Embeddings from Workers AI `@cf/baai/bge-m3` (1024-d)

- **Status:** Accepted (pending verification in step 0.9)
- **Date:** 2026-12-06
- **Plan step:** 0.9, 3.2

## Context
Query embeddings run on every chat turn. If they share the LLM provider's free RPM/RPD, they cut into chat capacity. Embedding models can't be swapped at runtime, because vectors from different models aren't comparable.

## Decision
Use Workers AI `@cf/baai/bge-m3` through the native `AI` binding. Store `embedding_model` on every chunk. A model change triggers a full re-index job, never a mixed index.

## Alternatives considered
| Option | Why not |
|---|---|
| Gemini embeddings | Shares the quota with chat; adds an external round trip |
| Router fallback for embeddings | Mixed vector spaces break retrieval |

## Consequences
- Low latency (same network) and a quota that doesn't compete with chat.
- The model is multilingual, which suits future clients.

## Verification
Step 0.9: output dimension = 1024. Record latency and the neuron cost per 1k tokens in the ledger.
