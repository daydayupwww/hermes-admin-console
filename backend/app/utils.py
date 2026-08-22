from typing import Any


def deep_diff(old: Any, new: Any, prefix: str = "") -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []
    if isinstance(old, dict) and isinstance(new, dict):
        keys = sorted(set(old) | set(new))
        for key in keys:
            path = f"{prefix}.{key}" if prefix else key
            if key not in old:
                changes.append({"path": path, "old": None, "new": new[key], "kind": "added"})
            elif key not in new:
                changes.append({"path": path, "old": old[key], "new": None, "kind": "removed"})
            else:
                changes.extend(deep_diff(old[key], new[key], path))
        return changes
    if old != new:
        changes.append({"path": prefix, "old": old, "new": new, "kind": "changed"})
    return changes
