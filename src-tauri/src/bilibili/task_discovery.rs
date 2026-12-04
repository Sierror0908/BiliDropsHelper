use crate::models::TaskGroupCandidate;
use reqwest::header::{HeaderValue, REFERER, USER_AGENT};
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};
use std::time::Duration;

const DEFAULT_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

pub async fn fetch_live_task_groups(room_id: u64) -> Result<Vec<TaskGroupCandidate>, String> {
    if room_id == 0 {
        return Err("房间号必须大于 0".to_string());
    }

    let client = crate::bilibili::client::shared_http()?;

    let url = format!("https://live.bilibili.com/{room_id}");
    let resp = client
        .get(&url)
        .header(USER_AGENT, HeaderValue::from_static(DEFAULT_UA))
        .header(REFERER, HeaderValue::from_static("https://live.bilibili.com/"))
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("获取直播间页面失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("获取直播间页面失败: HTTP {}", resp.status()));
    }

    let html = resp
        .text()
        .await
        .map_err(|e| format!("读取直播间页面失败: {e}"))?;

    Ok(extract_bili_live_task_groups(&html))
}

fn extract_json_object_after_marker(raw: &str, marker: &str) -> Option<Value> {
    let mut offset = 0;
    let json_slice = loop {
        let rel = raw[offset..].find(marker)?;
        let after_marker = &raw[offset + rel + marker.len()..];
        let trimmed = after_marker.trim_start();
        if let Some(after_eq) = trimmed.strip_prefix('=') {
            let after_eq_trimmed = after_eq.trim_start();
            if after_eq_trimmed.starts_with('{') {
                break after_eq_trimmed;
            }
        }
        offset += rel + marker.len();
    };

    let mut depth: i32 = 0;
    let mut in_string = false;
    let mut escape = false;
    let mut end_idx = None;

    for (idx, ch) in json_slice.char_indices() {
        if in_string {
            if escape {
                escape = false;
            } else if ch == '\\' {
                escape = true;
            } else if ch == '"' {
                in_string = false;
            }
            continue;
        }
        match ch {
            '"' => in_string = true,
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    end_idx = Some(idx + ch.len_utf8());
                    break;
                }
            }
            _ => {}
        }
    }

    let end = end_idx?;
    serde_json::from_str(&json_slice[..end]).ok()
}

fn extract_task_ids_from_props(props: &Map<String, Value>, seen: &mut HashSet<String>) -> Vec<String> {
    let mut ids = Vec::new();
    if let Some(Value::Array(list)) = props.get("tasklist") {
        for task in list {
            if let Some(obj) = task.as_object() {
                if let Some(id) = obj.get("taskId").and_then(Value::as_str) {
                    let trimmed = id.trim();
                    if !trimmed.is_empty() && seen.insert(trimmed.to_string()) {
                        ids.push(trimmed.to_string());
                    }
                }
            }
        }
    }
    ids
}

fn find_eva_components<'a>(
    node: &'a Value,
    target_name: &str,
    stop_at: &[&str],
    descend_into_matches: bool,
    out: &mut Vec<&'a Map<String, Value>>,
) {
    match node {
        Value::Array(arr) => {
            for item in arr {
                find_eva_components(item, target_name, stop_at, descend_into_matches, out);
            }
        }
        Value::Object(map) => {
            let is_comp = map.get("type").and_then(Value::as_str) == Some("Component");
            let name = map.get("name").and_then(Value::as_str).unwrap_or_default();

            if is_comp && name == target_name {
                out.push(map);
                if !descend_into_matches {
                    return;
                }
            } else if is_comp && stop_at.contains(&name) {
                return;
            }

            if let Some(children) = map.get("children") {
                find_eva_components(children, target_name, stop_at, descend_into_matches, out);
            }
            if let Some(Value::Array(slots)) = map.get("slots") {
                for slot in slots {
                    if let Some(children) = slot.get("children") {
                        find_eva_components(
                            children,
                            target_name,
                            stop_at,
                            descend_into_matches,
                            out,
                        );
                    }
                }
            }
        }
        _ => {}
    }
}

fn collect_eva_component_props<'a>(node: &'a Value, state: &mut HashMap<String, Vec<&'a Map<String, Value>>>) {
    match node {
        Value::Array(arr) => {
            for item in arr {
                collect_eva_component_props(item, state);
            }
        }
        Value::Object(map) => {
            if map.get("type").and_then(Value::as_str) == Some("Component") {
                if let (Some(name), Some(Value::Object(props))) = (
                    map.get("name").and_then(Value::as_str),
                    map.get("props"),
                ) {
                    state.entry(name.to_string()).or_default().push(props);
                }
            }
            if let Some(Value::Array(slots)) = map.get("slots") {
                for slot in slots {
                    if let Some(children) = slot.get("children") {
                        collect_eva_component_props(children, state);
                    }
                }
            }
            if let Some(children) = map.get("children") {
                collect_eva_component_props(children, state);
            }
        }
        _ => {}
    }
}

fn panel_label(panel: &Map<String, Value>, index: usize) -> String {
    let tab_item = panel.get("tabItem").and_then(Value::as_object);
    let content_from = |key: &str| -> Option<&str> {
        tab_item
            .and_then(|t| t.get(key))
            .and_then(Value::as_object)
            .and_then(|p| p.get("textContent"))
            .and_then(Value::as_object)
            .and_then(|tc| tc.get("content"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
    };
    content_from("tabItemProps")
        .or_else(|| content_from("activatedTabItemProps"))
        .map(str::to_string)
        .unwrap_or_else(|| format!("任务组 {}", index + 1))
}

fn extract_from_eva_layer_tree(layer_tree: &Value) -> Vec<TaskGroupCandidate> {
    let mut groups = Vec::new();
    let mut tabs_components = Vec::new();
    find_eva_components(layer_tree, "EvaTabs", &[], true, &mut tabs_components);

    for tabs in tabs_components {
        let active_panel_id = tabs
            .get("props")
            .and_then(|p| p.get("activatedTabPanelId"))
            .and_then(Value::as_str)
            .unwrap_or_default();

        let mut panels = Vec::new();
        if let Some(slots) = tabs.get("slots") {
            find_eva_components(slots, "EvaTabs.Panel", &["EvaTabs"], false, &mut panels);
        }

        for (idx, panel_comp) in panels.iter().enumerate() {
            let Some(panel_props) = panel_comp.get("props").and_then(Value::as_object) else {
                continue;
            };
            let mut task_comps = Vec::new();
            if let Some(slots) = panel_comp.get("slots") {
                find_eva_components(
                    slots,
                    "EraTasklistPc",
                    &["EvaTabs", "EvaTabs.Panel"],
                    false,
                    &mut task_comps,
                );
            }
            let mut task_ids = Vec::new();
            let mut seen = HashSet::new();
            for tc in task_comps {
                if let Some(props) = tc.get("props").and_then(Value::as_object) {
                    task_ids.extend(extract_task_ids_from_props(props, &mut seen));
                }
            }
            if task_ids.is_empty() {
                continue;
            }
            let pid = panel_props
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or_default();
            groups.push(TaskGroupCandidate {
                label: panel_label(panel_props, idx),
                task_ids,
                active: !active_panel_id.is_empty() && pid == active_panel_id,
                preview_names: Vec::new(),
            });
        }
    }
    groups
}

fn extract_flat_tasklists(layer_tree: &Value) -> Vec<TaskGroupCandidate> {
    let mut comps = Vec::new();
    find_eva_components(layer_tree, "EraTasklistPc", &[], true, &mut comps);

    let mut task_ids = Vec::new();
    let mut seen = HashSet::new();
    for comp in comps {
        if let Some(props) = comp.get("props").and_then(Value::as_object) {
            task_ids.extend(extract_task_ids_from_props(props, &mut seen));
        }
    }
    if task_ids.is_empty() {
        return Vec::new();
    }
    vec![TaskGroupCandidate {
        label: "直播间任务".to_string(),
        task_ids,
        active: true,
        preview_names: Vec::new(),
    }]
}

fn box_position(boxes: &[&Map<String, Value>], idx: usize) -> Option<(f64, f64)> {
    let b = boxes.get(idx)?;
    let left = b.get("left").and_then(Value::as_f64)?;
    let top = b.get("top").and_then(Value::as_f64)?;
    Some((left, top))
}

fn partition_group_indexes(
    group_count: usize,
    panel_count: usize,
    boxes: &[&Map<String, Value>],
) -> Vec<Vec<usize>> {
    if panel_count == 0 {
        return Vec::new();
    }
    if group_count <= panel_count {
        return (0..group_count).map(|i| vec![i]).collect();
    }

    let mut blocks: Vec<Vec<usize>> = Vec::new();
    for i in 0..group_count {
        let prev = if i > 0 { box_position(boxes, i - 1) } else { None };
        let cur = box_position(boxes, i);
        let same_row = match (prev, cur) {
            (Some((pl, pt)), Some((cl, ct))) => (pt - ct).abs() <= 10.0 && (pl - cl).abs() >= 200.0,
            _ => false,
        };
        if same_row {
            if let Some(last) = blocks.last_mut() {
                last.push(i);
                continue;
            }
        }
        blocks.push(vec![i]);
    }
    if blocks.len() == panel_count {
        return blocks;
    }

    let mut partitioned: Vec<Vec<usize>> = (0..panel_count.saturating_sub(1).min(group_count))
        .map(|i| vec![i])
        .collect();
    let rem_start = partitioned.len();
    if rem_start < group_count {
        partitioned.push((rem_start..group_count).collect());
    }
    partitioned
}

fn extract_from_state_map(state: &HashMap<String, Vec<&Map<String, Value>>>) -> Vec<TaskGroupCandidate> {
    let task_groups = state.get("EraTasklistPc").map(Vec::as_slice).unwrap_or(&[]);
    let panels = state.get("EvaTabs.Panel").map(Vec::as_slice).unwrap_or(&[]);
    let boxes = state.get("EvaPositionBox").map(Vec::as_slice).unwrap_or(&[]);
    let tabs = state.get("EvaTabs").map(Vec::as_slice).unwrap_or(&[]);

    if panels.is_empty() {
        let mut task_ids = Vec::new();
        let mut seen = HashSet::new();
        for tg in task_groups {
            task_ids.extend(extract_task_ids_from_props(tg, &mut seen));
        }
        if task_ids.is_empty() {
            return Vec::new();
        }
        return vec![TaskGroupCandidate {
            label: "直播间任务".to_string(),
            task_ids,
            active: true,
            preview_names: Vec::new(),
        }];
    }

    let active_panel_id = tabs
        .first()
        .and_then(|t| t.get("activatedTabPanelId"))
        .and_then(Value::as_str)
        .unwrap_or_default();

    let partitions = partition_group_indexes(task_groups.len(), panels.len(), boxes);
    let mut groups = Vec::new();
    for (idx, panel) in panels.iter().enumerate() {
        let Some(indices) = partitions.get(idx) else {
            continue;
        };
        let mut task_ids = Vec::new();
        let mut seen = HashSet::new();
        for &tg_idx in indices {
            if let Some(tg) = task_groups.get(tg_idx) {
                task_ids.extend(extract_task_ids_from_props(tg, &mut seen));
            }
        }
        if task_ids.is_empty() {
            continue;
        }
        let pid = panel.get("id").and_then(Value::as_str).unwrap_or_default();
        groups.push(TaskGroupCandidate {
            label: panel_label(panel, idx),
            task_ids,
            active: !active_panel_id.is_empty() && pid == active_panel_id,
            preview_names: Vec::new(),
        });
    }
    groups
}

pub fn extract_bili_live_task_groups(page_html: &str) -> Vec<TaskGroupCandidate> {
    if let Some(page_data) =
        extract_json_object_after_marker(page_html, "window.__BILIACT_EVAPAGEDATA__")
    {
        if let Some(layer_tree) = page_data.get("layerTree") {
            let groups = extract_from_eva_layer_tree(layer_tree);
            if !groups.is_empty() {
                return groups;
            }
            let mut eva_state = HashMap::new();
            collect_eva_component_props(layer_tree, &mut eva_state);
            let groups = extract_from_state_map(&eva_state);
            if !groups.is_empty() {
                return groups;
            }
            let groups = extract_flat_tasklists(layer_tree);
            if !groups.is_empty() {
                return groups;
            }
        }
    }

    if let Some(Value::Object(initial_state)) =
        extract_json_object_after_marker(page_html, "window.__initialState")
    {
        let mut map: HashMap<String, Vec<&Map<String, Value>>> = HashMap::new();
        for (k, v) in &initial_state {
            if let Value::Array(arr) = v {
                let objs: Vec<&Map<String, Value>> = arr.iter().filter_map(Value::as_object).collect();
                map.insert(k.clone(), objs);
            }
        }
        return extract_from_state_map(&map);
    }

    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_flat_era_tasklist_pc_without_tabs() {
        let html = r#"
        <script>
        window.__BILIACT_EVAPAGEDATA__ = {
          "layerTree": [
            {
              "type": "Component",
              "name": "EraTasklistPc",
              "props": {
                "tasklist": [
                  {"taskId": "taskA"},
                  {"taskId": "taskB"}
                ]
              }
            }
          ]
        };
        </script>
        "#;
        let groups = extract_bili_live_task_groups(html);
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].task_ids, vec!["taskA", "taskB"]);
    }

    #[test]
    fn extracts_multi_date_tabbed_groups() {
        let html = r#"
        <script>
        window.__BILIACT_EVAPAGEDATA__ = {
          "layerTree": [{
            "type": "Component",
            "name": "EvaTabs",
            "props": {"activatedTabPanelId": "p2"},
            "slots": [{
              "children": [
                {
                  "type": "Component",
                  "name": "EvaTabs.Panel",
                  "props": {"id": "p1", "tabItem": {"tabItemProps": {"textContent": {"content": "5月22日"}}}},
                  "slots": [{"children": [{"type": "Component", "name": "EraTasklistPc", "props": {"tasklist": [{"taskId": "d1"}]}}]}]
                },
                {
                  "type": "Component",
                  "name": "EvaTabs.Panel",
                  "props": {"id": "p2", "tabItem": {"tabItemProps": {"textContent": {"content": "5月23日"}}}},
                  "slots": [{"children": [{"type": "Component", "name": "EraTasklistPc", "props": {"tasklist": [{"taskId": "d2"}]}}]}]
                }
              ]
            }]
          }]
        };
        </script>
        "#;
        let groups = extract_bili_live_task_groups(html);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].label, "5月22日");
        assert!(!groups[0].active);
        assert_eq!(groups[1].label, "5月23日");
        assert!(groups[1].active);
        assert_eq!(groups[1].task_ids, vec!["d2"]);
    }

    #[test]
    fn extracts_minified_evapagedata_without_spaces_around_equals() {
        let html = r#"<script>window.__BILIACT_EVAPAGEDATA__={"layerTree":[{"type":"Component","name":"EraTasklistPc","props":{"tasklist":[{"taskId":"min1"}]}}]};</script>"#;
        let groups = extract_bili_live_task_groups(html);
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].task_ids, vec!["min1"]);
    }
}
