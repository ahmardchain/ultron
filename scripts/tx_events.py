import json, sys, subprocess
def dec(t, b):
    return json.loads(subprocess.run(["stellar","xdr","decode","--type",t,"--output","json"], input=b.encode(), capture_output=True).stdout)
d = json.load(sys.stdin)["result"]
if "--errors" in sys.argv:
    for e in d.get("diagnosticEventsXdr") or []:
        b = dec("DiagnosticEvent", e)["event"]["body"]["v0"]
        t = b["topics"]
        if t and t[0].get("symbol") == "host_fn_failed" and "contract" in t[1].get("error", {}):
            print(t[1]["error"]["contract"])
    sys.exit()
def val(x):
    if isinstance(x, dict):
        for k, v in x.items():
            if k in ("i128","u64","u32","symbol","address","string"): return v
    return x
for grp in (d.get("events") or {}).get("contractEventsXdr") or []:
    for e in grp:
        o = dec("ContractEvent", e); b = o["body"]["v0"]; t = b["topics"]
        name = t[0].get("symbol") if t else None
        cid = o.get("contract_id")
        data = b["data"]
        if name == "supply" or name == "withdraw":
            print(f"blend_{name} {cid} {json.dumps(data)}")
        elif name in ("position_opened","position_closed","match_settled","oracle_conflict","report_accepted"):
            club = next((x["u32"] for x in t[1:] if "u32" in x), None)
            extra = ""
            if isinstance(data, dict) and "map" in data:
                extra = " ".join(f"{m['key']['symbol']}={val(m['val'])}" for m in data["map"])
            print(f"{name} club={club} {extra}")
