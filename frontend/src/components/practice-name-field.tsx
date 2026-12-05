"use client";

export function PracticeNameField({ value, onChange, suggestion }: { value: string; onChange: (value: string) => void; suggestion: string }) {
  return <label className="practice-name-field">Practice name <span className="field-optional">Optional</span><input type="text" maxLength={160} value={value} onChange={event => onChange(event.target.value)} placeholder={suggestion.slice(0, 160)} /><small>Saved as: <b>{value.trim() || suggestion.slice(0, 160)}</b></small></label>;
}
