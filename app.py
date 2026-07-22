from gevent import monkey
monkey.patch_all()

import os
import socket
import json
from flask import Flask, render_template, jsonify, request
from flask_socketio import SocketIO, emit
import config_loader
import orders_store
import dice_engine

app = Flask(__name__)
app.config["SECRET_KEY"] = "undine-bar-party-2026"
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="gevent")


def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


@app.route("/")
def guest():
    return render_template("guest.html")


@app.route("/orders")
def host():
    return render_template("host.html")


@app.route("/api/config")
def api_config():
    return jsonify(config_loader.get_client_config())


@app.route("/api/orders")
def api_orders():
    return jsonify(orders_store.get_all())


@app.route("/api/export")
def api_export():
    return jsonify(config_loader.export_config())


# --- Socket events ---

@socketio.on("connect")
def handle_connect():
    pass


@socketio.on("new_order")
def handle_new_order(data):
    order = orders_store.create_order(data)
    emit("order_created", order, broadcast=True)


@socketio.on("mark_done")
def handle_mark_done(data):
    order = orders_store.mark_done(data["id"])
    if order:
        emit("order_updated", {
            "id": order["id"],
            "status": "done",
            "completed_at": order["completed_at"],
        }, broadcast=True)


@socketio.on("stock_toggle")
def handle_stock_toggle(data):
    try:
        config_loader.toggle_stock(data["ingredient"], data["in_stock"])
        emit("stock_updated", {
            "ingredient": data["ingredient"],
            "in_stock": data["in_stock"],
        }, broadcast=True)
    except KeyError as e:
        emit("error", {"message": str(e)})


@socketio.on("roll_drink_count")
def handle_roll_drink_count(data=None):
    emit("roll_drink_count_result", dice_engine.roll_drink_count())


@socketio.on("roll_mixer_count")
def handle_roll_mixer_count(data=None):
    emit("roll_mixer_count_result", dice_engine.roll_mixer_count())


@socketio.on("roll_table_entry")
def handle_roll_table_entry(data):
    table = data.get("table", "drinks")
    result = dice_engine.roll_table_entry(table)
    emit("roll_table_entry_result", {"table": table, "result": result})


@socketio.on("roll_sub_entry")
def handle_roll_sub_entry(data):
    table = data.get("table", "drinks")
    category_num = data.get("num")
    result = dice_engine.roll_sub_category(table, category_num)
    emit("roll_sub_entry_result", {"table": table, "num": category_num, "result": result})


@socketio.on("config_import")
def handle_config_import(data):
    try:
        config_loader.import_config(data)
        emit("config_updated", config_loader.get_client_config(), broadcast=True)
    except (ValueError, KeyError) as e:
        emit("error", {"message": str(e)})


if __name__ == "__main__":
    config_loader.load()
    local_ip = get_local_ip()
    port = 5000
    url = f"http://{local_ip}:{port}"
    print(f"\n{'='*50}")
    print(f"  UNDINE BAR is live!")
    print(f"  Local:   http://localhost:{port}")
    print(f"  Network: {url}")
    print(f"{'='*50}")

    try:
        import qrcode
        qr = qrcode.QRCode(box_size=1, border=1)
        qr.add_data(url)
        qr.make(fit=True)
        qr.print_ascii(invert=True)
        print(f"\n  Scan to connect!\n")
    except ImportError:
        print(f"  (install qrcode for a QR code)\n")

    socketio.run(app, host="0.0.0.0", port=port, debug=False)
