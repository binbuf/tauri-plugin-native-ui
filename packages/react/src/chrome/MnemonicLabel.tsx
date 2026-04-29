// SPDX-License-Identifier: MIT OR Apache-2.0

export interface MnemonicLabelProps {
  label: string;
  mnemonic?: string;
}

/**
 * Renders `label` with the first occurrence of `mnemonic` (case-insensitive)
 * wrapped in `<u class="nui-mnemonic">` so CSS can show/hide the underline
 * based on `:root[data-menu-mnemonics-visible]` (Windows Alt-key behavior).
 */
export function MnemonicLabel({ label, mnemonic }: MnemonicLabelProps) {
  if (!mnemonic) return <>{label}</>;
  const idx = label.toLowerCase().indexOf(mnemonic.toLowerCase());
  if (idx === -1) return <>{label}</>;
  return (
    <>
      {label.slice(0, idx)}
      <u className="nui-mnemonic">{label[idx]}</u>
      {label.slice(idx + 1)}
    </>
  );
}
