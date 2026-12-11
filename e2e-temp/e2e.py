# Temporary: drives the release APK on an emulator through a cancelled and a completed print.
import re, subprocess, sys, time
import xml.etree.ElementTree as ET

PKG = "com.gatheringmoss.labelleaf"
log = []

def adb(*a, check=True):
    return subprocess.run(["adb", *a], check=check, capture_output=True, text=True, timeout=180).stdout

def nodes():
    for _ in range(5):
        adb("shell", "rm", "-f", "/sdcard/u.xml", check=False)
        adb("shell", "uiautomator", "dump", "/sdcard/u.xml", check=False)
        xml = adb("exec-out", "cat", "/sdcard/u.xml", check=False)
        try:
            return list(ET.fromstring(xml).iter("node"))
        except ET.ParseError:
            time.sleep(2)
    return []

def words(n):
    return (n.get("text") or "", n.get("content-desc") or "", n.get("resource-id") or "")

def tap_node(n):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))

def screen():
    return " | ".join(w for n in nodes() for w in words(n)[:2] if w)[:1500]

def find(pattern, wait=60, scroll=False, tap=False, clickable=False):
    end = time.time() + wait
    while time.time() < end:
        ns = nodes()
        stuck = [n for n in ns if n.get("text") == "Wait"]
        if stuck and any("isn't responding" in (n.get("text") or "") for n in ns):
            tap_node(stuck[0]); time.sleep(3); continue
        for n in ns:
            if clickable and n.get("clickable") != "true":
                continue
            if any(re.fullmatch(pattern, w, re.I) for w in words(n) if w):
                if tap:
                    tap_node(n)
                return n
        if scroll:
            adb("shell", "input", "swipe", "500", "1600", "500", "700", "300")
        time.sleep(2)
    raise AssertionError(f"not found: {pattern}. On screen: {screen()}")

def step(text):
    log.append(text); print(text, flush=True)

def free_left():
    n = find(r"\d+ free labels? left\.", scroll=True)
    return int(n.get("text").split()[0])

def print_button():
    find(r"Print|Print without checking", scroll=True, tap=True, clickable=True)

PRINT_FAB = r"com\.android\.printspooler:id/print_button"

def dialog():
    find(r"Select a printer|" + PRINT_FAB, wait=90)
    time.sleep(3)
    step("Android print window shows: " + screen()[:600])

def press_print():
    # A fresh emulator has no printer chosen. Choose Save as PDF, then press the print button.
    if not any(re.fullmatch(PRINT_FAB, w) for n in nodes() for w in words(n) if w):
        find("Select a printer", tap=True)
        find("Save as PDF", tap=True)
        time.sleep(3)
    find(PRINT_FAB, tap=True)

def back_in_app():
    end = time.time() + 60
    while time.time() < end:
        if any(n.get("package") == PKG for n in nodes()):
            return
        time.sleep(2)
    raise AssertionError("app did not come back: " + screen())

def open_print():
    adb("shell", "am", "force-stop", PKG)
    adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1")
    find("Print labels", wait=120, tap=True, clickable=True)

try:
    adb("install", "-r", sys.argv[1])
    adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1")
    find("Add a name", wait=180, tap=True, clickable=True)
    find("hoya carnosa krimson queen", tap=True)
    adb("shell", "input", "text", "hoya")
    time.sleep(3)
    # Look at the add screen with the keyboard up, after trying to scroll above it.
    keep = lambda: [n.get("bounds") for n in nodes() if n.get("content-desc") == "Keep exactly as typed"]
    shown = lambda: re.findall(r"mInputShown=\w+", adb("shell", "dumpsys", "input_method"))
    before = keep()
    adb("shell", "input", "swipe", "500", "1100", "500", "300", "400")
    time.sleep(3)
    step(f"keyboard: {shown()[:1]}, Keep button before scroll {before}, after {keep()}")
    # Keyboard stays up. Record where the Keep button sits against the keyboard, then tap it as is.
    adb("shell", "input", "text", "x"); time.sleep(2)
    adb("shell", "input", "keyevent", "67"); time.sleep(2)
    step(f"keyboard shown: {shown()}, screen height: {adb('shell','wm','size').strip()}, Keep button bounds: {keep()}")
    find("Keep exactly as typed", scroll=True, tap=True, clickable=True)
    find("Print labels", wait=30)
    step("tapped Keep exactly as typed with the keyboard up: queue screen reached")
    find("Print labels", tap=True, clickable=True)
    find(r"\d+ free labels? left\.", scroll=True)
    step("Print screen reached. Text shown: " + screen()[:900])
    assert free_left() == 30
    step("start: 30 free labels left")

    print_button(); dialog()
    adb("shell", "input", "keyevent", "BACK")
    back_in_app(); time.sleep(6)
    n = free_left(); step(f"after cancel in the print dialog: {n} left"); assert n == 30

    print_button(); dialog()
    press_print()
    # Save as PDF asks where to save. Back out of that too: the job is still not printed.
    find("save", wait=60)
    adb("shell", "input", "keyevent", "BACK"); time.sleep(3)
    if any(w == "com.android.printspooler:id/print_button" for x in nodes() for w in words(x)):
        adb("shell", "input", "keyevent", "BACK")
    back_in_app(); time.sleep(6)
    n = free_left(); step(f"after Print then cancel at the save step: {n} left"); assert n == 30

    print_button(); dialog()
    press_print()
    find("save", wait=60, tap=True, clickable=True)
    back_in_app(); time.sleep(8)
    n = free_left(); step(f"after a completed Save as PDF job: {n} left"); assert n == 29

    open_print()
    n = free_left(); step(f"after closing and reopening the app: {n} left"); assert n == 29

    # Extra, not fatal: choose 3 copies in the print window. One label printed three times should count 3.
    try:
        print_button(); dialog()
        press_print_prep = nodes()
        box = [n for n in press_print_prep if (n.get("resource-id") or "") == "com.android.printspooler:id/copies_edittext"]
        if not box:
            step("copies field not found, copies not tested")
        else:
            tap_node(box[0]); adb("shell", "input", "keyevent", "123")
            for _ in range(4): adb("shell", "input", "keyevent", "67")
            adb("shell", "input", "text", "3"); adb("shell", "input", "keyevent", "111")
            time.sleep(2)
            press_print()
            find("save", wait=60, tap=True, clickable=True)
            back_in_app(); time.sleep(8)
            n = free_left(); step(f"after a completed job with 3 copies chosen: {n} left (26 means copies counted)")
    except Exception as e:
        step("copies step could not run: " + str(e)[:200])
    print("::notice title=e2e::" + "%0A".join(log + ["E2E CHECK: PASS"]))
except Exception as e:
    msg = "%0A".join(log + ["E2E CHECK: FAIL", str(e).replace("%", "%25").replace("\n", " ")[:1800]])
    print("::error title=e2e::" + msg)
    sys.exit(1)
