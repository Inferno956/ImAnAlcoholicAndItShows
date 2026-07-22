import json
import os
import copy

CONFIG_DIR = os.path.join(os.path.dirname(__file__), "config")
LIVE_PATH = os.path.join(CONFIG_DIR, "menu_config.json")
DEFAULT_PATH = os.path.join(CONFIG_DIR, "menu_config.default.json")

REQUIRED_KEYS = {"categories", "spirits", "mixers", "extras", "drinks", "ingredients", "dice_tables"}

_config = None


def _validate(data):
    if not isinstance(data, dict):
        raise ValueError("Config must be a JSON object")
    missing = REQUIRED_KEYS - set(data.keys())
    if missing:
        raise ValueError(f"Missing required keys: {', '.join(sorted(missing))}")
    if not isinstance(data.get("drinks"), dict):
        raise ValueError("'drinks' must be an object")
    if not isinstance(data.get("ingredients"), dict):
        raise ValueError("'ingredients' must be an object")
    if not isinstance(data.get("dice_tables"), dict):
        raise ValueError("'dice_tables' must be an object")
    for table_name in ("drinks", "mixers", "wild"):
        if table_name not in data["dice_tables"]:
            raise ValueError(f"'dice_tables' missing '{table_name}' table")


def load():
    global _config
    path = LIVE_PATH if os.path.exists(LIVE_PATH) else DEFAULT_PATH
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    _validate(data)
    _config = data
    return _config


def get():
    if _config is None:
        return load()
    return _config


def get_client_config():
    cfg = get()
    return {
        "categories": cfg["categories"],
        "spirits": cfg["spirits"],
        "mixers": cfg["mixers"],
        "extras": cfg["extras"],
        "drinks": cfg["drinks"],
        "ingredients": cfg["ingredients"],
        "dice_tables": cfg["dice_tables"],
    }


def import_config(data):
    global _config
    _validate(data)
    with open(LIVE_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    _config = data
    return _config


def export_config():
    return copy.deepcopy(get())


def toggle_stock(ingredient_name, in_stock):
    cfg = get()
    if ingredient_name not in cfg["ingredients"]:
        raise KeyError(f"Unknown ingredient: {ingredient_name}")
    cfg["ingredients"][ingredient_name]["in_stock"] = in_stock
    with open(LIVE_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)
    return in_stock
