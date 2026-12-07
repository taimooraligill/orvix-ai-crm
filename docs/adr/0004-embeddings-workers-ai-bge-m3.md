# ADR-0004: Embeddings from Workers AI `@cf/baai/bge-m3` (1024-d)

- **Status:** Accepted (verified in step 0.9, 2026-12-07; owner chose option A over the pre-set rule's pick, see "Decision")
- **Date:** 2026-12-06 (revised 2026-12-07)
- **Plan step:** 0.9, 2.2, 3.2, 3.3, 3.8

## Context
Query embeddings run on every chat turn, **before** the model call, so their latency counts against the Phase 3 target of p95 time to first token under 1.5 s. If they share the LLM provider's free RPM/RPD, they cut into chat capacity. Embedding models can't be swapped at runtime, because vectors from different models aren't comparable, so **an embedding call can't fail over to another model**.

New since 2026-12-06 (0.9 research):
- Workers AI added `@cf/google/embeddinggemma-2` (2026-11-12): 768-d, 8,192-token context, **154 neurons per M input tokens**, versus 1,075 for bge-m3 and qwen3-embedding-0.6b. Its predecessor `embeddinggemma-300m` is marked deprecated (11/20/2026), which shows the Workers AI catalog changes.
- The 10,000 neurons/day are **shared with the last-resort chat model** (GLM-4.7-flash).
- pgvector `halfvec` halves vector storage, and HNSW filters only after the scan, so a tenant filter can return too few rows unless iterative scans are on.

## Decision
1. **Model: Workers AI `@cf/baai/bge-m3` (1024-d)**, called with the raw `env.AI.run` binding (not `createAI`). Store `embedding_model` on every chunk. A model change triggers a full re-index job, never a mixed index.
2. **Why not the pre-set rule's winner.** The owner-approved rule (U1) was "the cheapest model whose recall@5 is within 0.05 of the best". All three models scored recall@5 = 1.0, so the rule picked EmbeddingGemma 2 on cost. **The owner overrode it (option A, 2026-12-07)** on evidence the rule didn't cover:
   - EmbeddingGemma 2's single-query latency from the `enam` DO was bimodal: p50 1,017 ms, max 2,333 ms. From the Worker the p50 was 979 ms, and end-to-end tails reached 9.2–10.1 s.
   - It returned **`3040: Capacity temporarily exceeded`** on 2 of about 100 calls (about 2%).
   - bge-m3 measured p50 316 ms, max 456 ms from the DO, with 0 errors, and hit@1 / MRR 1.0 / 1.0 (EmbeddingGemma 2: 0.917 / 0.958).
   - A query embedding can't fail over, so EmbeddingGemma 2 alone could use up the 1.5 s TTFT budget.
   - **Re-evaluate EmbeddingGemma 2 later** (for example at 3.2 or after launch) once Cloudflare's capacity matures. The `embedding_model` column and a cheap re-index make that switch safe.
3. **Storage:** `halfvec(1024)` with HNSW `halfvec_cosine_ops`. All three models return unit-length vectors, but cosine makes ranking independent of normalization anyway.
4. **Tenant-filtered search:** `hnsw.iterative_scan = relaxed_order` as a **role-level default on the app role** (set in the migration), plus the pgvector README's `MATERIALIZED` CTE re-sort (`ORDER BY distance + 0` on Postgres ≥ 17). A session `SET` does not work through Hyperdrive (below). Per-query overrides use `set_config(name, value, true)` inside a transaction.
5. **Where:** query-time retrieval runs in the `enam` DO (ADR-0010).
6. **Budget accounting:** bge-m3 responses carry **no `usage` field**, so neurons are estimated from text length, using the dashboard calibration below.

## Alternatives considered
| Option | Why not |
|---|---|
| `@cf/google/embeddinggemma-2` (768-d) | 7× cheaper and equal recall@5 on our set, but latency p50 about 1 s, a 2.3 s tail, and about 2% `3040` capacity errors (0.9). Query embedding can't fail over. Re-evaluate later via `embedding_model` |
| `@cf/qwen/qwen3-embedding-0.6b` (1024-d) | Same price as bge-m3 and reports `usage`, but a 1.7 s tail (0.9). Its `instruction` field produced the same vectors and token counts as the manual `Instruct: …\nQuery:` prefix |
| Gemini embeddings (`gemini-embedding-001`, `gemini-embedding-2`) | **Rejected (U8).** (1) The free tier can't serve EEA/CH/UK users, and every visitor's query must use the index's model. (2) Google rejects some caller locations (0.8: HKG got 400). (3) Free-tier inputs, including guest uploads, may be used for training. (4) Shares the per-project Gemini quota and adds an external round trip |
| `createAI` (`agents/models/ai-sdk`) for embeddings | It costs 2–3 ms more CPU per batch-16 call, can't pass `dimensions` or qwen3's `instruction`, and adds an AI Gateway hop; its only gain would be gateway analytics. In a Worker that doesn't otherwise import it, it also adds about 733 KiB unminified (`zod`, `@ai-sdk/gateway`, `agents`, `ai`, provider-utils) and pushed startup to 36–76 ms |
| Router fallback for embeddings | Mixed vector spaces break retrieval |
| `@cf/google/embeddinggemma-300m` | Deprecated on its model page (11/20/2026) |
| `vector(1024)` full precision | 0.9: twice the size (79 MB vs 36 MB table + index at 10k × 768-d) with identical top-5 order (12/12 queries) |
| Per-tenant partial HNSW indexes or LIST partitioning by tenant | Retrieval scope is `tenant_id IN (sandbox, seed)` and sandboxes are short-lived, so neither fits |

## Consequences
- **Positive:**
  - Fast, stable query embeddings: p50 about 0.2–0.3 s and max under 0.7 s in 0.9.
  - Quality was perfect on the bake-off set. The model is multilingual: the Spanish and Urdu queries were answered.
  - A quota that doesn't compete with the Gemini/Groq chat quotas.
- **Negative:**
  - **Neurons:** 7× the cost of EmbeddingGemma 2 at ingestion. Query embeddings stay negligible (about 0.02 neurons each).
    - The calibrated estimate is **0.358 neurons per 1,000 characters** (about 3.0 characters per token).
    - The worst-case guest uploads (200 sandboxes × 3 docs × 20 KB ≈ 12M characters) would cost about **4,300 neurons/day**, 43% of the daily allowance shared with GLM.
    - So the budget breaker (3.8) must count embedding neurons, and a per-day upload-embedding cap needs an owner decision.
  - Responses have no `usage`, so spend is estimated, not reported.
- **Neutral:** `halfvec(1024)` is 2,056 bytes per vector, trivial at demo scale.

## Verification
**Step 0.9 (2026-12-07):** Worker `orvix-spike-embed` (versions `5371f167` … `aed31116`), Neon branch `spike-phase0`, pgvector 0.8.7. Results (`spikes/embed/results/`) are in the local archive bundle `~/orvix-archive/spike-phase0-2026-12-08.bundle` (0.12; never pushed). The query SQL is copied into `docs/ai-orchestration.md` → "Hybrid SQL reference".

- **Bake-off:** synthetic real-estate corpus, 38 chunks over 3 tenants, 12 queries including Spanish and Urdu, exact search.

  | Model | Dims | recall@5 | hit@1 | MRR | Neurons (bake-off run) |
  |---|---|---|---|---|---|
  | bge-m3 | **1024** | 1.0 | 1.0 | 1.0 | not reported |
  | qwen3 (`instruction` field) | 1024 | 1.0 | 1.0 | 1.0 | 2.26 |
  | EmbeddingGemma 2 | 768 | 1.0 | 0.917 | 0.958 | 0.33 |

  All vectors have L2 norm 1.000.
- **halfvec vs float32:** top-5 order identical for 12/12 queries on every model.
- **Isolation:** 0 rows from another tenant on every SQL path. Unscoped, 7–9 of the rival tenant's chunks would have reached the top 5.
- **Iterative scans** (10k synthetic clustered vectors, query near the big tenant's cluster, filter to a 1% tenant, k = 20):

  | Case | Rows | Recall | Execution time |
  |---|---|---|---|
  | HNSW forced, `off` | **0** | — | — |
  | HNSW forced, `relaxed_order` | 20 | **1.0** | 21 ms warm |
  | HNSW forced, `strict_order` | 20 | 0.95 | — |
  | Planner's own choice | 20 | exact | 0.15 ms (btree + sort) |
  | Inherited scope (sandbox + 70% seed) | 20 | 1.0 | 0.27 ms (HNSW) |

  The first cold HNSW traversal took 2.1 s of wall time (Neon page fetches), against 21 ms warm.
- **Hyperdrive:** the role default `relaxed_order` was present on every pooled connection (4+ backend PIDs). A session-level `SET` didn't carry over even to the next statement.
- **Latency** (single query, raw binding):

  | Model | From the DO | From the Worker (LHE) |
  |---|---|---|
  | bge-m3 | p50 316 / max 456 ms | p50 212 ms |
  | EmbeddingGemma 2 | p50 1,017 / max 2,333 ms | p50 979 ms |
  | qwen3 | p50 300 / max 1,686 ms | p50 529 ms |

  Batch 16: bge-m3 p50 507–799 ms.
- **CPU:** Worker `/search` (embed + hybrid SQL) p50 4 / p95 5–6 ms. Raw embedding 0–2 ms; `createAI` 1–4 ms (max 8). 455 tail events all `ok`, 0 exceptions.
- **Neurons (owner dashboard):** step total **+39.67**:

  | Model | Dashboard | Our logs |
  |---|---|---|
  | bge-m3 | 23.45 | not reported; estimate below |
  | qwen3 | 13.56 | 13.96 (within 3%) |
  | EmbeddingGemma 2 | 2.66 (listed under "Multimodal Embeddings") | 2.66 (exact) |

  `usage` × rate matched the dashboard for the models that report usage. For bge-m3, calibrating against the exact 65,438 characters sent in 138 calls gives **0.358 neurons per 1,000 characters**.
