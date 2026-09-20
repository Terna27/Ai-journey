import type { Mood } from "../../types/mood"

type Props = {
  moods: Mood[]
  selected: number[]
  onChange: (ids: number[]) => void
  disabled?: boolean
  label?: string
}

function MoodPicker({
  moods,
  selected,
  onChange,
  disabled = false,
  label = "Mood",
}: Props) {
  function toggleMood(id: number) {
    if (disabled) return

    if (selected.includes(id)) {
      onChange(
        selected.filter(
          (item) => item !== id,
        ),
      )
      return
    }

    if (selected.length >= 5) {
      return
    }

    onChange([...selected, id])
  }

  return (
    <div className="mood-picker">
      <div className="mood-picker-heading">
        <strong>{label}</strong>
        <span>
          {selected.length}/5 selected
        </span>
      </div>

      <div className="mood-picker-grid">
        {moods.map((mood) => {
          const active =
            selected.includes(mood.id)

          return (
            <button
              key={mood.id}
              type="button"
              className={
                active
                  ? "mood-chip is-selected"
                  : "mood-chip"
              }
              disabled={
                disabled ||
                (!active &&
                  selected.length >= 5)
              }
              onClick={() =>
                toggleMood(mood.id)
              }
              title={mood.description}
            >
              {mood.name}
            </button>
          )
        })}
      </div>

      <small className="mood-picker-help">
        Choose 1–5 moods that best describe
        how this song feels or where it fits.
      </small>
    </div>
  )
}

export default MoodPicker
