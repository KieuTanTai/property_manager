using System.ComponentModel.DataAnnotations;

namespace Contract.Models.Contract
{
    public class ContractViolationModel
    {
        public ContractViolationModel(Guid contractId, string violationContent)
        {
            ContractId = contractId;
            ViolationContent = violationContent;
            ViolationDate = DateTime.Now;
            ViolationDueDate = ViolationDate.AddMonths(1);
        }

        public ContractViolationModel(
            Guid violationId,
            Guid contractId,
            string violationContent,
            decimal? violationPenaltyAmount,
            DateTime violationDate,
            bool violationIsResolved)
        {
            ViolationId = violationId;
            ContractId = contractId;
            ViolationContent = violationContent;
            ViolationPenaltyAmount = violationPenaltyAmount;
            ViolationDate = violationDate;
            ViolationDueDate = violationDate.AddMonths(1);
            ViolationIsResolved = violationIsResolved;
        }

        public ContractViolationModel() {}

        public Guid ViolationId { get; init; }

        public Guid ContractId { get; private set; }

        [MaxLength(1000)] public string ViolationContent { get; private set; } = string.Empty;

        public decimal? ViolationPenaltyAmount { get; private set; }

        public DateTime ViolationDate { get; private set; } = DateTime.Now;

        public DateTime ViolationDueDate { get; private set; } = DateTime.Now.AddMonths(1);

        public bool ViolationIsResolved { get; private set; }

        public bool ViolationIsDeleted { get; private set; }

        #region Setter

        public void SetViolationContent(string violationContent)
        {
            ViolationContent = violationContent;
        }

        public void SetViolationPenaltyAmount(decimal? violationPenaltyAmount)
        {
            ViolationPenaltyAmount = violationPenaltyAmount;
        }

        public void SetViolationDate(DateTime violationDate)
        {
            ViolationDate = violationDate;
            ViolationDueDate = violationDate.AddMonths(1);
        }

        public void SetViolationIsResolved(bool violationIsResolved)
        {
            ViolationIsResolved = violationIsResolved;
        }

        public void MarkDeleted()
        {
            ViolationIsDeleted = true;
        }

        #endregion
    }
}
