import { MoreVertical, Search } from "lucide-react"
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
  onFindPatient: () => void
  onBookAppointment?: () => void
  onArchive: () => void
  onRestore: () => void
}

export function PatientHeaderActions({
  isNew,
  isArchived,
  onFindPatient,
  onBookAppointment,
  onArchive,
  onRestore,
}: PatientHeaderActionsProps) {
  return (
    <div className="flex items-center gap-3">
      {/* Letterhead in headerActions (hidden below lg, adds 0 extra vertical space) */}
      <div className="hidden lg:flex items-center gap-2 text-right">
        <img
          src="/brand-assets/logo-no-bg.webp"
          alt="DentalLife Hospital"
          width={24}
          height={24}
          className="size-6 shrink-0 rounded object-contain"
        />
        <span className="text-base font-semibold text-foreground whitespace-nowrap">
          DentalLife Hospital
        </span>
        <span className="text-base text-muted-foreground whitespace-nowrap">
          · Dr. Premalatha M., MDS
        </span>
      </div>

      <Button
        type="button"
        variant="secondary"
        className="h-11 min-h-[44px] gap-2 px-3 text-base font-semibold"
        onClick={onFindPatient}
      >
        <Search className="size-4" aria-hidden="true" />
        <span>Find patient</span>
      </Button>

      {!isNew && !isArchived && onBookAppointment && (
        <Button
          type="button"
          variant="primary"
          className="h-11 min-h-[44px] gap-2 px-3 text-base font-semibold"
          onClick={onBookAppointment}
        >
          <span>Book appointment</span>
        </Button>
      )}

      {!isNew && (
        <Menu>
          <MenuTrigger asChild>
            <Button
              variant="secondary"
              className="h-11 min-h-[44px] gap-1 px-3 text-base"
              aria-label="More actions"
            >
              <MoreVertical className="size-4" aria-hidden="true" />
              <span>More</span>
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            {isArchived ? (
              <MenuItem
                onSelect={onRestore}
                className="min-h-[44px] text-base"
              >
                Restore patient
              </MenuItem>
            ) : (
              <MenuItem
                onSelect={onArchive}
                className="min-h-[44px] text-base text-(--shell-danger) data-[highlighted]:text-(--shell-danger)"
              >
                Archive patient
              </MenuItem>
            )}
          </MenuContent>
        </Menu>
      )}
    </div>
  )
}
