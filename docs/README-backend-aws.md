# Backend services on AWS

This repository has six independently hosted .NET services. `Shared` is a class library; do not
deploy it as a service or build it as a standalone application. Each service project references it
and builds it as part of its own build.

| Service | Project | Public entry point |
|---|---|---|
| Gateway | `Backend/Module/Gateway/Gateway.csproj` | Yes; the frontend calls this service |
| Identity | `Backend/Module/Identity/Identity.csproj` | No; route through Gateway |
| Premise | `Backend/Module/Premise/Premise.csproj` | No; route through Gateway |
| Contract | `Backend/Module/Contract/Contract.csproj` | No; route through Gateway |
| TicketAndNotification | `Backend/Module/TicketAndNotification/TicketAndNotification.csproj` | No; route through Gateway |
| Payment | `Backend/Module/Payment/Payment.csproj` | No; route through Gateway, including VNPay callbacks |

## Build each service

Run these from the repository root. Each command builds one deployable service and builds `Shared`
as a project dependency. `Shared` is intentionally not listed as a standalone build target.

```bash
dotnet build Backend/Module/Gateway/Gateway.csproj --configuration Release
dotnet build Backend/Module/Identity/Identity.csproj --configuration Release
dotnet build Backend/Module/Premise/Premise.csproj --configuration Release
dotnet build Backend/Module/Contract/Contract.csproj --configuration Release
dotnet build Backend/Module/TicketAndNotification/TicketAndNotification.csproj --configuration Release
dotnet build Backend/Module/Payment/Payment.csproj --configuration Release
```

The Dockerfiles are under each service directory. Build with `Backend/` as the Docker context so
the `Shared` project is available, for example:

```bash
docker build -f Module/Gateway/Dockerfile -t property-manager-gateway:release Backend/
```

Repeat with the matching service Dockerfile and image name for the other five services.

## AWS request path

```text
Amplify frontend
  └─ HTTPS → public AWS load balancer → Gateway
                                  ├─ private HTTPS → Identity
                                  ├─ private HTTPS → Premise
                                  ├─ private HTTPS → Contract ── private HTTPS → Payment
                                  └─ private HTTPS → TicketAndNotification
```

Expose only Gateway through the public load balancer. Require HTTPS at that load balancer and
forward to the container on port `8080`. Gateway does not redirect HTTP itself because AWS
terminates TLS before the request reaches the container. The load balancer should redirect public
port 80 to 443.

Point Gateway's `ModuleUrls` values at private HTTPS service endpoints. Service modules consume
`X-Forwarded-Proto` and `X-Forwarded-For` before HTTPS checks, so TLS may terminate at a trusted
internal load balancer. The module apps trust forwarded headers; keep their task ingress private
and allow it only from the Gateway and the explicitly required internal callers. Do not expose
module task ports directly to the internet.

The Gateway allows the production Amplify origin by default. The allow list is configurable for
Amplify preview domains. SignalR notifications use the same cross-origin policy.

Set the Amplify environment values below to the public Gateway base URL, including `/api`:

```text
VITE_API_BASE_URL=https://<public-gateway-host>/api
VITE_IDENTITY_API_BASE_URL=https://<public-gateway-host>/api
```

If the chatbot backend is deployed separately, also set
`VITE_CHATBOT_API_BASE_URL=https://<public-chatbot-host>/api`. Do not point the frontend at the
private service URLs.

## Environment variables

Use the AWS service's secret/environment configuration rather than committing credentials. In
ASP.NET Core, nested settings use double underscores (`:` becomes `__`). For indexed arrays, use
`Cors__AllowedOrigins__0`, `Cors__AllowedOrigins__1`, and so on.

### Common runtime settings

| Variable | Used by | Required | Notes |
|---|---|---:|---|
| `ASPNETCORE_ENVIRONMENT` | All | Yes | Set to `Production`. |
| `ASPNETCORE_URLS` | All | Yes | Set to `http://+:8080` behind the TLS-terminating AWS load balancer. |
| `IdentityTest` | Identity, Premise, Contract, TicketAndNotification | Yes | MySQL/MariaDB connection string. This is a root configuration key, not `ConnectionStrings:IdentityTest`. |
| `ConnectionStrings__IdentityTest` | Payment | Yes | Same database connection string under `ConnectionStrings:IdentityTest`. |
| `INTERNAL_GATEWAY_API_KEY` | Gateway, Identity, Premise, Contract, TicketAndNotification | Yes | Use the same high-entropy secret in these services. It protects Gateway-to-service identity headers and internal calls. |

Shared caching uses ASP.NET Core `HybridCache` with its in-process memory cache. No Redis service or
`REDIS_CACHE` setting is required.

### Gateway

| Variable | Required | Example / purpose |
|---|---:|---|
| `Cors__AllowedOrigins__0` | Yes for production | `https://property-manager.amplify.app` |
| `ModuleUrls__Identity` | Yes | Private HTTPS base URL for Identity; Gateway requires HTTPS for token authorization. |
| `ModuleUrls__Contract` | Yes | Private HTTPS base URL for Contract. |
| `ModuleUrls__Premise` | Yes | Private HTTPS base URL for Premise. |
| `ModuleUrls__TicketAndNotification` | Yes | Private HTTPS base URL for TicketAndNotification. |
| `ModuleUrls__Payment` | Yes | Private HTTPS base URL for Payment. |
| `RateLimiting__PermitLimit` | No | Per client/API group write limit; default `20`. |
| `RateLimiting__WindowSeconds` | No | Rate-limit window; default `60`. |

Add additional origins with indexed settings, for example `Cors__AllowedOrigins__1` for an approved
Amplify preview origin. Keep the origin exact: scheme and host, with no path or trailing slash.

### Identity

| Variable | Required | Notes |
|---|---:|---|
| `Jwt__Issuer` | Yes | Must match the issuer configured for the application. |
| `Jwt__Audience` | Yes | Must match the audience used by the frontend session/API. |
| `Jwt__ExpirationHours` | No | Defaults to `12`. |
| `Jwt__KeyRotationHours` | No | Defaults to `12`. |
| `Jwt__RetiredKeyGraceHours` | No | Defaults to `1`. |
| `Jwt__Version` | No | Defaults to `1`. |
| `Google__ClientId` | If Google sign-in is enabled | Google OAuth client ID; configure the same client ID in Amplify as `VITE_GOOGLE_CLIENT_ID`. |

Identity signing keys are generated in process memory. Keep Identity at one running replica until
signing keys are persisted/shared across replicas; otherwise a token issued by one replica may not
validate on another.

### Premise

| Variable | Required | Notes |
|---|---:|---|
| `ChatbotCache__BaseUrl` | If premise changes must invalidate chatbot cache | Private base URL of the chatbot backend, for example `http://chatbot:8000`. Default is local development `http://localhost:8000`. |

### Contract

| Variable | Required | Notes |
|---|---:|---|
| `ModuleUrls__Premise` | Yes | Private HTTPS base URL for Premise synchronization. |
| `ModuleUrls__Payment` | Yes | Private HTTPS base URL for online payments. |
| `Frontend__BaseUrl` | Yes | `https://property-manager.amplify.app`; redirects VNPay results to ManagerSpace. |
| `EmailSettings__SmtpServer` | If contract email is enabled | SMTP host. |
| `EmailSettings__SmtpPort` | If contract email is enabled | Usually `587` for STARTTLS. |
| `EmailSettings__SmtpUsername` | If SMTP requires authentication | SMTP account name. |
| `EmailSettings__SmtpPassword` | If SMTP requires authentication | Store as a secret. |
| `Email__SecureSocketOptions` | No | Defaults to `StartTls`. |

### TicketAndNotification

No settings beyond the common database connection and `INTERNAL_GATEWAY_API_KEY` are required.
SignalR is exposed through Gateway at `/hubs/notifications`.

### Payment and VNPay sandbox

| Variable | Required | Notes |
|---|---:|---|
| `VNPAY__TmnCode` | Yes | Sandbox terminal code. |
| `VNPAY__HashSecret` | Yes | Sandbox signing secret; store as an AWS secret. |
| `VNPAY__CallbackUrl` | Yes | Public Gateway URL ending in `/api/payment/return`; VNPay's browser callback into Payment. |
| `VNPAY__CallerResultUrl` | Yes for invoice checkout | Public Gateway URL ending in `/api/invoice/payment-result`; Payment relays the browser here, then Contract redirects to the frontend. |
| `VNPAY__BaseUrl` | No | Keep sandbox URL `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`. |
| `VNPAY__Version` | No | Defaults to `2.1.0`. |
| `VNPAY__OrderType` | No | Defaults to `other`. |

Register the VNPay sandbox IPN URL as the public Gateway URL ending in `/api/payment/ipn`. Gateway
forwards this route to Payment. Keep `VNPAY__TmnCode`, `VNPAY__HashSecret`, `VNPAY__BaseUrl`, and
the VNPay portal account in sandbox mode; do not use production credentials for this deployment.
Payment's SQL schema (`payment_transaction` and `payment_outbox`) must be applied to the configured
database before starting Payment.

## Database and operational notes

- All modules currently connect to the existing shared MySQL/MariaDB database. Set each connection
  string to the AWS database endpoint, database name, user, and secret. Confirm the chosen server
  version supports the repository SQL scripts' `uuid_v7()` defaults.
- Put the database and service tasks in private subnets/security groups. Only Gateway should accept
  public application traffic; VNPay callbacks reach the public Gateway routes above.
- Set `VITE_API_BASE_URL` and `VITE_IDENTITY_API_BASE_URL` in Amplify build environment variables,
  then trigger a new frontend build so Vite embeds those values.
- `VITE_GOOGLE_CLIENT_ID` is public frontend configuration; the backend Google client ID is
  `Google__ClientId`. Register the Amplify domain in the Google OAuth authorized origins.
- Do not commit connection strings, SMTP passwords, `INTERNAL_GATEWAY_API_KEY`, or VNPay secrets.
