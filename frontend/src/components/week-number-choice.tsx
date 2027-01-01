/** Lets an instructor name a section freely: the number then only sets the order. */
export function WeekNumberChoice({ shown, number }: { shown: boolean; number?: number }) {
  return <label className="role-checkbox week-number-choice">
    <input type="checkbox" name="show_number" defaultChecked={shown} />
    <span>{`Show “Week${number ? ` ${number}` : " + number"}” with the name`}<small>Turn this off to show only the name. The order stays the same.</small></span>
  </label>;
}
