using Contract.Interfaces.IApplication;
using Contract.Interfaces.IRepository;
using Contract.Interfaces.Services;
using Contract.Models.Contract;
using Contract.Models.Regulation;
using Contract.Utils.Enum;
using Shared.Interfaces;
using Shared.Logging;
using Shared.Persistence.Record;

namespace Contract.Application
{
    public class ContractApplication(
        IUnitOfWork unitOfWork,
        IContractRepository contractRepository,
        IContractRegulationRepository contractRegulationRepository,
        IRegulationRepository regulationRepository,
        IContractPremiseSyncClient premiseSyncClient,
        ILogger<ContractApplication> logger,
        ILogPool logPool)
        : IContractApplication
    {
        private const string Module = "Contract";

        private const string Layer = "Application";

        private readonly IContractRegulationRepository _contractRegulationRepository = contractRegulationRepository;

        private readonly IContractRepository _contractRepository = contractRepository;

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<ContractApplication> _logger = logger;

        private readonly IContractPremiseSyncClient _premiseSyncClient = premiseSyncClient;

        private readonly IRegulationRepository _regulationRepository = regulationRepository;

        private readonly IUnitOfWork _unitOfWork = unitOfWork;

        #region CREATE

        public async Task<ContractModel> AddContractAsync(ContractModel contract,
            IReadOnlyCollection<Guid>? regulationIds = null,
            IReadOnlyCollection<Guid>? premiseIds = null,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Creating contract.");

            var regulations = await ResolveRegulationsAsync(regulationIds, true, cancellationToken);
            await _contractRepository.AddAsync(contract, cancellationToken);

            if (regulations.Count > 0)
            {
                await _contractRegulationRepository.AddRangeAsync([
                    .. regulations.Select(regulation => new ContractRegulationModel(regulation.RegulationId,
                        contract.ContractId))
                ], cancellationToken);
            }

            await SaveChangesOrThrowAsync("create", cancellationToken);
            if (premiseIds is null || premiseIds.Count == 0) throw new ArgumentException("At least one premise must be selected.", nameof(premiseIds));
            var rentalPrice = await _premiseSyncClient.AssignPremisesAsync(contract.ContractId, premiseIds, cancellationToken);
            contract.SetContractRentalPrice(rentalPrice);
            await _contractRepository.UpdateAsync(contract, cancellationToken);
            await SaveChangesOrThrowAsync("set premise rental price", cancellationToken);
            contract.SetContractRegulations(regulations);
            _logger.LogLayerInformation(_logPool, Module, Layer, "Contract created.");
            return contract;
        }

        #endregion

        #region UPDATE

        public async Task<ContractModel> UpdateContractAsync(ContractModel contract,
            IReadOnlyCollection<Guid>? regulationIds = null,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Updating contract.");
            await _contractRepository.UpdateAsync(contract, cancellationToken);

            // Null means leave associations unchanged; an empty collection removes all regulations.
            IReadOnlyList<RegulationModel>? regulations = null;
            if (regulationIds is not null)
            {
                regulations = await ResolveRegulationsAsync(regulationIds, false, cancellationToken);
                await _contractRegulationRepository.DeleteByContractIdAsync(contract.ContractId, cancellationToken);
                if (regulations.Count > 0)
                {
                    await _contractRegulationRepository.AddRangeAsync([
                        .. regulations.Select(regulation => new ContractRegulationModel(regulation.RegulationId,
                            contract.ContractId))
                    ], cancellationToken);
                }
            }

            await SaveChangesOrThrowAsync("update", cancellationToken);
            var premiseStatus = contract.ContractStatus switch
            {
                EContractStatus.PendingApproval or EContractStatus.PendingSignature => "Pending",
                EContractStatus.Signed => "Rented",
                EContractStatus.Canceled or EContractStatus.Expired => "Available",
                EContractStatus.Terminated => "Available",
                _ => null,
            };
            if (premiseStatus is not null)
                await _premiseSyncClient.SetPremisesStatusAsync(contract.ContractId, premiseStatus, cancellationToken);

            if (regulations is not null)
            {
                contract.SetContractRegulations(regulations);
            }
            _logger.LogLayerInformation(_logPool, Module, Layer, "Contract updated.");
            return contract;
        }

        #endregion

        #region TERMINATED

        public async Task<int> TerminateContractAsync(Guid contractId, DateTime terminationDate,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Terminating contract.");
            await _contractRepository.SoftDeleteAsync(contractId, terminationDate, cancellationToken);
            var affectedRows = await SaveChangesOrThrowAsync("terminate", cancellationToken);
            try
            {
                await _premiseSyncClient.ReleasePremisesAsync(contractId, cancellationToken);
            }
            catch (HttpRequestException exception)
            {
                _logger.LogError(exception,
                    "Contract {ContractId} was terminated but its premises could not be released; reconciliation will retry",
                    contractId);
                throw new InvalidOperationException(
                    "Contract was terminated, but its premises could not be released. The lifecycle worker will retry.",
                    exception);
            }
            catch (InvalidOperationException exception)
            {
                _logger.LogError(exception,
                    "Contract {ContractId} was terminated but premise release is not configured; reconciliation will retry",
                    contractId);
                throw new InvalidOperationException(
                    "Contract was terminated, but premise release is not configured. The lifecycle worker will retry.",
                    exception);
            }

            return affectedRows;
        }

        #endregion

        #region GET

        public async Task<RecordBaseCursorPage<ContractModel>> GetApplyPagingAsync(Guid? cursor, int pageSize,
            bool isGetViolations = false, bool isGetInvoices = false,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading contract page with navigation properties.");
            var result = await _contractRepository.GetApplyPagingAsync(cursor, pageSize,
                isGetViolations, isGetInvoices, true,
                cancellationToken);
            _logger.LogLayerInformation(_logPool, Module, Layer, $"Contract page loaded: {result.Items.Count} records.");
            return result;
        }

        public async Task<RecordBaseCursorPage<ContractModel>> GetApplyPagingByContractStatusAsync(Guid? cursor,
            int pageSize, EContractStatus status, bool isGetViolations = false, bool isGetInvoices = false,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading contract page by status.");
            var result = await _contractRepository.GetApplyPagingByStatusAsync(cursor, pageSize,
                isGetViolations, isGetInvoices, true, status,
                cancellationToken);
            _logger.LogLayerInformation(_logPool, Module, Layer, $"Contract page by status loaded: {result.Items.Count} records.");
            return result;
        }

        public async Task<ContractModel?> GetByContractIdAsync(Guid contractId, bool isGetViolations = false,
            bool isGetInvoices = false, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading contract by id with navigation properties.");
            var result = await _contractRepository.GetContractAndNavigationByIdAsync(contractId,
                isGetViolations, isGetInvoices, true, cancellationToken);
            _logger.LogLayerInformation(_logPool, Module, Layer, $"Contract by id loaded: {result?.ContractId}.");
            return result;
        }

        #endregion

        #region PRIVATE

        private async Task<IReadOnlyList<RegulationModel>> ResolveRegulationsAsync(
            IReadOnlyCollection<Guid>? regulationIds, bool useAllWhenEmpty, CancellationToken cancellationToken)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer,
                "Resolving regulations for contract operation.");
            var allRegulations = regulationIds is null || useAllWhenEmpty && regulationIds.Count == 0;
            var regulations = allRegulations
                ? await _regulationRepository.GetAllAsync(cancellationToken)
                : await _regulationRepository.GetByIdsAsync(regulationIds!, cancellationToken);

            if (allRegulations)
            {
                _logger.LogLayerInformation(_logPool, Module, Layer,
                    $"Regulations resolved: {regulations.Count} records.");
                return regulations;
            }
            var requestedIds = regulationIds!.Distinct().ToHashSet();
            if (regulations.Count != requestedIds.Count)
            {
                throw new ArgumentException("One or more regulation ids were not found.", nameof(regulationIds));
            }
            _logger.LogLayerInformation(_logPool, Module, Layer,
                $"Requested regulations resolved: {regulations.Count} records.");
            return regulations;
        }

        private async Task<int> SaveChangesOrThrowAsync(string operation, CancellationToken cancellationToken)
        {
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows > 0)
            {
                _logger.LogLayerInformation(_logPool, Module, Layer, $"Contract {operation} successful. Affected rows: {affectedRows}.");
                return affectedRows;
            }

            var exception = new InvalidOperationException($"Failed to {operation} contract.");
            _logger.LogLayerError(_logPool, Module, Layer, exception, $"Contract {operation} failed.");
            throw exception;
        }

        #endregion
    }
}