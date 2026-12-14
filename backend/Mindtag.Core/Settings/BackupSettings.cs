namespace Mindtag.Core.Settings;

public sealed class BackupSettings
{
    public const string SectionName = "Backup";
    public bool Enabled { get; set; }
    public string Provider { get; set; } = "";
    public string DatabaseBackupCommand { get; set; } = "";
    public string EncryptionKeyReference { get; set; } = "";
    public string OwnerApprovedRpo { get; set; } = "";
    public string OwnerApprovedRto { get; set; } = "";
    public string OwnerApprovedRetention { get; set; } = "";
    public string RestoreApprover { get; set; } = "";
    public string PrivateUploadRoot { get; set; } = "";
}
