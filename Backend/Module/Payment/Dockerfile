FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Shared/Shared.csproj Shared/
COPY Module/Payment/Payment.csproj Module/Payment/
RUN dotnet restore Module/Payment/Payment.csproj
COPY Shared/ Shared/
COPY Module/Payment/ Module/Payment/
RUN dotnet publish Module/Payment/Payment.csproj -c Release -o /app/publish /p:UseAppHost=false \
    && mkdir -p /https \
    && dotnet dev-certs https -ep /https/payment.pfx -p paymentdev \
    && chmod 644 /https/payment.pfx

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
EXPOSE 8080 8081
COPY --from=build /app/publish .
COPY --from=build /https/payment.pfx /https/payment.pfx
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl --fail --silent --show-error http://127.0.0.1:8080/health || exit 1
USER $APP_UID
ENTRYPOINT ["dotnet", "Payment.dll"]
