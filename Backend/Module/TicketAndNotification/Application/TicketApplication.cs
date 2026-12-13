using Shared.Enum;
using Shared.Interfaces;
using Shared.Logging;
using Shared.Messaging;
using TicketAndNotification.Interfaces.Application;
using TicketAndNotification.Interfaces.Repository;
using TicketAndNotification.Models.Ticket;

namespace TicketAndNotification.Application
{
    public class TicketApplication(
        IUnitOfWork unitOfWork,
        ITicketRepository ticketRepository,
        ILogger<TicketApplication> logger,
        ILogPool logPool,
        IRabbitMqPublisher rabbitPublisher) : ITicketApplication
    {
        private const string Module = "TicketAndNotification";

        private const string Layer = "Application";

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<TicketApplication> _logger = logger;

        private readonly IRabbitMqPublisher _rabbit = rabbitPublisher;

        private readonly ITicketRepository _ticketRepository = ticketRepository;

        private readonly IUnitOfWork _unitOfWork = unitOfWork;

        public async Task<TicketModel> CreateCustomerContractEndRequestAsync(Guid contractId, Guid accountId,
            string action, string? reason,
            CancellationToken cancellationToken = default)
        {
            if (contractId == Guid.Empty || accountId == Guid.Empty)
            {
                throw new ArgumentException("Contract and account ids are required.");
            }
            if (action is not ("Cancel" or "Terminate"))
            {
                throw new ArgumentException("Contract request action is invalid.", nameof(action));
            }

            var customerMessage = reason?.Trim() ?? string.Empty;
            var actionMessage = action == "Terminate" ? "yêu cầu chấm dứt hợp đồng" : "yêu cầu hủy hợp đồng";
            var content = $"{contractId} - {actionMessage} \nlý do: {customerMessage}";
            if (content.Length > 255)
            {
                throw new ArgumentException("Lý do yêu cầu quá dài.", nameof(reason));
            }

            var ticket = new TicketModel(accountId, content, ETicketType.Complaint);
            await _ticketRepository.AddAsync(ticket, cancellationToken);
            await SaveChangesOrThrowAsync("create contract request ticket", cancellationToken);
            return ticket;
        }

        #region GET

        public Task<IReadOnlyList<TicketModel>> GetAllAsync(
            CancellationToken cancellationToken = default)
        {
            return _ticketRepository.GetAllAsync(cancellationToken);
        }

        public Task<TicketModel?> GetByIdAsync(
            Guid ticketId,
            CancellationToken cancellationToken = default)
        {
            return _ticketRepository.GetByIdAsync(ticketId, cancellationToken);
        }

        public Task<IReadOnlyList<TicketModel>> GetByIdsAsync(
            IEnumerable<Guid> ticketIds,
            CancellationToken cancellationToken = default)
        {
            return _ticketRepository.GetByIdsAsync(ticketIds, cancellationToken);
        }

        public Task<IReadOnlyList<TicketModel>> GetByAccountIdAsync(
            Guid accountId,
            CancellationToken cancellationToken = default)
        {
            return _ticketRepository.GetByAccountIdAsync(accountId, cancellationToken);
        }

        public Task<IReadOnlyList<TicketModel>> GetByTypeAsync(
            ETicketType type,
            CancellationToken cancellationToken = default)
        {
            return _ticketRepository.GetByTypeAsync(type, cancellationToken);
        }

        public Task<IReadOnlyList<TicketModel>> GetByIsResolvedAsync(
            bool isResolved,
            CancellationToken cancellationToken = default)
        {
            return _ticketRepository.GetByIsResolvedAsync(isResolved, cancellationToken);
        }

        public Task<string?> GetContentByIdAsync(
            Guid ticketId,
            CancellationToken cancellationToken = default)
        {
            return _ticketRepository.GetContentByIdAsync(ticketId, cancellationToken);
        }

        #endregion

        #region POST

        public async Task<TicketModel> AddAsync(
            TicketModel ticket,
            CancellationToken cancellationToken = default)
        {
            ThrowIfInvalidTicketModel(ticket);
            _logger.LogLayerDebug(_logPool, Module, Layer,
                "Ticket creation operation started.");
            await _ticketRepository.AddAsync(ticket, cancellationToken);
            await SaveChangesOrThrowAsync("create ticket", cancellationToken);
            PublishTicketEvent(ticket, "TICKET_CREATED");
            _logger.LogLayerInformation(_logPool, Module, Layer,
                "Ticket creation completed.");
            return ticket;
        }

        public async Task<int> AddRangeAsync(
            IEnumerable<TicketModel> tickets,
            CancellationToken cancellationToken = default)
        {
            var ticketModels = RequireItems(tickets, nameof(tickets));
            ticketModels.ForEach(ticketModel => ThrowIfInvalidTicketModel(ticketModel));
            _logger.LogLayerDebug(_logPool, Module, Layer,
                "Ticket range creation operation started.");
            await _ticketRepository.AddRangeAsync(ticketModels, cancellationToken);
            var affectedRows = await SaveChangesOrThrowAsync(
                "create tickets", cancellationToken);
            _logger.LogLayerInformation(_logPool, Module, Layer,
                "Ticket range creation completed.");
            return affectedRows;
        }

        #endregion

        #region UPDATE

        public async Task<TicketModel> UpdateAsync(
            TicketModel ticket,
            CancellationToken cancellationToken = default)
        {
            ThrowIfInvalidTicketModel(ticket, true);
            _logger.LogLayerDebug(_logPool, Module, Layer,
                "Ticket update operation started.");
            await _ticketRepository.UpdateAsync(ticket, cancellationToken);
            await SaveChangesOrThrowAsync("update ticket", cancellationToken);
            PublishTicketEvent(ticket, "TICKET_UPDATED");
            _logger.LogLayerInformation(_logPool, Module, Layer,
                "Ticket update completed.");
            return ticket;
        }

        public async Task<int> UpdateRangeAsync(
            IEnumerable<TicketModel> tickets,
            CancellationToken cancellationToken = default)
        {
            var ticketModels = RequireItems(tickets, nameof(tickets));
            ticketModels.ForEach(ticketModel => ThrowIfInvalidTicketModel(ticketModel, true));
            _logger.LogLayerDebug(_logPool, Module, Layer,
                "Ticket range update operation started.");
            _ticketRepository.UpdateRange(ticketModels, cancellationToken);
            var affectedRows = await SaveChangesOrThrowAsync(
                "update tickets", cancellationToken);
            _logger.LogLayerInformation(_logPool, Module, Layer,
                "Ticket range update completed.");
            return affectedRows;
        }

        #endregion

        #region PRIVATE

        private void PublishTicketEvent(TicketModel ticket, string eventType)
        {
            var eventId = Guid.NewGuid();
            var message = new
            {
                eventId, eventType, ticketId = ticket.TicketId,
                accountId = ticket.TicketAccountId, ticketType = ticket.TicketType.ToString(),
                resolved = ticket.TicketIsResolved,
                occurredAtEpochMillis = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
            };
            try
            {
                var key = eventType == "TICKET_CREATED" ? "ticket.event.created" : "ticket.event.updated";
                _rabbit.Publish("tickets.events", key, message, eventId.ToString());
            }
            catch (Exception exception)
            {
                _logger.LogError(exception, "Could not publish ticket event after save. TicketId={TicketId}", ticket.TicketId);
            }
        }

        private async Task<int> SaveChangesOrThrowAsync(
            string operation,
            CancellationToken cancellationToken)
        {
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows != 0)
            {
                return affectedRows;
            }
            var exception = new InvalidOperationException(
                $"Ticket persistence returned zero affected rows while attempting to {operation}.");
            _logger.LogLayerError(_logPool, Module, Layer, exception,
                $"Ticket operation failed to {operation}.");
            throw exception;
        }

        private List<TicketModel> RequireItems(
            IEnumerable<TicketModel> tickets,
            string parameterName)
        {
            var ticketModels = tickets.ToList();
            if (ticketModels.Count != 0)
            {
                return ticketModels;
            }
            var exception = new ArgumentException(
                "Ticket collection cannot be empty.", parameterName);
            _logger.LogLayerWarning(_logPool, Module, Layer,
                "Ticket batch operation rejected because the collection is empty.");
            throw exception;
        }

        private static void ThrowIfInvalidTicketModel(TicketModel ticket, bool requireId = false)
        {
            ArgumentNullException.ThrowIfNull(ticket);
            if (requireId && ticket.TicketId == Guid.Empty)
            {
                throw new ArgumentException("Ticket id is required.", nameof(ticket));
            }
            if (ticket.TicketAccountId == Guid.Empty)
            {
                throw new ArgumentException("Ticket account id is required.", nameof(ticket));
            }
            if (string.IsNullOrWhiteSpace(ticket.TicketContent) || ticket.TicketContent.Length > 255)
            {
                throw new ArgumentException("Ticket content is required and must not exceed 255 characters.", nameof(ticket));
            }
            if (!Enum.IsDefined(ticket.TicketType))
            {
                throw new ArgumentException("Ticket type is invalid.", nameof(ticket));
            }
        }

        #endregion
    }
}