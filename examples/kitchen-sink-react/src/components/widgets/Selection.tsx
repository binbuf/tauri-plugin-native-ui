import { useState, useRef, useEffect } from "react";
import {
  Button,
  ComboBox,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
} from "react-aria-components";

export function CheckboxCard() {
  const ref = useRef<HTMLInputElement>(null);
  const [indet, setIndet] = useState(true);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indet;
  }, [indet]);
  return (
    <div className="w-card">
      <h3>Checkbox</h3>
      <p className="w-card-note">Default, checked, indeterminate, disabled.</p>
      <div className="w-card-row">
        <label className="w-checkbox">
          <input type="checkbox" />
          Unchecked
        </label>
        <label className="w-checkbox">
          <input type="checkbox" defaultChecked />
          Checked
        </label>
        <label className="w-checkbox">
          <input
            ref={ref}
            type="checkbox"
            onChange={() => setIndet(false)}
          />
          Indeterminate
        </label>
        <label className="w-checkbox">
          <input type="checkbox" disabled />
          Disabled
        </label>
      </div>
    </div>
  );
}

export function RadioCard() {
  return (
    <div className="w-card">
      <h3>Radio group</h3>
      <p className="w-card-note">Only one option in a group can be selected.</p>
      <div className="w-card-row" role="radiogroup" aria-label="Favorite">
        <label className="w-radio">
          <input type="radio" name="fruit" defaultChecked />
          Apple
        </label>
        <label className="w-radio">
          <input type="radio" name="fruit" />
          Banana
        </label>
        <label className="w-radio">
          <input type="radio" name="fruit" />
          Cherry
        </label>
      </div>
    </div>
  );
}

export function SwitchCard() {
  const [on, setOn] = useState(false);
  return (
    <div className="w-card">
      <h3>Switch</h3>
      <p className="w-card-note">Two-state toggle.</p>
      <div className="w-card-row">
        <label className="w-switch">
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => setOn(e.target.checked)}
          />
          <span className="w-switch-track" />
          Notifications {on ? "on" : "off"}
        </label>
        <label className="w-switch">
          <input type="checkbox" defaultChecked />
          <span className="w-switch-track" />
          Auto-save
        </label>
      </div>
    </div>
  );
}

export function SliderCard() {
  const [v, setV] = useState(40);
  const [a, setA] = useState(20);
  const [b, setB] = useState(70);
  return (
    <div className="w-card">
      <h3>Slider (single + range)</h3>
      <p className="w-card-note">Native range with token-styled track and thumb.</p>
      <div className="w-card-row">
        <div className="w-field">
          <label className="w-field-label">Volume — {v}%</label>
          <input
            className="w-slider"
            type="range"
            min={0}
            max={100}
            value={v}
            onChange={(e) => setV(parseInt(e.target.value, 10))}
          />
        </div>
      </div>
      <div className="w-card-row">
        <div className="w-field">
          <label className="w-field-label">Range — {a} … {b}</label>
          <div className="w-range">
            <input
              className="w-slider"
              type="range"
              min={0}
              max={100}
              value={a}
              onChange={(e) => setA(Math.min(parseInt(e.target.value, 10), b))}
            />
            <input
              className="w-slider"
              type="range"
              min={0}
              max={100}
              value={b}
              onChange={(e) => setB(Math.max(parseInt(e.target.value, 10), a))}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function SelectCard() {
  return (
    <div className="w-card">
      <h3>Select</h3>
      <p className="w-card-note">
        Native <code>&lt;select&gt;</code> styled with tokens. The OS draws the
        dropdown popup, so this matches the platform look automatically.
      </p>
      <div className="w-card-row">
        <select className="w-select" defaultValue="md" aria-label="Size">
          <option value="sm">Small</option>
          <option value="md">Medium</option>
          <option value="lg">Large</option>
        </select>
      </div>
    </div>
  );
}

const FRUITS = [
  { id: "apple", name: "Apple" },
  { id: "banana", name: "Banana" },
  { id: "cherry", name: "Cherry" },
  { id: "date", name: "Date" },
  { id: "elderberry", name: "Elderberry" },
];

export function ComboboxCard() {
  return (
    <div className="w-card">
      <h3>Combobox (autocomplete)</h3>
      <p className="w-card-note">
        Built on react-aria-components — full keyboard support and a11y.
      </p>
      <ComboBox aria-label="Fruit">
        <Label className="w-field-label">Pick a fruit</Label>
        <span className="w-input-affix" style={{ marginTop: 4 }}>
          <Input />
          <Button className="w-input-affix-action" aria-label="Toggle">▾</Button>
        </span>
        <Popover className="w-combobox-popover">
          <ListBox>
            {FRUITS.map((f) => (
              <ListBoxItem
                key={f.id}
                id={f.id}
                className="w-combobox-listitem"
              >
                {f.name}
              </ListBoxItem>
            ))}
          </ListBox>
        </Popover>
      </ComboBox>
    </div>
  );
}
