import json
import os
import uuid
from datetime import datetime

LOG_PATH = os.path.join(os.path.dirname(__file__), "data", "orders_log.json")

_orders = {}


def _ensure_log():
    os.makedirs(os.path.dirname(LOG_PATH), exist_ok=True)
    if not os.path.exists(LOG_PATH):
        with open(LOG_PATH, "w", encoding="utf-8") as f:
            f.write("[]")


def _append_log(order):
    _ensure_log()
    with open(LOG_PATH, "r+", encoding="utf-8") as f:
        try:
            log = json.load(f)
        except json.JSONDecodeError:
            log = []
        log.append(order)
        f.seek(0)
        f.truncate()
        json.dump(log, f, indent=2, ensure_ascii=False)


def create_order(data):
    order = {
        "id": str(uuid.uuid4()),
        "guest_name": data.get("guest_name", "Anonymous"),
        "mode": data.get("mode", "menu"),
        "drink_name": data.get("drink_name"),
        "spirits": data.get("spirits", []),
        "mixers": data.get("mixers", []),
        "extras": data.get("extras", []),
        "roll_result": data.get("roll_result"),
        "note": data.get("note", ""),
        "status": "pending",
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "completed_at": None,
    }
    _orders[order["id"]] = order
    _append_log(order)
    return order


def mark_done(order_id):
    if order_id not in _orders:
        return None
    _orders[order_id]["status"] = "done"
    _orders[order_id]["completed_at"] = datetime.now().isoformat(timespec="seconds")
    return _orders[order_id]


def get_all():
    return list(_orders.values())


def get_pending():
    return [o for o in _orders.values() if o["status"] == "pending"]


def get_done():
    return [o for o in _orders.values() if o["status"] == "done"]
