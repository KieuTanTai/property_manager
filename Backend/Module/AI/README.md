# AI module setup

This module hosts the active premise consultation API. It stores conversations in `py_smartdocs`, reads available premises from `PremiseDatabase`, and uses Gemini for retrieval and responses.

## Settings

Start from [`appsettings.example.json`](appsettings.example.json). Copy it to `appsettings.Development.json` for local work, then fill in your local values. Local settings files are ignored by Git; commit the example file only.

| Field | Required | Purpose |
| --- | --- | --- |
| `ChatbotDatabase` | Yes | MariaDB connection string for `py_smartdocs`, including user and password. |
| `PremiseDatabase` | Yes | MariaDB connection string for the database containing `premise`, `location`, and `premise_media`. |
| `InternalApi:Key` | Yes | Shared internal key used by Identity and Premise. Keep this secret. |
| `IdentityAuthorization:AuthorizeUrl` | Yes | Identity endpoint used to validate the caller's bearer token. |
| `IdentityAuthorization:SkipTlsValidation` | No | Leave `false` in production. For local self-signed certificates, trust the certificate or set `true` only in local settings. |
| `Gemini:ApiKey` | Yes | Gemini API key. Keep this secret. |
| `Gemini:Model` | No | Chat and image caption model; defaults to `gemini-2.5-flash`. |
| `Gemini:EmbeddingModel` | No | Embedding model; defaults to `gemini-embedding-001`. |
| `Gemini:TimeoutSeconds` | No | Gemini request timeout; defaults to `60`. |
| `PremiseCache:DurationSeconds` | No | How long available premise data stays cached; defaults to `60`. Cache invalidation from Premise clears it immediately. |
| `cacheBatch` | No | Number of buffered messages that triggers a database batch insert; defaults to `30`. |
| `cacheBatchTimeSeconds` | No | Flush after this many seconds without a new message; defaults to `60`. |
| `AllowedHosts` | No | ASP.NET host filtering; defaults to `*`. |

Production should provide secrets through environment variables or the deployment secret store. Supported overrides include:

- `ChatbotDatabase` and `PremiseDatabase`. `PREMISE_DATABASE` can supply the latter as an environment variable.
- If `ChatbotDatabase` is omitted, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` build it.
- `INTERNAL_GATEWAY_API_KEY` for `InternalApi:Key` and Identity authorization.
- `Gemini__ApiKey`, `Gemini__Model`, `Gemini__EmbeddingModel`, and `Gemini__TimeoutSeconds` use the standard ASP.NET Core environment configuration binding. Docker Compose reads the host secret `GEMINI_API_KEY` and passes it to the module as `Gemini__ApiKey`.
- `IDENTITY_INTERNAL_AUTHORIZATION_URL` and `IDENTITY_TLS_SKIP_VERIFY=1`.

## Run locally

Copy and edit the example settings, then run:

```bash
cp Backend/Module/AI/appsettings.example.json Backend/Module/AI/appsettings.Development.json
dotnet run --project Backend/Module/AI/AI.csproj
```

The databases must contain the chatbot `conversations`/`messages` tables and the Premise `premise`/`location`/`premise_media` tables. `Infrastructure/Persistence/init.sql` creates the chatbot tables for a fresh local Compose database. Existing data remains in place. Chat requests now send only the user's message; the AI module queries rows whose `premise_status` is `Available`, caches those results, and refreshes the cache after Premise invalidation or when the cache duration expires. Premise access uses a read-only `SELECT` query, and `PremiseDbContext` rejects all `SaveChanges` calls; use a database account with `SELECT` permission only where possible.

The active API routes are `/api/health/`, `/api/conversations/`, `/api/conversations/flush`, and `/api/internal/premises/cache/invalidate/`. Frontend deployments can expose the same conversation routes under `/chatbot-api/api/`.

The frontend uses `/chatbot-api/api/` to reach this module. Closing the chat window calls the authenticated flush route and waits for persistence; page unload sends the same request with `keepalive`. Premise results are cached in memory for the configured premise cache duration. Conversation messages are buffered in separate in-memory batches per account and flushed with one `AddRangeAsync` when the batch reaches `cacheBatch`, or after `cacheBatchTimeSeconds` without another message. Pending messages are included when loading chat history. Keep one AI instance while message batches are process-local; graceful shutdown flushes pending batches, but an abrupt process loss can discard unflushed messages.
