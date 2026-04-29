// SPDX-License-Identifier: MIT OR Apache-2.0

//! Iai bench for the data-only portions of the menu reconciler.
//!
//! `diff_and_mutate` requires a live `tauri::AppHandle` and so cannot be
//! benched in isolation; this bench covers `validate_unique_ids` against a
//! synthetic 50-item schema, which is the cost dominated by user input. Once
//! a Tauri test runtime fixture exists, extend this with a real diff bench.

use iai::{black_box, main};
use tauri_plugin_native_ui::menu::reconciler;
use tauri_plugin_native_ui::{ItemNode, MenuItemNode, MenuSchema, SubmenuNode};

fn schema_50() -> MenuSchema {
    let mut items = Vec::with_capacity(50);
    for i in 0..5 {
        let mut leaves = Vec::with_capacity(10);
        for j in 0..10 {
            leaves.push(MenuItemNode::Item(ItemNode {
                id: format!("item-{i}-{j}"),
                label: format!("Item {i}.{j}"),
                enabled: Some(true),
                accelerator: None,
                icon_name: None,
            }));
        }
        items.push(MenuItemNode::Submenu(SubmenuNode {
            id: format!("sub-{i}"),
            label: format!("Sub {i}"),
            enabled: Some(true),
            mnemonic: None,
            items: leaves,
        }));
    }
    MenuSchema { items }
}

fn bench_validate_50_items() {
    let schema = schema_50();
    let _ = reconciler::validate_unique_ids(black_box(&schema));
}

main!(bench_validate_50_items);
