namespace Identity.Models.Role
{
    public class RolePermissionModel
    {
        public RolePermissionModel() { }

        public RolePermissionModel(Guid roleId, Guid permissionId)
        {
            RoleId = roleId;
            PermissionId = permissionId;
        }

        public Guid RoleId { get; private set; }

        public Guid PermissionId { get; private set; }

        public DateTime AssignedAt { get; private set; } = DateTime.Now;
    }
}
