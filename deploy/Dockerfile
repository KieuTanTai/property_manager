ARG PROJECT=Module/Identity/Identity.csproj
ARG APP_DLL=Identity

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
ARG PROJECT
WORKDIR /src
COPY . .
RUN dotnet publish "$PROJECT" --configuration Release --output /app/publish /p:UseAppHost=false \
    && if [ "$PROJECT" = "Module/Contract/Contract.csproj" ]; then \
        sed -i -E 's/("SmtpUsername"[[:space:]]*:[[:space:]]*)".*"/\1""/' /app/publish/appsettings.json; \
        sed -i -E 's/("SmtpPassword"[[:space:]]*:[[:space:]]*)".*"/\1""/' /app/publish/appsettings.json; \
    fi

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
ARG APP_DLL
ENV APP_DLL=${APP_DLL}
WORKDIR /app
EXPOSE 8443 8080
COPY --from=build /app/publish .
USER $APP_UID
ENTRYPOINT ["sh", "-c", "exec dotnet \"$APP_DLL.dll\""]
