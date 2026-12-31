using Identity.Interfaces;
using Identity.Models.Account;
using Identity.Models.Profile;
using Identity.Presentation.Record.Profile;
using Shared.Persistence.Record.Auth;

namespace Identity.Utils
{
    public class MappingHelper : IMappingHelper
    {
        public RecordAuthResponse MappingAuthResult(AccountModel result)
        {
            var activeRoles = result.Roles.Where(role => role.RoleIsActive).ToList();
            var roleCodes = activeRoles.Select(role => role.RoleCode).ToList();
            var rolePermissionCodes = activeRoles
                .SelectMany(role => role.Permissions)
                .Where(permission => permission.PermissionIsActive)
                .Select(permission => permission.PermissionCode)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
            var additionalPermissionCodes = result.AdditionalPermissions
                .Where(permission => permission.PermissionIsActive)
                .Select(permission => permission.PermissionCode)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
            return new RecordAuthResponse(result.AccountId, result.AccountEmail, result.AccountIsActive, roleCodes,
                rolePermissionCodes, additionalPermissionCodes, result.AccountCreatedAt, result.AccountUpdatedAt);
        }

        public RecordProfileResponse MappingProfileResult(UserProfileModel model)
        {
            return new RecordProfileResponse(model.UserProfileId, model.UserProfileAccountId, model.UserProfileFirstName,
                model.UserProfileLastName, model.UserProfilePhoneNumber, model.UserProfileAddress, model.UserProfileAvatarUrl, model.UserProfileDateOfBirth, model.UserProfileGender);
        }
    }
}
