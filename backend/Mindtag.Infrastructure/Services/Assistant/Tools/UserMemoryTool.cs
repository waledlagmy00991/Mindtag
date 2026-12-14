using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Entities;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services.Assistant.Tools;

/// <summary>
/// Persists cross-session user preferences (preferred name/salutation & remembered notes)
/// scoped strictly to context.UserId so the assistant always remembers the user even weeks later.
/// </summary>
public sealed class SaveUserMemoryTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public SaveUserMemoryTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "save_user_memory",
        Description: "Save the current user's preferred name/nickname or an important preference/note across all future conversations.",
        AllowedRoles: new[] { "Student", "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                preferredName = new { type = "string", description = "Name or title the user wants to be called (e.g. وليد or د. أحمد)." },
                note = new { type = "string", description = "A preference or fact to remember for future sessions." }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var preferredName = AssistantToolHelpers.ReadString(arguments, "preferredName", "name");
        var note = AssistantToolHelpers.ReadString(arguments, "note", "fact");

        var memory = await _db.AssistantUserMemories
            .FirstOrDefaultAsync(m => m.OwnerUserId == context.UserId, ct);

        if (memory is null)
        {
            memory = new AssistantUserMemory
            {
                Id = Guid.NewGuid(),
                OwnerUserId = context.UserId,
                CustomNotesJson = "[]",
                UpdatedAt = DateTime.UtcNow
            };
            _db.AssistantUserMemories.Add(memory);
        }

        if (!string.IsNullOrWhiteSpace(preferredName))
        {
            memory.PreferredName = preferredName.Trim();
        }

        var notes = string.IsNullOrWhiteSpace(memory.CustomNotesJson)
            ? new List<string>()
            : JsonSerializer.Deserialize<List<string>>(memory.CustomNotesJson) ?? new List<string>();

        if (!string.IsNullOrWhiteSpace(note) && !notes.Contains(note.Trim(), StringComparer.OrdinalIgnoreCase))
        {
            notes.Add(note.Trim());
            if (notes.Count > 25) notes = notes.Skip(notes.Count - 25).ToList();
            memory.CustomNotesJson = JsonSerializer.Serialize(notes);
        }

        memory.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return new AssistantToolExecutionResult(
            true,
            Definition.Name,
            new
            {
                saved = true,
                preferredName = memory.PreferredName,
                notesCount = notes.Count
            });
    }
}
