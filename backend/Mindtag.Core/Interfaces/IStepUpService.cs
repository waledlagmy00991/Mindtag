namespace Mindtag.Core.Interfaces;

public interface IStepUpService
{
    bool IsRecent(Guid userId, DateTime utcNow);
    void MarkVerified(Guid userId, DateTime utcNow);
}
