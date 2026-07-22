import random
import config_loader


def _roll(sides):
    return random.randint(1, sides)


def roll_drink_count():
    return {"count": _roll(4)}


def roll_mixer_count():
    return {"count": 1 if _roll(2) == 1 else 2}


def _is_in_stock(ingredient_name, cfg):
    if ingredient_name is None:
        return True
    ing = cfg["ingredients"].get(ingredient_name, {})
    return ing.get("in_stock", True)


def _match_sub_roll(sub, sub_val):
    for key, ingredient in sub.items():
        if key in ("die", "_warning"):
            continue
        parts = key.split("-")
        if len(parts) == 2:
            lo, hi = int(parts[0]), int(parts[1])
            if lo <= sub_val <= hi:
                return ingredient
        elif sub_val == int(key):
            return ingredient
    return None


def roll_table_entry(table_name, max_attempts=40):
    """Roll ONE 1d20 category from dice_tables[table_name]. If that category
    has no sub_rolls, it's fully resolved here (with invisible stock-out
    auto-reroll, same as before). If it DOES have sub_rolls, this returns
    the bare category (has_sub_roll=True, ingredient=None) — the player
    rolls the sub-die themselves as a separate step via roll_sub_entry;
    we never pick it for them."""
    cfg = config_loader.get()
    table = cfg["dice_tables"][table_name]

    for _ in range(max_attempts):
        val = _roll(20)
        entry = next((e for e in table if e["num"] == val), None)
        if entry is None:
            continue

        if entry.get("type") == "special":
            return {
                "num": entry["num"], "name": entry.get("name", "Unknown"),
                "ingredient": None, "note": entry.get("note"),
                "type": entry.get("type"), "effect": entry.get("effect"),
                "has_sub_roll": False, "sub_rolls": None, "sub_roll": None,
            }

        if "sub_rolls" in entry:
            return {
                "num": entry["num"], "name": entry.get("name", "Unknown"),
                "ingredient": None, "note": entry.get("note"),
                "type": entry.get("type"), "effect": None,
                "has_sub_roll": True, "sub_rolls": entry["sub_rolls"], "sub_roll": None,
            }

        resolved = entry.get("ingredient")
        if _is_in_stock(resolved, cfg):
            return {
                "num": entry["num"], "name": entry.get("name", "Unknown"),
                "ingredient": resolved, "note": entry.get("note"),
                "type": entry.get("type"), "effect": None,
                "has_sub_roll": False, "sub_rolls": None, "sub_roll": None,
            }
        # else: silently reroll — stock-out auto-reroll is invisible, doesn't use the free reroll

    # Safety valve: entire table effectively 86'd
    if table_name == "mixers":
        return {"num": 0, "name": "No Mixer", "ingredient": None, "note": None,
                "type": "none", "effect": None, "has_sub_roll": False, "sub_rolls": None, "sub_roll": None}
    fallback = table[0]
    has_sub = "sub_rolls" in fallback
    return {
        "num": fallback["num"], "name": fallback.get("name"),
        "ingredient": None if has_sub else fallback.get("ingredient"),
        "note": fallback.get("note"), "type": fallback.get("type"), "effect": fallback.get("effect"),
        "has_sub_roll": has_sub, "sub_rolls": fallback.get("sub_rolls"), "sub_roll": None,
    }


def roll_sub_category(table_name, category_num, max_attempts=40):
    """Given a category the player already rolled and that has sub_rolls,
    roll ONLY the sub-die (the player's own separate roll) and resolve it
    to a specific ingredient, with the same invisible stock-out auto-reroll
    — scoped to just this sub-table, never touching the parent category."""
    cfg = config_loader.get()
    table = cfg["dice_tables"][table_name]
    entry = next((e for e in table if e["num"] == category_num), None)
    if entry is None or "sub_rolls" not in entry:
        return {"ingredient": None, "sub_roll": None}

    sub = entry["sub_rolls"]
    die_sides = int(sub["die"].replace("d", ""))

    for _ in range(max_attempts):
        sub_val = _roll(die_sides)
        resolved = _match_sub_roll(sub, sub_val)
        if resolved is None:
            continue
        if _is_in_stock(resolved, cfg):
            return {"ingredient": resolved, "sub_roll": sub_val}
        # else: silently reroll the sub-die only — invisible, doesn't use the free reroll

    fallback = next(v for k, v in sub.items() if k not in ("die", "_warning"))
    return {"ingredient": fallback, "sub_roll": None}
