/**
 * ============================================================================
 * 台美股淨值、槓桿與策略追蹤 PWA — Vanilla JS 前端核心 (v2 完整版)
 * ----------------------------------------------------------------------------
 * - 零依賴（Pure HTML5 / CSS3 / Vanilla JS）
 * - SWR 快取 + 類股雷達按需載入
 * - 台美股分開計算報酬、混合手動/自動券商資金、交易平倉連動、動態策略試算與提醒
 * - doPost 一律使用 Content-Type: text/plain;charset=utf-8 避開 GAS CORS 預檢
 * ============================================================================
 */

'use strict';

const GAS_API_URL = '';

const STORAGE_KEYS = {
  API_URL: 'stp_gas_api_url',
  CACHE_DASHBOARD: 'stp_cache_dashboard_v2',
  CACHE_SECTORS: 'stp_cache_sectors_v2',
  DEMO_DB: 'stp_demo_db_v2',
};

const DEFAULT_BROKERS = ['永豐大戶投', '元大投資先生'];

// ============================ 全域應用程式狀態 ============================

const state = {
  activeTab: 'dashboard',
  dashboardBroker: 'ALL',
  dashboardMarket: 'ALL', // 'ALL' | 'TW' | 'US'

  portfolioSubTab: 'holdings', // 'holdings' | 'transactions'
  portfolioBroker: 'ALL',
  portfolioMarket: 'ALL',
  txBroker: 'ALL',

  // 類股雷達（純台股）
  sectorMajor: 'ALL',
  sectorPeriod: '1d', // '1d' | '5d' | '20d'
  sectorSortDesc: true,
  sectorSearch: '',
  sectorExpanded: {},
  sectorsLoadedOnce: false,

  // 策略試算狀態
  selectedStrategyName: '',
  selectedCalcHoldingId: '',
  checklistChecked: {},

  // 資料模型
  dashboard: {
    holdings: [],
    funds: [],
    navHistory: [],
    strategies: [],
    transactions: [],
    benchmarks: [],
    stockLookup: [],
    meta: { usdTwd: 32.15, lastUpdateSummary: null },
  },
  sectors: null,
  lastUpdatedText: '尚未更新',
  isRefreshing: false,
};

// ============================ 公開通用展示模式假資料 ============================

function createInitialDemoDB() {
  const sectorsData = buildDemoSectors();
  const holdings = [
    {
      ID: 'H-DEMO-001',
      _rowIndex: 2,
      券商: '永豐大戶投',
      市場: 'TW',
      代號: '2330',
      名稱: '台積電',
      股數: 1000,
      成本均價: 940,
      現價: 1055,
      '漲跌幅%': 1.93,
      交易類型: '現股',
      '融資成數%': '',
      '融券成數%': '',
      '融資利率%': '',
      採用策略: '趨勢移動停利',
      建倉基數張數: 1,
      買進後最高價: 1075,
      智慧單參數JSON: '',
      智慧單設定紀錄: '停損 846｜高點回檔 10% 移動停利',
      更新時間: '2026-12-09 14:35:00',
    },
    {
      ID: 'H-DEMO-002',
      _rowIndex: 3,
      券商: '永豐大戶投',
      市場: 'TW',
      代號: '2383',
      名稱: '台光電',
      股數: 1000,
      成本均價: 510,
      現價: 562,
      '漲跌幅%': 2.18,
      交易類型: '融資',
      '融資成數%': 60,
      '融券成數%': '',
      '融資利率%': 6.25,
      採用策略: '趨勢移動停利',
      建倉基數張數: 1,
      買進後最高價: 568,
      智慧單參數JSON: '',
      智慧單設定紀錄: '已達保本 10%｜高點回檔 10% 保護 511.2',
      更新時間: '2026-12-09 14:35:00',
    },
    {
      ID: 'H-DEMO-003',
      _rowIndex: 4,
      券商: '永豐大戶投',
      市場: 'US',
      代號: 'NVDA',
      名稱: 'NVIDIA',
      股數: 42.5,
      成本均價: 124.5,
      現價: 139.4,
      '漲跌幅%': 1.68,
      交易類型: '現股',
      '融資成數%': '',
      '融券成數%': '',
      '融資利率%': '',
      採用策略: '趨勢移動停利',
      建倉基數張數: '',
      買進後最高價: 144.2,
      智慧單參數JSON: '',
      智慧單設定紀錄: '保本 10% 已達成｜回檔 10% 停利 129.8',
      更新時間: '2026-12-09 06:15:00',
    },
    {
      ID: 'H-DEMO-004',
      _rowIndex: 5,
      券商: '永豐大戶投',
      市場: 'US',
      代號: 'TSM',
      名稱: '台積電ADR',
      股數: 18.25,
      成本均價: 185,
      現價: 194.2,
      '漲跌幅%': 1.15,
      交易類型: '現股',
      '融資成數%': '',
      '融券成數%': '',
      '融資利率%': '',
      採用策略: '長線存股／定期定額',
      建倉基數張數: '',
      買進後最高價: 198,
      智慧單參數JSON: '',
      智慧單設定紀錄: '長線持有，不跳智慧單提醒',
      更新時間: '2026-12-09 06:15:00',
    },
    {
      ID: 'H-DEMO-005',
      _rowIndex: 6,
      券商: '元大投資先生',
      市場: 'TW',
      代號: '0050',
      名稱: '元大台灣50',
      股數: 3000,
      成本均價: 194,
      現價: 185.5,
      '漲跌幅%': -0.8,
      交易類型: '現股',
      '融資成數%': '',
      '融券成數%': '',
      '融資利率%': '',
      採用策略: '網格分批（通用版）',
      建倉基數張數: 3,
      買進後最高價: 197.5,
      智慧單參數JSON: JSON.stringify({ gridPct: 5, tierLots: 1 }),
      智慧單設定紀錄: '網格 5%｜每階 1 張｜下一階加碼 184.3',
      更新時間: '2026-12-09 14:35:00',
    },
    {
      ID: 'H-DEMO-006',
      _rowIndex: 7,
      券商: '元大投資先生',
      市場: 'TW',
      代號: '3037',
      名稱: '欣興',
      股數: 2000,
      成本均價: 172,
      現價: 159.5,
      '漲跌幅%': -1.85,
      交易類型: '融資',
      '融資成數%': 60,
      '融券成數%': '',
      '融資利率%': 6.35,
      採用策略: '一般波段交易',
      建倉基數張數: 2,
      買進後最高價: 176,
      智慧單參數JSON: '',
      智慧單設定紀錄: '初始防守停損 8% (158.24)',
      更新時間: '2026-12-09 14:35:00',
    },
  ];

  // 由台股類股與持股組合輕量查詢表 stockLookup ([{c, n, p}])
  const lookupMap = new Map();
  sectorsData.majorCategories.forEach((m) => {
    (m.subGroups || []).forEach((sg) => {
      (sg.stocks || []).forEach((st) => {
        lookupMap.set(st.symbol, { c: st.symbol, n: st.name, p: st.price });
      });
    });
  });
  holdings.forEach((h) => {
    if (!isUSMarket(h.市場)) {
      lookupMap.set(h.代號, { c: h.代號, n: h.名稱, p: h.現價 });
    }
  });

  return {
    dashboard: {
      holdings,
      funds: [
        {
          _rowIndex: 2,
          券商: '永豐大戶投',
          總本金含貸款: 2150000,
          貸款金額: 350000,
          '貸款利率%': 2.28,
          累計已實現損益: 54200,
          備註: '台美股核心帳本（含個人信貸週轉）',
        },
        {
          _rowIndex: 3,
          券商: '元大投資先生',
          總本金含貸款: 1100000,
          貸款金額: 0,
          '貸款利率%': 0,
          累計已實現損益: 18600,
          備註: '網格存股與台股波段帳戶',
        },
      ],
      navHistory: [
        {
          日期: '2026-12-09',
          合併總淨值TWD: 3186400,
          台股淨值TWD: 2882200,
          美股淨值USD: 9468.5,
          美股淨值TWD: 304200,
          總投入本金: 2900000,
          總持股曝險市值: 3824600,
          槓桿倍數: 1.2,
          預估月利息: 2790,
          '台股當月報酬%': 3.45,
          '台股當季報酬%': 6.82,
          '台股當年報酬%': 18.4,
          '美股當月報酬%': 4.92,
          '美股當季報酬%': 11.35,
          '美股當年報酬%': 24.6,
          基準報酬JSON: '[]',
        },
      ],
      // 僅放入 5 種通用公開範本（無個人私房參數）
      strategies: [
        {
          _rowIndex: 2,
          策略名稱: '無策略（純紀錄）',
          策略類型: 'none',
          初始基數設定: '',
          '網格間距%': '',
          每階買賣張數: '',
          '防守停損%': '',
          '保本啟動獲利%': '',
          階梯移動停利JSON: '',
          買進前檢查項目JSON: '[]',
          備註: '僅記錄持股與損益，不跳出任何智慧單提醒。',
        },
        {
          _rowIndex: 3,
          策略名稱: '長線存股／定期定額',
          策略類型: 'dividend',
          初始基數設定: '',
          '網格間距%': '',
          每階買賣張數: '',
          '防守停損%': '',
          '保本啟動獲利%': '',
          階梯移動停利JSON: '',
          買進前檢查項目JSON: JSON.stringify([
            '確認公司產業競爭力與配息穩定度',
            '確認為長期閒置資金且未過度槓桿',
          ]),
          備註: '長期持有領息與複利成長，買進前核對檢查清單即可。',
        },
        {
          _rowIndex: 4,
          策略名稱: '一般波段交易',
          策略類型: 'swing',
          初始基數設定: '',
          '網格間距%': '',
          每階買賣張數: '',
          '防守停損%': 8,
          '保本啟動獲利%': '',
          階梯移動停利JSON: '[]',
          買進前檢查項目JSON: JSON.stringify([
            '確認大盤與族群位階順風',
            '確認防守停損價與單筆最大虧損額',
            '確認停利目標與風險報酬比',
          ]),
          備註: '通用波段交易範本，預設防守停損 8%。',
        },
        {
          _rowIndex: 5,
          策略名稱: '趨勢移動停利',
          策略類型: 'swing',
          初始基數設定: '',
          '網格間距%': '',
          每階買賣張數: '',
          '防守停損%': 10,
          '保本啟動獲利%': 10,
          階梯移動停利JSON: JSON.stringify([{ minProfitPct: 10, pullbackPct: 10 }]),
          買進前檢查項目JSON: JSON.stringify([
            '確認股價突破關鍵平台或趨勢轉強',
            '確認成交量與法人買盤同步配合',
            '設定初始 10% 停損與移動停利階梯',
          ]),
          備註: '獲利達 10% 啟動保本與高點回檔 10% 移動停利，可自行增設多段階梯。',
        },
        {
          _rowIndex: 6,
          策略名稱: '網格分批（通用版）',
          策略類型: 'grid',
          初始基數設定: '',
          '網格間距%': '',
          每階買賣張數: '',
          '防守停損%': '',
          '保本啟動獲利%': '',
          階梯移動停利JSON: '',
          買進前檢查項目JSON: JSON.stringify([
            '確認所屬產業處於相對低位階或輪動起漲區',
            '確認分批資金總上限與可加碼階數',
            '依網格間距設定券商雙向智慧單',
          ]),
          備註: '通用存股網格範本：網格間距%與張數留白供自訂。',
        },
      ],
      transactions: [
        {
          ID: 'T-DEMO-001',
          _rowIndex: 2,
          日期: '2026-11-25',
          券商: '永豐大戶投',
          市場: 'TW',
          代號: '2454',
          名稱: '聯發科',
          買賣別: '賣出',
          交易類型: '現股',
          股數: 1000,
          成交價: 1320,
          手續費與稅: 5600,
          已實現損益: 54200,
          策略: '趨勢移動停利',
          備註: '達移動停利點位獲利入袋',
        },
        {
          ID: 'T-DEMO-002',
          _rowIndex: 3,
          日期: '2026-12-03',
          券商: '元大投資先生',
          市場: 'TW',
          代號: '4979',
          名稱: '華星光',
          買賣別: '賣出',
          交易類型: '現股',
          股數: 1000,
          成交價: 179,
          手續費與稅: 780,
          已實現損益: 18600,
          策略: '一般波段交易',
          備註: '短線噴出分批減碼',
        },
      ],
      benchmarks: [
        {
          _rowIndex: 2,
          代號: '^TWII',
          顯示名稱: '加權指數',
          市場別: 'TW',
          月初收盤: 22980.4,
          季初收盤: 22224.5,
          年初收盤: 23035.1,
          最新收盤: 23685.2,
          '當月報酬%': 3.07,
          '當季報酬%': 6.57,
          '當年報酬%': 2.82,
        },
        {
          _rowIndex: 3,
          代號: '^GSPC',
          顯示名稱: 'S&P 500',
          市場別: 'US',
          月初收盤: 5995.4,
          季初收盤: 5762.5,
          年初收盤: 5881.6,
          最新收盤: 6084.2,
          '當月報酬%': 1.48,
          '當季報酬%': 5.58,
          '當年報酬%': 3.44,
        },
      ],
      stockLookup: Array.from(lookupMap.values()),
      meta: {
        usdTwd: 32.15,
        lastUpdateSummary: { date: '2026-12-09', timestamp: '2026-12-09 14:35:00' },
      },
    },
    sectors: sectorsData,
  };
}

function buildDemoSectors() {
  return {
    summary: { totalStocks: 16, majorCategoryCount: 5, subCategoryCount: 7 },
    subCategoryRanking: [
      { subCategory: '通信網路', majorCategories: ['通訊網路'], count: 3, avgChangePct: 2.95, avgChange5d: 7.4, avgChange20d: 16.2 },
      { subCategory: '半導體', majorCategories: ['電子上游'], count: 3, avgChangePct: 1.72, avgChange5d: 4.85, avgChange20d: 11.9 },
      { subCategory: '電子零組件', majorCategories: ['電子上游'], count: 3, avgChangePct: 0.94, avgChange5d: 3.12, avgChange20d: 8.4 },
      { subCategory: '電腦及週邊設備', majorCategories: ['電子中游'], count: 2, avgChangePct: 0.85, avgChange5d: 2.6, avgChange20d: 7.1 },
      { subCategory: '電機機械', majorCategories: ['重電機械'], count: 2, avgChangePct: 0.42, avgChange5d: -1.15, avgChange20d: 3.8 },
      { subCategory: '台股ETF', majorCategories: ['台股ETF'], count: 2, avgChangePct: -0.25, avgChange5d: 1.05, avgChange20d: 4.5 },
      { subCategory: '光電業', majorCategories: ['電子上游'], count: 1, avgChangePct: -1.35, avgChange5d: -3.4, avgChange20d: -6.2 },
    ],
    majorCategories: [
      {
        majorCategory: '通訊網路',
        stockCount: 3,
        subGroupCount: 1,
        avgChangePct: 2.95,
        avgChange5d: 7.4,
        avgChange20d: 16.2,
        subGroups: [
          {
            majorCategory: '通訊網路',
            subCategory: '通信網路',
            count: 3,
            avgChangePct: 2.95,
            avgChange5d: 7.4,
            avgChange20d: 16.2,
            stocks: [
              { market: 'TW', symbol: '6442', name: '光聖', price: 528, changePct: 5.18, change5d: 12.4, change20d: 26.5 },
              { market: 'TW', symbol: '4979', name: '華星光', price: 179, changePct: 2.29, change5d: 6.1, change20d: 14.3 },
              { market: 'TW', symbol: '2345', name: '智邦', price: 662, changePct: 1.38, change5d: 3.7, change20d: 7.8 },
            ],
          },
        ],
      },
      {
        majorCategory: '電子上游',
        stockCount: 7,
        subGroupCount: 3,
        avgChangePct: 0.95,
        avgChange5d: 2.93,
        avgChange20d: 7.82,
        subGroups: [
          {
            majorCategory: '電子上游',
            subCategory: '半導體',
            count: 3,
            avgChangePct: 1.72,
            avgChange5d: 4.85,
            avgChange20d: 11.9,
            stocks: [
              { market: 'TW', symbol: '2330', name: '台積電', price: 1055, changePct: 1.93, change5d: 5.1, change20d: 13.8 },
              { market: 'TW', symbol: '2454', name: '聯發科', price: 1335, changePct: 1.91, change5d: 4.9, change20d: 11.2 },
              { market: 'TW', symbol: '3711', name: '日月光投控', price: 164, changePct: 1.32, change5d: 4.55, change20d: 10.7 },
            ],
          },
          {
            majorCategory: '電子上游',
            subCategory: '電子零組件',
            count: 3,
            avgChangePct: 0.94,
            avgChange5d: 3.12,
            avgChange20d: 8.4,
            stocks: [
              { market: 'TW', symbol: '2383', name: '台光電', price: 562, changePct: 2.18, change5d: 6.3, change20d: 14.9 },
              { market: 'TW', symbol: '2308', name: '台達電', price: 398, changePct: 2.49, change5d: 5.4, change20d: 11.5 },
              { market: 'TW', symbol: '3037', name: '欣興', price: 159.5, changePct: -1.85, change5d: -2.34, change20d: -1.2 },
            ],
          },
          {
            majorCategory: '電子上游',
            subCategory: '光電業',
            count: 1,
            avgChangePct: -1.35,
            avgChange5d: -3.4,
            avgChange20d: -6.2,
            stocks: [
              { market: 'TW', symbol: '3008', name: '大立光', price: 2545, changePct: -1.35, change5d: -3.4, change20d: -6.2 },
            ],
          },
        ],
      },
      {
        majorCategory: '電子中游',
        stockCount: 2,
        subGroupCount: 1,
        avgChangePct: 0.85,
        avgChange5d: 2.6,
        avgChange20d: 7.1,
        subGroups: [
          {
            majorCategory: '電子中游',
            subCategory: '電腦及週邊設備',
            count: 2,
            avgChangePct: 0.85,
            avgChange5d: 2.6,
            avgChange20d: 7.1,
            stocks: [
              { market: 'TW', symbol: '2059', name: '川湖', price: 1480, changePct: 1.72, change5d: 4.5, change20d: 11.4 },
              { market: 'TW', symbol: '2382', name: '廣達', price: 294, changePct: -0.02, change5d: 0.7, change20d: 2.8 },
            ],
          },
        ],
      },
      {
        majorCategory: '重電機械',
        stockCount: 2,
        subGroupCount: 1,
        avgChangePct: 0.42,
        avgChange5d: -1.15,
        avgChange20d: 3.8,
        subGroups: [
          {
            majorCategory: '重電機械',
            subCategory: '電機機械',
            count: 2,
            avgChangePct: 0.42,
            avgChange5d: -1.15,
            avgChange20d: 3.8,
            stocks: [
              { market: 'TW', symbol: '1519', name: '華城', price: 632, changePct: 1.12, change5d: -0.6, change20d: 5.5 },
              { market: 'TW', symbol: '1513', name: '中興電', price: 161.5, changePct: -0.28, change5d: -1.7, change20d: 2.1 },
            ],
          },
        ],
      },
      {
        majorCategory: '台股ETF',
        stockCount: 2,
        subGroupCount: 1,
        avgChangePct: -0.25,
        avgChange5d: 1.05,
        avgChange20d: 4.5,
        subGroups: [
          {
            majorCategory: '台股ETF',
            subCategory: '台股ETF',
            count: 2,
            avgChangePct: -0.25,
            avgChange5d: 1.05,
            avgChange20d: 4.5,
            stocks: [
              { market: 'TW', symbol: '0056', name: '元大高股息', price: 37.8, changePct: 0.3, change5d: 0.8, change20d: 3.2 },
              { market: 'TW', symbol: '0050', name: '元大台灣50', price: 185.5, changePct: -0.8, change5d: 1.3, change20d: 5.8 },
            ],
          },
        ],
      },
    ],
  };
}

// ============================ API 與快取層 ============================

function getApiUrl() {
  const saved = (localStorage.getItem(STORAGE_KEYS.API_URL) || '').trim();
  return saved || GAS_API_URL.trim();
}

function isDemoMode() {
  return !getApiUrl();
}

function getDemoDB() {
  const raw = localStorage.getItem(STORAGE_KEYS.DEMO_DB);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch (_) { /* ignore */ }
  }
  const fresh = createInitialDemoDB();
  localStorage.setItem(STORAGE_KEYS.DEMO_DB, JSON.stringify(fresh));
  return fresh;
}

function saveDemoDB(db) {
  localStorage.setItem(STORAGE_KEYS.DEMO_DB, JSON.stringify(db));
}

async function apiGet(action) {
  const url = getApiUrl();
  if (!url) throw new Error('尚未設定 GAS Web App URL');
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}action=${encodeURIComponent(action)}&_t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || '後端回傳錯誤');
  return json;
}

/**
 * 呼叫 GAS doPost：
 * 強制使用 Content-Type: text/plain;charset=utf-8，避免瀏覽器觸發 CORS OPTIONS 預檢
 */
async function apiPost(payload) {
  const url = getApiUrl();
  if (!url) return handleDemoMutation(payload);

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || '寫入試算表失敗');
  return json;
}

function handleDemoMutation(payload) {
  const db = getDemoDB();
  const { sheet, operation, id, rowIndex, data } = payload;

  if (operation === 'sellHolding') {
    const idx = db.dashboard.holdings.findIndex((h) => h.ID === id || (rowIndex && h._rowIndex === Number(rowIndex)));
    if (idx === -1) throw new Error('找不到要賣出的持股');
    const h = db.dashboard.holdings[idx];
    const sellShares = toNum(payload.sellShares) || 0;
    const sellPrice = toNum(payload.sellPrice) || 0;
    const fee = toNum(payload.feeAndTax) || 0;
    const currentShares = Math.abs(toNum(h.股數) || 0);
    if (sellShares <= 0 || sellShares > currentShares + 1e-6) throw new Error('賣出股數不正確');

    const isUS = isUSMarket(h.市場);
    const fx = isUS ? (toNum(db.dashboard.meta.usdTwd) || 32.15) : 1;
    const cost = toNum(h.成本均價) || 0;
    const tradeType = String(h.交易類型 || '現股').trim();
    const gross = tradeType === '融券'
      ? (cost - sellPrice) * sellShares * fx
      : (sellPrice - cost) * sellShares * fx;
    const pnl = Math.round(gross - fee);

    const remaining = roundTo(currentShares - sellShares, 4);
    if (remaining <= 0.0001) {
      db.dashboard.holdings.splice(idx, 1);
    } else {
      h.股數 = remaining;
      h.更新時間 = formatDateTimeNow();
    }

    db.dashboard.transactions.unshift({
      ID: `T-DEMO-${Date.now().toString().slice(-6)}`,
      _rowIndex: db.dashboard.transactions.length + 2,
      日期: payload.date || formatDateToday(),
      券商: h.券商,
      市場: isUS ? 'US' : 'TW',
      代號: h.代號,
      名稱: h.名稱,
      買賣別: tradeType === '融券' ? '回補' : '賣出',
      交易類型: tradeType,
      股數: sellShares,
      成交價: sellPrice,
      手續費與稅: fee,
      已實現損益: pnl,
      策略: h.採用策略 || '',
      備註: payload.note || '',
    });

    const fund = db.dashboard.funds.find((f) => f.券商 === h.券商);
    if (fund) {
      fund.累計已實現損益 = (toNum(fund.累計已實現損益) || 0) + pnl;
    }
  } else if (operation === 'deleteTransaction') {
    const idx = db.dashboard.transactions.findIndex((t) => t.ID === id || (rowIndex && t._rowIndex === Number(rowIndex)));
    if (idx === -1) throw new Error('找不到該交易紀錄');
    const tx = db.dashboard.transactions[idx];
    db.dashboard.transactions.splice(idx, 1);
    if (payload.revertPnL) {
      const fund = db.dashboard.funds.find((f) => f.券商 === tx.券商);
      if (fund) {
        fund.累計已實現損益 = (toNum(fund.累計已實現損益) || 0) - (toNum(tx.已實現損益) || 0);
      }
    }
  } else if (operation === 'saveBenchmark') {
    const sym = String(data.代號 || '').trim().toUpperCase();
    const exist = db.dashboard.benchmarks.find((b) => String(b.代號).toUpperCase() === sym);
    if (exist) {
      exist.顯示名稱 = data.顯示名稱 || exist.顯示名稱;
      exist.市場別 = data.市場別 || exist.市場別;
    } else {
      // 展示模式下給一組模擬基準報酬
      db.dashboard.benchmarks.push({
        _rowIndex: db.dashboard.benchmarks.length + 2,
        代號: sym,
        顯示名稱: data.顯示名稱 || sym,
        市場別: data.市場別 || 'TW',
        月初收盤: 100,
        季初收盤: 96,
        年初收盤: 92,
        最新收盤: 102.4,
        '當月報酬%': 2.4,
        '當季報酬%': 6.67,
        '當年報酬%': 11.3,
      });
    }
  } else if (operation === 'deleteBenchmark') {
    db.dashboard.benchmarks = db.dashboard.benchmarks.filter((b) => b.代號 !== id);
  } else if (sheet === '1_持股明細' || sheet === 'holdings') {
    const list = db.dashboard.holdings;
    if (operation === 'create') {
      const cost = toNum(data.成本均價) || 0;
      const price = toNum(data.現價) || cost;
      list.push({
        ...data,
        ID: data.ID || `H-DEMO-${Date.now().toString().slice(-6)}`,
        _rowIndex: list.length + 2,
        買進後最高價: Math.max(toNum(data.買進後最高價) || 0, price, cost),
        更新時間: formatDateTimeNow(),
      });
    } else if (operation === 'update') {
      const idx = list.findIndex((h) => h.ID === id || (rowIndex && h._rowIndex === Number(rowIndex)));
      if (idx === -1) throw new Error('找不到該筆持股');
      list[idx] = { ...list[idx], ...data, 更新時間: formatDateTimeNow() };
    } else if (operation === 'delete') {
      db.dashboard.holdings = list.filter((h) => h.ID !== id && (!rowIndex || h._rowIndex !== Number(rowIndex)));
    }
  } else if (sheet === '2_資金與槓桿' || sheet === 'funds') {
    const list = db.dashboard.funds;
    if (operation === 'create') {
      list.push({ ...data, _rowIndex: list.length + 2 });
    } else if (operation === 'update') {
      const idx = list.findIndex((f) => f.券商 === id || (rowIndex && f._rowIndex === Number(rowIndex)));
      if (idx === -1) throw new Error('找不到該筆券商資金');
      list[idx] = { ...list[idx], ...data };
    } else if (operation === 'delete') {
      db.dashboard.funds = list.filter((f) => f.券商 !== id && (!rowIndex || f._rowIndex !== Number(rowIndex)));
    }
  } else if (sheet === '4_策略與智慧單規則' || sheet === 'strategies') {
    const list = db.dashboard.strategies;
    if (operation === 'create') {
      list.push({ ...data, _rowIndex: list.length + 2 });
    } else if (operation === 'update') {
      const idx = list.findIndex((s) => s.策略名稱 === id || (rowIndex && s._rowIndex === Number(rowIndex)));
      if (idx === -1) throw new Error('找不到該策略規則');
      list[idx] = { ...list[idx], ...data };
    } else if (operation === 'delete') {
      db.dashboard.strategies = list.filter((s) => s.策略名稱 !== id && (!rowIndex || s._rowIndex !== Number(rowIndex)));
    }
  }

  saveDemoDB(db);
  state.dashboard = db.dashboard;
  return { ok: true, mode: 'demo' };
}

// ============================ SWR 資料載入 ============================

async function loadDashboardSWR(forceNetwork = true) {
  if (isDemoMode()) {
    const demo = getDemoDB();
    state.dashboard = demo.dashboard;
    state.lastUpdatedText = '展示模式 (本地模擬)';
    renderAllDashboardBoundViews();
    updateHeaderMeta();
    return;
  }

  const cachedRaw = localStorage.getItem(STORAGE_KEYS.CACHE_DASHBOARD);
  if (cachedRaw) {
    try {
      const cached = JSON.parse(cachedRaw);
      if (cached && cached.data) {
        state.dashboard = cached.data;
        state.lastUpdatedText = `快取 ${formatShortTime(cached.cachedAt)}`;
        renderAllDashboardBoundViews();
        updateHeaderMeta();
      }
    } catch (_) { /* ignore */ }
  }

  if (!forceNetwork) return;

  try {
    const res = await apiGet('getDashboard');
    state.dashboard = res.data;
    const nowIso = new Date().toISOString();
    localStorage.setItem(STORAGE_KEYS.CACHE_DASHBOARD, JSON.stringify({ cachedAt: nowIso, data: res.data }));
    state.lastUpdatedText = `更新於 ${formatShortTime(nowIso)}`;
    renderAllDashboardBoundViews();
    updateHeaderMeta();
  } catch (err) {
    if (!cachedRaw) {
      showToast(`讀取試算表失敗：${err.message}`, 'err');
    } else {
      state.lastUpdatedText = `離線快取 (${err.message})`;
      updateHeaderMeta();
    }
  }
}

async function loadSectorsSWR(forceNetwork = true) {
  if (isDemoMode()) {
    const demo = getDemoDB();
    state.sectors = demo.sectors;
    state.sectorsLoadedOnce = true;
    renderSectorsView();
    return;
  }

  const cachedRaw = localStorage.getItem(STORAGE_KEYS.CACHE_SECTORS);
  if (cachedRaw) {
    try {
      const cached = JSON.parse(cachedRaw);
      if (cached && cached.data) {
        state.sectors = cached.data;
        state.sectorsLoadedOnce = true;
        renderSectorsView();
      }
    } catch (_) { /* ignore */ }
  }

  if (!forceNetwork) return;

  try {
    const res = await apiGet('getSectors');
    state.sectors = res.data;
    state.sectorsLoadedOnce = true;
    localStorage.setItem(STORAGE_KEYS.CACHE_SECTORS, JSON.stringify({ cachedAt: new Date().toISOString(), data: res.data }));
    renderSectorsView();
  } catch (err) {
    showToast(`類股資料載入失敗：${err.message}`, 'err');
    if (!state.sectors) renderSectorsView();
  }
}

async function handleManualRefreshPrices() {
  if (state.isRefreshing) return;
  const btn = document.getElementById('btn-refresh');
  state.isRefreshing = true;
  btn.classList.add('is-spinning');

  try {
    if (isDemoMode()) {
      const db = getDemoDB();
      db.dashboard.holdings.forEach((h) => {
        const deltaPct = (Math.random() - 0.48) * 1.4;
        const oldPrice = toNum(h.現價) || toNum(h.成本均價) || 100;
        const nextPrice = roundTo(oldPrice * (1 + deltaPct / 100), isUSMarket(h.市場) ? 2 : 1);
        h.現價 = nextPrice;
        h['漲跌幅%'] = roundTo((toNum(h['漲跌幅%']) || 0) + deltaPct * 0.35, 2);
        h.買進後最高價 = Math.max(toNum(h.買進後最高價) || 0, nextPrice, toNum(h.成本均價) || 0);
        h.更新時間 = formatDateTimeNow();
      });
      saveDemoDB(db);
      state.dashboard = db.dashboard;
      state.lastUpdatedText = `已模擬刷新 ${formatShortTime(new Date().toISOString())}`;
      renderAllDashboardBoundViews();
      updateHeaderMeta();
      showToast('展示模式已模擬更新報價與最高價', 'ok');
    } else {
      showToast('正在向證交所 / Yahoo Finance 更新股價與基準...', 'warn');
      await apiGet('refreshPrices');
      await loadDashboardSWR(true);
      if (state.activeTab === 'sectors' || state.sectorsLoadedOnce) {
        await loadSectorsSWR(true);
      }
      showToast('股價、大盤基準與每日淨值結算完成！', 'ok');
    }
  } catch (err) {
    showToast(`刷新失敗：${err.message}`, 'err');
  } finally {
    state.isRefreshing = false;
    btn.classList.remove('is-spinning');
  }
}

// ============================ 核心財務計算（混合手動 + 自動） ============================

function getAllBrokersList() {
  const set = new Set(DEFAULT_BROKERS);
  (state.dashboard.funds || []).forEach((f) => {
    if (f.券商) set.add(String(f.券商).trim());
  });
  (state.dashboard.holdings || []).forEach((h) => {
    if (h.券商) set.add(String(h.券商).trim());
  });
  return Array.from(set);
}

function getUsdTwdRate() {
  return toNum(state.dashboard.meta && state.dashboard.meta.usdTwd) || 32.0;
}

/**
 * 計算單一券商的「自動計算欄位」（融資總額、融資自備/融券保證金、質押總額、可用現金）
 */
function computeBrokerFundSnapshot(fundRow, allHoldings, usdTwd) {
  const broker = String(fundRow.券商 || '').trim();
  const brokerHoldings = allHoldings.filter((h) => String(h.券商 || '').trim() === broker);

  const principal = toNum(fundRow.總本金含貸款) ?? toNum(fundRow.投入總本金) ?? 0;
  const loanAmount = toNum(fundRow.貸款金額) || 0;
  const loanRate = toNum(fundRow['貸款利率%']) || 0;
  const realizedPnL = toNum(fundRow.累計已實現損益) || 0;

  let spotAndPledgeCostTwd = 0;
  let marginDebtTwd = 0;
  let marginOwnTwd = 0;
  let shortDepositTwd = 0;
  let pledgeValueTwd = 0;
  let marginMonthlyInterest = 0;

  brokerHoldings.forEach((h) => {
    const isUS = isUSMarket(h.市場);
    const fx = isUS ? usdTwd : 1;
    const shares = Math.abs(toNum(h.股數) || 0);
    const cost = toNum(h.成本均價) || 0;
    const price = toNum(h.現價) || cost;
    const tradeType = String(h.交易類型 || '現股').trim();

    const marginRatio = toNum(h['融資成數%']) !== null ? toNum(h['融資成數%']) : 60;
    const shortRatio = toNum(h['融券成數%']) !== null ? toNum(h['融券成數%']) : 90;
    const marginRate = toNum(h['融資利率%']) || 0;

    const costBasisTwd = shares * cost * fx;
    const marketValueTwd = shares * price * fx;

    if (tradeType === '融資') {
      const debt = costBasisTwd * (marginRatio / 100);
      marginDebtTwd += debt;
      marginOwnTwd += (costBasisTwd - debt);
      if (debt > 0 && marginRate > 0) {
        marginMonthlyInterest += (debt * (marginRate / 100)) / 12;
      }
    } else if (tradeType === '融券') {
      shortDepositTwd += costBasisTwd * (shortRatio / 100);
    } else {
      spotAndPledgeCostTwd += costBasisTwd;
      if (tradeType === '質押') pledgeValueTwd += marketValueTwd;
    }
  });

  const availableCashTwd = principal + realizedPnL - spotAndPledgeCostTwd - marginOwnTwd - shortDepositTwd;
  const loanMonthlyInterest = loanAmount > 0 && loanRate > 0 ? (loanAmount * (loanRate / 100)) / 12 : 0;

  return {
    broker,
    principal,
    loanAmount,
    loanRate,
    realizedPnL,
    marginDebtTwd,
    marginOwnTwd,
    shortDepositTwd,
    marginAndShortDepositTwd: marginOwnTwd + shortDepositTwd,
    pledgeValueTwd,
    availableCashTwd,
    monthlyInterest: loanMonthlyInterest + marginMonthlyInterest,
  };
}

/**
 * 依「券商篩選」與「市場帳戶 (ALL / TW / US)」計算總覽數據
 */
function computePortfolioMetrics(brokerFilter = 'ALL', marketFilter = 'ALL') {
  const usdTwd = getUsdTwdRate();
  const allHoldings = state.dashboard.holdings || [];
  const allFunds = state.dashboard.funds || [];

  const filteredFunds = allFunds.filter(
    (f) => brokerFilter === 'ALL' || String(f.券商).trim() === brokerFilter
  );
  const brokerSnaps = filteredFunds.map((f) => computeBrokerFundSnapshot(f, allHoldings, usdTwd));

  const holdingsByBroker = allHoldings.filter(
    (h) => brokerFilter === 'ALL' || String(h.券商).trim() === brokerFilter
  );

  let twMarketValTwd = 0;
  let twShortPnlTwd = 0;
  let twMarginDebtTwd = 0;
  let twShortDepositTwd = 0;
  let twCostAllTwd = 0;
  let twUnrealizedPnlTwd = 0;

  let usMarketValUsd = 0;
  let usCostAllUsd = 0;
  let usUnrealizedPnlUsd = 0;

  let totalExposureTwd = 0;
  let totalUnrealizedPnlTwd = 0;

  const enrichedHoldings = holdingsByBroker
    .map((h) => {
      const isUS = isUSMarket(h.市場);
      const fx = isUS ? usdTwd : 1;
      const shares = Math.abs(toNum(h.股數) || 0);
      const cost = toNum(h.成本均價) || 0;
      const price = toNum(h.現價) || cost;
      const tradeType = String(h.交易類型 || '現股').trim();
      const marginRatio = toNum(h['融資成數%']) !== null ? toNum(h['融資成數%']) : 60;
      const shortRatio = toNum(h['融券成數%']) !== null ? toNum(h['融券成數%']) : 90;

      const costBasis = shares * cost;
      const marketValue = shares * price;
      const marketValueTwd = marketValue * fx;
      const pnl = tradeType === '融券' ? (costBasis - marketValue) : (marketValue - costBasis);
      const pnlTwd = pnl * fx;
      const pnlPct = cost > 0 ? ((tradeType === '融券' ? (cost - price) : (price - cost)) / cost) * 100 : 0;

      const matchMarket = marketFilter === 'ALL' || (marketFilter === 'US' ? isUS : !isUS);

      if (matchMarket) {
        totalExposureTwd += marketValueTwd;
        totalUnrealizedPnlTwd += pnlTwd;
      }

      if (isUS) {
        usMarketValUsd += marketValue;
        usCostAllUsd += costBasis;
        usUnrealizedPnlUsd += pnl;
      } else {
        twCostAllTwd += costBasis;
        twUnrealizedPnlTwd += pnl;
        if (tradeType === '融資') {
          twMarginDebtTwd += costBasis * (marginRatio / 100);
          twMarketValTwd += marketValue;
        } else if (tradeType === '融券') {
          twShortDepositTwd += costBasis * (shortRatio / 100);
          twShortPnlTwd += (costBasis - marketValue);
        } else {
          twMarketValTwd += marketValue;
        }
      }

      return {
        ...h,
        _isUS: isUS,
        _fx: fx,
        _shares: shares,
        _cost: cost,
        _price: price,
        _marketValue: marketValue,
        _marketValueTwd: marketValueTwd,
        _pnl: pnl,
        _pnlTwd: pnlTwd,
        _pnlPct: pnlPct,
      };
    })
    .filter((h) => marketFilter === 'ALL' || (marketFilter === 'US' ? h._isUS : !h._isUS));

  const totalPrincipalWithLoan = brokerSnaps.reduce((s, b) => s + b.principal, 0);
  const totalBrokerLoan = brokerSnaps.reduce((s, b) => s + b.loanAmount, 0);
  const totalRealizedPnL = brokerSnaps.reduce((s, b) => s + b.realizedPnL, 0);
  const totalAvailableCashTwd = brokerSnaps.reduce((s, b) => s + b.availableCashTwd, 0);
  const totalMarginDebtAll = brokerSnaps.reduce((s, b) => s + b.marginDebtTwd, 0);
  const totalMonthlyInterest = brokerSnaps.reduce((s, b) => s + b.monthlyInterest, 0);

  const usNetUsd = usMarketValUsd;
  const usNetTwd = usNetUsd * usdTwd;

  const combinedNavTwd =
    (twMarketValTwd - twMarginDebtTwd + twShortDepositTwd + twShortPnlTwd) +
    usNetTwd +
    totalAvailableCashTwd -
    totalBrokerLoan;

  const twNetTwd = combinedNavTwd - usNetTwd;
  const ownCapitalAll = Math.max(0, totalPrincipalWithLoan - totalBrokerLoan);
  const totalDebtAll = totalBrokerLoan + totalMarginDebtAll;

  let displayNavTwd = combinedNavTwd;
  let displayCapitalTwd = ownCapitalAll;
  let displayUnrealizedPnlTwd = totalUnrealizedPnlTwd;

  if (marketFilter === 'TW') {
    displayNavTwd = twNetTwd;
    displayCapitalTwd = Math.max(0, ownCapitalAll - usCostAllUsd * usdTwd);
    displayUnrealizedPnlTwd = twUnrealizedPnlTwd;
  } else if (marketFilter === 'US') {
    displayNavTwd = usNetTwd;
    displayCapitalTwd = usCostAllUsd * usdTwd;
    displayUnrealizedPnlTwd = usUnrealizedPnlUsd * usdTwd;
  }

  const leverageRatio = displayNavTwd > 0 ? totalExposureTwd / displayNavTwd : 0;

  return {
    usdTwd,
    marketFilter,
    combinedNavTwd,
    twNetTwd,
    usNetUsd,
    usNetTwd,
    usCostAllUsd,
    usUnrealizedPnlUsd,
    displayNavTwd,
    displayCapitalTwd,
    displayUnrealizedPnlTwd,
    totalExposureTwd,
    ownCapitalAll,
    totalPrincipalWithLoan,
    totalBrokerLoan,
    totalMarginDebtAll,
    totalDebtAll,
    totalRealizedPnL,
    totalAvailableCashTwd,
    twMarketValTwd,
    leverageRatio,
    totalMonthlyInterest,
    brokerSnaps,
    enrichedHoldings,
  };
}

/**
 * 讀取最新台/美股歷史報酬率並動態對照 7_比較基準設定
 */
function getLatestMarketReturns() {
  const rows = (state.dashboard.navHistory || [])
    .map((r) => ({ ...r, _date: normalizeDateStr(r.日期) }))
    .filter((r) => r._date)
    .sort((a, b) => (a._date < b._date ? -1 : a._date > b._date ? 1 : 0));

  const latest = rows.length > 0 ? rows[rows.length - 1] : null;
  return {
    tw: {
      mtd: latest ? (toNum(latest['台股當月報酬%']) ?? 0) : 0,
      qtd: latest ? (toNum(latest['台股當季報酬%']) ?? 0) : 0,
      ytd: latest ? (toNum(latest['台股當年報酬%']) ?? 0) : 0,
    },
    us: {
      mtd: latest ? (toNum(latest['美股當月報酬%']) ?? 0) : 0,
      qtd: latest ? (toNum(latest['美股當季報酬%']) ?? 0) : 0,
      ytd: latest ? (toNum(latest['美股當年報酬%']) ?? 0) : 0,
    },
  };
}

// ============================ 自動化智慧單提醒引擎 ============================

function buildSmartOrderAlerts(holdings) {
  const strategies = state.dashboard.strategies || [];
  const alerts = [];

  holdings.forEach((h) => {
    const cost = toNum(h.成本均價);
    const price = toNum(h.現價);
    if (!cost || !price || cost <= 0) return;

    const stratName = String(h.採用策略 || '').trim();
    const strat = strategies.find((s) => String(s.策略名稱).trim() === stratName);
    if (!strat) return;

    const sType = String(strat.策略類型 || 'none').trim().toLowerCase();
    // 1. none / dividend：完全靜音不跳提醒
    if (sType === 'none' || sType === 'dividend') return;

    const customParams = safeJsonParse(h.智慧單參數JSON, {});
    const isUS = isUSMarket(h.市場);
    const decimals = isUS ? 2 : 2;
    const isShort = String(h.交易類型 || '').trim() === '融券';
    const curProfitPct = isShort ? ((cost - price) / cost) * 100 : ((price - cost) / cost) * 100;

    // 2. grid（存股網格）策略提醒
    if (sType === 'grid') {
      const gridPct = toNum(customParams.gridPct) ?? toNum(strat['網格間距%']);
      const tierLots = toNum(customParams.tierLots) ?? toNum(strat.每階買賣張數) ?? 1;
      if (!gridPct || gridPct <= 0) return;

      const buyTrigger = isShort ? cost * (1 + gridPct / 100) : cost * (1 - gridPct / 100);
      const sellTrigger = isShort ? cost * (1 - gridPct / 100) : cost * (1 + gridPct / 100);

      const distToBuyPct = ((price - buyTrigger) / buyTrigger) * 100;
      const distToSellPct = ((sellTrigger - price) / sellTrigger) * 100;

      if ((!isShort && price <= buyTrigger * 1.02) || (isShort && price >= buyTrigger * 0.98)) {
        const triggered = !isShort ? price <= buyTrigger : price >= buyTrigger;
        alerts.push({
          type: 'grid',
          priority: triggered ? 2 : 3,
          holdingId: h.ID,
          title: `${h.代號} ${h.名稱} — ${triggered ? '已觸及這階網格買進價' : '接近這階網格買進區'}`,
          desc: `現價 ${formatPrice(price, decimals)}（買進觸發 ${formatPrice(buyTrigger, decimals)}，距 ${Math.abs(distToBuyPct).toFixed(1)}%），建議買進 ${tierLots} 張。`,
        });
      } else if ((!isShort && price >= sellTrigger * 0.98) || (isShort && price <= sellTrigger * 1.02)) {
        const triggered = !isShort ? price >= sellTrigger : price <= sellTrigger;
        alerts.push({
          type: 'trail',
          priority: triggered ? 2 : 3,
          holdingId: h.ID,
          title: `${h.代號} ${h.名稱} — ${triggered ? '已觸及這階網格賣出價' : '接近這階網格賣出區'}`,
          desc: `現價 ${formatPrice(price, decimals)}（賣出觸發 ${formatPrice(sellTrigger, decimals)}，距 ${Math.abs(distToSellPct).toFixed(1)}%），可賣出 ${tierLots} 張調節。`,
        });
      }
      return;
    }

    // 3. swing（波段）策略提醒：保本上移 + 階梯移動停利 + 初始防守停損
    if (sType === 'swing') {
      const stopPct = toNum(customParams.stopPct) ?? toNum(strat['防守停損%']) ?? 0;
      const breakevenPct = toNum(customParams.breakevenPct) ?? toNum(strat['保本啟動獲利%']) ?? 0;
      const tiers = parseTrailingTiers(customParams.tiers || strat.階梯移動停利JSON);
      const highPrice = Math.max(toNum(h.買進後最高價) || 0, price, cost);
      const peakProfitPct = isShort ? ((cost - highPrice) / cost) * 100 : ((highPrice - cost) / cost) * 100;

      // 先檢查是否命中階梯移動停利
      let activeTier = null;
      tiers.forEach((t) => {
        if (peakProfitPct >= t.minProfitPct) activeTier = t;
      });

      if (activeTier && !isShort) {
        const rawTrailStop = highPrice * (1 - activeTier.pullbackPct / 100);
        const protectedStop = breakevenPct > 0 && peakProfitPct >= breakevenPct
          ? Math.max(cost, rawTrailStop)
          : rawTrailStop;

        const triggeredTrail = price <= protectedStop;
        alerts.push({
          type: triggeredTrail ? 'stop' : 'trail',
          priority: triggeredTrail ? 1 : 2,
          holdingId: h.ID,
          title: triggeredTrail
            ? `${h.代號} ${h.名稱} — 跌破移動停利線！`
            : `${h.代號} ${h.名稱} — 獲利啟動移動停利 (高點回檔 ${activeTier.pullbackPct}%)`,
          desc: `買進後最高 ${formatPrice(highPrice, decimals)}（峰值 +${peakProfitPct.toFixed(1)}%），建議停利價上調至 ${formatPrice(protectedStop, decimals)}。`,
        });
      } else if (breakevenPct > 0 && peakProfitPct >= breakevenPct) {
        alerts.push({
          type: 'trail',
          priority: 2,
          holdingId: h.ID,
          title: `${h.代號} ${h.名稱} — 已達保本門檻 (+${breakevenPct}%)`,
          desc: `請將券商智慧單停損上移至成本線 ${formatPrice(cost, decimals)}，鎖定不虧本。`,
        });
      } else if (stopPct > 0 && curProfitPct <= -(stopPct * 0.7)) {
        const stopPrice = isShort ? cost * (1 + stopPct / 100) : cost * (1 - stopPct / 100);
        const breached = curProfitPct <= -stopPct;
        alerts.push({
          type: 'stop',
          priority: breached ? 1 : 2,
          holdingId: h.ID,
          title: breached
            ? `${h.代號} ${h.名稱} — 已觸及防守停損 (-${stopPct}%)`
            : `${h.代號} ${h.名稱} — 逼近防守停損價`,
          desc: `現價 ${formatPrice(price, decimals)}（報酬 ${formatSignedPct(curProfitPct)}），防守停損價為 ${formatPrice(stopPrice, decimals)}。`,
        });
      }
    }
  });

  alerts.sort((a, b) => a.priority - b.priority);
  return alerts;
}

// ============================ 畫面渲染：頂部 & 總覽 ============================

function updateHeaderMeta() {
  const modeBadge = document.getElementById('mode-badge');
  const lastUpdatedEl = document.getElementById('last-updated-text');
  const fxEl = document.getElementById('fx-rate-badge');

  if (isDemoMode()) {
    modeBadge.textContent = '展示模式';
    modeBadge.className = 'mode-badge mode-demo';
  } else {
    modeBadge.textContent = '已連線';
    modeBadge.className = 'mode-badge mode-live';
  }

  lastUpdatedEl.textContent = state.lastUpdatedText;
  fxEl.textContent = `USD/TWD ${getUsdTwdRate().toFixed(2)}`;
}

function renderAllDashboardBoundViews() {
  renderDashboardView();
  renderPortfolioView();
  renderStrategyView();
  if (state.sectorsLoadedOnce) {
    renderSectorsView();
  }
}

function renderDashboardView() {
  const brokers = getAllBrokersList();
  if (state.dashboardBroker !== 'ALL' && !brokers.includes(state.dashboardBroker)) {
    state.dashboardBroker = 'ALL';
  }

  // 1. 券商篩選膠囊 + 市場帳戶切換
  const pillItems = [{ key: 'ALL', label: '全部券商' }, ...brokers.map((b) => ({ key: b, label: b }))];
  document.getElementById('dashboard-broker-pills').innerHTML = pillItems
    .map(
      (p) =>
        `<button type="button" class="pill-btn ${state.dashboardBroker === p.key ? 'active' : ''}" data-dash-broker="${escapeHtml(p.key)}">${escapeHtml(p.label)}</button>`
    )
    .join('');

  document.querySelectorAll('#dashboard-market-pills .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.dashMarket === state.dashboardMarket);
  });

  const m = computePortfolioMetrics(state.dashboardBroker, state.dashboardMarket);
  const lev = m.leverageRatio;
  const levClass = lev >= 1.7 ? 'is-high' : lev >= 1.3 ? 'is-warn' : 'is-safe';
  const levTextClass = lev >= 1.7 ? 'text-danger' : lev >= 1.3 ? 'text-warn' : 'text-primary';
  const meterPct = Math.min(100, Math.max(8, (lev / 2.2) * 100));
  const meterColor = lev >= 1.7 ? '#f97316' : lev >= 1.3 ? '#f59e0b' : '#38bdf8';
  const pnlClass = m.displayUnrealizedPnlTwd > 0 ? 'text-up' : m.displayUnrealizedPnlTwd < 0 ? 'text-down' : '';

  const marketTitle = state.dashboardMarket === 'TW' ? '台股帳戶淨值 (TWD)'
    : state.dashboardMarket === 'US' ? '美股帳戶淨值 (USD / TWD)'
    : '合併總淨值 (TWD)';

  const heroValueDisplay = state.dashboardMarket === 'US'
    ? `$${formatNum(m.usNetUsd, 2)} <span style="font-size:15px;font-weight:600;color:var(--text-secondary);">(${formatCurrencyTwd(m.usNetTwd)})</span>`
    : formatCurrencyTwd(m.displayNavTwd);

  document.getElementById('dashboard-hero-cards').innerHTML = `
    <div class="hero-nav-card">
      <div class="hero-top">
        <div>
          <div class="hero-label">${state.dashboardBroker === 'ALL' ? '' : `${escapeHtml(state.dashboardBroker)} ・ `}${marketTitle}</div>
          <div class="hero-value num">${heroValueDisplay}</div>
          <div class="hero-subline">
            <span>未實現損益：<strong class="num ${pnlClass}">${formatSignedCurrencyTwd(m.displayUnrealizedPnlTwd)}</strong></span>
            <span>可用現金(TWD)：<strong class="num">${formatCurrencyTwd(m.totalAvailableCashTwd)}</strong></span>
          </div>
        </div>
        <div class="leverage-pill ${levClass}">
          <span class="leverage-num num ${levTextClass}">${lev.toFixed(2)}x</span>
          <span class="leverage-caption">槓桿倍數</span>
        </div>
      </div>
      <div class="leverage-meter">
        <div class="meter-track">
          <div class="meter-fill" style="width:${meterPct.toFixed(1)}%;background:${meterColor};"></div>
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">台股／美股分開淨值</div>
        <div class="kpi-val num" style="font-size:14.5px;">台 ${formatCompactTwd(m.twNetTwd)}</div>
        <div class="kpi-sub num">美 $${formatNum(m.usNetUsd, 0)} (${formatCompactTwd(m.usNetTwd)})</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">總持股曝險市值</div>
        <div class="kpi-val num">${formatCompactTwd(m.totalExposureTwd)}</div>
        <div class="kpi-sub">含融資全額部位曝險</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">總負債 (貸款＋融資)</div>
        <div class="kpi-val num ${m.totalDebtAll > 0 ? 'text-warn' : ''}">${formatCompactTwd(m.totalDebtAll)}</div>
        <div class="kpi-sub">貸款 ${formatCompactTwd(m.totalBrokerLoan)} / 融資 ${formatCompactTwd(m.totalMarginDebtAll)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">預估每月利息</div>
        <div class="kpi-val num ${m.totalMonthlyInterest > 0 ? 'text-danger' : ''}">${formatCurrencyTwd(m.totalMonthlyInterest)}</div>
        <div class="kpi-sub">累計已實現 ${formatSignedCurrencyTwd(m.totalRealizedPnL)}</div>
      </div>
    </div>
  `;

  // 2. 台美股報酬率分開對比 7_比較基準設定
  const returnsData = getLatestMarketReturns();
  const benchmarks = state.dashboard.benchmarks || [];
  const allCompareNums = [
    returnsData.tw.mtd, returnsData.tw.qtd, returnsData.tw.ytd,
    returnsData.us.mtd, returnsData.us.qtd, returnsData.us.ytd,
  ];
  benchmarks.forEach((b) => {
    allCompareNums.push(toNum(b['當月報酬%']) || 0, toNum(b['當季報酬%']) || 0, toNum(b['當年報酬%']) || 0);
  });
  const maxAbs = Math.max(10, ...allCompareNums.map((v) => Math.abs(v || 0)));

  const renderBar = (label, val, fillKind) => {
    const hasVal = val !== null && val !== undefined && Number.isFinite(val);
    const width = hasVal ? Math.min(100, Math.max(4, (Math.abs(val) / maxAbs) * 100)) : 0;
    const valClass = !hasVal ? 'text-muted' : val > 0 ? 'text-up' : val < 0 ? 'text-down' : 'text-muted';
    const fillClass = fillKind === 'us' ? 'is-us' : fillKind === 'tw' ? (val >= 0 ? 'is-up' : 'is-down') : 'is-bench';
    return `
      <div class="bar-row">
        <span class="bar-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
        <div class="bar-track">
          <div class="bar-fill ${fillClass}" style="width:${width.toFixed(1)}%"></div>
        </div>
        <span class="bar-val num ${valClass}">${hasVal ? formatSignedPct(val) : '--'}</span>
      </div>
    `;
  };

  const periods = [
    { key: 'mtd', title: '當月報酬 (MTD)', benchCol: '當月報酬%' },
    { key: 'qtd', title: '當季報酬 (QTD)', benchCol: '當季報酬%' },
    { key: 'ytd', title: '當年報酬 (YTD)', benchCol: '當年報酬%' },
  ];

  const showTwRow = state.dashboardMarket === 'ALL' || state.dashboardMarket === 'TW';
  const showUsRow = state.dashboardMarket === 'ALL' || state.dashboardMarket === 'US';

  document.getElementById('dashboard-returns-card').innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">台美股報酬率 vs. 比較基準</h2>
        <p class="card-subtitle">台股與美股分開結算，自由增減大盤對照指數</p>
      </div>
      <button id="btn-manage-benchmarks" type="button" class="btn btn-secondary btn-sm">＋ 管理追蹤基準</button>
    </div>
    ${periods
      .map((p) => {
        const filteredBenches = benchmarks.filter(
          (b) => state.dashboardMarket === 'ALL' || (isUSMarket(b.市場別) ? state.dashboardMarket === 'US' : state.dashboardMarket === 'TW')
        );
        return `
          <div class="period-compare-group">
            <div class="period-compare-head">
              <span>${p.title}</span>
            </div>
            ${showTwRow ? renderBar('台股帳戶', returnsData.tw[p.key], 'tw') : ''}
            ${showUsRow ? renderBar('美股帳戶', returnsData.us[p.key], 'us') : ''}
            ${filteredBenches.map((b) => renderBar(b.顯示名稱 || b.代號, toNum(b[p.benchCol]), 'bench')).join('')}
          </div>
        `;
      })
      .join('')}
  `;

  // 3. 資產配置與前幾大持股
  const gross = m.twMarketValTwd + m.usNetTwd + Math.max(0, m.totalAvailableCashTwd);
  const twPct = gross > 0 ? (m.twMarketValTwd / gross) * 100 : 0;
  const usPct = gross > 0 ? (m.usNetTwd / gross) * 100 : 0;
  const cashPct = gross > 0 ? (Math.max(0, m.totalAvailableCashTwd) / gross) * 100 : 0;

  const topHoldings = [...m.enrichedHoldings]
    .sort((a, b) => b._marketValueTwd - a._marketValueTwd)
    .slice(0, 5);
  const navBase = m.displayNavTwd > 0 ? m.displayNavTwd : m.totalExposureTwd;

  document.getElementById('dashboard-allocation-card').innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">資產配置與核心部位</h2>
        <p class="card-subtitle">台股 vs. 美股 vs. 現金｜前 5 大持股佔淨值比</p>
      </div>
    </div>
    <div class="stacked-bar">
      <div class="stack-tw" style="width:${twPct.toFixed(1)}%"></div>
      <div class="stack-us" style="width:${usPct.toFixed(1)}%"></div>
      <div class="stack-cash" style="width:${cashPct.toFixed(1)}%"></div>
    </div>
    <div class="legend-row">
      <span class="legend-item"><span class="legend-dot stack-tw"></span>台股 ${twPct.toFixed(1)}%</span>
      <span class="legend-item"><span class="legend-dot stack-us"></span>美股 ${usPct.toFixed(1)}%</span>
      <span class="legend-item"><span class="legend-dot stack-cash"></span>現金 ${cashPct.toFixed(1)}%</span>
    </div>
    ${
      topHoldings.length === 0
        ? '<div class="empty-state">此篩選條件尚無持股</div>'
        : topHoldings
            .map((h) => {
              const weight = navBase > 0 ? (h._marketValueTwd / navBase) * 100 : 0;
              return `
                <div class="top-holding-row">
                  <div>
                    <strong>${escapeHtml(h.代號)}</strong>
                    <span class="text-muted">${escapeHtml(h.名稱)}</span>
                  </div>
                  <div class="num">
                    <span>${formatCompactTwd(h._marketValueTwd)}</span>
                    <span class="badge badge-neutral">${weight.toFixed(1)}%</span>
                  </div>
                </div>
              `;
            })
            .join('')
    }
  `;

  // 4. 自動化智慧單提醒卡片
  const alerts = buildSmartOrderAlerts(m.enrichedHoldings);
  document.getElementById('dashboard-alerts-card').innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">今日智慧單提醒</h2>
        <p class="card-subtitle">依策略類型（網格買賣階 / 波段保本與階梯移動停利）自動監控；無策略與存股保持靜音</p>
      </div>
      <span class="badge badge-neutral">${alerts.length} 則提醒</span>
    </div>
    ${
      alerts.length === 0
        ? '<div class="empty-state">目前無觸發智慧單調整條件的個股。</div>'
        : `<div class="alert-list">
            ${alerts
              .map(
                (a) => `
              <div class="alert-item alert-${a.type}">
                <div>
                  <div class="alert-title">${escapeHtml(a.title)}</div>
                  <div class="alert-desc">${escapeHtml(a.desc)}</div>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" data-jump-strategy="${escapeHtml(a.holdingId)}">試算</button>
              </div>`
              )
              .join('')}
          </div>`
    }
  `;
}

// ============================ 分頁二：持股與資金管理 ============================

function renderPortfolioView() {
  const allMetrics = computePortfolioMetrics('ALL', 'ALL');
  const snaps = allMetrics.brokerSnaps;

  // 1. 券商資金與槓桿總管區（手動 + 自動混合）
  document.getElementById('funds-summary-strip').innerHTML = `
    <span>總本金(含貸款)：<strong class="num">${formatCurrencyTwd(allMetrics.totalPrincipalWithLoan)}</strong></span>
    <span>總貸款＋融資：<strong class="num ${allMetrics.totalDebtAll > 0 ? 'text-warn' : ''}">${formatCurrencyTwd(allMetrics.totalDebtAll)}</strong></span>
    <span>自動可用現金：<strong class="num">${formatCurrencyTwd(allMetrics.totalAvailableCashTwd)}</strong></span>
  `;

  const fundsListEl = document.getElementById('funds-list');
  if (snaps.length === 0) {
    fundsListEl.innerHTML = '<div class="empty-state">尚無券商資料，請點擊右上角「+ 新增券商」建立。</div>';
  } else {
    fundsListEl.innerHTML = snaps
      .map((b) => {
        const cashClass = b.availableCashTwd < 0 ? 'text-danger' : 'text-primary';
        const pnlClass = b.realizedPnL > 0 ? 'text-up' : b.realizedPnL < 0 ? 'text-down' : '';
        return `
          <div class="fund-card" data-edit-fund="${escapeHtml(b.broker)}">
            <div class="fund-card-head">
              <span class="fund-broker-name">${escapeHtml(b.broker)}</span>
              <span class="badge badge-neutral">編輯手動項目</span>
            </div>
            <div class="fund-metrics-grid">
              <div>
                <div class="fund-metric-label">總本金(含貸款)</div>
                <div class="fund-metric-val num">${formatCompactTwd(b.principal)}</div>
              </div>
              <div>
                <div class="fund-metric-label">貸款金額 / 利率</div>
                <div class="fund-metric-val num ${b.loanAmount > 0 ? 'text-warn' : ''}">${formatCompactTwd(b.loanAmount)} (${b.loanRate}%)</div>
              </div>
              <div>
                <div class="fund-metric-label">累計已實現損益</div>
                <div class="fund-metric-val num ${pnlClass}">${formatSignedCurrencyTwd(b.realizedPnL)}</div>
              </div>
            </div>
            <div class="fund-auto-strip num">
              <span>自動可用現金：<strong class="${cashClass}">${formatCompactTwd(b.availableCashTwd)}</strong></span>
              <span>自動融資總額：<strong>${formatCompactTwd(b.marginDebtTwd)}</strong></span>
              <span>融資自備/融券保：<strong>${formatCompactTwd(b.marginAndShortDepositTwd)}</strong></span>
              <span>自動質押市值：<strong>${formatCompactTwd(b.pledgeValueTwd)}</strong></span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 2. 子頁籤切換狀態
  const isHoldingsTab = state.portfolioSubTab === 'holdings';
  document.getElementById('subtab-holdings').classList.toggle('active', isHoldingsTab);
  document.getElementById('subtab-transactions').classList.toggle('active', !isHoldingsTab);
  document.getElementById('portfolio-holdings-panel').classList.toggle('hidden', !isHoldingsTab);
  document.getElementById('portfolio-transactions-panel').classList.toggle('hidden', isHoldingsTab);
  document.getElementById('btn-add-holding').classList.toggle('hidden', !isHoldingsTab);

  if (isHoldingsTab) {
    renderHoldingsListPanel(allMetrics);
  } else {
    renderTransactionsPanel();
  }
}

function renderHoldingsListPanel(allMetrics) {
  const brokers = getAllBrokersList();
  if (state.portfolioBroker !== 'ALL' && !brokers.includes(state.portfolioBroker)) {
    state.portfolioBroker = 'ALL';
  }

  document.getElementById('portfolio-broker-pills').innerHTML = [
    { key: 'ALL', label: '全部券商' },
    ...brokers.map((b) => ({ key: b, label: b })),
  ]
    .map(
      (p) =>
        `<button type="button" class="pill-btn ${state.portfolioBroker === p.key ? 'active' : ''}" data-port-broker="${escapeHtml(p.key)}">${escapeHtml(p.label)}</button>`
    )
    .join('');

  document.getElementById('portfolio-market-pills').innerHTML = [
    { key: 'ALL', label: '全部市場' },
    { key: 'TW', label: 'TW 台股' },
    { key: 'US', label: 'US 美股' },
  ]
    .map(
      (m) =>
        `<button type="button" class="seg-btn ${state.portfolioMarket === m.key ? 'active' : ''}" data-port-market="${m.key}">${m.label}</button>`
    )
    .join('');

  const totalNavBase = allMetrics.combinedNavTwd > 0 ? allMetrics.combinedNavTwd : allMetrics.totalExposureTwd;
  const filtered = allMetrics.enrichedHoldings.filter((h) => {
    const matchBroker = state.portfolioBroker === 'ALL' || String(h.券商).trim() === state.portfolioBroker;
    const matchMarket = state.portfolioMarket === 'ALL' || (state.portfolioMarket === 'US' ? h._isUS : !h._isUS);
    return matchBroker && matchMarket;
  });

  const holdingsListEl = document.getElementById('holdings-list');
  if (filtered.length === 0) {
    holdingsListEl.innerHTML = '<div class="empty-state">此篩選條件下尚無持股紀錄。</div>';
    return;
  }

  holdingsListEl.innerHTML = filtered
    .map((h) => {
      const currencyPrefix = h._isUS ? '$' : 'NT$';
      const pnlClass = h._pnlTwd > 0 ? 'text-up' : h._pnlTwd < 0 ? 'text-down' : 'text-muted';
      const dayPct = toNum(h['漲跌幅%']);
      const dayPctClass = dayPct > 0 ? 'text-up' : dayPct < 0 ? 'text-down' : 'text-muted';
      const weightPct = totalNavBase > 0 ? (h._marketValueTwd / totalNavBase) * 100 : 0;

      const tradeType = String(h.交易類型 || '現股').trim();
      const tradeBadgeClass =
        tradeType === '融資' ? 'badge-margin' :
        tradeType === '質押' ? 'badge-pledge' :
        tradeType === '融券' ? 'badge-short' : 'badge-spot';
      const marginRate = toNum(h['融資利率%']) || 0;
      const tradeLabel = tradeType === '融資' && marginRate > 0 ? `融資 ${marginRate}%` : tradeType;

      return `
        <article class="holding-card">
          <div class="holding-top">
            <div>
              <div class="holding-title-line">
                <span class="holding-symbol num">${escapeHtml(h.代號)}</span>
                <span class="holding-name">${escapeHtml(h.名稱)}</span>
                <span class="badge ${tradeBadgeClass}">${escapeHtml(tradeLabel)}</span>
                <span class="badge badge-neutral">${escapeHtml(h.券商)}</span>
              </div>
              <div class="kpi-sub" style="margin-top:4px;">
                佔總資金 <strong class="num">${weightPct.toFixed(1)}%</strong>
                ${dayPct !== null ? ` ｜ 今日 <strong class="num ${dayPctClass}">${formatSignedPct(dayPct)}</strong>` : ''}
                ${toNum(h.買進後最高價) ? ` ｜ 高點 <span class="num">${formatPrice(toNum(h.買進後最高價), 2)}</span>` : ''}
              </div>
            </div>
            <div class="holding-pnl-col">
              <div class="holding-pnl-val num ${pnlClass}">${formatSignedCurrencyTwd(h._pnlTwd)}</div>
              <div class="holding-pnl-pct num ${pnlClass}">${formatSignedPct(h._pnlPct)}</div>
            </div>
          </div>

          <div class="holding-mid-grid">
            <div>
              <div class="holding-mid-label">持有數量</div>
              <div class="holding-mid-val num">${formatSharesDisplay(h._shares, h._isUS)}</div>
            </div>
            <div>
              <div class="holding-mid-label">現價</div>
              <div class="holding-mid-val num">${currencyPrefix}${formatPrice(h._price, 2)}</div>
            </div>
            <div>
              <div class="holding-mid-label">成本均價</div>
              <div class="holding-mid-val num">${currencyPrefix}${formatPrice(h._cost, 2)}</div>
            </div>
            <div>
              <div class="holding-mid-label">市值(TWD)</div>
              <div class="holding-mid-val num">${formatCompactTwd(h._marketValueTwd)}</div>
            </div>
          </div>

          <div class="holding-bottom-bar">
            <span>${h.智慧單設定紀錄 ? `智慧單：${escapeHtml(h.智慧單設定紀錄)}` : `策略：${escapeHtml(h.採用策略 || '未指定')}`}</span>
            <div class="holding-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-jump-strategy="${escapeHtml(h.ID)}">智慧單試算</button>
              <button type="button" class="btn btn-danger btn-sm" data-sell-holding="${escapeHtml(h.ID)}">賣出</button>
              <button type="button" class="btn btn-secondary btn-sm" data-edit-holding="${escapeHtml(h.ID)}">編輯</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderTransactionsPanel() {
  const brokers = getAllBrokersList();
  document.getElementById('tx-broker-pills').innerHTML = [
    { key: 'ALL', label: '全部券商' },
    ...brokers.map((b) => ({ key: b, label: b })),
  ]
    .map(
      (p) =>
        `<button type="button" class="pill-btn ${state.txBroker === p.key ? 'active' : ''}" data-tx-broker="${escapeHtml(p.key)}">${escapeHtml(p.label)}</button>`
    )
    .join('');

  const txs = (state.dashboard.transactions || [])
    .filter((t) => state.txBroker === 'ALL' || String(t.券商).trim() === state.txBroker)
    .slice()
    .sort((a, b) => (String(b.日期 || '') > String(a.日期 || '') ? 1 : -1));

  const listEl = document.getElementById('transactions-list');
  if (txs.length === 0) {
    listEl.innerHTML = '<div class="empty-state">尚無已實現平倉交易紀錄。</div>';
    return;
  }

  listEl.innerHTML = txs
    .map((t) => {
      const pnl = toNum(t.已實現損益) || 0;
      const pnlClass = pnl > 0 ? 'text-up' : pnl < 0 ? 'text-down' : 'text-muted';
      const isUS = isUSMarket(t.市場);
      return `
        <article class="holding-card">
          <div class="holding-top">
            <div>
              <div class="holding-title-line">
                <span class="holding-symbol num">${escapeHtml(t.代號)}</span>
                <span class="holding-name">${escapeHtml(t.名稱)}</span>
                <span class="badge badge-neutral">${escapeHtml(t.買賣別 || '賣出')} · ${escapeHtml(t.交易類型 || '現股')}</span>
                <span class="badge badge-neutral">${escapeHtml(t.券商)}</span>
              </div>
              <div class="kpi-sub" style="margin-top:4px;">
                日期 ${escapeHtml(normalizeDateStr(t.日期))} ｜ ${formatSharesDisplay(toNum(t.股數) || 0, isUS)} @ ${isUS ? '$' : 'NT$'}${formatPrice(toNum(t.成交價) || 0, 2)} ｜ 費稅 ${formatNum(toNum(t.手續費與稅) || 0, 0)}
              </div>
            </div>
            <div class="holding-pnl-col">
              <div class="holding-pnl-val num ${pnlClass}">${formatSignedCurrencyTwd(pnl)}</div>
              <div class="kpi-sub">已實現損益</div>
            </div>
          </div>
          <div class="holding-bottom-bar">
            <span>${t.策略 ? `策略：${escapeHtml(t.策略)}` : ''}${t.備註 ? ` ・ ${escapeHtml(t.備註)}` : ''}</span>
            <button type="button" class="btn btn-danger btn-sm" data-delete-tx="${escapeHtml(t.ID)}">刪除紀錄</button>
          </div>
        </article>
      `;
    })
    .join('');
}

// ============================ 分頁三：策略檢查表與智慧單試算 ============================

function renderStrategyView() {
  const strategies = state.dashboard.strategies || [];
  const holdings = state.dashboard.holdings || [];

  const stratSelect = document.getElementById('calc-strategy-select');
  if (!state.selectedStrategyName || !strategies.some((s) => s.策略名稱 === state.selectedStrategyName)) {
    state.selectedStrategyName = strategies[0] ? strategies[0].策略名稱 : '';
    state.checklistChecked = {};
    syncCalculatorInputsFromStrategy(strategies[0]);
  }

  stratSelect.innerHTML = strategies.length
    ? strategies
        .map(
          (s) =>
            `<option value="${escapeHtml(s.策略名稱)}" ${s.策略名稱 === state.selectedStrategyName ? 'selected' : ''}>${escapeHtml(s.策略名稱)}</option>`
        )
        .join('')
    : '<option value="">請先新增策略</option>';

  const holdingSelect = document.getElementById('calc-holding-select');
  holdingSelect.innerHTML =
    '<option value="">-- 新建買進部位 --</option>' +
    holdings
      .map(
        (h) =>
          `<option value="${escapeHtml(h.ID)}" ${h.ID === state.selectedCalcHoldingId ? 'selected' : ''}>${escapeHtml(h.代號)} ${escapeHtml(h.名稱)} (${escapeHtml(h.券商)})</option>`
      )
      .join('');

  const brokerInput = document.getElementById('calc-broker');
  if (!brokerInput.value.trim()) {
    brokerInput.value = getAllBrokersList()[0] || '永豐大戶投';
  }

  renderStrategyCalculatorUI();
  renderStrategyRulesList();
}

function syncCalculatorInputsFromStrategy(strat) {
  if (!strat) return;
  const sType = String(strat.策略類型 || 'none').trim().toLowerCase();
  if (sType === 'grid') {
    document.getElementById('calc-base-lots').value = toNum(strat.初始基數設定) || '';
    document.getElementById('calc-grid-pct').value = strat['網格間距%'] !== '' && strat['網格間距%'] !== undefined ? strat['網格間距%'] : '';
    document.getElementById('calc-tier-lots').value = strat.每階買賣張數 !== '' && strat.每階買賣張數 !== undefined ? strat.每階買賣張數 : '';
  } else if (sType === 'swing') {
    document.getElementById('calc-stop-pct').value = strat['防守停損%'] !== '' && strat['防守停損%'] !== undefined ? strat['防守停損%'] : '';
    document.getElementById('calc-breakeven-pct').value = strat['保本啟動獲利%'] !== '' && strat['保本啟動獲利%'] !== undefined ? strat['保本啟動獲利%'] : '';
    document.getElementById('calc-trailing-lines').value = formatTrailingTiersToLines(strat.階梯移動停利JSON);
  }
}

function renderStrategyCalculatorUI() {
  const strategies = state.dashboard.strategies || [];
  const currentStrat = strategies.find((s) => s.策略名稱 === state.selectedStrategyName) || strategies[0];
  const sType = currentStrat ? String(currentStrat.策略類型 || 'none').trim().toLowerCase() : 'none';

  // 1. 依策略類型顯示/隱藏專用輸入區
  const noticeEl = document.getElementById('calc-strategy-type-notice');
  const gridRow = document.getElementById('calc-grid-inputs-row');
  const swingRow = document.getElementById('calc-swing-inputs-row');
  const checklistSec = document.getElementById('calc-checklist-section');
  const smartCardsEl = document.getElementById('calc-smart-order-cards');

  gridRow.classList.toggle('hidden', sType !== 'grid');
  swingRow.classList.toggle('hidden', sType !== 'swing');
  checklistSec.classList.toggle('hidden', sType === 'none');

  if (sType === 'none') {
    noticeEl.textContent = '「無策略（純紀錄）」模式：不需勾選檢查清單，直接填寫買進資訊即可寫入持股明細，盤後不跳提醒。';
    noticeEl.className = 'status-banner is-info';
    noticeEl.classList.remove('hidden');
  } else if (sType === 'dividend') {
    noticeEl.textContent = '「長線存股」模式：買進前核對檢查清單即可，無停損價與網格買賣點。';
    noticeEl.className = 'status-banner is-ok';
    noticeEl.classList.remove('hidden');
  } else {
    noticeEl.classList.add('hidden');
  }

  // 2. 檢查項目清單
  const checklistItems = sType === 'none' ? [] : parseChecklistItems(currentStrat ? currentStrat.買進前檢查項目JSON : '[]');
  const container = document.getElementById('calc-checklist-container');
  const progressBadge = document.getElementById('calc-checklist-progress');
  const confirmBtn = document.getElementById('btn-confirm-buy-holding');

  if (checklistItems.length === 0) {
    container.innerHTML = '<div class="text-muted" style="font-size:12.5px;">無需檢查項目，可直接寫入持股。</div>';
    progressBadge.textContent = '0 / 0';
    confirmBtn.disabled = false;
  } else {
    let checkedCount = 0;
    container.innerHTML = checklistItems
      .map((item, idx) => {
        const isChecked = Boolean(state.checklistChecked[idx]);
        if (isChecked) checkedCount++;
        return `
          <label class="check-row">
            <input type="checkbox" data-check-idx="${idx}" ${isChecked ? 'checked' : ''} />
            <span>${escapeHtml(item)}</span>
          </label>
        `;
      })
      .join('');
    progressBadge.textContent = `${checkedCount} / ${checklistItems.length}`;
    const allPassed = checkedCount === checklistItems.length;
    progressBadge.className = allPassed ? 'badge badge-holding' : 'badge badge-neutral';
    confirmBtn.disabled = !allPassed;
  }

  // 3. 依策略類型動態生成智慧單卡片
  const price = toNum(document.getElementById('calc-price').value);
  const qty = toNum(document.getElementById('calc-qty').value);
  const market = document.getElementById('calc-market').value;
  const isUS = market === 'US';
  const unitLabel = isUS ? 'USD' : '元';
  const estAmount = price && qty ? price * qty * (isUS ? getUsdTwdRate() : 1) : null;

  if (sType === 'none' || sType === 'dividend') {
    smartCardsEl.innerHTML = `
      <div class="checklist-header" style="margin-bottom:0;">
        <span>${sType === 'none' ? '純紀錄模式（無智慧單參數）' : '長線存股模式（無停損／無網格）'}</span>
        ${estAmount ? `<span class="num text-muted" style="font-size:12px;">預計投入 ${formatCompactTwd(estAmount)}</span>` : ''}
      </div>
    `;
  } else if (sType === 'grid') {
    const gridPct = toNum(document.getElementById('calc-grid-pct').value);
    const tierLots = toNum(document.getElementById('calc-tier-lots').value) || 1;
    const baseLots = toNum(document.getElementById('calc-base-lots').value) || (qty ? qty / 1000 : 0);

    const buy1 = price && gridPct ? price * (1 - gridPct / 100) : null;
    const buy2 = price && gridPct ? price * (1 - (gridPct * 2) / 100) : null;
    const sell1 = price && gridPct ? price * (1 + gridPct / 100) : null;
    const sell2 = price && gridPct ? price * (1 + (gridPct * 2) / 100) : null;

    smartCardsEl.innerHTML = `
      <div class="checklist-header" style="margin-bottom:4px;">
        <span>存股網格雙向掛單參數（無停損）</span>
        ${estAmount ? `<span class="num text-muted" style="font-size:12px;">起手約 ${formatCompactTwd(estAmount)} (${baseLots || 0}張)</span>` : ''}
      </div>
      ${
        !gridPct
          ? '<div class="text-warn" style="font-size:12.5px;">請輸入「網格間距 %」與「每階買賣張數」以計算這階與下一階價格。</div>'
          : `<div class="smart-order-grid">
              <div class="smart-param-card">
                <div class="smart-param-label">這階向下買進 (-${gridPct}%)</div>
                <div class="smart-param-val num text-down">${buy1 ? `${formatPrice(buy1, 2)} ${unitLabel}` : '--'}</div>
                <div class="smart-param-sub">買進數量：${tierLots} 張</div>
              </div>
              <div class="smart-param-card">
                <div class="smart-param-label">這階向上賣出 (+${gridPct}%)</div>
                <div class="smart-param-val num text-up">${sell1 ? `${formatPrice(sell1, 2)} ${unitLabel}` : '--'}</div>
                <div class="smart-param-sub">賣出數量：${tierLots} 張</div>
              </div>
              <div class="smart-param-card">
                <div class="smart-param-label">下一階向下加碼 (-${gridPct * 2}%)</div>
                <div class="smart-param-val num text-warn">${buy2 ? `${formatPrice(buy2, 2)} ${unitLabel}` : '--'}</div>
                <div class="smart-param-sub">買進數量：${tierLots} 張</div>
              </div>
              <div class="smart-param-card">
                <div class="smart-param-label">下一階向上減碼 (+${gridPct * 2}%)</div>
                <div class="smart-param-val num text-up">${sell2 ? `${formatPrice(sell2, 2)} ${unitLabel}` : '--'}</div>
                <div class="smart-param-sub">賣出數量：${tierLots} 張</div>
              </div>
            </div>`
      }
    `;
  } else if (sType === 'swing') {
    const stopPct = toNum(document.getElementById('calc-stop-pct').value) || 0;
    const breakevenPct = toNum(document.getElementById('calc-breakeven-pct').value) || 0;
    const tiers = parseTrailingTiers(document.getElementById('calc-trailing-lines').value);

    const stopPrice = price && stopPct ? price * (1 - stopPct / 100) : null;
    const breakevenPrice = price && breakevenPct ? price * (1 + breakevenPct / 100) : null;

    smartCardsEl.innerHTML = `
      <div class="checklist-header" style="margin-bottom:4px;">
        <span>波段防守與移動停利參數（無網格）</span>
        ${estAmount ? `<span class="num text-muted" style="font-size:12px;">部位約 ${formatCompactTwd(estAmount)}</span>` : ''}
      </div>
      <div class="smart-order-grid">
        <div class="smart-param-card">
          <div class="smart-param-label">初始防守停損價 (-${stopPct}%)</div>
          <div class="smart-param-val num text-down">${stopPrice ? `${formatPrice(stopPrice, 2)} ${unitLabel}` : '--'}</div>
          <div class="smart-param-sub">進場先掛單防守</div>
        </div>
        <div class="smart-param-card">
          <div class="smart-param-label">保本啟動目標價 (${breakevenPct ? `+${breakevenPct}%` : '未設'})</div>
          <div class="smart-param-val num text-warn">${breakevenPrice ? `${formatPrice(breakevenPrice, 2)} ${unitLabel}` : '--'}</div>
          <div class="smart-param-sub">達標即移停損至成本 ${price ? formatPrice(price, 2) : '--'}</div>
        </div>
      </div>
      ${
        tiers.length > 0
          ? `<div class="tier-table">
              ${tiers
                .map((t) => {
                  const triggerP = price ? price * (1 + t.minProfitPct / 100) : null;
                  const protectP = triggerP ? triggerP * (1 - t.pullbackPct / 100) : null;
                  return `
                    <div class="tier-row num">
                      <span>獲利達 <strong>+${t.minProfitPct}%</strong>${triggerP ? ` (${formatPrice(triggerP, 2)})` : ''}</span>
                      <span>高點回檔 <strong>${t.pullbackPct}%</strong> 停利${protectP ? ` (約 ${formatPrice(protectP, 2)})` : ''}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>`
          : ''
      }
    `;
  }

  document.getElementById('btn-save-smart-order-to-holding').disabled = !state.selectedCalcHoldingId;
}

function buildSmartOrderSummaryText() {
  const strategies = state.dashboard.strategies || [];
  const currentStrat = strategies.find((s) => s.策略名稱 === state.selectedStrategyName) || strategies[0];
  const sType = currentStrat ? String(currentStrat.策略類型 || 'none').trim().toLowerCase() : 'none';
  const price = toNum(document.getElementById('calc-price').value);
  const unit = document.getElementById('calc-market').value === 'US' ? 'USD' : '元';

  if (sType === 'none') return '純紀錄部位';
  if (sType === 'dividend') return '長線存股紀律買進';
  if (sType === 'grid') {
    const gridPct = toNum(document.getElementById('calc-grid-pct').value);
    const tierLots = toNum(document.getElementById('calc-tier-lots').value) || 1;
    if (!price || !gridPct) return `網格 ${gridPct || '--'}%｜每階 ${tierLots} 張`;
    const b1 = formatPrice(price * (1 - gridPct / 100), 2);
    const s1 = formatPrice(price * (1 + gridPct / 100), 2);
    return `網格 ${gridPct}% 每階${tierLots}張｜買進 ${b1}${unit}｜賣出 ${s1}${unit}`;
  }
  const stopPct = toNum(document.getElementById('calc-stop-pct').value) || 0;
  const bePct = toNum(document.getElementById('calc-breakeven-pct').value) || 0;
  const stopTxt = price && stopPct ? `停損 ${formatPrice(price * (1 - stopPct / 100), 2)}${unit}` : `停損 ${stopPct}%`;
  const beTxt = bePct ? `｜保本 +${bePct}%` : '';
  return `${stopTxt}${beTxt}`;
}

function buildSmartOrderParamsPayload() {
  const strategies = state.dashboard.strategies || [];
  const currentStrat = strategies.find((s) => s.策略名稱 === state.selectedStrategyName) || strategies[0];
  const sType = currentStrat ? String(currentStrat.策略類型 || 'none').trim().toLowerCase() : 'none';

  if (sType === 'grid') {
    return {
      gridPct: toNum(document.getElementById('calc-grid-pct').value) || '',
      tierLots: toNum(document.getElementById('calc-tier-lots').value) || '',
    };
  }
  if (sType === 'swing') {
    return {
      stopPct: toNum(document.getElementById('calc-stop-pct').value) || '',
      breakevenPct: toNum(document.getElementById('calc-breakeven-pct').value) || '',
      tiers: parseTrailingTiers(document.getElementById('calc-trailing-lines').value),
    };
  }
  return {};
}

function renderStrategyRulesList() {
  const strategies = state.dashboard.strategies || [];
  const container = document.getElementById('strategy-rules-list');

  if (strategies.length === 0) {
    container.innerHTML = '<div class="empty-state">尚未建立策略模板，請點擊「+ 新增策略」。</div>';
    return;
  }

  const typeLabelMap = { none: '純紀錄', dividend: '長線存股', grid: '網格分批', swing: '波段趨勢' };

  container.innerHTML = strategies
    .map((s) => {
      const sType = String(s.策略類型 || 'none').trim().toLowerCase();
      const checks = parseChecklistItems(s.買進前檢查項目JSON);
      const tiers = parseTrailingTiers(s.階梯移動停利JSON);
      return `
        <div class="strategy-rule-card">
          <div class="strategy-rule-head">
            <span class="strategy-rule-name">${escapeHtml(s.策略名稱)}</span>
            <button type="button" class="btn btn-secondary btn-sm" data-edit-strategy="${escapeHtml(s.策略名稱)}">編輯</button>
          </div>
          <div class="strategy-rule-params">
            <span class="badge badge-spot">${escapeHtml(typeLabelMap[sType] || sType)}</span>
            ${sType === 'grid' && s['網格間距%'] ? `<span class="badge badge-margin">網格 ${s['網格間距%']}%</span>` : ''}
            ${sType === 'grid' && s.每階買賣張數 ? `<span class="badge badge-neutral">每階 ${s.每階買賣張數} 張</span>` : ''}
            ${sType === 'swing' && s['防守停損%'] ? `<span class="badge badge-margin">停損 ${s['防守停損%']}%</span>` : ''}
            ${sType === 'swing' && s['保本啟動獲利%'] ? `<span class="badge badge-neutral">保本 +${s['保本啟動獲利%']}%</span>` : ''}
            ${sType === 'swing' && tiers.length ? `<span class="badge badge-neutral">移動停利 ${tiers.length} 階</span>` : ''}
          </div>
          <div class="kpi-sub">檢查項目 ${checks.length} 項${s.備註 ? ` ・ ${escapeHtml(s.備註)}` : ''}</div>
        </div>
      `;
    })
    .join('');
}

// ============================ 分頁四：類股雷達（純台股） ============================

function renderSectorsView() {
  const data = state.sectors;
  const listEl = document.getElementById('sector-list');
  const majorTabsEl = document.getElementById('sector-major-tabs');
  const summaryEl = document.getElementById('sector-summary-text');

  if (!data) {
    majorTabsEl.innerHTML = '';
    summaryEl.textContent = '載入中...';
    listEl.innerHTML = '<div class="empty-state">正在載入台股類股雷達資料...</div>';
    return;
  }

  const majorCategories = data.majorCategories || [];
  const allSubCount = (data.subCategoryRanking || []).length;

  const tabDefs = [
    { key: 'ALL', label: `全部 ${allSubCount}` },
    ...majorCategories.map((m) => ({
      key: m.majorCategory,
      label: `${m.majorCategory} ${m.subGroupCount || (m.subGroups ? m.subGroups.length : 0)}`,
    })),
  ];

  if (state.sectorMajor !== 'ALL' && !majorCategories.some((m) => m.majorCategory === state.sectorMajor)) {
    state.sectorMajor = 'ALL';
  }

  majorTabsEl.innerHTML = tabDefs
    .map(
      (t) =>
        `<button type="button" class="pill-btn ${state.sectorMajor === t.key ? 'active' : ''}" data-sector-major="${escapeHtml(t.key)}">${escapeHtml(t.label)}</button>`
    )
    .join('');

  document.querySelectorAll('#sector-period-pills .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.period === state.sectorPeriod);
  });
  document.getElementById('sector-sort-indicator').textContent = state.sectorSortDesc ? '▼' : '▲';

  let groups = [];
  if (state.sectorMajor === 'ALL') {
    const mergedStocksBySub = {};
    majorCategories.forEach((m) => {
      (m.subGroups || []).forEach((sg) => {
        if (!mergedStocksBySub[sg.subCategory]) mergedStocksBySub[sg.subCategory] = new Map();
        (sg.stocks || []).forEach((st) => {
          if (isUSMarket(st.market)) return;
          if (!mergedStocksBySub[sg.subCategory].has(st.symbol)) {
            mergedStocksBySub[sg.subCategory].set(st.symbol, st);
          }
        });
      });
    });

    groups = (data.subCategoryRanking || []).map((r) => ({
      key: `ALL::${r.subCategory}`,
      subCategory: r.subCategory,
      majorLabel: (r.majorCategories || []).join('・'),
      count: r.count,
      avgChangePct: r.avgChangePct,
      avgChange5d: r.avgChange5d,
      avgChange20d: r.avgChange20d,
      stocks: Array.from((mergedStocksBySub[r.subCategory] || new Map()).values()),
    }));
  } else {
    const hitMajor = majorCategories.find((m) => m.majorCategory === state.sectorMajor);
    groups = ((hitMajor && hitMajor.subGroups) || []).map((sg) => ({
      key: `${hitMajor.majorCategory}::${sg.subCategory}`,
      subCategory: sg.subCategory,
      majorLabel: hitMajor.majorCategory,
      count: sg.count,
      avgChangePct: sg.avgChangePct,
      avgChange5d: sg.avgChange5d,
      avgChange20d: sg.avgChange20d,
      stocks: (sg.stocks || []).filter((st) => !isUSMarket(st.market)),
    }));
  }

  const q = state.sectorSearch.trim().toLowerCase();
  const heldSymbolSet = new Set(
    (state.dashboard.holdings || [])
      .filter((h) => !isUSMarket(h.市場))
      .map((h) => String(h.代號 || '').trim().toUpperCase())
  );

  let filteredGroups = groups;
  if (q) {
    filteredGroups = groups
      .map((g) => {
        const groupMatched = g.subCategory.toLowerCase().includes(q) || g.majorLabel.toLowerCase().includes(q);
        const matchedStocks = g.stocks.filter(
          (st) =>
            String(st.symbol || '').toLowerCase().includes(q) ||
            String(st.name || '').toLowerCase().includes(q)
        );
        if (!groupMatched && matchedStocks.length === 0) return null;
        return {
          ...g,
          _autoExpand: matchedStocks.length > 0 && !groupMatched,
          _visibleStocks: matchedStocks.length > 0 && !groupMatched ? matchedStocks : g.stocks,
        };
      })
      .filter(Boolean);
  } else {
    filteredGroups = groups.map((g) => ({ ...g, _autoExpand: false, _visibleStocks: g.stocks }));
  }

  const getGroupMetric = (g) => {
    if (state.sectorPeriod === '5d') return toNum(g.avgChange5d);
    if (state.sectorPeriod === '20d') return toNum(g.avgChange20d);
    return toNum(g.avgChangePct);
  };

  const getStockMetric = (st) => {
    if (state.sectorPeriod === '5d') return toNum(st.change5d);
    if (state.sectorPeriod === '20d') return toNum(st.change20d);
    return toNum(st.changePct);
  };

  filteredGroups.sort((a, b) => {
    const va = getGroupMetric(a);
    const vb = getGroupMetric(b);
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    return state.sectorSortDesc ? vb - va : va - vb;
  });

  const periodLabel = state.sectorPeriod === '5d' ? '5日' : state.sectorPeriod === '20d' ? '20日' : '當日';
  summaryEl.textContent = `顯示 ${filteredGroups.length} 個台股族群・${periodLabel}平均漲跌幅`;

  if (filteredGroups.length === 0) {
    listEl.innerHTML = '<div class="empty-state">找不到符合搜尋條件的台股類股或個股。</div>';
    return;
  }

  listEl.innerHTML = filteredGroups
    .map((g) => {
      const avgVal = getGroupMetric(g);
      const pillClass = avgVal === null ? 'is-flat' : avgVal > 0 ? 'is-up' : avgVal < 0 ? 'is-down' : 'is-flat';
      const isOpen = Boolean(state.sectorExpanded[g.key] || g._autoExpand);

      const sortedStocks = [...g._visibleStocks].sort((a, b) => {
        const va = getStockMetric(a);
        const vb = getStockMetric(b);
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return state.sectorSortDesc ? vb - va : va - vb;
      });

      const heldCount = g.stocks.filter((st) => heldSymbolSet.has(String(st.symbol || '').toUpperCase())).length;

      return `
        <div class="sector-item ${isOpen ? 'is-open' : ''}">
          <button type="button" class="sector-row-btn" data-toggle-sector="${escapeHtml(g.key)}">
            <div class="sector-row-left">
              <div class="sector-sub-name">
                <span>${escapeHtml(g.subCategory)}</span>
                ${heldCount > 0 ? `<span class="badge badge-holding">持股 ${heldCount}</span>` : ''}
              </div>
              <div class="sector-row-meta">${g.count} 檔${g.majorLabel && state.sectorMajor === 'ALL' ? ` ・ ${escapeHtml(g.majorLabel)}` : ''}</div>
            </div>
            <div class="sector-row-right">
              <span class="sector-pct-pill num ${pillClass}">${avgVal !== null ? formatSignedPct(avgVal) : '--'}</span>
              <span class="chevron">▼</span>
            </div>
          </button>

          <div class="sector-stocks-panel">
            ${sortedStocks
              .map((st) => {
                const stPct = getStockMetric(st);
                const stClass = stPct === null ? 'text-muted' : stPct > 0 ? 'text-up' : stPct < 0 ? 'text-down' : 'text-muted';
                const isHeld = heldSymbolSet.has(String(st.symbol || '').toUpperCase());
                const stPrice = toNum(st.price);
                return `
                  <div class="sector-stock-row">
                    <div class="sector-stock-left">
                      <span class="sector-stock-code num">${escapeHtml(st.symbol)}</span>
                      <span class="sector-stock-name">${escapeHtml(st.name)}</span>
                      ${isHeld ? '<span class="badge badge-holding">持股中</span>' : ''}
                    </div>
                    <div class="sector-stock-right">
                      <span class="sector-stock-price num">${stPrice !== null ? formatPrice(stPrice, 2) : '--'}</span>
                      <span class="sector-stock-pct num ${stClass}">${stPct !== null ? formatSignedPct(stPct) : '--'}</span>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    })
    .join('');
}

// ============================ Modals 開啟與表單邏輯 ============================

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function openSettingsModal() {
  document.getElementById('input-gas-url').value = getApiUrl();
  document.getElementById('settings-test-status').classList.add('hidden');
  openModal('modal-settings');
}

function toggleHoldingTradeFields() {
  const t = document.getElementById('holding-trade-type').value;
  document.getElementById('holding-margin-fields').classList.toggle('hidden', t !== '融資');
  document.getElementById('holding-short-fields').classList.toggle('hidden', t !== '融券');
}

function openHoldingModal(holdingId = '') {
  const form = document.getElementById('form-holding');
  form.reset();
  document.getElementById('holding-symbol-suggest').classList.add('hidden');
  document.getElementById('holding-name-suggest').classList.add('hidden');

  const stratSelect = document.getElementById('holding-strategy');
  const strategies = state.dashboard.strategies || [];
  stratSelect.innerHTML = strategies
    .map((s) => `<option value="${escapeHtml(s.策略名稱)}">${escapeHtml(s.策略名稱)}</option>`)
    .join('') || '<option value="無策略（純紀錄）">無策略（純紀錄）</option>';

  const delBtn = document.getElementById('btn-delete-holding');
  if (!holdingId) {
    document.getElementById('modal-holding-title').textContent = '新增持股';
    document.getElementById('holding-id').value = '';
    document.getElementById('holding-row-index').value = '';
    document.getElementById('holding-broker').value = getAllBrokersList()[0] || '永豐大戶投';
    document.getElementById('holding-market').value = 'TW';
    document.getElementById('holding-trade-type').value = '現股';
    document.getElementById('holding-margin-ratio').value = 60;
    document.getElementById('holding-margin-rate').value = 6.25;
    document.getElementById('holding-short-ratio').value = 90;
    delBtn.classList.add('hidden');
  } else {
    const h = (state.dashboard.holdings || []).find((item) => item.ID === holdingId);
    if (!h) return;
    document.getElementById('modal-holding-title').textContent = `編輯持股 ${h.代號}`;
    document.getElementById('holding-id').value = h.ID || '';
    document.getElementById('holding-row-index').value = h._rowIndex || '';
    document.getElementById('holding-broker').value = h.券商 || '';
    document.getElementById('holding-market').value = isUSMarket(h.市場) ? 'US' : 'TW';
    document.getElementById('holding-symbol').value = h.代號 || '';
    document.getElementById('holding-name').value = h.名稱 || '';
    document.getElementById('holding-shares').value = h.股數 ?? '';
    document.getElementById('holding-cost').value = h.成本均價 ?? '';
    document.getElementById('holding-price').value = h.現價 ?? '';
    document.getElementById('holding-trade-type').value = h.交易類型 || '現股';
    document.getElementById('holding-margin-ratio').value = toNum(h['融資成數%']) ?? 60;
    document.getElementById('holding-margin-rate').value = toNum(h['融資利率%']) ?? 6.25;
    document.getElementById('holding-short-ratio').value = toNum(h['融券成數%']) ?? 90;
    document.getElementById('holding-strategy').value = h.採用策略 || (strategies[0] && strategies[0].策略名稱) || '';
    document.getElementById('holding-base-lots').value = h.建倉基數張數 ?? '';
    document.getElementById('holding-high-price').value = h.買進後最高價 ?? '';
    document.getElementById('holding-smart-note').value = h.智慧單設定紀錄 || '';
    delBtn.classList.remove('hidden');
  }
  toggleHoldingTradeFields();
  openModal('modal-holding');
}

function renderStockAutocomplete(fieldType) {
  const market = document.getElementById('holding-market').value;
  const symBox = document.getElementById('holding-symbol-suggest');
  const nameBox = document.getElementById('holding-name-suggest');

  if (market !== 'TW') {
    symBox.classList.add('hidden');
    nameBox.classList.add('hidden');
    return;
  }

  const lookup = state.dashboard.stockLookup || [];
  const inputEl = document.getElementById(fieldType === 'symbol' ? 'holding-symbol' : 'holding-name');
  const targetBox = fieldType === 'symbol' ? symBox : nameBox;
  const otherBox = fieldType === 'symbol' ? nameBox : symBox;
  otherBox.classList.add('hidden');

  const q = inputEl.value.trim().toLowerCase();
  if (!q) {
    targetBox.classList.add('hidden');
    return;
  }

  const matches = lookup
    .filter((item) =>
      String(item.c || '').toLowerCase().includes(q) ||
      String(item.n || '').toLowerCase().includes(q)
    )
    .slice(0, 8);

  if (matches.length === 0) {
    targetBox.classList.add('hidden');
    return;
  }

  targetBox.innerHTML = matches
    .map(
      (item) => `
      <button type="button" class="autocomplete-item" data-pick-stock="${escapeHtml(item.c)}" data-pick-name="${escapeHtml(item.n)}" data-pick-price="${item.p ?? ''}">
        <span><strong class="num">${escapeHtml(item.c)}</strong> ${escapeHtml(item.n)}</span>
        <span class="num text-muted">${item.p ? `現價 ${formatPrice(item.p, 2)}` : ''}</span>
      </button>`
    )
    .join('');
  targetBox.classList.remove('hidden');
}

function openFundModal(brokerName = '') {
  const form = document.getElementById('form-fund');
  form.reset();
  const delBtn = document.getElementById('btn-delete-fund');
  const previewEl = document.getElementById('fund-auto-preview');

  if (!brokerName) {
    document.getElementById('modal-fund-title').textContent = '新增券商資金與貸款';
    document.getElementById('fund-original-broker').value = '';
    document.getElementById('fund-row-index').value = '';
    previewEl.innerHTML = '<span class="text-muted">儲存後將自動依持股計算融資額、保證金與可用現金。</span>';
    delBtn.classList.add('hidden');
  } else {
    const f = (state.dashboard.funds || []).find((item) => item.券商 === brokerName);
    if (!f) return;
    const snap = computeBrokerFundSnapshot(f, state.dashboard.holdings || [], getUsdTwdRate());
    document.getElementById('modal-fund-title').textContent = `編輯資金：${f.券商}`;
    document.getElementById('fund-original-broker').value = f.券商 || '';
    document.getElementById('fund-row-index').value = f._rowIndex || '';
    document.getElementById('fund-broker').value = f.券商 || '';
    document.getElementById('fund-principal').value = f.總本金含貸款 ?? f.投入總本金 ?? 0;
    document.getElementById('fund-loan-amount').value = f.貸款金額 ?? 0;
    document.getElementById('fund-loan-rate').value = f['貸款利率%'] ?? 0;
    document.getElementById('fund-realized-pnl').value = f.累計已實現損益 ?? 0;
    document.getElementById('fund-note').value = f.備註 || '';
    previewEl.innerHTML = `
      <span>自動可用現金：<strong class="num">${formatCurrencyTwd(snap.availableCashTwd)}</strong></span>
      <span>自動融資總額：<strong class="num">${formatCurrencyTwd(snap.marginDebtTwd)}</strong></span>
      <span>自動質押總額：<strong class="num">${formatCurrencyTwd(snap.pledgeValueTwd)}</strong></span>
    `;
    delBtn.classList.remove('hidden');
  }
  openModal('modal-fund');
}

function openSellModal(holdingId) {
  const h = (state.dashboard.holdings || []).find((item) => item.ID === holdingId);
  if (!h) return;

  const isUS = isUSMarket(h.市場);
  const shares = Math.abs(toNum(h.股數) || 0);
  const price = toNum(h.現價) || toNum(h.成本均價) || 0;

  document.getElementById('modal-sell-title').textContent = `賣出平倉：${h.代號} ${h.名稱}`;
  document.getElementById('sell-holding-id').value = h.ID;
  document.getElementById('sell-holding-row-index').value = h._rowIndex || '';
  document.getElementById('sell-holding-summary').textContent =
    `目前持有 ${formatSharesDisplay(shares, isUS)}｜成本均價 ${isUS ? '$' : 'NT$'}${formatPrice(toNum(h.成本均價) || 0, 2)}｜券商：${h.券商}`;
  document.getElementById('sell-shares').value = shares;
  document.getElementById('sell-shares').max = shares;
  document.getElementById('sell-price').value = price;
  document.getElementById('sell-fee').value = 0;
  document.getElementById('sell-date').value = formatDateToday();
  document.getElementById('sell-note').value = '';

  updateSellPreview();
  openModal('modal-sell');
}

function updateSellPreview() {
  const id = document.getElementById('sell-holding-id').value;
  const h = (state.dashboard.holdings || []).find((item) => item.ID === id);
  if (!h) return;

  const sellShares = toNum(document.getElementById('sell-shares').value) || 0;
  const sellPrice = toNum(document.getElementById('sell-price').value) || 0;
  const fee = toNum(document.getElementById('sell-fee').value) || 0;
  const cost = toNum(h.成本均價) || 0;
  const fx = isUSMarket(h.市場) ? getUsdTwdRate() : 1;
  const isShort = String(h.交易類型 || '').trim() === '融券';

  const gross = isShort ? (cost - sellPrice) * sellShares * fx : (sellPrice - cost) * sellShares * fx;
  const net = Math.round(gross - fee);
  const cls = net > 0 ? 'text-up' : net < 0 ? 'text-down' : '';

  document.getElementById('sell-pnl-preview').innerHTML = `
    <span>預估已實現損益(TWD)：<strong class="num ${cls}">${formatSignedCurrencyTwd(net)}</strong></span>
    <span class="text-muted">賣出後將同步寫入 6_交易紀錄 並累加至「${escapeHtml(h.券商)}」累計已實現損益</span>
  `;
}

function openDeleteTxModal(txId) {
  const tx = (state.dashboard.transactions || []).find((t) => t.ID === txId);
  if (!tx) return;
  document.getElementById('delete-tx-id').value = tx.ID;
  document.getElementById('delete-tx-row-index').value = tx._rowIndex || '';
  document.getElementById('delete-tx-summary').textContent =
    `${normalizeDateStr(tx.日期)} ${tx.代號} ${tx.名稱}（${tx.券商}）已實現損益：${formatSignedCurrencyTwd(toNum(tx.已實現損益) || 0)}`;
  openModal('modal-delete-tx');
}

function openBenchmarksModal() {
  renderBenchmarksModalList();
  openModal('modal-benchmarks');
}

function renderBenchmarksModalList() {
  const list = state.dashboard.benchmarks || [];
  const el = document.getElementById('benchmarks-list');
  if (list.length === 0) {
    el.innerHTML = '<div class="empty-state">尚未設定比較基準。</div>';
    return;
  }
  el.innerHTML = list
    .map(
      (b) => `
      <div class="strategy-rule-card">
        <div class="strategy-rule-head">
          <div>
            <strong>${escapeHtml(b.顯示名稱 || b.代號)}</strong>
            <span class="badge badge-neutral num">${escapeHtml(b.代號)}</span>
            <span class="badge badge-spot">${escapeHtml(b.市場別 || 'TW')}</span>
          </div>
          <button type="button" class="btn btn-danger btn-sm" data-delete-bench="${escapeHtml(b.代號)}" data-bench-row="${b._rowIndex || ''}">移除</button>
        </div>
        <div class="kpi-sub num">
          最新 ${b.最新收盤 ?? '--'} ｜ 當月 ${b['當月報酬%'] !== '' ? formatSignedPct(b['當月報酬%']) : '--'} ｜ 當季 ${b['當季報酬%'] !== '' ? formatSignedPct(b['當季報酬%']) : '--'} ｜ 當年 ${b['當年報酬%'] !== '' ? formatSignedPct(b['當年報酬%']) : '--'}
        </div>
      </div>`
    )
    .join('');
}

function toggleStrategyModalFields() {
  const t = document.getElementById('strategy-type').value;
  document.getElementById('strategy-grid-fields').classList.toggle('hidden', t !== 'grid');
  document.getElementById('strategy-swing-fields').classList.toggle('hidden', t !== 'swing');
}

function openStrategyModal(strategyName = '') {
  const form = document.getElementById('form-strategy');
  form.reset();
  const delBtn = document.getElementById('btn-delete-strategy');

  if (!strategyName) {
    document.getElementById('modal-strategy-title').textContent = '新增策略規則';
    document.getElementById('strategy-original-name').value = '';
    document.getElementById('strategy-row-index').value = '';
    document.getElementById('strategy-type').value = 'swing';
    delBtn.classList.add('hidden');
  } else {
    const s = (state.dashboard.strategies || []).find((item) => item.策略名稱 === strategyName);
    if (!s) return;
    document.getElementById('modal-strategy-title').textContent = `編輯策略：${s.策略名稱}`;
    document.getElementById('strategy-original-name').value = s.策略名稱 || '';
    document.getElementById('strategy-row-index').value = s._rowIndex || '';
    document.getElementById('strategy-name').value = s.策略名稱 || '';
    document.getElementById('strategy-type').value = s.策略類型 || 'none';
    document.getElementById('strategy-base-unit').value = s.初始基數設定 || '';
    document.getElementById('strategy-grid-pct').value = s['網格間距%'] ?? '';
    document.getElementById('strategy-tier-lots').value = s.每階買賣張數 ?? '';
    document.getElementById('strategy-stoploss-pct').value = s['防守停損%'] ?? '';
    document.getElementById('strategy-breakeven-pct').value = s['保本啟動獲利%'] ?? '';
    document.getElementById('strategy-trailing-lines').value = formatTrailingTiersToLines(s.階梯移動停利JSON);
    document.getElementById('strategy-checklist-lines').value = parseChecklistItems(s.買進前檢查項目JSON).join('\n');
    document.getElementById('strategy-note').value = s.備註 || '';
    delBtn.classList.remove('hidden');
  }
  toggleStrategyModalFields();
  openModal('modal-strategy');
}

// ============================ 事件綁定 & 導覽切換 ============================

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab-view').forEach((el) => {
    el.classList.toggle('active', el.id === `view-${tabName}`);
  });
  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  if (tabName === 'sectors') {
    if (!state.sectorsLoadedOnce) {
      loadSectorsSWR(true);
    } else {
      renderSectorsView();
    }
  }
}

function jumpToStrategyWithHolding(holdingId) {
  const h = (state.dashboard.holdings || []).find((item) => item.ID === holdingId);
  if (!h) return;

  state.selectedCalcHoldingId = h.ID;
  if (h.採用策略 && (state.dashboard.strategies || []).some((s) => s.策略名稱 === h.採用策略)) {
    state.selectedStrategyName = h.採用策略;
  }
  state.checklistChecked = {};

  const strat = (state.dashboard.strategies || []).find((s) => s.策略名稱 === state.selectedStrategyName);
  syncCalculatorInputsFromStrategy(strat);

  const custom = safeJsonParse(h.智慧單參數JSON, {});
  if (custom.gridPct) document.getElementById('calc-grid-pct').value = custom.gridPct;
  if (custom.tierLots) document.getElementById('calc-tier-lots').value = custom.tierLots;
  if (custom.stopPct) document.getElementById('calc-stop-pct').value = custom.stopPct;
  if (custom.breakevenPct) document.getElementById('calc-breakeven-pct').value = custom.breakevenPct;
  if (custom.tiers) document.getElementById('calc-trailing-lines').value = formatTrailingTiersToLines(custom.tiers);

  document.getElementById('calc-broker').value = h.券商 || '';
  document.getElementById('calc-market').value = isUSMarket(h.市場) ? 'US' : 'TW';
  document.getElementById('calc-trade-type').value = h.交易類型 || '現股';
  document.getElementById('calc-symbol').value = h.代號 || '';
  document.getElementById('calc-name').value = h.名稱 || '';
  document.getElementById('calc-price').value = toNum(h.現價) || toNum(h.成本均價) || '';
  document.getElementById('calc-qty').value = toNum(h.股數) || '';
  if (h.建倉基數張數) document.getElementById('calc-base-lots').value = h.建倉基數張數;

  switchTab('strategy');
  renderStrategyView();
}

function bindEvents() {
  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('btn-refresh').addEventListener('click', handleManualRefreshPrices);
  document.getElementById('btn-settings').addEventListener('click', openSettingsModal);

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // 總覽互動
  document.getElementById('view-dashboard').addEventListener('click', (e) => {
    const brokerBtn = e.target.closest('[data-dash-broker]');
    if (brokerBtn) {
      state.dashboardBroker = brokerBtn.dataset.dashBroker;
      renderDashboardView();
      return;
    }
    const marketBtn = e.target.closest('[data-dash-market]');
    if (marketBtn) {
      state.dashboardMarket = marketBtn.dataset.dashMarket;
      renderDashboardView();
      return;
    }
    if (e.target.closest('#btn-manage-benchmarks')) {
      openBenchmarksModal();
      return;
    }
    const jumpBtn = e.target.closest('[data-jump-strategy]');
    if (jumpBtn) {
      jumpToStrategyWithHolding(jumpBtn.dataset.jumpStrategy);
    }
  });

  // 持股 & 資金 & 交易紀錄互動
  document.getElementById('view-portfolio').addEventListener('click', (e) => {
    const subBtn = e.target.closest('[data-port-subtab]');
    if (subBtn) {
      state.portfolioSubTab = subBtn.dataset.portSubtab;
      renderPortfolioView();
      return;
    }
    const brokerBtn = e.target.closest('[data-port-broker]');
    if (brokerBtn) {
      state.portfolioBroker = brokerBtn.dataset.portBroker;
      renderPortfolioView();
      return;
    }
    const marketBtn = e.target.closest('[data-port-market]');
    if (marketBtn) {
      state.portfolioMarket = marketBtn.dataset.portMarket;
      renderPortfolioView();
      return;
    }
    const txBrokerBtn = e.target.closest('[data-tx-broker]');
    if (txBrokerBtn) {
      state.txBroker = txBrokerBtn.dataset.txBroker;
      renderPortfolioView();
      return;
    }
    const editFund = e.target.closest('[data-edit-fund]');
    if (editFund) {
      openFundModal(editFund.dataset.editFund);
      return;
    }
    const editHold = e.target.closest('[data-edit-holding]');
    if (editHold) {
      openHoldingModal(editHold.dataset.editHolding);
      return;
    }
    const sellHold = e.target.closest('[data-sell-holding]');
    if (sellHold) {
      openSellModal(sellHold.dataset.sellHolding);
      return;
    }
    const delTx = e.target.closest('[data-delete-tx]');
    if (delTx) {
      openDeleteTxModal(delTx.dataset.deleteTx);
      return;
    }
    const jumpBtn = e.target.closest('[data-jump-strategy]');
    if (jumpBtn) {
      jumpToStrategyWithHolding(jumpBtn.dataset.jumpStrategy);
    }
  });

  document.getElementById('btn-add-fund').addEventListener('click', () => openFundModal(''));
  document.getElementById('btn-add-holding').addEventListener('click', () => openHoldingModal(''));
  document.getElementById('btn-add-strategy').addEventListener('click', () => openStrategyModal(''));

  // 持股 Modal：融資/融券動態欄位 + 台股代碼名稱自動完成
  document.getElementById('holding-trade-type').addEventListener('change', toggleHoldingTradeFields);
  document.getElementById('holding-market').addEventListener('change', () => {
    document.getElementById('holding-symbol-suggest').classList.add('hidden');
    document.getElementById('holding-name-suggest').classList.add('hidden');
  });
  document.getElementById('holding-symbol').addEventListener('input', () => renderStockAutocomplete('symbol'));
  document.getElementById('holding-name').addEventListener('input', () => renderStockAutocomplete('name'));

  document.getElementById('modal-holding').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick-stock]');
    if (pick) {
      document.getElementById('holding-symbol').value = pick.dataset.pickStock;
      document.getElementById('holding-name').value = pick.dataset.pickName;
      if (pick.dataset.pickPrice) {
        document.getElementById('holding-price').value = pick.dataset.pickPrice;
      }
      document.getElementById('holding-symbol-suggest').classList.add('hidden');
      document.getElementById('holding-name-suggest').classList.add('hidden');
    }
  });

  // 賣出 Modal 即時預估損益
  ['sell-shares', 'sell-price', 'sell-fee'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateSellPreview);
  });

  document.getElementById('form-sell').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('sell-holding-id').value;
    const rowIndex = document.getElementById('sell-holding-row-index').value;
    try {
      const res = await apiPost({
        operation: 'sellHolding',
        id,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        sellShares: toNum(document.getElementById('sell-shares').value),
        sellPrice: toNum(document.getElementById('sell-price').value),
        feeAndTax: toNum(document.getElementById('sell-fee').value) || 0,
        date: document.getElementById('sell-date').value,
        note: document.getElementById('sell-note').value.trim(),
      });
      closeModal('modal-sell');
      await loadDashboardSWR(true);
      const pnl = res.result && res.result.realizedPnLTwd;
      showToast(`平倉成功！已實現損益 ${pnl !== undefined ? formatSignedCurrencyTwd(pnl) : ''}`, 'ok');
    } catch (err) {
      showToast(`賣出失敗：${err.message}`, 'err');
    }
  });

  // 刪除交易紀錄（僅刪除 vs 刪除並回溯損益）
  const execDeleteTx = async (revertPnL) => {
    const id = document.getElementById('delete-tx-id').value;
    const rowIndex = document.getElementById('delete-tx-row-index').value;
    try {
      await apiPost({
        operation: 'deleteTransaction',
        id,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        revertPnL,
      });
      closeModal('modal-delete-tx');
      await loadDashboardSWR(true);
      showToast(revertPnL ? '已刪除交易紀錄並回溯累計損益' : '已僅刪除該筆交易紀錄', 'ok');
    } catch (err) {
      showToast(`刪除失敗：${err.message}`, 'err');
    }
  };
  document.getElementById('btn-tx-delete-only').addEventListener('click', () => execDeleteTx(false));
  document.getElementById('btn-tx-delete-revert').addEventListener('click', () => execDeleteTx(true));

  // 管理比較基準 Modal
  document.getElementById('form-benchmark').addEventListener('submit', async (e) => {
    e.preventDefault();
    const symbol = document.getElementById('bench-symbol').value.trim();
    const name = document.getElementById('bench-name').value.trim();
    const market = document.getElementById('bench-market').value;
    if (!symbol || !name) return;

    try {
      showToast(`正在回補 ${symbol} 歷史報酬...`, 'warn');
      await apiPost({
        operation: 'saveBenchmark',
        data: { 代號: symbol, 顯示名稱: name, 市場別: market },
      });
      document.getElementById('bench-symbol').value = '';
      document.getElementById('bench-name').value = '';
      await loadDashboardSWR(true);
      renderBenchmarksModalList();
      showToast(`已新增比較基準 ${name}`, 'ok');
    } catch (err) {
      showToast(`新增基準失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('benchmarks-list').addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-delete-bench]');
    if (!delBtn) return;
    const sym = delBtn.dataset.deleteBench;
    const rowIdx = delBtn.dataset.benchRow;
    if (!confirm(`確定要移除追蹤基準「${sym}」嗎？`)) return;
    try {
      await apiPost({
        operation: 'deleteBenchmark',
        id: sym,
        rowIndex: rowIdx ? Number(rowIdx) : undefined,
      });
      await loadDashboardSWR(true);
      renderBenchmarksModalList();
      showToast(`已移除基準 ${sym}`, 'ok');
    } catch (err) {
      showToast(`移除失敗：${err.message}`, 'err');
    }
  });

  // 策略頁互動
  document.getElementById('calc-strategy-select').addEventListener('change', (e) => {
    state.selectedStrategyName = e.target.value;
    state.checklistChecked = {};
    const strat = (state.dashboard.strategies || []).find((s) => s.策略名稱 === state.selectedStrategyName);
    syncCalculatorInputsFromStrategy(strat);
    renderStrategyCalculatorUI();
  });

  document.getElementById('calc-holding-select').addEventListener('change', (e) => {
    const id = e.target.value;
    state.selectedCalcHoldingId = id;
    if (id) jumpToStrategyWithHolding(id);
    else renderStrategyCalculatorUI();
  });

  [
    'calc-price', 'calc-qty', 'calc-market',
    'calc-base-lots', 'calc-grid-pct', 'calc-tier-lots',
    'calc-stop-pct', 'calc-breakeven-pct', 'calc-trailing-lines',
  ].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderStrategyCalculatorUI);
    document.getElementById(id).addEventListener('change', renderStrategyCalculatorUI);
  });

  document.getElementById('calc-checklist-container').addEventListener('change', (e) => {
    if (e.target.matches('[data-check-idx]')) {
      state.checklistChecked[e.target.dataset.checkIdx] = e.target.checked;
      renderStrategyCalculatorUI();
    }
  });

  document.getElementById('btn-copy-smart-order').addEventListener('click', async () => {
    const text = buildSmartOrderSummaryText();
    try {
      await navigator.clipboard.writeText(text);
      showToast('已複製智慧單參數！', 'ok');
    } catch (_) {
      showToast(text, 'ok');
    }
  });

  document.getElementById('btn-save-smart-order-to-holding').addEventListener('click', async () => {
    const id = state.selectedCalcHoldingId;
    if (!id) return;
    try {
      await apiPost({
        sheet: '1_持股明細',
        operation: 'update',
        id,
        data: {
          採用策略: state.selectedStrategyName,
          建倉基數張數: toNum(document.getElementById('calc-base-lots').value) || '',
          智慧單參數JSON: JSON.stringify(buildSmartOrderParamsPayload()),
          智慧單設定紀錄: buildSmartOrderSummaryText(),
        },
      });
      await loadDashboardSWR(true);
      showToast('已更新該筆持股的策略與智慧單參數！', 'ok');
    } catch (err) {
      showToast(`更新失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-confirm-buy-holding').addEventListener('click', async () => {
    const broker = document.getElementById('calc-broker').value.trim();
    const market = document.getElementById('calc-market').value;
    const tradeType = document.getElementById('calc-trade-type').value;
    const symbol = document.getElementById('calc-symbol').value.trim().toUpperCase();
    const name = document.getElementById('calc-name').value.trim();
    const price = toNum(document.getElementById('calc-price').value);
    const qty = toNum(document.getElementById('calc-qty').value);

    if (!broker || !symbol || !price || !qty) {
      showToast('請完整填寫券商、代號、買進價與股數！', 'warn');
      return;
    }

    try {
      await apiPost({
        sheet: '1_持股明細',
        operation: 'create',
        data: {
          券商: broker,
          市場: market,
          代號: symbol,
          名稱: name || symbol,
          股數: qty,
          成本均價: price,
          現價: market === 'US' ? '' : price,
          '漲跌幅%': 0,
          交易類型: tradeType,
          '融資成數%': tradeType === '融資' ? 60 : '',
          '融券成數%': tradeType === '融券' ? 90 : '',
          '融資利率%': tradeType === '融資' ? 6.25 : '',
          採用策略: state.selectedStrategyName,
          建倉基數張數: toNum(document.getElementById('calc-base-lots').value) || '',
          買進後最高價: price,
          智慧單參數JSON: JSON.stringify(buildSmartOrderParamsPayload()),
          智慧單設定紀錄: buildSmartOrderSummaryText(),
        },
      });
      state.checklistChecked = {};
      await loadDashboardSWR(true);
      showToast(`已依策略紀律寫入 ${symbol} 至持股明細！`, 'ok');
    } catch (err) {
      showToast(`寫入失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('strategy-rules-list').addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-strategy]');
    if (editBtn) openStrategyModal(editBtn.dataset.editStrategy);
  });

  document.getElementById('strategy-type').addEventListener('change', toggleStrategyModalFields);

  // 類股雷達互動
  const searchInput = document.getElementById('sector-search-input');
  const clearSearchBtn = document.getElementById('btn-clear-sector-search');
  searchInput.addEventListener('input', () => {
    state.sectorSearch = searchInput.value;
    clearSearchBtn.classList.toggle('hidden', !state.sectorSearch);
    renderSectorsView();
  });
  clearSearchBtn.addEventListener('click', () => {
    state.sectorSearch = '';
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    renderSectorsView();
  });

  document.getElementById('btn-refresh-sectors').addEventListener('click', () => {
    loadSectorsSWR(true);
    showToast('正在更新台股類股排行資料...', 'ok');
  });

  document.getElementById('view-sectors').addEventListener('click', (e) => {
    const majorBtn = e.target.closest('[data-sector-major]');
    if (majorBtn) {
      state.sectorMajor = majorBtn.dataset.sectorMajor;
      renderSectorsView();
      return;
    }
    const periodBtn = e.target.closest('[data-period]');
    if (periodBtn) {
      state.sectorPeriod = periodBtn.dataset.period;
      renderSectorsView();
      return;
    }
    const toggleBtn = e.target.closest('[data-toggle-sector]');
    if (toggleBtn) {
      const key = toggleBtn.dataset.toggleSector;
      state.sectorExpanded[key] = !state.sectorExpanded[key];
      renderSectorsView();
    }
  });

  document.getElementById('btn-sector-sort').addEventListener('click', () => {
    state.sectorSortDesc = !state.sectorSortDesc;
    renderSectorsView();
  });

  // 設定 Modal
  document.getElementById('btn-test-connection').addEventListener('click', async () => {
    const inputUrl = document.getElementById('input-gas-url').value.trim();
    const statusEl = document.getElementById('settings-test-status');
    statusEl.classList.remove('hidden', 'is-ok', 'is-err');

    if (!inputUrl) {
      statusEl.textContent = '未輸入網址，目前為展示模式（無需連線）。';
      statusEl.classList.add('is-ok');
      return;
    }

    statusEl.textContent = '連線測試中...';
    try {
      const sep = inputUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${inputUrl}${sep}action=getDashboard&_t=${Date.now()}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || '回傳失敗');
      statusEl.textContent = `連線成功！已讀取 ${(json.data.holdings || []).length} 筆持股、${(json.data.stockLookup || []).length} 檔台股字典與即時匯率 ${json.data.meta ? json.data.meta.usdTwd : ''}`;
      statusEl.classList.add('is-ok');
    } catch (err) {
      statusEl.textContent = `連線失敗：${err.message}（請確認 Web App 部署權限為「所有人」）`;
      statusEl.classList.add('is-err');
    }
  });

  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    const newUrl = document.getElementById('input-gas-url').value.trim();
    if (newUrl) localStorage.setItem(STORAGE_KEYS.API_URL, newUrl);
    else localStorage.removeItem(STORAGE_KEYS.API_URL);

    localStorage.removeItem(STORAGE_KEYS.CACHE_DASHBOARD);
    localStorage.removeItem(STORAGE_KEYS.CACHE_SECTORS);
    state.sectors = null;
    state.sectorsLoadedOnce = false;

    closeModal('modal-settings');
    updateHeaderMeta();
    await loadDashboardSWR(true);
    if (state.activeTab === 'sectors') await loadSectorsSWR(true);
    showToast(newUrl ? '已儲存 Web App URL 並同步試算表' : '已切換為展示模式', 'ok');
  });

  document.getElementById('btn-clear-cache').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEYS.CACHE_DASHBOARD);
    localStorage.removeItem(STORAGE_KEYS.CACHE_SECTORS);
    showToast('已清除本地 SWR 快取', 'ok');
  });

  document.getElementById('btn-reset-demo').addEventListener('click', () => {
    const fresh = createInitialDemoDB();
    saveDemoDB(fresh);
    if (isDemoMode()) {
      state.dashboard = fresh.dashboard;
      state.sectors = fresh.sectors;
      renderAllDashboardBoundViews();
    }
    showToast('已重置展示模式假資料', 'ok');
  });

  // Modal：持股 CRUD 表單
  document.getElementById('form-holding').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('holding-id').value.trim();
    const rowIndex = document.getElementById('holding-row-index').value.trim();
    const market = document.getElementById('holding-market').value;
    const tradeType = document.getElementById('holding-trade-type').value;
    const priceRaw = document.getElementById('holding-price').value.trim();
    const cost = toNum(document.getElementById('holding-cost').value) || 0;
    const price = priceRaw === '' ? '' : toNum(priceRaw);
    const highInput = toNum(document.getElementById('holding-high-price').value) || 0;

    const data = {
      券商: document.getElementById('holding-broker').value.trim(),
      市場: market,
      代號: document.getElementById('holding-symbol').value.trim().toUpperCase(),
      名稱: document.getElementById('holding-name').value.trim(),
      股數: toNum(document.getElementById('holding-shares').value) || 0,
      成本均價: cost,
      現價: price,
      交易類型: tradeType,
      '融資成數%': tradeType === '融資' ? (toNum(document.getElementById('holding-margin-ratio').value) ?? 60) : '',
      '融券成數%': tradeType === '融券' ? (toNum(document.getElementById('holding-short-ratio').value) ?? 90) : '',
      '融資利率%': tradeType === '融資' ? (toNum(document.getElementById('holding-margin-rate').value) ?? 6.25) : '',
      採用策略: document.getElementById('holding-strategy').value,
      建倉基數張數: toNum(document.getElementById('holding-base-lots').value) || '',
      買進後最高價: Math.max(highInput, toNum(price) || 0, cost) || '',
      智慧單設定紀錄: document.getElementById('holding-smart-note').value.trim(),
    };

    try {
      await apiPost({
        sheet: '1_持股明細',
        operation: id ? 'update' : 'create',
        id: id || undefined,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        data,
      });
      closeModal('modal-holding');
      await loadDashboardSWR(true);
      showToast(id ? '持股已更新' : '已新增持股', 'ok');
    } catch (err) {
      showToast(`儲存失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-delete-holding').addEventListener('click', async () => {
    const id = document.getElementById('holding-id').value.trim();
    const rowIndex = document.getElementById('holding-row-index').value.trim();
    if (!id || !confirm('確定要刪除這筆持股紀錄嗎？')) return;
    try {
      await apiPost({
        sheet: '1_持股明細',
        operation: 'delete',
        id,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
      });
      closeModal('modal-holding');
      await loadDashboardSWR(true);
      showToast('已刪除持股紀錄', 'ok');
    } catch (err) {
      showToast(`刪除失敗：${err.message}`, 'err');
    }
  });

  // Modal：券商資金 CRUD 表單（僅傳送手動欄位）
  document.getElementById('form-fund').addEventListener('submit', async (e) => {
    e.preventDefault();
    const origBroker = document.getElementById('fund-original-broker').value.trim();
    const rowIndex = document.getElementById('fund-row-index').value.trim();
    const data = {
      券商: document.getElementById('fund-broker').value.trim(),
      總本金含貸款: toNum(document.getElementById('fund-principal').value) || 0,
      貸款金額: toNum(document.getElementById('fund-loan-amount').value) || 0,
      '貸款利率%': toNum(document.getElementById('fund-loan-rate').value) || 0,
      累計已實現損益: toNum(document.getElementById('fund-realized-pnl').value) || 0,
      備註: document.getElementById('fund-note').value.trim(),
    };

    try {
      await apiPost({
        sheet: '2_資金與槓桿',
        operation: origBroker ? 'update' : 'create',
        id: origBroker || undefined,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        data,
      });
      closeModal('modal-fund');
      await loadDashboardSWR(true);
      showToast(origBroker ? '券商資金已更新' : '已新增券商資金', 'ok');
    } catch (err) {
      showToast(`儲存失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-delete-fund').addEventListener('click', async () => {
    const origBroker = document.getElementById('fund-original-broker').value.trim();
    const rowIndex = document.getElementById('fund-row-index').value.trim();
    if (!origBroker || !confirm(`確定要刪除「${origBroker}」的資金紀錄嗎？`)) return;
    try {
      await apiPost({
        sheet: '2_資金與槓桿',
        operation: 'delete',
        id: origBroker,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
      });
      closeModal('modal-fund');
      await loadDashboardSWR(true);
      showToast('已刪除券商資金帳戶', 'ok');
    } catch (err) {
      showToast(`刪除失敗：${err.message}`, 'err');
    }
  });

  // Modal：策略規則 CRUD 表單
  document.getElementById('form-strategy').addEventListener('submit', async (e) => {
    e.preventDefault();
    const origName = document.getElementById('strategy-original-name').value.trim();
    const rowIndex = document.getElementById('strategy-row-index').value.trim();
    const sType = document.getElementById('strategy-type').value;
    const checklistLines = document.getElementById('strategy-checklist-lines').value
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const tiers = sType === 'swing'
      ? parseTrailingTiers(document.getElementById('strategy-trailing-lines').value)
      : [];

    const data = {
      策略名稱: document.getElementById('strategy-name').value.trim(),
      策略類型: sType,
      初始基數設定: document.getElementById('strategy-base-unit').value.trim(),
      '網格間距%': sType === 'grid' ? (toNum(document.getElementById('strategy-grid-pct').value) ?? '') : '',
      每階買賣張數: sType === 'grid' ? (toNum(document.getElementById('strategy-tier-lots').value) ?? '') : '',
      '防守停損%': sType === 'swing' ? (toNum(document.getElementById('strategy-stoploss-pct').value) ?? '') : '',
      '保本啟動獲利%': sType === 'swing' ? (toNum(document.getElementById('strategy-breakeven-pct').value) ?? '') : '',
      階梯移動停利JSON: sType === 'swing' ? JSON.stringify(tiers) : '',
      買進前檢查項目JSON: JSON.stringify(checklistLines),
      備註: document.getElementById('strategy-note').value.trim(),
    };

    try {
      await apiPost({
        sheet: '4_策略與智慧單規則',
        operation: origName ? 'update' : 'create',
        id: origName || undefined,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        data,
      });
      state.selectedStrategyName = data.策略名稱;
      closeModal('modal-strategy');
      await loadDashboardSWR(true);
      showToast(origName ? '策略規則已更新' : '已新增策略規則', 'ok');
    } catch (err) {
      showToast(`儲存失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-delete-strategy').addEventListener('click', async () => {
    const origName = document.getElementById('strategy-original-name').value.trim();
    const rowIndex = document.getElementById('strategy-row-index').value.trim();
    if (!origName || !confirm(`確定要刪除策略「${origName}」嗎？`)) return;
    try {
      await apiPost({
        sheet: '4_策略與智慧單規則',
        operation: 'delete',
        id: origName,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
      });
      closeModal('modal-strategy');
      await loadDashboardSWR(true);
      showToast('已刪除策略規則', 'ok');
    } catch (err) {
      showToast(`刪除失敗：${err.message}`, 'err');
    }
  });
}

// ============================ 工具函式 ============================

function isUSMarket(val) {
  const m = String(val || '').trim().toUpperCase();
  return m === 'US' || m === 'USA' || m === '美股' || m === 'NASDAQ' || m === 'NYSE';
}

function toNum(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (val === null || val === undefined || val === '') return null;
  const n = Number(String(val).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function roundTo(num, digits) {
  const f = Math.pow(10, digits);
  return Math.round((Number(num) || 0) * f) / f;
}

function formatNum(num, digits = 0) {
  return Number(num || 0).toLocaleString('zh-TW', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatPrice(num, maxDigits = 2) {
  return Number(num || 0).toLocaleString('zh-TW', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  });
}

function formatCurrencyTwd(num) {
  return `NT$ ${formatNum(Math.round(num || 0), 0)}`;
}

function formatSignedCurrencyTwd(num) {
  const n = Math.round(num || 0);
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  return `${sign}NT$ ${formatNum(Math.abs(n), 0)}`;
}

function formatCompactTwd(num) {
  const abs = Math.abs(num || 0);
  const sign = num < 0 ? '-' : '';
  if (abs >= 100000000) return `${sign}${(abs / 100000000).toFixed(2)}億`;
  if (abs >= 100000) return `${sign}${(abs / 10000).toFixed(1)}萬`;
  return `${sign}NT$${formatNum(Math.round(abs), 0)}`;
}

function formatSignedPct(val) {
  const n = Number(val || 0);
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toFixed(2)}%`;
}

function formatSharesDisplay(shares, isUS) {
  if (isUS) return `${formatPrice(shares, 4)} 股`;
  if (shares >= 1000 && shares % 1000 === 0) return `${shares / 1000} 張 (${formatNum(shares, 0)}股)`;
  return `${formatNum(shares, 0)} 股`;
}

function parseChecklistItems(raw) {
  if (Array.isArray(raw)) return raw;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch (_) {
    return String(raw).split(/\n|,/).map((s) => s.trim()).filter(Boolean);
  }
}

function parseTrailingTiers(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((t) => ({ minProfitPct: toNum(t.minProfitPct) || 0, pullbackPct: toNum(t.pullbackPct) || 0 }))
      .filter((t) => t.minProfitPct > 0 && t.pullbackPct > 0)
      .sort((a, b) => a.minProfitPct - b.minProfitPct);
  }
  if (!raw) return [];
  const str = String(raw).trim();
  if (str.startsWith('[')) {
    const parsed = safeJsonParse(str, []);
    return Array.isArray(parsed) ? parseTrailingTiers(parsed) : [];
  }
  return str
    .split('\n')
    .map((line) => {
      const parts = line.split(/[:：,]/).map((s) => toNum(s));
      if (parts.length >= 2 && parts[0] > 0 && parts[1] > 0) {
        return { minProfitPct: parts[0], pullbackPct: parts[1] };
      }
      return null;
    })
    .filter(Boolean)
    .sort((a, b) => a.minProfitPct - b.minProfitPct);
}

function formatTrailingTiersToLines(raw) {
  return parseTrailingTiers(raw).map((t) => `${t.minProfitPct}:${t.pullbackPct}`).join('\n');
}

function safeJsonParse(str, fallback) {
  if (str && typeof str === 'object') return str;
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}

function normalizeDateStr(val) {
  if (!val) return '';
  return String(val).slice(0, 10);
}

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function formatDateToday() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatShortTime(isoStr) {
  try {
    const d = new Date(isoStr);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  } catch (_) {
    return '--:--';
  }
}

function formatDateTimeNow() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'ok') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

// ============================ 啟動流程 & SW 註冊 ============================

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  updateHeaderMeta();
  loadDashboardSWR(true);
  registerServiceWorker();
});
