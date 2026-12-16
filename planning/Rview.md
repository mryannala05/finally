# Working-tree review

## Implementation review against `8bab947`

1. **High — Massive mode sends a malformed snapshot request.** The locked SDK compares the argument with the string value to select the locale and interpolates it directly into the path. Passing the enum produces `/v2/snapshot/locale/global/markets/SnapshotMarketType.STOCKS/tickers`. Pass `SnapshotMarketType.STOCKS.value` and assert the generated US stocks path through the SDK in a regression test. [Massive poller](../backend/app/market/massive_client.py#L154)

2. **High — The Docker quick start cannot install the frontend from this snapshot.** The frontend manifest arrived during the review. The Dockerfile runs `npm ci`, which requires a frontend lockfile, and the snapshot also lacks a Next.js app entry point. Include both before relying on the quick start or Docker integration tests. [Dockerfile](../Dockerfile#L4) · [Frontend manifest](../frontend/package.json) · [README](../README.md#quick-start)

3. **High — Chat can execute orders the user never authorized.** The router executes every schema-valid trade in the model reply. The mock path also reads “do not buy 1 AAPL” as a buy, and its token boundary turns `BRK.B` into `BRK`. Bind execution to an order authorized for the current turn, and test unsolicited, negated and malformed commands. [Chat router](../backend/app/llm/router.py#L76) · [Mock parser](../backend/app/llm/client.py#L19)

4. **Medium — A committed fill can surface as a failed request.** Subscription reconciliation and the immediate snapshot run after the fill commits. Chat then writes both history rows in separate transactions. A failure can leave holdings changed while the caller sees an error and retries. Make fill results recoverable by request ID and preserve the outcome when follow-up work fails. [Trading service](../backend/app/services.py#L84) · [Chat router](../backend/app/llm/router.py#L77)

5. **Medium — Massive fills can use invalid or stale quotes.** The extractor accepts truthy negative and non-finite prices. Failed polls and missing symbols also leave the previous quote eligible indefinitely. Validate finite positive fill prices and limit executable quote age while accounting for the provider’s intentional delay. [Price extractor](../backend/app/market/massive_client.py#L127) · [Trade price lookup](../backend/app/services.py#L81)

6. **Medium — Portfolio reads can mix cash and holdings from different transactions.** The synchronous GET runs in a worker thread and fetches cash and positions separately. A fill between the reads can double-count or omit the funds used. Load both under one SQLite read transaction. [Portfolio route](../backend/app/routes/portfolio.py#L16) · [Portfolio valuation](../backend/app/services.py#L34)

7. **Medium — The first Massive request delays API readiness.** The lifespan awaits the initial upstream poll before health or portfolio requests can be served. A slow provider can exhaust the launcher’s readiness window. Start polling in the background and serve the portfolio while quotes are pending. [App lifespan](../backend/app/main.py#L62) · [Massive startup](../backend/app/market/massive_client.py#L41)

8. **Medium — Trades with a value that rounds to zero still change holdings.** Buying 0.0001 shares at $10 adds shares without a cash debit. Repeated orders can accumulate shares with a positive sale value. Define a minimum executable amount or account for fills at higher precision. [Trade accounting](../backend/app/db/portfolio.py#L52)

9. **Low — Playwright cleanup carries state between tests.** Tests share a database, and selling holdings leaves changed cash balances, existing snapshots and chat history. A history or chart assertion can pass with data written by an earlier test. Isolate state-sensitive tests or reset the fixture fully. [Playwright configuration](../test/playwright.config.ts#L6) · [Test helpers](../test/tests/helpers.ts#L20)

10. **Low — Copying the example environment enables chat with an invalid API key.** The nonempty placeholder passes the configuration check and makes chat attempt a provider call. Leave the sample value empty and report missing configuration until a key is supplied. [Example environment](../.env.example#L4) · [Configuration check](../backend/app/llm/client.py#L46)

### Verification

- Reviewed the repository-wide diff and non-ignored untracked files. Frontend files were arriving during review, so the deployment finding describes the last observed snapshot.
- The backend suite passed all 152 tests and Ruff passed. The installed Massive SDK source confirms the path construction. Docker builds, browser tests and live provider calls were unverified.

## Review against `a9c1bfb`

**Low — The summary describes duplicate entries that are absent from the diff.** The change adds a single summary and a heading for the historical review. The earlier duplication claim had no supporting evidence in the current working tree. With that claim removed, there are no outstanding findings in this diff.

The scope was the unstaged edit to this document. Git reported no staged changes or untracked files. `git diff --check HEAD` passed with a line-ending notice. Application tests were skipped because the change was documentation only.

## Prior review against `14550e1`

Reviewed the working tree against `HEAD` (`14550e1`), including both plugin manifests, the hook, the Claude agent and command definitions, the three new market-data references, and both untracked review documents. There were no staged changes. The trade, chat and deployment findings describe gaps in the proposed implementation contract.

## Findings

1. **High — The review hook forwards Claude session metadata to Codex.** The hook launches Codex with inherited stdin. Codex appends piped input to its prompt even when a positional prompt is supplied. This invocation demonstrates the effect. The review prompt received a transcript path, scratchpad path, session identifiers, and the previous assistant response. Launch the child with empty stdin so it receives only the review prompt. [Hook command](../independent-reviewer/hooks/hooks.json#L8)

2. **High — The automatic reviewer has unrestricted filesystem access while reading untrusted changes.** A repository file can contain instructions aimed at the reviewer, which runs after every Stop with full access to files outside the project. The README discloses the setting, but the hook can do its review with read-only Codex access if a wrapper handles writing the report. [Hook command](../independent-reviewer/hooks/hooks.json#L8) · [README warning](../README.md)

3. **High — Old or removed Massive quotes can still fill trades.** Poll failures and missing or unusable snapshots leave cached quotes in place. An in-flight poll can also write a quote after the symbol was removed. The plan allows fills and snapshots from the cache without an eligibility rule. Define quote freshness independently of intentional provider delay, discard responses from obsolete subscriptions, and serialize subscription reconciliation with committed watchlist and position changes. Specify finite, positive prices and verify the timestamp units and field for each fallback against representative provider responses. [Market-data contract](PLAN.md#6-market-data) · [Poller](../backend/app/market/massive_client.py#L89)

4. **High — Concurrent orders can pass against the same cash or shares.** The trade rules group the writes in one transaction but leave the validation reads outside its stated scope. Manual and chat orders can both validate against the same starting balance or share count. Require the transaction to cover reads, validation, and writes, and define whether affordability is based on the rounded debit. Also specify the minimum executable order value so fractional fills cannot book at zero cents. [Trade rules](PLAN.md#trade-rules)

5. **High — Retrying chat can duplicate a committed trade.** The prescribed sequence executes actions before saving the chat result. If a fill commits and the connection drops, resending the turn can fill again. Add a client-generated request ID, persist each action outcome atomically with its mutation, and return or resume the existing turn on retry. [Chat flow](PLAN.md#how-it-works)

6. **Medium — Background reviews can overwrite a newer result and review their own output.** Every Stop launches an asynchronous job that targets the same path, so a slow older run can finish last and overwrite a newer report. The generated report also appears in the next untracked-file review. Serialize or supersede runs, publish only the latest completed result, and exclude the destination from automated review inputs. [Hook configuration](../independent-reviewer/hooks/hooks.json#L3)

7. **Medium — Both reviewer agents refer to a missing file and disagree on the review target.** The checkout contains no planning/REVIEW.md. The local reviewer is instructed to edit it, while the Codex reviewer describes reviewing it but executes a command against planning/PLAN.md. Give each agent a consistent input and output or accept the document path as an argument. [Local reviewer](../.claude/agents/reviewer.md#L5) · [Codex reviewer](../.claude/agents/codex-reviewer.md#L6)

8. **Medium — SSE does not publish cache removal or an empty replacement snapshot.** Removing a cached symbol does not increment the version, and the stream skips empty payloads. Clients can retain prices for removed symbols. Cache writes also increment the version even when the quote is identical, so repeated provider records can create false chart samples. Define full replacement semantics including an empty object and specify what counts as a new sample. Clarify that watchlist and portfolio REST responses provide membership for symbols awaiting prices. [SSE contract](PLAN.md#sse-streaming) · [Cache](../backend/app/market/cache.py#L23) · [Stream](../backend/app/market/stream.py#L61)

9. **Medium — The planned app lifecycle needs an app-local stream router.** The existing router factory registers closures on a module-level router. Multiple app instances in one process can therefore expose a handler bound to the first cache. Include router isolation and one cache and source per app lifespan in the integration work. [Market-data change list](PLAN.md#changes-needed-to-the-existing-market-data-code) · [Router factory](../backend/app/market/stream.py#L17)

10. **Medium — The Docker launch and database settings can undermine the documented defaults.** Docker's documented command requires an env file despite the app supporting simulator mode without credentials. An arbitrary DB_PATH can also put SQLite outside the mounted volume. Show a fresh-checkout launch without the env-file flag and constrain container database paths to the mounted directory unless a corresponding mount is configured. [Environment variables](PLAN.md#5-environment-variables) · [Docker volume](PLAN.md#docker-volume)

11. **Low — The repository setup checklist is out of sync with the README.** The README already omits the top-level database directory and describes loopback publishing. It no longer refers to .env.example, which is still absent even though the tree in the plan labels it as committed. Retain the template task and update the surrounding text. [Repository setup](PLAN.md#repository-setup-to-do) · [README](../README.md)

12. **Medium — The local deployment contract leaves browser access to write endpoints unspecified.** Loopback publishing limits who can connect directly. The API still needs trusted Host validation and a policy for browser Origin on mutations to protect the unauthenticated trade, watchlist and chat endpoints. Specify these checks in the integration contract and include acceptance tests for requests from an unexpected host or origin. [API conventions](PLAN.md#conventions) · [Docker volume](PLAN.md#docker-volume)

13. **Low — The proposed simulator seed can still produce the chart jump it is meant to prevent.** Starting at average cost resets each position's unrealized P&L, so the first new valuation can differ substantially from the last persisted snapshot. Decide whether the chart should show a restart discontinuity or the simulator should resume from the last recorded marks, and seed the simulator's internal prices accordingly. [Simulator](PLAN.md#simulator) · [Simulator state](../backend/app/market/simulator.py#L146)

14. **Medium — Multiple server workers would disagree on which symbols and prices are available.** The plan uses in-memory subscriptions and quotes, and reconciles the tracked set after mutations. If the deployment starts multiple workers, a watchlist change in one process leaves the others on their old subscriptions. A subsequent SSE connection or trade can use a different tracked set or price. Specify a single worker for this architecture and put the worker setting in the deployment contract. [Market-data contract](PLAN.md#6-market-data) · [Deployment](PLAN.md#11-docker--deployment)

15. **Low — The demo instructions leave the effect of `MASSIVE_API_KEY` unclear.** The demo directly constructs `SimulatorDataSource`, so setting the key does not switch the dashboard to Massive. Label the command as a simulator demo and clarify where the key takes effect. [Demo instructions](../README.md#try-the-market-data-demo) · [Demo source](../backend/market_data_demo.py#L210)

16. **Medium — A trade and a periodic snapshot can land in the same chart second.** The backend records a snapshot after each trade and every 30 seconds, while the frontend requires one point per second. Rapid fills can produce multiple different valuations in the same second. Define a stable order for equal timestamps and retain the latest valuation in each second before downsampling, so a burst of fills leaves the chart at the post-trade value. [Snapshot schema](PLAN.md#schema) · [History response](PLAN.md#examples) · [Chart requirements](PLAN.md#technical-notes)

17. **Low — The plan-only review has no source revision.** `REVIEW_subagent.md` describes its input as the current working copy, which will change as findings are addressed. Record the reviewed revision and identify it as a working-tree snapshot if the file is kept alongside the plan. [Plan-only review](REVIEW_subagent.md)

18. **Medium — The chat execution contract has no check that the user authorized a trade.** The system prompt tells the model to execute only when asked or when the user agrees, but the server executes every valid trade in the model response. A response to a portfolio analysis request can therefore change simulated holdings even if the user made no trade request. Define how the backend permits actions for the current turn and add a test where a read-only request produces an unexpected trade in the model response. [Chat execution](PLAN.md#auto-execution) · [System prompt](PLAN.md#system-prompt-guidance)

19. **Low — The document review command leaves file selection and repeat runs ambiguous.** The prompt interpolates all arguments into a filename instruction and always asks for a new section. Missing arguments leave the target unspecified, and repeated reviews can accumulate feedback sections in the source document. Specify a single existing Markdown path under planning and define how a repeat review updates its feedback. [Document review command](../.claude/commands/doc-review.md#L1)


20. **High — The main plan omits two blockers for Massive mode.** Its implementation checklist mentions price fallback and error reporting, while the interface document also identifies a malformed SDK request path and the wrong trade timestamp attribute. The installed SDK interpolates the enum directly into the path, and the enum string is `SnapshotMarketType.STOCKS`. An implementer following the main checklist could ship a provider that never returns a usable quote. Make the interface checklist part of the plan's acceptance criteria and verify the request path and response parsing with the real SDK. [Plan checklist](PLAN.md#changes-needed-to-the-existing-market-data-code) · [Interface checklist](MARKET_INTERFACE.md#7-changes-needed-in-the-current-code) · [Poller](../backend/app/market/massive_client.py#L89)

21. **Medium — The reference extractor gives old daily prices a new timestamp every poll.** When the current or previous daily close wins, the sample code stamps it with the current wall-clock time. An unchanged previous close then looks like a fresh quote and can add a chart point on every poll. Store observation time separately from source time, keep unknown source times explicit, and deduplicate repeated observations before generating chart samples. [Reference extractor](MASSIVE_API.md#extracting-a-usable-price)

22. **Medium — The proposed poll reads the provider before the application becomes available.** The interface awaits the first network request in the FastAPI lifespan, and its sample client has no explicit timeout settings despite the required changes flagging a timeout problem with the locked SDK. A slow upstream can delay health checks and access to the local portfolio. Run the initial request in the poll task or give it a bounded startup deadline, and document the health response while prices are pending. [Lifespan example](MARKET_INTERFACE.md#4-using-it-in-the-app) · [Poller example](MARKET_INTERFACE.md#5-massive-implementation)

## Verification

- `uv run --extra dev pytest -q` passed all 73 tests from `backend/`.
- `git diff --check HEAD` passed with line-ending notices for `README.md` and `planning/PLAN.md`.
- Inspected the installed Massive SDK's snapshot method and confirmed how it formats the enum into the URL path.
- The hook, manifests, agent definitions and demo instructions were reviewed statically. The supplied hook payload confirms stdin reached this review. Plugin installation and live Massive calls were outside the verification performed here.
- `git check-ignore -v` confirmed that the root `.env` and a sample path under `frontend/src/lib/` are ignored. The default SQLite path is still eligible for tracking, as the setup checklist indicates.
