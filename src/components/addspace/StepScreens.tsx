import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronUp, Plus, Info, Trash2 } from "lucide-react";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { AdornedInput, Field, StepNav, TextInput, fieldCn, fieldErrCn } from "./primitives";
import { DISPLAY_TYPES } from "@/lib/spaceTypes";
import { SCREEN_NAME_MAX, emptyScreen, type ScreenDraft } from "./types";
import { limitMessage } from "@/lib/screenAllowance";

type Props = {
  screens: ScreenDraft[];
  /** False when adding one screen to an existing space: hides "Add Screen". */
  allowMultiple?: boolean;
  /** Label for the next button; defaults to "Next". */
  nextLabel?: string;
  /** The plan's screen limit and how many more can be added; absent while loading. */
  allowance?: { allowance: number; left: number };
  /**
   * Shows that new screens start inactive (the backend creates every screen inactive, whatever
   * the plan's room), plus the plan limit when the screens wouldn't all fit. Off when the page
   * shows its own notice.
   */
  inactiveNotice?: boolean;
  errors: Record<string, string>;
  onChange: (screens: ScreenDraft[]) => void;
  onBack: () => void;
  onNext: () => void;
};

export function StepScreens({
  screens, allowMultiple = true, nextLabel, allowance, inactiveNotice = false, errors, onChange, onBack, onNext,
}: Props) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const overLimit = !!allowance && screens.length > allowance.left;

  const patch = (id: string, p: Partial<ScreenDraft>) =>
    onChange(screens.map(s => (s.id === id ? { ...s, ...p } : s)));

  const remove = (id: string) => {
    const { displayType, widthPx, heightPx, sizeInches } = screens[0];
    onChange(
      screens
        .filter(s => s.id !== id)
        // Any screen mirroring the removed one falls back to its own copy of the slots.
        .map(s => (s.sameScheduleAs === id ? { ...s, sameScheduleAs: null } : s))
        // The space's display details live on the first screen, so they outlast its removal.
        .map((s, i) => (i === 0 ? { ...s, displayType, widthPx, heightPx, sizeInches } : s)),
    );
  };

  return (
    <div className="flex w-full flex-col gap-8">
      {inactiveNotice && (
        <div className="flex w-full items-start gap-3 rounded-[16px] border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            New screens start as <strong>inactive</strong>. Activate them from the space page to put them on air.
            {allowance && overLimit && (
              <>
                {" "}{limitMessage(allowance.allowance)}{" "}
                {allowance.left === 0
                  ? "You're using all of them right now, so you'll need to deactivate another screen or upgrade before activating these."
                  : `You have room to run ${allowance.left} more, so deactivate another screen or upgrade to run the rest.`}{" "}
                <Link to="/settings?tab=plans" className="font-semibold underline">See plans</Link>
              </>
            )}
          </p>
        </div>
      )}

      {screens.map((screen, i) => {
        const isOpen = !collapsed[screen.id];
        const errorFor = (field: string) => errors[`screen.${screen.id}.${field}`];
        const showDetails = allowMultiple && i === 0;
        const width = Number(screen.widthPx);
        const height = Number(screen.heightPx);
        const title = screen.name.trim() || (screens.length > 1 ? `Screen ${i + 1}` : "Screen");
        return (
          <div
            key={screen.id}
            className="flex w-full flex-col gap-8 rounded-[24px] border border-[#e8e8e8] bg-white p-8">
            <div className="flex w-full items-center justify-between">
              <p className="text-lg font-semibold text-[#4a5565]">{title}</p>
              <div className="flex items-center gap-1">
                {screens.length > 1 && (
                  <button
                    type="button"
                    onClick={() => remove(screen.id)}
                    title="Remove screen"
                    className="rounded-md p-1 text-[#8f929d] transition-colors hover:bg-[#f8faff] hover:text-red-500">
                    <Trash2 className="size-[18px]" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCollapsed(c => ({ ...c, [screen.id]: isOpen }))}
                  title={isOpen ? "Collapse" : "Expand"}
                  className="rounded-md p-1 text-[#4a5565] transition-colors hover:bg-[#f8faff]">
                  <ChevronUp className={`size-5 transition-transform ${isOpen ? "" : "rotate-180"}`} />
                </button>
              </div>
            </div>

            {isOpen && (
              <>
                <div className={`grid w-full gap-8 ${showDetails ? "grid-cols-2" : "grid-cols-1"}`}>
                  <Field label="Screen name" required error={errors[`screen.${screen.id}.name`]}>
                    <TextInput
                      invalid={!!errors[`screen.${screen.id}.name`]}
                      placeholder="Sports Screen"
                      maxLength={SCREEN_NAME_MAX}
                      value={screen.name}
                      onChange={e => patch(screen.id, { name: e.target.value })}
                    />
                  </Field>

                  {showDetails && (
                    <>
                      <Field label="Display type" required error={errors[`screen.${screen.id}.displayType`]}>
                        <Select
                          value={screen.displayType}
                          onValueChange={v => patch(screen.id, { displayType: v })}>
                          <SelectTrigger
                            className={`${
                              errors[`screen.${screen.id}.displayType`] ? fieldErrCn : fieldCn
                            } justify-between`}>
                            <SelectValue placeholder="Select display type" />
                          </SelectTrigger>
                          <SelectContent>
                            {DISPLAY_TYPES.map(d => (
                              <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>

                      <Field label="Width" error={errorFor("widthPx")}>
                        <AdornedInput
                          type="number"
                          min={1}
                          placeholder="1920"
                          value={screen.widthPx}
                          onChange={e => patch(screen.id, { widthPx: e.target.value })}
                          end={<span className="shrink-0 text-right text-sm text-[#8f929d]">px</span>}
                        />
                      </Field>

                      <Field
                        label="Height"
                        error={errorFor("heightPx")}
                        hint={width > 0 && height > 0 ? (width >= height ? "Landscape" : "Portrait") : undefined}>
                        <AdornedInput
                          type="number"
                          min={1}
                          placeholder="1080"
                          value={screen.heightPx}
                          onChange={e => patch(screen.id, { heightPx: e.target.value })}
                          end={<span className="shrink-0 text-right text-sm text-[#8f929d]">px</span>}
                        />
                      </Field>

                      <Field label="Screen size" error={errorFor("sizeInches")} hint="Measured corner to corner">
                        <AdornedInput
                          type="number"
                          min={1}
                          placeholder="55"
                          value={screen.sizeInches}
                          onChange={e => patch(screen.id, { sizeInches: e.target.value })}
                          end={<span className="shrink-0 text-right text-sm text-[#8f929d]">inches</span>}
                        />
                      </Field>
                    </>
                  )}
                </div>

                {!showDetails && (
                  <p className="text-sm text-[#767676]">
                    {allowMultiple
                      ? "Uses the display type, resolution and size of the first screen."
                      : "Uses the display type, resolution and size set on the space. You can change them in Edit space."}
                  </p>
                )}
              </>
            )}
          </div>
        );
      })}

      {allowMultiple && <div className="flex w-full flex-col items-start justify-center">
        <button
          type="button"
          onClick={() =>
            onChange([
              ...screens,
              // Mirrors the first screen by default — most spaces price their screens alike.
              { ...emptyScreen(), sameScheduleAs: screens[0]?.id ?? null },
            ])
          }
          className="flex items-center justify-center gap-1.5 rounded-md bg-[#f9f9f9] px-3 py-[9px]
            text-sm font-semibold text-[#4a5565] transition-colors hover:bg-[#f2f5ff] hover:text-[#3a47c2]">
          <Plus className="size-4" />Add Screen
        </button>
      </div>}

      <StepNav onBack={onBack} onNext={onNext} nextLabel={nextLabel} />
    </div>
  );
}
