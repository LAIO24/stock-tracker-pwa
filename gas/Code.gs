/**
 * ============================================================================
 * 台美股淨值、槓桿與策略追蹤 PWA — Google Apps Script 後端 (v2 完整版)
 * ----------------------------------------------------------------------------
 * 架構：純前端 PWA + Google Sheets 資料庫 + GAS Web App API
 * 執行環境：Google Apps Script (V8 Runtime)
 * 時區基準：Asia/Taipei (UTC+8)
 *
 * 【安全升級保證】
 * setupSheets() 採非破壞性欄位補齊設計：若工作表已存在，僅比對第一列表頭並
 * 向右補齊缺少的欄位，絕對不會清空或覆蓋使用者現有的持股、資金與紀錄。
 * ============================================================================
 */

// ============================ 全域常數設定 ============================

const TIMEZONE = 'Asia/Taipei';
const US_TIMEZONE = 'America/New_York';
const MAX_HISTORY_DAYS = 21;

const SHEET_NAMES = {
  HOLDINGS: '1_持股明細',
  FUNDS: '2_資金與槓桿',
  NAV_HISTORY: '3_每日淨值紀錄',
  STRATEGIES: '4_策略與智慧單規則',
  SECTORS: '5_類股與成分股',
  TRANSACTIONS: '6_交易紀錄',
  BENCHMARKS: '7_比較基準設定',
  CASHFLOWS: '8_資金收支流水',
  JOURNALS: '9_心得覆盤紀錄',
  PLEDGES: '10_質押借款紀錄',
  MA_CACHE: '9_均線技術快取',
  MA_RULES: '10_均線策略規則',
};

const SHEET_ALIAS_MAP = {
  '1_持股明細': SHEET_NAMES.HOLDINGS,
  holdings: SHEET_NAMES.HOLDINGS,
  '2_資金與槓桿': SHEET_NAMES.FUNDS,
  funds: SHEET_NAMES.FUNDS,
  '3_每日淨值紀錄': SHEET_NAMES.NAV_HISTORY,
  navHistory: SHEET_NAMES.NAV_HISTORY,
  '4_策略與智慧單規則': SHEET_NAMES.STRATEGIES,
  strategies: SHEET_NAMES.STRATEGIES,
  '5_類股與成分股': SHEET_NAMES.SECTORS,
  sectors: SHEET_NAMES.SECTORS,
  '6_交易紀錄': SHEET_NAMES.TRANSACTIONS,
  transactions: SHEET_NAMES.TRANSACTIONS,
  '7_比較基準設定': SHEET_NAMES.BENCHMARKS,
  benchmarks: SHEET_NAMES.BENCHMARKS,
  '8_資金收支流水': SHEET_NAMES.CASHFLOWS,
  cashflows: SHEET_NAMES.CASHFLOWS,
  '9_心得覆盤紀錄': SHEET_NAMES.JOURNALS,
  journals: SHEET_NAMES.JOURNALS,
  '10_質押借款紀錄': SHEET_NAMES.PLEDGES,
  pledges: SHEET_NAMES.PLEDGES,
  '9_均線技術快取': SHEET_NAMES.MA_CACHE,
  maCache: SHEET_NAMES.MA_CACHE,
  '10_均線策略規則': SHEET_NAMES.MA_RULES,
  maRules: SHEET_NAMES.MA_RULES,
};

// 十個分頁標準表頭
const HEADERS = {
  [SHEET_NAMES.HOLDINGS]: [
    'ID', '券商', '市場', '代號', '名稱', '股數', '成本均價',
    '現價', '漲跌幅%', '交易類型', '方向', '合約乘數', '占用保證金',
    '融資成數%', '融券成數%', '融資利率%',
    '採用策略', '建倉基數張數', '智慧單參數JSON', '智慧單設定紀錄', '更新時間',
    '是否質押', '質押股數', '實付總成本', '買進手續費', '期初庫存', '累計除權息金額', '成交匯率',
  ],
  [SHEET_NAMES.FUNDS]: [
    '券商', '帳戶類型', '初始本金', '初始已實現累積金額', '初始帳戶剩餘現金',
    '略過狀態', '已略過差異金額', '貸款金額', '貸款利率%', '維持率警示水位%', '備註',
    '手續費折數(折)', '整股最低手續費', '零股最低手續費', '期權每口手續費',
    '幣別', '美股單筆手續費', '美股費率模式', '美股費率參數', '啟用台幣複委託', '排序',
  ],
  [SHEET_NAMES.NAV_HISTORY]: [
    '日期', '合併總淨值TWD', '台股淨值TWD', '美股淨值USD', '美股淨值TWD',
    '總投入本金', '總持股曝險市值', '槓桿倍數', '預估月利息',
    '台股當月報酬%', '台股當季報酬%', '台股當年報酬%',
    '美股當月報酬%', '美股當季報酬%', '美股當年報酬%', '基準報酬JSON',
    '投資部位淨值TWD', '全資產淨值TWD',
  ],
  [SHEET_NAMES.STRATEGIES]: [
    '策略名稱', '策略類型', '初始基數設定', '網格間距%', '每階買賣張數',
    '防守停損%', '保本啟動獲利%', '階梯移動停利JSON', '買進前檢查項目JSON', '備註', '排序',
  ],
  [SHEET_NAMES.SECTORS]: [
    '大分類', '細項分類', '市場', '代號', '名稱',
    '現價', '當日漲跌幅%', '5日漲跌幅%', '20日漲跌幅%', '近21日收盤紀錄',
    '手動鎖定分類', '最後更新日',
  ],
  [SHEET_NAMES.TRANSACTIONS]: [
    'ID', '日期', '券商', '市場', '代號', '名稱', '買賣別',
    '交易類型', '股數', '成交價', '手續費與稅', '已實現損益', '策略', '備註',
    '現金異動金額', '持倉自有成本異動', '手續費', '交易稅', '交易稅率%', '幣別', '成交匯率',
  ],
  [SHEET_NAMES.BENCHMARKS]: [
    '代號', '顯示名稱', '市場別', '月初收盤', '季初收盤',
    '年初收盤', '最新收盤', '當月報酬%', '當季報酬%', '當年報酬%', '當日漲跌幅%',
  ],
  [SHEET_NAMES.CASHFLOWS]: [
    'ID', '日期', '帳戶名稱', '收支別', '類別圖示', '金額', '備註', '幣別', '成交匯率',
  ],
  [SHEET_NAMES.JOURNALS]: [
    'ID', '日期', '標題', '關聯標的代號', '心情/盤勢標籤', '心得內容', '更新時間',
  ],
  [SHEET_NAMES.PLEDGES]: [
    'ID', '券商', '質押借款金額', '質押利率%', '擔保品明細JSON', '資金入交割戶', '借款日期', '備註',
  ],
  [SHEET_NAMES.MA_CACHE]: [
    '代號', '市場', '最新收盤日', '最新收盤價', '前一日收盤價',
    'MA5', 'MA10', 'MA20', 'MA60', 'MA120', 'MA240',
    'MA斜率JSON', 'MA交叉JSON', '均線排列狀態', '更新時間',
  ],
  [SHEET_NAMES.MA_RULES]: [
    '規則ID', '套用範圍', '目標對象', '規則名稱', '條件類型',
    '主均線', '次均線', '門檻數值', '警示等級', '行動備註', '啟用', '建立時間',
  ],
};

// 即時匯率存放於 2_資金與槓桿 Z1/Z2，避免干擾左側 A~T 欄資料與後續擴充
const FX_CELL_LABEL = 'Z1';
const FX_CELL_FORMULA = 'Z2';

const API_ENDPOINTS = {
  TWSE_RWD_STOCK_ALL: 'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY_ALL?response=json',
  TWSE_STOCK_ALL: 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL',
  TWSE_COMPANY_INFO: 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L',
  TPEX_STOCK_ALL: 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes',
  TPEX_COMPANY_INFO: 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O',
  YAHOO_CHART_BASE: 'https://query1.finance.yahoo.com/v8/finance/chart/',
  YAHOO_SEARCH_BASE: 'https://query1.finance.yahoo.com/v1/finance/search',
  REMOTE_SUBSECTORS_URL: 'https://raw.githubusercontent.com/LAIO24/stock-tracker-pwa/main/data/tw-subsectors.json',
};

const BROWSER_FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
};

const PROP_KEYS = {
  LAST_USD_TWD: 'LAST_USD_TWD',
  LAST_USD_TWD_AT: 'LAST_USD_TWD_AT',
  LAST_UPDATE_SUMMARY: 'LAST_UPDATE_SUMMARY',
  LAST_QUOTE_DATE: 'LAST_QUOTE_DATE',
  LAST_SYNC_AT: 'LAST_SYNC_AT',
};

const DASHBOARD_CACHE_PREFIX = 'STP_DASH_V5_';
const DASHBOARD_CACHE_TTL_SEC = 300;
const DASHBOARD_CACHE_CHUNK_SIZE = 80000;
const DASHBOARD_CACHE_MAX_CHUNKS = 16;
const LOOKUP_SYMBOL_CACHE_PREFIX = 'STP_SYM_V1_';
const LOOKUP_SYMBOL_CACHE_TTL_SEC = 21600; // 6 小時

// 證交所/櫃買中心產業代碼預設對應表（大分類 + 細項分類，作為關鍵字細分之基準與備援）
const TW_INDUSTRY_MAP = {
  '01': { major: '傳產', sub: '水泥工業' },
  '02': { major: '傳產', sub: '食品工業' },
  '03': { major: '傳產', sub: '塑膠工業' },
  '04': { major: '傳產', sub: '紡織纖維' },
  '05': { major: '傳產', sub: '電機機械' },
  '06': { major: '傳產', sub: '電器電纜' },
  '08': { major: '傳產', sub: '玻璃陶瓷' },
  '09': { major: '傳產', sub: '造紙工業' },
  '10': { major: '傳產', sub: '鋼鐵工業' },
  '11': { major: '傳產', sub: '橡膠工業' },
  '12': { major: '傳產', sub: '汽車工業' },
  '14': { major: '傳產', sub: '建材營造' },
  '15': { major: '傳產', sub: '航運業' },
  '16': { major: '傳產', sub: '觀光餐旅' },
  '17': { major: '金融', sub: '金融保險' },
  '18': { major: '傳產', sub: '貿易百貨' },
  '19': { major: '傳產', sub: '綜合' },
  '20': { major: '傳產', sub: '其他業' },
  '21': { major: '傳產', sub: '化學工業' },
  '22': { major: '傳產', sub: '生技醫療' },
  '23': { major: '傳產', sub: '油電燃氣' },
  '24': { major: '電子上游', sub: '半導體' },
  '25': { major: '電子下游', sub: '電腦及週邊設備' },
  '26': { major: '網通光電', sub: '光電業' },
  '27': { major: '網通光電', sub: '通信網路' },
  '28': { major: '電子上游', sub: '電子零組件' },
  '29': { major: '電子下游', sub: '電子通路' },
  '30': { major: '電子下游', sub: '資訊服務' },
  '31': { major: '電子下游', sub: '其他電子' },
  '32': { major: '傳產', sub: '文化創意' },
  '33': { major: '傳產', sub: '農業科技' },
  '34': { major: '電子下游', sub: '電子商務' },
  '35': { major: '傳產', sub: '綠能環保' },
  '36': { major: '電子下游', sub: '數位雲端' },
  '37': { major: '傳產', sub: '運動休閒' },
  '38': { major: '傳產', sub: '居家生活' },
};

// 中文產業名稱反查產業代碼（相容部分 OpenAPI 直接回傳中文產業別時）
const TW_INDUSTRY_NAME_TO_CODE = {
  水泥工業: '01',
  食品工業: '02',
  塑膠工業: '03',
  紡織纖維: '04',
  電機機械: '05',
  電器電纜: '06',
  玻璃陶瓷: '08',
  造紙工業: '09',
  鋼鐵工業: '10',
  橡膠工業: '11',
  汽車工業: '12',
  建材營造: '14',
  航運業: '15',
  觀光餐旅: '16',
  觀光事業: '16',
  金融保險: '17',
  金融保險業: '17',
  貿易百貨: '18',
  綜合: '19',
  其他業: '20',
  其他: '20',
  化學工業: '21',
  生技醫療: '22',
  生技醫療業: '22',
  油電燃氣: '23',
  油電燃氣業: '23',
  半導體: '24',
  半導體業: '24',
  電腦及週邊設備: '25',
  電腦及週邊設備業: '25',
  光電業: '26',
  通信網路: '27',
  通信網路業: '27',
  電子零組件: '28',
  電子零組件業: '28',
  電子通路: '29',
  電子通路業: '29',
  資訊服務: '30',
  資訊服務業: '30',
  其他電子: '31',
  其他電子業: '31',
  文化創意: '32',
  文化創意業: '32',
  農業科技: '33',
  農業科技業: '33',
  電子商務: '34',
  綠能環保: '35',
  數位雲端: '36',
  運動休閒: '37',
  居家生活: '38',
};


// ============================================================================
// 1. 安全建表與欄位升級 (setupSheets)
// ============================================================================

/**
 * 一鍵安全初始化 / 升級 10 個工作表：
 * - 工作表不存在時：建立工作表並寫入完整表頭與預設通用範本。
 * - 工作表已存在時：僅檢查第一列表頭，向右補齊缺少的欄位，絕不清空或覆蓋現有資料。
 */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('找不到綁定的 Google 試算表，請從試算表「擴充功能 > Apps Script」執行。');
  }

  const orderedNames = [
    SHEET_NAMES.HOLDINGS,
    SHEET_NAMES.FUNDS,
    SHEET_NAMES.NAV_HISTORY,
    SHEET_NAMES.STRATEGIES,
    SHEET_NAMES.SECTORS,
    SHEET_NAMES.TRANSACTIONS,
    SHEET_NAMES.BENCHMARKS,
    SHEET_NAMES.CASHFLOWS,
    SHEET_NAMES.JOURNALS,
    SHEET_NAMES.PLEDGES,
    SHEET_NAMES.MA_CACHE,
    SHEET_NAMES.MA_RULES,
  ];

  const migrationLogs = [];

  orderedNames.forEach((name) => {
    const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    const added = ensureSheetColumnsSafely_(sheet, HEADERS[name]);
    if (added.length > 0) {
      migrationLogs.push(`${name} 補齊欄位: ${added.join(', ')}`);
    }
    sheet.setFrozenRows(1);
    sheet.setRowHeight(1, 30);
  });

  // 各表格式設定與安全預設資料（僅在表格空白時寫入）
  setupHoldingsFormatting_(ss.getSheetByName(SHEET_NAMES.HOLDINGS));
  setupFundsExtras_(ss.getSheetByName(SHEET_NAMES.FUNDS));
  setupNavFormatting_(ss.getSheetByName(SHEET_NAMES.NAV_HISTORY));
  setupDefaultStrategiesIfEmpty_(ss.getSheetByName(SHEET_NAMES.STRATEGIES));
  setupSectorsFormatting_(ss.getSheetByName(SHEET_NAMES.SECTORS));
  setupTransactionsFormatting_(ss.getSheetByName(SHEET_NAMES.TRANSACTIONS));
  setupDefaultBenchmarksIfEmpty_(ss.getSheetByName(SHEET_NAMES.BENCHMARKS));
  setupCashflowsFormatting_(ss.getSheetByName(SHEET_NAMES.CASHFLOWS));
  setupJournalsFormatting_(ss.getSheetByName(SHEET_NAMES.JOURNALS));
  setupPledgesFormatting_(ss.getSheetByName(SHEET_NAMES.PLEDGES));
  setupMaCacheFormatting_(ss.getSheetByName(SHEET_NAMES.MA_CACHE));
  setupMaRulesFormatting_(ss.getSheetByName(SHEET_NAMES.MA_RULES));

  // 自動移除完全空白的預設工作表（工作表1 / Sheet1）
  ['工作表1', 'Sheet1'].forEach((defaultName) => {
    const defaultSheet = ss.getSheetByName(defaultName);
    if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
      ss.deleteSheet(defaultSheet);
    }
  });

  SpreadsheetApp.flush();
  Logger.log('✅ setupSheets 安全建表與升級完成：' + (migrationLogs.length ? migrationLogs.join(' | ') : '所有欄位皆已最新'));
  return {
    ok: true,
    message: '試算表安全建表/欄位升級完成（12 個分頁已就緒，現有資料完整保留）',
    migrationLogs,
  };
}

/**
 * 核心非破壞性表頭比對器：
 * 只在工作表第一列尾端補齊缺少的新欄位，絕不刪除、覆寫或打亂既有欄位與資料列。
 */
function ensureSheetColumnsSafely_(sheet, expectedHeaders) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow === 0 || lastCol === 0) {
    sheet.getRange(1, 1, 1, expectedHeaders.length)
      .setValues([expectedHeaders])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    return expectedHeaders.slice();
  }

  // 若為 2_資金與槓桿 舊版，先把舊 K1/K2 與 P1/P2 匯率公式清到 Z1/Z2，避免向右補欄撞到 K/P 欄
  if (sheet.getName() === SHEET_NAMES.FUNDS) {
    if (lastCol >= 11) {
      const k1Val = String(sheet.getRange('K1').getValue() || '').trim();
      if (k1Val === '即時匯率(USDTWD)') {
        sheet.getRange('K1:K8').clear();
      }
    }
    if (lastCol >= 16) {
      const p1Val = String(sheet.getRange('P1').getValue() || '').trim();
      if (p1Val === '即時匯率(USDTWD)') {
        sheet.getRange('P1:P8').clear();
      }
    }
  }

  const currentLastCol = Math.max(sheet.getLastColumn(), 1);
  const currentHeaders = sheet.getRange(1, 1, 1, currentLastCol).getValues()[0]
    .map((h) => String(h || '').trim());

  // 只看左側連續有效表頭區段（避免右側輔助欄 Z 造成空欄計算錯誤）
  let effectiveColCount = 0;
  for (let i = 0; i < currentHeaders.length; i++) {
    if (currentHeaders[i]) {
      effectiveColCount = i + 1;
    } else {
      break;
    }
  }

  const existingSet = {};
  for (let i = 0; i < effectiveColCount; i++) {
    existingSet[currentHeaders[i]] = true;
  }

  const missingHeaders = expectedHeaders.filter((h) => !existingSet[h]);
  if (missingHeaders.length > 0) {
    const startCol = effectiveColCount + 1;
    sheet.getRange(1, startCol, 1, missingHeaders.length)
      .setValues([missingHeaders])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
  }

  return missingHeaders;
}

function setupHoldingsFormatting_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 200);
  setColFormatIfPresent_(sheet, colMap, 'ID', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '代號', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '採用策略', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '股數', maxRows, '#,##0.######');
  setColFormatIfPresent_(sheet, colMap, '成本均價', maxRows, '#,##0.####');
  setColFormatIfPresent_(sheet, colMap, '現價', maxRows, '#,##0.####');
  setColFormatIfPresent_(sheet, colMap, '漲跌幅%', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '合約乘數', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '占用保證金', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '融資成數%', maxRows, '0.##');
  setColFormatIfPresent_(sheet, colMap, '融券成數%', maxRows, '0.##');
  setColFormatIfPresent_(sheet, colMap, '融資利率%', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '建倉基數張數', maxRows, '#,##0.####');
  setColFormatIfPresent_(sheet, colMap, '質押股數', maxRows, '#,##0.######');
  setColFormatIfPresent_(sheet, colMap, '實付總成本', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '買進手續費', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '累計除權息金額', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '成交匯率', maxRows, '0.####');

  // 安全補齊既有持股的空白 累計除權息金額 為 0（絕不覆蓋已填數值或實付總成本）
  const holdingRows = readSheetObjects_(sheet);
  holdingRows.forEach((row) => {
    const val = row['累計除權息金額'];
    if (val === '' || val === null || val === undefined) {
      updateRowByObject_(sheet, row._rowIndex, { 累計除權息金額: 0 });
    }
  });
}

function setupFundsExtras_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 100);
  setColFormatIfPresent_(sheet, colMap, '初始本金', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '初始已實現累積金額', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '初始帳戶剩餘現金', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '已略過差異金額', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '總本金含貸款', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '貸款金額', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '貸款利率%', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '維持率警示水位%', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '累計已實現損益', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '手續費折數(折)', maxRows, '0.##');
  setColFormatIfPresent_(sheet, colMap, '整股最低手續費', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '零股最低手續費', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '期權每口手續費', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '幣別', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '美股單筆手續費', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '美股費率模式', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '美股費率參數', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '排序', maxRows, '0');

  // 安全補齊既有帳戶的空白預設值（絕不覆蓋已填數值或期初欄位）
  const fundRows = readSheetObjects_(sheet);
  fundRows.forEach((row) => {
    const patch = {};
    let needPatch = false;
    const isBlank = (v) => v === '' || v === null || v === undefined;
    if (isBlank(row['手續費折數(折)'])) { patch['手續費折數(折)'] = 6; needPatch = true; }
    if (isBlank(row['整股最低手續費'])) { patch['整股最低手續費'] = 20; needPatch = true; }
    if (isBlank(row['零股最低手續費'])) { patch['零股最低手續費'] = 1; needPatch = true; }
    if (isBlank(row['期權每口手續費'])) { patch['期權每口手續費'] = 0; needPatch = true; }
    if (isBlank(row['幣別'])) { patch['幣別'] = 'TWD'; needPatch = true; }
    if (isBlank(row['美股單筆手續費'])) { patch['美股單筆手續費'] = 0; needPatch = true; }
    if (isBlank(row['美股費率模式'])) {
      const existingFlat = parseNumber_(row['美股單筆手續費']) || 0;
      patch['美股費率模式'] = existingFlat > 0 ? 'flat' : 'zero';
      needPatch = true;
    }
    if (isBlank(row['啟用台幣複委託'])) { patch['啟用台幣複委託'] = false; needPatch = true; }
    if (needPatch) {
      updateRowByObject_(sheet, row._rowIndex, patch);
    }
  });

  // 於 Z1 / Z2 維護即時美元匯率（遠離左側資料欄）
  sheet.getRange(FX_CELL_LABEL)
    .setValue('即時匯率(USDTWD)')
    .setFontWeight('bold')
    .setBackground('#0f766e')
    .setFontColor('#ffffff')
    .setHorizontalAlignment('center');
  sheet.getRange(FX_CELL_FORMULA)
    .setFormula('=GOOGLEFINANCE("CURRENCY:USDTWD")')
    .setNumberFormat('0.0000');
}

function setupNavFormatting_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 500);
  setColFormatIfPresent_(sheet, colMap, '日期', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '合併總淨值TWD', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '投資部位淨值TWD', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '全資產淨值TWD', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '台股淨值TWD', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '美股淨值USD', maxRows, '#,##0.00');
  setColFormatIfPresent_(sheet, colMap, '美股淨值TWD', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '總投入本金', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '總持股曝險市值', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '槓桿倍數', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '預估月利息', maxRows, '#,##0');
  ['台股當月報酬%', '台股當季報酬%', '台股當年報酬%', '美股當月報酬%', '美股當季報酬%', '美股當年報酬%']
    .forEach((h) => setColFormatIfPresent_(sheet, colMap, h, maxRows, '0.00'));
}

/**
 * 公開通用策略範本（僅在 4_策略與智慧單規則 完全空白時寫入，絕不寫死個人私房參數）
 */
function setupDefaultStrategiesIfEmpty_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 100);
  setColFormatIfPresent_(sheet, colMap, 'ID', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '策略名稱', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '排序', maxRows, '0');

  const existing = readSheetObjects_(sheet, ['策略名稱', 'ID']);
  if (existing.length > 0) return;

  const headers = getSheetHeaders_(sheet);
  const templates = [
    {
      策略名稱: '無策略',
      策略類型: 'none',
      初始基數設定: '',
      '網格間距%': '',
      每階買賣張數: '',
      '防守停損%': '',
      '保本啟動獲利%': '',
      階梯移動停利JSON: '',
      買進前檢查項目JSON: '[]',
      備註: '僅記錄買賣價格與損益，不產生智慧單提醒。',
    },
    {
      策略名稱: '存股策略',
      策略類型: 'grid',
      初始基數設定: '',
      '網格間距%': '',
      每階買賣張數: '',
      '防守停損%': '',
      '保本啟動獲利%': '',
      階梯移動停利JSON: '',
      買進前檢查項目JSON: JSON.stringify([
        '確認所屬產業與資金輪動位階',
        '確認分批資金上限與可加碼階數',
        '依試算價格於券商設定雙向網格智慧單',
      ]),
      備註: '網格分批買賣策略（無停損），網格間距%與張數由個人依標的自行填寫。',
    },
    {
      策略名稱: '波段策略',
      策略類型: 'swing',
      初始基數設定: '',
      '網格間距%': '',
      每階買賣張數: '',
      '防守停損%': '',
      '保本啟動獲利%': '',
      階梯移動停利JSON: '[]',
      買進前檢查項目JSON: JSON.stringify([
        '確認大盤趨勢與族群強弱位階',
        '確認防守停損點與單筆最大虧損承受度',
        '確認保本門檻與階梯移動停利設定',
      ]),
      備註: '波段交易策略（無網格），停損%、保本%與階梯移動停利皆可於試算表或 APP 自訂。',
    },
    {
      策略名稱: '長線存股',
      策略類型: 'dividend',
      初始基數設定: '',
      '網格間距%': '',
      每階買賣張數: '',
      '防守停損%': '',
      '保本啟動獲利%': '',
      階梯移動停利JSON: '',
      買進前檢查項目JSON: JSON.stringify([
        '確認公司基本面競爭力與現金流穩定',
        '確認為長期閒置資金且未過度槓桿',
      ]),
      備註: '長期持有領息與複利成長，買進前核對檢查清單即可，不跳停損或網格提醒。',
    },
  ];

  const matrix = templates.map((tpl) => headers.map((h) => (tpl[h] !== undefined ? tpl[h] : '')));
  sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
}

function setupCashflowsFormatting_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 500);
  setColFormatIfPresent_(sheet, colMap, 'ID', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '日期', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '金額', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '幣別', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '成交匯率', maxRows, '0.####');

  // 安全補齊既有收支流水的空白 幣別 為 TWD（絕不覆蓋已填值）
  const rows = readSheetObjects_(sheet);
  rows.forEach((row) => {
    if (row['幣別'] === '' || row['幣別'] === null || row['幣別'] === undefined) {
      updateRowByObject_(sheet, row._rowIndex, { 幣別: 'TWD' });
    }
  });
}

function setupJournalsFormatting_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 500);
  setColFormatIfPresent_(sheet, colMap, 'ID', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '日期', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '關聯標的代號', maxRows, '@');
}

function setupPledgesFormatting_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 300);
  setColFormatIfPresent_(sheet, colMap, 'ID', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '質押借款金額', maxRows, '#,##0');
  setColFormatIfPresent_(sheet, colMap, '質押利率%', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '借款日期', maxRows, '@');
}

function setupSectorsFormatting_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 2200);
  setColFormatIfPresent_(sheet, colMap, '代號', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '現價', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '當日漲跌幅%', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '5日漲跌幅%', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '20日漲跌幅%', maxRows, '0.00');
  setColFormatIfPresent_(sheet, colMap, '近21日收盤紀錄', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '最後更新日', maxRows, '@');
}

function setupTransactionsFormatting_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 500);
  setColFormatIfPresent_(sheet, colMap, 'ID', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '日期', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '代號', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '策略', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '股數', maxRows, '#,##0.######');
  setColFormatIfPresent_(sheet, colMap, '成交價', maxRows, '#,##0.####');
  setColFormatIfPresent_(sheet, colMap, '手續費與稅', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '手續費', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '交易稅', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '交易稅率%', maxRows, '0.###');
  setColFormatIfPresent_(sheet, colMap, '已實現損益', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '現金異動金額', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '持倉自有成本異動', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '幣別', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '成交匯率', maxRows, '0.####');

  // 安全補齊既有交易紀錄的空白 幣別 為 TWD（絕不覆蓋已填值）
  const txRows = readSheetObjects_(sheet);
  txRows.forEach((row) => {
    if (row['幣別'] === '' || row['幣別'] === null || row['幣別'] === undefined) {
      updateRowByObject_(sheet, row._rowIndex, { 幣別: 'TWD' });
    }
  });
}

/**
 * 7_比較基準設定：空白時僅寫入 ^TWII（加權指數）與 ^GSPC（S&P 500）
 */
function setupDefaultBenchmarksIfEmpty_(sheet) {
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 50);
  setColFormatIfPresent_(sheet, colMap, '代號', maxRows, '@');
  ['月初收盤', '季初收盤', '年初收盤', '最新收盤'].forEach((h) => setColFormatIfPresent_(sheet, colMap, h, maxRows, '#,##0.00'));
  ['當月報酬%', '當季報酬%', '當年報酬%', '當日漲跌幅%'].forEach((h) => setColFormatIfPresent_(sheet, colMap, h, maxRows, '0.00'));

  const existing = readSheetObjects_(sheet);
  if (existing.length > 0) return;

  const headers = getSheetHeaders_(sheet);
  const defaults = [
    { 代號: '^TWII', 顯示名稱: '加權指數', 市場別: 'TW' },
    { 代號: '^GSPC', 顯示名稱: 'S&P 500', 市場別: 'US' },
  ];
  const matrix = defaults.map((d) => headers.map((h) => (d[h] !== undefined ? d[h] : '')));
  sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
}


// ============================================================================
// 2. 全市場台股一鍵匯入 (importAllTaiwanStocks)
// ============================================================================

/**
 * 匯入全台股上市＋上櫃（約 1,800 檔，不含美股與權證）至 5_類股與成分股：
 * - 自動串接證交所/櫃買中心產業分類代碼表
 * - 保留已有手動鎖定分類 (手動鎖定分類 === TRUE) 之自訂分類
 * - 保留既有近21日收盤紀錄與5日/20日漲跌幅，並以 range.setValues() 一次批次寫入
 */
function importAllTaiwanStocks(options) {
  const opts = options || {};
  const skipLock = Boolean(opts.skipLock);
  const lock = skipLock ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(30000)) {
    return { ok: false, error: '系統正在執行匯入或更新，請稍後再試。' };
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAMES.SECTORS) || ss.insertSheet(SHEET_NAMES.SECTORS);
    ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.SECTORS]);
    setupSectorsFormatting_(sheet);

    const logs = [];
    const twQuoteMap = fetchAllTaiwanQuotes_(logs);
    const industryMetaMap = fetchTaiwanIndustryMetadata_(logs);
    const remoteRes = fetchRemoteSubSectorsMap_(logs);
    const remoteMap = remoteRes.stocks || {};

    // 讀取既有 5_類股與成分股 以保留手動分類與 21 日歷史價格
    const existingRows = readSheetObjects_(sheet);
    const existingByCode = {};
    existingRows.forEach((row) => {
      if (isUSMarket_(row['市場'])) return; // 全市場台股匯入不含美股
      const code = normalizeSymbol_(row['代號'], 'TW');
      if (code) existingByCode[code] = row;
    });

    const todayStr = getTodayString_();
    const allCodesMap = {};

    // 彙整上市櫃基本資料與報價（只保留 4 碼股票與 00 開頭 ETF，排除權證）
    Object.keys(industryMetaMap).forEach((code) => {
      if (isTaiwanStockOrEtfCode_(code)) allCodesMap[code] = true;
    });
    Object.keys(twQuoteMap).forEach((code) => {
      if (isTaiwanStockOrEtfCode_(code)) allCodesMap[code] = true;
    });

    const headers = getSheetHeaders_(sheet);
    const mergedRecords = [];
    const isWeekend = isWeekendTaipei_();
    let remoteMatchedCount = 0;

    Object.keys(allCodesMap)
      .sort()
      .forEach((code) => {
        const meta = industryMetaMap[code] || {};
        const quote = twQuoteMap[code] || null;
        const prev = existingByCode[code] || null;

        const rawLockVal = prev ? prev['手動鎖定分類'] : false;
        const isLocked = isManualCategoryLocked_(rawLockVal);
        const stockName = (meta.name || (quote && quote.name) || (prev && prev['名稱']) || '').trim();
        const bizText = `${meta.fullName || ''} ${meta.biz || ''}`.trim();

        const isEtf = /^00\d{2,4}[A-Z]?$/.test(code);
        const remoteItem = !isEtf ? remoteMap[code] : null;
        const fallbackCat = resolveIndustryCategory_(code, meta.industryCode, stockName, bizText);

        let majorCategory = fallbackCat.major;
        let subCategory = fallbackCat.sub;

        // 三層分類優先權：1. 手動鎖定分類 -> 2. 官方產業價值鏈雲端字典 (ic.tpex.org.tw) -> 3. OpenAPI 關鍵字與 ETF 保底
        if (isLocked && (prev['大分類'] || prev['細項分類'])) {
          majorCategory = prev['大分類'] || majorCategory;
          subCategory = prev['細項分類'] || subCategory;
        } else if (remoteItem && Array.isArray(remoteItem.s) && remoteItem.s.length > 0) {
          majorCategory = remoteItem.m || fallbackCat.major;
          subCategory = remoteItem.s.join(', ');
          remoteMatchedCount++;
        }

        if (!stockName && !quote) return;

        let price = prev ? parseNumber_(prev['現價']) : '';
        let chg1d = prev ? parseNumber_(prev['當日漲跌幅%']) : '';
        let chg5d = prev ? parseNumber_(prev['5日漲跌幅%']) : '';
        let chg20d = prev ? parseNumber_(prev['20日漲跌幅%']) : '';
        let hist21 = prev ? String(prev['近21日收盤紀錄'] || '').trim() : '';
        let updatedAt = prev ? formatDateYMD_(prev['最後更新日']) : '';

        if (quote && isValidPositiveNumber_(quote.price)) {
          const effectiveDate = quote.tradeDate || todayStr;
          const allowAppend = quote.tradeDate ? true : !isWeekend;
          const res = updateCloseHistoryAndReturns_(hist21, updatedAt, effectiveDate, quote.price, allowAppend);
          price = quote.price;
          chg1d = quote.changePct;
          chg5d = res.chg5d;
          chg20d = res.chg20d;
          hist21 = res.historyStr;
          updatedAt = res.updatedDate;
        }

        const recordObj = {
          大分類: majorCategory,
          細項分類: subCategory,
          市場: 'TW',
          代號: code,
          名稱: stockName,
          現價: price !== null ? price : '',
          '當日漲跌幅%': chg1d !== null ? chg1d : '',
          '5日漲跌幅%': chg5d !== null ? chg5d : '',
          '20日漲跌幅%': chg20d !== null ? chg20d : '',
          近21日收盤紀錄: hist21,
          手動鎖定分類: isLocked ? rawLockVal : false,
          最後更新日: updatedAt,
        };

        mergedRecords.push(headers.map((h) => (recordObj[h] !== undefined ? recordObj[h] : '')));
      });

    // 清除第 2 列以下舊內容並一次批次寫回全市場台股
    const oldLastRow = sheet.getLastRow();
    if (oldLastRow >= 2) {
      sheet.getRange(2, 1, oldLastRow - 1, headers.length).clearContent();
    }
    if (mergedRecords.length > 0) {
      const colMap = getHeaderMap_(sheet);
      if (colMap['代號'] !== undefined) {
        sheet.getRange(2, colMap['代號'] + 1, mergedRecords.length, 1).setNumberFormat('@');
      }
      if (colMap['近21日收盤紀錄'] !== undefined) {
        sheet.getRange(2, colMap['近21日收盤紀錄'] + 1, mergedRecords.length, 1).setNumberFormat('@');
      }
      if (colMap['最後更新日'] !== undefined) {
        sheet.getRange(2, colMap['最後更新日'] + 1, mergedRecords.length, 1).setNumberFormat('@');
      }
      sheet.getRange(2, 1, mergedRecords.length, headers.length).setValues(mergedRecords);
    }

    SpreadsheetApp.flush();
    clearDashboardCache_();
    Logger.log(`✅ importAllTaiwanStocks 匯入完成：共 ${mergedRecords.length} 檔台股（官方細分類套用 ${remoteMatchedCount} 檔）`);
    return {
      ok: true,
      importedCount: mergedRecords.length,
      remoteMatchedCount,
      remoteUpdatedAt: remoteRes.updatedAt || '',
      logs,
    };
  } catch (err) {
    Logger.log('❌ importAllTaiwanStocks 失敗: ' + err.message);
    return { ok: false, error: err.message };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * 讀取 GitHub 託管的官方產業價值鏈細分類 JSON（data/tw-subsectors.json）
 */
function fetchRemoteSubSectorsMap_(logs) {
  try {
    const json = fetchJsonWithRetry(`${API_ENDPOINTS.REMOTE_SUBSECTORS_URL}?t=${Date.now()}`);
    if (!json || !json.stocks || Object.keys(json.stocks).length < 100) {
      throw new Error('雲端次產業字典內容為空或格式無效');
    }
    return {
      stocks: json.stocks,
      updatedAt: String(json.updatedAt || ''),
    };
  } catch (err) {
    logs.push(`[WARN] 雲端次產業字典讀取失敗，改用本地 OpenAPI 關鍵字備援: ${err.message}`);
    return { stocks: {}, updatedAt: '' };
  }
}

/**
 * 統一外部 JSON 抓取函式（專為 GAS 環境設計）：
 * - 關閉 SSL 憑證驗證 (validateHttpsCertificates: false) 以相容台灣 TWCA 憑證
 * - 帶入完整 Chrome 瀏覽器 User-Agent 與 Accept 標頭
 * - 若 HTTP 狀態碼非 200 或回傳空字串，自動間隔 1 秒重試 1 次並以 Logger.log 記錄詳細錯誤
 */
function fetchJsonWithRetry(url) {
  const options = {
    method: 'get',
    validateHttpsCertificates: false,
    muteHttpExceptions: true,
    headers: BROWSER_FETCH_HEADERS,
  };

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = UrlFetchApp.fetch(url, options);
      const status = res.getResponseCode();
      const body = res.getContentText() || '';

      if (status !== 200) {
        Logger.log(`[WARN] fetchJsonWithRetry(${url}) 第 ${attempt} 次失敗：HTTP ${status}，回應前200字：${body.slice(0, 200)}`);
      } else if (!body.trim()) {
        Logger.log(`[WARN] fetchJsonWithRetry(${url}) 第 ${attempt} 次失敗：HTTP 200 但回傳空字串`);
      } else {
        try {
          return JSON.parse(body);
        } catch (parseErr) {
          Logger.log(`[WARN] fetchJsonWithRetry(${url}) 第 ${attempt} 次 JSON 解析失敗：${parseErr.message}，回應前200字：${body.slice(0, 200)}`);
        }
      }
    } catch (err) {
      Logger.log(`[WARN] fetchJsonWithRetry(${url}) 第 ${attempt} 次請求例外：${err.message}`);
    }

    if (attempt === 1) {
      Utilities.sleep(1000);
    }
  }
  return null;
}

/**
 * 抓取上市 (t187ap03_L) 與上櫃 (mopsfin_t187ap03_O) 公司簡稱、產業代碼與主要經營業務
 */
function resolveIndustryCodeFromRaw_(rawInd) {
  const s = String(rawInd || '').trim();
  if (!s) return '';
  const n = Number(s);
  if (Number.isFinite(n) && n > 0) return pad2_(n);
  if (TW_INDUSTRY_NAME_TO_CODE[s]) return TW_INDUSTRY_NAME_TO_CODE[s];
  const matchedKey = Object.keys(TW_INDUSTRY_NAME_TO_CODE).find((k) => s.indexOf(k) !== -1);
  return matchedKey ? TW_INDUSTRY_NAME_TO_CODE[matchedKey] : '';
}

function fetchAllParallelSafe_(requests, logs) {
  if (!Array.isArray(requests) || requests.length === 0) return [];
  const normalizedReqs = requests.map((req) => {
    if (typeof req === 'string') {
      return {
        url: req,
        muteHttpExceptions: true,
        validateHttpsCertificates: false,
        headers: BROWSER_FETCH_HEADERS,
      };
    }
    return Object.assign({
      muteHttpExceptions: true,
      validateHttpsCertificates: false,
      headers: BROWSER_FETCH_HEADERS,
    }, req);
  });

  try {
    return UrlFetchApp.fetchAll(normalizedReqs);
  } catch (batchErr) {
    if (logs) logs.push(`[WARN] UrlFetchApp.fetchAll 批次請求異常，切換逐一備援: ${batchErr.message}`);
    Logger.log(`[WARN] UrlFetchApp.fetchAll 批次請求異常：${batchErr.message}`);
    return normalizedReqs.map((req) => {
      try {
        return UrlFetchApp.fetch(req.url, req);
      } catch (singleErr) {
        Logger.log(`[WARN] UrlFetchApp.fetch(${req.url}) 單筆備援失敗：${singleErr.message}`);
        return { _fetchError: singleErr };
      }
    });
  }
}

function fetchTaiwanIndustryMetadata_(logs) {
  const map = {};
  const baseOpts = {
    muteHttpExceptions: true,
    validateHttpsCertificates: false,
    headers: BROWSER_FETCH_HEADERS,
  };
  const responses = fetchAllParallelSafe_([
    Object.assign({ url: API_ENDPOINTS.TWSE_COMPANY_INFO }, baseOpts),
    Object.assign({ url: API_ENDPOINTS.TPEX_COMPANY_INFO }, baseOpts),
  ], logs);

  // 1. 上市 t187ap03_L
  try {
    const res = responses[0];
    if (!res || res._fetchError) throw (res && res._fetchError) || new Error('無回應');
    if (res.getResponseCode() === 200) {
      const list = JSON.parse(res.getContentText());
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const code = normalizeSymbol_(item['公司代號'], 'TW');
          if (!code) continue;
          const rawInd = String(item['產業別'] || item['產業類別'] || '').trim();
          map[code] = {
            name: String(item['公司簡稱'] || item['公司名稱'] || '').trim(),
            fullName: String(item['公司名稱'] || '').trim(),
            biz: String(item['主要經營業務'] || item['主要營業項目'] || item['營業項目'] || '').trim(),
            industryCode: resolveIndustryCodeFromRaw_(rawInd),
          };
        }
      }
    }
  } catch (err) {
    logs.push(`[WARN] 上市產業別 t187ap03_L 抓取失敗: ${err.message}`);
  }

  // 2. 上櫃 mopsfin_t187ap03_O
  try {
    const res = responses[1];
    if (!res || res._fetchError) throw (res && res._fetchError) || new Error('無回應');
    if (res.getResponseCode() === 200) {
      const list = JSON.parse(res.getContentText());
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const code = normalizeSymbol_(item.SecuritiesCompanyCode || item['公司代號'], 'TW');
          if (!code) continue;
          const rawInd = String(item.SecuritiesIndustryCode || item['產業別'] || item['產業類別'] || '').trim();
          map[code] = {
            name: String(item.CompanyAbbreviation || item['公司簡稱'] || item.CompanyName || '').trim(),
            fullName: String(item.CompanyName || item['公司名稱'] || '').trim(),
            biz: String(item.MainBusiness || item['主要經營業務'] || item['主要營業項目'] || item['營業項目'] || '').trim(),
            industryCode: resolveIndustryCodeFromRaw_(rawInd),
          };
        }
      }
    }
  } catch (err) {
    logs.push(`[WARN] 上櫃產業別 mopsfin_t187ap03_O 抓取失敗: ${err.message}`);
  }

  return map;
}

function isTaiwanStockOrEtfCode_(code) {
  if (!code) return false;
  // 台股 ETF (如 0050, 00878, 00919, 006208, 00631L, 00679B) 或 4 碼上市櫃普通股（排除 6 碼權證）
  return /^00\d{2,4}[A-Z]{0,2}$/.test(code) || /^[1-9]\d{3}$/.test(code);
}

/**
 * 判斷「手動鎖定分類」是否有填入有效鎖定值（任何非空白且非 FALSE/0/N/否 之值皆視為鎖定）
 */
function isManualCategoryLocked_(val) {
  if (val === true) return true;
  if (val === false || val === null || val === undefined) return false;
  const s = String(val).trim().toUpperCase();
  return s !== '' && s !== 'FALSE' && s !== '0' && s !== 'N' && s !== 'NO' && s !== '否';
}

function resolveIndustryCategory_(code, industryCode, name, biz) {
  if (/^00\d{2,4}[A-Z]?$/.test(code)) {
    return classifyTaiwanEtf_(code, name, biz);
  }
  return classifyDetailedSubSectors(industryCode, name || '', biz || '');
}

function classifyTaiwanEtf_(code, name, biz) {
  const text = `${name || ''} ${biz || ''}`;
  if (/債|美債|公債|投資級|投資等級|金融債|非投等|高收益|國庫券/i.test(text) || /B$/i.test(code)) {
    return { major: 'ETF', sub: 'ETF-債券型' };
  }
  if (/高股息|高息|股息|優息|息收|永續高息|低波/i.test(text)) {
    return { major: 'ETF', sub: 'ETF-高股息' };
  }
  if (/正2|反1|槓桿|反向|2X/i.test(text) || /[LR]$/i.test(code)) {
    return { major: 'ETF', sub: 'ETF-槓桿與反向' };
  }
  if (/半導體|AI|科技|5G|電動車|生技|綠能|金融|不動產|REIT/i.test(text)) {
    return { major: 'ETF', sub: 'ETF-產業主題型' };
  }
  return { major: 'ETF', sub: 'ETF-市值與大盤型' };
}

/**
 * 依【官方產業代碼 ＋ 公司簡稱 ＋ 主要經營業務關鍵字】自動細分 50+ 供應鏈次產業
 * - 支援多標籤：同時命中多項關鍵字時以逗號 ", " 串接
 * - 未命中關鍵字時自動保留原中文產業名稱
 */
function classifyDetailedSubSectors(indCode, name, biz) {
  const code = indCode ? pad2_(Number(indCode)) : '';
  const safeName = String(name || '').trim();
  const safeBiz = String(biz || '').trim();
  const text = `${safeName} ${safeBiz}`;
  const baseCat = TW_INDUSTRY_MAP[code] || { major: '傳產', sub: '其他業' };

  const tags = [];
  const addTag = (label) => {
    if (label && tags.indexOf(label) === -1) tags.push(label);
  };

  // --- 1. 半導體業 (24) -> 電子上游 ---
  if (code === '24') {
    if (/記憶體|DRAM|NAND|Flash|快閃/i.test(text)) addTag('電子上游-記憶體');
    if (/晶圓代工|晶圓製造|砷化鎵|磊晶/i.test(text)) addTag('電子上游-晶圓代工');
    if (/封裝|測試|封測|探針卡|測試介面/i.test(text)) addTag('電子上游-IC封測');
    if (/設備|無塵室|化學品|光阻|矽晶圓|再生晶圓|材料/i.test(text)) addTag('電子上游-半導體設備材料');
    if (/二極體|MOSFET|功率|整流/i.test(text)) addTag('電子上游-功率元件');
    if (tags.length === 0 || /IC設計|矽智財|IP設計/i.test(text)) {
      if (tags.length === 0) addTag('電子上游-IC設計');
    }
    return { major: '電子上游', sub: tags.join(', ') };
  }

  // --- 2. 電子零組件業 (28) -> 依上中游拆分 ---
  if (code === '28') {
    let hasUpstream = false;
    if (/ABF|IC載板|載板/i.test(text)) { addTag('電子上游-ABF載板'); hasUpstream = true; }
    if (/銅箔|基板|CCL|玻纖布|樹脂/i.test(text)) { addTag('電子上游-銅箔基板(CCL)'); hasUpstream = true; }
    if (/印刷電路板|PCB|軟板|HDI/i.test(text)) { addTag('電子上游-PCB製造'); hasUpstream = true; }
    if (/被動元件|電容|電阻|電感|石英元件|保護元件/i.test(text)) { addTag('電子上游-被動元件'); hasUpstream = true; }
    if (/散熱|風扇|均熱片|水冷|液冷|導熱/i.test(text)) addTag('電子中游-散熱模組');
    if (/連接器|連接線|線材|線束/i.test(text)) addTag('電子中游-連接器線材');
    if (/電源供應|變壓器|UPS|不斷電/i.test(text)) addTag('電子中游-電源供應器');
    if (tags.length === 0) addTag('電子中游-其他零組件');
    return { major: hasUpstream ? '電子上游' : '電子中游', sub: tags.join(', ') };
  }

  // --- 3. 電腦及週邊設備業 (25) -> 依中下游拆分 ---
  if (code === '25') {
    let hasDownstream = false;
    if (/機殼|導軌|滑軌|沖壓|機構件/i.test(text)) addTag('電子中游-機殼與滑軌');
    if (/工業電腦|POS|IPC|嵌入式|自動化/i.test(text)) { addTag('電子下游-工業電腦(IPC)'); hasDownstream = true; }
    if (/伺服器|筆電|筆記型|代工|主機板|顯示卡/i.test(text)) { addTag('電子下游-AI伺服器與PC'); hasDownstream = true; }
    if (tags.length === 0) { addTag('電子下游-電腦週邊'); hasDownstream = true; }
    return { major: hasDownstream ? '電子下游' : '電子中游', sub: tags.join(', ') };
  }

  // --- 4. 通信網路業 (27) -> 網通光電 ---
  if (code === '27') {
    if (/光通訊|光纖|光收發|雷射|矽光子/i.test(text)) addTag('網通-光通訊');
    if (tags.length === 0 || /基地台|路由器|交換器|網通|Wi-?Fi|5G|衛星/i.test(text)) {
      if (tags.length === 0 || /基地台|路由器|交換器|網通|Wi-?Fi|衛星/i.test(text)) {
        addTag('網通-網通設備');
      }
    }
    return { major: '網通光電', sub: tags.join(', ') };
  }

  // --- 5. 光電業 (26) -> 網通光電 ---
  if (code === '26') {
    if (/面板|顯示器|LCD|OLED|LED|背光/i.test(text)) addTag('光電-面板與LED');
    if (/鏡頭|光學|鏡片/i.test(text)) addTag('光電-光學鏡頭');
    if (/太陽能|光電模組/i.test(text)) addTag('綠能-太陽能');
    if (tags.length === 0) addTag('光電-其他光電');
    return { major: '網通光電', sub: tags.join(', ') };
  }

  // --- 6. 金融保險業 (17) -> 金融 ---
  if (code === '17') {
    const isFhc = /金控|金融控股/.test(text) || /金$/.test(safeName);
    if (isFhc) addTag('金融-金控');
    else if (/銀行|企銀/.test(text)) addTag('金融-銀行');
    else if (/證券|期貨/.test(text)) addTag('金融-證券');
    else if (/產險|人壽|保險|保$/.test(text)) addTag('金融-保險');
    else addTag('金融-其他金融');
    return { major: '金融', sub: tags.join(', ') };
  }

  // --- 7. 航運業 (15) -> 傳產 ---
  if (code === '15') {
    if (/貨櫃/.test(text)) addTag('航運-貨櫃航運');
    if (/散裝/.test(text)) addTag('航運-散裝航運');
    if (/航空|空運/.test(text)) addTag('航運-航空');
    if (tags.length === 0) addTag('航運-物流與陸運');
    return { major: '傳產', sub: tags.join(', ') };
  }

  // --- 8. 電機機械 (05) -> 傳產 ---
  if (code === '05') {
    if (/重電|變壓器|配電|電力|儲能/.test(text)) addTag('電機-重電與儲能');
    if (/工具機|機械|機器人|軸承/.test(text)) addTag('電機-工具機與自動化');
    if (tags.length === 0) addTag('電機機械');
    return { major: '傳產', sub: tags.join(', ') };
  }

  // --- 9. 生技醫療 (22) -> 傳產 ---
  if (code === '22') {
    if (/新藥|研發|生技/.test(text)) addTag('生技-新藥研發');
    if (/醫材|醫療器材|隱形眼鏡|保健/.test(text)) addTag('生技-醫材與保健');
    if (tags.length === 0) addTag('生技醫療');
    return { major: '傳產', sub: tags.join(', ') };
  }

  // --- 10. 鋼鐵工業 (10) -> 傳產 ---
  if (code === '10') {
    if (/不鏽鋼|不銹鋼/.test(text)) addTag('鋼鐵-不鏽鋼');
    if (tags.length === 0) addTag('鋼鐵-一般鋼鐵');
    return { major: '傳產', sub: tags.join(', ') };
  }

  // --- 11. 其餘產業代碼（塑膠、紡織、建材營造、觀光餐旅、電子通路等）保留中文產業名 ---
  return { major: baseCat.major, sub: baseCat.sub };
}


// ============================================================================
// 3. 大盤基準歷史回補 (backfillBenchmarkHistory)
// ============================================================================

/**
 * 透過 Yahoo Finance Chart API 自動回補 7_比較基準設定 的月初、季初、年初、最新收盤與區間報酬%
 * 支援傳入 prefetchedResponses（{ [url]: HTTPResponse }），無則自行用 UrlFetchApp.fetchAll 並行抓取
 */
function backfillBenchmarkHistory(prefetchedResponses) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.BENCHMARKS);
  if (!sheet) {
    return { ok: false, error: `找不到分頁 ${SHEET_NAMES.BENCHMARKS}` };
  }

  ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.BENCHMARKS]);
  const headers = getSheetHeaders_(sheet);
  const rows = readSheetObjects_(sheet);
  if (rows.length === 0) {
    return { ok: true, updatedCount: 0, logs: [] };
  }

  const logs = [];
  let responseMap = prefetchedResponses || {};

  // 若未傳入預先抓好的回應，立即透過 UrlFetchApp.fetchAll 並行抓取所有基準
  if (!prefetchedResponses) {
    const reqList = [];
    const reqMeta = [];
    const seenUrls = {};
    rows.forEach((row) => {
      const symbol = String(row['代號'] || '').trim();
      if (!symbol) return;
      const url = buildYahooChartUrl_(symbol, '2y', '1d');
      if (seenUrls[url]) return;
      seenUrls[url] = true;
      reqList.push({
        url,
        muteHttpExceptions: true,
        validateHttpsCertificates: false,
        headers: BROWSER_FETCH_HEADERS,
      });
      reqMeta.push(stripYahooCacheBuster_(url));
    });

    if (reqList.length > 0) {
      const resList = fetchAllParallelSafe_(reqList, logs);
      reqMeta.forEach((url, idx) => {
        responseMap[url] = resList[idx];
      });
    }
  } else {
    // 正規化傳入的 prefetchedResponses key，避免 &_t= 時間戳造成查表失誤
    const normalizedMap = {};
    Object.keys(prefetchedResponses).forEach((k) => {
      normalizedMap[stripYahooCacheBuster_(k)] = prefetchedResponses[k];
    });
    responseMap = normalizedMap;
  }

  const outMatrix = [];
  let updatedCount = 0;

  rows.forEach((row) => {
    const symbol = String(row['代號'] || '').trim();
    const displayName = String(row['顯示名稱'] || symbol).trim();
    const market = isUSMarket_(row['市場別']) ? 'US' : 'TW';

    if (!symbol) {
      outMatrix.push(headers.map((h) => (row[h] !== undefined ? row[h] : '')));
      return;
    }

    const urlKey = stripYahooCacheBuster_(buildYahooChartUrl_(symbol, '2y', '1d'));
    const res = responseMap[urlKey];
    const stats = parseYahooChartResponse_(res, symbol, market, logs);
    const merged = Object.assign({}, row);

    if (stats) {
      merged['月初收盤'] = stats.monthBase;
      merged['季初收盤'] = stats.quarterBase;
      merged['年初收盤'] = stats.yearBase;
      merged['最新收盤'] = stats.latestClose;
      merged['當月報酬%'] = stats.mtdPct;
      merged['當季報酬%'] = stats.qtdPct;
      merged['當年報酬%'] = stats.ytdPct;
      merged['當日漲跌幅%'] = stats.changePct;
      updatedCount++;
    }

    merged['代號'] = symbol;
    merged['顯示名稱'] = displayName;
    merged['市場別'] = market;
    outMatrix.push(headers.map((h) => (merged[h] !== undefined ? merged[h] : '')));
  });

  if (outMatrix.length > 0) {
    const colMap = getHeaderMap_(sheet);
    if (colMap['代號'] !== undefined) {
      sheet.getRange(2, colMap['代號'] + 1, outMatrix.length, 1).setNumberFormat('@');
    }
    sheet.getRange(2, 1, outMatrix.length, headers.length).setValues(outMatrix);
  }

  SpreadsheetApp.flush();
  if (!prefetchedResponses) {
    clearDashboardCache_();
  }
  Logger.log(`✅ backfillBenchmarkHistory 完成：更新 ${updatedCount} 檔基準`);
  return { ok: true, updatedCount, logs };
}

function buildYahooChartUrl_(symbol, range, interval) {
  return `${API_ENDPOINTS.YAHOO_CHART_BASE}${encodeURIComponent(symbol)}?range=${range || '2y'}&interval=${interval || '1d'}&_t=${Date.now()}`;
}

function stripYahooCacheBuster_(url) {
  return String(url || '').replace(/([?&])_t=\d+(&?)/, (m, sep, tail) => (tail ? sep : ''));
}

function isAfterTaipeiMarketClose_(nowDate) {
  const d = nowDate instanceof Date ? nowDate : new Date();
  const hhmm = Utilities.formatDate(d, TIMEZONE, 'HHmm');
  const val = parseInt(hhmm, 10);
  return Number.isFinite(val) && val >= 1335;
}

/**
 * 比較台股官方收盤價（TWSE/TPEx）與 Yahoo Finance 報價，回傳較新且有效的一筆：
 * - 收盤後（>= 13:35）：官方若有今日有效收盤價優先採用官方；否則取交易日較新者
 * - 盤中（< 13:35）：取交易日 >= 官方的 Yahoo 即時報價，否則用官方
 */
function pickFreshestTwQuote_(officialQuote, yahooQuote, todayStr, afterClose) {
  const hasOff = officialQuote && isValidPositiveNumber_(officialQuote.price);
  const hasYah = yahooQuote && isValidPositiveNumber_(yahooQuote.price);
  if (!hasOff && !hasYah) return null;
  if (hasOff && !hasYah) return officialQuote;
  if (!hasOff && hasYah) return yahooQuote;

  const offDate = String(officialQuote.tradeDate || '').trim();
  const yahDate = String(yahooQuote.tradeDate || '').trim();

  if (afterClose) {
    if (todayStr && offDate === todayStr) return officialQuote;
    if (yahDate && (!offDate || yahDate > offDate)) return yahooQuote;
    return officialQuote;
  }

  if (yahDate && (!offDate || yahDate >= offDate)) return yahooQuote;
  return officialQuote;
}

/**
 * 安全抓取 TWSE OpenAPI / RWD 與 TPEx OpenAPI 當日收盤價（獨立 try/catch，失敗不阻斷主流程）
 * 若多個來源皆有回傳，同一代號保留 tradeDate 較新者
 */
function fetchOfficialTwCloseMapSafe_(logs) {
  const quoteMap = {};
  const dates = [];
  const mergeIfNewer = (tempMap) => {
    Object.keys(tempMap).forEach((code) => {
      const next = tempMap[code];
      if (!next || !isValidPositiveNumber_(next.price)) return;
      const prev = quoteMap[code];
      if (!prev || !isValidPositiveNumber_(prev.price)) {
        quoteMap[code] = next;
        return;
      }
      const nextD = String(next.tradeDate || '').trim();
      const prevD = String(prev.tradeDate || '').trim();
      if (nextD && (!prevD || nextD >= prevD)) {
        quoteMap[code] = next;
      }
    });
  };

  try {
    const openMap = {};
    const twseOpenJson = fetchJsonWithRetry(`${API_ENDPOINTS.TWSE_STOCK_ALL}?_t=${Date.now()}`);
    const openRes = parseTwseOpenApiQuotesJson_(twseOpenJson, openMap);
    if (openRes.tradeDate) dates.push(openRes.tradeDate);
    mergeIfNewer(openMap);
  } catch (err) {
    if (logs) logs.push(`[WARN] TWSE OpenAPI 收盤價查詢失敗: ${err.message}`);
  }

  try {
    const rwdMap = {};
    const twseRwdJson = fetchJsonWithRetry(`${API_ENDPOINTS.TWSE_RWD_STOCK_ALL}&_t=${Date.now()}`);
    const rwdRes = parseTwseRwdQuotesJson_(twseRwdJson, rwdMap);
    if (rwdRes.tradeDate) dates.push(rwdRes.tradeDate);
    mergeIfNewer(rwdMap);
  } catch (err) {
    if (logs) logs.push(`[WARN] TWSE RWD 收盤價查詢失敗: ${err.message}`);
  }

  try {
    const tpexMap = {};
    const tpexJson = fetchJsonWithRetry(`${API_ENDPOINTS.TPEX_STOCK_ALL}?_t=${Date.now()}`);
    const tpexRes = parseTpexOpenApiQuotesJson_(tpexJson, tpexMap);
    if (tpexRes.tradeDate) dates.push(tpexRes.tradeDate);
    mergeIfNewer(tpexMap);
  } catch (err) {
    if (logs) logs.push(`[WARN] TPEx OpenAPI 收盤價查詢失敗: ${err.message}`);
  }

  const validDates = dates.filter(Boolean).sort();
  return {
    quoteMap,
    quoteDate: validDates.length > 0 ? validDates[validDates.length - 1] : '',
    totalCount: Object.keys(quoteMap).length,
  };
}

/**
 * 統一解析 Yahoo Finance v8 Chart 回應的現價、昨收價與單日漲跌幅%
 * - 從 result.indicators.quote[0].close 過濾無效與 null 值得到 validCloses
 * - 現價優先取 meta.regularMarketPrice，若無則取 validCloses 最後一筆
 * - 昨收價於 validCloses.length >= 2 時必須取 validCloses[validCloses.length - 2]；
 *   僅在 validCloses.length < 2 時才退而求其次使用 meta.previousClose（嚴禁取用區間起點收盤值）
 */
function computeYahooDailyQuote_(result) {
  if (!result) return null;
  const meta = result.meta || {};
  const closesRaw = (result.indicators && result.indicators.quote && result.indicators.quote[0] && result.indicators.quote[0].close) || [];

  const validCloses = [];
  for (let i = 0; i < closesRaw.length; i++) {
    const c = parseNumber_(closesRaw[i]);
    if (isValidPositiveNumber_(c)) {
      validCloses.push(c);
    }
  }

  const metaPrice = parseNumber_(meta.regularMarketPrice);
  const rawCurrentPrice = isValidPositiveNumber_(metaPrice)
    ? metaPrice
    : (validCloses.length > 0 ? validCloses[validCloses.length - 1] : null);

  if (!isValidPositiveNumber_(rawCurrentPrice)) return null;

  let prevClose = null;
  if (validCloses.length >= 2) {
    prevClose = validCloses[validCloses.length - 2];
  } else {
    const metaPrev = parseNumber_(meta.previousClose);
    if (isValidPositiveNumber_(metaPrev)) {
      prevClose = metaPrev;
    }
  }

  const currentPrice = roundTo_(rawCurrentPrice, 2);
  const changePercent = isValidPositiveNumber_(prevClose)
    ? roundTo_(((rawCurrentPrice - prevClose) / prevClose) * 100, 2)
    : 0;

  return {
    price: currentPrice,
    currentPrice,
    prevClose: isValidPositiveNumber_(prevClose) ? roundTo_(prevClose, 2) : null,
    changePercent,
    changePct: changePercent,
    validCloses,
  };
}

/**
 * 解析 Yahoo Finance v8 Chart HTTP 回應，精算月初/季初/年初/最新收盤與單日漲跌幅%
 */
function parseYahooChartResponse_(res, symbol, market, logs) {
  try {
    if (!res || res._fetchError) {
      throw (res && res._fetchError) || new Error('Yahoo Finance 無回應');
    }
    if (res.getResponseCode() !== 200) {
      throw new Error(`HTTP ${res.getResponseCode()}`);
    }

    const json = JSON.parse(res.getContentText());
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result || !Array.isArray(result.timestamp)) {
      throw new Error('Yahoo Finance 回傳格式無效或查無代號');
    }

    const timestamps = result.timestamp;
    const closes = result.indicators && result.indicators.quote && result.indicators.quote[0]
      ? result.indicators.quote[0].close
      : [];

    const tz = market === 'US' ? US_TIMEZONE : TIMEZONE;
    const series = [];
    for (let i = 0; i < timestamps.length; i++) {
      const closeVal = parseNumber_(closes[i]);
      if (!isValidPositiveNumber_(closeVal)) continue;
      const dateStr = Utilities.formatDate(new Date(timestamps[i] * 1000), tz, 'yyyy-MM-dd');
      series.push({ date: dateStr, close: roundTo_(closeVal, 2) });
    }

    if (series.length === 0) {
      throw new Error('無有效日收盤價');
    }

    // 依日期由舊到新排列並去重（同日留最新）
    const byDate = {};
    series.forEach((p) => { byDate[p.date] = p.close; });
    const cleanSeries = Object.keys(byDate).sort().map((d) => ({ date: d, close: byDate[d] }));

    const latest = cleanSeries[cleanSeries.length - 1];
    const daily = computeYahooDailyQuote_(result);
    const latestClose = daily ? daily.price : latest.close;

    const year = latest.date.slice(0, 4);
    const month = Number(latest.date.slice(5, 7));
    const monthStart = `${year}-${pad2_(month)}-01`;
    const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
    const quarterStart = `${year}-${pad2_(qStartMonth)}-01`;
    const yearStart = `${year}-01-01`;

    const findPeriodBase = (startStr) => {
      for (let i = cleanSeries.length - 1; i >= 0; i--) {
        if (cleanSeries[i].date < startStr) {
          return cleanSeries[i].close;
        }
      }
      const firstInPeriod = cleanSeries.find((p) => p.date >= startStr);
      return firstInPeriod ? firstInPeriod.close : latestClose;
    };

    const monthBase = findPeriodBase(monthStart);
    const quarterBase = findPeriodBase(quarterStart);
    const yearBase = findPeriodBase(yearStart);

    const calcPct = (base) => (base > 0 ? roundTo_(((latestClose - base) / base) * 100, 2) : 0);

    return {
      latestDate: latest.date,
      latestClose,
      prevClose: daily ? daily.prevClose : null,
      changePct: daily ? daily.changePercent : 0,
      dailyPct: daily ? daily.changePercent : 0,
      monthBase,
      quarterBase,
      yearBase,
      mtdPct: calcPct(monthBase),
      qtdPct: calcPct(quarterBase),
      ytdPct: calcPct(yearBase),
    };
  } catch (err) {
    logs.push(`[WARN] 基準 [${symbol}] Yahoo Finance 抓取失敗: ${err.message}`);
    return null;
  }
}

function parseYahooFxResponse_(res, logs) {
  try {
    if (!res || res._fetchError || res.getResponseCode() !== 200) return null;
    const json = JSON.parse(res.getContentText());
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result) return null;
    const metaPrice = result.meta ? parseNumber_(result.meta.regularMarketPrice) : null;
    if (isValidPositiveNumber_(metaPrice)) return roundTo_(metaPrice, 4);
    const closes = result.indicators && result.indicators.quote && result.indicators.quote[0]
      ? result.indicators.quote[0].close
      : [];
    for (let i = closes.length - 1; i >= 0; i--) {
      const c = parseNumber_(closes[i]);
      if (isValidPositiveNumber_(c)) return roundTo_(c, 4);
    }
    return null;
  } catch (err) {
    if (logs) logs.push(`[WARN] Yahoo Finance USD/TWD 匯率解析失敗: ${err.message}`);
    return null;
  }
}

/**
 * 獨立安全解析 Yahoo Finance v8 Chart 回應（用於 syncPortfolioFast_）
 * 嚴禁使用 new Date() 作為報價基準日，僅採 Yahoo 回傳之 regularMarketTime / K 線最後時間轉台北 YYYY-MM-DD
 */
function parseYahooFastQuoteResponse_(res) {
  try {
    if (!res || res._fetchError) return null;
    if (res.getResponseCode() !== 200) return null;
    const text = res.getContentText() || '';
    if (!text.trim()) return null;

    const json = JSON.parse(text);
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result) return null;

    const daily = computeYahooDailyQuote_(result);
    if (!daily) return null;

    const meta = result.meta || {};
    const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
    const closesRaw = (result.indicators && result.indicators.quote && result.indicators.quote[0] && result.indicators.quote[0].close) || [];

    let lastBarDate = '';
    for (let i = closesRaw.length - 1; i >= 0; i--) {
      const c = parseNumber_(closesRaw[i]);
      if (isValidPositiveNumber_(c) && timestamps[i]) {
        lastBarDate = Utilities.formatDate(new Date(timestamps[i] * 1000), TIMEZONE, 'yyyy-MM-dd');
        break;
      }
    }

    let tradeDate = '';
    const marketTs = parseNumber_(meta.regularMarketTime);
    if (isValidPositiveNumber_(marketTs)) {
      tradeDate = Utilities.formatDate(new Date(marketTs * 1000), TIMEZONE, 'yyyy-MM-dd');
    } else if (lastBarDate) {
      tradeDate = lastBarDate;
    }

    return {
      price: daily.price,
      prevClose: daily.prevClose,
      changePct: daily.changePercent,
      tradeDate,
    };
  } catch (err) {
    return null;
  }
}

/**
 * 快慢分流：首頁極速同步 (syncPortfolioFast)
 * - 絕對不讀寫 5_類股與成分股（不處理全市場 1,800 檔），1~2 秒內完成
 * - 強制略過並清除 CacheService 快取
 * - 僅針對 1_持股明細 個人持股、7_比較基準設定 與 TWD=X 匯率，使用 UrlFetchApp.fetchAll 並行抓取 Yahoo Finance
 * - 每個請求皆設定 muteHttpExceptions: true 與 validateHttpsCertificates: false，並獨立 try/catch 解析
 * - 報價基準日嚴格取自報價真實交易日，失敗標的保留原價與原更新時間並回傳 failedSymbols
 */
function syncPortfolioFast_(options) {
  const opts = options || {};
  const skipLock = Boolean(opts.skipLock);
  const lock = skipLock ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(30000)) {
    throw new Error('系統正在執行同步中，請稍後再試。');
  }

  const logs = [];
  const startedAt = getNowDateTimeString_();
  const todayStr = getTodayString_();

  try {
    clearDashboardCache_();

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const holdingsSheet = ss.getSheetByName(SHEET_NAMES.HOLDINGS);
    const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
    const navSheet = ss.getSheetByName(SHEET_NAMES.NAV_HISTORY);
    const benchSheet = ss.getSheetByName(SHEET_NAMES.BENCHMARKS);
    const cashflowsSheet = ss.getSheetByName(SHEET_NAMES.CASHFLOWS);
    const pledgesSheet = ss.getSheetByName(SHEET_NAMES.PLEDGES);

    if (!holdingsSheet || !fundsSheet || !navSheet || !benchSheet) {
      throw new Error('缺少必要工作表，請先執行 setupSheets() 完成建表與升級。');
    }

    const yahooOpts = {
      muteHttpExceptions: true,
      validateHttpsCertificates: false,
      headers: BROWSER_FETCH_HEADERS,
    };

    // 0. 並行/安全取得 TWSE & TPEx 官方收盤價作為雙保險（獨立 try/catch，失敗不阻斷）
    const officialTw = fetchOfficialTwCloseMapSafe_(logs);
    const afterClose = isAfterTaipeiMarketClose_();

    const requests = [];
    const fxUrl = buildYahooChartUrl_('TWD=X', '5d', '1d');
    const fxFallbackUrl = buildYahooChartUrl_('USDTWD=X', '5d', '1d');
    requests.push(Object.assign({ url: fxUrl }, yahooOpts));
    requests.push(Object.assign({ url: fxFallbackUrl }, yahooOpts));

    // 1. 收集 7_比較基準設定 請求
    const benchmarkRowsPre = readSheetObjects_(benchSheet);
    const benchUrls = [];
    const seenBenchUrl = {};
    benchmarkRowsPre.forEach((row) => {
      const sym = String(row['代號'] || '').trim();
      if (!sym) return;
      const u = buildYahooChartUrl_(sym, '2y', '1d');
      if (seenBenchUrl[u]) return;
      seenBenchUrl[u] = true;
      benchUrls.push(u);
      requests.push(Object.assign({ url: u }, yahooOpts));
    });

    // 2. 收集 1_持股明細 個人持股請求（非期貨/選擇權）
    const lastRow = holdingsSheet.getLastRow();
    const headers = getSheetHeaders_(holdingsSheet);
    const colMap = getHeaderMap_(holdingsSheet);
    const numRows = lastRow >= 2 ? lastRow - 1 : 0;
    const range = numRows > 0 ? holdingsSheet.getRange(2, 1, numRows, headers.length) : null;
    const values = range ? range.getValues() : [];
    const formulas = range ? range.getFormulas() : [];

    const idxMarket = colMap['市場'];
    const idxSymbol = colMap['代號'];
    const idxTradeType = colMap['交易類型'];
    const idxPrice = colMap['現價'];
    const idxChg = colMap['漲跌幅%'];
    const idxUpdated = colMap['更新時間'];

    const holdingReqMap = {}; // key: `${isUS ? 'US' : 'TW'}:${sym}` -> { yahooSym, url, isUS, sym }
    const holdingReqList = [];

    if (numRows > 0 && idxMarket !== undefined && idxSymbol !== undefined && idxPrice !== undefined) {
      for (let i = 0; i < numRows; i++) {
        const rawSymbol = String(values[i][idxSymbol] || '').trim();
        if (!rawSymbol) continue;
        const tradeType = idxTradeType !== undefined ? String(values[i][idxTradeType] || '現股').trim() : '現股';
        if (tradeType === '期貨' || tradeType === '選擇權') continue;

        const isUS = isUSMarket_(values[i][idxMarket]) || isUsTickerLike_(rawSymbol);
        const sym = normalizeSymbol_(rawSymbol, isUS ? 'US' : 'TW');
        if (!sym) continue;
        const key = `${isUS ? 'US' : 'TW'}:${sym}`;
        if (!holdingReqMap[key]) {
          const yahooSym = isUS ? toYahooUsSymbol_(sym) : `${sym}.TW`;
          const url = buildYahooChartUrl_(yahooSym, '5d', '1d');
          const entry = { key, sym, isUS, yahooSym, url };
          holdingReqMap[key] = entry;
          holdingReqList.push(entry);
          requests.push(Object.assign({ url }, yahooOpts));
        }
      }
    }

    // 3. 一次並行向 Yahoo Finance 發送全部請求
    const responses = fetchAllParallelSafe_(requests, logs);
    const yahooFxPrimary = parseYahooFxResponse_(responses[0], logs);
    const yahooFxFallback = isValidPositiveNumber_(yahooFxPrimary) ? null : parseYahooFxResponse_(responses[1], logs);
    const yahooFxRate = isValidPositiveNumber_(yahooFxPrimary) ? yahooFxPrimary : yahooFxFallback;

    const prefetchedBenchMap = {};
    benchUrls.forEach((u, idx) => {
      prefetchedBenchMap[u] = responses[2 + idx];
    });

    const quoteByKey = {};
    const twOtcCandidates = [];
    const holdingResOffset = 2 + benchUrls.length;
    holdingReqList.forEach((entry, idx) => {
      const res = responses[holdingResOffset + idx];
      let parsed = null;
      try {
        parsed = parseYahooFastQuoteResponse_(res);
      } catch (e) {
        logs.push(`[WARN] 解析 ${entry.yahooSym} 失敗: ${e.message}`);
      }
      if (parsed && isValidPositiveNumber_(parsed.price)) {
        quoteByKey[entry.key] = parsed;
      } else if (!entry.isUS) {
        twOtcCandidates.push(entry);
      }
    });

    // 4. 上櫃 (.TWO) 並行補抓
    if (twOtcCandidates.length > 0) {
      const otcReqs = twOtcCandidates.map((entry) =>
        Object.assign({ url: buildYahooChartUrl_(`${entry.sym}.TWO`, '5d', '1d') }, yahooOpts)
      );
      const otcResponses = fetchAllParallelSafe_(otcReqs, logs);
      twOtcCandidates.forEach((entry, idx) => {
        let parsed = null;
        try {
          parsed = parseYahooFastQuoteResponse_(otcResponses[idx]);
        } catch (e) {
          logs.push(`[WARN] 解析 ${entry.sym}.TWO 失敗: ${e.message}`);
        }
        if (parsed && isValidPositiveNumber_(parsed.price)) {
          quoteByKey[entry.key] = parsed;
        }
      });
    }

    // 5. 寫回 1_持股明細（僅更新成功抓到最新價的列，失敗標的保留原價與原更新時間）
    let updatedCount = 0;
    let totalTargetHoldings = 0;
    const failedSet = {};
    const failedSymbols = [];
    const realTradeDates = [];

    if (numRows > 0 && idxMarket !== undefined && idxSymbol !== undefined && idxPrice !== undefined) {
      for (let i = 0; i < numRows; i++) {
        const rawSymbol = String(values[i][idxSymbol] || '').trim();
        if (!rawSymbol) continue;
        const tradeType = idxTradeType !== undefined ? String(values[i][idxTradeType] || '現股').trim() : '現股';
        if (tradeType === '期貨' || tradeType === '選擇權') continue;

        totalTargetHoldings++;
        const isUS = isUSMarket_(values[i][idxMarket]) || isUsTickerLike_(rawSymbol);
        const sym = normalizeSymbol_(rawSymbol, isUS ? 'US' : 'TW');
        if (!isUS && sym && sym !== rawSymbol) {
          values[i][idxSymbol] = sym;
        }

        const key = `${isUS ? 'US' : 'TW'}:${sym}`;
        const yahooQ = quoteByKey[key] || null;
        const offQ = !isUS ? lookupTwQuote_(officialTw.quoteMap, sym) : null;
        const q = !isUS ? pickFreshestTwQuote_(offQ, yahooQ, todayStr, afterClose) : yahooQ;
        if (q && isValidPositiveNumber_(q.price)) {
          values[i][idxPrice] = q.price;
          if (idxChg !== undefined) values[i][idxChg] = q.changePct;
          if (idxUpdated !== undefined) values[i][idxUpdated] = startedAt;
          if (q.tradeDate) realTradeDates.push(q.tradeDate);
          updatedCount++;
        } else {
          if (formulas[i][idxPrice]) values[i][idxPrice] = formulas[i][idxPrice];
          if (idxChg !== undefined && formulas[i][idxChg]) values[i][idxChg] = formulas[i][idxChg];
          if (sym && !failedSet[sym]) {
            failedSet[sym] = true;
            failedSymbols.push(sym);
          }
          logs.push(`[WARN] 1_持股明細 [${sym}] 報價抓取失敗，保留原價與原更新時間`);
        }
      }

      holdingsSheet.getRange(2, idxSymbol + 1, numRows, 1).setNumberFormat('@');
      range.setValues(values);
    }

    // 6. 更新 7_比較基準設定並收集基準最新交易日作為備援
    const benchResult = backfillBenchmarkHistory(prefetchedBenchMap);
    if (benchResult.logs && benchResult.logs.length) {
      logs.push(...benchResult.logs);
    }
    if (realTradeDates.length === 0) {
      benchUrls.forEach((u, idx) => {
        const row = benchmarkRowsPre[idx];
        const mkt = row && isUSMarket_(row['市場別']) ? 'US' : 'TW';
        const sym = row ? String(row['代號'] || '').trim() : '';
        if (!sym) return;
        const bStats = parseYahooChartResponse_(prefetchedBenchMap[u], sym, mkt, []);
        if (bStats && bStats.latestDate) realTradeDates.push(bStats.latestDate);
      });
    }

    // 7. 讀取匯率並結算淨值快照
    const usdTwd = getUsdTwdRate_(fundsSheet, logs, yahooFxRate);
    const existingNavRows = readSheetObjects_(navSheet);
    const benchmarkRows = readSheetObjects_(benchSheet);

    const navRecordObj = calculateDailyNavRecord_({
      todayStr,
      holdingsSheet,
      fundsSheet,
      cashflowsSheet,
      pledgesSheet,
      existingNavRows,
      benchmarkRows,
      usdTwd,
    });
    const writeMode = upsertDailyNavRow_(navSheet, navRecordObj);

    // 8. 報價基準日：嚴禁使用 new Date()，僅取最新真實交易日（無則保留上次已知交易日）
    const props = PropertiesService.getScriptProperties();
    const prevQuoteDate = props.getProperty(PROP_KEYS.LAST_QUOTE_DATE) || '';
    const sortedDates = realTradeDates.filter(Boolean).sort();
    const quoteDate = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : prevQuoteDate;
    const lastSyncAt = getNowDateTimeString_();

    const summary = {
      ok: true,
      mode: 'fast',
      date: todayStr,
      quoteDate,
      lastSyncAt,
      timestamp: lastSyncAt,
      writeMode,
      usdTwd,
      updatedCount,
      totalHoldings: totalTargetHoldings,
      failedSymbols,
      benchmarksUpdated: benchResult.updatedCount || 0,
      nav: navRecordObj,
      logs,
    };

    const nextProps = {
      [PROP_KEYS.LAST_SYNC_AT]: lastSyncAt,
      [PROP_KEYS.LAST_UPDATE_SUMMARY]: JSON.stringify(summary),
    };
    if (quoteDate) {
      nextProps[PROP_KEYS.LAST_QUOTE_DATE] = quoteDate;
    }
    props.setProperties(nextProps);

    SpreadsheetApp.flush();
    clearDashboardCache_();
    Logger.log(`✅ syncPortfolioFast_ 完成：更新 ${updatedCount}/${totalTargetHoldings} 檔，基準日 ${quoteDate || '--'}`);
    return summary;
  } catch (err) {
    const errMsg = `[FATAL] syncPortfolioFast_ 失敗: ${err.message}`;
    logs.push(errMsg);
    Logger.log(errMsg + '\n' + (err.stack || ''));
    throw err;
  } finally {
    if (lock) lock.releaseLock();
  }
}

function fetchYahooBenchmarkStats_(symbol, market, logs) {
  const url = buildYahooChartUrl_(symbol, '2y', '1d');
  const responses = fetchAllParallelSafe_([{
    url,
    muteHttpExceptions: true,
    validateHttpsCertificates: false,
    headers: BROWSER_FETCH_HEADERS,
  }], logs);
  return parseYahooChartResponse_(responses[0], symbol, market, logs);
}


// ============================================================================
// 4. 每日自動更新與即時同步股價與淨值結算 (syncNow / updateDailyPricesAndNAV)
// ============================================================================

/**
 * 排程與前端「立即同步」共用進入點：
 * 1. 先透過 fetchJsonWithRetry 抓取 TWSE (RWD 主 / OpenAPI 備) + TPEx 全市場收盤價，不足 1000 筆直接拋錯中止
 * 2. 透過 UrlFetchApp.fetchAll 並行抓取 Yahoo FX 與比較基準
 * 3. 更新 5_類股與成分股、1_持股明細（缺漏自動以 Yahoo .TW/.TWO 補抓）、7_比較基準設定
 * 4. 重新計算投資部位淨值、全資產淨值、槓桿倍數與報酬率，更新 3_每日淨值紀錄
 * 5. 記錄「報價基準日」與「最後同步時間」，清除 ScriptCache
 */
function updateDailyPricesAndNAV(options) {
  const opts = options || {};
  return runSyncPricesAndNAV_(Object.assign({ skipLock: false }, opts));
}

function runSyncPricesAndNAV_(options) {
  const opts = options || {};
  const skipLock = Boolean(opts.skipLock);
  const skipMA = Boolean(opts.skipMA);
  const skipSectors = Boolean(opts.skipSectors);
  const forceRun = Boolean(opts.force);
  const lock = skipLock ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(30000)) {
    throw new Error('系統正在執行更新中，請稍後再試。');
  }

  const logs = [];
  const startedAt = getNowDateTimeString_();
  const todayStr = getTodayString_();

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const holdingsSheet = ss.getSheetByName(SHEET_NAMES.HOLDINGS);
    const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
    const navSheet = ss.getSheetByName(SHEET_NAMES.NAV_HISTORY);
    const sectorsSheet = ss.getSheetByName(SHEET_NAMES.SECTORS);
    const benchSheet = ss.getSheetByName(SHEET_NAMES.BENCHMARKS);
    const cashflowsSheet = ss.getSheetByName(SHEET_NAMES.CASHFLOWS);
    const pledgesSheet = ss.getSheetByName(SHEET_NAMES.PLEDGES);

    if (!holdingsSheet || !fundsSheet || !navSheet || !benchSheet || (!skipSectors && !sectorsSheet)) {
      throw new Error('缺少必要工作表，請先執行 setupSheets() 完成建表與升級。');
    }

    // 步驟 1：抓取台股官方收盤價（快速模式使用獨立 try/catch 安全版；全量模式嚴格驗證 >1000 筆）
    let twMarket = { quoteMap: {}, quoteDate: '', totalCount: 0, twseCount: 0, tpexCount: 0 };
    if (skipSectors) {
      twMarket = fetchOfficialTwCloseMapSafe_(logs);
      if (twMarket.totalCount === 0) {
        logs.push('[WARN] 官方 TWSE/TPEx 收盤價暫無資料，本次台股將改用 Yahoo Finance 報價補抓');
      }
    } else {
      twMarket = fetchAllTaiwanMarketQuotes_(logs);
      // 額外合併 TWSE OpenAPI，若 OpenAPI 日期較 RWD 新則優先採用
      try {
        const openExtraMap = {};
        const openExtraJson = fetchJsonWithRetry(`${API_ENDPOINTS.TWSE_STOCK_ALL}?_t=${Date.now()}`);
        const openExtraRes = parseTwseOpenApiQuotesJson_(openExtraJson, openExtraMap);
        Object.keys(openExtraMap).forEach((code) => {
          const next = openExtraMap[code];
          const prev = twMarket.quoteMap[code];
          if (!prev || (next.tradeDate && (!prev.tradeDate || next.tradeDate >= prev.tradeDate))) {
            twMarket.quoteMap[code] = next;
          }
        });
        if (openExtraRes.tradeDate && (!twMarket.quoteDate || openExtraRes.tradeDate > twMarket.quoteDate)) {
          twMarket.quoteDate = openExtraRes.tradeDate;
        }
        twMarket.totalCount = Object.keys(twMarket.quoteMap).length;
      } catch (openErr) {
        logs.push(`[WARN] 合併 TWSE OpenAPI 略過: ${openErr.message}`);
      }
    }
    const twQuoteMap = twMarket.quoteMap;
    const detectedQuoteDate = twMarket.quoteDate;

    // 步驟 2：組裝 Yahoo FX 與比較基準請求並以 UrlFetchApp.fetchAll 並行抓取
    const yahooOpts = {
      muteHttpExceptions: true,
      validateHttpsCertificates: false,
      headers: BROWSER_FETCH_HEADERS,
    };

    const fxUrl = buildYahooChartUrl_('TWD=X', '5d', '1d');
    const fxFallbackUrl = buildYahooChartUrl_('USDTWD=X', '5d', '1d');
    const requests = [
      Object.assign({ url: fxUrl }, yahooOpts),
      Object.assign({ url: fxFallbackUrl }, yahooOpts),
    ];

    const benchmarkRowsPre = readSheetObjects_(benchSheet);
    const benchUrls = [];
    const seenBenchUrl = {};
    benchmarkRowsPre.forEach((row) => {
      const sym = String(row['代號'] || '').trim();
      if (!sym) return;
      const u = buildYahooChartUrl_(sym, '2y', '1d');
      if (seenBenchUrl[u]) return;
      seenBenchUrl[u] = true;
      benchUrls.push(u);
      requests.push(Object.assign({ url: u }, yahooOpts));
    });

    const responses = fetchAllParallelSafe_(requests, logs);
    const yahooFxPrimary = parseYahooFxResponse_(responses[0], logs);
    const yahooFxFallback = isValidPositiveNumber_(yahooFxPrimary) ? null : parseYahooFxResponse_(responses[1], logs);
    const yahooFxRate = isValidPositiveNumber_(yahooFxPrimary) ? yahooFxPrimary : yahooFxFallback;
    const prefetchedBenchMap = {};
    benchUrls.forEach((u, idx) => {
      prefetchedBenchMap[u] = responses[2 + idx];
    });

    // 步驟 3：批次更新 5_類股與成分股（快速更新模式 skipSectors=true 時略過，縮短至數秒內）
    const sectorsStat = (!skipSectors && sectorsSheet)
      ? updateSectorsTableBatch_(sectorsSheet, todayStr, detectedQuoteDate, twQuoteMap, logs)
      : { skipped: true, totalRows: 0, twUpdated: 0, fallbackKept: 0 };

    // 步驟 4：批次更新 1_持股明細（官方 TWSE/TPEx ＋ Yahoo 雙保險取最新日期寫回）
    const holdingsStat = updateHoldingsTableBatch_(holdingsSheet, startedAt, twQuoteMap, logs, {
      todayStr,
      afterClose: isAfterTaipeiMarketClose_(),
    });

    // 步驟 5：更新 7_比較基準設定（直接消費並行抓回的 Yahoo Finance 回應）
    const benchResult = backfillBenchmarkHistory(prefetchedBenchMap);
    if (benchResult.logs && benchResult.logs.length) {
      logs.push(...benchResult.logs);
    }

    // 步驟 6：讀取即時匯率 USD/TWD
    const usdTwd = getUsdTwdRate_(fundsSheet, logs, yahooFxRate);

    // 步驟 7：結算投資部位淨值、全資產淨值、槓桿倍數及報酬率
    const existingNavRows = readSheetObjects_(navSheet);
    const benchmarkRows = readSheetObjects_(benchSheet);

    const navRecordObj = calculateDailyNavRecord_({
      todayStr,
      holdingsSheet,
      fundsSheet,
      cashflowsSheet,
      pledgesSheet,
      existingNavRows,
      benchmarkRows,
      usdTwd,
    });

    // 步驟 8：寫入或覆蓋 3_每日淨值紀錄 當日列（若今日已存在一律覆寫最新淨值與時間）
    const writeMode = upsertDailyNavRow_(navSheet, navRecordObj);

    const props = PropertiesService.getScriptProperties();
    const prevQuoteDate = props.getProperty(PROP_KEYS.LAST_QUOTE_DATE) || '';
    const allDates = [detectedQuoteDate].concat(holdingsStat.tradeDates || []).filter(Boolean).sort();
    const quoteDate = allDates.length > 0 ? allDates[allDates.length - 1] : (prevQuoteDate || '');
    const lastSyncAt = getNowDateTimeString_();
    const updatedCount = (holdingsStat.twUpdated || 0) + (holdingsStat.usUpdated || 0);

    const summary = {
      ok: true,
      mode: skipSectors ? 'daily_fast' : 'full',
      force: forceRun,
      date: todayStr,
      quoteDate,
      lastSyncAt,
      timestamp: lastSyncAt,
      writeMode,
      usdTwd,
      updatedCount,
      totalHoldings: holdingsStat.totalTargetHoldings || holdingsStat.totalRows || 0,
      failedSymbols: holdingsStat.failedSymbols || [],
      twQuoteCount: twMarket.totalCount,
      twseCount: twMarket.twseCount || 0,
      tpexCount: twMarket.tpexCount || 0,
      holdings: holdingsStat,
      sectors: sectorsStat,
      benchmarksUpdated: benchResult.updatedCount || 0,
      nav: navRecordObj,
      logs,
    };

    // 步驟 9：同步更新 9_均線技術快取（手動更新 skipMA=true 時略過，避免逾時）
    let maSummary = null;
    if (!skipMA) {
      try {
        maSummary = updateAllMovingAverages({ skipLock: true, maxRuntimeMs: 180000 });
        if (maSummary && maSummary.updatedCount) {
          logs.push(`[OK] 均線技術快取更新完成：${maSummary.updatedCount}/${maSummary.totalTargets}${maSummary.partial ? '（分批保留進度）' : ''}`);
        }
      } catch (maErr) {
        logs.push(`[WARN] 均線快取更新失敗（不影響淨值寫入）: ${maErr.message}`);
      }
    } else {
      logs.push('[INFO] 已依 skipMA=true 略過 2 年均線重算');
    }
    summary.maCache = maSummary
      ? { updatedCount: maSummary.updatedCount, totalTargets: maSummary.totalTargets, partial: Boolean(maSummary.partial) }
      : { skipped: Boolean(skipMA) };

    props.setProperties({
      [PROP_KEYS.LAST_QUOTE_DATE]: quoteDate,
      [PROP_KEYS.LAST_SYNC_AT]: lastSyncAt,
      [PROP_KEYS.LAST_UPDATE_SUMMARY]: JSON.stringify(summary),
    });

    SpreadsheetApp.flush();
    clearDashboardCache_();
    Logger.log('✅ runSyncPricesAndNAV_ 完成：' + JSON.stringify(summary));
    return summary;
  } catch (err) {
    const errMsg = `[FATAL] runSyncPricesAndNAV_ 失敗: ${err.message}`;
    logs.push(errMsg);
    Logger.log(errMsg + '\n' + (err.stack || ''));
    throw err;
  } finally {
    if (lock) lock.releaseLock();
  }
}

function parseTwseRwdQuotesJson_(json, quoteMap) {
  let count = 0;
  if (!json || !Array.isArray(json.data)) {
    return { count: 0, tradeDate: '' };
  }
  const tradeDate = parseRocOrIsoDate_(json.date);
  for (let i = 0; i < json.data.length; i++) {
    const r = json.data[i];
    if (!Array.isArray(r) || r.length < 9) continue;
    const code = normalizeSymbol_(r[0], 'TW');
    if (!isTaiwanStockOrEtfCode_(code)) continue;
    const close = parseNumber_(r[7]);
    if (!isValidPositiveNumber_(close)) continue;

    const cleanChange = String(r[8] !== undefined && r[8] !== null ? r[8] : '')
      .replace(/<[^>]*>/g, '')
      .trim();
    const change = parseNumber_(cleanChange);
    let changePct = 0;
    if (change !== null) {
      const prevClose = close - change;
      if (prevClose > 0) changePct = roundTo_((change / prevClose) * 100, 2);
    }

    quoteMap[code] = {
      price: close,
      changePct,
      name: String(r[1] || '').trim(),
      tradeDate,
    };
    count++;
  }
  return { count, tradeDate };
}

function parseTwseOpenApiQuotesJson_(list, quoteMap) {
  let count = 0;
  let maxDate = '';
  if (!Array.isArray(list) || list.length === 0) {
    return { count: 0, tradeDate: '' };
  }

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const code = normalizeSymbol_(item.Code, 'TW');
    if (!isTaiwanStockOrEtfCode_(code)) continue;
    const close = parseNumber_(item.ClosingPrice);
    const change = parseNumber_(item.Change);
    if (!isValidPositiveNumber_(close)) continue;

    let changePct = 0;
    if (change !== null) {
      const prevClose = close - change;
      if (prevClose > 0) changePct = roundTo_((change / prevClose) * 100, 2);
    }
    const tradeDate = parseRocOrIsoDate_(item.Date);
    if (tradeDate && tradeDate > maxDate) maxDate = tradeDate;

    quoteMap[code] = {
      price: close,
      changePct,
      name: String(item.Name || '').trim(),
      tradeDate,
    };
    count++;
  }
  return { count, tradeDate: maxDate };
}

function parseTpexOpenApiQuotesJson_(list, quoteMap) {
  let count = 0;
  let maxDate = '';
  if (!Array.isArray(list) || list.length === 0) {
    return { count: 0, tradeDate: '' };
  }

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const code = normalizeSymbol_(item.SecuritiesCompanyCode, 'TW');
    if (!isTaiwanStockOrEtfCode_(code)) continue;
    const close = parseNumber_(item.Close);
    const change = parseNumber_(item.Change);
    if (!isValidPositiveNumber_(close)) continue;

    let changePct = 0;
    if (change !== null) {
      const prevClose = close - change;
      if (prevClose > 0) changePct = roundTo_((change / prevClose) * 100, 2);
    }
    const tradeDate = parseRocOrIsoDate_(item.Date);
    if (tradeDate && tradeDate > maxDate) maxDate = tradeDate;

    quoteMap[code] = {
      price: close,
      changePct,
      name: String(item.CompanyName || '').trim(),
      tradeDate,
    };
    count++;
  }
  return { count, tradeDate: maxDate };
}

/**
 * 抓取全台股上市＋上櫃收盤報價：
 * 1. 上市主來源：TWSE RWD STOCK_DAY_ALL (json.data)；若不足 800 筆，自動改抓 OpenAPI STOCK_DAY_ALL
 * 2. 上櫃來源：TPEx OpenAPI tpex_mainboard_daily_close_quotes（保留 4 碼股票與 00 開頭 ETF，排除 6 碼權證）
 * 3. 若合併有效報價 < 1000 筆，直接拋出錯誤禁止靜默失敗
 */
function fetchAllTaiwanMarketQuotes_(logs) {
  const quoteMap = {};
  const dates = [];

  // 1. 上市主來源 (RWD JSON)
  const twseRwdJson = fetchJsonWithRetry(API_ENDPOINTS.TWSE_RWD_STOCK_ALL);
  let twseRes = parseTwseRwdQuotesJson_(twseRwdJson, quoteMap);
  if (twseRes.tradeDate) dates.push(twseRes.tradeDate);

  // 若主來源筆數不足 800 筆，改抓 OpenAPI 備援
  if (twseRes.count < 800) {
    const warnMsg = `[WARN] TWSE RWD STOCK_DAY_ALL 取得 ${twseRes.count} 筆 (< 800)，自動改抓 OpenAPI 備援`;
    Logger.log(warnMsg);
    if (logs) logs.push(warnMsg);
    const twseOpenJson = fetchJsonWithRetry(API_ENDPOINTS.TWSE_STOCK_ALL);
    const openRes = parseTwseOpenApiQuotesJson_(twseOpenJson, quoteMap);
    twseRes = {
      count: Math.max(twseRes.count, openRes.count),
      tradeDate: openRes.tradeDate || twseRes.tradeDate,
    };
    if (openRes.tradeDate) dates.push(openRes.tradeDate);
  }

  // 2. 上櫃來源 (TPEx OpenAPI)
  const tpexJson = fetchJsonWithRetry(API_ENDPOINTS.TPEX_STOCK_ALL);
  const tpexRes = parseTpexOpenApiQuotesJson_(tpexJson, quoteMap);
  if (tpexRes.tradeDate) dates.push(tpexRes.tradeDate);

  const totalCount = Object.keys(quoteMap).length;
  Logger.log(`[INFO] 台股全市場報價抓取統計：上市 ${twseRes.count} 筆、上櫃 ${tpexRes.count} 筆、去重合計 ${totalCount} 筆`);

  if (totalCount < 1000) {
    const errMsg = '台股全市場報價抓取失敗，取得筆數：' + totalCount;
    Logger.log('[ERROR] ' + errMsg);
    throw new Error(errMsg);
  }

  const validDates = dates.filter(Boolean).sort();
  return {
    quoteMap,
    quoteDate: validDates.length > 0 ? validDates[validDates.length - 1] : '',
    twseCount: twseRes.count,
    tpexCount: tpexRes.count,
    totalCount,
  };
}

function fetchAllTaiwanQuotes_(logs) {
  return fetchAllTaiwanMarketQuotes_(logs).quoteMap;
}

function lookupTwQuote_(twQuoteMap, rawSymbol) {
  if (!twQuoteMap) return null;
  const sym = normalizeSymbol_(rawSymbol, 'TW');
  if (!sym) return null;
  if (twQuoteMap[sym]) return twQuoteMap[sym];
  if (/^\d{1,4}$/.test(sym)) {
    const pad4 = sym.padStart(4, '0');
    if (twQuoteMap[pad4]) return twQuoteMap[pad4];
    const pad00 = '00' + sym;
    if (twQuoteMap[pad00]) return twQuoteMap[pad00];
  }
  return null;
}

function fetchYahooTwFallbackQuote_(code, logs) {
  const suffixes = ['.TW', '.TWO'];
  for (let s = 0; s < suffixes.length; s++) {
    const yahooSym = `${code}${suffixes[s]}`;
    const json = fetchJsonWithRetry(buildYahooChartUrl_(yahooSym, '5d', '1d'));
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result) continue;

    const daily = computeYahooDailyQuote_(result);
    if (!daily) continue;

    return {
      price: daily.price,
      prevClose: daily.prevClose,
      changePct: daily.changePercent,
      source: yahooSym,
    };
  }

  if (logs) {
    logs.push(`[WARN] 1_持股明細 台股 [${code}] TWSE/TPEx 與 Yahoo (.TW/.TWO) 皆查無報價，保留舊價與原更新時間`);
  }
  return null;
}

/**
 * 批次更新 1_持股明細（依表頭名稱動態定位，完整相容舊版與升級版欄位）
 * - 自動將被試算表轉成數字的 ETF 代號（如 50 -> 0050）補零還原並寫回純文字格式
 * - 若 twQuoteMap 缺漏某台股持股，自動用 Yahoo Finance (.TW/.TWO) 補抓最新收盤價
 * - 只有成功取得新價格時才刷新該列「更新時間」
 */
function updateHoldingsTableBatch_(sheet, timeValue, twQuoteMap, logs, options) {
  const opts = options || {};
  const todayStr = opts.todayStr || getTodayString_();
  const afterClose = opts.afterClose !== undefined ? Boolean(opts.afterClose) : isAfterTaipeiMarketClose_();

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return { totalRows: 0, totalTargetHoldings: 0, twUpdated: 0, usUpdated: 0, yahooFallbackUpdated: 0, fallbackKept: 0, failedSymbols: [], tradeDates: [] };
  }

  const headers = getSheetHeaders_(sheet);
  const colMap = getHeaderMap_(sheet);
  const numRows = lastRow - 1;
  const range = sheet.getRange(2, 1, numRows, headers.length);
  const values = range.getValues();
  const formulas = range.getFormulas();

  const idxMarket = colMap['市場'];
  const idxSymbol = colMap['代號'];
  const idxTradeType = colMap['交易類型'];
  const idxPrice = colMap['現價'];
  const idxChg = colMap['漲跌幅%'];
  const idxUpdated = colMap['更新時間'];

  if (idxMarket === undefined || idxSymbol === undefined || idxPrice === undefined) {
    return { totalRows: numRows, totalTargetHoldings: 0, twUpdated: 0, usUpdated: 0, yahooFallbackUpdated: 0, fallbackKept: 0, failedSymbols: [], tradeDates: [] };
  }

  const usChecks = [];
  const twChecks = [];
  const failedSet = {};
  const failedSymbols = [];
  const tradeDates = [];
  let totalTargetHoldings = 0;

  for (let i = 0; i < numRows; i++) {
    const row = values[i];
    const rowF = formulas[i];
    const rawMarket = String(row[idxMarket] || '').trim();
    const rawSymbol = String(row[idxSymbol] || '').trim();
    if (!rawSymbol) continue;

    const oldPrice = parseNumber_(row[idxPrice]);
    const oldChg = idxChg !== undefined ? parseNumber_(row[idxChg]) : null;
    const tradeType = idxTradeType !== undefined ? String(row[idxTradeType] || '現股').trim() : '現股';

    if (isUSMarket_(rawMarket) || isUsTickerLike_(rawSymbol)) {
      totalTargetHoldings++;
      const sym = normalizeSymbol_(rawSymbol, 'US');
      const yahooSym = toYahooUsSymbol_(sym);
      usChecks.push({ idx: i, sym, yahooSym, oldPrice, oldChg, origPriceCell: rowF[idxPrice] || row[idxPrice] });
    } else {
      const sym = normalizeSymbol_(rawSymbol, 'TW');
      if (sym && sym !== rawSymbol) {
        values[i][idxSymbol] = sym;
      }
      if (tradeType !== '期貨' && tradeType !== '選擇權') {
        totalTargetHoldings++;
      }
      twChecks.push({ idx: i, sym, tradeType, oldPrice, oldChg });
    }
  }

  // 並行向 Yahoo 抓取「需要對照或補抓」的台股（收盤後官方已有今日有效價者直接優先採用，其餘一律與 Yahoo 比對最新日期）
  const yahooTwMap = {};
  const yahooTwNeed = [];
  const seenTwNeed = {};
  twChecks.forEach((item) => {
    if (item.tradeType === '期貨' || item.tradeType === '選擇權') return;
    const offQ = lookupTwQuote_(twQuoteMap, item.sym);
    const hasTodayOfficial = afterClose && offQ && isValidPositiveNumber_(offQ.price) && String(offQ.tradeDate || '') === todayStr;
    if (!hasTodayOfficial && !seenTwNeed[item.sym]) {
      seenTwNeed[item.sym] = true;
      yahooTwNeed.push(item.sym);
    }
  });

  if (yahooTwNeed.length > 0) {
    const yahooOpts = {
      muteHttpExceptions: true,
      validateHttpsCertificates: false,
      headers: BROWSER_FETCH_HEADERS,
    };
    const twReqs = yahooTwNeed.map((s) => Object.assign({ url: buildYahooChartUrl_(`${s}.TW`, '5d', '1d') }, yahooOpts));
    const twResps = fetchAllParallelSafe_(twReqs, logs);
    const otcNeed = [];
    yahooTwNeed.forEach((s, idx) => {
      const parsed = parseYahooFastQuoteResponse_(twResps[idx]);
      if (parsed && isValidPositiveNumber_(parsed.price)) {
        yahooTwMap[s] = parsed;
      } else {
        otcNeed.push(s);
      }
    });
    if (otcNeed.length > 0) {
      const otcReqs = otcNeed.map((s) => Object.assign({ url: buildYahooChartUrl_(`${s}.TWO`, '5d', '1d') }, yahooOpts));
      const otcResps = fetchAllParallelSafe_(otcReqs, logs);
      otcNeed.forEach((s, idx) => {
        const parsed = parseYahooFastQuoteResponse_(otcResps[idx]);
        if (parsed && isValidPositiveNumber_(parsed.price)) {
          yahooTwMap[s] = parsed;
        }
      });
    }
  }

  let twUpdated = 0;
  let yahooFallbackUpdated = 0;
  let fallbackKept = 0;

  for (let t = 0; t < twChecks.length; t++) {
    const item = twChecks[t];
    const i = item.idx;
    const rowF = formulas[i];
    const offQ = lookupTwQuote_(twQuoteMap, item.sym);
    const yahQ = yahooTwMap[item.sym] || null;
    const chosen = (item.tradeType !== '期貨' && item.tradeType !== '選擇權')
      ? pickFreshestTwQuote_(offQ, yahQ, todayStr, afterClose)
      : offQ;

    if (chosen && isValidPositiveNumber_(chosen.price)) {
      values[i][idxPrice] = chosen.price;
      if (idxChg !== undefined) values[i][idxChg] = chosen.changePct;
      if (idxUpdated !== undefined) values[i][idxUpdated] = timeValue;
      if (chosen.tradeDate) tradeDates.push(chosen.tradeDate);
      twUpdated++;
      if (chosen === yahQ) yahooFallbackUpdated++;
    } else {
      if (rowF[idxPrice]) values[i][idxPrice] = rowF[idxPrice];
      if (idxChg !== undefined && rowF[idxChg]) values[i][idxChg] = rowF[idxChg];
      if (item.tradeType !== '期貨' && item.tradeType !== '選擇權') {
        fallbackKept++;
        if (item.sym && !failedSet[item.sym]) {
          failedSet[item.sym] = true;
          failedSymbols.push(item.sym);
        }
      }
    }
  }

  sheet.getRange(2, idxSymbol + 1, numRows, 1).setNumberFormat('@');
  range.setValues(values);

  let usUpdated = 0;
  if (usChecks.length > 0) {
    const yahooOpts = {
      muteHttpExceptions: true,
      validateHttpsCertificates: false,
      headers: BROWSER_FETCH_HEADERS,
    };
    const seenUs = {};
    const uniqueUsSyms = [];
    usChecks.forEach((item) => {
      if (!seenUs[item.yahooSym]) {
        seenUs[item.yahooSym] = true;
        uniqueUsSyms.push(item.yahooSym);
      }
    });
    const usReqs = uniqueUsSyms.map((ySym) =>
      Object.assign({ url: buildYahooChartUrl_(ySym, '5d', '1d') }, yahooOpts)
    );
    const usResponses = fetchAllParallelSafe_(usReqs, logs);
    const usQuoteMap = {};
    uniqueUsSyms.forEach((ySym, idx) => {
      let parsed = null;
      try {
        parsed = parseYahooFastQuoteResponse_(usResponses[idx]);
      } catch (e) {
        logs.push(`[WARN] 解析美股 ${ySym} 失敗: ${e.message}`);
      }
      if (parsed && isValidPositiveNumber_(parsed.price)) {
        usQuoteMap[ySym] = parsed;
      }
    });

    let needSecondWrite = false;
    for (let k = 0; k < usChecks.length; k++) {
      const item = usChecks[k];
      const q = usQuoteMap[item.yahooSym];
      if (q && isValidPositiveNumber_(q.price)) {
        values[item.idx][idxPrice] = q.price;
        if (idxChg !== undefined) values[item.idx][idxChg] = q.changePct;
        if (idxUpdated !== undefined) values[item.idx][idxUpdated] = timeValue;
        if (q.tradeDate) tradeDates.push(q.tradeDate);
        needSecondWrite = true;
        usUpdated++;
      } else {
        if (isValidPositiveNumber_(item.oldPrice)) {
          values[item.idx][idxPrice] = item.oldPrice;
        }
        if (idxChg !== undefined && item.oldChg !== null) {
          values[item.idx][idxChg] = item.oldChg;
        }
        fallbackKept++;
        if (item.sym && !failedSet[item.sym]) {
          failedSet[item.sym] = true;
          failedSymbols.push(item.sym);
        }
        logs.push(`[WARN] 1_持股明細 美股 [${item.sym}] (${item.yahooSym}) Yahoo 報價取得失敗，保留舊價與原更新時間`);
      }
    }

    if (needSecondWrite) {
      range.setValues(values);
    }
  }

  return { totalRows: numRows, totalTargetHoldings, twUpdated, usUpdated, yahooFallbackUpdated, fallbackKept, failedSymbols, tradeDates };
}

/**
 * 批次更新 5_類股與成分股（純台股，更新現價、當日/5日/20日漲跌幅、近21日收盤紀錄與最後更新日）
 * 自動將被試算表轉成數字的 ETF 代號（如 50 -> 0050）補零還原並鎖定純文字格式
 */
function updateSectorsTableBatch_(sheet, todayStr, marketQuoteDate, twQuoteMap, logs) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return { totalRows: 0, twUpdated: 0, fallbackKept: 0 };
  }

  const headers = getSheetHeaders_(sheet);
  const colMap = getHeaderMap_(sheet);
  const numRows = lastRow - 1;
  const fullRange = sheet.getRange(2, 1, numRows, headers.length);
  const values = fullRange.getValues();

  const idxMarket = colMap['市場'];
  const idxSymbol = colMap['代號'];
  const idxPrice = colMap['現價'];
  const idx1d = colMap['當日漲跌幅%'];
  const idx5d = colMap['5日漲跌幅%'];
  const idx20d = colMap['20日漲跌幅%'];
  const idxHist = colMap['近21日收盤紀錄'];
  const idxUpdated = colMap['最後更新日'];

  if (idxSymbol === undefined || idxPrice === undefined) {
    return { totalRows: numRows, twUpdated: 0, fallbackKept: 0 };
  }

  const isWeekend = isWeekendTaipei_();
  let twUpdated = 0;
  let fallbackKept = 0;

  for (let i = 0; i < numRows; i++) {
    const row = values[i];
    const market = idxMarket !== undefined ? String(row[idxMarket] || 'TW').trim() : 'TW';
    if (isUSMarket_(market)) continue;

    const rawSymbol = String(row[idxSymbol] || '').trim();
    const sym = normalizeSymbol_(rawSymbol, 'TW');
    if (!sym) continue;
    if (sym !== rawSymbol) {
      values[i][idxSymbol] = sym;
    }

    const quote = lookupTwQuote_(twQuoteMap, sym);
    if (quote && isValidPositiveNumber_(quote.price)) {
      const origHist = idxHist !== undefined ? String(row[idxHist] || '').trim() : '';
      const origUpdated = idxUpdated !== undefined ? formatDateYMD_(row[idxUpdated]) : '';
      const effectiveDate = quote.tradeDate || marketQuoteDate || todayStr;
      const allowAppend = (quote.tradeDate || marketQuoteDate) ? true : !isWeekend;

      const histRes = updateCloseHistoryAndReturns_(origHist, origUpdated, effectiveDate, quote.price, allowAppend);

      values[i][idxPrice] = quote.price;
      if (idx1d !== undefined) values[i][idx1d] = quote.changePct;
      if (idx5d !== undefined) values[i][idx5d] = histRes.chg5d;
      if (idx20d !== undefined) values[i][idx20d] = histRes.chg20d;
      if (idxHist !== undefined) values[i][idxHist] = histRes.historyStr;
      if (idxUpdated !== undefined) values[i][idxUpdated] = histRes.updatedDate;
      twUpdated++;
    } else {
      fallbackKept++;
    }
  }

  sheet.getRange(2, idxSymbol + 1, numRows, 1).setNumberFormat('@');
  if (idxHist !== undefined) {
    sheet.getRange(2, idxHist + 1, numRows, 1).setNumberFormat('@');
  }
  if (idxUpdated !== undefined) {
    sheet.getRange(2, idxUpdated + 1, numRows, 1).setNumberFormat('@');
  }
  fullRange.setValues(values);

  if (fallbackKept > 0) {
    logs.push(`[INFO] 5_類股與成分股 共 ${fallbackKept} 筆無新報價並保留舊價`);
  }

  return { totalRows: numRows, twUpdated, fallbackKept };
}

function updateCloseHistoryAndReturns_(origHistStr, origUpdatedDate, effectiveDate, todayPrice, allowAppend) {
  let prices = parsePriceHistory_(origHistStr);
  let updatedDate = origUpdatedDate || effectiveDate;

  if (prices.length === 0) {
    prices.push(todayPrice);
    updatedDate = effectiveDate;
  } else if (!origUpdatedDate || effectiveDate > origUpdatedDate) {
    if (allowAppend) {
      prices.push(todayPrice);
      if (prices.length > MAX_HISTORY_DAYS) {
        prices = prices.slice(prices.length - MAX_HISTORY_DAYS);
      }
      updatedDate = effectiveDate;
    }
  } else if (effectiveDate === origUpdatedDate) {
    prices[prices.length - 1] = todayPrice;
    updatedDate = effectiveDate;
  }

  const len = prices.length;
  const latest = prices[len - 1];

  let chg5d = '';
  if (len >= 6) {
    const base5d = prices[len - 6];
    if (base5d > 0) chg5d = roundTo_(((latest - base5d) / base5d) * 100, 2);
  }

  let chg20d = '';
  if (len >= 21) {
    const base20d = prices[len - 21];
    if (base20d > 0) chg20d = roundTo_(((latest - base20d) / base20d) * 100, 2);
  }

  return {
    chg5d,
    chg20d,
    historyStr: prices.join(','),
    updatedDate,
  };
}

function parsePriceHistory_(rawStr) {
  if (!rawStr) return [];
  const parts = String(rawStr).split(',');
  const result = [];
  for (let i = 0; i < parts.length; i++) {
    const num = parseNumber_(parts[i]);
    if (isValidPositiveNumber_(num)) result.push(num);
  }
  return result.length > MAX_HISTORY_DAYS
    ? result.slice(result.length - MAX_HISTORY_DAYS)
    : result;
}

function getUsdTwdRate_(fundsSheet, logs, yahooFxRate) {
  const props = PropertiesService.getScriptProperties();

  if (isValidPositiveNumber_(yahooFxRate)) {
    const rounded = roundTo_(yahooFxRate, 4);
    props.setProperty(PROP_KEYS.LAST_USD_TWD, String(rounded));
    props.setProperty(PROP_KEYS.LAST_USD_TWD_AT, getNowDateTimeString_());
    return rounded;
  }

  let cell = fundsSheet.getRange(FX_CELL_FORMULA);
  if (!cell.getFormula()) {
    // 若使用者仍沿用舊表，先確保 Z1/Z2 建起公式
    fundsSheet.getRange(FX_CELL_LABEL).setValue('即時匯率(USDTWD)');
    cell.setFormula('=GOOGLEFINANCE("CURRENCY:USDTWD")');
    SpreadsheetApp.flush();
  }

  const liveRate = parseNumber_(cell.getValue())
    || parseNumber_(fundsSheet.getRange('P2').getValue())
    || parseNumber_(fundsSheet.getRange('K2').getValue());

  if (isValidPositiveNumber_(liveRate)) {
    const roundedLive = roundTo_(liveRate, 4);
    props.setProperty(PROP_KEYS.LAST_USD_TWD, String(roundedLive));
    if (!props.getProperty(PROP_KEYS.LAST_USD_TWD_AT)) {
      props.setProperty(PROP_KEYS.LAST_USD_TWD_AT, getNowDateTimeString_());
    }
    return roundedLive;
  }

  const cached = parseNumber_(props.getProperty(PROP_KEYS.LAST_USD_TWD));
  if (isValidPositiveNumber_(cached)) {
    if (logs) logs.push(`[WARN] 即時匯率異常，改用上次快取匯率: ${cached}`);
    return roundTo_(cached, 4);
  }

  if (logs) logs.push('[WARN] 即時匯率無資料，暫採備援匯率 32.0');
  return 32.0;
}

/**
 * 計算當日投資部位淨值、全資產淨值、台/美股淨值、槓桿倍數、預估月利息及各市場區間報酬率
 * - 投資部位淨值 = 證券與期權持倉總市值 + 證券/期貨戶可用現金 - 融資總額 - 質押借款總額
 * - 全資產淨值 = 投資部位淨值 + 銀行活存與現金 - 一般貸款/負債
 * - 槓桿倍數 = 總持倉曝險市值 ÷ 投資部位淨值
 */
function calculateDailyNavRecord_(params) {
  const {
    todayStr, holdingsSheet, fundsSheet, cashflowsSheet, pledgesSheet,
    existingNavRows, benchmarkRows, usdTwd,
  } = params;

  const holdings = readSheetObjects_(holdingsSheet);
  const funds = readSheetObjects_(fundsSheet);
  const cashflows = cashflowsSheet ? readSheetObjects_(cashflowsSheet) : [];
  const pledges = pledgesSheet ? readSheetObjects_(pledgesSheet) : [];
  const txSheet = fundsSheet.getParent ? fundsSheet.getParent().getSheetByName(SHEET_NAMES.TRANSACTIONS) : SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAMES.TRANSACTIONS);
  const transactions = txSheet ? readSheetObjects_(txSheet) : [];

  const brokerAccounts = computeAllBrokerAccountSnapshotsFromData_(funds, holdings, transactions, cashflows, pledges, usdTwd);

  // 0. 建立帳戶類型與幣別對照表，區分投資帳戶（證券/期貨）與銀行活存/一般貸款
  const accountTypeByName = {};
  const accountCurrencyByName = {};
  let investPrincipal = 0;
  let investRealizedPnL = 0;
  let investAvailableCashFromAccounts = 0;
  let usdInvestCashUsd = 0;
  let usdMarginDebtUsd = 0;
  let usdPledgeLoanUsd = 0;
  let bankPrincipal = 0;
  let bankCashFromAccounts = 0;
  let totalBrokerLoan = 0;
  let brokerLoanMonthlyInterest = 0;

  brokerAccounts.forEach((snap) => {
    accountTypeByName[snap.broker] = snap.accountType;
    accountCurrencyByName[snap.broker] = snap.currency || 'TWD';
    const loanTwd = snap.loanAmountTwd !== undefined ? snap.loanAmountTwd : snap.loanAmount;
    if (snap.isLiabilityAccount) {
      totalBrokerLoan += loanTwd;
      const rate = snap.loanRate || 0;
      if (loanTwd > 0 && rate > 0) {
        brokerLoanMonthlyInterest += (loanTwd * (rate / 100)) / 12;
      }
    } else if (snap.isBankAccount) {
      bankPrincipal += snap.netPrincipalTwd;
      bankCashFromAccounts += snap.systemCashTwd;
      totalBrokerLoan += loanTwd;
      if (loanTwd > 0 && snap.loanRate > 0) {
        brokerLoanMonthlyInterest += (loanTwd * (snap.loanRate / 100)) / 12;
      }
    } else {
      investPrincipal += snap.netPrincipalTwd;
      investRealizedPnL += snap.currentRealizedPnLTwd;
      investAvailableCashFromAccounts += snap.systemCashTwd;
      if (snap.currency === 'USD') {
        usdInvestCashUsd += snap.nativeSystemCash || 0;
        usdPledgeLoanUsd += snap.nativePledgeLoanTotal || 0;
      }
      totalBrokerLoan += loanTwd;
      if (loanTwd > 0 && snap.loanRate > 0) {
        brokerLoanMonthlyInterest += (loanTwd * (snap.loanRate / 100)) / 12;
      }
    }
  });

  // 1. 統計 8_資金收支流水 負債帳戶收支調整（USD 帳戶乘匯率）
  let liabilityCashflowDelta = 0;
  cashflows.forEach((cf) => {
    const acc = String(cf['帳戶名稱'] || '').trim();
    const kind = String(cf['收支別'] || '支出').trim();
    const amt = Math.abs(parseNumber_(cf['金額']) || 0);
    const cfCcy = cf['幣別'] ? normalizeCurrency_(cf['幣別']) : (acc ? (accountCurrencyByName[acc] || 'TWD') : 'TWD');
    const fxCf = cfCcy === 'USD' ? usdTwd : 1;
    const signed = (kind === '收入' ? amt : -amt) * fxCf;
    const accType = acc ? (accountTypeByName[acc] || '證券戶') : '證券戶';
    if (accType === '貸款/負債') {
      liabilityCashflowDelta += signed;
    }
  });

  // 1.5 統計 10_質押借款紀錄（USD 帳戶乘匯率）
  let totalPledgeLoanTwd = 0;
  let pledgedCashInTwd = 0;
  let pledgeMonthlyInterest = 0;
  pledges.forEach((pl) => {
    const acc = String(pl['券商'] || '').trim();
    const accCcy = acc ? (accountCurrencyByName[acc] || 'TWD') : 'TWD';
    const fxPl = accCcy === 'USD' ? usdTwd : 1;
    const amt = Math.abs(parseNumber_(pl['質押借款金額']) || 0) * fxPl;
    const rate = parseNumber_(pl['質押利率%']) || 0;
    const rawInCash = pl['資金入交割戶'];
    const intoCash = (rawInCash === '' || rawInCash === undefined || rawInCash === null) ? true : isTruthyFlag_(rawInCash);
    totalPledgeLoanTwd += amt;
    if (intoCash) pledgedCashInTwd += amt;
    if (amt > 0 && rate > 0) pledgeMonthlyInterest += (amt * (rate / 100)) / 12;
  });

  // 3. 統計 1_持股明細（區分台股/美股 與 現股/融資/融券/權證/期貨/選擇權）
  let twMarketValTwd = 0;
  let twSpotWarrantCostTwd = 0;
  let twMarginDebtTwd = 0;
  let twMarginOwnTwd = 0;
  let twShortDepositTwd = 0;
  let twShortPnlTwd = 0;
  let twDerivMarginTwd = 0;
  let twDerivPnlTwd = 0;

  let usMarketValUsd = 0;
  let usCostAllUsd = 0;
  let usDerivMarginUsd = 0;
  let usDerivPnlUsd = 0;

  let totalExposureTwd = 0;
  let marginMonthlyInterest = 0;

  holdings.forEach((h) => {
    const isUS = isUSMarket_(h['市場']);
    const fx = isUS ? usdTwd : 1;
    const shares = Math.abs(parseNumber_(h['股數']) || 0);
    const cost = parseNumber_(h['成本均價']) || 0;
    const price = parseNumber_(h['現價']) || cost;
    const tradeType = String(h['交易類型'] || '現股').trim();

    if (tradeType === '期貨' || tradeType === '選擇權') {
      const dir = String(h['方向'] || '做多/買方').trim();
      const isShortDir = dir.indexOf('空') !== -1 || dir.indexOf('賣') !== -1;
      const mult = parseNumber_(h['合約乘數']) || 1;
      const occMargin = parseNumber_(h['占用保證金']) || 0;
      const pnl = (isShortDir ? (cost - price) : (price - cost)) * shares * mult;
      const notionalTwd = price * shares * mult * fx;

      totalExposureTwd += notionalTwd;
      if (isUS) {
        usDerivMarginUsd += occMargin;
        usDerivPnlUsd += pnl;
      } else {
        twDerivMarginTwd += occMargin;
        twDerivPnlTwd += pnl;
      }
      return;
    }

    const marginRatio = parseNumber_(h['融資成數%']) !== null ? parseNumber_(h['融資成數%']) : 60;
    const shortRatio = parseNumber_(h['融券成數%']) !== null ? parseNumber_(h['融券成數%']) : 90;
    const marginRate = parseNumber_(h['融資利率%']) || 0;

    const costBasis = shares * cost;
    const marketValue = shares * price;
    totalExposureTwd += marketValue * fx;

    if (isUS) {
      usMarketValUsd += marketValue;
      usCostAllUsd += costBasis;
      if (tradeType === '融資') {
        const debtUsd = costBasis * (marginRatio / 100);
        usdMarginDebtUsd += debtUsd;
        if (debtUsd > 0 && marginRate > 0) {
          marginMonthlyInterest += (debtUsd * usdTwd * (marginRate / 100)) / 12;
        }
      }
    } else {
      if (tradeType === '融券') {
        const deposit = costBasis * (shortRatio / 100);
        twShortDepositTwd += deposit;
        twShortPnlTwd += (costBasis - marketValue);
      } else if (tradeType === '融資') {
        const debt = costBasis * (marginRatio / 100);
        twMarginDebtTwd += debt;
        twMarginOwnTwd += (costBasis - debt);
        twMarketValTwd += marketValue;
        if (debt > 0 && marginRate > 0) {
          marginMonthlyInterest += (debt * (marginRate / 100)) / 12;
        }
      } else {
        // 現股 / 權證
        twMarketValTwd += marketValue;
        twSpotWarrantCostTwd += costBasis;
      }
    }
  });

  // 4. 投資部位淨值 vs 全資產淨值結算（直接採用單一對帳引擎計算結果）
  const investAvailableCashTwd = investAvailableCashFromAccounts;
  const bankCashTwd = bankCashFromAccounts;

  const usHoldingsEquityUsd = usMarketValUsd + usDerivMarginUsd + usDerivPnlUsd;
  const usHoldingsEquityTwd = roundTo_(usHoldingsEquityUsd * usdTwd, 0);
  const usNetUsd = roundTo_(usHoldingsEquityUsd + usdInvestCashUsd - usdMarginDebtUsd - usdPledgeLoanUsd, 2);
  const usNetTwd = roundTo_(usNetUsd * usdTwd, 0);

  const investEquityTwd =
    twMarketValTwd + twShortDepositTwd + twShortPnlTwd + twDerivMarginTwd + twDerivPnlTwd + usHoldingsEquityTwd;
  const totalMarginDebtTwdAll = twMarginDebtTwd + usdMarginDebtUsd * usdTwd;
  const investNavTwd = roundTo_(
    investEquityTwd + investAvailableCashTwd - totalMarginDebtTwdAll - totalPledgeLoanTwd,
    0
  );
  const totalNetWorthTwd = roundTo_(
    investNavTwd + bankCashTwd + liabilityCashflowDelta - totalBrokerLoan,
    0
  );
  const twNetTwd = roundTo_(investNavTwd - usNetTwd, 0);

  const totalBrokerPrincipal = investPrincipal + bankPrincipal;
  const ownCapitalPrincipal = roundTo_(Math.max(0, totalBrokerPrincipal - totalBrokerLoan), 0);
  const roundedExposure = roundTo_(totalExposureTwd, 0);
  const leverageRatio = investNavTwd > 0 ? roundTo_(roundedExposure / investNavTwd, 2) : 0;
  const estMonthlyInterest = roundTo_(brokerLoanMonthlyInterest + marginMonthlyInterest + pledgeMonthlyInterest, 0);

  // 5. 計算台股 / 美股各自當月、當季、當年報酬%
  const year = todayStr.slice(0, 4);
  const month = Number(todayStr.slice(5, 7));
  const monthStart = `${year}-${pad2_(month)}-01`;
  const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
  const quarterStart = `${year}-${pad2_(qStartMonth)}-01`;
  const yearStart = `${year}-01-01`;

  const twMtd = calcMarketPeriodReturn_(existingNavRows, '台股淨值TWD', monthStart, todayStr, twNetTwd);
  const twQtd = calcMarketPeriodReturn_(existingNavRows, '台股淨值TWD', quarterStart, todayStr, twNetTwd);
  const twYtd = calcMarketPeriodReturn_(existingNavRows, '台股淨值TWD', yearStart, todayStr, twNetTwd);

  const usMtd = calcMarketPeriodReturn_(existingNavRows, '美股淨值USD', monthStart, todayStr, usNetUsd);
  const usQtd = calcMarketPeriodReturn_(existingNavRows, '美股淨值USD', quarterStart, todayStr, usNetUsd);
  const usYtd = calcMarketPeriodReturn_(existingNavRows, '美股淨值USD', yearStart, todayStr, usNetUsd);

  const benchSnapshot = (benchmarkRows || []).map((b) => ({
    symbol: b['代號'],
    name: b['顯示名稱'],
    market: b['市場別'],
    mtd: parseNumber_(b['當月報酬%']),
    qtd: parseNumber_(b['當季報酬%']),
    ytd: parseNumber_(b['當年報酬%']),
    daily: parseNumber_(b['當日漲跌幅%']),
  }));

  return {
    日期: todayStr,
    合併總淨值TWD: totalNetWorthTwd,
    全資產淨值TWD: totalNetWorthTwd,
    投資部位淨值TWD: investNavTwd,
    台股淨值TWD: twNetTwd,
    美股淨值USD: usNetUsd,
    美股淨值TWD: usNetTwd,
    總投入本金: ownCapitalPrincipal,
    總持股曝險市值: roundedExposure,
    槓桿倍數: leverageRatio,
    預估月利息: estMonthlyInterest,
    '台股當月報酬%': twMtd,
    '台股當季報酬%': twQtd,
    '台股當年報酬%': twYtd,
    '美股當月報酬%': usMtd,
    '美股當季報酬%': usQtd,
    '美股當年報酬%': usYtd,
    基準報酬JSON: JSON.stringify(benchSnapshot),
  };
}

function calcMarketPeriodReturn_(navRows, fieldName, periodStartStr, todayStr, currentVal) {
  if (!navRows || navRows.length === 0 || !isValidPositiveNumber_(currentVal)) return 0;

  const history = navRows
    .map((r) => ({
      date: formatDateYMD_(r['日期']),
      val: parseNumber_(r[fieldName]),
    }))
    .filter((item) => item.date && item.date < todayStr && isValidPositiveNumber_(item.val))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  if (history.length === 0) return 0;

  let base = null;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].date < periodStartStr) {
      base = history[i];
      break;
    }
  }
  if (!base) base = history.find((item) => item.date >= periodStartStr) || null;
  if (!base || !isValidPositiveNumber_(base.val)) return 0;

  return roundTo_(((currentVal - base.val) / base.val) * 100, 2);
}

function upsertDailyNavRow_(navSheet, navObj) {
  ensureSheetColumnsSafely_(navSheet, HEADERS[SHEET_NAMES.NAV_HISTORY]);
  const headers = getSheetHeaders_(navSheet);
  const rows = readSheetObjects_(navSheet);
  const targetDate = navObj['日期'];
  const rowArray = headers.map((h) => (navObj[h] !== undefined ? navObj[h] : ''));

  for (let i = rows.length - 1; i >= 0; i--) {
    if (formatDateYMD_(rows[i]['日期']) === targetDate) {
      const targetRow = rows[i]._rowIndex;
      navSheet.getRange(targetRow, 1).setNumberFormat('@');
      navSheet.getRange(targetRow, 1, 1, headers.length).setValues([rowArray]);
      return 'updated';
    }
  }

  const nextRow = rows.length > 0 ? rows[rows.length - 1]._rowIndex + 1 : 2;
  navSheet.getRange(nextRow, 1).setNumberFormat('@');
  navSheet.getRange(nextRow, 1, 1, headers.length).setValues([rowArray]);
  return 'appended';
}


// ============================================================================
// 5. 拆分式 Web App API (doGet / doPost) 與 ScriptCache 快取層
// ============================================================================

function getCachedDashboardData_() {
  try {
    const cache = CacheService.getScriptCache();
    const metaRaw = cache.get(DASHBOARD_CACHE_PREFIX + 'META');
    if (!metaRaw) return null;
    const chunkCount = parseInt(metaRaw, 10);
    if (!chunkCount || chunkCount < 1 || chunkCount > DASHBOARD_CACHE_MAX_CHUNKS) return null;

    const keys = [];
    for (let i = 0; i < chunkCount; i++) {
      keys.push(DASHBOARD_CACHE_PREFIX + i);
    }
    const chunkMap = cache.getAll(keys);
    const parts = [];
    for (let i = 0; i < chunkCount; i++) {
      const part = chunkMap[DASHBOARD_CACHE_PREFIX + i];
      if (!part) return null;
      parts.push(part);
    }
    const bytes = Utilities.base64Decode(parts.join(''));
    const jsonStr = Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString('UTF-8');
    return JSON.parse(jsonStr);
  } catch (err) {
    return null;
  }
}

function setCachedDashboardData_(dataObj) {
  try {
    const jsonStr = JSON.stringify(dataObj);
    const gzBytes = Utilities.gzip(Utilities.newBlob(jsonStr, 'application/json')).getBytes();
    const b64 = Utilities.base64Encode(gzBytes);
    const chunkCount = Math.ceil(b64.length / DASHBOARD_CACHE_CHUNK_SIZE);
    if (chunkCount < 1 || chunkCount > DASHBOARD_CACHE_MAX_CHUNKS) return;

    const payload = { [DASHBOARD_CACHE_PREFIX + 'META']: String(chunkCount) };
    for (let i = 0; i < chunkCount; i++) {
      payload[DASHBOARD_CACHE_PREFIX + i] = b64.slice(
        i * DASHBOARD_CACHE_CHUNK_SIZE,
        (i + 1) * DASHBOARD_CACHE_CHUNK_SIZE
      );
    }
    CacheService.getScriptCache().putAll(payload, DASHBOARD_CACHE_TTL_SEC);
  } catch (err) {
    // 快取寫入失敗不影響主流程
  }
}

/**
 * 查詢美股（含倫敦掛牌 ETF 如 VWRA.L / CSPX.L）名稱、參考現價與幣別
 * - 使用 CacheService.getScriptCache() 快取 6 小時
 * - 優先呼叫 Yahoo Finance chart API，名稱缺失時備援呼叫 search API
 */
function handleLookupSymbol_(rawSymbol) {
  const cleanSymbol = String(rawSymbol || '').trim().toUpperCase();
  if (!cleanSymbol) {
    return { ok: false, error: '請輸入要查詢的美股代號' };
  }

  const yahooSymbol = toYahooUsSymbol_(cleanSymbol);
  if (!yahooSymbol) {
    return { ok: false, error: '查無此美股代號' };
  }

  const cacheKey = LOOKUP_SYMBOL_CACHE_PREFIX + yahooSymbol;
  let cache = null;
  try {
    cache = CacheService.getScriptCache();
    const cachedRaw = cache.get(cacheKey);
    if (cachedRaw) {
      const cached = safeJsonParse_(cachedRaw, null);
      if (cached && cached.ok && cached.name) {
        return Object.assign({}, cached, { symbol: cleanSymbol, cached: true });
      }
    }
  } catch (err) {
    // 忽略快取讀取例外
  }

  const fetchOpts = {
    method: 'get',
    muteHttpExceptions: true,
    validateHttpsCertificates: false,
    headers: BROWSER_FETCH_HEADERS,
  };

  let name = '';
  let price = null;
  let currency = '';

  // 1. 主查詢：Yahoo Finance chart API
  try {
    const chartUrl = `${API_ENDPOINTS.YAHOO_CHART_BASE}${encodeURIComponent(yahooSymbol)}?range=1d&interval=1d`;
    const res = UrlFetchApp.fetch(chartUrl, fetchOpts);
    if (res && res.getResponseCode() === 200) {
      const json = safeJsonParse_(res.getContentText(), null);
      const result = json && json.chart && Array.isArray(json.chart.result) && json.chart.result[0];
      const meta = result && result.meta;
      if (meta) {
        name = String(meta.shortName || meta.longName || '').trim();
        const rawPx = parseNumber_(meta.regularMarketPrice);
        if (rawPx !== null && rawPx > 0) price = roundTo_(rawPx, 4);
        currency = String(meta.currency || '').trim().toUpperCase();
      }
    }
  } catch (err) {
    Logger.log(`[WARN] lookupSymbol chart(${yahooSymbol}) 失敗：${err.message}`);
  }

  // 2. 備援查詢：Yahoo Finance search API（chart API 未回傳名稱時）
  if (!name) {
    try {
      const searchUrl = `${API_ENDPOINTS.YAHOO_SEARCH_BASE}?q=${encodeURIComponent(yahooSymbol)}&quotesCount=1&newsCount=0`;
      const sRes = UrlFetchApp.fetch(searchUrl, fetchOpts);
      if (sRes && sRes.getResponseCode() === 200) {
        const sJson = safeJsonParse_(sRes.getContentText(), null);
        const firstQuote = sJson && Array.isArray(sJson.quotes) && sJson.quotes[0];
        if (firstQuote) {
          const qSym = String(firstQuote.symbol || '').trim().toUpperCase();
          if (qSym === yahooSymbol || qSym === cleanSymbol) {
            name = String(firstQuote.shortname || firstQuote.longname || '').trim();
            if (!currency && firstQuote.currency) {
              currency = String(firstQuote.currency).trim().toUpperCase();
            }
          }
        }
      }
    } catch (err) {
      Logger.log(`[WARN] lookupSymbol search(${yahooSymbol}) 失敗：${err.message}`);
    }
  }

  if (!name) {
    return { ok: false, error: '查無此美股代號' };
  }

  const payload = {
    ok: true,
    symbol: cleanSymbol,
    name,
    price,
    currency: currency || 'USD',
  };

  if (cache) {
    try {
      cache.put(cacheKey, JSON.stringify(payload), LOOKUP_SYMBOL_CACHE_TTL_SEC);
    } catch (err) {
      // 忽略快取寫入例外
    }
  }

  return payload;
}

function clearDashboardCache_() {
  try {
    const keys = [DASHBOARD_CACHE_PREFIX + 'META'];
    for (let i = 0; i < DASHBOARD_CACHE_MAX_CHUNKS; i++) {
      keys.push(DASHBOARD_CACHE_PREFIX + i);
    }
    CacheService.getScriptCache().removeAll(keys);
  } catch (err) {
    // 忽略清除快取錯誤
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = String(params.action || 'getDashboard').trim();
    const callback = params.callback ? String(params.callback).trim() : '';

    if (action === 'lookupSymbol') {
      const lookupRes = handleLookupSymbol_(params.symbol || params.code || '');
      return createJsonOutput_(Object.assign({
        action: 'lookupSymbol',
        timestamp: getNowDateTimeString_(),
      }, lookupRes), callback);
    }

    if (action === 'getDashboard') {
      return createJsonOutput_({
        ok: true,
        action: 'getDashboard',
        timestamp: getNowDateTimeString_(),
        data: getDashboardData_(),
      }, callback);
    }

    if (action === 'getSectors') {
      return createJsonOutput_({
        ok: true,
        action: 'getSectors',
        timestamp: getNowDateTimeString_(),
        data: getAggregatedSectorsData_(),
      }, callback);
    }

    if (action === 'syncPortfolioFast' || action === 'syncNow' || action === 'refreshPrices') {
      const summary = syncPortfolioFast_({ skipLock: false });
      const freshData = getDashboardData_({ bypassCache: true });
      return createJsonOutput_({
        ok: summary.ok,
        action,
        timestamp: getNowDateTimeString_(),
        quoteDate: summary.quoteDate || (freshData && freshData.meta && freshData.meta.quoteDate) || '',
        lastSyncAt: summary.lastSyncAt || (freshData && freshData.meta && freshData.meta.lastSyncAt) || '',
        updatedCount: summary.updatedCount,
        totalHoldings: summary.totalHoldings,
        failedSymbols: summary.failedSymbols || [],
        summary,
        data: freshData,
        error: summary.error,
      }, callback);
    }

    if (action === 'backfillBenchmarks') {
      const res = backfillBenchmarkHistory();
      return createJsonOutput_({
        ok: res.ok,
        action: 'backfillBenchmarks',
        timestamp: getNowDateTimeString_(),
        result: res,
      }, callback);
    }

    if (action === 'importSectors') {
      const res = importAllTaiwanStocks({ skipLock: false });
      const sectors = res.ok ? getAggregatedSectorsData_() : null;
      return createJsonOutput_({
        ok: res.ok,
        action: 'importSectors',
        timestamp: getNowDateTimeString_(),
        result: res,
        sectors,
        error: res.error,
      }, callback);
    }

    return createJsonOutput_({
      ok: false,
      error: `不支援的 GET action: ${action}`,
    }, callback);
  } catch (err) {
    return createJsonOutput_({
      ok: false,
      error: err.message,
      timestamp: getNowDateTimeString_(),
    });
  }
}

/**
 * 單次讀取 5_類股與成分股，同時產生輕量查價字典 stockLookup 與精簡版類股聚合結果 sectors
 * 嚴禁將冗長的「近21日收盤紀錄」原始字串傳給前端
 */
function buildStockLookupAndCompactSectors_(sectorsSheet) {
  const stockLookup = [];
  if (!sectorsSheet || sectorsSheet.getLastRow() < 2) {
    return {
      stockLookup,
      latestSectorDate: '',
      sectors: {
        summary: { totalStocks: 0, majorCategoryCount: 0, subCategoryCount: 0, latestUpdatedDate: '' },
        subCategoryRanking: [],
        majorCategories: [],
      },
    };
  }

  const headers = getSheetHeaders_(sectorsSheet);
  const colMap = {};
  headers.forEach((h, idx) => { colMap[h] = idx; });

  const lastRow = sectorsSheet.getLastRow();
  const rawRows = sectorsSheet.getRange(2, 1, lastRow - 1, headers.length).getValues();

  const idxMajor = colMap['大分類'] !== undefined ? colMap['大分類'] : colMap['主產業'];
  const idxSub = colMap['細項分類'];
  const idxMarket = colMap['市場'];
  const idxSymbol = colMap['代號'];
  const idxName = colMap['名稱'];
  const idxPrice = colMap['現價'];
  const idx1d = colMap['當日漲跌幅%'];
  const idx5d = colMap['5日漲跌幅%'];
  const idx20d = colMap['20日漲跌幅%'];
  const idxUpdated = colMap['最後更新日'];

  const seenLookup = {};
  const majorMap = {};
  const globalSubMap = {};
  let totalStocks = 0;
  let latestSectorDate = '';

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const market = idxMarket !== undefined ? String(row[idxMarket] || 'TW').trim().toUpperCase() : 'TW';
    if (isUSMarket_(market)) continue;

    const symbol = idxSymbol !== undefined ? normalizeSymbol_(row[idxSymbol], 'TW') : '';
    if (!symbol) continue;
    totalStocks++;

    const name = idxName !== undefined ? String(row[idxName] || '').trim() : '';
    const price = idxPrice !== undefined ? parseNumber_(row[idxPrice]) : null;
    const changePct = idx1d !== undefined ? parseNumber_(row[idx1d]) : null;
    const change5d = idx5d !== undefined ? parseNumber_(row[idx5d]) : null;
    const change20d = idx20d !== undefined ? parseNumber_(row[idx20d]) : null;
    const rowUpdated = idxUpdated !== undefined ? formatDateYMD_(row[idxUpdated]) : '';
    if (rowUpdated && rowUpdated > latestSectorDate) latestSectorDate = rowUpdated;

    if (!seenLookup[symbol]) {
      seenLookup[symbol] = true;
      stockLookup.push({ c: symbol, n: name, p: price });
    }

    const baseMajor = idxMajor !== undefined ? (String(row[idxMajor] || '未分類').trim() || '未分類') : '未分類';
    const rawSub = idxSub !== undefined ? String(row[idxSub] || '').trim() : '';
    const subTags = splitTags_(rawSub);
    const effectiveTags = subTags.length > 0 ? subTags : [baseMajor || '未分類'];

    // 精簡成分股物件（嚴格僅保留 c, n, p, d1, d5, d20）
    const compactStock = {
      c: symbol,
      n: name,
      p: price,
      d1: changePct,
      d5: change5d,
      d20: change20d,
    };

    for (let t = 0; t < effectiveTags.length; t++) {
      const tag = effectiveTags[t];
      const tagMajor = inferMajorFromSubTag_(tag, baseMajor);

      if (!majorMap[tagMajor]) {
        majorMap[tagMajor] = {
          majorCategory: tagMajor,
          subMap: {},
          uniqueSymbols: {},
          stats: createReturnAccumulator_(),
        };
      }
      if (!majorMap[tagMajor].uniqueSymbols[symbol]) {
        majorMap[tagMajor].uniqueSymbols[symbol] = true;
        accumulateReturns_(majorMap[tagMajor].stats, changePct, change5d, change20d);
      }

      if (!majorMap[tagMajor].subMap[tag]) {
        majorMap[tagMajor].subMap[tag] = {
          majorCategory: tagMajor,
          subCategory: tag,
          count: 0,
          stats: createReturnAccumulator_(),
          stocks: [],
        };
      }
      const sg = majorMap[tagMajor].subMap[tag];
      sg.count++;
      sg.stocks.push(compactStock);
      accumulateReturns_(sg.stats, changePct, change5d, change20d);

      if (!globalSubMap[tag]) {
        globalSubMap[tag] = {
          subCategory: tag,
          majorCategories: {},
          count: 0,
          stats: createReturnAccumulator_(),
        };
      }
      const gSub = globalSubMap[tag];
      gSub.majorCategories[tagMajor] = true;
      gSub.count++;
      accumulateReturns_(gSub.stats, changePct, change5d, change20d);
    }
  }

  const majorCategories = Object.keys(majorMap).map((majorKey) => {
    const mObj = majorMap[majorKey];
    const mAvg = finalizeReturnAccumulator_(mObj.stats);

    const subGroups = Object.keys(mObj.subMap).map((subKey) => {
      const sg = mObj.subMap[subKey];
      const sgAvg = finalizeReturnAccumulator_(sg.stats);
      sg.stocks.sort((a, b) => (b.d1 != null ? b.d1 : -999) - (a.d1 != null ? a.d1 : -999));
      return {
        majorCategory: sg.majorCategory,
        subCategory: sg.subCategory,
        count: sg.count,
        avgChangePct: sgAvg.avgChangePct,
        avgChange5d: sgAvg.avgChange5d,
        avgChange20d: sgAvg.avgChange20d,
        upCount: sgAvg.upCount,
        downCount: sgAvg.downCount,
        flatCount: sgAvg.flatCount,
        stocks: sg.stocks,
      };
    }).sort((a, b) => b.avgChangePct - a.avgChangePct);

    return {
      majorCategory: mObj.majorCategory,
      stockCount: Object.keys(mObj.uniqueSymbols).length,
      subGroupCount: subGroups.length,
      avgChangePct: mAvg.avgChangePct,
      avgChange5d: mAvg.avgChange5d,
      avgChange20d: mAvg.avgChange20d,
      subGroups,
    };
  }).sort((a, b) => b.avgChangePct - a.avgChangePct);

  const subCategoryRanking = Object.keys(globalSubMap).map((tag) => {
    const g = globalSubMap[tag];
    const gAvg = finalizeReturnAccumulator_(g.stats);
    return {
      subCategory: g.subCategory,
      majorCategories: Object.keys(g.majorCategories),
      count: g.count,
      avgChangePct: gAvg.avgChangePct,
      avgChange5d: gAvg.avgChange5d,
      avgChange20d: gAvg.avgChange20d,
      upCount: gAvg.upCount,
      downCount: gAvg.downCount,
      flatCount: gAvg.flatCount,
    };
  }).sort((a, b) => b.avgChangePct - a.avgChangePct);

  return {
    stockLookup,
    latestSectorDate,
    sectors: {
      summary: {
        totalStocks,
        majorCategoryCount: majorCategories.length,
        subCategoryCount: subCategoryRanking.length,
        latestUpdatedDate: latestSectorDate,
      },
      subCategoryRanking,
      majorCategories,
    },
  };
}

/**
 * 回傳首頁與帳本所需全部資料 + 輕量台股查價字典 stockLookup + 精簡類股聚合結果 sectors
 * 內建 5 分鐘 ScriptCache（gzip + 分段）讓日常重新整理 0.5 秒內秒開
 */
function getDashboardData_(options) {
  const opts = options || {};
  if (!opts.bypassCache) {
    const cached = getCachedDashboardData_();
    if (cached && cached.meta) {
      return cached;
    }
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
  const sectorsSheet = ss.getSheetByName(SHEET_NAMES.SECTORS);
  const props = PropertiesService.getScriptProperties();

  let usdTwd = 32.0;
  if (fundsSheet) {
    const fxZ2 = parseNumber_(fundsSheet.getRange(FX_CELL_FORMULA).getValue());
    const fxP2 = parseNumber_(fundsSheet.getRange('P2').getValue());
    const fxK2 = parseNumber_(fundsSheet.getRange('K2').getValue());
    usdTwd = fxZ2 || fxP2 || fxK2 || parseNumber_(props.getProperty(PROP_KEYS.LAST_USD_TWD)) || 32.0;
    if (!isValidPositiveNumber_(usdTwd)) usdTwd = 32.0;
  }
  const usdTwdRounded = roundTo_(usdTwd, 4);
  const usdTwdUpdatedAt = props.getProperty(PROP_KEYS.LAST_USD_TWD_AT) || '';

  const lastSummaryRaw = props.getProperty(PROP_KEYS.LAST_UPDATE_SUMMARY);
  const lastSummary = lastSummaryRaw ? safeJsonParse_(lastSummaryRaw, null) : null;
  const sectorBundle = buildStockLookupAndCompactSectors_(sectorsSheet);

  const quoteDate = props.getProperty(PROP_KEYS.LAST_QUOTE_DATE)
    || (lastSummary && lastSummary.quoteDate)
    || sectorBundle.latestSectorDate
    || '';
  const lastSyncAt = props.getProperty(PROP_KEYS.LAST_SYNC_AT)
    || (lastSummary && (lastSummary.lastSyncAt || lastSummary.timestamp))
    || '';

  const funds = readSheetObjects_(fundsSheet).map((f) =>
    Object.assign({}, f, {
      sortOrder: parseSortOrderValue_(f['排序']),
    })
  );
  const holdings = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.HOLDINGS), ['代號', '採用策略']).map((h) => {
    const brokerCcy = getBrokerCurrency_(funds, h['券商']);
    const buyFee = getHoldingBuyFeeInCcy_(h, brokerCcy);
    const dividendTotal = getHoldingDividend_(h);
    return Object.assign({}, h, {
      代號: String(h['代號'] !== undefined && h['代號'] !== null ? h['代號'] : '').trim(),
      採用策略: String(h['採用策略'] !== undefined && h['採用策略'] !== null ? h['採用策略'] : '').trim(),
      買進手續費: buyFee,
      buyFee,
      累計除權息金額: dividendTotal,
      dividendTotal,
      _accountCurrency: brokerCcy,
    });
  });
  const transactions = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.TRANSACTIONS), ['代號', '策略']);
  const cashflows = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.CASHFLOWS));
  const pledges = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.PLEDGES));
  const brokerAccounts = computeAllBrokerAccountSnapshotsFromData_(funds, holdings, transactions, cashflows, pledges, usdTwdRounded);

  const payload = {
    holdings,
    funds,
    brokerAccounts,
    navHistory: readSheetObjects_(ss.getSheetByName(SHEET_NAMES.NAV_HISTORY)),
    strategies: readSheetObjects_(ss.getSheetByName(SHEET_NAMES.STRATEGIES), ['策略名稱', 'ID']).map((s) =>
      Object.assign({}, s, {
        策略名稱: String(s['策略名稱'] !== undefined && s['策略名稱'] !== null ? s['策略名稱'] : '').trim(),
        ID: s['ID'] !== undefined && s['ID'] !== null ? String(s['ID']).trim() : '',
        sortOrder: parseSortOrderValue_(s['排序']),
      })
    ),
    transactions,
    benchmarks: readSheetObjects_(ss.getSheetByName(SHEET_NAMES.BENCHMARKS)),
    cashflows,
    journals: sortJournalsDesc_(readSheetObjects_(ss.getSheetByName(SHEET_NAMES.JOURNALS))),
    pledges,
    maCache: readMaCacheMap_(ss),
    maRules: readMaRulesList_(ss),
    stockLookup: sectorBundle.stockLookup,
    sectors: sectorBundle.sectors,
    meta: {
      usdTwd: usdTwdRounded,
      usdTwdRate: usdTwdRounded,
      usdTwdUpdatedAt,
      quoteDate,
      lastSyncAt,
      lastUpdateSummary: lastSummary,
    },
  };

  setCachedDashboardData_(payload);
  return payload;
}

function inferMajorFromSubTag_(subTag, fallbackMajor) {
  const s = String(subTag || '').trim();
  if (
    s.indexOf('電子上游-') === 0 ||
    s.indexOf('半導體-') === 0 ||
    s.indexOf('印刷電路板-') === 0 ||
    s.indexOf('被動元件-') === 0
  ) return '電子上游';
  if (
    s.indexOf('電子中游-') === 0 ||
    s.indexOf('連接器-') === 0 ||
    s.indexOf('能源元件-') === 0 ||
    s.indexOf('自動化-') === 0 ||
    s.indexOf('電動車') === 0
  ) return '電子中游';
  if (
    s.indexOf('電子下游-') === 0 ||
    s.indexOf('電腦週邊-') === 0 ||
    s.indexOf('電腦及週邊設備-') === 0 ||
    s.indexOf('人工智慧-') === 0 ||
    s.indexOf('雲端運算-') === 0 ||
    s.indexOf('資通訊安全-') === 0 ||
    s.indexOf('大數據-') === 0 ||
    s.indexOf('區塊鏈-') === 0 ||
    s.indexOf('金融科技-') === 0 ||
    s.indexOf('體驗科技-') === 0 ||
    s.indexOf('運動科技-') === 0 ||
    s.indexOf('軟體服務-') === 0 ||
    s.indexOf('電子商務-') === 0
  ) return '電子下游';
  if (
    s.indexOf('網通-') === 0 ||
    s.indexOf('光電-') === 0 ||
    s.indexOf('綠能-') === 0 ||
    s.indexOf('通信網路-') === 0 ||
    s.indexOf('平面顯示器-') === 0 ||
    s.indexOf('觸控面板-') === 0 ||
    s.indexOf('LED') === 0 ||
    s.indexOf('太陽能') === 0 ||
    s.indexOf('太空衛星科技-') === 0
  ) return '網通光電';
  if (s.indexOf('金融-') === 0) return '金融';
  if (s.indexOf('ETF-') === 0) return 'ETF';
  if (
    s.indexOf('航運-') === 0 ||
    s.indexOf('交通運輸及航運-') === 0 ||
    s.indexOf('電機') === 0 ||
    s.indexOf('生技') === 0 ||
    s.indexOf('製藥-') === 0 ||
    s.indexOf('醫療器材-') === 0 ||
    s.indexOf('再生醫療-') === 0 ||
    s.indexOf('食品') === 0 ||
    s.indexOf('鋼鐵-') === 0 ||
    s.indexOf('水泥-') === 0 ||
    s.indexOf('石化及塑橡膠-') === 0 ||
    s.indexOf('紡織-') === 0 ||
    s.indexOf('造紙-') === 0 ||
    s.indexOf('汽車-') === 0 ||
    s.indexOf('建材營造-') === 0 ||
    s.indexOf('貿易百貨-') === 0 ||
    s.indexOf('油電燃氣-') === 0 ||
    s.indexOf('文化創意') === 0 ||
    s.indexOf('休閒娛樂-') === 0 ||
    s.indexOf('智慧電網-') === 0 ||
    s.indexOf('汽電共生-') === 0 ||
    s.indexOf('風力發電-') === 0 ||
    s.indexOf('其他-') === 0
  ) return '傳產';
  return fallbackMajor || '未分類';
}

/**
 * 類股雷達後端聚合（僅台股，嚴格依細項分類逗號拆解多標籤後分組聚合）
 * 統一重用 buildStockLookupAndCompactSectors_，僅回傳精簡欄位 {c, n, p, d1, d5, d20}，不傳送 21 日歷史字串
 */
function getAggregatedSectorsData_() {
  const cached = getCachedDashboardData_();
  if (cached && cached.sectors) {
    return cached.sectors;
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAMES.SECTORS);
  if (!sheet) throw new Error(`找不到分頁 ${SHEET_NAMES.SECTORS}`);

  return buildStockLookupAndCompactSectors_(sheet).sectors;
}

function createReturnAccumulator_() {
  return { sum1d: 0, cnt1d: 0, sum5d: 0, cnt5d: 0, sum20d: 0, cnt20d: 0, upCount: 0, downCount: 0, flatCount: 0 };
}

function accumulateReturns_(acc, chg1d, chg5d, chg20d) {
  if (chg1d !== null) {
    acc.sum1d += chg1d;
    acc.cnt1d++;
    if (chg1d > 0) acc.upCount++;
    else if (chg1d < 0) acc.downCount++;
    else acc.flatCount++;
  }
  if (chg5d !== null) { acc.sum5d += chg5d; acc.cnt5d++; }
  if (chg20d !== null) { acc.sum20d += chg20d; acc.cnt20d++; }
}

function finalizeReturnAccumulator_(acc) {
  return {
    avgChangePct: acc.cnt1d > 0 ? roundTo_(acc.sum1d / acc.cnt1d, 2) : 0,
    avgChange5d: acc.cnt5d > 0 ? roundTo_(acc.sum5d / acc.cnt5d, 2) : null,
    avgChange20d: acc.cnt20d > 0 ? roundTo_(acc.sum20d / acc.cnt20d, 2) : null,
    upCount: acc.upCount,
    downCount: acc.downCount,
    flatCount: acc.flatCount,
  };
}

/**
 * HTTP POST 入口（前端需用 Content-Type: text/plain;charset=utf-8 送出 JSON）
 * 支援通用 CRUD（create/update/delete/batchUpsert）與原子操作：
 * - operation: "sellHolding"       賣出平倉並寫入 6_交易紀錄、累加累計已實現損益
 * - operation: "deleteTransaction" 刪除 6_交易紀錄（revertPnL: true 時同步扣回已實現損益）
 * - operation: "saveBenchmark"     新增/更新 7_比較基準設定 並立即執行 Yahoo Finance 歷史回補
 * - operation: "deleteBenchmark"   刪除 7_比較基準設定 指定基準
 * - operation: "saveCashflow"      新增/更新 8_資金收支流水
 * - operation: "deleteCashflow"    刪除 8_資金收支流水
 * - operation: "saveJournal"       新增/更新 9_心得覆盤紀錄
 * - operation: "deleteJournal"     刪除 9_心得覆盤紀錄
 * - operation: "savePledge"        新增/更新 10_質押借款紀錄（含擔保品股數上限檢核）
 * - operation: "deletePledge"      刪除 10_質押借款紀錄
 * - operation: "reconcileFund"     對帳操作（applyToRealized 計入已實現損益 / skip 略過差異）
 * - operation: "saveNavSnapshot"   補登/更新 3_每日淨值紀錄 歷史快照
 * - operation: "deleteNavSnapshot" 刪除 3_每日淨值紀錄 指定日期快照
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return createJsonOutput_({ ok: false, error: '系統忙碌中，請稍後重試。' });
  }

  try {
    const body = parsePostBody_(e);
    const operation = String(body.operation || body.action || '').trim();
    const opLower = operation.toLowerCase();
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    let result;
    let shouldAutoResetSkip = false;
    let skipResetBrokers = null;

    if (opLower === 'rundailyupdate') {
      const summary = updateDailyPricesAndNAV({
        skipLock: true,
        skipMA: body.skipMA !== false,
        skipSectors: body.skipSectors !== false,
        force: true,
      });
      const freshData = getDashboardData_({ bypassCache: true });
      return createJsonOutput_({
        ok: summary.ok,
        operation,
        action: 'runDailyUpdate',
        timestamp: getNowDateTimeString_(),
        quoteDate: summary.quoteDate || (freshData && freshData.meta && freshData.meta.quoteDate) || '',
        lastSyncAt: summary.lastSyncAt || (freshData && freshData.meta && freshData.meta.lastSyncAt) || '',
        updatedCount: summary.updatedCount,
        totalHoldings: summary.totalHoldings,
        failedSymbols: summary.failedSymbols || [],
        summary,
        data: freshData,
        error: summary.error,
      });
    }

    if (opLower === 'syncportfoliofast' || opLower === 'syncnow' || opLower === 'refreshprices') {
      const summary = syncPortfolioFast_({ skipLock: true });
      const freshData = getDashboardData_({ bypassCache: true });
      return createJsonOutput_({
        ok: summary.ok,
        operation,
        action: operation || 'syncPortfolioFast',
        timestamp: getNowDateTimeString_(),
        quoteDate: summary.quoteDate || (freshData && freshData.meta && freshData.meta.quoteDate) || '',
        lastSyncAt: summary.lastSyncAt || (freshData && freshData.meta && freshData.meta.lastSyncAt) || '',
        updatedCount: summary.updatedCount,
        totalHoldings: summary.totalHoldings,
        failedSymbols: summary.failedSymbols || [],
        summary,
        data: freshData,
        error: summary.error,
      });
    }

    if (opLower === 'importsectors') {
      const res = importAllTaiwanStocks({ skipLock: true });
      const sectors = res.ok ? getAggregatedSectorsData_() : null;
      return createJsonOutput_({
        ok: res.ok,
        operation,
        action: 'importSectors',
        timestamp: getNowDateTimeString_(),
        result: res,
        sectors,
        error: res.error,
      });
    }

    if (opLower === 'sellholding') {
      result = handleSellHolding_(ss, body);
      shouldAutoResetSkip = true;
      if (result && result.broker) skipResetBrokers = [result.broker];
    } else if (opLower === 'recorddividend') {
      result = handleRecordDividend_(ss, body);
      shouldAutoResetSkip = true;
      if (result && result.broker) skipResetBrokers = [result.broker];
    } else if (opLower === 'batchimporttrades') {
      result = handleBatchImportTrades_(ss, body);
      shouldAutoResetSkip = true;
      if (result && result.broker) skipResetBrokers = [result.broker];
    } else if (opLower === 'deletetransaction') {
      result = handleDeleteTransaction_(ss, body);
      shouldAutoResetSkip = true;
      if (result && result.broker) skipResetBrokers = [result.broker];
    } else if (opLower === 'savebenchmark') {
      result = handleSaveBenchmark_(ss, body);
    } else if (opLower === 'deletebenchmark') {
      result = handleDeleteBenchmark_(ss, body);
    } else if (opLower === 'savecashflow') {
      result = handleSaveCashflow_(ss, body);
      shouldAutoResetSkip = true;
      const cfAcc = (result && result.record && result.record['帳戶名稱']) || (body.data && body.data['帳戶名稱']);
      if (cfAcc) skipResetBrokers = [String(cfAcc).trim()];
    } else if (opLower === 'deletecashflow') {
      result = handleDeleteCashflow_(ss, body);
      shouldAutoResetSkip = true;
    } else if (opLower === 'savejournal') {
      result = handleSaveJournal_(ss, body);
    } else if (opLower === 'deletejournal') {
      result = handleDeleteJournal_(ss, body);
    } else if (opLower === 'savepledge') {
      result = handleSavePledge_(ss, body);
      shouldAutoResetSkip = true;
      const pBroker = (result && result.record && result.record['券商']) || (body.data && body.data['券商']);
      if (pBroker) skipResetBrokers = [String(pBroker).trim()];
    } else if (opLower === 'deletepledge') {
      result = handleDeletePledge_(ss, body);
      shouldAutoResetSkip = true;
    } else if (opLower === 'reconcilefund') {
      result = handleReconcileFund_(ss, body);
    } else if (opLower === 'savenavsnapshot') {
      result = handleSaveNavSnapshot_(ss, body);
    } else if (opLower === 'deletenavsnapshot') {
      result = handleDeleteNavSnapshot_(ss, body);
    } else if (opLower === 'savesortorder') {
      result = handleSaveSortOrder_(ss, body);
    } else if (opLower === 'refreshmovingaverages') {
      result = updateAllMovingAverages({
        symbols: Array.isArray(body.symbols) ? body.symbols : [],
        skipLock: true,
        maxRuntimeMs: 240000,
      });
    } else if (opLower === 'savemarule') {
      result = handleSaveMaRule_(ss, body);
    } else if (opLower === 'deletemarule') {
      result = handleDeleteMaRule_(ss, body);
    } else {
      const sheetName = SHEET_ALIAS_MAP[String(body.sheet || '').trim()];
      const editableSheets = [
        SHEET_NAMES.HOLDINGS,
        SHEET_NAMES.FUNDS,
        SHEET_NAMES.STRATEGIES,
        SHEET_NAMES.SECTORS,
        SHEET_NAMES.TRANSACTIONS,
        SHEET_NAMES.BENCHMARKS,
        SHEET_NAMES.CASHFLOWS,
        SHEET_NAMES.JOURNALS,
        SHEET_NAMES.PLEDGES,
      ];

      if (!sheetName || editableSheets.indexOf(sheetName) === -1) {
        throw new Error(`不支援或禁止寫入的分頁: ${body.sheet}`);
      }

      const sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
      if (sheet.getLastRow() === 0) {
        ensureSheetColumnsSafely_(sheet, HEADERS[sheetName]);
      }

      if (opLower === 'create' || opLower === 'add') {
        if (sheetName === SHEET_NAMES.HOLDINGS) {
          result = handleCreateHoldingWithFunding_(ss, sheet, body);
        } else if (sheetName === SHEET_NAMES.CASHFLOWS) {
          ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.CASHFLOWS]);
          const cfData = Object.assign({}, body.data || {});
          if (!cfData['幣別']) {
            const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
            const fundRows = fundsSheet ? readSheetObjects_(fundsSheet) : [];
            cfData['幣別'] = getBrokerCurrency_(fundRows, cfData['帳戶名稱']);
          }
          result = handleCreateRow_(sheet, sheetName, cfData);
        } else {
          result = handleCreateRow_(sheet, sheetName, body.data || {});
        }
      } else if (opLower === 'update' || opLower === 'edit') {
        result = handleUpdateRow_(sheet, sheetName, body);
      } else if (opLower === 'delete' || opLower === 'remove') {
        result = handleDeleteRow_(sheet, sheetName, body);
      } else if (opLower === 'batchupsert') {
        result = handleBatchUpsertRows_(sheet, sheetName, body.rows || body.data || []);
      } else {
        throw new Error(`不支援的 operation: ${operation}`);
      }

      if (
        sheetName === SHEET_NAMES.HOLDINGS ||
        sheetName === SHEET_NAMES.TRANSACTIONS ||
        sheetName === SHEET_NAMES.CASHFLOWS ||
        sheetName === SHEET_NAMES.PLEDGES
      ) {
        shouldAutoResetSkip = true;
        const bName = (result && result.record && (result.record['券商'] || result.record['帳戶名稱']))
          || (body.data && (body.data['券商'] || body.data['帳戶名稱']));
        if (bName) skipResetBrokers = [String(bName).trim()];
      } else if (sheetName === SHEET_NAMES.FUNDS && !(body.data && isTruthyFlag_(body.data['略過狀態']))) {
        shouldAutoResetSkip = true;
        const bName = (result && result.record && result.record['券商']) || (body.data && body.data['券商']) || body.id;
        if (bName) skipResetBrokers = [String(bName).trim()];
      }
    }

    if (shouldAutoResetSkip) {
      autoResetSkippedFundsIfDiffChanged_(ss, skipResetBrokers);
    }

    SpreadsheetApp.flush();
    clearDashboardCache_();
    return createJsonOutput_({
      ok: true,
      operation,
      timestamp: getNowDateTimeString_(),
      result,
    });
  } catch (err) {
    return createJsonOutput_({
      ok: false,
      error: err.message,
      timestamp: getNowDateTimeString_(),
    });
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * 賣出平倉原子操作（嚴格遵守雙重分錄恆等式，絕不修改 2_資金與槓桿 三個初始欄位）：
 * 1. 扣除 1_持股明細 股數與等比例實付總成本（全賣則刪除該列）
 * 2. 計算淨回收現金異動、移出自有成本與已實現損益（現金異動金額 === 已實現損益 - 持倉自有成本異動）
 * 3. 新增一筆紀錄到 6_交易紀錄（不改寫 2_資金與槓桿 的初始已實現與初始現金）
 */
function handleSellHolding_(ss, body) {
  const holdingsSheet = ss.getSheetByName(SHEET_NAMES.HOLDINGS);
  const txSheet = ss.getSheetByName(SHEET_NAMES.TRANSACTIONS);
  const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
  if (!holdingsSheet || !txSheet || !fundsSheet) {
    throw new Error('缺少必要工作表，請先執行 setupSheets()');
  }

  ensureSheetColumnsSafely_(holdingsSheet, HEADERS[SHEET_NAMES.HOLDINGS]);
  ensureSheetColumnsSafely_(txSheet, HEADERS[SHEET_NAMES.TRANSACTIONS]);

  const targetRowIndex = resolveTargetRowIndex_(holdingsSheet, SHEET_NAMES.HOLDINGS, body);
  if (!targetRowIndex) throw new Error('找不到要賣出的持股紀錄');

  const holdingRows = readSheetObjects_(holdingsSheet);
  const h = holdingRows.find((r) => r._rowIndex === targetRowIndex);
  if (!h) throw new Error('找不到目標持股列');

  const sellShares = parseNumber_(body.sellShares);
  const sellPrice = parseNumber_(body.sellPrice);
  const sellDate = formatDateYMD_(body.date) || getTodayString_();
  const note = String(body.note || '').trim();

  const currentShares = Math.abs(parseNumber_(h['股數']) || 0);
  const costAvg = parseNumber_(h['成本均價']) || 0;
  if (!isValidPositiveNumber_(sellShares) || sellShares > currentShares + 1e-6) {
    throw new Error(`賣出股數 (${sellShares}) 不可小於 0 或大於目前持有股數 (${currentShares})`);
  }
  if (!isValidPositiveNumber_(sellPrice)) {
    throw new Error('賣出成交價必須大於 0');
  }

  const isUS = isUSMarket_(h['市場']);
  const fundsRows = readSheetObjects_(fundsSheet);
  const brokerCcy = getBrokerCurrency_(fundsRows, h['券商']);
  const isUsdAcc = brokerCcy === 'USD';
  const isTwdSubBroker = !isUsdAcc && isUS;
  const usdTwd = (isUS || isUsdAcc) ? getUsdTwdRate_(fundsSheet, []) : 1;
  const rawSellFx = parseNumber_(body.tradeFxRate !== undefined && body.tradeFxRate !== '' ? body.tradeFxRate : body.fxRate);
  const holdingFx = parseNumber_(h['成交匯率']);
  const tradeFxRate = isTwdSubBroker
    ? ((rawSellFx !== null && rawSellFx > 0) ? roundTo_(rawSellFx, 4) : ((holdingFx !== null && holdingFx > 0) ? roundTo_(holdingFx, 4) : usdTwd))
    : 1;
  const relFx = isUsdAcc
    ? (isUS ? 1 : (usdTwd > 0 ? 1 / usdTwd : 1))
    : (isUS ? tradeFxRate : 1);
  const feeCcy = body.feeCurrency ? normalizeCurrency_(body.feeCurrency) : (isTwdSubBroker ? 'USD' : brokerCcy);
  const feeRelFx = feeCcy === brokerCcy
    ? 1
    : (feeCcy === 'USD' ? (isTwdSubBroker ? tradeFxRate : usdTwd) : (usdTwd > 0 ? 1 / usdTwd : 1));
  const tradeType = String(h['交易類型'] || '現股').trim();
  const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
  const dir = String(h['方向'] || '做多/買方').trim();
  const isShort = tradeType === '融券' || (isDeriv && (dir.indexOf('空') !== -1 || dir.indexOf('賣') !== -1));
  const multiplier = isDeriv ? (parseNumber_(h['合約乘數']) || 1) : 1;

  const hasExplicitSellFee = body.sellFee !== undefined || body.fee !== undefined;
  const hasExplicitSellTax = body.sellTax !== undefined || body.tax !== undefined;
  let rawSellFeeInFeeCcy = 0;
  let rawSellTaxInFeeCcy = 0;
  let sellFee = 0;
  let sellTax = 0;
  let parsedTaxRate = 0;
  if (hasExplicitSellFee || hasExplicitSellTax) {
    rawSellFeeInFeeCcy = Math.max(0, parseNumber_(body.sellFee !== undefined ? body.sellFee : body.fee) || 0);
    rawSellTaxInFeeCcy = Math.max(0, parseNumber_(body.sellTax !== undefined ? body.sellTax : body.tax) || 0);
    sellFee = Math.max(0, roundByCurrency_(rawSellFeeInFeeCcy * feeRelFx, brokerCcy));
    sellTax = Math.max(0, roundByCurrency_(rawSellTaxInFeeCcy * feeRelFx, brokerCcy));
    parsedTaxRate = (body.taxRate !== undefined && body.taxRate !== null && body.taxRate !== '')
      ? Math.max(0, parseNumber_(body.taxRate) || 0)
      : getDefaultTaxRate_(h['代號'], tradeType, h['市場']);
  } else {
    // 相容舊版單一 feeAndTax 呼叫
    rawSellFeeInFeeCcy = Math.max(0, parseNumber_(body.feeAndTax) || 0);
    const legacyFeeAndTax = Math.max(0, roundByCurrency_(rawSellFeeInFeeCcy * feeRelFx, brokerCcy));
    sellFee = legacyFeeAndTax;
    sellTax = 0;
    parsedTaxRate = (body.taxRate !== undefined && body.taxRate !== null && body.taxRate !== '')
      ? Math.max(0, parseNumber_(body.taxRate) || 0)
      : 0;
  }
  const totalFeeAndTax = roundByCurrency_(sellFee + sellTax, brokerCcy);

  const origOwnCost = getHoldingOwnCostInCcy_(h, brokerCcy, usdTwd);
  const origBuyFee = getHoldingBuyFeeInCcy_(h, brokerCcy);
  const origDividend = getHoldingDividend_(h);
  const remainingShares = roundTo_(currentShares - sellShares, 6);
  const isFullClose = remainingShares <= 1e-6;
  const sellRatio = currentShares > 0 ? sellShares / currentShares : 1;
  const removedCost = isFullClose ? origOwnCost : roundByCurrency_(origOwnCost * sellRatio, brokerCcy);
  const removedBuyFee = isFullClose ? origBuyFee : roundByCurrency_(origBuyFee * sellRatio, brokerCcy);
  const proratedDividend = isFullClose ? origDividend : roundTo_(origDividend * sellRatio, 2);

  let netProceeds = 0;
  let realizedPnL = 0;
  if (isDeriv || tradeType === '融券') {
    const grossPnL = isShort
      ? (costAvg - sellPrice) * sellShares * multiplier * relFx
      : (sellPrice - costAvg) * sellShares * multiplier * relFx;
    realizedPnL = roundByCurrency_(grossPnL - sellFee - sellTax - removedBuyFee, brokerCcy);
    netProceeds = roundByCurrency_(removedCost + realizedPnL, brokerCcy);
  } else if (tradeType === '融資') {
    const marginRatio = parseNumber_(h['融資成數%']) !== null ? parseNumber_(h['融資成數%']) : 60;
    const defaultRepaid = roundByCurrency_(costAvg * sellShares * relFx * (marginRatio / 100), brokerCcy);
    const repaidMarginLoan = (body.repaidMarginLoan !== undefined && body.repaidMarginLoan !== null && body.repaidMarginLoan !== '')
      ? Math.max(0, roundByCurrency_(parseNumber_(body.repaidMarginLoan) || 0, brokerCcy))
      : defaultRepaid;
    const marginInterest = Math.max(0, roundByCurrency_(parseNumber_(body.marginInterest) || 0, brokerCcy));
    netProceeds = roundByCurrency_(sellPrice * sellShares * relFx - sellFee - sellTax - repaidMarginLoan - marginInterest, brokerCcy);
    realizedPnL = roundByCurrency_(netProceeds - removedCost, brokerCcy);
  } else if (isTwdSubBroker && feeCcy === 'USD') {
    const netUsd = sellPrice * sellShares - rawSellFeeInFeeCcy - rawSellTaxInFeeCcy;
    netProceeds = Math.round(netUsd * tradeFxRate);
    realizedPnL = Math.round(netProceeds - removedCost);
  } else {
    netProceeds = roundByCurrency_(sellPrice * sellShares * relFx - sellFee - sellTax, brokerCcy);
    realizedPnL = roundByCurrency_(netProceeds - removedCost, brokerCcy);
  }

  // 1. 更新或刪除 1_持股明細（同步扣減實付總成本、買進手續費、占用保證金與質押股數）
  if (isFullClose) {
    holdingsSheet.deleteRow(targetRowIndex);
  } else {
    const patch = {
      股數: remainingShares,
      實付總成本: Math.max(0, roundByCurrency_(origOwnCost - removedCost, brokerCcy)),
      買進手續費: Math.max(0, roundByCurrency_(origBuyFee - removedBuyFee, brokerCcy)),
      累計除權息金額: Math.max(0, roundTo_(origDividend - proratedDividend, 2)),
      更新時間: getNowDateTimeString_(),
    };
    const oldOccMargin = parseNumber_(h['占用保證金']) || 0;
    if (isDeriv && oldOccMargin > 0 && currentShares > 0) {
      patch['占用保證金'] = roundByCurrency_(oldOccMargin * (remainingShares / currentShares), brokerCcy);
    }
    const oldPledgedShares = parseNumber_(h['質押股數']) || 0;
    if (tradeType === '現股' && oldPledgedShares > 0) {
      const nextPledged = Math.min(oldPledgedShares, remainingShares);
      patch['質押股數'] = nextPledged;
      patch['是否質押'] = nextPledged > 0;
    }
    updateRowByObject_(holdingsSheet, targetRowIndex, patch);
  }

  // 2. 寫入 6_交易紀錄（滿足原幣 現金異動金額 === 已實現損益 - 持倉自有成本異動）
  const txId = 'T-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
  const txRecord = {
    ID: txId,
    日期: sellDate,
    券商: h['券商'],
    市場: isUS ? 'US' : 'TW',
    代號: h['代號'],
    名稱: h['名稱'],
    買賣別: isShort ? '平倉/回補' : '賣出',
    交易類型: tradeType,
    股數: sellShares,
    成交價: sellPrice,
    手續費與稅: totalFeeAndTax,
    手續費: sellFee,
    交易稅: sellTax,
    '交易稅率%': parsedTaxRate,
    已實現損益: realizedPnL,
    現金異動金額: netProceeds,
    持倉自有成本異動: roundByCurrency_(-removedCost, brokerCcy),
    幣別: brokerCcy,
    成交匯率: isTwdSubBroker ? tradeFxRate : '',
    策略: h['採用策略'] || '',
    備註: note || (isUsdAcc ? 'USD 原幣結算' : (isTwdSubBroker ? `台幣複委託結匯 ${tradeFxRate}` : (isUS ? `匯率 ${usdTwd}` : ''))),
  };
  handleCreateRow_(txSheet, SHEET_NAMES.TRANSACTIONS, txRecord);

  return {
    txId,
    broker: String(h['券商'] || '').trim(),
    currency: brokerCcy,
    remainingShares: isFullClose ? 0 : remainingShares,
    realizedPnLTwd: realizedPnL,
    netProceedsTwd: netProceeds,
    removedCostTwd: removedCost,
    sellFeeTwd: sellFee,
    sellTaxTwd: sellTax,
    taxRate: parsedTaxRate,
    tradeFxRate: isTwdSubBroker ? tradeFxRate : 1,
    proratedDividend,
  };
}

/**
 * 記錄單筆持股的除權息（現金股利淨額＋除權配股股數），嚴格維持 實付總成本 與三個固定初始值不動
 */
function handleRecordDividend_(ss, body) {
  const holdingsSheet = ss.getSheetByName(SHEET_NAMES.HOLDINGS);
  const cashflowSheet = ss.getSheetByName(SHEET_NAMES.CASHFLOWS) || ss.insertSheet(SHEET_NAMES.CASHFLOWS);
  const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
  if (!holdingsSheet || !fundsSheet) {
    throw new Error('缺少必要工作表，請先執行 setupSheets()');
  }

  ensureSheetColumnsSafely_(holdingsSheet, HEADERS[SHEET_NAMES.HOLDINGS]);
  ensureSheetColumnsSafely_(cashflowSheet, HEADERS[SHEET_NAMES.CASHFLOWS]);

  const targetRowIndex = resolveTargetRowIndex_(holdingsSheet, SHEET_NAMES.HOLDINGS, body);
  if (!targetRowIndex) throw new Error('找不到要記錄除權息的持股紀錄');

  const holdingRows = readSheetObjects_(holdingsSheet);
  const h = holdingRows.find((r) => r._rowIndex === targetRowIndex);
  if (!h) throw new Error('找不到目標持股列');

  const exDate = formatDateYMD_(body.exDate || body.date) || getTodayString_();
  const cashDividendNet = Math.max(0, roundTo_(parseNumber_(body.cashDividendNet) || 0, 2));
  const stockDividendShares = Math.max(0, roundTo_(parseNumber_(body.stockDividendShares) || 0, 6));
  const syncToCashFlow = isTruthyFlag_(body.syncToCashFlow);
  const note = String(body.note || '').trim();

  if (cashDividendNet <= 0 && stockDividendShares <= 0) {
    throw new Error('請填入大於 0 的實領現金股利金額或除權配股股數');
  }

  const broker = String(h['券商'] || '').trim();
  const fundsRows = readSheetObjects_(fundsSheet);
  const brokerCcy = getBrokerCurrency_(fundsRows, broker);
  const isUS = isUSMarket_(h['市場']);
  const origShares = Math.abs(parseNumber_(h['股數']) || 0);
  const origCostAvg = parseNumber_(h['成本均價']) || 0;
  const origDiv = getHoldingDividend_(h);
  const newDividendTotal = roundTo_(origDiv + cashDividendNet, 2);

  // 嚴格不更動 實付總成本（避免日後賣出重複計入獲利或破壞對帳）
  const patch = {
    累計除權息金額: newDividendTotal,
    更新時間: getNowDateTimeString_(),
  };

  let newShares = origShares;
  if (stockDividendShares > 0) {
    newShares = roundTo_(origShares + stockDividendShares, 6);
    patch['股數'] = newShares;
    if (newShares > 0 && origShares > 0 && origCostAvg > 0) {
      patch['成本均價'] = roundTo_((origShares * origCostAvg) / newShares, 4);
    }
  }
  updateRowByObject_(holdingsSheet, targetRowIndex, patch);

  let cashflowId = '';
  let usedFxRate = '';
  if (syncToCashFlow && cashDividendNet > 0) {
    let cashAmt = 0;
    if (brokerCcy === 'USD') {
      // USD 帳戶直接以美元原幣寫入 8_資金收支流水（絕不乘匯率）
      cashAmt = roundTo_(cashDividendNet, 2);
    } else if (isUS) {
      const usdTwd = getUsdTwdRate_(fundsSheet, []);
      const rawDivFx = parseNumber_(body.fxRate !== undefined && body.fxRate !== '' ? body.fxRate : body.tradeFxRate);
      const divFxRate = (rawDivFx !== null && rawDivFx > 0) ? roundTo_(rawDivFx, 4) : usdTwd;
      usedFxRate = divFxRate;
      cashAmt = Math.round(cashDividendNet * divFxRate);
    } else {
      cashAmt = Math.round(cashDividendNet);
    }
    cashflowId = 'CF-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    handleCreateRow_(cashflowSheet, SHEET_NAMES.CASHFLOWS, {
      ID: cashflowId,
      日期: exDate,
      帳戶名稱: broker,
      收支別: '收入',
      類別圖示: '💰 股息入帳',
      金額: cashAmt,
      幣別: brokerCcy,
      成交匯率: usedFxRate,
      備註: note || (usedFxRate ? `${h['代號']} ${h['名稱']} 除權息入帳（US$${cashDividendNet} × ${usedFxRate}）` : `${h['代號']} ${h['名稱']} 除權息入帳`),
    });
  }

  return {
    holdingId: h['ID'],
    broker,
    currency: brokerCcy,
    cashDividendNet,
    stockDividendShares,
    newDividendTotal,
    newShares,
    tradeFxRate: usedFxRate || 1,
    cashflowId,
  };
}

/**
 * 刪除交易紀錄（不改動 2_資金與槓桿 三個初始欄位；刪除列後對帳與累計已實現自動重算）
 */
function handleDeleteTransaction_(ss, body) {
  const txSheet = ss.getSheetByName(SHEET_NAMES.TRANSACTIONS);
  if (!txSheet) throw new Error('找不到 6_交易紀錄');

  const targetRowIndex = resolveTargetRowIndex_(txSheet, SHEET_NAMES.TRANSACTIONS, body);
  if (!targetRowIndex) throw new Error('找不到要刪除的交易紀錄');

  const rows = readSheetObjects_(txSheet);
  const target = rows.find((r) => r._rowIndex === targetRowIndex);
  if (!target) throw new Error('找不到目標交易列');

  const pnl = parseNumber_(target['已實現損益']) || 0;
  const broker = String(target['券商'] || '').trim();

  txSheet.deleteRow(targetRowIndex);

  return {
    deletedId: target['ID'],
    broker,
    revertedPnL: pnl,
  };
}

/**
 * 新增或更新 7_比較基準設定 並立即執行 Yahoo Finance 歷史回補
 */
function handleSaveBenchmark_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.BENCHMARKS) || ss.insertSheet(SHEET_NAMES.BENCHMARKS);
  ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.BENCHMARKS]);

  const data = body.data || {};
  const symbol = String(data['代號'] || '').trim();
  if (!symbol) throw new Error('基準代號不可為空');

  const rows = readSheetObjects_(sheet);
  const existing = rows.find((r) => String(r['代號'] || '').trim().toUpperCase() === symbol.toUpperCase());

  if (existing) {
    updateRowByObject_(sheet, existing._rowIndex, {
      顯示名稱: data['顯示名稱'] || existing['顯示名稱'] || symbol,
      市場別: isUSMarket_(data['市場別']) ? 'US' : 'TW',
    });
  } else {
    handleCreateRow_(sheet, SHEET_NAMES.BENCHMARKS, {
      代號: symbol,
      顯示名稱: data['顯示名稱'] || symbol,
      市場別: isUSMarket_(data['市場別']) ? 'US' : 'TW',
    });
  }

  const backfill = backfillBenchmarkHistory();
  return { symbol, backfill };
}

function handleDeleteBenchmark_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.BENCHMARKS);
  if (!sheet) throw new Error(`找不到分頁 ${SHEET_NAMES.BENCHMARKS}`);
  return handleDeleteRow_(sheet, SHEET_NAMES.BENCHMARKS, body);
}

/**
 * 8_資金收支流水：新增或更新一筆收支
 */
function handleSaveCashflow_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.CASHFLOWS) || ss.insertSheet(SHEET_NAMES.CASHFLOWS);
  ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.CASHFLOWS]);
  const data = body.data || {};
  const id = String(body.id || data['ID'] || '').trim();
  if (id || body.rowIndex) {
    return handleUpdateRow_(sheet, SHEET_NAMES.CASHFLOWS, Object.assign({}, body, { id }));
  }
  return handleCreateRow_(sheet, SHEET_NAMES.CASHFLOWS, data);
}

function handleDeleteCashflow_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.CASHFLOWS);
  if (!sheet) throw new Error(`找不到分頁 ${SHEET_NAMES.CASHFLOWS}`);
  return handleDeleteRow_(sheet, SHEET_NAMES.CASHFLOWS, body);
}

/**
 * 9_心得覆盤紀錄：新增或更新一筆覆盤筆記
 */
function handleSaveJournal_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.JOURNALS) || ss.insertSheet(SHEET_NAMES.JOURNALS);
  ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.JOURNALS]);
  const data = body.data || {};
  const id = String(body.id || data['ID'] || '').trim();
  if (id || body.rowIndex) {
    return handleUpdateRow_(sheet, SHEET_NAMES.JOURNALS, Object.assign({}, body, { id }));
  }
  return handleCreateRow_(sheet, SHEET_NAMES.JOURNALS, data);
}

function handleDeleteJournal_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.JOURNALS);
  if (!sheet) throw new Error(`找不到分頁 ${SHEET_NAMES.JOURNALS}`);
  return handleDeleteRow_(sheet, SHEET_NAMES.JOURNALS, body);
}

/**
 * 10_質押借款紀錄：新增或更新一筆質押借款（驗證擔保品合計質押股數上限）
 */
function handleSavePledge_(ss, body) {
  const pledgeSheet = ss.getSheetByName(SHEET_NAMES.PLEDGES) || ss.insertSheet(SHEET_NAMES.PLEDGES);
  ensureSheetColumnsSafely_(pledgeSheet, HEADERS[SHEET_NAMES.PLEDGES]);

  const holdingsSheet = ss.getSheetByName(SHEET_NAMES.HOLDINGS);
  const holdings = holdingsSheet ? readSheetObjects_(holdingsSheet) : [];
  const data = Object.assign({}, body.data || {});
  const id = String(body.id || data['ID'] || '').trim();
  const broker = String(data['券商'] || '').trim();
  if (!broker) throw new Error('質押借款必須指定券商帳戶');

  const loanAmount = parseNumber_(data['質押借款金額']) || 0;
  if (loanAmount <= 0) throw new Error('質押借款金額必須大於 0');

  let collaterals = data['擔保品明細JSON'];
  if (typeof collaterals === 'string') {
    collaterals = safeJsonParse_(collaterals, []);
  }
  if (!Array.isArray(collaterals) || collaterals.length === 0) {
    throw new Error('請至少選擇一檔已勾選質押的現股作為擔保品');
  }

  // 驗證各擔保品分配股數總和不超過持股質押股數
  const allPledges = readSheetObjects_(pledgeSheet);
  const brokerHoldings = holdings.filter((h) => String(h['券商'] || '').trim() === broker);
  const holdingPledgedCap = {};
  brokerHoldings.forEach((h) => {
    if (String(h['交易類型'] || '現股').trim() === '現股' && isTruthyFlag_(h['是否質押'])) {
      holdingPledgedCap[h['ID']] = parseNumber_(h['質押股數']) || 0;
    }
  });

  const usedOther = {};
  allPledges.forEach((pl) => {
    if (String(pl['券商'] || '').trim() !== broker) return;
    if (id && String(pl['ID'] || '').trim() === id) return;
    if (body.rowIndex && pl._rowIndex === Number(body.rowIndex)) return;
    const arr = safeJsonParse_(pl['擔保品明細JSON'], []);
    if (!Array.isArray(arr)) return;
    arr.forEach((c) => {
      const hid = String(c.holdingId || '').trim();
      const sh = Math.abs(parseNumber_(c.shares) || 0);
      if (hid) usedOther[hid] = (usedOther[hid] || 0) + sh;
    });
  });

  const cleanCollaterals = [];
  collaterals.forEach((c) => {
    const hid = String(c.holdingId || '').trim();
    const sh = Math.abs(parseNumber_(c.shares) || 0);
    if (!hid || sh <= 0) return;
    const cap = holdingPledgedCap[hid] || 0;
    const remainingCap = cap - (usedOther[hid] || 0);
    if (sh > remainingCap + 1e-6) {
      throw new Error(`擔保品 ${c.code || hid} 本次撥入 ${sh} 股超過可分配質押餘額 (${remainingCap} 股)`);
    }
    cleanCollaterals.push({
      holdingId: hid,
      code: String(c.code || '').trim(),
      name: String(c.name || '').trim(),
      shares: sh,
    });
  });

  if (cleanCollaterals.length === 0) {
    throw new Error('擔保品分配股數不可全部為 0');
  }

  data['擔保品明細JSON'] = JSON.stringify(cleanCollaterals);
  if (id || body.rowIndex) {
    return handleUpdateRow_(pledgeSheet, SHEET_NAMES.PLEDGES, Object.assign({}, body, { id, data }));
  }
  return handleCreateRow_(pledgeSheet, SHEET_NAMES.PLEDGES, data);
}

function handleDeletePledge_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.PLEDGES);
  if (!sheet) throw new Error(`找不到分頁 ${SHEET_NAMES.PLEDGES}`);
  return handleDeleteRow_(sheet, SHEET_NAMES.PLEDGES, body);
}

/**
 * 帳戶對帳操作（嚴禁修改三個固定初始值，所有調整改寫為 6_交易紀錄 可稽核對帳列）：
 * - mode === 'applyToRealized'：寫入 6_交易紀錄「對帳調整」（現金異動 0、已實現損益 = 差異金額），清空略過狀態
 * - mode === 'verifyActualCash'：依使用者填入的實際餘額反推差異；選擇計入已實現則寫入「對帳調整」調整現金與已實現損益，否則轉略過藍燈
 * - mode === 'skip'：設定略過狀態 = TRUE 並記錄「已略過差異金額」
 */
function handleReconcileFund_(ss, body) {
  const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
  const txSheet = ss.getSheetByName(SHEET_NAMES.TRANSACTIONS) || ss.insertSheet(SHEET_NAMES.TRANSACTIONS);
  if (!fundsSheet) throw new Error(`找不到分頁 ${SHEET_NAMES.FUNDS}`);
  ensureSheetColumnsSafely_(fundsSheet, HEADERS[SHEET_NAMES.FUNDS]);
  ensureSheetColumnsSafely_(txSheet, HEADERS[SHEET_NAMES.TRANSACTIONS]);

  const broker = String(body.broker || body.id || '').trim();
  const mode = String(body.mode || '').trim();
  if (!broker) throw new Error('請指定要對帳的帳戶名稱');

  const rows = readSheetObjects_(fundsSheet);
  const hit = rows.find((r) => String(r['券商'] || '').trim() === broker);
  if (!hit) throw new Error(`找不到帳戶：${broker}`);

  const brokerCcy = normalizeCurrency_(hit['幣別']);
  const ccyLabel = brokerCcy === 'USD' ? 'US$' : 'NT$';
  const usdTwd = getUsdTwdRate_(fundsSheet, []);
  const snap = computeBrokerCashDiffForServer_(ss, hit, usdTwd);
  const diff = snap.diff;

  if (mode === 'applyToRealized') {
    if (diff === null) throw new Error('此帳戶尚未填入「初始帳戶剩餘現金」，無法自動計算差異');
    if (diff !== 0) {
      const txId = 'T-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
      handleCreateRow_(txSheet, SHEET_NAMES.TRANSACTIONS, {
        ID: txId,
        日期: getTodayString_(),
        券商: broker,
        市場: brokerCcy === 'USD' ? 'US' : 'TW',
        代號: 'ADJUST',
        名稱: '期初對帳調整',
        買賣別: '對帳調整',
        交易類型: '對帳',
        股數: 0,
        成交價: 0,
        手續費與稅: 0,
        手續費: 0,
        交易稅: 0,
        '交易稅率%': 0,
        已實現損益: diff,
        現金異動金額: 0,
        持倉自有成本異動: 0,
        幣別: brokerCcy,
        策略: '',
        備註: '帳戶差異計入已實現損益（不改期初欄位）',
      });
    }
    updateRowByObject_(fundsSheet, hit._rowIndex, {
      略過狀態: false,
      已略過差異金額: '',
    });
    return { broker, currency: brokerCcy, mode, appliedDiff: diff };
  }

  if (mode === 'verifyActualCash') {
    const actualCash = parseNumber_(body.actualCash);
    if (actualCash === null) throw new Error('請填入有效的實際帳戶餘額');
    const roundedActual = roundByCurrency_(actualCash, brokerCcy);
    const subMode = String(body.subMode || 'applyToRealized').trim();
    const curCash = snap.currentAccountCashNative !== null ? snap.currentAccountCashNative : snap.systemCash;
    const cashDelta = roundByCurrency_(roundedActual - curCash, brokerCcy);
    const realizedDelta = roundByCurrency_(roundedActual - snap.systemCash, brokerCcy);

    if (subMode === 'skip') {
      updateRowByObject_(fundsSheet, hit._rowIndex, {
        略過狀態: true,
        已略過差異金額: realizedDelta,
      });
      return { broker, currency: brokerCcy, mode, subMode, actualCash: roundedActual, skippedDiff: realizedDelta };
    }

    if (cashDelta !== 0 || realizedDelta !== 0) {
      const txId = 'T-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
      handleCreateRow_(txSheet, SHEET_NAMES.TRANSACTIONS, {
        ID: txId,
        日期: getTodayString_(),
        券商: broker,
        市場: brokerCcy === 'USD' ? 'US' : 'TW',
        代號: 'VERIFY',
        名稱: '實際現金核對',
        買賣別: '對帳調整',
        交易類型: '對帳',
        股數: 0,
        成交價: 0,
        手續費與稅: 0,
        手續費: 0,
        交易稅: 0,
        '交易稅率%': 0,
        已實現損益: realizedDelta,
        現金異動金額: cashDelta,
        持倉自有成本異動: 0,
        幣別: brokerCcy,
        策略: '',
        備註: `核對實際餘額 ${ccyLabel} ${roundedActual}（不覆寫初始剩餘現金）`,
      });
    }
    updateRowByObject_(fundsSheet, hit._rowIndex, {
      略過狀態: false,
      已略過差異金額: '',
    });
    return { broker, currency: brokerCcy, mode, subMode: 'applyToRealized', actualCash: roundedActual, cashDelta, realizedDelta };
  }

  if (mode === 'skip') {
    updateRowByObject_(fundsSheet, hit._rowIndex, {
      略過狀態: true,
      已略過差異金額: diff !== null ? diff : '',
    });
    return { broker, mode, skippedDiff: diff };
  }

  throw new Error(`不支援的對帳模式: ${mode}`);
}

/**
 * 3_每日淨值紀錄：手動補登或修改歷史資產快照（依日期 upsert，未填槓桿則自動依曝險÷淨值推算）
 */
function handleSaveNavSnapshot_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.NAV_HISTORY) || ss.insertSheet(SHEET_NAMES.NAV_HISTORY);
  ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.NAV_HISTORY]);

  const data = Object.assign({}, body.data || {});
  const targetDate = formatDateYMD_(data['日期'] || body.id);
  if (!targetDate) throw new Error('請填寫正確的快照日期 (YYYY-MM-DD)');

  const totalNav = parseNumber_(data['全資產淨值TWD'] !== undefined && data['全資產淨值TWD'] !== '' ? data['全資產淨值TWD'] : data['合併總淨值TWD']);
  if (totalNav === null) throw new Error('請填寫全資產淨值 (TWD)');

  const investNavRaw = data['投資部位淨值TWD'];
  const investNav = investNavRaw !== '' && investNavRaw !== undefined ? parseNumber_(investNavRaw) : null;

  const exposure = parseNumber_(data['總持股曝險市值']);
  let leverage = parseNumber_(data['槓桿倍數']);
  const levDenom = investNav !== null && investNav > 0 ? investNav : totalNav;
  if (leverage === null && exposure !== null && levDenom > 0) {
    leverage = roundTo_(exposure / levDenom, 2);
  }

  const normalized = {
    日期: targetDate,
    合併總淨值TWD: roundTo_(totalNav, 0),
    全資產淨值TWD: roundTo_(totalNav, 0),
    投資部位淨值TWD: investNav !== null ? roundTo_(investNav, 0) : '',
    台股淨值TWD: data['台股淨值TWD'] !== '' && data['台股淨值TWD'] !== undefined ? roundTo_(parseNumber_(data['台股淨值TWD']) || 0, 0) : '',
    美股淨值USD: data['美股淨值USD'] !== '' && data['美股淨值USD'] !== undefined ? roundTo_(parseNumber_(data['美股淨值USD']) || 0, 2) : '',
    美股淨值TWD: data['美股淨值TWD'] !== '' && data['美股淨值TWD'] !== undefined ? roundTo_(parseNumber_(data['美股淨值TWD']) || 0, 0) : '',
    總投入本金: data['總投入本金'] !== '' && data['總投入本金'] !== undefined ? roundTo_(parseNumber_(data['總投入本金']) || 0, 0) : '',
    總持股曝險市值: exposure !== null ? roundTo_(exposure, 0) : '',
    槓桿倍數: leverage !== null ? roundTo_(leverage, 2) : '',
    預估月利息: data['預估月利息'] !== '' && data['預估月利息'] !== undefined ? roundTo_(parseNumber_(data['預估月利息']) || 0, 0) : '',
  };

  const rows = readSheetObjects_(sheet);
  const origDate = formatDateYMD_(body.id || data['origDate']);
  let existing = rows.find((r) => formatDateYMD_(r['日期']) === targetDate);
  if (!existing && origDate) {
    existing = rows.find((r) => formatDateYMD_(r['日期']) === origDate);
  }
  if (!existing && body.rowIndex) {
    existing = rows.find((r) => r._rowIndex === Number(body.rowIndex));
  }

  if (existing) {
    applyTextFormatsBeforeWrite_(sheet, SHEET_NAMES.NAV_HISTORY, existing._rowIndex);
    updateRowByObject_(sheet, existing._rowIndex, normalized);
    return { rowIndex: existing._rowIndex, record: Object.assign({}, existing, normalized) };
  }

  return handleCreateRow_(sheet, SHEET_NAMES.NAV_HISTORY, normalized);
}

/**
 * 3_每日淨值紀錄：刪除指定日期的歷史快照
 */
function handleDeleteNavSnapshot_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.NAV_HISTORY);
  if (!sheet) throw new Error(`找不到分頁 ${SHEET_NAMES.NAV_HISTORY}`);

  const rows = readSheetObjects_(sheet);
  const targetDate = formatDateYMD_(body.id || (body.data && body.data['日期']));
  let hit = targetDate ? rows.find((r) => formatDateYMD_(r['日期']) === targetDate) : null;
  if (!hit && body.rowIndex) {
    hit = rows.find((r) => r._rowIndex === Number(body.rowIndex));
  }
  if (!hit) throw new Error('找不到要刪除的歷史快照列');

  sheet.deleteRow(hit._rowIndex);
  return { deletedDate: formatDateYMD_(hit['日期']) || hit['日期'], deletedRowIndex: hit._rowIndex };
}

const DEFAULT_US_FEE_PARAMS_ = {
  perShare: 0.0035,
  minFee: 0.35,
  maxPercent: 1,
  percentRate: 0.1,
  pctMinFee: 0,
  pctMaxFee: '',
  flatFee: 0,
  secFeeEnabled: true,
  secFeeRatePct: 0.00206,
  tafEnabled: true,
  tafPerShare: 0.000195,
  tafMaxFee: 9.79,
};

function normalizeUsFeeMode_(rawMode, fallbackFlatFee) {
  const m = String(rawMode || '').trim().toLowerCase();
  if (m === 'zero' || m === 'per_share' || m === 'percent' || m === 'flat') return m;
  return (parseNumber_(fallbackFlatFee) || 0) > 0 ? 'flat' : 'zero';
}

function parseUsFeeParams_(rawParams, legacyFlatFee) {
  let obj = {};
  if (rawParams && typeof rawParams === 'object') {
    obj = rawParams;
  } else if (typeof rawParams === 'string' && rawParams.trim()) {
    obj = safeJsonParse_(rawParams, {}) || {};
  }
  const numOr = (val, def) => {
    const n = parseNumber_(val);
    return (n !== null && n >= 0) ? n : def;
  };
  const optNum = (val) => {
    if (val === '' || val === null || val === undefined) return '';
    const n = parseNumber_(val);
    return (n !== null && n >= 0) ? n : '';
  };
  const boolOr = (val, def) => {
    if (val === undefined || val === null || val === '') return def;
    return isTruthyFlag_(val);
  };
  const legacyFlat = numOr(legacyFlatFee, 0);
  return {
    perShare: numOr(obj.perShare, DEFAULT_US_FEE_PARAMS_.perShare),
    minFee: numOr(obj.minFee, DEFAULT_US_FEE_PARAMS_.minFee),
    maxPercent: numOr(obj.maxPercent, DEFAULT_US_FEE_PARAMS_.maxPercent),
    percentRate: numOr(obj.percentRate, DEFAULT_US_FEE_PARAMS_.percentRate),
    pctMinFee: numOr(obj.pctMinFee, DEFAULT_US_FEE_PARAMS_.pctMinFee),
    pctMaxFee: optNum(obj.pctMaxFee),
    flatFee: obj.flatFee !== undefined && obj.flatFee !== '' ? numOr(obj.flatFee, 0) : roundTo_(legacyFlat, 2),
    secFeeEnabled: boolOr(obj.secFeeEnabled, DEFAULT_US_FEE_PARAMS_.secFeeEnabled),
    secFeeRatePct: numOr(obj.secFeeRatePct, DEFAULT_US_FEE_PARAMS_.secFeeRatePct),
    tafEnabled: boolOr(obj.tafEnabled, DEFAULT_US_FEE_PARAMS_.tafEnabled),
    tafPerShare: numOr(obj.tafPerShare, DEFAULT_US_FEE_PARAMS_.tafPerShare),
    tafMaxFee: numOr(obj.tafMaxFee, DEFAULT_US_FEE_PARAMS_.tafMaxFee),
  };
}

/**
 * 讀取帳戶的手續費折數與最低手續費設定（含美股費率模板、監管規費與台幣複委託開關）
 */
function getBrokerFeeConfig_(fundRow) {
  const row = fundRow || {};
  const currency = normalizeCurrency_(row['幣別']);
  const rawDiscount = parseNumber_(row['手續費折數(折)']);
  const discount = (rawDiscount !== null && rawDiscount >= 0 && rawDiscount <= 10) ? rawDiscount : 6;
  const rawBoardMin = parseNumber_(row['整股最低手續費']);
  const boardMinFee = (rawBoardMin !== null && rawBoardMin >= 0) ? Math.floor(rawBoardMin) : 20;
  const rawOddMin = parseNumber_(row['零股最低手續費']);
  const oddMinFee = (rawOddMin !== null && rawOddMin >= 0) ? Math.floor(rawOddMin) : 1;
  const rawFutOpt = parseNumber_(row['期權每口手續費']);
  const futOptFee = (rawFutOpt !== null && rawFutOpt >= 0) ? Math.floor(rawFutOpt) : 0;
  const rawUsFlat = parseNumber_(row['美股單筆手續費']);
  const usFlatFee = (rawUsFlat !== null && rawUsFlat >= 0) ? roundTo_(rawUsFlat, 2) : 0;
  const usFeeMode = normalizeUsFeeMode_(row['美股費率模式'], usFlatFee);
  const usFeeParams = parseUsFeeParams_(row['美股費率參數'], usFlatFee);
  const enableTwSubBroker = currency === 'TWD' ? isTruthyFlag_(row['啟用台幣複委託']) : false;
  return {
    currency,
    discount,
    boardMinFee,
    oddMinFee,
    futOptFee,
    usFlatFee: usFeeMode === 'flat' ? roundTo_(usFeeParams.flatFee, 2) : usFlatFee,
    usFeeMode,
    usFeeParams,
    enableTwSubBroker,
  };
}

/**
 * 依標的代號、交易類型與市場判定預設法定交易稅率（%）
 */
function getDefaultTaxRate_(code, tradeType, market) {
  if (isUSMarket_(market)) return 0;
  const t = String(tradeType || '現股').trim();
  if (t === '期貨') return 0.002;
  if (t === '選擇權') return 0.1;
  if (t === '權證') return 0.1;
  const sym = String(code || '').trim().toUpperCase();
  if (/^00/.test(sym)) {
    return /^00.*B$/i.test(sym) ? 0 : 0.1;
  }
  return 0.3;
}

/**
 * 共用手續費與交易稅／監管規費試算工具（與前端 app.js 規則完全一致）
 * - 台股：無條件捨去至整數元
 * - 美股：支援 zero / flat / per_share / percent 4 種模板，賣出另計 SEC 與 FINRA TAF 監管規費（無條件進位至 0.01 美元）
 */
function calcFeesAndTax_(params) {
  const p = params || {};
  const side = String(p.side || 'buy').toLowerCase();
  const isUS = isUSMarket_(p.market);
  const tradeType = String(p.tradeType || '現股').trim();
  const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
  const qty = Math.abs(parseNumber_(p.shares) || 0);
  const px = Math.max(0, parseNumber_(p.price) || 0);
  const mult = isDeriv ? (parseNumber_(p.multiplier) || 1) : 1;
  const turnover = px * qty;
  const notional = px * qty * mult;
  const cfg = p.brokerConfig || getBrokerFeeConfig_(null);

  let fee = 0;
  let taxRate = 0;
  let tax = 0;
  let secFee = 0;
  let tafFee = 0;

  if (isUS) {
    const mode = normalizeUsFeeMode_(cfg.usFeeMode, cfg.usFlatFee);
    const up = parseUsFeeParams_(cfg.usFeeParams, cfg.usFlatFee);
    if (qty > 0 && turnover > 0) {
      if (mode === 'zero') {
        fee = 0;
      } else if (mode === 'flat') {
        fee = roundTo_(up.flatFee || 0, 2);
      } else if (mode === 'per_share') {
        const raw = Math.max(qty * (up.perShare || 0), up.minFee || 0);
        const cap = (up.maxPercent && up.maxPercent > 0) ? turnover * (up.maxPercent / 100) : Infinity;
        fee = roundTo_(Math.min(raw, cap), 2);
      } else if (mode === 'percent') {
        let raw = Math.max(turnover * ((up.percentRate || 0) / 100), up.pctMinFee || 0);
        if (up.pctMaxFee !== '' && up.pctMaxFee !== null && up.pctMaxFee !== undefined && Number(up.pctMaxFee) >= 0) {
          raw = Math.min(raw, Number(up.pctMaxFee));
        }
        fee = roundTo_(raw, 2);
      }
    }
    if (side === 'sell' && qty > 0 && turnover > 0) {
      if (up.secFeeEnabled && up.secFeeRatePct > 0) {
        secFee = Math.max(0.01, Math.ceil(turnover * (up.secFeeRatePct / 100) * 100 - 1e-9) / 100);
      }
      if (up.tafEnabled && up.tafPerShare > 0) {
        const rawTaf = Math.max(0.01, Math.ceil(qty * up.tafPerShare * 100 - 1e-9) / 100);
        tafFee = (up.tafMaxFee && up.tafMaxFee > 0) ? Math.min(up.tafMaxFee, rawTaf) : rawTaf;
      }
      tax = roundTo_(secFee + tafFee, 2);
      taxRate = up.secFeeEnabled ? up.secFeeRatePct : 0;
    }
  } else if (isDeriv) {
    fee = qty > 0 ? Math.floor(qty * cfg.futOptFee) : 0;
    if (side === 'sell') {
      taxRate = (p.taxRateOverride !== undefined && p.taxRateOverride !== null && p.taxRateOverride !== '')
        ? Math.max(0, parseNumber_(p.taxRateOverride) || 0)
        : getDefaultTaxRate_(p.code, tradeType, p.market);
      tax = Math.floor(notional * (taxRate / 100));
    }
  } else {
    if (turnover > 0) {
      const rawFee = Math.floor(turnover * 0.001425 * (cfg.discount / 10));
      const minFee = qty < 1000 ? cfg.oddMinFee : cfg.boardMinFee;
      fee = Math.max(rawFee, minFee);
    }
    if (side === 'sell') {
      taxRate = (p.taxRateOverride !== undefined && p.taxRateOverride !== null && p.taxRateOverride !== '')
        ? Math.max(0, parseNumber_(p.taxRateOverride) || 0)
        : getDefaultTaxRate_(p.code, tradeType, p.market);
      tax = Math.floor(turnover * (taxRate / 100));
    }
  }

  return {
    fee,
    tax,
    taxRate,
    secFee,
    tafFee,
    total: isUS ? roundTo_(fee + tax, 2) : (fee + tax),
    turnover,
    notional,
  };
}

/**
 * 計算單筆部位在指定帳戶幣別下的實際占用資金（USD 帳戶內美股 relFx = 1，不混幣對帳）
 */
function computeHoldingCapitalOutlayInCcy_(record, accountCurrency, usdTwd) {
  if (!record) return 0;
  const accCcy = normalizeCurrency_(accountCurrency);
  const isUS = isUSMarket_(record['市場']);
  const tradeFx = parseNumber_(record['成交匯率']);
  const twdSubFx = (tradeFx !== null && tradeFx > 0) ? tradeFx : usdTwd;
  const relFx = accCcy === 'USD'
    ? (isUS ? 1 : (usdTwd > 0 ? 1 / usdTwd : 1))
    : (isUS ? twdSubFx : 1);
  const shares = Math.abs(parseNumber_(record['股數']) || 0);
  const cost = parseNumber_(record['成本均價']) || 0;
  const tradeType = String(record['交易類型'] || '現股').trim();

  if (tradeType === '期貨' || tradeType === '選擇權') {
    return (parseNumber_(record['占用保證金']) || 0) * relFx;
  }

  const costBasis = shares * cost * relFx;
  if (tradeType === '融資') {
    const ratio = parseNumber_(record['融資成數%']) !== null ? parseNumber_(record['融資成數%']) : 60;
    return costBasis * (1 - ratio / 100);
  }
  if (tradeType === '融券') {
    const ratio = parseNumber_(record['融券成數%']) !== null ? parseNumber_(record['融券成數%']) : 90;
    return costBasis * (ratio / 100);
  }
  return costBasis;
}

/**
 * 計算單筆部位實際占用的帳戶台幣現金（保留舊函式相容性）
 */
function computeHoldingCapitalOutlayTwd_(record, usdTwd) {
  return computeHoldingCapitalOutlayInCcy_(record, 'TWD', usdTwd);
}

/**
 * 讀取單筆持股既有的「累計除權息金額」（原幣/台幣實領淨額，預設 0）
 */
function getHoldingDividend_(h) {
  if (!h) return 0;
  const raw = h['累計除權息金額'] !== undefined && h['累計除權息金額'] !== '' ? h['累計除權息金額'] : h.dividendTotal;
  return Math.max(0, roundTo_(parseNumber_(raw) || 0, 2));
}

/**
 * 依帳戶幣別讀取單筆持股既有的「買進手續費」（沿用 1_持股明細 既有 買進手續費 欄，不新增重複欄位）
 */
function getHoldingBuyFeeInCcy_(h, accountCurrency) {
  if (!h) return 0;
  const raw = h['買進手續費'] !== undefined && h['買進手續費'] !== '' ? h['買進手續費'] : h.buyFee;
  return Math.max(0, roundByCurrency_(parseNumber_(raw) || 0, accountCurrency));
}

function getHoldingBuyFeeTwd_(h) {
  return getHoldingBuyFeeInCcy_(h, 'TWD');
}

/**
 * 依帳戶幣別取得單筆持股的「實付總成本」（USD 帳戶保留小數 2 位、TWD 帳戶取整數元）
 */
function getHoldingOwnCostInCcy_(h, accountCurrency, usdTwd) {
  if (!h) return 0;
  const ccy = normalizeCurrency_(accountCurrency);
  const tol = getCurrencyTolerance_(ccy);
  const buyFee = getHoldingBuyFeeInCcy_(h, ccy);
  const baseOutlay = roundByCurrency_(computeHoldingCapitalOutlayInCcy_(h, ccy, usdTwd), ccy);
  const storedOwnCost = parseNumber_(h['實付總成本']);
  if (storedOwnCost !== null && storedOwnCost >= 0) {
    const roundedStored = roundByCurrency_(storedOwnCost, ccy);
    if (buyFee > 0 && Math.abs(roundedStored - baseOutlay) <= tol) {
      return roundByCurrency_(baseOutlay + buyFee, ccy);
    }
    return roundedStored;
  }
  return roundByCurrency_(baseOutlay + buyFee, ccy);
}

function getHoldingOwnCostTwd_(h, usdTwd) {
  return getHoldingOwnCostInCcy_(h, 'TWD', usdTwd);
}

/**
 * 依帳戶幣別解析 6_交易紀錄 列（嚴禁混幣對帳，相容缺少現金異動欄位之早期紀錄）
 */
function resolveTxCashAndOwnCost_(tx, accountCurrencyOrUsdTwd, maybeUsdTwd) {
  const isThreeArg = typeof accountCurrencyOrUsdTwd === 'string';
  const accCcy = isThreeArg ? normalizeCurrency_(accountCurrencyOrUsdTwd) : 'TWD';
  const usdTwd = isThreeArg ? (maybeUsdTwd || 32.0) : (accountCurrencyOrUsdTwd || 32.0);
  const buySell = String(tx['買賣別'] || '').trim();
  const txRealized = roundByCurrency_(parseNumber_(tx['已實現損益']) || 0, accCcy);
  const storedCash = parseNumber_(tx['現金異動金額']);
  const storedOwnCost = parseNumber_(tx['持倉自有成本異動']);

  if (storedCash !== null) {
    const cashDelta = roundByCurrency_(storedCash, accCcy);
    const ownCostDelta = storedOwnCost !== null
      ? roundByCurrency_(storedOwnCost, accCcy)
      : roundByCurrency_(txRealized - cashDelta, accCcy);
    return {
      cashDelta,
      ownCostDelta,
      txRealized,
      isLegacy: false,
    };
  }

  const shares = Math.abs(parseNumber_(tx['股數']) || 0);
  const price = parseNumber_(tx['成交價']) || 0;
  const fee = Math.max(0, roundByCurrency_(parseNumber_(tx['手續費與稅']) || 0, accCcy));
  const isUS = isUSMarket_(tx['市場']);
  const relFx = accCcy === 'USD'
    ? (isUS ? 1 : (usdTwd > 0 ? 1 / usdTwd : 1))
    : (isUS ? usdTwd : 1);
  const tradeType = String(tx['交易類型'] || '現股').trim();

  if (buySell === '對帳調整') {
    return { cashDelta: 0, ownCostDelta: 0, txRealized, isLegacy: false };
  }

  if (buySell === '買進') {
    const outlay = roundByCurrency_(
      computeHoldingCapitalOutlayInCcy_(
        { 市場: tx['市場'], 股數: shares, 成本均價: price, 交易類型: tradeType, 占用保證金: 0 },
        accCcy,
        usdTwd
      ) + fee,
      accCcy
    );
    return { cashDelta: roundByCurrency_(-outlay, accCcy), ownCostDelta: outlay, txRealized: 0, isLegacy: true };
  }

  // 賣出 / 平倉/回補 舊紀錄相容換算
  let cashDelta = 0;
  if (tradeType === '現股' || tradeType === '權證') {
    cashDelta = roundByCurrency_(shares * price * relFx - fee, accCcy);
  } else if (tradeType === '融資') {
    cashDelta = roundByCurrency_(shares * price * relFx * 0.4 - fee, accCcy);
  } else {
    cashDelta = txRealized;
  }
  return {
    cashDelta,
    ownCostDelta: roundByCurrency_(txRealized - cashDelta, accCcy),
    txRealized,
    isLegacy: true,
  };
}

/**
 * 單一帳戶原幣對帳與動態結算引擎（嚴禁混幣對帳，嚴格維持三個初始欄位不變）
 * - TWD 帳戶：取整數元、容許誤差 ±1
 * - USD 帳戶：取小數 2 位、容許誤差 ±0.05
 */
function computeBrokerAccountSnapshot_(fundRow, allHoldings, allTransactions, allCashflows, allPledges, usdTwd) {
  const broker = String(fundRow['券商'] || '').trim();
  const accountType = String(fundRow['帳戶類型'] || '證券戶').trim();
  const currency = normalizeCurrency_(fundRow['幣別']);
  const isUsdAccount = currency === 'USD';
  const accFx = isUsdAccount ? usdTwd : 1;
  const tol = getCurrencyTolerance_(currency);
  const feeCfg = getBrokerFeeConfig_(fundRow);
  const isLiabilityAccount = accountType === '貸款/負債';
  const isBankAccount = accountType === '銀行活存/外幣';
  const isInvestmentAccount = !isLiabilityAccount && !isBankAccount;

  const initialPrincipal = roundByCurrency_(getFundFieldNum_(fundRow, '初始本金', ['總本金含貸款', '投入總本金']) || 0, currency);
  const initialRealizedPnL = roundByCurrency_(getFundFieldNum_(fundRow, '初始已實現累積金額', ['累計已實現損益']) || 0, currency);
  const rawInitCash = parseNumber_(fundRow['初始帳戶剩餘現金']);
  const initialCash = rawInitCash !== null ? roundByCurrency_(rawInitCash, currency) : null;
  const isSkipped = isTruthyFlag_(fundRow['略過狀態']);
  const rawSkippedDiff = parseNumber_(fundRow['已略過差異金額']);
  const skippedDiff = rawSkippedDiff !== null ? roundByCurrency_(rawSkippedDiff, currency) : null;
  const rawLoan = parseNumber_(fundRow['貸款金額']) || 0;
  const loanRate = parseNumber_(fundRow['貸款利率%']) || 0;
  const loanAmount = roundByCurrency_(isLiabilityAccount ? (rawLoan > 0 ? rawLoan : initialPrincipal) : rawLoan, currency);

  const brokerCashflows = (allCashflows || []).filter((c) => String(c['帳戶名稱'] || '').trim() === broker);
  const brokerPledges = (allPledges || []).filter((p) => String(p['券商'] || '').trim() === broker);
  const brokerHoldings = (allHoldings || []).filter((h) => String(h['券商'] || '').trim() === broker);
  const brokerTxs = (allTransactions || []).filter((t) => String(t['券商'] || '').trim() === broker);

  let cashflowIn = 0;
  let cashflowOut = 0;
  let principalTransferIn = 0;
  let principalTransferOut = 0;
  brokerCashflows.forEach((cf) => {
    const amt = Math.abs(parseNumber_(cf['金額']) || 0);
    const kind = String(cf['收支別'] || '支出').trim();
    const cat = String(cf['類別圖示'] || '').trim();
    if (kind === '收入') {
      cashflowIn += amt;
      if (cat.indexOf('轉入本金') !== -1) principalTransferIn += amt;
    } else {
      cashflowOut += amt;
      if (cat.indexOf('轉出本金') !== -1) principalTransferOut += amt;
    }
  });
  cashflowIn = roundByCurrency_(cashflowIn, currency);
  cashflowOut = roundByCurrency_(cashflowOut, currency);
  principalTransferIn = roundByCurrency_(principalTransferIn, currency);
  principalTransferOut = roundByCurrency_(principalTransferOut, currency);
  const cashflowDelta = roundByCurrency_(cashflowIn - cashflowOut, currency);
  const nativeNetPrincipal = roundByCurrency_(initialPrincipal + principalTransferIn - principalTransferOut, currency);

  let pledgeLoanTotal = 0;
  let pledgedCashIn = 0;
  brokerPledges.forEach((pl) => {
    const amt = Math.abs(parseNumber_(pl['質押借款金額']) || 0);
    pledgeLoanTotal += amt;
    const rawIn = pl['資金入交割戶'];
    const intoCash = (rawIn === '' || rawIn === undefined || rawIn === null) ? true : isTruthyFlag_(rawIn);
    if (intoCash) pledgedCashIn += amt;
  });
  pledgeLoanTotal = roundByCurrency_(pledgeLoanTotal, currency);
  pledgedCashIn = roundByCurrency_(pledgedCashIn, currency);

  let totalHoldingsOwnCost = 0;
  brokerHoldings.forEach((h) => {
    totalHoldingsOwnCost += getHoldingOwnCostInCcy_(h, currency, usdTwd);
  });
  totalHoldingsOwnCost = roundByCurrency_(totalHoldingsOwnCost, currency);

  let txBuyOutflow = 0;
  let txSellInflow = 0;
  let txAdjustCash = 0;
  let txCashDeltaTotal = 0;
  let txRealizedPnLTotal = 0;
  let legacyTxCount = 0;

  brokerTxs.forEach((tx) => {
    const buySell = String(tx['買賣別'] || '').trim();
    const resolved = resolveTxCashAndOwnCost_(tx, currency, usdTwd);
    if (resolved.isLegacy) legacyTxCount++;
    txCashDeltaTotal += resolved.cashDelta;
    txRealizedPnLTotal += resolved.txRealized;
    if (buySell === '買進') {
      txBuyOutflow += resolved.cashDelta;
    } else if (buySell === '賣出' || buySell === '平倉/回補') {
      txSellInflow += resolved.cashDelta;
    } else if (buySell === '對帳調整') {
      txAdjustCash += resolved.cashDelta;
    }
  });
  txBuyOutflow = roundByCurrency_(txBuyOutflow, currency);
  txSellInflow = roundByCurrency_(txSellInflow, currency);
  txAdjustCash = roundByCurrency_(txAdjustCash, currency);
  txCashDeltaTotal = roundByCurrency_(txCashDeltaTotal, currency);
  txRealizedPnLTotal = roundByCurrency_(txRealizedPnLTotal, currency);

  const nativeRealizedPnL = roundByCurrency_(initialRealizedPnL + txRealizedPnLTotal, currency);
  const nativeCurrentCash = (!isLiabilityAccount && initialCash !== null)
    ? roundByCurrency_(initialCash + txCashDeltaTotal + cashflowDelta + pledgedCashIn, currency)
    : null;
  const nativeSystemCash = isLiabilityAccount
    ? roundByCurrency_(cashflowDelta, currency)
    : roundByCurrency_(initialPrincipal + initialRealizedPnL + txRealizedPnLTotal - totalHoldingsOwnCost + cashflowDelta + pledgedCashIn, currency);

  const rawDiff = (!isLiabilityAccount && nativeCurrentCash !== null)
    ? roundByCurrency_(nativeCurrentCash - nativeSystemCash, currency)
    : null;
  const reconcileDiff = rawDiff !== null ? (Math.abs(rawDiff) <= tol ? 0 : rawDiff) : null;

  let reconcileStatus = 'none';
  if (!isLiabilityAccount) {
    if (reconcileDiff === 0) {
      reconcileStatus = 'green';
    } else if (isSkipped && initialCash === null) {
      reconcileStatus = 'blue';
    } else if (isSkipped && reconcileDiff !== null && skippedDiff !== null && Math.abs(skippedDiff - reconcileDiff) <= tol) {
      reconcileStatus = 'blue';
    } else if (!isSkipped && initialCash === null) {
      reconcileStatus = 'unset';
    } else {
      reconcileStatus = 'red';
    }
  }

  // 折合台幣金額（供全資產總覽彙總；TWD 帳戶 accFx = 1，與原值 100% 相同）
  const netPrincipalTwd = Math.round(nativeNetPrincipal * accFx);
  const currentRealizedPnLTwd = Math.round(nativeRealizedPnL * accFx);
  const currentAccountCashTwd = nativeCurrentCash !== null ? Math.round(nativeCurrentCash * accFx) : null;
  const systemCashTwd = Math.round(nativeSystemCash * accFx);
  const loanAmountTwd = Math.round(loanAmount * accFx);
  const pledgeLoanTotalTwd = Math.round(pledgeLoanTotal * accFx);
  const pledgedCashInTwd = Math.round(pledgedCashIn * accFx);
  const totalHoldingsOwnCostTwd = Math.round(totalHoldingsOwnCost * accFx);

  return {
    broker,
    accountType,
    currency,
    sortOrder: parseSortOrderValue_(fundRow['排序']),
    usFlatFee: feeCfg.usFlatFee,
    usFeeMode: feeCfg.usFeeMode,
    usFeeParams: feeCfg.usFeeParams,
    enableTwSubBroker: feeCfg.enableTwSubBroker,
    isLiabilityAccount,
    isBankAccount,
    isInvestmentAccount,
    initialPrincipal,
    initialRealizedPnL,
    initialCash,
    // 原幣欄位
    nativeNetPrincipal,
    nativeRealizedPnL,
    nativeCurrentCash,
    nativeSystemCash,
    nativeCashflowDelta: cashflowDelta,
    nativeHoldingsOwnCost: totalHoldingsOwnCost,
    nativeLoanAmount: loanAmount,
    nativePledgeLoanTotal: pledgeLoanTotal,
    nativePledgedCashIn: pledgedCashIn,
    // 折合台幣欄位（相容既有總覽與舊程式）
    netPrincipalTwd,
    principalTransferIn,
    principalTransferOut,
    loanAmount,
    loanAmountTwd,
    loanRate,
    isSkipped,
    skippedDiff,
    cashflowIn,
    cashflowOut,
    cashflowDelta,
    pledgeLoanTotalTwd,
    pledgedCashInTwd,
    totalHoldingsOwnCostTwd,
    txBuyOutflowTwd: isUsdAccount ? txBuyOutflow : txBuyOutflow,
    txSellInflowTwd: isUsdAccount ? txSellInflow : txSellInflow,
    txAdjustCashTwd: isUsdAccount ? txAdjustCash : txAdjustCash,
    txCashDeltaTotalTwd: txCashDeltaTotal,
    txRealizedPnLTotalTwd: txRealizedPnLTotal,
    currentRealizedPnLTwd,
    currentAccountCashTwd,
    systemCashTwd,
    reconcileDiff,
    reconcileStatus,
    legacyTxCount,
    reconcileDetail: {
      currency,
      initialPrincipal,
      initialRealizedPnL,
      initialCash,
      netPrincipalTwd: nativeNetPrincipal,
      principalTransferIn,
      principalTransferOut,
      txBuyOutflowTwd: txBuyOutflow,
      txSellInflowTwd: txSellInflow,
      txAdjustCashTwd: txAdjustCash,
      txCashDeltaTotalTwd: txCashDeltaTotal,
      txRealizedPnLTotalTwd: txRealizedPnLTotal,
      currentRealizedPnLTwd: nativeRealizedPnL,
      cashflowDelta,
      pledgedCashInTwd: pledgedCashIn,
      totalHoldingsOwnCostTwd: totalHoldingsOwnCost,
      currentAccountCashTwd: nativeCurrentCash,
      systemCashTwd: nativeSystemCash,
      reconcileDiff,
      legacyTxCount,
    },
  };
}

function computeAllBrokerAccountSnapshotsFromData_(funds, holdings, transactions, cashflows, pledges, usdTwd) {
  return (funds || []).map((f) =>
    computeBrokerAccountSnapshot_(f, holdings, transactions, cashflows, pledges, usdTwd)
  );
}

/**
 * 新增持股並依資金處理選項記錄雙重分錄（絕不改動 2_資金與槓桿 三個固定初始欄位）：
 * - fundingMode === 'buy'（預設或 deductCash === true）：計入實付總成本（含買進手續費）寫入 1_持股明細，並寫入 6_交易紀錄「買進」
 * - fundingMode === 'initial'：僅新增持股並標記「期初庫存 = TRUE」，不寫入 6_交易紀錄（供期初對帳使用）
 */
function handleCreateHoldingWithFunding_(ss, holdingsSheet, body) {
  ensureSheetColumnsSafely_(holdingsSheet, HEADERS[SHEET_NAMES.HOLDINGS]);
  const rawMode = String(body.fundingMode || '').trim().toLowerCase();
  const isBuyDeduct = rawMode ? rawMode === 'buy' : body.deductCash === true;
  const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
  const fundsRows = fundsSheet ? readSheetObjects_(fundsSheet) : [];
  const usdTwd = fundsSheet ? getUsdTwdRate_(fundsSheet, []) : 32.0;

  const inputData = Object.assign({}, body.data || {});
  const broker = String(inputData['券商'] || '').trim();
  const brokerCcy = getBrokerCurrency_(fundsRows, broker);
  const isUsdAcc = brokerCcy === 'USD';
  const ccyLabel = isUsdAcc ? 'US$' : 'NT$';
  const isUS = isUSMarket_(inputData['市場']);
  const isTwdSubBroker = !isUsdAcc && isUS;
  const rawTradeFx = parseNumber_(
    body.tradeFxRate !== undefined && body.tradeFxRate !== ''
      ? body.tradeFxRate
      : (body.fxRate !== undefined && body.fxRate !== '' ? body.fxRate : inputData['成交匯率'])
  );
  const tradeFxRate = isTwdSubBroker
    ? ((rawTradeFx !== null && rawTradeFx > 0) ? roundTo_(rawTradeFx, 4) : usdTwd)
    : 1;
  const feeCcy = body.feeCurrency ? normalizeCurrency_(body.feeCurrency) : (isUS ? 'USD' : brokerCcy);
  const feeRelFx = feeCcy === brokerCcy
    ? 1
    : (feeCcy === 'USD' ? (isTwdSubBroker ? tradeFxRate : usdTwd) : (usdTwd > 0 ? 1 / usdTwd : 1));
  const rawBuyFee = parseNumber_(
    body.buyFee !== undefined ? body.buyFee : (body.fee !== undefined ? body.fee : inputData['買進手續費'])
  ) || 0;
  const buyFeeInFeeCcy = Math.max(0, roundByCurrency_(rawBuyFee, feeCcy));
  const buyFee = Math.max(0, roundByCurrency_(buyFeeInFeeCcy * feeRelFx, brokerCcy));
  const dividendTotal = Math.max(0, roundTo_(parseNumber_(body.dividendTotal !== undefined ? body.dividendTotal : inputData['累計除權息金額']) || 0, 2));
  const baseOutlay = isTwdSubBroker
    ? computeHoldingCapitalOutlayInCcy_(inputData, 'USD', tradeFxRate)
    : computeHoldingCapitalOutlayInCcy_(inputData, brokerCcy, usdTwd);

  if (isTwdSubBroker) {
    inputData['成交匯率'] = tradeFxRate;
  }

  if (!isBuyDeduct) {
    const initialOwnCost = isTwdSubBroker && feeCcy === 'USD'
      ? Math.round((baseOutlay + buyFeeInFeeCcy) * tradeFxRate)
      : roundByCurrency_(baseOutlay + buyFee, brokerCcy);
    inputData['實付總成本'] = initialOwnCost;
    inputData['買進手續費'] = buyFee;
    inputData['累計除權息金額'] = dividendTotal;
    inputData['期初庫存'] = true;
    const created = handleCreateRow_(holdingsSheet, SHEET_NAMES.HOLDINGS, inputData);
    return Object.assign({}, created, { fundingMode: 'initial', currency: brokerCcy, tradeFxRate: isTwdSubBroker ? tradeFxRate : 1, deductedCashTwd: 0 });
  }

  const totalPaid = isTwdSubBroker && feeCcy === 'USD'
    ? Math.round((baseOutlay + buyFeeInFeeCcy) * tradeFxRate)
    : roundByCurrency_(baseOutlay + buyFee, brokerCcy);
  inputData['實付總成本'] = totalPaid;
  inputData['買進手續費'] = buyFee;
  inputData['累計除權息金額'] = dividendTotal;
  inputData['期初庫存'] = false;

  const created = handleCreateRow_(holdingsSheet, SHEET_NAMES.HOLDINGS, inputData);
  const record = created.record || {};

  const txSheet = ss.getSheetByName(SHEET_NAMES.TRANSACTIONS) || ss.insertSheet(SHEET_NAMES.TRANSACTIONS);
  ensureSheetColumnsSafely_(txSheet, HEADERS[SHEET_NAMES.TRANSACTIONS]);
  const txId = 'T-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
  const txIsUS = isUSMarket_(record['市場']);
  const txRecord = {
    ID: txId,
    日期: getTodayString_(),
    券商: broker,
    市場: txIsUS ? 'US' : 'TW',
    代號: record['代號'],
    名稱: record['名稱'],
    買賣別: '買進',
    交易類型: String(record['交易類型'] || '現股').trim(),
    股數: Math.abs(parseNumber_(record['股數']) || 0),
    成交價: parseNumber_(record['成本均價']) || 0,
    手續費與稅: buyFee,
    手續費: buyFee,
    交易稅: 0,
    '交易稅率%': 0,
    已實現損益: 0,
    現金異動金額: roundByCurrency_(-totalPaid, brokerCcy),
    持倉自有成本異動: totalPaid,
    幣別: brokerCcy,
    成交匯率: isTwdSubBroker ? tradeFxRate : '',
    策略: record['採用策略'] || '',
    備註: isTwdSubBroker
      ? `台幣複委託新買進（US$${roundTo_(baseOutlay + buyFeeInFeeCcy, 2)} × ${tradeFxRate} = NT$ ${totalPaid}${buyFeeInFeeCcy > 0 ? `，含手續費 US$${buyFeeInFeeCcy}` : ''}）`
      : `新買進（實付 ${ccyLabel} ${totalPaid}${buyFee > 0 ? `，含手續費 ${ccyLabel} ${buyFee}` : ''}）`,
  };
  handleCreateRow_(txSheet, SHEET_NAMES.TRANSACTIONS, txRecord);

  return Object.assign({}, created, {
    fundingMode: 'buy',
    currency: brokerCcy,
    tradeFxRate: isTwdSubBroker ? tradeFxRate : 1,
    deductedCashTwd: totalPaid,
    txId,
  });
}

/**
 * 批次匯入券商截圖辨識交易／庫存 (batchImportTrades)（絕不修改三個固定初始值）：
 * - initial_inventory: 寫入 1_持股明細（標記 期初庫存 = TRUE），不寫入 6_交易紀錄
 * - buy: 寫入或合併 1_持股明細（累加 實付總成本 與 買進手續費），並寫入 6_交易紀錄（現金異動 = -totalPaid, 自有成本異動 = +totalPaid, 已實現 = 0）
 * - sell: 依優先順序尋找該券商同標的庫存扣減或結清，依雙重分錄寫入 6_交易紀錄（現金異動 === 已實現損益 - 自有成本異動）
 */
function handleBatchImportTrades_(ss, body) {
  const holdingsSheet = ss.getSheetByName(SHEET_NAMES.HOLDINGS) || ss.insertSheet(SHEET_NAMES.HOLDINGS);
  const txSheet = ss.getSheetByName(SHEET_NAMES.TRANSACTIONS) || ss.insertSheet(SHEET_NAMES.TRANSACTIONS);
  const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
  if (!holdingsSheet || !txSheet || !fundsSheet) {
    throw new Error('缺少必要工作表，請先執行 setupSheets()');
  }

  ensureSheetColumnsSafely_(holdingsSheet, HEADERS[SHEET_NAMES.HOLDINGS]);
  ensureSheetColumnsSafely_(txSheet, HEADERS[SHEET_NAMES.TRANSACTIONS]);

  const broker = String(body.broker || '').trim();
  if (!broker) throw new Error('請選擇要匯入的目標券商／帳戶');

  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) throw new Error('沒有可匯入的明細資料');

  const usdTwd = getUsdTwdRate_(fundsSheet, []);
  const fundRows = readSheetObjects_(fundsSheet);
  const brokerFundRow = fundRows.find((r) => String(r['券商'] || '').trim() === broker) || null;
  const brokerCcy = brokerFundRow ? normalizeCurrency_(brokerFundRow['幣別']) : 'TWD';
  const isUsdAcc = brokerCcy === 'USD';
  const brokerConfig = getBrokerFeeConfig_(brokerFundRow);
  const validTradeTypes = ['現股', '融資', '融券', '權證', '期貨', '選擇權'];
  let buyCount = 0;
  let sellCount = 0;
  let initialCount = 0;
  let totalRealizedPnL = 0;
  const txIds = [];

  for (let idx = 0; idx < items.length; idx++) {
    const raw = items[idx] || {};
    const actionRaw = String(raw.actionType || raw.action || 'buy').trim().toLowerCase();
    const actionType = (actionRaw === 'sell' || actionRaw === 'initial_inventory') ? actionRaw : 'buy';

    const rawCode = String(raw.code || raw.symbol || '').trim();
    const inferredMarket = raw.market
      ? (isUSMarket_(raw.market) ? 'US' : 'TW')
      : (isUsTickerLike_(rawCode) || isUsdAcc ? 'US' : 'TW');
    const code = normalizeSymbol_(rawCode, inferredMarket);
    const name = String(raw.name || '').trim() || code;
    const rawTradeType = String(raw.tradeType || '現股').trim();
    const tradeType = validTradeTypes.indexOf(rawTradeType) !== -1 ? rawTradeType : '現股';
    const shares = Math.abs(parseNumber_(raw.shares) || 0);
    const price = parseNumber_(raw.price) || 0;
    const tradeDate = formatDateYMD_(raw.tradeDate) || getTodayString_();
    const strategy = String(raw.strategy || '').trim();
    const marginInterest = Math.max(0, roundByCurrency_(parseNumber_(raw.marginInterest !== undefined ? raw.marginInterest : raw.interest) || 0, brokerCcy));

    const itemIsUS = inferredMarket === 'US';
    const isTwdSubBroker = !isUsdAcc && itemIsUS;
    const rawItemFx = parseNumber_(
      raw.tradeFxRate !== undefined && raw.tradeFxRate !== ''
        ? raw.tradeFxRate
        : (raw.fxRate !== undefined && raw.fxRate !== '' ? raw.fxRate : (body.tradeFxRate !== undefined && body.tradeFxRate !== '' ? body.tradeFxRate : body.fxRate))
    );
    const tradeFxRate = isTwdSubBroker
      ? ((rawItemFx !== null && rawItemFx > 0) ? roundTo_(rawItemFx, 4) : usdTwd)
      : 1;
    const feeInUsd = itemIsUS; // 美股交易的截圖/模板手續費與規費原幣為 USD
    const feeFxToBroker = feeInUsd
      ? (isUsdAcc ? 1 : tradeFxRate)
      : (isUsdAcc ? (usdTwd > 0 ? 1 / usdTwd : 1) : 1);

    const hasFeeVal = raw.fee !== undefined && raw.fee !== null && raw.fee !== '';
    const hasTaxVal = raw.tax !== undefined && raw.tax !== null && raw.tax !== '';
    const hasLegacyFeeAndTax = raw.feeAndTax !== undefined && raw.feeAndTax !== null && raw.feeAndTax !== '';
    let feeInFeeCcy = 0;
    let taxInFeeCcy = 0;
    let fee = 0;
    let tax = 0;
    let taxRate = 0;
    if (actionType === 'buy') {
      const autoBuy = calcFeesAndTax_({
        side: 'buy',
        market: inferredMarket,
        code,
        tradeType,
        shares,
        price,
        multiplier: raw.multiplier,
        brokerConfig,
      });
      feeInFeeCcy = hasFeeVal
        ? Math.max(0, roundByCurrency_(parseNumber_(raw.fee) || 0, feeInUsd ? 'USD' : brokerCcy))
        : (hasLegacyFeeAndTax ? Math.max(0, roundByCurrency_(parseNumber_(raw.feeAndTax) || 0, feeInUsd ? 'USD' : brokerCcy)) : autoBuy.fee);
      taxInFeeCcy = 0;
      fee = Math.max(0, roundByCurrency_(feeInFeeCcy * feeFxToBroker, brokerCcy));
      tax = 0;
      taxRate = 0;
    } else if (actionType === 'sell') {
      const autoSell = calcFeesAndTax_({
        side: 'sell',
        market: inferredMarket,
        code,
        tradeType,
        shares,
        price,
        multiplier: raw.multiplier,
        brokerConfig,
        taxRateOverride: raw.taxRate,
      });
      if (!hasFeeVal && !hasTaxVal && hasLegacyFeeAndTax) {
        feeInFeeCcy = Math.max(0, roundByCurrency_(parseNumber_(raw.feeAndTax) || 0, feeInUsd ? 'USD' : brokerCcy));
        taxInFeeCcy = 0;
        taxRate = autoSell.taxRate;
      } else {
        feeInFeeCcy = hasFeeVal ? Math.max(0, roundByCurrency_(parseNumber_(raw.fee) || 0, feeInUsd ? 'USD' : brokerCcy)) : autoSell.fee;
        taxInFeeCcy = hasTaxVal ? Math.max(0, roundByCurrency_(parseNumber_(raw.tax) || 0, feeInUsd ? 'USD' : brokerCcy)) : autoSell.tax;
        taxRate = autoSell.taxRate;
      }
      fee = Math.max(0, roundByCurrency_(feeInFeeCcy * feeFxToBroker, brokerCcy));
      tax = Math.max(0, roundByCurrency_(taxInFeeCcy * feeFxToBroker, brokerCcy));
    }
    const feeAndTax = roundByCurrency_(fee + tax, brokerCcy);

    if (!code) throw new Error(`第 ${idx + 1} 列缺少標的代號`);
    if (!isValidPositiveNumber_(shares)) throw new Error(`第 ${idx + 1} 列「${code}」數量必須大於 0`);
    if (!isValidPositiveNumber_(price)) throw new Error(`第 ${idx + 1} 列「${code}」單價必須大於 0`);

    if (actionType === 'initial_inventory') {
      const initPayload = {
        券商: broker,
        市場: inferredMarket,
        代號: code,
        名稱: name,
        股數: shares,
        成本均價: price,
        現價: inferredMarket === 'US' ? '' : price,
        '漲跌幅%': 0,
        交易類型: tradeType,
        採用策略: strategy,
        成交匯率: isTwdSubBroker ? tradeFxRate : '',
        更新時間: getNowDateTimeString_(),
      };
      initPayload['實付總成本'] = isTwdSubBroker
        ? Math.round(computeHoldingCapitalOutlayInCcy_(initPayload, 'USD', tradeFxRate) * tradeFxRate)
        : roundByCurrency_(computeHoldingCapitalOutlayInCcy_(initPayload, brokerCcy, usdTwd), brokerCcy);
      initPayload['買進手續費'] = 0;
      initPayload['累計除權息金額'] = Math.max(0, roundTo_(parseNumber_(raw.dividendTotal) || 0, 2));
      initPayload['期初庫存'] = true;
      handleCreateRow_(holdingsSheet, SHEET_NAMES.HOLDINGS, initPayload);
      initialCount++;
      continue;
    }

    if (actionType === 'buy') {
      const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
      const newHoldingPayload = {
        券商: broker,
        市場: inferredMarket,
        代號: code,
        名稱: name,
        股數: shares,
        成本均價: price,
        現價: inferredMarket === 'US' ? '' : price,
        '漲跌幅%': 0,
        交易類型: tradeType,
        方向: isDeriv ? '做多/買方' : '',
        合約乘數: isDeriv ? (parseNumber_(raw.multiplier) || 1) : '',
        占用保證金: isDeriv ? (parseNumber_(raw.occupiedMargin) || 0) : '',
        '融資成數%': tradeType === '融資' ? 60 : '',
        '融券成數%': tradeType === '融券' ? 90 : '',
        '融資利率%': tradeType === '融資' ? 6.25 : '',
        採用策略: strategy,
        成交匯率: isTwdSubBroker ? tradeFxRate : '',
        更新時間: getNowDateTimeString_(),
      };

      const incomingDiv = Math.max(0, roundTo_(parseNumber_(raw.dividendTotal) || 0, 2));
      const totalPaid = isTwdSubBroker
        ? Math.round((computeHoldingCapitalOutlayInCcy_(newHoldingPayload, 'USD', tradeFxRate) + feeInFeeCcy) * tradeFxRate)
        : roundByCurrency_(computeHoldingCapitalOutlayInCcy_(newHoldingPayload, brokerCcy, usdTwd) + fee, brokerCcy);
      newHoldingPayload['實付總成本'] = totalPaid;
      newHoldingPayload['買進手續費'] = fee;
      newHoldingPayload['累計除權息金額'] = incomingDiv;
      newHoldingPayload['期初庫存'] = false;

      const existingRows = readSheetObjects_(holdingsSheet);
      const mergeTarget = !isDeriv
        ? existingRows.find((r) => {
            const rMarket = isUSMarket_(r['市場']) ? 'US' : 'TW';
            const rCode = normalizeSymbol_(r['代號'], rMarket);
            return String(r['券商'] || '').trim() === broker
              && rMarket === inferredMarket
              && rCode === code
              && String(r['交易類型'] || '現股').trim() === tradeType
              && String(r['採用策略'] || '').trim() === strategy;
          })
        : null;

      if (mergeTarget) {
        const oldShares = Math.abs(parseNumber_(mergeTarget['股數']) || 0);
        const oldCost = parseNumber_(mergeTarget['成本均價']) || 0;
        const oldOwnCost = getHoldingOwnCostInCcy_(mergeTarget, brokerCcy, usdTwd);
        const oldBuyFee = getHoldingBuyFeeInCcy_(mergeTarget, brokerCcy);
        const oldDiv = getHoldingDividend_(mergeTarget);
        const mergedShares = roundTo_(oldShares + shares, 6);
        const mergedCost = mergedShares > 0
          ? roundTo_((oldShares * oldCost + shares * price) / mergedShares, 4)
          : price;
        const patch = {
          股數: mergedShares,
          成本均價: mergedCost,
          實付總成本: roundByCurrency_(oldOwnCost + totalPaid, brokerCcy),
          買進手續費: roundByCurrency_(oldBuyFee + fee, brokerCcy),
          累計除權息金額: roundTo_(oldDiv + incomingDiv, 2),
          期初庫存: false,
          更新時間: getNowDateTimeString_(),
        };
        if (isTwdSubBroker) patch['成交匯率'] = tradeFxRate;
        if (inferredMarket !== 'US' && !parseNumber_(mergeTarget['現價'])) {
          patch['現價'] = price;
        }
        updateRowByObject_(holdingsSheet, mergeTarget._rowIndex, patch);
      } else {
        handleCreateRow_(holdingsSheet, SHEET_NAMES.HOLDINGS, newHoldingPayload);
      }

      const txId = 'T-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
      handleCreateRow_(txSheet, SHEET_NAMES.TRANSACTIONS, {
        ID: txId,
        日期: tradeDate,
        券商: broker,
        市場: inferredMarket,
        代號: code,
        名稱: name,
        買賣別: '買進',
        交易類型: tradeType,
        股數: shares,
        成交價: price,
        手續費與稅: feeAndTax,
        手續費: fee,
        交易稅: 0,
        '交易稅率%': 0,
        已實現損益: 0,
        現金異動金額: roundByCurrency_(-totalPaid, brokerCcy),
        持倉自有成本異動: totalPaid,
        幣別: brokerCcy,
        成交匯率: isTwdSubBroker ? tradeFxRate : '',
        策略: strategy,
        備註: isTwdSubBroker ? `截圖批次匯入（台幣複委託新買進，匯率 ${tradeFxRate}）` : '截圖批次匯入（新買進）',
      });
      txIds.push(txId);
      buyCount++;
      continue;
    }

    // sell：尋找該券商同標的庫存進行扣減或結清
    const holdingRows = readSheetObjects_(holdingsSheet);
    const candidates = holdingRows
      .filter((r) => {
        const rMarket = isUSMarket_(r['市場']) ? 'US' : 'TW';
        const rCode = normalizeSymbol_(r['代號'], rMarket);
        return String(r['券商'] || '').trim() === broker
          && rCode === code
          && Math.abs(parseNumber_(r['股數']) || 0) > 0;
      })
      .sort((a, b) => {
        const rank = (r) => {
          const sameType = String(r['交易類型'] || '現股').trim() === tradeType ? 0 : 2;
          const sameStrat = String(r['採用策略'] || '').trim() === strategy ? 0 : 1;
          return sameType + sameStrat;
        };
        const diffRank = rank(a) - rank(b);
        return diffRank !== 0 ? diffRank : a._rowIndex - b._rowIndex;
      });

    const totalAvail = candidates.reduce((acc, r) => acc + Math.abs(parseNumber_(r['股數']) || 0), 0);
    if (totalAvail + 1e-6 < shares) {
      throw new Error(`帳戶「${broker}」的「${code}」庫存不足（欲賣出 ${shares}，現有 ${roundTo_(totalAvail, 6)}）`);
    }

    let remainingToSell = shares;
    let totalGrossPnL = 0;
    let totalRemovedCost = 0;
    let totalRemovedBuyFee = 0;
    let totalGrossProceedsBeforeFee = 0;
    let allDerivOrShort = true;
    const rowsToDelete = [];
    let isShortOrder = tradeType === '融券';

    for (let c = 0; c < candidates.length && remainingToSell > 1e-6; c++) {
      const lot = candidates[c];
      const lotShares = Math.abs(parseNumber_(lot['股數']) || 0);
      const partShares = Math.min(lotShares, remainingToSell);
      const costAvg = parseNumber_(lot['成本均價']) || 0;
      const lotType = String(lot['交易類型'] || '現股').trim();
      const lotMarket = isUSMarket_(lot['市場']) ? 'US' : 'TW';
      const lotFx = isUsdAcc
        ? (lotMarket === 'US' ? 1 : (usdTwd > 0 ? 1 / usdTwd : 1))
        : (lotMarket === 'US' ? tradeFxRate : 1);
      const isDeriv = lotType === '期貨' || lotType === '選擇權';
      const dir = String(lot['方向'] || '做多/買方').trim();
      const lotShort = lotType === '融券' || (isDeriv && (dir.indexOf('空') !== -1 || dir.indexOf('賣') !== -1));
      if (c === 0) isShortOrder = lotShort;
      if (!isDeriv && lotType !== '融券') allDerivOrShort = false;
      const mult = isDeriv ? (parseNumber_(lot['合約乘數']) || 1) : 1;

      const origOwnCost = getHoldingOwnCostInCcy_(lot, brokerCcy, usdTwd);
      const origBuyFee = getHoldingBuyFeeInCcy_(lot, brokerCcy);
      const origDiv = getHoldingDividend_(lot);
      const leftShares = roundTo_(lotShares - partShares, 6);
      const isLotFull = leftShares <= 1e-6;
      const partRatio = lotShares > 0 ? partShares / lotShares : 1;
      const partRemovedCost = isLotFull ? origOwnCost : roundByCurrency_(origOwnCost * partRatio, brokerCcy);
      const partRemovedBuyFee = isLotFull ? origBuyFee : roundByCurrency_(origBuyFee * partRatio, brokerCcy);
      const partRemovedDiv = isLotFull ? origDiv : roundTo_(origDiv * partRatio, 2);

      totalRemovedCost += partRemovedCost;
      totalRemovedBuyFee += partRemovedBuyFee;

      const partGross = lotShort
        ? (costAvg - price) * partShares * mult * lotFx
        : (price - costAvg) * partShares * mult * lotFx;
      totalGrossPnL += partGross;

      if (lotType === '融資') {
        const marginRatio = parseNumber_(lot['融資成數%']) !== null ? parseNumber_(lot['融資成數%']) : 60;
        const repaidLoan = roundByCurrency_(partShares * costAvg * lotFx * (marginRatio / 100), brokerCcy);
        totalGrossProceedsBeforeFee += price * partShares * lotFx - repaidLoan;
      } else if (!isDeriv && lotType !== '融券') {
        totalGrossProceedsBeforeFee += price * partShares * lotFx;
      }

      if (isLotFull) {
        rowsToDelete.push(lot._rowIndex);
      } else {
        const patch = {
          股數: leftShares,
          實付總成本: Math.max(0, roundByCurrency_(origOwnCost - partRemovedCost, brokerCcy)),
          買進手續費: Math.max(0, roundByCurrency_(origBuyFee - partRemovedBuyFee, brokerCcy)),
          累計除權息金額: Math.max(0, roundTo_(origDiv - partRemovedDiv, 2)),
          更新時間: getNowDateTimeString_(),
        };
        const oldOccMargin = parseNumber_(lot['占用保證金']) || 0;
        if (isDeriv && oldOccMargin > 0 && lotShares > 0) {
          patch['占用保證金'] = roundByCurrency_(oldOccMargin * (leftShares / lotShares), brokerCcy);
        }
        const oldPledged = parseNumber_(lot['質押股數']) || 0;
        if (lotType === '現股' && oldPledged > 0) {
          const nextPledged = Math.min(oldPledged, leftShares);
          patch['質押股數'] = nextPledged;
          patch['是否質押'] = nextPledged > 0;
        }
        updateRowByObject_(holdingsSheet, lot._rowIndex, patch);
      }

      remainingToSell = roundTo_(remainingToSell - partShares, 6);
    }

    // 由下往上刪除已全部結清的列，避免列號位移
    rowsToDelete.sort((a, b) => b - a).forEach((rIdx) => {
      holdingsSheet.deleteRow(rIdx);
    });

    totalRemovedCost = roundByCurrency_(totalRemovedCost, brokerCcy);
    totalRemovedBuyFee = roundByCurrency_(totalRemovedBuyFee, brokerCcy);
    let realizedPnL = 0;
    let netProceeds = 0;
    if (allDerivOrShort) {
      realizedPnL = roundByCurrency_(totalGrossPnL - feeAndTax - totalRemovedBuyFee, brokerCcy);
      netProceeds = roundByCurrency_(totalRemovedCost + realizedPnL, brokerCcy);
    } else if (isTwdSubBroker) {
      const netUsd = price * shares - feeInFeeCcy - taxInFeeCcy;
      netProceeds = Math.round(netUsd * tradeFxRate);
      realizedPnL = Math.round(netProceeds - totalRemovedCost);
    } else {
      netProceeds = roundByCurrency_(totalGrossProceedsBeforeFee - feeAndTax - marginInterest, brokerCcy);
      realizedPnL = roundByCurrency_(netProceeds - totalRemovedCost, brokerCcy);
    }
    totalRealizedPnL += realizedPnL;

    const txId = 'T-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    handleCreateRow_(txSheet, SHEET_NAMES.TRANSACTIONS, {
      ID: txId,
      日期: tradeDate,
      券商: broker,
      市場: inferredMarket,
      代號: code,
      名稱: name,
      買賣別: isShortOrder ? '平倉/回補' : '賣出',
      交易類型: tradeType,
      股數: shares,
      成交價: price,
      手續費與稅: feeAndTax,
      手續費: fee,
      交易稅: tax,
      '交易稅率%': taxRate,
      已實現損益: realizedPnL,
      現金異動金額: netProceeds,
      持倉自有成本異動: roundByCurrency_(-totalRemovedCost, brokerCcy),
      幣別: brokerCcy,
      成交匯率: isTwdSubBroker ? tradeFxRate : '',
      策略: strategy || (candidates[0] && candidates[0]['採用策略']) || '',
      備註: isTwdSubBroker ? `截圖批次匯入（台幣複委託賣出，匯率 ${tradeFxRate}）` : '截圖批次匯入（賣出）',
    });
    txIds.push(txId);
    sellCount++;
  }

  return {
    broker,
    currency: brokerCcy,
    totalImported: buyCount + sellCount + initialCount,
    buyCount,
    sellCount,
    initialCount,
    totalRealizedPnLTwd: roundByCurrency_(totalRealizedPnL, brokerCcy),
    txIds,
  };
}

/**
 * 計算單一帳戶的系統推算現金、目前帳戶現金與差異金額（委由單一對帳引擎計算）
 */
function computeBrokerCashDiffForServer_(ss, fundRow, usdTwd) {
  const funds = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.FUNDS));
  const holdings = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.HOLDINGS)).map((h) => {
    const brokerCcy = getBrokerCurrency_(funds, h['券商']);
    const buyFee = getHoldingBuyFeeInCcy_(h, brokerCcy);
    const dividendTotal = getHoldingDividend_(h);
    return Object.assign({}, h, {
      買進手續費: buyFee,
      buyFee,
      累計除權息金額: dividendTotal,
      dividendTotal,
    });
  });
  const transactions = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.TRANSACTIONS));
  const cashflows = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.CASHFLOWS));
  const pledges = readSheetObjects_(ss.getSheetByName(SHEET_NAMES.PLEDGES));
  const snap = computeBrokerAccountSnapshot_(fundRow, holdings, transactions, cashflows, pledges, usdTwd);
  return {
    currency: snap.currency,
    systemCash: snap.isLiabilityAccount ? null : snap.nativeSystemCash,
    currentAccountCashNative: snap.nativeCurrentCash,
    currentAccountCashTwd: snap.currentAccountCashTwd,
    targetCash: snap.initialCash,
    diff: snap.reconcileDiff,
    snapshot: snap,
  };
}

/**
 * 需求 8：當持股/交易/流水/質押/帳戶變動後，若處於藍色略過狀態的帳戶其最新差異金額已改變，自動解除略過並恢復紅燈警示
 */
function autoResetSkippedFundsIfDiffChanged_(ss, targetBrokers) {
  const fundsSheet = ss.getSheetByName(SHEET_NAMES.FUNDS);
  if (!fundsSheet) return;
  const rows = readSheetObjects_(fundsSheet);
  if (rows.length === 0) return;

  const usdTwd = getUsdTwdRate_(fundsSheet, []);
  const filterSet = Array.isArray(targetBrokers) && targetBrokers.length > 0 ? {} : null;
  if (filterSet) {
    targetBrokers.forEach((b) => { if (b) filterSet[String(b).trim()] = true; });
  }

  rows.forEach((f) => {
    const broker = String(f['券商'] || '').trim();
    if (!broker) return;
    if (filterSet && !filterSet[broker]) return;
    if (!isTruthyFlag_(f['略過狀態'])) return;

    const { diff, currency } = computeBrokerCashDiffForServer_(ss, f, usdTwd);
    if (diff === null) return; // 期初僅略過、尚未填現金則保留藍色略過直到有金額可供比對

    const tol = getCurrencyTolerance_(currency);
    const oldSkippedDiff = parseNumber_(f['已略過差異金額']);
    if (diff === 0 || oldSkippedDiff === null || Math.abs(oldSkippedDiff - diff) > tol) {
      updateRowByObject_(fundsSheet, f._rowIndex, {
        略過狀態: false,
        已略過差異金額: '',
      });
    }
  });
}


// ============================================================================
// 6. 通用表頭動態讀寫與 CRUD 引擎（相容欄位升級前後）
// ============================================================================

function getSheetHeaders_(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const raw = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const headers = [];
  for (let i = 0; i < raw.length; i++) {
    const h = String(raw[i] || '').trim();
    if (h) headers.push(h);
    else break; // 遇右側空白即止（避免讀取 Z 欄匯率標籤）
  }
  return headers;
}

function getHeaderMap_(sheet) {
  const headers = getSheetHeaders_(sheet);
  const map = {};
  headers.forEach((h, idx) => { map[h] = idx; });
  return map;
}

function setColFormatIfPresent_(sheet, colMap, headerName, maxRows, fmt) {
  if (colMap[headerName] === undefined || maxRows < 2) return;
  sheet.getRange(2, colMap[headerName] + 1, maxRows - 1, 1).setNumberFormat(fmt);
}

function readSheetObjects_(sheet, textCols) {
  if (!sheet) return [];
  const headers = getSheetHeaders_(sheet);
  if (headers.length === 0) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const range = sheet.getRange(2, 1, lastRow - 1, headers.length);
  const raw = range.getValues();
  const forceTextSet = Array.isArray(textCols) && textCols.length > 0 ? new Set(textCols) : null;
  let displayRaw = null;
  if (forceTextSet && typeof range.getDisplayValues === 'function') {
    try {
      displayRaw = range.getDisplayValues();
    } catch (_) {
      displayRaw = null;
    }
  }

  const result = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    let hasContent = false;
    for (let c = 0; c < headers.length; c++) {
      if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
        hasContent = true;
        break;
      }
    }
    if (hasContent) {
      const obj = rowArrayToObject_(headers, row, i + 2);
      if (forceTextSet) {
        const dispRow = displayRaw && displayRaw[i];
        forceTextSet.forEach((colName) => {
          if (obj[colName] === undefined) return;
          const dVal = dispRow ? dispRow[headers.indexOf(colName)] : undefined;
          const chosen = (dVal !== undefined && dVal !== null && dVal !== '') ? dVal : obj[colName];
          obj[colName] = chosen === null || chosen === undefined ? '' : String(chosen).trim();
        });
      }
      result.push(obj);
    }
  }
  return result;
}

function updateRowByObject_(sheet, rowIndex, patchObj) {
  const headers = getSheetHeaders_(sheet);
  const current = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];
  const merged = Object.assign(rowArrayToObject_(headers, current, rowIndex), patchObj);
  const out = headers.map((h) => (merged[h] !== undefined ? merged[h] : ''));
  sheet.getRange(rowIndex, 1, 1, headers.length).setValues([out]);
}

function parseSortOrderValue_(val) {
  if (val === '' || val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function handleSaveSortOrder_(ss, body) {
  const rawTarget = String(body.target || '').trim().toLowerCase();
  const isAccounts = rawTarget === 'accounts' || rawTarget === 'funds' || rawTarget === 'brokers';
  const isStrategies = rawTarget === 'strategies';
  if (!isAccounts && !isStrategies) {
    throw new Error('不支援的排序目標：' + rawTarget);
  }

  const orderList = Array.isArray(body.orderList) ? body.orderList : [];
  if (orderList.length === 0) {
    return { target: isAccounts ? 'accounts' : 'strategies', updatedCount: 0 };
  }

  const sheetName = isAccounts ? SHEET_NAMES.FUNDS : SHEET_NAMES.STRATEGIES;
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    return { target: isAccounts ? 'accounts' : 'strategies', updatedCount: 0 };
  }

  ensureSheetColumnsSafely_(sheet, HEADERS[sheetName]);
  const colMap = getHeaderMap_(sheet);
  const sortColIdx = colMap['排序'];
  if (sortColIdx === undefined) {
    throw new Error(sheetName + ' 缺少「排序」欄位');
  }

  const textCols = isStrategies ? ['策略名稱', 'ID'] : ['券商'];
  const rows = readSheetObjects_(sheet, textCols);
  if (rows.length === 0) {
    return { target: isAccounts ? 'accounts' : 'strategies', updatedCount: 0 };
  }

  // 建立唯一順序表（保持傳入順序，強制轉字串去空白）
  const seenKeys = new Set();
  const cleanOrder = [];
  orderList.forEach((rawKey) => {
    const k = String(rawKey !== undefined && rawKey !== null ? rawKey : '').trim();
    if (!k || seenKeys.has(k)) return;
    seenKeys.add(k);
    cleanOrder.push(k);
  });

  const orderRank = {};
  cleanOrder.forEach((k, idx) => {
    orderRank[k] = idx + 1;
  });

  const matchedRowIndexes = new Set();
  let updatedCount = 0;

  rows.forEach((r) => {
    const nameKey = isAccounts
      ? String(r['券商'] !== undefined && r['券商'] !== null ? r['券商'] : '').trim()
      : String(r['策略名稱'] !== undefined && r['策略名稱'] !== null ? r['策略名稱'] : '').trim();
    const idKey = isStrategies && r['ID'] !== undefined && r['ID'] !== null
      ? String(r['ID']).trim()
      : '';

    let rank = null;
    if (idKey && orderRank[idKey] !== undefined) {
      rank = orderRank[idKey];
    } else if (nameKey && orderRank[nameKey] !== undefined) {
      rank = orderRank[nameKey];
    }

    if (rank !== null) {
      const cell = sheet.getRange(r._rowIndex, sortColIdx + 1);
      cell.setNumberFormat('0');
      cell.setValue(rank);
      matchedRowIndexes.add(r._rowIndex);
      updatedCount++;
    }
  });

  // 未出現在 orderList 中的既有列（例如並行新增項目）接在最後端
  let tailRank = cleanOrder.length;
  rows.forEach((r) => {
    if (matchedRowIndexes.has(r._rowIndex)) return;
    tailRank++;
    const cell = sheet.getRange(r._rowIndex, sortColIdx + 1);
    cell.setNumberFormat('0');
    cell.setValue(tailRank);
  });

  return {
    target: isAccounts ? 'accounts' : 'strategies',
    updatedCount,
    orderList: cleanOrder,
  };
}

// ============================================================================
// 均線技術快取（9_均線技術快取）與均線策略規則（10_均線策略規則）引擎
// ============================================================================

const MA_PERIODS_ = [5, 10, 20, 60, 120, 240];
const MA_CROSS_PAIRS_ = [[5, 10], [5, 20], [10, 20], [20, 60], [60, 240]];

function setupMaCacheFormatting_(sheet) {
  if (!sheet) return;
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 200);
  setColFormatIfPresent_(sheet, colMap, '代號', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '市場', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '最新收盤日', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '最新收盤價', maxRows, '#,##0.##');
  setColFormatIfPresent_(sheet, colMap, '前一日收盤價', maxRows, '#,##0.##');
  MA_PERIODS_.forEach((p) => {
    setColFormatIfPresent_(sheet, colMap, `MA${p}`, maxRows, '#,##0.##');
  });
  setColFormatIfPresent_(sheet, colMap, '均線排列狀態', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '更新時間', maxRows, '@');
}

function setupMaRulesFormatting_(sheet) {
  if (!sheet) return;
  const colMap = getHeaderMap_(sheet);
  const maxRows = Math.max(sheet.getMaxRows(), 200);
  setColFormatIfPresent_(sheet, colMap, '規則ID', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '套用範圍', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '目標對象', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '條件類型', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '警示等級', maxRows, '@');
  setColFormatIfPresent_(sheet, colMap, '建立時間', maxRows, '@');
}

function calcSimpleMaAt_(closes, endIdx, period) {
  if (!Array.isArray(closes) || endIdx < period - 1 || endIdx >= closes.length) return null;
  let sum = 0;
  for (let i = endIdx - period + 1; i <= endIdx; i++) {
    const v = closes[i];
    if (!Number.isFinite(v) || v <= 0) return null;
    sum += v;
  }
  return sum / period;
}

/**
 * 純計算函式：由排序後的 { date, close } 未還原收盤點陣列計算 6 條均線、斜率、交叉與排列狀態
 */
function computeMovingAveragesFromCloses_(symbol, market, validPoints) {
  const isUS = isUSMarket_(market);
  const cleanSym = normalizeSymbol_(symbol, isUS ? 'US' : 'TW').toUpperCase();
  const points = (validPoints || [])
    .filter((p) => p && Number.isFinite(Number(p.close)) && Number(p.close) > 0)
    .map((p) => ({ date: String(p.date || '').trim(), close: Number(p.close) }));

  if (points.length === 0) return null;

  const closes = points.map((p) => p.close);
  const lastIdx = closes.length - 1;
  const prevIdx = closes.length - 2;
  const latestClose = roundTo_(closes[lastIdx], 2);
  const prevClose = prevIdx >= 0 ? roundTo_(closes[prevIdx], 2) : null;
  const latestDate = points[lastIdx].date || '';

  const maToday = {};
  const maPrev = {};
  const slopes = {};

  MA_PERIODS_.forEach((p) => {
    const tVal = calcSimpleMaAt_(closes, lastIdx, p);
    const pVal = prevIdx >= 0 ? calcSimpleMaAt_(closes, prevIdx, p) : null;
    maToday[p] = tVal !== null ? roundTo_(tVal, 2) : null;
    maPrev[p] = pVal !== null ? roundTo_(pVal, 2) : null;
    if (tVal !== null && pVal !== null && pVal > 0) {
      const pct = ((tVal - pVal) / pVal) * 100;
      slopes[String(p)] = pct > 0.05 ? 'up' : (pct < -0.05 ? 'down' : 'flat');
    } else {
      slopes[String(p)] = null;
    }
  });

  const crosses = {};
  MA_CROSS_PAIRS_.forEach(([shortP, longP]) => {
    const tS = calcSimpleMaAt_(closes, lastIdx, shortP);
    const tL = calcSimpleMaAt_(closes, lastIdx, longP);
    const pS = prevIdx >= 0 ? calcSimpleMaAt_(closes, prevIdx, shortP) : null;
    const pL = prevIdx >= 0 ? calcSimpleMaAt_(closes, prevIdx, longP) : null;
    const key = `${shortP}_${longP}`;
    if (tS !== null && tL !== null && pS !== null && pL !== null) {
      if (pS <= pL && tS > tL) crosses[key] = 'golden';
      else if (pS >= pL && tS < tL) crosses[key] = 'dead';
      else crosses[key] = null;
    } else {
      crosses[key] = null;
    }
  });

  MA_PERIODS_.forEach((p) => {
    const tM = calcSimpleMaAt_(closes, lastIdx, p);
    const pM = prevIdx >= 0 ? calcSimpleMaAt_(closes, prevIdx, p) : null;
    const key = `price_${p}`;
    if (tM !== null && pM !== null && prevIdx >= 0) {
      const cPrev = closes[prevIdx];
      const cToday = closes[lastIdx];
      if (cPrev <= pM && cToday > tM) crosses[key] = 'above';
      else if (cPrev >= pM && cToday < tM) crosses[key] = 'below';
      else crosses[key] = null;
    } else {
      crosses[key] = null;
    }
  });

  let alignment = 'neutral';
  if (maToday[5] !== null && maToday[10] !== null && maToday[20] !== null && maToday[60] !== null) {
    if (maToday[5] > maToday[10] && maToday[10] > maToday[20] && maToday[20] > maToday[60] && closes[lastIdx] >= maToday[20]) {
      alignment = 'bull';
    } else if (maToday[5] < maToday[10] && maToday[10] < maToday[20] && maToday[20] < maToday[60]) {
      alignment = 'bear';
    }
  }

  return {
    代號: cleanSym,
    市場: isUS ? 'US' : 'TW',
    最新收盤日: latestDate,
    最新收盤價: latestClose,
    前一日收盤價: prevClose !== null ? prevClose : '',
    MA5: maToday[5] !== null ? maToday[5] : '',
    MA10: maToday[10] !== null ? maToday[10] : '',
    MA20: maToday[20] !== null ? maToday[20] : '',
    MA60: maToday[60] !== null ? maToday[60] : '',
    MA120: maToday[120] !== null ? maToday[120] : '',
    MA240: maToday[240] !== null ? maToday[240] : '',
    MA斜率JSON: JSON.stringify(slopes),
    MA交叉JSON: JSON.stringify(crosses),
    均線排列狀態: alignment,
    更新時間: getNowDateTimeString_(),
    slopes,
    crosses,
  };
}

function fetchSymbolMovingAverages_(symbol, market) {
  const isUS = isUSMarket_(market);
  const sym = normalizeSymbol_(symbol, isUS ? 'US' : 'TW').toUpperCase();
  if (!sym) return null;

  const candidates = isUS ? [toYahooUsSymbol_(sym)] : [`${sym}.TW`, `${sym}.TWO`];
  const tz = isUS ? US_TIMEZONE : TIMEZONE;

  for (let i = 0; i < candidates.length; i++) {
    const yahooSym = candidates[i];
    if (!yahooSym) continue;
    const json = fetchJsonWithRetry(buildYahooChartUrl_(yahooSym, '2y', '1d'));
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result) continue;

    const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
    const closesRaw = (result.indicators && result.indicators.quote && result.indicators.quote[0] && result.indicators.quote[0].close) || [];
    const byDate = new Map();
    for (let k = 0; k < closesRaw.length; k++) {
      const c = parseNumber_(closesRaw[k]);
      if (!isValidPositiveNumber_(c)) continue;
      const ts = Number(timestamps[k]);
      const dateStr = Number.isFinite(ts) && ts > 0
        ? Utilities.formatDate(new Date(ts * 1000), tz, 'yyyy-MM-dd')
        : '';
      if (dateStr) {
        byDate.set(dateStr, c);
      }
    }
    const validPoints = Array.from(byDate.entries())
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([date, close]) => ({ date, close }));

    if (validPoints.length === 0) continue;
    const computed = computeMovingAveragesFromCloses_(sym, isUS ? 'US' : 'TW', validPoints);
    if (computed) return computed;
  }

  return null;
}

function readMaCacheMap_(ss) {
  const sheet = ss.getSheetByName(SHEET_NAMES.MA_CACHE);
  if (!sheet) return {};
  const rows = readSheetObjects_(sheet, ['代號', '市場', '最新收盤日', '更新時間']);
  const map = {};
  rows.forEach((r) => {
    const sym = String(r['代號'] !== undefined && r['代號'] !== null ? r['代號'] : '').trim().toUpperCase();
    if (!sym) return;
    const slopes = safeJsonParse_(r['MA斜率JSON'], {});
    const crosses = safeJsonParse_(r['MA交叉JSON'], {});
    map[sym] = Object.assign({}, r, {
      代號: sym,
      市場: String(r['市場'] || 'TW').trim().toUpperCase(),
      最新收盤日: String(r['最新收盤日'] || '').trim(),
      最新收盤價: parseNumber_(r['最新收盤價']),
      前一日收盤價: parseNumber_(r['前一日收盤價']),
      MA5: parseNumber_(r['MA5']),
      MA10: parseNumber_(r['MA10']),
      MA20: parseNumber_(r['MA20']),
      MA60: parseNumber_(r['MA60']),
      MA120: parseNumber_(r['MA120']),
      MA240: parseNumber_(r['MA240']),
      slopes: (slopes && typeof slopes === 'object') ? slopes : {},
      crosses: (crosses && typeof crosses === 'object') ? crosses : {},
      均線排列狀態: String(r['均線排列狀態'] || 'neutral').trim(),
      更新時間: String(r['更新時間'] || '').trim(),
    });
  });
  return map;
}

function readMaRulesList_(ss) {
  const sheet = ss.getSheetByName(SHEET_NAMES.MA_RULES);
  if (!sheet) return [];
  return readSheetObjects_(sheet, ['規則ID', '套用範圍', '目標對象', '規則名稱', '條件類型', '警示等級', '行動備註', '建立時間'])
    .map((r) => ({
      _rowIndex: r._rowIndex,
      規則ID: String(r['規則ID'] !== undefined && r['規則ID'] !== null ? r['規則ID'] : '').trim(),
      套用範圍: String(r['套用範圍'] || 'strategy').trim().toLowerCase(),
      目標對象: String(r['目標對象'] !== undefined && r['目標對象'] !== null ? r['目標對象'] : '').trim(),
      規則名稱: String(r['規則名稱'] || '').trim(),
      條件類型: String(r['條件類型'] || 'price_below_ma').trim(),
      主均線: Number(r['主均線']) || 20,
      次均線: r['次均線'] !== '' && r['次均線'] !== null && r['次均線'] !== undefined ? Number(r['次均線']) : '',
      門檻數值: r['門檻數值'] !== '' && r['門檻數值'] !== null && r['門檻數值'] !== undefined ? Number(r['門檻數值']) : '',
      警示等級: String(r['警示等級'] || 'warn').trim().toLowerCase(),
      行動備註: String(r['行動備註'] || '').trim(),
      啟用: r['啟用'] === '' || r['啟用'] === undefined || r['啟用'] === null ? true : isTruthyFlag_(r['啟用']),
      建立時間: String(r['建立時間'] || '').trim(),
    }))
    .filter((r) => r['規則ID'] !== '' || r['規則名稱'] !== '');
}

function upsertMaCacheRows_(sheet, records) {
  if (!sheet || !Array.isArray(records) || records.length === 0) return 0;
  ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.MA_CACHE]);
  const headers = getSheetHeaders_(sheet);
  const existing = readSheetObjects_(sheet, ['代號', '最新收盤日']);
  const indexBySym = {};
  existing.forEach((row, idx) => {
    const k = String(row['代號'] || '').trim().toUpperCase();
    if (k) indexBySym[k] = idx;
  });

  records.forEach((rec) => {
    const sym = String(rec['代號'] || '').trim().toUpperCase();
    if (!sym) return;
    if (indexBySym[sym] !== undefined) {
      existing[indexBySym[sym]] = Object.assign({}, existing[indexBySym[sym]], rec, { 代號: sym });
    } else {
      indexBySym[sym] = existing.length;
      existing.push(Object.assign({}, rec, { 代號: sym }));
    }
  });

  const matrix = existing.map((obj) => headers.map((h) => (obj[h] !== undefined && obj[h] !== null ? obj[h] : '')));
  if (matrix.length > 0) {
    const colMap = getHeaderMap_(sheet);
    setColFormatIfPresent_(sheet, colMap, '代號', matrix.length + 1, '@');
    setColFormatIfPresent_(sheet, colMap, '最新收盤日', matrix.length + 1, '@');
    setColFormatIfPresent_(sheet, colMap, '更新時間', matrix.length + 1, '@');
    sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
  }
  return records.length;
}

function updateAllMovingAverages(options) {
  const opts = options || {};
  const needLock = !opts.skipLock;
  const lock = needLock ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(25000)) {
    throw new Error('系統忙碌中，請稍後重試更新均線快取。');
  }

  try {
    const startedAt = Date.now();
    const maxRuntimeMs = Number(opts.maxRuntimeMs) || 240000;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const cacheSheet = ss.getSheetByName(SHEET_NAMES.MA_CACHE) || ss.insertSheet(SHEET_NAMES.MA_CACHE);
    ensureSheetColumnsSafely_(cacheSheet, HEADERS[SHEET_NAMES.MA_CACHE]);
    setupMaCacheFormatting_(cacheSheet);

    const holdingsSheet = ss.getSheetByName(SHEET_NAMES.HOLDINGS);
    const holdings = holdingsSheet ? readSheetObjects_(holdingsSheet, ['代號']) : [];
    const rules = readMaRulesList_(ss);
    const holdingMarketMap = {};
    holdings.forEach((h) => {
      const sym = String(h['代號'] || '').trim().toUpperCase();
      if (!sym) return;
      holdingMarketMap[sym] = isUSMarket_(h['市場']) ? 'US' : 'TW';
    });

    const targetMap = new Map();
    if (Array.isArray(opts.symbols) && opts.symbols.length > 0) {
      opts.symbols.forEach((raw) => {
        const rawStr = String(raw !== undefined && raw !== null ? raw : '').trim().toUpperCase();
        if (!rawStr) return;
        const mkt = holdingMarketMap[rawStr] || (/^\d{4,6}[A-Z]?$/.test(rawStr) ? 'TW' : 'US');
        const cleanSym = normalizeSymbol_(rawStr, mkt).toUpperCase();
        if (cleanSym && !targetMap.has(cleanSym)) {
          targetMap.set(cleanSym, mkt);
        }
      });
    } else {
      holdings.forEach((h) => {
        const tradeType = String(h['交易類型'] || '現股').trim();
        if (tradeType === '期貨' || tradeType === '選擇權') return;
        const mkt = isUSMarket_(h['市場']) ? 'US' : 'TW';
        const sym = normalizeSymbol_(h['代號'], mkt).toUpperCase();
        if (sym && !targetMap.has(sym)) targetMap.set(sym, mkt);
      });
      rules.forEach((r) => {
        if (r['套用範圍'] !== 'symbol') return;
        const rawSym = String(r['目標對象'] || '').trim().toUpperCase();
        if (!rawSym) return;
        const mkt = holdingMarketMap[rawSym] || (/^\d{4,6}[A-Z]?$/.test(rawSym) ? 'TW' : 'US');
        const sym = normalizeSymbol_(rawSym, mkt).toUpperCase();
        if (sym && !targetMap.has(sym)) targetMap.set(sym, mkt);
      });
    }

    const targets = Array.from(targetMap.entries());
    const updatedRecords = [];
    const failedSymbols = [];
    let partial = false;

    for (let i = 0; i < targets.length; i++) {
      if (i > 0 && (Date.now() - startedAt) >= maxRuntimeMs) {
        partial = true;
        break;
      }
      const [sym, mkt] = targets[i];
      try {
        const rec = fetchSymbolMovingAverages_(sym, mkt);
        if (rec) {
          updatedRecords.push(rec);
        } else {
          failedSymbols.push(sym);
        }
      } catch (err) {
        failedSymbols.push(sym);
        Logger.log(`[WARN] fetchSymbolMovingAverages_ ${sym} (${mkt}) 失敗: ${err.message}`);
      }
      if (i < targets.length - 1 && typeof Utilities.sleep === 'function') {
        Utilities.sleep(150);
      }
    }

    if (updatedRecords.length > 0) {
      upsertMaCacheRows_(cacheSheet, updatedRecords);
    }

    SpreadsheetApp.flush();
    clearDashboardCache_();
    return {
      ok: true,
      updatedCount: updatedRecords.length,
      totalTargets: targets.length,
      partial,
      failedSymbols,
      maCache: readMaCacheMap_(ss),
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

function handleSaveMaRule_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.MA_RULES) || ss.insertSheet(SHEET_NAMES.MA_RULES);
  ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.MA_RULES]);
  setupMaRulesFormatting_(sheet);
  const headers = getSheetHeaders_(sheet);
  const raw = (body && body.data) ? body.data : (body || {});

  const scope = String(raw['套用範圍'] || raw.scope || 'strategy').trim().toLowerCase() === 'symbol' ? 'symbol' : 'strategy';
  const rawTarget = String(raw['目標對象'] !== undefined ? raw['目標對象'] : (raw.target || '')).trim();
  const target = scope === 'symbol' ? normalizeSymbol_(rawTarget, /^\d{4,6}[A-Z]?$/i.test(rawTarget) ? 'TW' : 'US').toUpperCase() : rawTarget;
  const ruleName = String(raw['規則名稱'] || raw.name || '').trim();
  if (!target) throw new Error('請指定規則的目標對象（策略或股票代號）');
  if (!ruleName) throw new Error('請輸入規則名稱');

  const reqId = String(raw['規則ID'] !== undefined ? raw['規則ID'] : (body.id !== undefined ? body.id : '')).trim();
  const existing = readSheetObjects_(sheet, ['規則ID', '套用範圍', '目標對象']);
  const hit = reqId
    ? existing.find((r) => String(r['規則ID'] || '').trim() === reqId)
    : null;

  const ruleId = hit
    ? String(hit['規則ID']).trim()
    : (reqId || ('MAR-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase()));

  const recordObj = {
    規則ID: ruleId,
    套用範圍: scope,
    目標對象: target,
    規則名稱: ruleName,
    條件類型: String(raw['條件類型'] || raw.condition || 'price_below_ma').trim(),
    主均線: Number(raw['主均線'] !== undefined ? raw['主均線'] : (raw.mainMa || 20)) || 20,
    次均線: raw['次均線'] !== undefined && raw['次均線'] !== '' && raw['次均線'] !== null
      ? Number(raw['次均線'])
      : (raw.subMa !== undefined && raw.subMa !== '' && raw.subMa !== null ? Number(raw.subMa) : ''),
    門檻數值: raw['門檻數值'] !== undefined && raw['門檻數值'] !== '' && raw['門檻數值'] !== null
      ? Number(raw['門檻數值'])
      : (raw.threshold !== undefined && raw.threshold !== '' && raw.threshold !== null ? Number(raw.threshold) : ''),
    警示等級: String(raw['警示等級'] || raw.level || 'warn').trim().toLowerCase(),
    行動備註: String(raw['行動備註'] !== undefined ? raw['行動備註'] : (raw.note || '')).trim(),
    啟用: raw['啟用'] !== undefined ? isTruthyFlag_(raw['啟用']) : (raw.enabled !== undefined ? isTruthyFlag_(raw.enabled) : true),
    建立時間: hit && hit['建立時間'] ? String(hit['建立時間']).trim() : getNowDateTimeString_(),
  };

  const targetRow = hit ? hit._rowIndex : (existing.length > 0 ? existing[existing.length - 1]._rowIndex + 1 : 2);
  const colMap = getHeaderMap_(sheet);
  if (colMap['規則ID'] !== undefined) sheet.getRange(targetRow, colMap['規則ID'] + 1).setNumberFormat('@');
  if (colMap['套用範圍'] !== undefined) sheet.getRange(targetRow, colMap['套用範圍'] + 1).setNumberFormat('@');
  if (colMap['目標對象'] !== undefined) sheet.getRange(targetRow, colMap['目標對象'] + 1).setNumberFormat('@');
  const rowValues = headers.map((h) => (recordObj[h] !== undefined && recordObj[h] !== null ? recordObj[h] : ''));
  sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);

  return {
    rule: recordObj,
    maRules: readMaRulesList_(ss),
  };
}

function handleDeleteMaRule_(ss, body) {
  const sheet = ss.getSheetByName(SHEET_NAMES.MA_RULES);
  if (!sheet) return { deleted: false, maRules: [] };
  const targetId = String(body.id !== undefined ? body.id : (body.ruleId !== undefined ? body.ruleId : '')).trim();
  if (!targetId) throw new Error('缺少要刪除的規則ID');

  const existing = readSheetObjects_(sheet, ['規則ID']);
  const hit = existing.find((r) => String(r['規則ID'] || '').trim() === targetId);
  if (!hit) {
    throw new Error('找不到該均線規則：' + targetId);
  }
  sheet.deleteRow(hit._rowIndex);
  return {
    deleted: true,
    deletedRuleId: targetId,
    maRules: readMaRulesList_(ss),
  };
}

function handleCreateRow_(sheet, sheetName, data) {
  if (sheetName === SHEET_NAMES.FUNDS || sheetName === SHEET_NAMES.STRATEGIES) {
    ensureSheetColumnsSafely_(sheet, HEADERS[sheetName]);
  }
  const headers = getSheetHeaders_(sheet);
  const textCols = sheetName === SHEET_NAMES.STRATEGIES ? ['策略名稱', 'ID'] : null;
  const existing = readSheetObjects_(sheet, textCols);
  const nextRow = existing.length > 0 ? existing[existing.length - 1]._rowIndex + 1 : 2;

  const normalized = normalizeWriteData_(sheetName, data, true);
  if (sheetName === SHEET_NAMES.FUNDS || sheetName === SHEET_NAMES.STRATEGIES) {
    const rawSort = normalized['排序'];
    if (rawSort === '' || rawSort === null || rawSort === undefined || !Number.isFinite(Number(rawSort))) {
      let maxSort = 0;
      existing.forEach((r) => {
        const s = parseSortOrderValue_(r['排序']);
        if (s !== null && s > maxSort) maxSort = s;
      });
      if (maxSort === 0 && existing.length > 0) maxSort = existing.length;
      normalized['排序'] = maxSort + 1;
    } else {
      normalized['排序'] = Number(rawSort);
    }
  }
  const rowValues = headers.map((h) => (normalized[h] !== undefined ? normalized[h] : ''));

  applyTextFormatsBeforeWrite_(sheet, sheetName, nextRow);
  sheet.getRange(nextRow, 1, 1, headers.length).setValues([rowValues]);
  maybeInjectUSFormula_(sheet, sheetName, nextRow, normalized);

  const outRecord = rowArrayToObject_(headers, rowValues, nextRow);
  if (sheetName === SHEET_NAMES.FUNDS || sheetName === SHEET_NAMES.STRATEGIES) {
    outRecord.sortOrder = parseSortOrderValue_(outRecord['排序']);
  }
  return { rowIndex: nextRow, record: outRecord };
}

function handleUpdateRow_(sheet, sheetName, body) {
  if (sheetName === SHEET_NAMES.HOLDINGS) {
    ensureSheetColumnsSafely_(sheet, HEADERS[SHEET_NAMES.HOLDINGS]);
  }
  const headers = getSheetHeaders_(sheet);
  const targetRowIndex = resolveTargetRowIndex_(sheet, sheetName, body);
  if (!targetRowIndex) throw new Error('找不到要修改的資料列');

  const currentValues = sheet.getRange(targetRowIndex, 1, 1, headers.length).getValues()[0];
  const currentObj = rowArrayToObject_(headers, currentValues, targetRowIndex);
  const patchData = body.data || {};
  const merged = Object.assign({}, currentObj, patchData);

  if (sheetName === SHEET_NAMES.HOLDINGS) {
    const parentSs = sheet.getParent ? sheet.getParent() : SpreadsheetApp.getActiveSpreadsheet();
    const fundsSheet = parentSs ? parentSs.getSheetByName(SHEET_NAMES.FUNDS) : null;
    const fundsRows = fundsSheet ? readSheetObjects_(fundsSheet) : [];
    const brokerCcy = getBrokerCurrency_(fundsRows, merged['券商']);
    const rawFee = patchData['買進手續費'] !== undefined && patchData['買進手續費'] !== ''
      ? patchData['買進手續費']
      : (body.buyFee !== undefined && body.buyFee !== '' ? body.buyFee : currentObj['買進手續費']);
    const buyFeeInCcy = Math.max(0, roundByCurrency_(parseNumber_(rawFee) || 0, brokerCcy));
    merged['買進手續費'] = buyFeeInCcy;

    const rawDiv = patchData['累計除權息金額'] !== undefined && patchData['累計除權息金額'] !== ''
      ? patchData['累計除權息金額']
      : (body.dividendTotal !== undefined && body.dividendTotal !== '' ? body.dividendTotal : currentObj['累計除權息金額']);
    merged['累計除權息金額'] = Math.max(0, roundTo_(parseNumber_(rawDiv) || 0, 2));

    if (patchData['實付總成本'] === undefined || patchData['實付總成本'] === '') {
      const usdTwd = fundsSheet ? getUsdTwdRate_(fundsSheet, []) : 32.0;
      merged['實付總成本'] = roundByCurrency_(computeHoldingCapitalOutlayInCcy_(merged, brokerCcy, usdTwd) + buyFeeInCcy, brokerCcy);
    }
  }

  const normalized = normalizeWriteData_(sheetName, merged, false);

  const updatedValues = headers.map((h) => (normalized[h] !== undefined ? normalized[h] : ''));
  applyTextFormatsBeforeWrite_(sheet, sheetName, targetRowIndex);
  sheet.getRange(targetRowIndex, 1, 1, headers.length).setValues([updatedValues]);

  if (body.data && (body.data['代號'] !== undefined || body.data['市場'] !== undefined)) {
    maybeInjectUSFormula_(sheet, sheetName, targetRowIndex, normalized);
  }

  const outRecord = rowArrayToObject_(headers, updatedValues, targetRowIndex);
  if (sheetName === SHEET_NAMES.HOLDINGS) {
    outRecord.buyFee = getHoldingBuyFeeTwd_(outRecord);
    outRecord.dividendTotal = getHoldingDividend_(outRecord);
  }
  return { rowIndex: targetRowIndex, record: outRecord };
}

function handleDeleteRow_(sheet, sheetName, body) {
  const headers = getSheetHeaders_(sheet);
  const targetRowIndex = resolveTargetRowIndex_(sheet, sheetName, body);
  if (!targetRowIndex) throw new Error('找不到要刪除的資料列');

  if (sheetName === SHEET_NAMES.FUNDS) {
    // 只重排左側資料欄，保護 Z1/Z2 即時匯率公式
    const rows = readSheetObjects_(sheet);
    const remaining = rows
      .filter((r) => r._rowIndex !== targetRowIndex)
      .map((r) => headers.map((h) => (r[h] !== undefined ? r[h] : '')));
    const maxRow = rows.length > 0 ? rows[rows.length - 1]._rowIndex : targetRowIndex;

    if (maxRow >= 2) {
      sheet.getRange(2, 1, maxRow - 1, headers.length).clearContent();
    }
    if (remaining.length > 0) {
      sheet.getRange(2, 1, remaining.length, headers.length).setValues(remaining);
    }
  } else {
    sheet.deleteRow(targetRowIndex);
  }

  return { deletedRowIndex: targetRowIndex };
}

function handleBatchUpsertRows_(sheet, sheetName, inputRows) {
  if (!Array.isArray(inputRows) || inputRows.length === 0) {
    throw new Error('batchUpsert 需要非空的資料陣列');
  }

  const headers = getSheetHeaders_(sheet);
  const keyField = getSheetPrimaryKeyField_(sheetName);
  const existing = readSheetObjects_(sheet);

  const indexByKey = {};
  existing.forEach((obj, idx) => {
    const k = String(obj[keyField] || '').trim().toUpperCase();
    if (k) indexByKey[k] = idx;
  });

  let inserted = 0;
  let updated = 0;

  for (let i = 0; i < inputRows.length; i++) {
    const item = inputRows[i] || {};
    const keyVal = String(item[keyField] || '').trim().toUpperCase();
    const existIdx = keyVal ? indexByKey[keyVal] : undefined;

    if (existIdx !== undefined) {
      const prevObj = existing[existIdx];
      const isLocked = sheetName === SHEET_NAMES.SECTORS
        && isManualCategoryLocked_(prevObj['手動鎖定分類']);
      const patch = Object.assign({}, item);
      if (isLocked && patch['手動鎖定分類'] === undefined) {
        delete patch['大分類'];
        delete patch['細項分類'];
      }
      existing[existIdx] = normalizeWriteData_(sheetName, Object.assign({}, prevObj, patch), false);
      updated++;
    } else {
      const created = normalizeWriteData_(sheetName, item, true);
      if (keyVal) indexByKey[keyVal] = existing.length;
      existing.push(created);
      inserted++;
    }
  }

  const matrix = existing.map((obj) => headers.map((h) => (obj[h] !== undefined ? obj[h] : '')));
  if (matrix.length > 0) {
    const colMap = getHeaderMap_(sheet);
    setColFormatIfPresent_(sheet, colMap, '代號', matrix.length + 1, '@');
    sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
  }

  return { totalProcessed: inputRows.length, inserted, updated };
}

function getSheetPrimaryKeyField_(sheetName) {
  const map = {
    [SHEET_NAMES.HOLDINGS]: 'ID',
    [SHEET_NAMES.FUNDS]: '券商',
    [SHEET_NAMES.NAV_HISTORY]: '日期',
    [SHEET_NAMES.STRATEGIES]: '策略名稱',
    [SHEET_NAMES.SECTORS]: '代號',
    [SHEET_NAMES.TRANSACTIONS]: 'ID',
    [SHEET_NAMES.BENCHMARKS]: '代號',
    [SHEET_NAMES.CASHFLOWS]: 'ID',
    [SHEET_NAMES.JOURNALS]: 'ID',
    [SHEET_NAMES.PLEDGES]: 'ID',
  };
  return map[sheetName];
}

function resolveTargetRowIndex_(sheet, sheetName, body) {
  const textCols = sheetName === SHEET_NAMES.STRATEGIES ? ['策略名稱', 'ID'] : null;
  const rows = readSheetObjects_(sheet, textCols);
  const explicitRow = Number(body.rowIndex);
  if (Number.isInteger(explicitRow) && explicitRow >= 2) {
    const hit = rows.find((r) => r._rowIndex === explicitRow);
    if (hit) return hit._rowIndex;
  }

  const keyField = getSheetPrimaryKeyField_(sheetName);
  const lookupKey = body.id !== undefined && body.id !== null
    ? String(body.id).trim()
    : (body.data && body.data[keyField] !== undefined && body.data[keyField] !== null ? String(body.data[keyField]).trim() : '');

  if (!lookupKey) return null;
  const found = rows.find((r) => String(r[keyField] !== undefined && r[keyField] !== null ? r[keyField] : '').trim() === lookupKey);
  return found ? found._rowIndex : null;
}

function normalizeWriteData_(sheetName, rawData, isCreate) {
  const data = Object.assign({}, rawData);

  if (sheetName === SHEET_NAMES.HOLDINGS) {
    if (isCreate && !String(data['ID'] || '').trim()) {
      data['ID'] = 'H-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    }
    if (data['代號'] !== undefined) {
      data['代號'] = String(data['代號'] ?? '').trim().toUpperCase();
    }
    if (data['採用策略'] !== undefined) {
      data['採用策略'] = String(data['採用策略'] ?? '').trim();
    }
    if (data['智慧單參數JSON'] !== undefined && typeof data['智慧單參數JSON'] !== 'string') {
      data['智慧單參數JSON'] = JSON.stringify(data['智慧單參數JSON']);
    }

    const tradeType = String(data['交易類型'] || '現股').trim();
    const shares = Math.abs(parseNumber_(data['股數']) || 0);
    if (tradeType === '現股') {
      const pledgedFlag = isTruthyFlag_(data['是否質押']);
      const pledgedShares = pledgedFlag ? Math.max(0, parseNumber_(data['質押股數']) || 0) : 0;
      if (pledgedFlag && pledgedShares > shares + 1e-6) {
        throw new Error(`質押股數 (${pledgedShares}) 不可大於持有股數 (${shares})`);
      }
      data['是否質押'] = pledgedFlag;
      data['質押股數'] = pledgedFlag ? pledgedShares : 0;
    } else {
      data['是否質押'] = false;
      data['質押股數'] = 0;
    }

    data['更新時間'] = getNowDateTimeString_();
  }

  if (sheetName === SHEET_NAMES.FUNDS) {
    if (data['略過狀態'] !== undefined) {
      data['略過狀態'] = isTruthyFlag_(data['略過狀態']);
    }
    if (data['維持率警示水位%'] === undefined || data['維持率警示水位%'] === '') {
      if (isCreate) data['維持率警示水位%'] = 150;
    }
    data['幣別'] = normalizeCurrency_(data['幣別']);
    if (data['美股費率參數'] !== undefined) {
      const parsedParams = parseUsFeeParams_(data['美股費率參數'], data['美股單筆手續費']);
      data['美股費率參數'] = JSON.stringify(parsedParams);
      if (data['美股費率模式'] === 'flat') {
        data['美股單筆手續費'] = roundTo_(parsedParams.flatFee || 0, 2);
      }
    }
    if (data['美股費率模式'] !== undefined) {
      data['美股費率模式'] = normalizeUsFeeMode_(data['美股費率模式'], data['美股單筆手續費']);
    } else if (isCreate) {
      data['美股費率模式'] = (parseNumber_(data['美股單筆手續費']) || 0) > 0 ? 'flat' : 'zero';
    }
    if (data['啟用台幣複委託'] !== undefined) {
      data['啟用台幣複委託'] = data['幣別'] === 'TWD' ? isTruthyFlag_(data['啟用台幣複委託']) : false;
    } else if (isCreate) {
      data['啟用台幣複委託'] = false;
    }
    if (data['美股單筆手續費'] === undefined || data['美股單筆手續費'] === '') {
      data['美股單筆手續費'] = 0;
    } else {
      data['美股單筆手續費'] = Math.max(0, roundTo_(parseNumber_(data['美股單筆手續費']) || 0, 2));
    }
    if (data['初始本金'] !== undefined && data['總本金含貸款'] === undefined) {
      data['總本金含貸款'] = data['初始本金'];
    }
    if (data['初始已實現累積金額'] !== undefined && data['累計已實現損益'] === undefined) {
      data['累計已實現損益'] = data['初始已實現累積金額'];
    }
  }

  if (sheetName === SHEET_NAMES.PLEDGES) {
    if (isCreate && !String(data['ID'] || '').trim()) {
      data['ID'] = 'P-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    }
    if (data['擔保品明細JSON'] !== undefined && typeof data['擔保品明細JSON'] !== 'string') {
      data['擔保品明細JSON'] = JSON.stringify(data['擔保品明細JSON']);
    }
    if (data['資金入交割戶'] === undefined || data['資金入交割戶'] === '') {
      data['資金入交割戶'] = true;
    } else {
      data['資金入交割戶'] = isTruthyFlag_(data['資金入交割戶']);
    }
    if (!data['借款日期']) data['借款日期'] = getTodayString_();
  }

  if (sheetName === SHEET_NAMES.STRATEGIES) {
    if (data['ID'] !== undefined) {
      data['ID'] = String(data['ID'] !== null ? data['ID'] : '').trim();
    }
    if (data['策略名稱'] !== undefined) {
      data['策略名稱'] = String(data['策略名稱'] !== null ? data['策略名稱'] : '').trim();
    }
    if (data['買進前檢查項目JSON'] !== undefined && typeof data['買進前檢查項目JSON'] !== 'string') {
      data['買進前檢查項目JSON'] = JSON.stringify(data['買進前檢查項目JSON']);
    }
    if (data['階梯移動停利JSON'] !== undefined && typeof data['階梯移動停利JSON'] !== 'string') {
      data['階梯移動停利JSON'] = JSON.stringify(data['階梯移動停利JSON']);
    }
  }

  if (sheetName === SHEET_NAMES.SECTORS) {
    if (data['代號'] !== undefined) {
      data['代號'] = String(data['代號'] ?? '').trim().toUpperCase();
    }
    if (data['細項分類'] !== undefined && Array.isArray(data['細項分類'])) {
      data['細項分類'] = data['細項分類'].map((s) => String(s).trim()).filter(Boolean).join(', ');
    }
    if (data['近21日收盤紀錄'] !== undefined && Array.isArray(data['近21日收盤紀錄'])) {
      data['近21日收盤紀錄'] = data['近21日收盤紀錄'].join(',');
    }
  }

  if (sheetName === SHEET_NAMES.TRANSACTIONS) {
    if (isCreate && !String(data['ID'] || '').trim()) {
      data['ID'] = 'T-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    }
    if (data['策略'] !== undefined) {
      data['策略'] = String(data['策略'] !== null ? data['策略'] : '').trim();
    }
  }

  if (sheetName === SHEET_NAMES.CASHFLOWS) {
    if (isCreate && !String(data['ID'] || '').trim()) {
      data['ID'] = 'C-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    }
    if (!data['日期']) data['日期'] = getTodayString_();
    data['幣別'] = normalizeCurrency_(data['幣別']);
  }

  if (sheetName === SHEET_NAMES.JOURNALS) {
    if (isCreate && !String(data['ID'] || '').trim()) {
      data['ID'] = 'J-' + Utilities.formatDate(new Date(), TIMEZONE, 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    }
    if (!data['日期']) data['日期'] = getTodayString_();
    if (data['關聯標的代號'] !== undefined) {
      data['關聯標的代號'] = String(data['關聯標的代號']).trim().toUpperCase();
    }
    data['更新時間'] = getNowDateTimeString_();
  }

  return data;
}

function applyTextFormatsBeforeWrite_(sheet, sheetName, rowIndex) {
  const colMap = getHeaderMap_(sheet);
  if (colMap['ID'] !== undefined) sheet.getRange(rowIndex, colMap['ID'] + 1).setNumberFormat('@');
  if (colMap['代號'] !== undefined) sheet.getRange(rowIndex, colMap['代號'] + 1).setNumberFormat('@');
  if (colMap['策略名稱'] !== undefined) sheet.getRange(rowIndex, colMap['策略名稱'] + 1).setNumberFormat('@');
  if (colMap['採用策略'] !== undefined) sheet.getRange(rowIndex, colMap['採用策略'] + 1).setNumberFormat('@');
  if (colMap['策略'] !== undefined) sheet.getRange(rowIndex, colMap['策略'] + 1).setNumberFormat('@');
  if (colMap['日期'] !== undefined) sheet.getRange(rowIndex, colMap['日期'] + 1).setNumberFormat('@');
  if (colMap['借款日期'] !== undefined) sheet.getRange(rowIndex, colMap['借款日期'] + 1).setNumberFormat('@');
  if (colMap['最後更新日'] !== undefined) sheet.getRange(rowIndex, colMap['最後更新日'] + 1).setNumberFormat('@');
}

function maybeInjectUSFormula_(sheet, sheetName, rowIndex, data) {
  if (sheetName !== SHEET_NAMES.HOLDINGS) return;
  if (!isUSMarket_(data['市場']) || !data['代號']) return;
  if (isValidPositiveNumber_(parseNumber_(data['現價']))) return;

  const colMap = getHeaderMap_(sheet);
  const sym = normalizeSymbol_(data['代號'], 'US');
  if (colMap['現價'] !== undefined) {
    sheet.getRange(rowIndex, colMap['現價'] + 1).setFormula(`=GOOGLEFINANCE("${sym}", "price")`);
  }
  if (colMap['漲跌幅%'] !== undefined) {
    sheet.getRange(rowIndex, colMap['漲跌幅%'] + 1).setFormula(`=GOOGLEFINANCE("${sym}", "changepct")`);
  }
}


// ============================================================================
// 7. 通用輔助函式 (Helpers)
// ============================================================================

function rowArrayToObject_(headers, values, rowIndex) {
  const obj = { _rowIndex: rowIndex };
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    let val = values[i];
    if (val instanceof Date) {
      val = (h === '日期' || h === '最後更新日')
        ? Utilities.formatDate(val, TIMEZONE, 'yyyy-MM-dd')
        : Utilities.formatDate(val, TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    }
    obj[h] = val;
  }
  return obj;
}

function splitTags_(rawStr) {
  if (!rawStr) return [];
  const parts = String(rawStr).split(/[,，、]/);
  const seen = {};
  const result = [];
  for (let i = 0; i < parts.length; i++) {
    const tag = parts[i].trim();
    if (tag && !seen[tag]) {
      seen[tag] = true;
      result.push(tag);
    }
  }
  return result;
}

function parsePostBody_(e) {
  if (e && e.postData && e.postData.contents) {
    return JSON.parse(e.postData.contents);
  }
  if (e && e.parameter && e.parameter.payload) {
    return JSON.parse(e.parameter.payload);
  }
  throw new Error('POST 請求缺少 JSON body 內容');
}

function createJsonOutput_(obj, callback) {
  const jsonText = JSON.stringify(obj);
  if (callback && /^[a-zA-Z0-9_.$]+$/.test(callback)) {
    return ContentService
      .createTextOutput(`${callback}(${jsonText})`)
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(jsonText)
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeCurrency_(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'USD' || s === 'US$' || s === '$' || s === '美元' || s === '美金') return 'USD';
  return 'TWD';
}

function roundByCurrency_(val, currency) {
  const n = Number(val) || 0;
  return normalizeCurrency_(currency) === 'USD' ? roundTo_(n, 2) : Math.round(n);
}

function getCurrencyTolerance_(currency) {
  return normalizeCurrency_(currency) === 'USD' ? 0.05 : 1;
}

function isUsTickerLike_(rawSymbol) {
  const s = String(rawSymbol || '').trim().toUpperCase();
  if (!s) return false;
  return /^[A-Z][A-Z0-9.\-]*$/.test(s);
}

const KNOWN_EXCHANGE_SUFFIX_RE_ = /\.(L|IL|DE|SW|AS|PA|TO|V|AX|HK|T|SI|KS|KQ|CO|OL|ST|HE|MI|MC|BR|LS|VI|IR|F)$/i;

function toYahooUsSymbol_(rawSymbol) {
  let sym = String(rawSymbol !== undefined && rawSymbol !== null ? rawSymbol : '').trim().toUpperCase();
  if (!sym) return '';
  sym = sym.replace(/^(US:|NASDAQ:|NYSE:|AMEX:|LSE:|LON:)/, '').replace(/\.(TW|TWO)$/, '').trim();
  // 若已含倫敦/歐洲/海外交易所後綴（如 VWRA.L、CSPX.L），保留原代號查詢
  if (KNOWN_EXCHANGE_SUFFIX_RE_.test(sym)) {
    return sym;
  }
  // 美股類別股點號（如 BRK.B、BF.B）轉為 Yahoo 格式 BRK-B
  sym = sym.replace(/\./g, '-');
  return sym;
}

function getBrokerFundRow_(fundsRows, broker) {
  const b = String(broker || '').trim();
  if (!b || !Array.isArray(fundsRows)) return null;
  return fundsRows.find((r) => String(r['券商'] || '').trim() === b) || null;
}

function getBrokerCurrency_(fundsRows, broker) {
  const row = getBrokerFundRow_(fundsRows, broker);
  return row ? normalizeCurrency_(row['幣別']) : 'TWD';
}

function isUSMarket_(marketStr) {
  const m = String(marketStr || '').trim().toUpperCase();
  return m === 'US' || m === 'USA' || m === '美股' || m === 'NASDAQ' || m === 'NYSE' || m === 'AMEX';
}

function normalizeSymbol_(rawSymbol, market) {
  let sym = String(rawSymbol !== undefined && rawSymbol !== null ? rawSymbol : '').trim().toUpperCase();
  if (!sym) return '';
  if (market === 'TW') {
    sym = sym.replace(/^(TPE:|TWO:|TWSE:|TPEX:)/, '').replace(/\.(TW|TWO)$/, '').trim();
    // 若試算表將 0050 / 00878 轉成數字 50 / 878，自動補零還原（如 50 -> 0050、878 -> 00878）
    if (/^\d{1,3}$/.test(sym)) {
      sym = sym.length <= 2 ? sym.padStart(4, '0') : '00' + sym;
    }
  } else {
    sym = sym.replace(/^(US:|NASDAQ:|NYSE:|AMEX:)/, '').replace(/\.(TW|TWO)$/, '').trim();
  }
  return sym;
}

function parseNumber_(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (val === null || val === undefined) return null;
  const cleaned = String(val).trim().replace(/,/g, '').replace(/^X/i, '').replace(/^\+/, '');
  if (!cleaned || cleaned === '--' || cleaned === '---' || cleaned.startsWith('#')) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function isValidPositiveNumber_(val) {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

function roundTo_(num, digits) {
  const factor = Math.pow(10, digits);
  return Math.round((Number(num) || 0) * factor) / factor;
}

function getTodayString_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function getNowDateTimeString_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function parseRocOrIsoDate_(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  let m = s.match(/^(\d{3})(\d{2})(\d{2})$/);
  if (m) return `${Number(m[1]) + 1911}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{3})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m) return `${Number(m[1]) + 1911}-${pad2_(Number(m[2]))}-${pad2_(Number(m[3]))}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return formatDateYMD_(s);
}

function getTaipeiDayOfWeek_() {
  const isoDay = Number(Utilities.formatDate(new Date(), TIMEZONE, 'u'));
  return isoDay === 7 ? 0 : isoDay;
}

function isWeekendTaipei_() {
  const d = getTaipeiDayOfWeek_();
  return d === 0 || d === 6;
}

function formatDateYMD_(val) {
  if (!val) return '';
  if (val instanceof Date) return Utilities.formatDate(val, TIMEZONE, 'yyyy-MM-dd');
  const str = String(val).trim().replace(/\//g, '-');
  const match = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return '';
  return `${match[1]}-${pad2_(Number(match[2]))}-${pad2_(Number(match[3]))}`;
}

function pad2_(n) {
  return n < 10 ? '0' + n : String(n);
}

function isTruthyFlag_(val) {
  if (val === true || val === 1) return true;
  if (val === false || val === 0 || val === null || val === undefined) return false;
  const s = String(val).trim().toUpperCase();
  return s === 'TRUE' || s === '1' || s === 'Y' || s === 'YES' || s === '是';
}

function getFundFieldNum_(fundRow, primaryKey, fallbackKeys) {
  const primary = parseNumber_(fundRow[primaryKey]);
  if (primary !== null) return primary;
  if (Array.isArray(fallbackKeys)) {
    for (let i = 0; i < fallbackKeys.length; i++) {
      const fb = parseNumber_(fundRow[fallbackKeys[i]]);
      if (fb !== null) return fb;
    }
  }
  return null;
}

function sortJournalsDesc_(list) {
  return (list || []).slice().sort((a, b) => {
    const da = formatDateYMD_(a['日期']) || String(a['日期'] || '');
    const db = formatDateYMD_(b['日期']) || String(b['日期'] || '');
    if (da !== db) return db > da ? 1 : -1;
    const ua = String(a['更新時間'] || '');
    const ub = String(b['更新時間'] || '');
    if (ua !== ub) return ub > ua ? 1 : -1;
    const ia = String(a['ID'] || '');
    const ib = String(b['ID'] || '');
    if (ia !== ib) return ib > ia ? 1 : -1;
    return (b._rowIndex || 0) - (a._rowIndex || 0);
  });
}

function safeJsonParse_(str, fallback) {
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}
