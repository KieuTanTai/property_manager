# .NET AI module deployment

This Compose file builds and runs `Backend/Module/AI`. The Django source under `chatbot/` is retained as legacy source. The active API keeps the existing MariaDB `conversations` and `messages` tables.

For local development, copy [`Backend/Module/AI/appsettings.example.json`](../../Backend/Module/AI/appsettings.example.json) to `appsettings.Development.json` and fill in the values described in the module README. Both appsettings files are ignored by Git except the example file.

For standalone deployment from the repository root, create `chatbot/.env` from its example if needed. Configure Gemini, `PREMISE_DATABASE`, chatbot database access, and the same internal gateway key used by Identity, then start Compose:

```fish
if not test -f chatbot/.env; cp chatbot/.env.example chatbot/.env; end
set -x INTERNAL_GATEWAY_API_KEY 'your-internal-gateway-key'
docker compose -f deploy/chatbot/docker-compose.yml up --build
```

The service listens on port `8000` and preserves `/api/conversations/`, `/api/health/`, and `/api/internal/premises/cache/invalidate/` for the frontend and Premise module. For the main local stack, `Backend/compose.yaml` starts the AI module with the frontend and backend modules.
