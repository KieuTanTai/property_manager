FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Shared/Shared.csproj Shared/
COPY Module/Identity/Identity.csproj Module/Identity/
RUN dotnet restore Module/Identity/Identity.csproj
COPY Shared/ Shared/
COPY Module/Identity/ Module/Identity/
RUN dotnet publish Module/Identity/Identity.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
EXPOSE 8080 8443
COPY --from=build /app/publish .
USER $APP_UID
ENTRYPOINT ["dotnet", "Identity.dll"]
