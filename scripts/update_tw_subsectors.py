#!/usr/bin/env python3
"""
從櫃買中心與證交所「產業價值鏈資訊平台 (ic.tpex.org.tw)」定期抓取台股官方次產業鏈分類，
產出靜態 JSON 檔 `data/tw-subsectors.json` 供 GAS 1 秒批次同步。

內建防呆機制：
- 禮貌延遲 (0.35s/頁) 與重試
- 品質門檻檢核（至少需抓到 >= 800 檔股票、>= 50 個次產業族群、>= 30 條產業鏈）
- 若網頁改版或抓取異常導致門檻未達，直接中止並保留原有 `data/tw-subsectors.json` 不覆蓋
"""

from __future__ import annotations

import datetime
import html
import json
import pathlib
import re
import sys
import time
import urllib.request

BASE_URL = "https://ic.tpex.org.tw"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

# 對應 PWA 類股雷達大分類
CHAIN_MAJOR_MAP = {
    # 電子上游
    "D000": "電子上游",  # 半導體
    "L000": "電子上游",  # 印刷電路板
    "J000": "電子上游",  # 被動元件
    # 電子中游
    "K000": "電子中游",  # 連接器
    "E000": "電子中游",  # 能源元件
    "6000": "電子中游",  # 自動化
    "A300": "電子中游",  # 電動車
    # 電子下游
    "F000": "電子下游",  # 電腦週邊
    "5300": "電子下游",  # 人工智慧
    "5400": "電子下游",  # 雲端運算
    "5500": "電子下游",  # 資通訊安全
    "5600": "電子下游",  # 大數據
    "5100": "電子下游",  # 區塊鏈
    "5200": "電子下游",  # 金融科技
    "5700": "電子下游",  # 體驗科技
    "5800": "電子下游",  # 運動科技
    "R000": "電子下游",  # 軟體服務
    "R300": "電子下游",  # 電子商務
    # 網通光電
    "I000": "網通光電",  # 通信網路
    "G000": "網通光電",  # 平面顯示器
    "H000": "網通光電",  # 觸控面板
    "A200": "網通光電",  # LED 照明
    "A100": "網通光電",  # 太陽能
    "4100": "網通光電",  # 太空衛星科技
    # 金融
    "U000": "金融",      # 金融
}

MIN_CHAINS = 30
MIN_SUB_SECTORS = 50
MIN_STOCKS = 800


def fetch_html(url: str, retries: int = 2) -> str:
    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
                },
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            if attempt < retries:
                time.sleep(1.2 * (attempt + 1))
    raise RuntimeError(f"無法讀取 {url}: {last_err}")


def clean_label(raw: str) -> str:
    txt = html.unescape(raw or "")
    txt = re.sub(r"<[^>]+>", " ", txt)
    # 避免標籤內含逗號或頓號影響 GAS splitTags_ 拆解
    txt = txt.replace("、", "/").replace(",", "/").replace("，", "/")
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt


def extract_chain_name(page_html: str, ic_code: str) -> str:
    m = re.search(r"<title>(.*?)</title>", page_html, re.S | re.I)
    if m:
        title_txt = clean_label(m.group(1))
        title_txt = re.sub(r"^.*?產業價值鏈資訊平台\s*>\s*", "", title_txt)
        title_txt = re.sub(r"(產業鏈簡介|產業簡介|簡介)$", "", title_txt).strip()
        if title_txt:
            return title_txt
    return ic_code


def parse_chain_page(page_html: str, ic_code: str) -> tuple[str, dict[str, list[str]]]:
    cleaned = re.sub(r"<noscript[\s\S]*?</noscript>", "", page_html, flags=re.I)
    chain_name = extract_chain_name(cleaned, ic_code)

    div_matches = list(
        re.finditer(
            r'<div\b[^>]*\bid=["\']companyList_([A-Za-z0-9_]+)["\'][^>]*>',
            cleaned,
            re.I,
        )
    )

    sub_to_codes: dict[str, list[str]] = {}
    for idx, m in enumerate(div_matches):
        tag_html = m.group(0)
        title_m = re.search(r'\btitle=["\']([^"\']*)["\']', tag_html, re.I)
        if not title_m:
            continue
        sub_title = clean_label(title_m.group(1))
        if not sub_title:
            continue

        start = m.end()
        if idx + 1 < len(div_matches):
            end = div_matches[idx + 1].start()
        else:
            tail_m = re.search(r"<script\b|</body>", cleaned[start:], re.I)
            end = start + tail_m.start() if tail_m else len(cleaned)

        block = cleaned[start:end]
        codes = re.findall(r"company_basic\.php\?stk_code=([1-9]\d{3})\b", block)
        if not codes:
            continue

        if sub_title == chain_name or sub_title.startswith(chain_name + "-"):
            sub_tag = sub_title
        else:
            sub_tag = f"{chain_name}-{sub_title}"

        existing = sub_to_codes.setdefault(sub_tag, [])
        for c in codes:
            if c not in existing:
                existing.append(c)

    return chain_name, sub_to_codes


def main() -> int:
    repo_root = pathlib.Path(__file__).resolve().parent.parent
    out_path = repo_root / "data" / "tw-subsectors.json"

    print("正在讀取 ic.tpex.org.tw 產業鏈清單...")
    index_html = fetch_html(f"{BASE_URL}/index.php")
    ic_codes = sorted(set(re.findall(r"introduce\.php\?ic=([A-Za-z0-9_]+)", index_html)))
    print(f"找到 {len(ic_codes)} 個產業鏈代碼")

    if len(ic_codes) < MIN_CHAINS:
        print(f"[ERROR] 產業鏈數量 ({len(ic_codes)}) 低於門檻 {MIN_CHAINS}，中止更新以保留舊檔。", file=sys.stderr)
        return 1

    stock_entries: dict[str, list[tuple[str, str, str]]] = {}
    chains_ok = 0
    unique_subs: set[str] = set()

    for ic in ic_codes:
        time.sleep(0.35)
        try:
            page_html = fetch_html(f"{BASE_URL}/introduce.php?ic={ic}")
            chain_name, sub_to_codes = parse_chain_page(page_html, ic)
        except Exception as exc:  # noqa: BLE001
            print(f"[WARN] 產業鏈 {ic} 抓取失敗：{exc}", file=sys.stderr)
            continue

        if sub_to_codes:
            chains_ok += 1
        major = CHAIN_MAJOR_MAP.get(ic, "傳產")

        for sub_tag, codes in sub_to_codes.items():
            unique_subs.add(sub_tag)
            for code in codes:
                stock_entries.setdefault(code, []).append((ic, major, sub_tag))

    stocks_out: dict[str, dict[str, object]] = {}
    final_subs: set[str] = set()

    for code in sorted(stock_entries.keys()):
        entries = stock_entries[code]
        # 若同時屬於電子/金融等明確產業鏈與「其他 (X000)」，優先取非 X000 標籤與非傳產大分類
        specific = [e for e in entries if e[0] != "X000"]
        chosen_entries = specific if specific else entries

        dedup_tags: list[str] = []
        primary_major = chosen_entries[0][1]
        for _, m_cat, s_tag in chosen_entries:
            if s_tag not in dedup_tags:
                dedup_tags.append(s_tag)
            if primary_major == "傳產" and m_cat != "傳產":
                primary_major = m_cat

        for t in dedup_tags:
            final_subs.add(t)

        stocks_out[code] = {
            "m": primary_major,
            "s": dedup_tags,
        }

    print(
        f"統計結果：成功產業鏈={chains_ok}/{len(ic_codes)}，"
        f"次產業族群={len(final_subs)}，股票檔數={len(stocks_out)}"
    )

    if chains_ok < MIN_CHAINS or len(final_subs) < MIN_SUB_SECTORS or len(stocks_out) < MIN_STOCKS:
        print(
            "[ERROR] 抓取結果未通過防呆品質門檻，已中止覆寫，保留現有 data/tw-subsectors.json。",
            file=sys.stderr,
        )
        return 1

    today_str = (datetime.datetime.utcnow() + datetime.timedelta(hours=8)).strftime("%Y-%m-%d")
    payload = {
        "source": "ic.tpex.org.tw",
        "updatedAt": today_str,
        "stats": {
            "chains": chains_ok,
            "subSectors": len(final_subs),
            "stocks": len(stocks_out),
        },
        "stocks": stocks_out,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"✅ 已成功輸出最新分類至 {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
