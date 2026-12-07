# ADR-0004: Embeddings from Workers AI `@cf/baai/bge-m3` (1024-d)

- **Status:** Under revision. Step 0.9 runs a pre-set bake-off (owner-approved U1–U8, 2026-12-07); the model and vector type are finalized from its results.
- **Date:** 2026-12-06 (revision opened 2026-12-07)
- **Plan step:** 0.9, 3.2, 3.3

## Context
Query embeddings run on every chat turn. If they share the LLM provider's free RPM/RPD, they cut into chat capacity. Embedding models can't be swapped at runtime, because vectors from different models aren't comparable.

**New since 2026-12-06 (0.9 research):**
- Workers AI added `@cf/google/embeddinggemma-2` (2026-11-12): 768-d native (MRL 128/256/512), 8,192-token context, **154 neurons per M input tokens**, versus 1,075 for bge-m3 and qwen3-embedding-0.6b. Its predecessor `embeddinggemma-300m` is marked deprecated (11/20/2026), which shows the Workers AI catalog changes.
- The 10,000 neurons/day are **shared with the last-resort chat model** (GLM-4.7-flash). Worst-case guest uploads (200 sandboxes × 3 docs × about 5k tokens) would cost about 3,200 neurons/day with bge-m3 versus about 460 with EmbeddingGemma 2.
- pgvector `halfvec` halves vector storage, and HNSW filters only after the scan, so a tenant filter can return too few rows unless iterative scans are on (ledger).

## Decision
Use a Workers AI embedding model through the native `AI` binding. Store `embedding_model` on every chunk. A model change triggers a full re-index job, never a mixed index.

**Pending 0.9 (owner-approved U1–U8):**
- **Model (U1):** a bake-off of `@cf/google/embeddinggemma-2` (default), `@cf/baai/bge-m3` and `@cf/qwen/qwen3-embedding-0.6b`, with exact search on a synthetic real-estate set. Rule set in advance: **the cheapest model whose recall@5 is within 0.05 of the best wins.**
- **Storage (U2):** `halfvec(N)` with HNSW `halfvec_cosine_ops`. Cosine is scale-invariant, so model normalization doesn't affect ranking.
- **Tenant-filtered search (U3):** `hnsw.iterative_scan = relaxed_order` as a role-level default (so pooled Hyperdrive connections need no per-query `SET`), plus a `MATERIALIZED` CTE re-sort.

## Alternatives considered
| Option | Why not |
|---|---|
| Gemini embeddings (`gemini-embedding-001`, `gemini-embedding-2`) | **Rejected (U8, 2026-12-07).** (1) The free tier can't serve EEA/CH/UK users, and every visitor's query must use the index's model, so there's no per-visitor fallback. (2) Google rejects some caller locations (0.8: a DO in HKG got 400), which would break Worker-side query embedding by visitor colo. (3) Free-tier inputs, including guest uploads, may be used for training. (4) Shares the per-project Gemini quota and adds an external round trip |
| Router fallback for embeddings | Mixed vector spaces break retrieval |
| `@cf/google/embeddinggemma-300m` | Deprecated on its model page (11/20/2026) |
| `vector(1024)` full precision | Twice the storage and index memory of `halfvec` with no recall gain in Neon's test; re-checked in 0.9 |
| Per-tenant partial HNSW indexes or LIST partitioning by tenant | Retrieval scope is `tenant_id IN (sandbox, seed)` and sandboxes are short-lived, so neither fits |

## Consequences
- Low latency (same network) and a quota that doesn't compete with Gemini/Groq chat quotas, though it does share neurons with the GLM last resort.
- All three contenders are multilingual, which suits future clients.
- If EmbeddingGemma 2 wins, its asymmetric prompt prefixes (`task: search result | query: …` / `title: … | text: …`) become tested logic in `packages/core`.

## Verification
Step 0.9: record the chosen model's output dimension, recall@5/MRR per model, latency (batch 1 and 16), tokens → neurons, halfvec vs float32 ranking, iterative-scan behaviour through Hyperdrive, and Worker vs DO CPU and DB latency in the ledger and here.
