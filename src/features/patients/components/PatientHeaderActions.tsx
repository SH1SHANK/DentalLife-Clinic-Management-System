import { Archive, ArchiveRestore, Ellipsis } from "lucide-react"
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"

interface PatientHeaderActionsProps {
  isNew: boolean
  isArchived: boolean
  onBookAppointment?: () => void
  onArchive: () => void
  onRestore: () => void
}

/**
 * Global-header actions for the patient form (Phase 13.6.2): the primary
 * Book appointment action plus a compact overflow for archive/restore.
 * Hospital branding lives only in the sidebar; patient search is the
 * global header search — neither belongs here.
 */
export function PatientHeaderActions({
  isNew,
  isArchived,
  onBookAppointment,
  onArchive,
  onRestore,
}: PatientHeaderActionsProps) {
  return (
    <div className="flex items-center gap-2">
      {!isNew && !isArchived && onBookAppointment && (
        <Button
          type="button"
          variant="primary"
          className="h-9 gap-2 px-3.5 text-sm font-semibold shadow-none"
          onClick={onBookAppointment}
        >
          Book appointment
        </Button>
      )}

      {!isNew && (
        <Menu>
          <MenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 text-text-muted"
              aria-label="More patient actions"
              title="More patient actions"
            >
              <Ellipsis aria-hidden="true" />
            </Button>
          </MenuTrigger>
          <MenuContent align="end" className="w-52">
            {isArchived ? (
              <MenuItem onSelect={onRestore} className="min-h-10">
                <ArchiveRestore aria-hidden="true" /> Restore patient
              </MenuItem>
            ) : (
              <MenuItem
                onSelect={onArchive}
                className="min-h-10 text-destructive data-[highlighted]:text-destructive"
              >
                <Archive aria-hidden="true" /> Archive patient
              </MenuItem>
            )}
          </MenuContent>
        </Menu>
      )}
    </div>
  )
}
