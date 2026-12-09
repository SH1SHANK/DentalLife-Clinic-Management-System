# Three-Way Conflict Resolution Implementation

## Overview

Phase 7.1 now includes a complete three-way conflict resolution system that allows users to resolve field-level conflicts when another user has saved changes to the same patient record.

## How It Works

### 1. Conflict Detection

When a user attempts to save a patient record:
- The system compares the `expectedRevision` (the revision the user loaded) with the current database revision
- If they don't match, a conflict is detected and the save operation returns a `conflict` outcome

### 2. Three-Way Comparison

The conflict resolution system performs a three-way comparison:

1. **Original Record**: The patient data as it was when the user loaded the form
2. **Current Record**: The patient data as it exists in the database (after another user's save)
3. **Local Edits**: The user's unsaved changes in the form

For each field, the system determines:
- **No conflict**: Only one party changed the field (use that value)
- **Conflict**: Both parties changed the field to different values (requires user resolution)

### 3. Conflict Resolution UI

When conflicts are detected, the `ConflictResolutionDialog` displays:

- A list of all conflicting fields
- For each conflict:
  - Original value (what was there before)
  - Current value (what the other user saved)
  - Local value (what the current user entered)
- Resolution options:
  - "Keep mine" - Use the local value
  - "Keep theirs" - Use the current database value
  - "Keep all my changes" - Resolve all conflicts with local values
  - "Keep all their changes" - Resolve all conflicts with current values

### 4. Resolution and Retry

After the user resolves all conflicts:
1. The form is updated with the resolved values
2. The revision is updated to the current database revision
3. The save operation is retried with the resolved values
4. If successful, the patient record is saved with the user's resolved choices

## Implementation Details

### Components

1. **`useConflictResolution` Hook** (`src/features/patients/hooks/useConflictResolution.ts`)
   - Manages conflict state
   - Computes field-level conflicts
   - Provides resolution methods

2. **`ConflictResolutionDialog` Component** (`src/features/patients/components/ConflictResolutionDialog.tsx`)
   - Displays conflicts in a user-friendly dialog
   - Allows field-by-field resolution
   - Provides bulk resolution options

3. **`PatientFormPage` Integration** (`src/features/patients/pages/PatientFormPage.tsx`)
   - Captures original patient record on load
   - Detects conflicts on save
   - Fetches current record for comparison
   - Shows conflict resolution dialog
   - Retries save with resolved values

### Key Features

- **Non-destructive**: User's work is never lost
- **Transparent**: Users see exactly what changed and why
- **Flexible**: Users can resolve conflicts field-by-field or in bulk
- **Safe**: Revision tracking prevents lost updates

## Example Scenario

1. User A loads patient record (revision 5)
2. User B loads the same patient record (revision 5)
3. User A changes the phone number and saves (revision becomes 6)
4. User B changes the email address and attempts to save
5. Conflict detected: User B's expected revision (5) ≠ current revision (6)
6. System fetches current record (revision 6)
7. Three-way comparison:
   - Phone: Original="123", Current="456" (A changed), Local="123" (B didn't change) → Use "456"
   - Email: Original="a@b.com", Current="a@b.com" (A didn't change), Local="c@d.com" (B changed) → Use "c@d.com"
   - Name: Original="John", Current="Jane" (A changed), Local="Jack" (B changed) → **CONFLICT**
8. User B sees the conflict dialog for the name field
9. User B chooses "Keep mine" (Jack)
10. Save retries with: phone="456", email="c@d.com", name="Jack"
11. Save succeeds (revision becomes 7)

## Testing

The conflict resolution system is tested through:
- Unit tests for the `useConflictResolution` hook
- Integration tests for the `ConflictResolutionDialog` component
- End-to-end tests for the full conflict resolution flow

## Future Enhancements

Potential improvements for future phases:
- Highlight changed fields in the form before save
- Show a preview of conflicts before attempting save
- Add undo/redo for conflict resolution
- Support for merging treatment plans and file uploads
