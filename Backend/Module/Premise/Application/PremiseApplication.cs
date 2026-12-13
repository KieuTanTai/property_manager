using Premise.Interfaces.IApplication;
using Premise.Interfaces.IRepository.BusinessType;
using Premise.Interfaces.IRepository.Location;
using Premise.Interfaces.IRepository.Premise;
using Premise.Interfaces.Services;
using Premise.Models.Business;
using Premise.Models.Premise;
using Shared.Enum;
using Shared.Interfaces;
using Shared.Logging;
using Shared.Persistence.Record;

namespace Premise.Application
{
    public class PremiseApplication(
        ILogger<PremiseApplication> logger,
        ILogPool logPool,
        IPremiseRepository premiseRepository,
        IPremiseMediaRepository premiseMediaRepository,
        ILocationRepository locationRepository,
        IBusinessTypeRepository businessTypeRepository,
        IPremiseBusinessTypeRepository premiseBusinessTypeRepository,
        IRentedPremiseRepository rentedPremiseRepository,
        IChatbotPremiseCacheInvalidator chatbotPremiseCacheInvalidator,
        IUnitOfWork unitOfWork) : IPremiseApplication
    {
        private const string Module = "Premise";

        private const string Layer = "Application";

        private readonly IBusinessTypeRepository _businessTypeRepository = businessTypeRepository;

        private readonly IChatbotPremiseCacheInvalidator _chatbotPremiseCacheInvalidator = chatbotPremiseCacheInvalidator;

        private readonly ILocationRepository _locationRepository = locationRepository;

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<PremiseApplication> _logger = logger;

        private readonly IPremiseBusinessTypeRepository _premiseBusinessTypeRepository = premiseBusinessTypeRepository;

        private readonly IPremiseMediaRepository _premiseMediaRepository = premiseMediaRepository;

        private readonly IPremiseRepository _premiseRepository = premiseRepository;

        private readonly IRentedPremiseRepository _rentedPremiseRepository = rentedPremiseRepository;

        private readonly IUnitOfWork _unitOfWork = unitOfWork;

        public async Task<IReadOnlyList<PremiseModel>> GetAllAsync(
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading all premises.");
            var result = await _premiseRepository.GetAllAsync(cancellationToken);
            if (result.Count != 0)
            {
                return result;
            }

            var exception = new InvalidOperationException("No premises found.");
            _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise list request failed because no premises were found.");
            throw exception;
        }

        public async Task<PremiseModel> GetByIdAsync(
            Guid premiseId,
            CancellationToken cancellationToken = default)
        {
            if (premiseId == Guid.Empty)
            {
                var exception = new ArgumentException("Premise id is required.", nameof(premiseId));
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise lookup rejected because the id is missing.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premise by id.");
            var result = await _premiseRepository.GetByIdAsync(premiseId, cancellationToken);
            if (result is not null)
            {
                return result;
            }

            var notFoundException = new KeyNotFoundException($"Premise not found: {premiseId}.");
            _logger.LogLayerError(
                _logPool, Module, Layer, notFoundException,
                "Premise lookup failed because the premise was not found.");
            throw notFoundException;
        }

        public async Task<PremiseModel> GetByNameAsync(
            string premiseName,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(premiseName))
            {
                var exception = new ArgumentException("Premise name is required.", nameof(premiseName));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise lookup rejected because the name is missing.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premise by name.");
            return await _premiseRepository.GetPremiseByNameAsync(premiseName, cancellationToken);
        }

        public async Task<PremiseModel> GetDetailsByIdAsync(
            Guid premiseId,
            bool includeMedia = true,
            bool includeBusinessTypes = true,
            CancellationToken cancellationToken = default)
        {
            if (premiseId == Guid.Empty)
            {
                var exception = new ArgumentException("Premise id is required.", nameof(premiseId));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise details lookup rejected because the id is missing.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premise details.");
            var premise = await _premiseRepository.GetPremiseAndNavigationByIdAsync(
                premiseId,
                true,
                includeMedia,
                includeBusinessTypes,
                cancellationToken);
            if (premise is not null)
            {
                return premise;
            }

            var notFoundException = new KeyNotFoundException($"Premise not found: {premiseId}.");
            _logger.LogLayerError(
                _logPool, Module, Layer, notFoundException,
                "Premise details lookup failed because the premise was not found.");
            throw notFoundException;
        }

        public async Task<IReadOnlyList<PremiseModel>> GetByFloorAsync(
            int floor,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premises by floor.");
            return await _premiseRepository.GetPremisesByFloorAsync(floor, cancellationToken);
        }

        public async Task<IReadOnlyList<PremiseModel>> GetByLocationIdAsync(
            Guid locationId,
            CancellationToken cancellationToken = default)
        {
            if (locationId == Guid.Empty)
            {
                var exception = new ArgumentException("Location id is required.", nameof(locationId));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise lookup rejected because the location id is missing.");
                throw exception;
            }

            if (!await _locationRepository.ExistsAsync(locationId, cancellationToken))
            {
                var exception = new KeyNotFoundException($"Location not found: {locationId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise lookup failed because the location was not found.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premises by location.");
            return await _premiseRepository.GetPremisesByLocationIdAsync(locationId, cancellationToken);
        }

        public async Task<RecordBaseCursorPage<PremiseModel>> GetApplyPagingAsync(
            Guid? cursor,
            int pageSize,
            CancellationToken cancellationToken = default)
        {
            if (pageSize <= 0)
            {
                var exception = new ArgumentException("Page size must be greater than 0.", nameof(pageSize));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise paging rejected because the page size is invalid.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premise page.");
            var result = await _premiseRepository.GetApplyPagingAsync(cursor, pageSize, cancellationToken);
            if (result.Items.Count != 0)
            {
                return result;
            }

            var notFoundException = new InvalidOperationException("No premises found for the requested page.");
            _logger.LogLayerError(
                _logPool, Module, Layer, notFoundException,
                "Premise paging failed because no premises were found.");
            throw notFoundException;
        }

        public async Task<RecordBaseCursorPage<PremiseModel>> GetApplyPagingByStatusAsync(
            Guid? cursor,
            int pageSize,
            EPremiseStatus status,
            CancellationToken cancellationToken = default)
        {
            if (pageSize <= 0)
            {
                var exception = new ArgumentException("Page size must be greater than 0.", nameof(pageSize));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise status paging rejected because the page size is invalid.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premise page by status.");
            var result = await _premiseRepository.GetApplyPagingByStatusAsync(cursor, pageSize, status, cancellationToken);
            if (result.Items.Count != 0)
            {
                return result;
            }

            var notFoundException = new InvalidOperationException("No premises found for the requested status.");
            _logger.LogLayerError(
                _logPool, Module, Layer, notFoundException,
                "Premise status paging failed because no premises were found.");
            throw notFoundException;
        }

        public async Task<RecordBaseCursorPage<PremiseModel>> GetApplyPagingByNameAsync(
            Guid? cursor,
            int pageSize,
            string premiseName,
            CancellationToken cancellationToken = default)
        {
            if (pageSize <= 0)
            {
                var exception = new ArgumentException("Page size must be greater than 0.", nameof(pageSize));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise name paging rejected because the page size is invalid.");
                throw exception;
            }

            if (string.IsNullOrWhiteSpace(premiseName))
            {
                var exception = new ArgumentException("Premise name is required.", nameof(premiseName));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise name paging rejected because the name is missing.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premise page by name.");
            return await _premiseRepository.GetApplyPagingByNameAsync(
                cursor, pageSize, premiseName, cancellationToken);
        }

        public async Task<PremiseModel> AddAsync(
            PremiseModel premise,
            CancellationToken cancellationToken = default)
        {
            premise.SetPremiseArea(premise.PremiseArea);
            _logger.LogLayerDebug(_logPool, Module, Layer, "Adding premise.");

            if (premise.PremiseStatus == EPremiseStatus.Deleted)
            {
                throw new ArgumentException("A premise cannot be created as deleted.", nameof(premise));
            }

            if (premise.PremiseLocationId == Guid.Empty)
            {
                var exception = new ArgumentException(
                    "Location id is required.", nameof(premise.PremiseLocationId));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise creation rejected because the location id is missing.");
                throw exception;
            }

            if (!await _locationRepository.ExistsAsync(premise.PremiseLocationId, cancellationToken))
            {
                var exception = new KeyNotFoundException(
                    $"Location not found: {premise.PremiseLocationId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise creation rejected because its location was not found.");
                throw exception;
            }

            await _premiseRepository.AddAsync(premise, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows == 0)
            {
                var exception = new InvalidOperationException("Failed to add premise.");
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise creation failed.");
                throw exception;
            }

            _logger.LogLayerInformation(_logPool, Module, Layer, "Premise created.");
            return premise;
        }

        public async Task<PremiseModel> UpdateAsync(
            PremiseModel premise,
            CancellationToken cancellationToken = default)
        {
            if (premise.PremiseId == Guid.Empty)
            {
                var exception = new ArgumentException("Premise id is required.", nameof(premise));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise update rejected because the id is missing.");
                throw exception;
            }

            if (premise.PremiseStatus == EPremiseStatus.Deleted)
            {
                throw new ArgumentException("Use the delete operation to delete a premise.", nameof(premise));
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Updating premise.");
            var existingPremise = await _premiseRepository.GetTrackedByIdAsync(
                premise.PremiseId, cancellationToken);
            if (existingPremise is null)
            {
                var exception = new KeyNotFoundException($"Premise not found: {premise.PremiseId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise update failed because the premise was not found.");
                throw exception;
            }

            var wasAvailable = existingPremise.PremiseStatus == EPremiseStatus.Available;

            if (premise.PremiseLocationId == Guid.Empty)
            {
                var exception = new ArgumentException(
                    "Location id is required.", nameof(premise));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise update rejected because the location id is missing.");
                throw exception;
            }

            if (!await _locationRepository.ExistsAsync(premise.PremiseLocationId, cancellationToken))
            {
                var exception = new KeyNotFoundException(
                    $"Location not found: {premise.PremiseLocationId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise update rejected because its location was not found.");
                throw exception;
            }

            try
            {
                existingPremise.SetPremiseName(premise.PremiseName);
                existingPremise.SetPremiseBasePrice(premise.PremiseBasePrice);
                existingPremise.SetPremiseLocationId(premise.PremiseLocationId);
                existingPremise.SetPremiseStatus(premise.PremiseStatus);
                existingPremise.SetPremisePosition(premise.PremisePosition);
                existingPremise.SetPremiseFloor(premise.PremiseFloor);
                existingPremise.SetPremiseArea(premise.PremiseArea);
                if (premise.PremiseDescription is null)
                {
                    existingPremise.ClearPremiseDescription();
                }
                else
                {
                    existingPremise.SetPremiseDescription(premise.PremiseDescription);
                }
            }
            catch (ArgumentException exception)
            {
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise update rejected because one or more fields are invalid.");
                throw;
            }

            await _premiseRepository.UpdateAsync(existingPremise, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows == 0)
            {
                var exception = new InvalidOperationException("Failed to update premise.");
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise update failed.");
                throw exception;
            }

            if (wasAvailable && existingPremise.PremiseStatus != EPremiseStatus.Available)
            {
                await _chatbotPremiseCacheInvalidator.RemovePremisesAsync([existingPremise.PremiseId], cancellationToken);
            }

            _logger.LogLayerInformation(_logPool, Module, Layer, "Premise updated.");
            return existingPremise;
        }

        public async Task DeleteAsync(
            Guid premiseId,
            CancellationToken cancellationToken = default)
        {
            if (premiseId == Guid.Empty)
            {
                var exception = new ArgumentException("Premise id is required.", nameof(premiseId));
                _logger.LogLayerError(_logPool, Module, Layer, exception,
                    "Premise deletion rejected because the id is missing.");
                throw exception;
            }

            var premise = await _premiseRepository.GetTrackedByIdAsync(premiseId, cancellationToken);
            if (premise is null)
            {
                var exception = new KeyNotFoundException($"Premise not found: {premiseId}.");
                _logger.LogLayerError(_logPool, Module, Layer, exception,
                    "Premise deletion failed because the premise was not found.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Deleting premise.");

            var rentals = await _rentedPremiseRepository.GetByPremiseIdAsync(
                premiseId, cancellationToken);
            if (rentals.Count > 0)
            {
                throw new InvalidOperationException(
                    $"Premise cannot be deleted while it is linked to a rental contract: {premiseId}.");
            }

            var wasAvailable = premise.PremiseStatus == EPremiseStatus.Available;
            premise.SetPremiseStatus(EPremiseStatus.Deleted);
            await _premiseRepository.UpdateAsync(premise, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows == 0)
            {
                var exception = new InvalidOperationException("Failed to delete premise.");
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise deletion failed.");
                throw exception;
            }

            if (wasAvailable)
            {
                await _chatbotPremiseCacheInvalidator.RemovePremisesAsync([premise.PremiseId], cancellationToken);
            }

            _logger.LogLayerInformation(_logPool, Module, Layer, "Premise soft-deleted.");
        }

        public async Task<PremiseMediaModel> AddImageAsync(
            Guid premiseId,
            string imageUrl,
            CancellationToken cancellationToken = default)
        {
            if (premiseId == Guid.Empty)
            {
                var exception = new ArgumentException("Premise id is required.", nameof(premiseId));
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise image creation rejected because the premise id is missing.");
                throw exception;
            }

            if (string.IsNullOrWhiteSpace(imageUrl))
            {
                var exception = new ArgumentException("Image URL is required.", nameof(imageUrl));
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise image creation rejected because the image URL is missing.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Adding image to premise.");
            if (!await _premiseRepository.ExistsAsync(premiseId, cancellationToken))
            {
                var exception = new KeyNotFoundException($"Premise not found: {premiseId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise image creation failed because the premise was not found.");
                throw exception;
            }

            var image = new PremiseMediaModel(premiseId, imageUrl);
            await _premiseMediaRepository.AddAsync(image, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows == 0)
            {
                var exception = new InvalidOperationException("Failed to add image to premise.");
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise image creation failed.");
                throw exception;
            }

            _logger.LogLayerInformation(_logPool, Module, Layer, "Image added to premise.");
            return image;
        }

        public async Task<PremiseMediaModel> UpdateImageAsync(
            Guid premiseId,
            int imageId,
            string imageUrl,
            CancellationToken cancellationToken = default)
        {
            if (premiseId == Guid.Empty)
            {
                var exception = new ArgumentException("Premise id is required.", nameof(premiseId));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise image update rejected because the premise id is missing.");
                throw exception;
            }

            if (imageId <= 0)
            {
                var exception = new ArgumentException("Image id must be greater than zero.", nameof(imageId));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise image update rejected because the image id is invalid.");
                throw exception;
            }

            if (string.IsNullOrWhiteSpace(imageUrl))
            {
                var exception = new ArgumentException("Image URL is required.", nameof(imageUrl));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise image update rejected because the image URL is missing.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Updating premise image.");
            var image = await _premiseMediaRepository.GetTrackedByIdAsync(imageId, cancellationToken);
            if (image is null)
            {
                var exception = new KeyNotFoundException($"Premise image not found: {imageId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise image update failed because the image was not found.");
                throw exception;
            }

            if (image.PremiseMediaPremiseId != premiseId)
            {
                var exception = new KeyNotFoundException(
                    $"Premise image {imageId} does not belong to premise {premiseId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise image update rejected because the image belongs to another premise.");
                throw exception;
            }

            image.SetPremiseMediaImageUrl(imageUrl);
            await _premiseMediaRepository.UpdateAsync(image, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows == 0)
            {
                var exception = new InvalidOperationException("Failed to update premise image.");
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise image update failed.");
                throw exception;
            }

            _logger.LogLayerInformation(_logPool, Module, Layer, "Premise image updated.");
            return image;
        }

        public async Task DeleteImageAsync(
            Guid premiseId,
            int imageId,
            CancellationToken cancellationToken = default)
        {
            if (premiseId == Guid.Empty)
            {
                var exception = new ArgumentException("Premise id is required.", nameof(premiseId));
                _logger.LogLayerError(_logPool, Module, Layer, exception,
                    "Premise image deletion rejected because the premise id is missing.");
                throw exception;
            }

            if (imageId <= 0)
            {
                var exception = new ArgumentException("Image id must be greater than zero.", nameof(imageId));
                _logger.LogLayerError(_logPool, Module, Layer, exception,
                    "Premise image deletion rejected because the image id is invalid.");
                throw exception;
            }

            if (!await _premiseRepository.ExistsAsync(premiseId, cancellationToken))
            {
                var exception = new KeyNotFoundException($"Premise not found: {premiseId}.");
                _logger.LogLayerError(_logPool, Module, Layer, exception,
                    "Premise image deletion failed because the premise was not found.");
                throw exception;
            }

            var image = await _premiseMediaRepository.GetTrackedByIdAsync(imageId, cancellationToken);
            if (image is null || image.PremiseMediaPremiseId != premiseId)
            {
                var exception = new KeyNotFoundException(
                    $"Premise image {imageId} was not found for premise {premiseId}.");
                _logger.LogLayerError(_logPool, Module, Layer, exception,
                    "Premise image deletion failed because the image was not found for the premise.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Deleting premise image.");
            await _premiseMediaRepository.DeleteAsync(image, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows == 0)
            {
                var exception = new InvalidOperationException("Failed to delete premise image.");
                _logger.LogLayerError(_logPool, Module, Layer, exception,
                    "Premise image deletion failed.");
                throw exception;
            }

            _logger.LogLayerInformation(_logPool, Module, Layer, "Premise image deleted.");
        }

        public async Task<IReadOnlyList<PremiseMediaModel>> GetImagesAsync(
            Guid premiseId,
            CancellationToken cancellationToken = default)
        {
            await EnsurePremiseExistsAsync(premiseId, cancellationToken);
            _logger.LogLayerDebug(_logPool, Module, Layer, "Loading premise images.");
            return await _premiseMediaRepository.GetByPremiseIdAsync(premiseId, cancellationToken);
        }

        public async Task<PremiseBusinessTypeModel> AddBusinessTypeAsync(
            Guid premiseId,
            Guid businessTypeId,
            CancellationToken cancellationToken = default)
        {
            if (businessTypeId == Guid.Empty)
            {
                var exception = new ArgumentException("Business type id is required.", nameof(businessTypeId));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise business type assignment rejected because the business type id is missing.");
                throw exception;
            }

            await EnsurePremiseExistsAsync(premiseId, cancellationToken);
            if (!await _businessTypeRepository.ExistsAsync(businessTypeId, cancellationToken))
            {
                var exception = new KeyNotFoundException($"Business type not found: {businessTypeId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise business type assignment failed because the business type was not found.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Assigning business type to premise.");
            var association = new PremiseBusinessTypeModel(premiseId, businessTypeId);
            await _premiseBusinessTypeRepository.AddAsync(association, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows == 0)
            {
                var exception = new InvalidOperationException("Failed to assign business type to premise.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise business type assignment failed.");
                throw exception;
            }

            _logger.LogLayerInformation(_logPool, Module, Layer, "Business type assigned to premise.");
            return association;
        }

        public async Task RemoveBusinessTypeAsync(
            Guid premiseId,
            Guid businessTypeId,
            CancellationToken cancellationToken = default)
        {
            if (businessTypeId == Guid.Empty)
            {
                var exception = new ArgumentException("Business type id is required.", nameof(businessTypeId));
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise business type removal rejected because the business type id is missing.");
                throw exception;
            }

            await EnsurePremiseExistsAsync(premiseId, cancellationToken);
            if (!await _premiseBusinessTypeRepository.ExistsAsync(
                    premiseId, businessTypeId, cancellationToken))
            {
                var exception = new KeyNotFoundException(
                    $"Business type {businessTypeId} is not assigned to premise {premiseId}.");
                _logger.LogLayerError(
                    _logPool, Module, Layer, exception,
                    "Premise business type removal failed because the association was not found.");
                throw exception;
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Removing business type from premise.");
            await _premiseBusinessTypeRepository.DeleteAsync(
                premiseId, businessTypeId, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows == 0)
            {
                var exception = new InvalidOperationException("Failed to remove business type from premise.");
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise business type removal failed.");
                throw exception;
            }

            _logger.LogLayerInformation(_logPool, Module, Layer, "Business type removed from premise.");
        }

        public async Task<decimal> AssignContractPremisesAsync(Guid contractId, IReadOnlyCollection<Guid> premiseIds, CancellationToken cancellationToken = default)
        {
            if (contractId == Guid.Empty || premiseIds.Count == 0 || premiseIds.Any(id => id == Guid.Empty))
            {
                throw new ArgumentException("Contract and premise ids are required.");
            }
            var ids = premiseIds.Distinct().ToList();
            var premises = await _premiseRepository.GetTrackedByIdsAsync(ids, cancellationToken);
            if (premises.Count != ids.Count)
            {
                throw new KeyNotFoundException("One or more premises were not found.");
            }
            if (premises.Any(p => p.PremiseStatus != EPremiseStatus.Available))
            {
                throw new InvalidOperationException("Only available premises can be attached to a new contract.");
            }
            var totalBasePrice = premises.Sum(p => p.PremiseBasePrice);
            if (totalBasePrice <= 0)
            {
                throw new InvalidOperationException("Selected premises must have a base price greater than zero.");
            }
            foreach (var premise in premises) premise.SetPremiseStatus(EPremiseStatus.Pending);
            await _rentedPremiseRepository.AddRangeAsync(ids.Select(id => new RentedPremiseModel(contractId, id)).ToList(), cancellationToken);
            await _unitOfWork.SaveChangesAsync(cancellationToken);
            await _chatbotPremiseCacheInvalidator.RemovePremisesAsync(ids, cancellationToken);
            return totalBasePrice;
        }

        public async Task<IReadOnlyList<PremiseModel>> GetPremisesByContractIdAsync(Guid contractId, CancellationToken cancellationToken = default)
        {
            var links = await _rentedPremiseRepository.GetByContractIdAsync(contractId, cancellationToken);
            return await _premiseRepository.GetByIdsAsync(links.Select(x => x.PremiseId), cancellationToken);
        }

        public async Task SetContractPremisesStatusAsync(Guid contractId, EPremiseStatus status, CancellationToken cancellationToken = default)
        {
            var links = await _rentedPremiseRepository.GetByContractIdAsync(contractId, cancellationToken);
            if (links.Count == 0)
            {
                return;
            }
            var premises = await _premiseRepository.GetTrackedByIdsAsync(links.Select(x => x.PremiseId), cancellationToken);
            var premisesLeavingAvailability = premises
                .Where(premise => premise.PremiseStatus == EPremiseStatus.Available && status != EPremiseStatus.Available)
                .Select(premise => premise.PremiseId)
                .ToArray();
            var premisesWithActiveContracts = status == EPremiseStatus.Available
                ? await GetPremiseIdsWithOtherActiveContractsAsync(links.Select(link => link.PremiseId), contractId,
                    cancellationToken)
                : [];
            foreach (var premise in premises.Where(premise =>
                         premise.PremiseStatus is not (EPremiseStatus.Maintenance or EPremiseStatus.Deleted)
                         && (status != EPremiseStatus.Available
                             || !premisesWithActiveContracts.Contains(premise.PremiseId))))
                premise.SetPremiseStatus(status);
            var premiseIdsToInvalidate = premisesLeavingAvailability
                .Concat(status == EPremiseStatus.Available
                    ? premises.Where(premise => !premisesWithActiveContracts.Contains(premise.PremiseId)
                                                && premise.PremiseStatus == EPremiseStatus.Available)
                        .Select(premise => premise.PremiseId)
                    : [])
                .Distinct()
                .ToArray();
            await _unitOfWork.SaveChangesAsync(cancellationToken);
            await _chatbotPremiseCacheInvalidator.RemovePremisesAsync(premiseIdsToInvalidate, cancellationToken);
        }

        public async Task ReleaseContractPremisesAsync(
            Guid contractId,
            CancellationToken cancellationToken = default)
        {
            if (contractId == Guid.Empty)
            {
                throw new ArgumentException("Contract id is required.", nameof(contractId));
            }

            var rentedPremises = await _rentedPremiseRepository.GetByContractIdAsync(contractId, cancellationToken);
            if (rentedPremises.Count == 0)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, $"No premises to release for contract {contractId}.");
                throw new InvalidOperationException($"No premises to release for contract {contractId}.");
            }
            var premiseIds = rentedPremises.Select(rp => rp.PremiseId).ToList();
            var premisesWithActiveContracts = await GetPremiseIdsWithOtherActiveContractsAsync(
                premiseIds, contractId, cancellationToken);
            var premises = await _premiseRepository.GetTrackedByIdsAsync(premiseIds, cancellationToken);
            if (premises.Count == 0)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, $"No premises found to release for contract {contractId}.");
                throw new InvalidOperationException($"No premises found to release for contract {contractId}.");
            }
            premises = [.. premises.Where(premise => premise.PremiseStatus != EPremiseStatus.Deleted)];
            var releasedPremiseIds = premises
                .Where(premise => !premisesWithActiveContracts.Contains(premise.PremiseId)
                                  && premise.PremiseStatus != EPremiseStatus.Available)
                .Select(premise => premise.PremiseId)
                .ToArray();
            foreach (var premise in premises.Where(premise => !premisesWithActiveContracts.Contains(premise.PremiseId)))
                premise.SetPremiseStatus(EPremiseStatus.Available);
            await _unitOfWork.SaveChangesAsync(cancellationToken);
            await _chatbotPremiseCacheInvalidator.RemovePremisesAsync(releasedPremiseIds, cancellationToken);
        }

        private async Task<HashSet<Guid>> GetPremiseIdsWithOtherActiveContractsAsync(
            IEnumerable<Guid> premiseIds,
            Guid excludedContractId,
            CancellationToken cancellationToken)
        {
            var result = new HashSet<Guid>();
            foreach (var premiseId in premiseIds.Distinct())
                if (await _rentedPremiseRepository.HasOtherActiveContractAsync(
                        premiseId, excludedContractId, cancellationToken))
                {
                    result.Add(premiseId);
                }

            return result;
        }

        private async Task EnsurePremiseExistsAsync(
            Guid premiseId,
            CancellationToken cancellationToken)
        {
            if (premiseId == Guid.Empty)
            {
                var exception = new ArgumentException("Premise id is required.", nameof(premiseId));
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise lookup rejected because the id is missing.");
                throw exception;
            }

            if (!await _premiseRepository.ExistsAsync(premiseId, cancellationToken))
            {
                var exception = new KeyNotFoundException($"Premise not found: {premiseId}.");
                _logger.LogLayerError(_logPool, Module, Layer, exception, "Premise lookup failed because the premise was not found.");
                throw exception;
            }
        }
    }
}