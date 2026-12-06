FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Shared/Shared.csproj Shared/
COPY Module/Contract/Contract.csproj Module/Contract/
RUN dotnet restore Module/Contract/Contract.csproj
COPY Shared/ Shared/
COPY Module/Contract/ Module/Contract/
RUN dotnet publish Module/Contract/Contract.csproj -c Release -o /app/publish /p:UseAppHost=false \
    && sed -i -E 's/("SmtpUsername"[[:space:]]*:[[:space:]]*)".*"/\1""/' /app/publish/appsettings.json \
    && sed -i -E 's/("SmtpPassword"[[:space:]]*:[[:space:]]*)".*"/\1""/' /app/publish/appsettings.json

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
EXPOSE 8080 8443
COPY --from=build /app/publish .
USER $APP_UID
ENTRYPOINT ["dotnet", "Contract.dll"]
