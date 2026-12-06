FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Shared/Shared.csproj Shared/
COPY Module/Gateway/Gateway.csproj Module/Gateway/
RUN dotnet restore Module/Gateway/Gateway.csproj
COPY Shared/ Shared/
COPY Module/Gateway/ Module/Gateway/
RUN dotnet publish Module/Gateway/Gateway.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
EXPOSE 8080 8443
COPY --from=build /app/publish .
USER $APP_UID
ENTRYPOINT ["dotnet", "Gateway.dll"]
