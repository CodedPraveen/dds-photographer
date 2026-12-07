# Evaluation limits and interpretation

## Accuracy

The recorded accuracy run uses one synthetic portrait and derivatives. Its pairs share a source, it contains zero impostor trials, and it has no calibration subjects. The harness supports authorized labelled data, but estimates of FAR, a calibrated threshold and accuracy across capture conditions need independent, identity-disjoint calibration and evaluation cohorts. The observed 0.363 smoke result supports the fixture workflow only.

The face-to-label association uses deterministic horizontal position, then vertical position. Count mismatches are tracked, and equal detection counts alone cannot prove correct association. Use positionally unambiguous fixtures or separately validate the annotations. Verification rates exclude failed embeddings. Retrieval recall includes missed gallery media when their truth labels are available.

## Performance

The benchmark uses clustered synthetic vectors and a seeded generator. The gallery-size distribution and three-face media groups exercise filtering and aggregation. The vectors, model mix, threshold, connection, planner settings and cache states are specific to this experiment.

Each measured scope has 30 queries. With this sample size, the nearest-rank p99 is the maximum observation, and both p95 and p99 are sensitive to scheduling noise. First-query time follows table loading and index creation. It does not represent a cold storage cache. Concurrent throughput measures exact search with four open connections. The database CPU and memory sample is an aggregate snapshot rather than per-method attribution. The 500,000-face tier was omitted.

HNSW top-k and threshold workloads use a finite face shortlist. Deduplication, scope filters and the shortlist budget can all reduce the returned media count. Iterative search can recover additional scoped candidates within the scan budget. Approximate threshold queries can miss qualifying media and should be interpreted as bounded experiments. The live evaluation service still uses exact thresholded search.

## Consistency

The service scans the batch before writing, then replaces each media item's records in its own transaction. A failure during replacement rolls back that media item. Earlier successful media commits survive, and processing stops before later media writes. The test suite exercises this with a database constraint failure.

Per-media transactions are sufficient for independent, retryable media replacement in this prototype. If a future workflow needs all-or-nothing gallery visibility or coherent gallery generations, its atomicity, concurrency and retry semantics require a separate design decision. This milestone leaves the existing transaction boundaries intact.
