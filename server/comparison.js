export function parseJson(input, label = "JSON") {
  if (typeof input !== "string") return input;
  try {
    return JSON.parse(input);
  } catch (error) {
    const location = error.message.match(/position (\d+)/)?.[1];
    throw new Error(`${label} contains invalid JSON${location ? ` near character ${location}` : ""}.`);
  }
}

const typeOf = (value) => {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
};

const childPath = (path, key, isArray) => (isArray ? `${path}[${key}]` : path ? `${path}.${key}` : key);

function ruleForPath(rules, path) {
  if (!Array.isArray(rules)) return null;
  const normalize = (value) => String(value || "").replace(/^response\./, "").replace(/\[\d+\]/g, "[0]");
  const target = normalize(path);
  return rules.find((rule) => rule && typeof rule.path === "string" && normalize(rule.path) === target && typeof rule.required === "boolean") || null;
}

function stableIdKey(item) {
  if (!item || typeof item !== "object" || Array.isArray(item) || !Object.hasOwn(item, "id")) return null;
  const idType = typeOf(item.id);
  if (!["string", "number", "boolean"].includes(idType)) return null;
  return `${idType}:${JSON.stringify(item.id)}`;
}

function uniqueIdMap(items) {
  const byId = new Map();
  for (let index = 0; index < items.length; index += 1) {
    const key = stableIdKey(items[index]);
    if (key === null || byId.has(key)) return null;
    byId.set(key, { item: items[index], index });
  }
  return byId;
}

/**
 * Compare JSON structure while ignoring ordinary primitive value changes.
 * Arrays of objects are matched by id only when both sides have unique,
 * primitive IDs; all other arrays retain index-based comparison.
 */
export function compareResponses(baseline, latest, validationRules = null) {
  const changes = [];
  const walk = (before, after, path = "response") => {
    const beforeType = typeOf(before);
    const afterType = typeOf(after);
    if (beforeType !== afterType) {
      changes.push({ path, previousValue: before, newValue: after, kind: "type_changed", severity: "breaking", message: `${beforeType} → ${afterType}` });
      return;
    }
    if (beforeType === "object") {
      const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
      for (const key of keys) {
        const nextPath = childPath(path === "response" ? "" : path, key, false);
        if (!(key in before)) changes.push({ path: nextPath, previousValue: undefined, newValue: after[key], kind: "added", severity: "non-breaking", message: "Field added" });
        else if (!(key in after)) {
          const rule = ruleForPath(validationRules, nextPath);
          changes.push({ path: nextPath, previousValue: before[key], newValue: undefined, kind: "removed", severity: rule?.required === false ? "non-breaking" : "breaking", message: "Field removed" });
        } else walk(before[key], after[key], nextPath);
      }
    } else if (beforeType === "array") {
      const beforeById = uniqueIdMap(before);
      const afterById = uniqueIdMap(after);
      const sameIds = beforeById && afterById;
      if (sameIds) {
        const afterIndexes = new Map([...afterById].map(([id, value]) => [id, value.index]));
        for (const [id, previous] of beforeById) {
          if (!afterById.has(id)) {
            changes.push({ path: childPath(path, previous.index, true), previousValue: previous.item, newValue: undefined, kind: "removed", severity: "breaking", message: "Array item removed" });
          } else {
            const nextIndex = afterIndexes.get(id);
            walk(previous.item, after[nextIndex], childPath(path, nextIndex, true));
          }
        }
        for (const [id, next] of afterById) {
          if (!beforeById.has(id)) changes.push({ path: childPath(path, next.index, true), previousValue: undefined, newValue: next.item, kind: "added", severity: "non-breaking", message: "Array item added" });
        }
        return;
      }
      const shared = Math.min(before.length, after.length);
      for (let i = 0; i < shared; i += 1) walk(before[i], after[i], childPath(path, i, true));
      for (let i = shared; i < before.length; i += 1) changes.push({ path: childPath(path, i, true), previousValue: before[i], newValue: undefined, kind: "removed", severity: "breaking", message: "Array item removed" });
      for (let i = shared; i < after.length; i += 1) changes.push({ path: childPath(path, i, true), previousValue: undefined, newValue: after[i], kind: "added", severity: "non-breaking", message: "Array item added" });
    }
  };
  walk(baseline, latest);
  const breaking = changes.filter((change) => change.severity === "breaking").length;
  const added = changes.filter((change) => change.kind === "added").length;
  return { changes, summary: { breaking, added, unchanged: changes.length === 0 } };
}





