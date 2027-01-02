using Identity.Application.Record;
using Identity.Models.Account;
using Shared.Persistence.Record;

namespace Identity.Interfaces.IApplication
{
    public interface IAccountApplication
    {
        Task<AccountModel> RegisterAsync(string email, string password, CancellationToken cancellationToken = default);
        Task<RecordLoginResponse> LoginAsync(string email, string password, CancellationToken cancellationToken = default);
        Task<RecordLoginResponse> LoginWithGoogleAsync(string credential, CancellationToken cancellationToken = default);
        Task<int> ChangePasswordAsync(string email, string? oldPassword, string newPassword, CancellationToken cancellationToken = default);
        Task<int> InactiveAccountAsync(string email, string password, CancellationToken cancellationToken = default);

        // Methods for admins
        Task<IReadOnlyList<AccountModel>> GetAllAccountsByRoleCodeAsync(string roleCode, CancellationToken cancellationToken = default);
        Task<IReadOnlyList<AccountModel>> GetAllAccountsByPermissionCodeAsync(string permissionCode, CancellationToken cancellationToken = default);
        Task<int> ActiveAccountByAdminAsync(string email, CancellationToken cancellationToken = default);
        Task<int> InactiveAccountByAdminAsync(Guid accountId, CancellationToken cancellationToken = default);
        Task<RecordBaseCursorPage<AccountModel>> GetApplyPagingAsync(Guid? cursor, int pageSize, CancellationToken cancellationToken = default);
        Task<RecordBaseCursorPage<AccountModel>> GetApplyPagingAsync(Guid? cursor, int pageSize, bool isGetProfile, CancellationToken cancellationToken = default);

        Task<RecordBaseCursorPage<AccountModel>> GetApplyPagingByStatusAsync(Guid? cursor, int pageSize, bool isActive, CancellationToken cancellationToken = default);
        Task<AccountModel?> GetAccountByEmailAsync(string email, CancellationToken cancellationToken = default);
        Task<AccountModel?> GetAccountByIdAsync(Guid accountId, CancellationToken cancellationToken = default);

        Task<int> UpdateRange(IEnumerable<AccountModel> entities, CancellationToken cancellationToken = default);
    }
}
