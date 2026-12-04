FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Shared/Shared.csproj Shared/
COPY Module/TicketAndNotification/TicketAndNotification.csproj Module/TicketAndNotification/
RUN dotnet restore Module/TicketAndNotification/TicketAndNotification.csproj
COPY Shared/ Shared/
COPY Module/TicketAndNotification/ Module/TicketAndNotification/
RUN dotnet publish Module/TicketAndNotification/TicketAndNotification.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
EXPOSE 8080 8443
COPY --from=build /app/publish .
USER $APP_UID
ENTRYPOINT ["dotnet", "TicketAndNotification.dll"]
