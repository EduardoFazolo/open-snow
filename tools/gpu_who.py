import re, subprocess, time
def snap():
    t = subprocess.run(["ioreg", "-r", "-c", "AGXDeviceUserClient", "-l", "-w0"], capture_output=True, text=True).stdout; out = {}
    for block in t.split("+-o AGXDeviceUserClient")[1:]:
        who = re.search(r'"IOUserClientCreator" = "([^"]+)"', block); used = sum(int(x) for x in re.findall(r'"accumulatedGPUTime"=(\d+)', block))
        if who: out[who.group(1)] = out.get(who.group(1), 0) + used
    return out
a = snap(); time.sleep(5); b = snap()
for k, v in sorted(((k, b[k] - a.get(k, b[k])) for k in b), key=lambda x: -x[1])[:6]: print(f"{v / 5e9 * 100:5.1f}% of the graphics chip  {k}")
