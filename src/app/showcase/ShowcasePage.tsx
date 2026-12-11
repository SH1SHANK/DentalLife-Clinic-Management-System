import { useState } from "react"
import { Calendar } from "@/shared/ui/primitives/calendar"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Checkbox } from "@/shared/ui/primitives/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/primitives/dialog"
import { Input } from "@/shared/ui/primitives/input"
import { Label } from "@/shared/ui/primitives/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites/popover"
import { Progress } from "@/shared/ui/primitives/progress"
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { Textarea } from "@/shared/ui/primitives/textarea"
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/shared/ui/primitives/toggle-group"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import {
  haptic,
  hapticsSupported,
  isHapticsEnabled,
  setHapticsEnabled,
} from "@/shared/lib/haptics"

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-b border-border py-6">
      <h2 className="font-heading text-base font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function PressDemo() {
  const [count, setCount] = useState(0)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" onClick={() => setCount((c) => c + 1)}>
        Primary press ({count})
      </Button>
      <Button variant="secondary" onClick={() => setCount((c) => c + 1)}>
        Secondary press
      </Button>
      <Button variant="outline" onClick={() => setCount((c) => c + 1)}>
        Outline press
      </Button>
      <Button variant="ghost" onClick={() => setCount((c) => c + 1)}>
        Ghost press
      </Button>
      <Button variant="danger" onClick={() => setCount((c) => c + 1)}>
        Danger press
      </Button>
      <span className="text-sm text-muted-foreground" role="status">
        {count} activation{count === 1 ? "" : "s"}
      </span>
    </div>
  )
}

function HapticsDemo() {
  const [enabled, setEnabled] = useState(isHapticsEnabled)
  const supported = hapticsSupported()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">
        Haptics {supported ? "(supported)" : "(unsupported here — visual only)"}:
      </span>
      {(["selection", "confirm", "warning", "error"] as const).map((kind) => (
        <Button
          key={kind}
          size="sm"
          variant="secondary"
          className="capitalize"
          onClick={() => haptic(kind)}
        >
          {kind}
        </Button>
      ))}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          const next = !enabled
          setEnabled(next)
          setHapticsEnabled(next)
        }}
      >
        {enabled ? "Disable" : "Enable"}
      </Button>
    </div>
  )
}

/** Development-only primitive showcase (Phase 11.2). Route is DEV-guarded. */
export function ShowcasePage() {
  const [checked, setChecked] = useState(true)
  const [radio, setRadio] = useState("male")
  const [date, setDate] = useState<Date | undefined>(new Date(2026, 11, 10))
  const [progress, setProgress] = useState(42)

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-8">
      <h1 className="font-heading text-2xl font-bold">DentalLife primitive showcase</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Development-only state matrix for Phase 11.2 review. Not part of the
        clinical workspace.
      </p>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Default</Button>
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="muted">Muted</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm">Small</Button>
          <Button size="compact">Compact</Button>
          <Button size="lg">Large</Button>
          <Button size="icon" aria-label="Icon button example">+</Button>
          <Button disabled>Disabled</Button>
          <Button aria-busy="true">
            <Spinner /> Saving…
          </Button>
        </div>
      </Section>

      <Section title="Inputs">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="sc-name">Name</Label>
            <Input id="sc-name" placeholder="Full name" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sc-invalid">Invalid</Label>
            <Input id="sc-invalid" aria-invalid="true" defaultValue="bad@" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sc-select">Select</Label>
            <Select>
              <SelectTrigger id="sc-select" className="w-full">
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="a">Option A</SelectItem>
                <SelectItem value="b">Option B</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sc-notes">Notes</Label>
            <Textarea id="sc-notes" placeholder="Notes" />
          </div>
        </div>
      </Section>

      <Section title="Selection">
        <div className="flex flex-wrap items-center gap-6">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={checked} onCheckedChange={(v) => setChecked(v === true)} />
            Checkbox {checked ? "on" : "off"}
          </label>
          <RadioGroup value={radio} onValueChange={setRadio} className="flex gap-4">
            {["male", "female", "other"].map((v) => (
              <label key={v} className="flex items-center gap-2 text-sm capitalize">
                <RadioGroupItem value={v} /> {v}
              </label>
            ))}
          </RadioGroup>
          <ToggleGroup type="single" defaultValue="day">
            <ToggleGroupItem value="day">Day</ToggleGroupItem>
            <ToggleGroupItem value="week">Week</ToggleGroupItem>
            <ToggleGroupItem value="month">Month</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </Section>

      <Section title="Elevation (Phase 11.10)">
        <p className="text-sm text-muted-foreground">
          Semantic levels on the app canvas: recessed fields sit below,
          ordinary surfaces rest on it, raised controls lift, floating
          navigation separates, and overlays step above dialogs. Nested
          example at the right shows a raised card holding a recessed input
          and a primary action — the relationships used across the app.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-3">
            <div className="rounded-lg border border-border bg-surface-low p-3 shadow-(--shadow-elev-recessed)">
              <p className="text-xs font-semibold">Level −1 · Recessed (input well)</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 shadow-(--shadow-elev-1)">
              <p className="text-xs font-semibold">Level 1 · Workspace surface (card)</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 shadow-(--shadow-elev-2)">
              <p className="text-xs font-semibold">Level 2 · Raised control (primary action)</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 shadow-(--shadow-elev-3)">
              <p className="text-xs font-semibold">Level 3 · Floating navigation surface</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 shadow-(--shadow-elev-4)">
              <p className="text-xs font-semibold">Level 4 · Menu / popover</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 shadow-(--shadow-elev-5)">
              <p className="text-xs font-semibold">Level 5 · Dialog / sheet</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 shadow-(--shadow-elev-6)">
              <p className="text-xs font-semibold">Level 6 · Toast / critical overlay</p>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 shadow-(--shadow-elev-1)">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Nested: card → recessed input → raised action
            </p>
            <div className="grid gap-3">
              <Input placeholder="Recessed field" aria-label="Recessed field example" />
              <div className="flex gap-2">
                <Button variant="primary">Primary action</Button>
                <Button variant="secondary">Secondary</Button>
              </div>
              <div className="rounded-md border border-border bg-surface-low p-3 shadow-(--shadow-elev-recessed)">
                <p className="text-xs text-muted-foreground">
                  Inset panel inside the raised card.
                </p>
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Material &amp; surfaces (Phase 11.11)">
        <p className="text-sm text-muted-foreground">
          Semantic surface roles on the canvas (#eceff3): navigation sits a
          tonal step below the workspace, fields are recessed wells, and
          selection is a soft clinical-blue tint. Borders step
          subtle → standard → strong; corners follow control 8px /
          container 12px / sheet 16px / pill for badges only.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-(--color-border-subtle) bg-(--color-surface-nav) p-3">
            <p className="text-xs font-semibold">Navigation surface</p>
            <p className="text-xs text-muted-foreground">Sidebar / bottom nav</p>
          </div>
          <div className="rounded-lg border border-(--color-border-subtle) bg-card p-3 shadow-(--shadow-elev-1)">
            <p className="text-xs font-semibold">Workspace surface</p>
            <p className="text-xs text-muted-foreground">Cards and content</p>
          </div>
          <div className="rounded-lg border border-(--color-border-subtle) bg-(--color-surface-recessed) p-3 shadow-(--shadow-elev-recessed)">
            <p className="text-xs font-semibold">Recessed surface</p>
            <p className="text-xs text-muted-foreground">Fields and wells</p>
          </div>
          <div className="rounded-lg border border-(--color-border-standard) bg-(--color-surface-selected) p-3">
            <p className="text-xs font-semibold">Selected surface</p>
            <p className="text-xs text-muted-foreground">Soft blue tint + label</p>
          </div>
          <div className="rounded-lg border border-dashed border-(--color-border-standard) bg-(--color-surface-disabled) p-3 text-muted-foreground">
            <p className="text-xs font-semibold">Disabled surface</p>
            <p className="text-xs">De-emphasised, still legible</p>
          </div>
          <div className="grid gap-2">
            <div className="rounded-sm border border-(--color-border-subtle) bg-card p-2 text-xs">Corner · small (3px) chips</div>
            <div className="rounded-md border border-(--color-border-standard) bg-card p-2 text-xs shadow-(--shadow-elev-2)">Corner · control (8px) buttons/fields</div>
            <div className="rounded-lg border border-(--color-border-strong) bg-card p-2 text-xs shadow-(--shadow-elev-4)">Corner · container (12px) cards/menus</div>
            <div className="rounded-t-(--radius-sheet) rounded-b-sm border border-(--color-border-strong) bg-card p-2 text-xs shadow-(--shadow-elev-5)">Corner · sheet (16px top)</div>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 shadow-(--shadow-elev-1)">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Realistic combination
          </p>
          <div className="grid gap-3">
            <Input placeholder="Recessed field on raised card" aria-label="Material combination field" />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary">Primary action</Button>
              <Button variant="secondary">Secondary</Button>
              <Badge variant="secondary">Selected state</Badge>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Tactile interaction (Phase 11.12)">
        <p className="text-sm text-muted-foreground">
          Press and hold the buttons: primary depresses its elevation,
          secondary sinks into its recess, icons compress slightly — all
          with a fast 70ms press-in and a gentler release. Rapid clicking
          is safe (no queued state). Segmented toggle and the bottom sheet
          (narrow the viewport) show the same timing family.
        </p>
        <PressDemo />
        <ToggleGroup type="single" defaultValue="week" aria-label="View" className="mt-1">
          <ToggleGroupItem value="day">Day</ToggleGroupItem>
          <ToggleGroupItem value="week">Week</ToggleGroupItem>
          <ToggleGroupItem value="month">Month</ToggleGroupItem>
        </ToggleGroup>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary">Open bottom sheet (mobile)</Button>
          </DialogTrigger>
          <DialogContent mobileSheet>
            <DialogHeader>
              <DialogTitle>Sheet surface</DialogTitle>
              <DialogDescription>
                Anchored to the bottom edge with safe-area padding; exits
                faster than it enters. Close with the button, Escape, or
                the scrim — never by accident-only gestures.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="primary">Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <p className="text-xs text-muted-foreground">
          Reduced-motion: enable “reduce motion” in your OS — scale and
          spatial transforms collapse to brief opacity/colour feedback
          while state changes stay immediate.
        </p>
      </Section>

      <Section title="Overlays">
        <div className="flex flex-wrap gap-2">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Confirm action</DialogTitle>
                <DialogDescription>
                  Dialog state, focus trap, and exit behavior for review.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="secondary">Cancel</Button>
                <Button variant="primary">Confirm</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary">Open popover</Button>
            </PopoverTrigger>
            <PopoverContent>Popover content with anchored origin.</PopoverContent>
          </Popover>
        </div>
      </Section>

      <Section title="Data and feedback">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Default</Badge>
          <Badge variant="secondary">Secondary</Badge>
          <Badge variant="destructive">Destructive</Badge>
          <Badge variant="outline">Outline</Badge>
        </div>
        <div className="grid gap-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <div className="flex items-center gap-3">
            <span className="text-sm">Progress {progress}%</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setProgress((p) => Math.max(0, p - 20))}>−20</Button>
              <Button size="sm" variant="secondary" onClick={() => setProgress((p) => Math.min(100, p + 20))}>+20</Button>
            </div>
          </div>
          <Progress value={progress} label="Showcase progress" />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => notifySuccess("Saved")}>Success toast</Button>
            <Button variant="secondary" onClick={() => notifyError("Could not save. Please try again.")}>Error toast</Button>
            <Button
              variant="secondary"
              onClick={() => {
                notifySuccess("Saved")
                notifySuccess("Saved")
                notifySuccess("Saved")
              }}
            >
              Toast ×3 (deduped)
            </Button>
            <Button loading>Loading button</Button>
          </div>
          <HapticsDemo />
        </div>
      </Section>

      <Section title="Calendar (arrow keys move focus)">
        <div className="w-fit">
          <Calendar
            mode="single"
            selected={date}
            month={date}
            onSelect={setDate}
            weekStartsOn={1}
            className="p-1 [--cell-size:--spacing(8)]"
            classNames={{
              day: "relative h-8 w-8 p-0",
              today: "bg-primary/10 text-primary rounded-full",
              selected: "bg-primary text-primary-foreground rounded-full",
            }}
          />
        </div>
      </Section>
    </main>
  )
}
