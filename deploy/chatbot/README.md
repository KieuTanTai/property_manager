# Chatbot Docker setup

The chatbot source and `.env` stay under `chatbot/`. Docker deployment files live here.

From the repository root, create `chatbot/.env` from its example if needed. In Fish, export the same internal gateway
key configured by Identity, then start Compose:

```fish
if not test -f chatbot/.env; cp chatbot/.env.example chatbot/.env; end
set -x INTERNAL_GATEWAY_API_KEY 'your-internal-gateway-key'
docker compose -f deploy/chatbot/docker-compose.yml up --build
```

Compose builds from the repository root and mounts chatbot data directories from `chatbot/`.
