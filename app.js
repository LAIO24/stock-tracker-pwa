/**
 * ============================================================================
 * 全資產淨值・槓桿・策略與覆盤 PWA — Vanilla JS 前端核心 (v3)
 * ----------------------------------------------------------------------------
 * - 零硬編碼券商名稱，嚴格強制「先建帳戶、再選持股」防呆流程
 * - 支援 現股 / 融資 / 融券 / 權證 / 期貨 / 選擇權（含方向、乘數、保證金）
 * - Percento 全資產帳戶淨值 + 一個記帳極簡收支流水 + 可勾選智慧單提醒 + 覆盤筆記
 * - doPost 一律使用 Content-Type: text/plain;charset=utf-8 避開 GAS CORS 預檢
 * ============================================================================
 */

'use strict';

const GAS_API_URL = '';

const STORAGE_KEYS = {
  API_URL: 'stp_gas_api_url',
  CACHE_DASHBOARD: 'stp_cache_dashboard_v4',
  CACHE_SECTORS: 'stp_cache_sectors_v4',
  DEMO_DB: 'stp_demo_db_v4',
  ALERT_CHECKS_PREFIX: 'stp_alert_checks_',
  PRIVACY_MODE: 'stp_privacy_mode',
  DEFAULT_WARN_RATIO: 'stp_default_warn_ratio',
  UI_THEME: 'stp_ui_theme',
  GEMINI_API_KEY: 'stp_gemini_api_key',
  GEMINI_MODEL: 'stp_gemini_model',
  GEMINI_LOADED_MODELS: 'stp_gemini_loaded_models',
  UNREALIZED_FEE_MODE: 'stp_unrealized_fee_mode',
  UNREALIZED_CUSTOM_DISCOUNT: 'stp_unrealized_custom_discount',
  PNL_INCLUDE_DIVIDEND: 'stp_pnl_include_dividend',
  PNL_INCLUDE_FEE_TAX: 'stp_pnl_include_fee_tax',
  XRAY_BROAD_ETF_OVERRIDES: 'stp_xray_broad_etf_v1',
  XRAY_CATEGORY_OVERRIDES: 'stp_xray_category_overrides_v1',
  XRAY_REBALANCE_CONFIG: 'stp_xray_rebalance_cfg_v1',
  XRAY_AI_REPORT: 'stp_xray_ai_report_v1',
  XRAY_AI_PRIVACY_ONLY_PCT: 'stp_xray_ai_privacy_only_pct_v1',
  FESTIVE_THEME: 'stp_festive_theme_v1',
  US_STOCK_NAME_CACHE: 'usStockNameCache',
  ACCOUNT_SORT_ORDER: 'accountSortOrder',
  STRATEGY_SORT_ORDER: 'strategySortOrder',
  STRATEGY_PAGE_FILTER: 'stp_strategy_page_filter_v1',
  CUSTOM_RETURN_RANGE: 'stp_custom_return_range_v1',
  MA_ALERTS_READ: 'stp_ma_alerts_read_v1',
  STRATEGY_SUBTAB: 'stp_strategy_subtab_v1',
};

const THEME_META = {
  navy: { label: '深藍金融', themeColor: '#0b1320' },
  obsidian: { label: '極致黑金', themeColor: '#08090c' },
  emerald: { label: '翡翠墨綠', themeColor: '#071512' },
  violet: { label: '午夜紫韻', themeColor: '#0d0b1a' },
  daylight: { label: '清爽白晝', themeColor: '#f1f5f9' },
  cafe: { label: '文青拿鐵紙', themeColor: '#f4eee4' },
  matcha: { label: '莫蘭迪茶室', themeColor: '#edf0ea' },
  bookshop: { label: '深夜咖啡館', themeColor: '#181411' },
};

// ============================ 全域應用程式狀態 ============================

const state = {
  activeTab: 'dashboard',
  dashboardBroker: 'ALL',
  dashboardMarket: 'ALL', // 'ALL' | 'TW' | 'US'

  portfolioTopTab: 'accounts', // 'accounts' | 'xray'
  portfolioSubTab: 'holdings', // 'holdings' | 'transactions' | 'cashflows'
  portfolioBroker: 'ALL',
  portfolioMarket: 'ALL',
  portfolioSortBy: 'marketValue', // 'marketValue' | 'pnl' | 'dayPct'
  portfolioViewMode: 'group', // 'group' | 'compact'
  holdingGroupExpanded: {},
  txBroker: 'ALL',
  cashflowAccountFilter: 'ALL',
  strategyPageFilter: localStorage.getItem('stp_strategy_page_filter_v1') || 'ALL',
  strategySubTab: localStorage.getItem('stp_strategy_subtab_v1') === 'ma' ? 'ma' : 'list',
  maFilter: 'ALL',
  maAlertBannerCollapsed: false,
  maHighlightSymbol: '',
  customReturn: (() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('stp_custom_return_range_v1') || 'null');
      if (parsed && typeof parsed === 'object') {
        return {
          open: Boolean(parsed.open),
          preset: String(parsed.preset || '30d'),
          startDate: String(parsed.startDate || ''),
          endDate: String(parsed.endDate || ''),
        };
      }
    } catch (_) { /* ignore */ }
    return { open: false, preset: '30d', startDate: '', endDate: '' };
  })(),
  sortModal: { target: 'accounts', items: [], dragIndex: -1, touchDrag: null },

  // 📊 持股配置分析（Portfolio X-Ray）狀態
  xray: {
    activeDim: 'market_ccy', // 'market_ccy' | 'concentration' | 'sector' | 'strategy' | 'broker_type'
    expandedHealth: {},
    expandedTickers: {},
    stressDropPct: 20, // 0 ~ 50（代表下跌 0% ~ -50%）
    rebalanceMode: 'asset', // 'asset' | 'strategy'
    rebalanceNewCash: 50000,
    aiPrivacyOnlyPct: localStorage.getItem('stp_xray_ai_privacy_only_pct_v1') !== '0',
    aiLoading: false,
    aiError: '',
    aiShowPromptPreview: false,
    charts: {},
  },

  // 隱私遮罩、主題與維持率警示
  privacyMode: localStorage.getItem(STORAGE_KEYS.PRIVACY_MODE) === '1',
  defaultWarnRatio: Number(localStorage.getItem(STORAGE_KEYS.DEFAULT_WARN_RATIO)) || 150,
  uiTheme: localStorage.getItem(STORAGE_KEYS.UI_THEME) || 'navy',

  // 類股雷達（純台股）
  sectorMajor: 'ALL',
  sectorPeriod: '1d',
  sectorSortDesc: true,
  sectorSearch: '',
  sectorExpanded: {},
  sectorsLoadedOnce: false,

  // 覆盤筆記狀態
  journalSearch: '',
  journalTagFilter: 'ALL',

  // 策略試算狀態
  selectedStrategyName: '',
  selectedCalcHoldingId: '',
  checklistChecked: {},

  // 質押管理彈窗狀態
  activePledgeBroker: '',

  // 資產走勢折線圖 & 歷史時光機查詢
  navChartRange: '3M',
  navChartMetric: 'combined',
  navSelectedDate: '',
  navLookupRequestedDate: '',
  _navChartMeta: null,

  // 資料模型
  dashboard: {
    holdings: [],
    funds: [],
    navHistory: [],
    strategies: [],
    transactions: [],
    benchmarks: [],
    cashflows: [],
    journals: [],
    pledges: [],
    stockLookup: [],
    meta: { usdTwd: 32.15, quoteDate: '', lastSyncAt: '', lastUpdateSummary: null },
  },
  sectors: null,
  lastUpdatedText: '尚未更新',
  isRefreshing: false,
  isImportingSectors: false,
  activeFormulaHelpType: 'leverage',
  reconcileDetailExpanded: {},
  unrealizedFeeMode: localStorage.getItem(STORAGE_KEYS.UNREALIZED_FEE_MODE) || 'broker', // 'broker' | 'full10' | 'custom'
  unrealizedCustomDiscount: (() => {
    const raw = Number(localStorage.getItem(STORAGE_KEYS.UNREALIZED_CUSTOM_DISCOUNT));
    return Number.isFinite(raw) && raw >= 0 && raw <= 10 ? raw : 2.8;
  })(),
  pnlIncludeDividend: localStorage.getItem(STORAGE_KEYS.PNL_INCLUDE_DIVIDEND) === '1', // 預設不含息
  pnlIncludeFeeTax: localStorage.getItem(STORAGE_KEYS.PNL_INCLUDE_FEE_TAX) !== '0', // 預設含稅費
  dividendModalManual: { cashNet: false, stockShares: false },
  holdingFeeManual: false,
  holdingNameManual: false,
  holdingNameAutoValue: '',
  usLookupTimer: null,
  usLookupSeq: 0,
  sellFeeState: {
    manualFee: false,
    manualTax: false,
    manualTaxRate: false,
    manualRepayMargin: false,
  },
  screenshotImport: {
    mode: 'ai',
    files: [],
    rows: [],
    detectedBroker: '',
    isRecognizing: false,
    isSubmitting: false,
  },
};

// ============================ 公開通用展示模式假資料 ============================

function createInitialDemoDB() {
  const sectorsData = buildDemoSectors();
  const holdings = [
    {
      ID: 'H-DEMO-001',
      _rowIndex: 2,
      券商: '台股證券主帳戶',
      市場: 'TW',
      代號: '2330',
      名稱: '台積電',
      股數: 1000,
      成本均價: 940,
      現價: 1055,
      '漲跌幅%': 1.93,
      交易類型: '現股',
      方向: '',
      合約乘數: '',
      占用保證金: '',
      '融資成數%': '',
      '融券成數%': '',
      '融資利率%': '',
      採用策略: '波段策略',
      建倉基數張數: 1,
      智慧單參數JSON: JSON.stringify({ stopPct: 8, breakevenPct: 10, tiers: [{ minProfitPct: 10, pullbackPct: 8 }] }),
      智慧單設定紀錄: '停損 864.8元｜保本 +10%｜回檔 8% 移動停利',
      是否質押: true,
      質押股數: 1000,
      更新時間: '2026-12-09 14:35:00',
    },
    {
      ID: 'H-DEMO-002',
      _rowIndex: 3,
      券商: '台股證券主帳戶',
      市場: 'TW',
      代號: '0050',
      名稱: '元大台灣50',
      股數: 3000,
      成本均價: 194,
      現價: 185.5,
      '漲跌幅%': -0.8,
      交易類型: '現股',
      方向: '',
      合約乘數: '',
      占用保證金: '',
      '融資成數%': '',
      '融券成數%': '',
      '融資利率%': '',
      採用策略: '存股策略',
      智慧單參數JSON: JSON.stringify({
        gridPct: 5,
        anchorPrice: 194,
        lastTradePrice: 194,
        trendDir: 'none',
        trendStep: 0,
      }),
      智慧單設定紀錄: '動態網格 5%（基準 194元）｜買進 184.3元｜賣出 203.7元',
      是否質押: false,
      質押股數: 0,
      更新時間: '2026-12-09 14:35:00',
    },
    {
      ID: 'H-DEMO-003',
      _rowIndex: 4,
      券商: '台股證券主帳戶',
      市場: 'TW',
      代號: '3037',
      名稱: '欣興',
      股數: 2000,
      成本均價: 172,
      現價: 159.5,
      '漲跌幅%': -1.85,
      交易類型: '融資',
      方向: '',
      合約乘數: '',
      占用保證金: '',
      '融資成數%': 60,
      '融券成數%': '',
      '融資利率%': 6.25,
      採用策略: '波段策略',
      建倉基數張數: 2,
      智慧單參數JSON: JSON.stringify({ stopPct: 8, breakevenPct: 10, tiers: [] }),
      智慧單設定紀錄: '停損 158.24元',
      更新時間: '2026-12-09 14:35:00',
    },
    {
      ID: 'H-DEMO-004',
      _rowIndex: 5,
      券商: '期貨保證金戶',
      市場: 'TW',
      代號: 'MXF',
      名稱: '小台指近月',
      股數: 1,
      成本均價: 23450,
      現價: 23680,
      '漲跌幅%': 0.98,
      交易類型: '期貨',
      方向: '做多/買方',
      合約乘數: 50,
      占用保證金: 82000,
      '融資成數%': '',
      '融券成數%': '',
      '融資利率%': '',
      採用策略: '無策略',
      建倉基數張數: '',
      智慧單參數JSON: '{}',
      智慧單設定紀錄: '1口小台多單避險/波段',
      更新時間: '2026-12-09 14:35:00',
    },
    {
      ID: 'H-DEMO-005',
      _rowIndex: 6,
      券商: '台股證券主帳戶',
      市場: 'US',
      代號: 'NVDA',
      名稱: 'NVIDIA',
      股數: 42.5,
      成本均價: 124.5,
      現價: 139.4,
      '漲跌幅%': 1.68,
      交易類型: '現股',
      方向: '',
      合約乘數: '',
      占用保證金: '',
      '融資成數%': '',
      '融券成數%': '',
      '融資利率%': '',
      採用策略: '長線存股',
      建倉基數張數: '',
      智慧單參數JSON: '{}',
      智慧單設定紀錄: '美股長線部位',
      更新時間: '2026-12-09 06:15:00',
    },
  ];

  const lookupMap = new Map();
  sectorsData.majorCategories.forEach((m) => {
    (m.subGroups || []).forEach((sg) => {
      (sg.stocks || []).forEach((st) => {
        lookupMap.set(st.symbol, { c: st.symbol, n: st.name, p: st.price });
      });
    });
  });
  holdings.forEach((h) => {
    if (!isUSMarket(h.市場) && h.交易類型 !== '期貨' && h.交易類型 !== '選擇權') {
      lookupMap.set(h.代號, { c: h.代號, n: h.名稱, p: h.現價 });
    }
  });

  return {
    dashboard: {
      holdings,
      funds: [
        {
          _rowIndex: 2,
          券商: '台股證券主帳戶',
          帳戶類型: '證券戶',
          初始本金: 2050000,
          初始已實現累積金額: 54200,
          初始帳戶剩餘現金: 788986,
          略過狀態: false,
          已略過差異金額: '',
          貸款金額: 0,
          '貸款利率%': 0,
          '維持率警示水位%': 150,
          '手續費折數(折)': 6,
          整股最低手續費: 20,
          零股最低手續費: 1,
          期權每口手續費: 0,
          備註: '範例證券投資帳戶（可自行修改或刪除）',
        },
        {
          _rowIndex: 3,
          券商: '期貨保證金戶',
          帳戶類型: '期貨保證金戶',
          初始本金: 300000,
          初始已實現累積金額: 12500,
          初始帳戶剩餘現金: 230500,
          略過狀態: false,
          已略過差異金額: '',
          貸款金額: 0,
          '貸款利率%': 0,
          '維持率警示水位%': 150,
          '手續費折數(折)': 6,
          整股最低手續費: 20,
          零股最低手續費: 1,
          期權每口手續費: 20,
          備註: '期貨 / 選擇權保證金專戶',
        },
        {
          _rowIndex: 4,
          券商: '活存備用帳戶',
          帳戶類型: '銀行活存/外幣',
          初始本金: 480000,
          初始已實現累積金額: 0,
          初始帳戶剩餘現金: 515000,
          略過狀態: false,
          已略過差異金額: '',
          貸款金額: 0,
          '貸款利率%': 0,
          '維持率警示水位%': 150,
          備註: '緊急備用金與逢低加碼預備現金',
        },
        {
          _rowIndex: 5,
          券商: '個人週轉貸款',
          帳戶類型: '貸款/負債',
          初始本金: 350000,
          初始已實現累積金額: 0,
          初始帳戶剩餘現金: '',
          略過狀態: false,
          已略過差異金額: '',
          貸款金額: 350000,
          '貸款利率%': 2.28,
          '維持率警示水位%': 150,
          備註: '低利信貸總額（計算全資產淨值會自動扣除）',
        },
      ],
      navHistory: buildDemoNavHistory(),
      strategies: [
        {
          _rowIndex: 2,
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
          _rowIndex: 3,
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
          備註: '網格分批買賣策略（無停損），網格間距%與張數可自由填寫。',
        },
        {
          _rowIndex: 4,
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
          備註: '波段交易策略（無網格），停損%、保本%與階梯移動停利可自訂。',
        },
        {
          _rowIndex: 5,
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
          備註: '長期持有領息與複利成長，不跳停損或網格提醒。',
        },
      ],
      transactions: [
        {
          ID: 'T-DEMO-001',
          _rowIndex: 2,
          日期: '2026-12-03',
          券商: '台股證券主帳戶',
          市場: 'TW',
          代號: '2454',
          名稱: '聯發科',
          買賣別: '賣出',
          交易類型: '現股',
          股數: 1000,
          成交價: 1320,
          手續費與稅: 5600,
          手續費: 1640,
          交易稅: 3960,
          '交易稅率%': 0.3,
          已實現損益: 54200,
          策略: '波段策略',
          備註: '達移動停利點位獲利入袋',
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
      cashflows: [
        {
          ID: 'C-DEMO-001',
          _rowIndex: 2,
          日期: '2026-12-08',
          帳戶名稱: '活存備用帳戶',
          收支別: '收入',
          類別圖示: '💵 薪資轉入',
          金額: 35000,
          備註: '本月定期撥入投資備用金',
        },
        {
          ID: 'C-DEMO-002',
          _rowIndex: 3,
          日期: '2026-12-05',
          帳戶名稱: '台股證券主帳戶',
          收支別: '收入',
          類別圖示: '💰 股息入帳',
          金額: 14500,
          備註: '季配息入帳交割戶',
        },
      ],
      journals: [
        {
          ID: 'J-DEMO-001',
          _rowIndex: 2,
          日期: '2026-12-09',
          標題: '半導體與光通訊強勢輪動，守住網格與停損紀律',
          關聯標的代號: '2330',
          '心情/盤勢標籤': '紀律執行',
          心得內容: '今日大盤量增走高，台積電續強已觸及保本上移門檻，已於券商掛好移動停利保護單；ABF 部位接近停損線，明日開盤若跌破嚴格執行減碼，不攤平波段單。',
          更新時間: '2026-12-09 20:10:00',
        },
        {
          ID: 'J-DEMO-002',
          _rowIndex: 3,
          日期: '2026-12-06',
          標題: '檢討：不追高乖離過大族群，靜待網格回測接回',
          關聯標的代號: '0050',
          '心情/盤勢標籤': '盤勢觀察',
          心得內容: '維持率安全是持續在市場複利的根本，使用質押資金加碼前需確認單筆與整戶維持率皆高於警示水位。',
          更新時間: '2026-12-06 18:30:00',
        },
      ],
      pledges: [
        {
          ID: 'P-DEMO-001',
          _rowIndex: 2,
          券商: '台股證券主帳戶',
          質押借款金額: 500000,
          '質押利率%': 2.35,
          擔保品明細JSON: JSON.stringify([{ holdingId: 'H-DEMO-001', code: '2330', name: '台積電', shares: 1000 }]),
          資金入交割戶: true,
          借款日期: '2026-12-02',
          備註: '範例股票質押借款（維持率 211%）',
        },
      ],
      maCache: buildDemoMaCache(),
      maRules: buildDemoMaRules(),
      stockLookup: Array.from(lookupMap.values()),
      meta: {
        usdTwd: 32.15,
        quoteDate: '2026-12-09',
        lastSyncAt: '2026-12-09 14:35:00',
        lastUpdateSummary: { date: '2026-12-09', quoteDate: '2026-12-09', lastSyncAt: '2026-12-09 14:35:00', timestamp: '2026-12-09 14:35:00' },
      },
    },
    sectors: sectorsData,
  };
}

function buildDemoMaCache() {
  const nowStr = '2026-12-09 14:35:00';
  return {
    '2330': {
      代號: '2330', 市場: 'TW', 最新收盤日: '2026-12-09', 最新收盤價: 1080, 前一日收盤價: 1065,
      MA5: 1070, MA10: 1058, MA20: 1035, MA60: 1010, MA120: 965, MA240: 920,
      slopes: { 5: 'up', 10: 'up', 20: 'up', 60: 'up', 120: 'up', 240: 'up' },
      crosses: { '5_10': null, '5_20': null, '10_20': null, '20_60': null, '60_240': null, price_5: null, price_10: null, price_20: null, price_60: null, price_120: null, price_240: null },
      均線排列狀態: 'bull', 更新時間: nowStr,
    },
    '0050': {
      代號: '0050', 市場: 'TW', 最新收盤日: '2026-12-09', 最新收盤價: 185.5, 前一日收盤價: 186.2,
      MA5: 186.1, MA10: 185.8, MA20: 183.4, MA60: 181.2, MA120: 176.5, MA240: 196.0,
      slopes: { 5: 'flat', 10: 'flat', 20: 'up', 60: 'up', 120: 'up', 240: 'up' },
      crosses: { '5_10': null, '5_20': null, '10_20': null, '20_60': null, '60_240': null, price_5: 'below', price_10: 'below', price_20: null, price_60: null, price_120: null, price_240: null },
      均線排列狀態: 'neutral', 更新時間: nowStr,
    },
    '3037': {
      代號: '3037', 市場: 'TW', 最新收盤日: '2026-12-09', 最新收盤價: 142, 前一日收盤價: 148,
      MA5: 146.5, MA10: 150.2, MA20: 154.0, MA60: 161.5, MA120: 168.0, MA240: 172.0,
      slopes: { 5: 'down', 10: 'down', 20: 'down', 60: 'down', 120: 'down', 240: 'down' },
      crosses: { '5_10': null, '5_20': null, '10_20': null, '20_60': null, '60_240': null, price_5: 'below', price_10: 'below', price_20: null, price_60: null, price_120: null, price_240: null },
      均線排列狀態: 'bear', 更新時間: nowStr,
    },
    NVDA: {
      代號: 'NVDA', 市場: 'US', 最新收盤日: '2026-12-08', 最新收盤價: 141.5, 前一日收盤價: 138.2,
      MA5: 139.0, MA10: 136.5, MA20: 132.0, MA60: 126.4, MA120: 118.2, MA240: 105.0,
      slopes: { 5: 'up', 10: 'up', 20: 'up', 60: 'up', 120: 'up', 240: 'up' },
      crosses: { '5_10': 'golden', '5_20': null, '10_20': null, '20_60': null, '60_240': null, price_5: null, price_10: null, price_20: null, price_60: null, price_120: null, price_240: null },
      均線排列狀態: 'bull', 更新時間: nowStr,
    },
  };
}

function buildDemoMaRules() {
  return [
    {
      規則ID: 'MAR-DEMO-001',
      套用範圍: 'strategy',
      目標對象: '波段策略',
      規則名稱: '跌破 20MA 防守警示',
      條件類型: 'price_below_ma',
      主均線: 20,
      次均線: '',
      門檻數值: '',
      警示等級: 'danger',
      行動備註: '考慮清倉或減碼',
      啟用: true,
      建立時間: '2026-12-01 09:00:00',
    },
    {
      規則ID: 'MAR-DEMO-002',
      套用範圍: 'strategy',
      目標對象: '存股策略',
      規則名稱: '年線負乖離 -5% 加碼第 1 階',
      條件類型: 'bias_below',
      主均線: 240,
      次均線: '',
      門檻數值: -5,
      警示等級: 'opportunity',
      行動備註: '分批布局第 1 階',
      啟用: true,
      建立時間: '2026-12-01 09:05:00',
    },
  ];
}

function buildDemoNavHistory() {
  const milestones = [
    ['2026-05-25', 2280000, 2140000, 140000, 2200000, 2450000, 1.07, 1320],
    ['2026-06-01', 2315000, 2171000, 144000, 2200000, 2510000, 1.08, 1340],
    ['2026-06-08', 2348000, 2201000, 147000, 2200000, 2580000, 1.10, 1380],
    ['2026-06-15', 2310000, 2166000, 144000, 2200000, 2540000, 1.10, 1380],
    ['2026-06-22', 2362000, 2212000, 150000, 2250000, 2610000, 1.11, 1410],
    ['2026-06-29', 2395000, 2241000, 154000, 2250000, 2655000, 1.11, 1420],
    ['2026-07-06', 2432000, 2275000, 157000, 2250000, 2710000, 1.11, 1440],
    ['2026-07-13', 2478000, 2316000, 162000, 2280000, 2790000, 1.13, 1480],
    ['2026-07-20', 2445000, 2287000, 158000, 2280000, 2740000, 1.12, 1470],
    ['2026-07-27', 2498000, 2334000, 164000, 2300000, 2815000, 1.13, 1500],
    ['2026-08-03', 2412000, 2258000, 154000, 2300000, 2705000, 1.12, 1490],
    ['2026-08-10', 2456000, 2297000, 159000, 2330000, 2760000, 1.12, 1510],
    ['2026-08-17', 2504000, 2340000, 164000, 2330000, 2830000, 1.13, 1540],
    ['2026-08-24', 2539000, 2371000, 168000, 2350000, 2875000, 1.13, 1560],
    ['2026-08-31', 2562000, 2392000, 170000, 2350000, 2905000, 1.13, 1580],
    ['2026-09-07', 2541000, 2373000, 168000, 2380000, 2880000, 1.13, 1590],
    ['2026-09-14', 2588000, 2416000, 172000, 2380000, 2940000, 1.14, 1610],
    ['2026-09-21', 2624000, 2449000, 175000, 2400000, 2990000, 1.14, 1630],
    ['2026-09-29', 2608000, 2434000, 174000, 2400000, 2965000, 1.14, 1620],
    ['2026-10-05', 2652000, 2475000, 177000, 2420000, 3020000, 1.14, 1650],
    ['2026-10-12', 2690000, 2510000, 180000, 2420000, 3075000, 1.14, 1670],
    ['2026-10-19', 2665000, 2488000, 177000, 2440000, 3035000, 1.14, 1660],
    ['2026-10-26', 2714000, 2533000, 181000, 2440000, 3095000, 1.14, 1680],
    ['2026-11-02', 2688000, 2509000, 179000, 2450000, 3055000, 1.14, 1690],
    ['2026-11-09', 2736000, 2553000, 183000, 2450000, 3115000, 1.14, 1710],
    ['2026-11-16', 2762000, 2577000, 185000, 2460000, 3130000, 1.13, 1720],
    ['2026-11-23', 2748000, 2564000, 184000, 2460000, 3105000, 1.13, 1720],
    ['2026-11-30', 2784000, 2597000, 187000, 2480000, 3145000, 1.13, 1730],
    ['2026-12-03', 2795000, 2607000, 188000, 2480000, 3160000, 1.13, 1735],
    ['2026-12-07', 2806500, 2617500, 189000, 2480000, 3172000, 1.13, 1738],
    ['2026-12-09', 2816200, 2625800, 190400, 2480000, 3180200, 1.13, 1740],
  ];
  // 範例中銀行活存 (515,000) - 一般貸款 (350,000) = +165,000，故投資部位淨值為全資產淨值減 165,000
  const demoBankNetDiff = 165000;
  return milestones.map((m, idx) => {
    const [dt, combined, tw, usTwd, principal, exposure, lev, interest] = m;
    const isLast = idx === milestones.length - 1;
    const investNav = combined - demoBankNetDiff;
    const calcLev = investNav > 0 ? roundTo(exposure / investNav, 2) : lev;
    return {
      _rowIndex: idx + 2,
      日期: dt,
      合併總淨值TWD: combined,
      全資產淨值TWD: combined,
      投資部位淨值TWD: investNav,
      台股淨值TWD: tw - demoBankNetDiff,
      美股淨值USD: roundTo(usTwd / 32.15, 2),
      美股淨值TWD: usTwd,
      總投入本金: principal,
      總持股曝險市值: exposure,
      槓桿倍數: calcLev,
      預估月利息: interest,
      '台股當月報酬%': isLast ? 3.45 : roundTo(((tw - 2597000) / 2597000) * 100, 2),
      '台股當季報酬%': isLast ? 6.82 : roundTo(((tw - 2434000) / 2434000) * 100, 2),
      '台股當年報酬%': isLast ? 18.4 : roundTo(((tw - 2140000) / 2140000) * 100 + 8.5, 2),
      '美股當月報酬%': isLast ? 4.92 : roundTo(((usTwd - 187000) / 187000) * 100, 2),
      '美股當季報酬%': isLast ? 11.35 : roundTo(((usTwd - 174000) / 174000) * 100, 2),
      '美股當年報酬%': isLast ? 24.6 : roundTo(((usTwd - 140000) / 140000) * 100 + 6.2, 2),
    };
  });
}

function buildDemoSectors() {
  return {
    summary: { totalStocks: 14, majorCategoryCount: 4, subCategoryCount: 6 },
    subCategoryRanking: [
      { subCategory: '網通-光通訊', majorCategories: ['網通光電'], count: 2, avgChangePct: 3.74, avgChange5d: 9.25, avgChange20d: 20.4 },
      { subCategory: '電子上游-晶圓代工', majorCategories: ['電子上游'], count: 2, avgChangePct: 1.54, avgChange5d: 4.3, avgChange20d: 11.2 },
      { subCategory: '電子上游-IC設計', majorCategories: ['電子上游'], count: 2, avgChangePct: 1.41, avgChange5d: 3.9, avgChange20d: 9.8 },
      { subCategory: '電子上游-銅箔基板(CCL)', majorCategories: ['電子上游'], count: 2, avgChangePct: 1.85, avgChange5d: 5.1, avgChange20d: 12.6 },
      { subCategory: 'ETF-市值與大盤型', majorCategories: ['ETF'], count: 2, avgChangePct: -0.35, avgChange5d: 1.1, avgChange20d: 4.9 },
      { subCategory: '電子上游-ABF載板', majorCategories: ['電子上游'], count: 2, avgChangePct: -1.42, avgChange5d: -3.2, avgChange20d: -5.4 },
    ],
    majorCategories: [
      {
        majorCategory: '網通光電',
        stockCount: 2,
        subGroupCount: 1,
        avgChangePct: 3.74,
        subGroups: [
          {
            majorCategory: '網通光電',
            subCategory: '網通-光通訊',
            count: 2,
            avgChangePct: 3.74,
            avgChange5d: 9.25,
            avgChange20d: 20.4,
            stocks: [
              { market: 'TW', symbol: '6442', name: '光聖', price: 528, changePct: 5.18, change5d: 12.4, change20d: 26.5 },
              { market: 'TW', symbol: '4979', name: '華星光', price: 179, changePct: 2.29, change5d: 6.1, change20d: 14.3 },
            ],
          },
        ],
      },
      {
        majorCategory: '電子上游',
        stockCount: 8,
        subGroupCount: 4,
        avgChangePct: 0.85,
        subGroups: [
          {
            majorCategory: '電子上游',
            subCategory: '電子上游-銅箔基板(CCL)',
            count: 2,
            avgChangePct: 1.85,
            avgChange5d: 5.1,
            avgChange20d: 12.6,
            stocks: [
              { market: 'TW', symbol: '2383', name: '台光電', price: 562, changePct: 2.18, change5d: 6.3, change20d: 14.9 },
              { market: 'TW', symbol: '6274', name: '台燿', price: 186, changePct: 1.52, change5d: 3.9, change20d: 10.3 },
            ],
          },
          {
            majorCategory: '電子上游',
            subCategory: '電子上游-晶圓代工',
            count: 2,
            avgChangePct: 1.54,
            avgChange5d: 4.3,
            avgChange20d: 11.2,
            stocks: [
              { market: 'TW', symbol: '2330', name: '台積電', price: 1055, changePct: 1.93, change5d: 5.1, change20d: 13.8 },
              { market: 'TW', symbol: '5347', name: '世界', price: 96.8, changePct: 1.15, change5d: 3.5, change20d: 8.6 },
            ],
          },
          {
            majorCategory: '電子上游',
            subCategory: '電子上游-IC設計',
            count: 2,
            avgChangePct: 1.41,
            avgChange5d: 3.9,
            avgChange20d: 9.8,
            stocks: [
              { market: 'TW', symbol: '2454', name: '聯發科', price: 1335, changePct: 1.91, change5d: 4.9, change20d: 11.2 },
              { market: 'TW', symbol: '3034', name: '聯詠', price: 518, changePct: 0.91, change5d: 2.9, change20d: 8.4 },
            ],
          },
          {
            majorCategory: '電子上游',
            subCategory: '電子上游-ABF載板',
            count: 2,
            avgChangePct: -1.42,
            avgChange5d: -3.2,
            avgChange20d: -5.4,
            stocks: [
              { market: 'TW', symbol: '8046', name: '南電', price: 142, changePct: -0.99, change5d: -4.06, change20d: -9.6 },
              { market: 'TW', symbol: '3037', name: '欣興', price: 159.5, changePct: -1.85, change5d: -2.34, change20d: -1.2 },
            ],
          },
        ],
      },
      {
        majorCategory: 'ETF',
        stockCount: 2,
        subGroupCount: 1,
        avgChangePct: -0.35,
        subGroups: [
          {
            majorCategory: 'ETF',
            subCategory: 'ETF-市值與大盤型',
            count: 2,
            avgChangePct: -0.35,
            avgChange5d: 1.1,
            avgChange20d: 4.9,
            stocks: [
              { market: 'TW', symbol: '006208', name: '富邦台50', price: 109.2, changePct: 0.1, change5d: 0.9, change20d: 4.0 },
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

function cleanAndValidateGeminiApiKey(rawKey) {
  const cleanKey = String(rawKey || '').replace(/\s+/g, '');
  if (!cleanKey) {
    throw new Error('請先至設定頁輸入 Gemini API Key，或切換為「免 API 模式」');
  }
  if (/[^\x20-\x7E]/.test(cleanKey)) {
    throw new Error('Gemini API Key 含有無效的非英文/特殊字元，請重新複製並貼上正確的 Key');
  }
  return cleanKey;
}

function getGeminiApiKey() {
  return String(localStorage.getItem(STORAGE_KEYS.GEMINI_API_KEY) || '').replace(/\s+/g, '');
}

function getGeminiModel() {
  const saved = (localStorage.getItem(STORAGE_KEYS.GEMINI_MODEL) || '').trim();
  return saved || 'gemini-3.8-flash';
}

function getGeminiLoadedModels() {
  const parsed = safeJsonParse(localStorage.getItem(STORAGE_KEYS.GEMINI_LOADED_MODELS), []);
  return Array.isArray(parsed) ? parsed : [];
}

function isDemoMode() {
  return !getApiUrl();
}

function getDemoDB() {
  const raw = localStorage.getItem(STORAGE_KEYS.DEMO_DB);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.dashboard && (!Array.isArray(parsed.dashboard.navHistory) || parsed.dashboard.navHistory.length <= 1)) {
        parsed.dashboard.navHistory = buildDemoNavHistory();
        localStorage.setItem(STORAGE_KEYS.DEMO_DB, JSON.stringify(parsed));
      }
      return parsed;
    } catch (_) { /* ignore */ }
  }
  const fresh = createInitialDemoDB();
  localStorage.setItem(STORAGE_KEYS.DEMO_DB, JSON.stringify(fresh));
  return fresh;
}

function saveDemoDB(db) {
  localStorage.setItem(STORAGE_KEYS.DEMO_DB, JSON.stringify(db));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorSnippet(rawText, maxLen = 80) {
  if (!rawText) return '';
  const cleaned = String(rawText)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}...` : cleaned;
}

function classifyApiError(err, status = 0, rawText = '', timeoutMs = 25000) {
  if (err && err.isClassified) return err;

  const snippet = extractErrorSnippet(rawText, 80);

  if (err && err.name === 'AbortError') {
    const sec = Math.round((timeoutMs || 25000) / 1000);
    const e = new Error(`API 連線逾時（超過 ${sec} 秒）`);
    e.retryable = true;
    e.isClassified = true;
    return e;
  }
  if (status === 401 || status === 403) {
    const detail = snippet ? `｜回應：${snippet}` : '';
    const e = new Error(`權限錯誤 (HTTP ${status})，請確認 GAS 部署權限為「所有人」${detail}`);
    e.retryable = false;
    e.isClassified = true;
    return e;
  }
  if (status > 0 && status !== 200) {
    const detail = snippet ? `：${snippet}` : '';
    const e = new Error(`HTTP ${status} 錯誤${detail}`);
    e.retryable = status === 429 || status >= 500;
    e.isClassified = true;
    return e;
  }
  if (rawText && String(rawText).trim().startsWith('<')) {
    const e = new Error(`GAS 回傳 HTML 非 JSON（可能為權限或指令碼錯誤）：${snippet}`);
    e.retryable = false;
    e.isClassified = true;
    return e;
  }
  if (err && err.isJsonParseError) {
    const e = new Error(`JSON 解析失敗 (${err.message})｜回應：${snippet || '(空字串)'}`);
    e.retryable = true;
    e.isClassified = true;
    return e;
  }
  if (err && (err.name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(String(err.message || '')))) {
    const detail = err.message ? err.message : 'NetworkError';
    const e = new Error(`Fetch 失敗 (${detail})：請檢查網路、CORS 或 GAS 部署狀態`);
    e.retryable = true;
    e.isClassified = true;
    return e;
  }
  if (err instanceof Error) {
    err.isClassified = true;
    return err;
  }
  const e = new Error(String(err || '未知錯誤'));
  e.isClassified = true;
  return e;
}

async function apiGet(action, options = {}) {
  const url = getApiUrl();
  if (!url) throw new Error('尚未設定 GAS Web App URL');
  const timeoutMs = options.timeoutMs ?? (action === 'importSectors' ? 90000 : action === 'syncPortfolioFast' || action === 'syncNow' || action === 'refreshPrices' ? 25000 : 25000);
  const retries = options.retries ?? 1;
  const retryDelayMs = options.retryDelayMs ?? 800;

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      await sleep(retryDelayMs);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let lastStatus = 0;
    let lastRawText = '';
    try {
      const sep = url.includes('?') ? '&' : '?';
      let extraQuery = '';
      if (options.query && typeof options.query === 'object') {
        Object.keys(options.query).forEach((k) => {
          const val = options.query[k];
          if (val !== undefined && val !== null && val !== '') {
            extraQuery += `&${encodeURIComponent(k)}=${encodeURIComponent(String(val))}`;
          }
        });
      }
      const res = await fetch(`${url}${sep}action=${encodeURIComponent(action)}${extraQuery}&_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      lastStatus = res.status;
      lastRawText = await res.text();
      if (!res.ok) {
        throw classifyApiError(null, res.status, lastRawText, timeoutMs);
      }
      if (lastRawText.trim().startsWith('<')) {
        throw classifyApiError(null, 200, lastRawText, timeoutMs);
      }
      let json;
      try {
        json = JSON.parse(lastRawText);
      } catch (parseErr) {
        parseErr.isJsonParseError = true;
        throw classifyApiError(parseErr, res.status, lastRawText, timeoutMs);
      }
      if (!json.ok) {
        const errSnippet = extractErrorSnippet(json.error || lastRawText, 80);
        const apiErr = new Error(errSnippet || '後端回傳錯誤 (ok=false)');
        apiErr.retryable = /忙碌|lock|timeout|逾時/i.test(apiErr.message);
        apiErr.isClassified = true;
        throw apiErr;
      }
      return json;
    } catch (err) {
      const classified = classifyApiError(err, lastStatus, lastRawText, timeoutMs);
      lastErr = classified;
      if (attempt < retries && classified.retryable !== false) {
        continue;
      }
      throw classified;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('API 連線失敗');
}

/**
 * 呼叫 GAS doPost：強制 Content-Type: text/plain;charset=utf-8 避開 CORS 預檢
 */
async function apiPost(payload, options = {}) {
  const url = getApiUrl();
  if (!url) return handleDemoMutation(payload);

  const timeoutMs = options.timeoutMs ?? 30000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let lastStatus = 0;
  let lastRawText = '';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    lastStatus = res.status;
    lastRawText = await res.text();
    if (!res.ok) {
      throw classifyApiError(null, res.status, lastRawText, timeoutMs);
    }
    if (lastRawText.trim().startsWith('<')) {
      throw classifyApiError(null, 200, lastRawText, timeoutMs);
    }
    let json;
    try {
      json = JSON.parse(lastRawText);
    } catch (parseErr) {
      parseErr.isJsonParseError = true;
      throw classifyApiError(parseErr, res.status, lastRawText, timeoutMs);
    }
    if (!json.ok) {
      const errSnippet = extractErrorSnippet(json.error || lastRawText, 80);
      const apiErr = new Error(errSnippet || '寫入試算表失敗');
      apiErr.isClassified = true;
      throw apiErr;
    }
    return json;
  } catch (err) {
    throw classifyApiError(err, lastStatus, lastRawText, timeoutMs);
  } finally {
    clearTimeout(timer);
  }
}

function handleDemoMutation(payload) {
  const db = getDemoDB();
  const { sheet, operation, id, rowIndex, data } = payload;

  if (operation === 'refreshMovingAverages') {
    db.dashboard.maCache = db.dashboard.maCache || buildDemoMaCache();
    const nowStr = formatDateTimeNow();
    const filterSyms = Array.isArray(payload.symbols) && payload.symbols.length > 0
      ? payload.symbols.map((s) => String(s ?? '').trim().toUpperCase())
      : Object.keys(db.dashboard.maCache);
    filterSyms.forEach((sym) => {
      if (db.dashboard.maCache[sym]) db.dashboard.maCache[sym].更新時間 = nowStr;
    });
    saveDemoDB(db);
    state.dashboard = db.dashboard;
    return {
      ok: true,
      demo: true,
      mode: 'demo',
      operation,
      result: { ok: true, updatedCount: filterSyms.filter((s) => db.dashboard.maCache[s]).length, totalTargets: filterSyms.length, partial: false, failedSymbols: [], maCache: db.dashboard.maCache },
    };
  }

  if (operation === 'saveMaRule') {
    db.dashboard.maRules = Array.isArray(db.dashboard.maRules) ? db.dashboard.maRules : [];
    const raw = payload.data || payload || {};
    const scope = String(raw.套用範圍 || raw.scope || 'strategy').trim().toLowerCase() === 'symbol' ? 'symbol' : 'strategy';
    const target = String(raw.目標對象 !== undefined ? raw.目標對象 : (raw.target || '')).trim();
    const normalizedTarget = scope === 'symbol' ? target.toUpperCase() : target;
    const ruleId = String(raw.規則ID || payload.id || '').trim() || `MAR-DEMO-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const nextRule = {
      規則ID: ruleId,
      套用範圍: scope,
      目標對象: normalizedTarget,
      規則名稱: String(raw.規則名稱 || raw.name || '').trim(),
      條件類型: String(raw.條件類型 || raw.condition || 'price_below_ma').trim(),
      主均線: Number(raw.主均線 !== undefined ? raw.主均線 : (raw.mainMa || 20)) || 20,
      次均線: raw.次均線 !== undefined && raw.次均線 !== '' && raw.次均線 !== null ? Number(raw.次均線) : (raw.subMa !== undefined && raw.subMa !== '' && raw.subMa !== null ? Number(raw.subMa) : ''),
      門檻數值: raw.門檻數值 !== undefined && raw.門檻數值 !== '' && raw.門檻數值 !== null ? Number(raw.門檻數值) : (raw.threshold !== undefined && raw.threshold !== '' && raw.threshold !== null ? Number(raw.threshold) : ''),
      警示等級: String(raw.警示等級 || raw.level || 'warn').trim().toLowerCase(),
      行動備註: String(raw.行動備註 !== undefined ? raw.行動備註 : (raw.note || '')).trim(),
      啟用: raw.啟用 !== undefined ? isTruthyFlag(raw.啟用) : (raw.enabled !== undefined ? isTruthyFlag(raw.enabled) : true),
      建立時間: formatDateTimeNow(),
    };
    const existIdx = db.dashboard.maRules.findIndex((r) => String(r.規則ID ?? '').trim() === ruleId);
    if (existIdx >= 0) db.dashboard.maRules[existIdx] = { ...db.dashboard.maRules[existIdx], ...nextRule };
    else db.dashboard.maRules.push(nextRule);
    saveDemoDB(db);
    state.dashboard = db.dashboard;
    return { ok: true, demo: true, mode: 'demo', operation, result: { rule: nextRule, maRules: db.dashboard.maRules } };
  }

  if (operation === 'deleteMaRule') {
    const targetId = String(payload.id || payload.ruleId || '').trim();
    db.dashboard.maRules = (db.dashboard.maRules || []).filter((r) => String(r.規則ID ?? '').trim() !== targetId);
    saveDemoDB(db);
    state.dashboard = db.dashboard;
    return { ok: true, demo: true, mode: 'demo', operation, result: { deleted: true, deletedRuleId: targetId, maRules: db.dashboard.maRules } };
  }

  if (operation === 'saveSortOrder') {
    const rawTarget = String(payload.target || '').trim().toLowerCase();
    const isAccounts = rawTarget === 'accounts' || rawTarget === 'funds' || rawTarget === 'brokers';
    const orderList = Array.isArray(payload.orderList)
      ? payload.orderList.map((k) => String(k ?? '').trim()).filter(Boolean)
      : [];
    const rankMap = {};
    orderList.forEach((k, idx) => { rankMap[k] = idx + 1; });
    const list = isAccounts ? (db.dashboard.funds || []) : (db.dashboard.strategies || []);
    let updatedCount = 0;
    list.forEach((item) => {
      const nameKey = isAccounts ? String(item.券商 ?? '').trim() : String(item.策略名稱 ?? '').trim();
      const idKey = !isAccounts && item.ID !== undefined && item.ID !== null ? String(item.ID).trim() : '';
      const rank = (idKey && rankMap[idKey] !== undefined)
        ? rankMap[idKey]
        : (nameKey && rankMap[nameKey] !== undefined ? rankMap[nameKey] : null);
      if (rank !== null) {
        item.排序 = rank;
        item.sortOrder = rank;
        updatedCount++;
      }
    });
    if (isAccounts) {
      db.dashboard.funds = sortAccounts(list);
    } else {
      db.dashboard.strategies = sortStrategies(list);
    }
    saveDemoDB(db);
    state.dashboard = db.dashboard;
    return {
      ok: true,
      demo: true,
      mode: 'demo',
      operation,
      result: { target: isAccounts ? 'accounts' : 'strategies', updatedCount, orderList },
    };
  }

  if (operation === 'sellHolding') {
    const idx = db.dashboard.holdings.findIndex((h) => h.ID === id || (rowIndex && h._rowIndex === Number(rowIndex)));
    if (idx === -1) throw new Error('找不到要賣出的部位');
    const h = db.dashboard.holdings[idx];
    const sellShares = toNum(payload.sellShares) || 0;
    const sellPrice = toNum(payload.sellPrice) || 0;
    const currentShares = Math.abs(toNum(h.股數) || 0);
    if (sellShares <= 0 || sellShares > currentShares + 1e-6) throw new Error('平倉數量不正確');

    const isUS = isUSMarket(h.市場);
    const brokerFund = (db.dashboard.funds || []).find((f) => String(f.券商 || '').trim() === String(h.券商 || '').trim()) || null;
    const brokerCcy = brokerFund ? normalizeCurrency(brokerFund.幣別) : 'TWD';
    const isUsdAcc = brokerCcy === 'USD';
    const isTwdSubBroker = !isUsdAcc && isUS;
    const fx = toNum(db.dashboard.meta.usdTwd) || 32.15;
    const rawSellFx = toNum(payload.tradeFxRate !== undefined && payload.tradeFxRate !== '' ? payload.tradeFxRate : payload.fxRate);
    const holdingFx = toNum(h.成交匯率);
    const tradeFxRate = isTwdSubBroker
      ? ((rawSellFx !== null && rawSellFx > 0) ? roundTo(rawSellFx, 4) : ((holdingFx !== null && holdingFx > 0) ? roundTo(holdingFx, 4) : fx))
      : 1;
    const relFx = isUsdAcc
      ? (isUS ? 1 : (fx > 0 ? 1 / fx : 1))
      : (isUS ? tradeFxRate : 1);
    const feeCcy = payload.feeCurrency ? normalizeCurrency(payload.feeCurrency) : (isTwdSubBroker ? 'USD' : brokerCcy);
    const feeRelFx = feeCcy === brokerCcy
      ? 1
      : (feeCcy === 'USD' ? (isTwdSubBroker ? tradeFxRate : fx) : (fx > 0 ? 1 / fx : 1));
    const cost = toNum(h.成本均價) || 0;
    const tradeType = String(h.交易類型 || '現股').trim();
    const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
    const dir = String(h.方向 || '做多/買方').trim();
    const isShort = tradeType === '融券' || (isDeriv && (dir.includes('空') || dir.includes('賣')));
    const mult = isDeriv ? (toNum(h.合約乘數) || 1) : 1;

    const hasExplicitFee = payload.sellFee !== undefined || payload.fee !== undefined;
    const hasExplicitTax = payload.sellTax !== undefined || payload.tax !== undefined;
    let rawFeeInFeeCcy = 0;
    let rawTaxInFeeCcy = 0;
    let sellFee = 0;
    let sellTax = 0;
    let parsedTaxRate = 0;
    if (hasExplicitFee || hasExplicitTax) {
      rawFeeInFeeCcy = Math.max(0, toNum(payload.sellFee !== undefined ? payload.sellFee : payload.fee) || 0);
      rawTaxInFeeCcy = Math.max(0, toNum(payload.sellTax !== undefined ? payload.sellTax : payload.tax) || 0);
      sellFee = Math.max(0, roundByCurrency(rawFeeInFeeCcy * feeRelFx, brokerCcy));
      sellTax = Math.max(0, roundByCurrency(rawTaxInFeeCcy * feeRelFx, brokerCcy));
      parsedTaxRate = (payload.taxRate !== undefined && payload.taxRate !== null && payload.taxRate !== '')
        ? Math.max(0, toNum(payload.taxRate) || 0)
        : getDefaultTaxRate(h.代號, tradeType, h.市場);
    } else {
      rawFeeInFeeCcy = Math.max(0, toNum(payload.feeAndTax) || 0);
      sellFee = Math.max(0, roundByCurrency(rawFeeInFeeCcy * feeRelFx, brokerCcy));
      sellTax = 0;
      parsedTaxRate = (payload.taxRate !== undefined && payload.taxRate !== null && payload.taxRate !== '')
        ? Math.max(0, toNum(payload.taxRate) || 0)
        : 0;
    }
    const fee = roundByCurrency(sellFee + sellTax, brokerCcy);

    const origOwnCost = getHoldingOwnCostInCcy(h, brokerCcy, fx);
    const origBuyFee = getHoldingBuyFeeInCcy(h, brokerCcy);
    const origDiv = getHoldingDividendRaw(h);
    const remaining = roundTo(currentShares - sellShares, 6);
    const isFullClose = remaining <= 1e-6;
    const sellRatio = currentShares > 0 ? sellShares / currentShares : 1;
    const removedCost = isFullClose ? origOwnCost : roundByCurrency(origOwnCost * sellRatio, brokerCcy);
    const removedBuyFee = isFullClose ? origBuyFee : roundByCurrency(origBuyFee * sellRatio, brokerCcy);
    const removedDiv = isFullClose ? origDiv : roundTo(origDiv * sellRatio, 2);

    let netProceeds = 0;
    let pnl = 0;
    if (isDeriv || tradeType === '融券') {
      const gross = (isShort ? (cost - sellPrice) : (sellPrice - cost)) * sellShares * mult * relFx;
      pnl = roundByCurrency(gross - sellFee - sellTax - removedBuyFee, brokerCcy);
      netProceeds = roundByCurrency(removedCost + pnl, brokerCcy);
    } else if (tradeType === '融資') {
      const marginRatio = toNum(h['融資成數%']) !== null ? toNum(h['融資成數%']) : 60;
      const defaultRepaid = roundByCurrency(cost * sellShares * relFx * (marginRatio / 100), brokerCcy);
      const repaidLoan = (payload.repaidMarginLoan !== undefined && payload.repaidMarginLoan !== null && payload.repaidMarginLoan !== '')
        ? Math.max(0, roundByCurrency(toNum(payload.repaidMarginLoan) || 0, brokerCcy))
        : defaultRepaid;
      const marginInterest = Math.max(0, roundByCurrency(toNum(payload.marginInterest) || 0, brokerCcy));
      netProceeds = roundByCurrency(sellPrice * sellShares * relFx - sellFee - sellTax - repaidLoan - marginInterest, brokerCcy);
      pnl = roundByCurrency(netProceeds - removedCost, brokerCcy);
    } else if (isTwdSubBroker && feeCcy === 'USD') {
      netProceeds = Math.round((sellPrice * sellShares - rawFeeInFeeCcy - rawTaxInFeeCcy) * tradeFxRate);
      pnl = Math.round(netProceeds - removedCost);
    } else {
      netProceeds = roundByCurrency(sellPrice * sellShares * relFx - sellFee - sellTax, brokerCcy);
      pnl = roundByCurrency(netProceeds - removedCost, brokerCcy);
    }

    if (isFullClose) {
      db.dashboard.holdings.splice(idx, 1);
    } else {
      if (isDeriv && toNum(h.占用保證金)) {
        h.占用保證金 = roundByCurrency(toNum(h.占用保證金) * (remaining / currentShares), brokerCcy);
      }
      if (tradeType === '現股' && toNum(h.質押股數)) {
        h.質押股數 = Math.min(toNum(h.質押股數), remaining);
        h.是否質押 = h.質押股數 > 0;
      }
      h.股數 = remaining;
      h.實付總成本 = Math.max(0, roundByCurrency(origOwnCost - removedCost, brokerCcy));
      h.買進手續費 = Math.max(0, roundByCurrency(origBuyFee - removedBuyFee, brokerCcy));
      h.累計除權息金額 = Math.max(0, roundTo(origDiv - removedDiv, 2));
      h.dividendTotal = h.累計除權息金額;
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
      買賣別: isShort ? '平倉/回補' : '賣出',
      交易類型: tradeType,
      股數: sellShares,
      成交價: sellPrice,
      手續費與稅: fee,
      手續費: sellFee,
      交易稅: sellTax,
      '交易稅率%': parsedTaxRate,
      已實現損益: pnl,
      現金異動金額: netProceeds,
      持倉自有成本異動: roundByCurrency(-removedCost, brokerCcy),
      幣別: brokerCcy,
      成交匯率: isTwdSubBroker ? tradeFxRate : '',
      策略: h.採用策略 || '',
      備註: payload.note || '',
    });
  } else if (operation === 'recordDividend') {
    const idx = db.dashboard.holdings.findIndex((h) => h.ID === id || (rowIndex && h._rowIndex === Number(rowIndex)));
    if (idx === -1) throw new Error('找不到要記錄除權息的部位');
    const h = db.dashboard.holdings[idx];
    const exDate = normalizeDateStr(payload.exDate || payload.date) || formatDateToday();
    const cashDividendNet = Math.max(0, roundTo(toNum(payload.cashDividendNet) || 0, 2));
    const stockDividendShares = Math.max(0, roundTo(toNum(payload.stockDividendShares) || 0, 6));
    const syncToCashFlow = isTruthyFlag(payload.syncToCashFlow);
    const note = String(payload.note || '').trim();
    if (cashDividendNet <= 0 && stockDividendShares <= 0) {
      throw new Error('請填入大於 0 的實領現金股利金額或除權配股股數');
    }

    const origShares = Math.abs(toNum(h.股數) || 0);
    const origCostAvg = toNum(h.成本均價) || 0;
    const origDiv = getHoldingDividendRaw(h);
    const newDivTotal = roundTo(origDiv + cashDividendNet, 2);
    h.累計除權息金額 = newDivTotal;
    h.dividendTotal = newDivTotal;
    if (stockDividendShares > 0) {
      const nextShares = roundTo(origShares + stockDividendShares, 6);
      h.股數 = nextShares;
      if (nextShares > 0 && origShares > 0 && origCostAvg > 0) {
        h.成本均價 = roundTo((origShares * origCostAvg) / nextShares, 4);
      }
    }
    h.更新時間 = formatDateTimeNow();

    if (syncToCashFlow && cashDividendNet > 0) {
      const isUS = isUSMarket(h.市場);
      const brokerFund = (db.dashboard.funds || []).find((f) => String(f.券商 || '').trim() === String(h.券商 || '').trim()) || null;
      const brokerCcy = brokerFund ? normalizeCurrency(brokerFund.幣別) : 'TWD';
      const usdTwd = toNum(db.dashboard.meta && db.dashboard.meta.usdTwd) || 32.15;
      const rawDivFx = toNum(payload.fxRate !== undefined && payload.fxRate !== '' ? payload.fxRate : payload.tradeFxRate);
      const divFx = (rawDivFx !== null && rawDivFx > 0) ? roundTo(rawDivFx, 4) : usdTwd;
      const cfAmt = brokerCcy === 'USD'
        ? roundTo(cashDividendNet, 2)
        : (isUS ? Math.round(cashDividendNet * divFx) : Math.round(cashDividendNet));
      db.dashboard.cashflows = db.dashboard.cashflows || [];
      db.dashboard.cashflows.unshift({
        ID: `CF-DEMO-${Date.now().toString().slice(-6)}`,
        _rowIndex: db.dashboard.cashflows.length + 2,
        日期: exDate,
        帳戶名稱: h.券商,
        收支別: '收入',
        類別圖示: '💰 股息入帳',
        金額: cfAmt,
        幣別: brokerCcy,
        成交匯率: (brokerCcy === 'TWD' && isUS) ? divFx : '',
        備註: note || `${h.代號} ${h.名稱} 除權息入帳`,
      });
    }
  } else if (operation === 'batchImportTrades') {
    const broker = String(payload.broker || '').trim();
    if (!broker) throw new Error('請選擇目標券商／帳戶');
    const items = Array.isArray(payload.items) ? payload.items : [];
    if (items.length === 0) throw new Error('沒有可匯入的明細資料');

    const usdTwd = toNum(db.dashboard.meta && db.dashboard.meta.usdTwd) || 32.15;
    const brokerFundRow = (db.dashboard.funds || []).find((f) => String(f.券商 || '').trim() === broker) || null;
    const brokerCcy = brokerFundRow ? normalizeCurrency(brokerFundRow.幣別) : 'TWD';
    const isUsdAcc = brokerCcy === 'USD';
    const brokerCfg = getBrokerFeeConfig(brokerFundRow);
    const validTradeTypes = ['現股', '融資', '融券', '權證', '期貨', '選擇權'];
    db.dashboard.holdings = db.dashboard.holdings || [];
    db.dashboard.transactions = db.dashboard.transactions || [];

    items.forEach((raw, idx) => {
      const actionRaw = String(raw.actionType || raw.action || 'buy').trim().toLowerCase();
      const actionType = (actionRaw === 'sell' || actionRaw === 'initial_inventory') ? actionRaw : 'buy';
      const code = String(raw.code || raw.symbol || '').trim().toUpperCase();
      const market = raw.market
        ? (isUSMarket(raw.market) ? 'US' : 'TW')
        : (/^[A-Za-z][A-Za-z0-9.-]*$/.test(code) || isUsdAcc ? 'US' : 'TW');
      const name = String(raw.name || '').trim() || code;
      const tradeType = validTradeTypes.includes(String(raw.tradeType || '現股').trim())
        ? String(raw.tradeType || '現股').trim()
        : '現股';
      const shares = Math.abs(toNum(raw.shares) || 0);
      const price = toNum(raw.price) || 0;
      const tradeDate = normalizeDateStr(raw.tradeDate) || formatDateToday();
      const strategy = String(raw.strategy || '').trim();
      const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
      const marginInterest = Math.max(0, roundByCurrency(toNum(raw.marginInterest !== undefined ? raw.marginInterest : raw.interest) || 0, brokerCcy));

      const itemIsUS = isUSMarket(market);
      const isTwdSubBroker = !isUsdAcc && itemIsUS;
      const rawItemFx = toNum(raw.tradeFxRate !== undefined && raw.tradeFxRate !== '' ? raw.tradeFxRate : raw.fxRate);
      const tradeFxRate = isTwdSubBroker ? ((rawItemFx !== null && rawItemFx > 0) ? roundTo(rawItemFx, 4) : usdTwd) : 1;
      const feeInUsd = itemIsUS;
      const feeFxToBroker = feeInUsd
        ? (isUsdAcc ? 1 : tradeFxRate)
        : (isUsdAcc ? (usdTwd > 0 ? 1 / usdTwd : 1) : 1);

      const hasFeeVal = raw.fee !== undefined && raw.fee !== null && raw.fee !== '';
      const hasTaxVal = raw.tax !== undefined && raw.tax !== null && raw.tax !== '';
      const hasLegacyFeeAndTax = raw.feeAndTax !== undefined && raw.feeAndTax !== null && raw.feeAndTax !== '';
      let feeInFeeCcy = 0;
      let taxInFeeCcy = 0;
      let itemFee = 0;
      let itemTax = 0;
      let itemTaxRate = 0;
      if (actionType === 'buy') {
        const autoBuy = calcFeesAndTax({
          side: 'buy', market, code, tradeType, shares, price, multiplier: raw.multiplier, brokerConfig: brokerCfg,
        });
        feeInFeeCcy = hasFeeVal
          ? Math.max(0, roundByCurrency(toNum(raw.fee) || 0, feeInUsd ? 'USD' : brokerCcy))
          : (hasLegacyFeeAndTax ? Math.max(0, roundByCurrency(toNum(raw.feeAndTax) || 0, feeInUsd ? 'USD' : brokerCcy)) : autoBuy.fee);
        itemFee = Math.max(0, roundByCurrency(feeInFeeCcy * feeFxToBroker, brokerCcy));
      } else if (actionType === 'sell') {
        const autoSell = calcFeesAndTax({
          side: 'sell', market, code, tradeType, shares, price, multiplier: raw.multiplier, brokerConfig: brokerCfg, taxRateOverride: raw.taxRate,
        });
        if (!hasFeeVal && !hasTaxVal && hasLegacyFeeAndTax) {
          feeInFeeCcy = Math.max(0, roundByCurrency(toNum(raw.feeAndTax) || 0, feeInUsd ? 'USD' : brokerCcy));
          taxInFeeCcy = 0;
          itemTaxRate = autoSell.taxRate;
        } else {
          feeInFeeCcy = hasFeeVal ? Math.max(0, roundByCurrency(toNum(raw.fee) || 0, feeInUsd ? 'USD' : brokerCcy)) : autoSell.fee;
          taxInFeeCcy = hasTaxVal ? Math.max(0, roundByCurrency(toNum(raw.tax) || 0, feeInUsd ? 'USD' : brokerCcy)) : autoSell.tax;
          itemTaxRate = autoSell.taxRate;
        }
        itemFee = Math.max(0, roundByCurrency(feeInFeeCcy * feeFxToBroker, brokerCcy));
        itemTax = Math.max(0, roundByCurrency(taxInFeeCcy * feeFxToBroker, brokerCcy));
      }
      const fee = roundByCurrency(itemFee + itemTax, brokerCcy);

      if (!code || shares <= 0 || price <= 0) {
        throw new Error(`第 ${idx + 1} 列明細代號、數量或單價無效`);
      }

      if (actionType === 'initial_inventory') {
        const initHolding = {
          ID: `H-DEMO-${Date.now().toString().slice(-6)}-${idx}`,
          _rowIndex: db.dashboard.holdings.length + 2,
          券商: broker,
          市場: market,
          代號: code,
          名稱: name,
          股數: shares,
          成本均價: price,
          現價: market === 'US' ? '' : price,
          '漲跌幅%': 0,
          交易類型: tradeType,
          採用策略: strategy,
          買進手續費: 0,
          期初庫存: true,
          更新時間: formatDateTimeNow(),
        };
        initHolding.實付總成本 = roundByCurrency(computeHoldingCapitalOutlayInCcy(initHolding, brokerCcy, usdTwd), brokerCcy);
        db.dashboard.holdings.push(initHolding);
        return;
      }

      if (actionType === 'buy') {
        const newHolding = {
          券商: broker,
          市場: market,
          代號: code,
          名稱: name,
          股數: shares,
          成本均價: price,
          現價: market === 'US' ? '' : price,
          '漲跌幅%': 0,
          交易類型: tradeType,
          方向: isDeriv ? '做多/買方' : '',
          合約乘數: isDeriv ? (toNum(raw.multiplier) || 1) : '',
          占用保證金: isDeriv ? (toNum(raw.occupiedMargin) || 0) : '',
          '融資成數%': tradeType === '融資' ? 60 : '',
          '融券成數%': tradeType === '融券' ? 90 : '',
          '融資利率%': tradeType === '融資' ? 6.25 : '',
          採用策略: strategy,
          成交匯率: isTwdSubBroker ? tradeFxRate : '',
        };
        const totalPaid = isTwdSubBroker
          ? Math.round((computeHoldingCapitalOutlayInCcy(newHolding, 'USD', tradeFxRate) + feeInFeeCcy) * tradeFxRate)
          : roundByCurrency(computeHoldingCapitalOutlayInCcy(newHolding, brokerCcy, usdTwd) + itemFee, brokerCcy);
        newHolding.實付總成本 = totalPaid;
        newHolding.買進手續費 = itemFee;
        newHolding.期初庫存 = false;

        const mergeTarget = !isDeriv
          ? db.dashboard.holdings.find((h) => {
              const hm = isUSMarket(h.市場) ? 'US' : 'TW';
              return String(h.券商 || '').trim() === broker
                && hm === market
                && String(h.代號 || '').trim().toUpperCase() === code
                && String(h.交易類型 || '現股').trim() === tradeType
                && String(h.採用策略 || '').trim() === strategy;
            })
          : null;
        const incomingDiv = Math.max(0, roundTo(toNum(raw.dividendTotal) || 0, 2));
        if (mergeTarget) {
          const oldShares = Math.abs(toNum(mergeTarget.股數) || 0);
          const oldCost = toNum(mergeTarget.成本均價) || 0;
          const oldOwnCost = getHoldingOwnCostInCcy(mergeTarget, brokerCcy, usdTwd);
          const oldBuyFee = getHoldingBuyFeeInCcy(mergeTarget, brokerCcy);
          const oldDiv = getHoldingDividendRaw(mergeTarget);
          const mergedShares = roundTo(oldShares + shares, 6);
          mergeTarget.股數 = mergedShares;
          mergeTarget.成本均價 = roundTo((oldShares * oldCost + shares * price) / mergedShares, 4);
          mergeTarget.實付總成本 = roundByCurrency(oldOwnCost + totalPaid, brokerCcy);
          mergeTarget.買進手續費 = roundByCurrency(oldBuyFee + itemFee, brokerCcy);
          mergeTarget.累計除權息金額 = roundTo(oldDiv + incomingDiv, 2);
          mergeTarget.dividendTotal = mergeTarget.累計除權息金額;
          mergeTarget.期初庫存 = false;
          mergeTarget.更新時間 = formatDateTimeNow();
        } else {
          db.dashboard.holdings.push({
            ...newHolding,
            累計除權息金額: incomingDiv,
            dividendTotal: incomingDiv,
            ID: `H-DEMO-${Date.now().toString().slice(-6)}-${idx}`,
            _rowIndex: db.dashboard.holdings.length + 2,
            更新時間: formatDateTimeNow(),
          });
        }

        db.dashboard.transactions.unshift({
          ID: `T-DEMO-${Date.now().toString().slice(-6)}-${idx}`,
          _rowIndex: db.dashboard.transactions.length + 2,
          日期: tradeDate,
          券商: broker,
          市場: market,
          代號: code,
          名稱: name,
          買賣別: '買進',
          交易類型: tradeType,
          股數: shares,
          成交價: price,
          手續費與稅: fee,
          手續費: itemFee,
          交易稅: 0,
          '交易稅率%': 0,
          已實現損益: 0,
          現金異動金額: roundByCurrency(-totalPaid, brokerCcy),
          持倉自有成本異動: totalPaid,
          幣別: brokerCcy,
          成交匯率: isTwdSubBroker ? tradeFxRate : '',
          策略: strategy,
          備註: '截圖批次匯入（新買進）',
        });
        return;
      }

      // sell
      const candidates = db.dashboard.holdings
        .filter((h) => String(h.券商 || '').trim() === broker && String(h.代號 || '').trim().toUpperCase() === code && Math.abs(toNum(h.股數) || 0) > 0)
        .sort((a, b) => {
          const rank = (r) => (String(r.交易類型 || '現股').trim() === tradeType ? 0 : 2) + (String(r.採用策略 || '').trim() === strategy ? 0 : 1);
          return rank(a) - rank(b);
        });
      const avail = candidates.reduce((s, r) => s + Math.abs(toNum(r.股數) || 0), 0);
      if (avail + 1e-6 < shares) {
        throw new Error(`帳戶「${broker}」的「${code}」庫存不足`);
      }
      let rem = shares;
      let grossVal = 0;
      let totalRemovedCost = 0;
      let totalRemovedBuyFee = 0;
      let grossProceedsBeforeFee = 0;
      let allDerivOrShort = true;
      const toRemove = new Set();
      let isShortOrder = tradeType === '融券';

      for (let c = 0; c < candidates.length && rem > 1e-6; c++) {
        const lot = candidates[c];
        const lotShares = Math.abs(toNum(lot.股數) || 0);
        const part = Math.min(lotShares, rem);
        const costAvg = toNum(lot.成本均價) || 0;
        const lotType = String(lot.交易類型 || '現股').trim();
        const lotIsUS = isUSMarket(lot.市場);
        const lotFx = isUsdAcc
          ? (lotIsUS ? 1 : (usdTwd > 0 ? 1 / usdTwd : 1))
          : (lotIsUS ? tradeFxRate : 1);
        const lotDeriv = lotType === '期貨' || lotType === '選擇權';
        const dir = String(lot.方向 || '做多/買方').trim();
        const lotShort = lotType === '融券' || (lotDeriv && (dir.includes('空') || dir.includes('賣')));
        if (c === 0) isShortOrder = lotShort;
        if (!lotDeriv && lotType !== '融券') allDerivOrShort = false;
        const mult = lotDeriv ? (toNum(lot.合約乘數) || 1) : 1;

        const origOwnCost = getHoldingOwnCostInCcy(lot, brokerCcy, usdTwd);
        const origBuyFee = getHoldingBuyFeeInCcy(lot, brokerCcy);
        const origDiv = getHoldingDividendRaw(lot);
        const left = roundTo(lotShares - part, 6);
        const isLotFull = left <= 1e-6;
        const ratio = lotShares > 0 ? part / lotShares : 1;
        const partRemovedCost = isLotFull ? origOwnCost : roundByCurrency(origOwnCost * ratio, brokerCcy);
        const partRemovedBuyFee = isLotFull ? origBuyFee : roundByCurrency(origBuyFee * ratio, brokerCcy);
        const partRemovedDiv = isLotFull ? origDiv : roundTo(origDiv * ratio, 2);

        totalRemovedCost += partRemovedCost;
        totalRemovedBuyFee += partRemovedBuyFee;

        grossVal += (lotShort ? (costAvg - price) : (price - costAvg)) * part * mult * lotFx;
        if (lotType === '融資') {
          const mRatio = toNum(lot['融資成數%']) !== null ? toNum(lot['融資成數%']) : 60;
          const repaidLoan = roundByCurrency(part * costAvg * lotFx * (mRatio / 100), brokerCcy);
          grossProceedsBeforeFee += price * part * lotFx - repaidLoan;
        } else if (!lotDeriv && lotType !== '融券') {
          grossProceedsBeforeFee += price * part * lotFx;
        }

        if (isLotFull) {
          toRemove.add(lot.ID);
        } else {
          if (lotDeriv && toNum(lot.占用保證金)) {
            lot.占用保證金 = roundByCurrency(toNum(lot.占用保證金) * (left / lotShares), brokerCcy);
          }
          if (lotType === '現股' && toNum(lot.質押股數)) {
            lot.質押股數 = Math.min(toNum(lot.質押股數), left);
            lot.是否質押 = lot.質押股數 > 0;
          }
          lot.股數 = left;
          lot.實付總成本 = Math.max(0, roundByCurrency(origOwnCost - partRemovedCost, brokerCcy));
          lot.買進手續費 = Math.max(0, roundByCurrency(origBuyFee - partRemovedBuyFee, brokerCcy));
          lot.累計除權息金額 = Math.max(0, roundTo(origDiv - partRemovedDiv, 2));
          lot.dividendTotal = lot.累計除權息金額;
          lot.更新時間 = formatDateTimeNow();
        }
        rem = roundTo(rem - part, 6);
      }
      if (toRemove.size > 0) {
        db.dashboard.holdings = db.dashboard.holdings.filter((h) => !toRemove.has(h.ID));
      }

      totalRemovedCost = roundByCurrency(totalRemovedCost, brokerCcy);
      totalRemovedBuyFee = roundByCurrency(totalRemovedBuyFee, brokerCcy);
      let realizedPnL = 0;
      let netProceeds = 0;
      if (allDerivOrShort) {
        realizedPnL = roundByCurrency(grossVal - fee - totalRemovedBuyFee, brokerCcy);
        netProceeds = roundByCurrency(totalRemovedCost + realizedPnL, brokerCcy);
      } else if (isTwdSubBroker) {
        netProceeds = Math.round((price * shares - feeInFeeCcy - taxInFeeCcy) * tradeFxRate);
        realizedPnL = Math.round(netProceeds - totalRemovedCost);
      } else {
        netProceeds = roundByCurrency(grossProceedsBeforeFee - fee - marginInterest, brokerCcy);
        realizedPnL = roundByCurrency(netProceeds - totalRemovedCost, brokerCcy);
      }

      db.dashboard.transactions.unshift({
        ID: `T-DEMO-${Date.now().toString().slice(-6)}-${idx}`,
        _rowIndex: db.dashboard.transactions.length + 2,
        日期: tradeDate,
        券商: broker,
        市場: market,
        代號: code,
        名稱: name,
        買賣別: isShortOrder ? '平倉/回補' : '賣出',
        交易類型: tradeType,
        股數: shares,
        成交價: price,
        手續費與稅: fee,
        手續費: itemFee,
        交易稅: itemTax,
        '交易稅率%': itemTaxRate,
        已實現損益: realizedPnL,
        現金異動金額: netProceeds,
        持倉自有成本異動: roundByCurrency(-totalRemovedCost, brokerCcy),
        幣別: brokerCcy,
        成交匯率: isTwdSubBroker ? tradeFxRate : '',
        策略: strategy || (candidates[0] && candidates[0].採用策略) || '',
        備註: '截圖批次匯入（賣出）',
      });
    });
  } else if (operation === 'deleteTransaction') {
    const idx = db.dashboard.transactions.findIndex((t) => t.ID === id || (rowIndex && t._rowIndex === Number(rowIndex)));
    if (idx === -1) throw new Error('找不到該交易紀錄');
    db.dashboard.transactions.splice(idx, 1);
  } else if (operation === 'saveBenchmark') {
    const sym = String(data.代號 || '').trim().toUpperCase();
    const exist = db.dashboard.benchmarks.find((b) => String(b.代號).toUpperCase() === sym);
    if (exist) {
      exist.顯示名稱 = data.顯示名稱 || exist.顯示名稱;
      exist.市場別 = data.市場別 || exist.市場別;
    } else {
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
  } else if (operation === 'saveCashflow') {
    db.dashboard.cashflows = db.dashboard.cashflows || [];
    const list = db.dashboard.cashflows;
    if (id) {
      const idx = list.findIndex((c) => c.ID === id);
      if (idx !== -1) list[idx] = { ...list[idx], ...data };
    } else {
      list.unshift({
        ...data,
        ID: `C-DEMO-${Date.now().toString().slice(-6)}`,
        _rowIndex: list.length + 2,
      });
    }
  } else if (operation === 'deleteCashflow') {
    db.dashboard.cashflows = (db.dashboard.cashflows || []).filter((c) => c.ID !== id);
  } else if (operation === 'saveJournal') {
    db.dashboard.journals = db.dashboard.journals || [];
    const list = db.dashboard.journals;
    if (id) {
      const idx = list.findIndex((j) => j.ID === id);
      if (idx !== -1) list[idx] = { ...list[idx], ...data, 更新時間: formatDateTimeNow() };
    } else {
      list.unshift({
        ...data,
        ID: `J-DEMO-${Date.now().toString().slice(-6)}`,
        _rowIndex: list.length + 2,
        更新時間: formatDateTimeNow(),
      });
    }
  } else if (operation === 'deleteJournal') {
    db.dashboard.journals = (db.dashboard.journals || []).filter((j) => j.ID !== id);
  } else if (operation === 'savePledge') {
    db.dashboard.pledges = db.dashboard.pledges || [];
    const list = db.dashboard.pledges;
    const broker = String(data.券商 || '').trim();
    const collaterals = typeof data.擔保品明細JSON === 'string'
      ? safeJsonParse(data.擔保品明細JSON, [])
      : (data.擔保品明細JSON || []);
    const capMap = {};
    (db.dashboard.holdings || []).forEach((h) => {
      if (String(h.券商 || '').trim() === broker && String(h.交易類型 || '現股') === '現股' && isTruthyFlag(h.是否質押)) {
        capMap[h.ID] = toNum(h.質押股數) || 0;
      }
    });
    const usedOther = {};
    list.forEach((pl) => {
      if (String(pl.券商 || '').trim() !== broker) return;
      if (id && pl.ID === id) return;
      safeJsonParse(pl.擔保品明細JSON, []).forEach((c) => {
        if (c.holdingId) usedOther[c.holdingId] = (usedOther[c.holdingId] || 0) + (toNum(c.shares) || 0);
      });
    });
    collaterals.forEach((c) => {
      const rem = (capMap[c.holdingId] || 0) - (usedOther[c.holdingId] || 0);
      if ((toNum(c.shares) || 0) > rem + 1e-6) {
        throw new Error(`${c.code || c.holdingId} 分配股數超過可用質押股數 (${rem} 股)`);
      }
    });
    const normalized = {
      ...data,
      擔保品明細JSON: JSON.stringify(collaterals),
      資金入交割戶: data.資金入交割戶 !== false,
    };
    if (id) {
      const idx = list.findIndex((p) => p.ID === id);
      if (idx !== -1) list[idx] = { ...list[idx], ...normalized };
    } else {
      list.push({
        ...normalized,
        ID: `P-DEMO-${Date.now().toString().slice(-6)}`,
        _rowIndex: list.length + 2,
      });
    }
  } else if (operation === 'deletePledge') {
    db.dashboard.pledges = (db.dashboard.pledges || []).filter((p) => p.ID !== id);
  } else if (operation === 'reconcileFund') {
    const broker = String(payload.broker || id || '').trim();
    const hit = (db.dashboard.funds || []).find((f) => String(f.券商 || '').trim() === broker);
    if (!hit) throw new Error(`找不到帳戶：${broker}`);
    const brokerCcy = normalizeCurrency(hit.幣別);
    const isUsdAcc = brokerCcy === 'USD';
    const ccyLabel = isUsdAcc ? 'US$' : 'NT$';
    const usdTwd = toNum(db.dashboard.meta && db.dashboard.meta.usdTwd) || 32.15;
    const snap = computeBrokerFundSnapshot(hit, db.dashboard.holdings || [], db.dashboard.cashflows || [], db.dashboard.pledges || [], usdTwd, null, db.dashboard.transactions || []);
    db.dashboard.transactions = db.dashboard.transactions || [];
    if (payload.mode === 'applyToRealized') {
      if (snap.reconcileDiff === null) throw new Error('尚未填入初始帳戶剩餘現金');
      if (snap.reconcileDiff !== 0) {
        db.dashboard.transactions.unshift({
          ID: `T-DEMO-${Date.now().toString().slice(-6)}`,
          _rowIndex: db.dashboard.transactions.length + 2,
          日期: formatDateToday(),
          券商: broker,
          市場: isUsdAcc ? 'US' : 'TW',
          代號: 'ADJUST',
          名稱: '期初對帳調整',
          買賣別: '對帳調整',
          交易類型: '對帳',
          股數: 0,
          成交價: 0,
          手續費與稅: 0,
          已實現損益: snap.reconcileDiff,
          現金異動金額: 0,
          持倉自有成本異動: 0,
          幣別: brokerCcy,
          策略: '',
          備註: '帳戶差異計入已實現損益（不改期初欄位）',
        });
      }
      hit.略過狀態 = false;
      hit.已略過差異金額 = '';
    } else if (payload.mode === 'verifyActualCash') {
      const actualCash = toNum(payload.actualCash);
      if (actualCash === null) throw new Error('請填入實際帳戶餘額');
      const roundedActual = roundByCurrency(actualCash, brokerCcy);
      const sysCashNative = isUsdAcc ? (snap.nativeSystemCash || 0) : snap.systemCashTwd;
      const curCashNative = isUsdAcc
        ? (snap.nativeCurrentCash !== null && snap.nativeCurrentCash !== undefined ? snap.nativeCurrentCash : sysCashNative)
        : (snap.currentAccountCashTwd !== null ? snap.currentAccountCashTwd : snap.systemCashTwd);
      const cashDelta = roundByCurrency(roundedActual - curCashNative, brokerCcy);
      const realizedDelta = roundByCurrency(roundedActual - sysCashNative, brokerCcy);
      if (payload.subMode === 'skip') {
        hit.略過狀態 = true;
        hit.已略過差異金額 = realizedDelta;
      } else {
        if (cashDelta !== 0 || realizedDelta !== 0) {
          db.dashboard.transactions.unshift({
            ID: `T-DEMO-${Date.now().toString().slice(-6)}`,
            _rowIndex: db.dashboard.transactions.length + 2,
            日期: formatDateToday(),
            券商: broker,
            市場: isUsdAcc ? 'US' : 'TW',
            代號: 'VERIFY',
            名稱: '實際現金核對',
            買賣別: '對帳調整',
            交易類型: '對帳',
            股數: 0,
            成交價: 0,
            手續費與稅: 0,
            已實現損益: realizedDelta,
            現金異動金額: cashDelta,
            持倉自有成本異動: 0,
            幣別: brokerCcy,
            策略: '',
            備註: `核對實際餘額 ${ccyLabel} ${roundedActual}（不覆寫初始剩餘現金）`,
          });
        }
        hit.略過狀態 = false;
        hit.已略過差異金額 = '';
      }
    } else if (payload.mode === 'skip') {
      hit.略過狀態 = true;
      hit.已略過差異金額 = snap.reconcileDiff !== null ? snap.reconcileDiff : '';
    }
  } else if (operation === 'saveNavSnapshot') {
    db.dashboard.navHistory = db.dashboard.navHistory || [];
    const targetDate = normalizeDateStr(data.日期 || id);
    if (!targetDate) throw new Error('請填寫快照日期');
    const totalNav = toNum(data.全資產淨值TWD !== undefined && data.全資產淨值TWD !== '' ? data.全資產淨值TWD : data.合併總淨值TWD);
    if (totalNav === null) throw new Error('請填寫全資產淨值');
    const investNav = toNum(data.投資部位淨值TWD);
    const exposure = toNum(data.總持股曝險市值);
    let lev = toNum(data.槓桿倍數);
    const levDenom = investNav !== null && investNav > 0 ? investNav : totalNav;
    if (lev === null && exposure !== null && levDenom > 0) lev = roundTo(exposure / levDenom, 2);
    const cleanRec = {
      日期: targetDate,
      合併總淨值TWD: Math.round(totalNav),
      全資產淨值TWD: Math.round(totalNav),
      投資部位淨值TWD: investNav !== null ? Math.round(investNav) : '',
      台股淨值TWD: toNum(data.台股淨值TWD) !== null ? Math.round(toNum(data.台股淨值TWD)) : '',
      美股淨值USD: toNum(data.美股淨值USD) !== null ? roundTo(toNum(data.美股淨值USD), 2) : '',
      美股淨值TWD: toNum(data.美股淨值TWD) !== null ? Math.round(toNum(data.美股淨值TWD)) : '',
      總投入本金: toNum(data.總投入本金) !== null ? Math.round(toNum(data.總投入本金)) : '',
      總持股曝險市值: exposure !== null ? Math.round(exposure) : '',
      槓桿倍數: lev !== null ? lev : '',
      預估月利息: toNum(data.預估月利息) !== null ? Math.round(toNum(data.預估月利息)) : '',
    };
    const origDate = normalizeDateStr(id || data.origDate);
    let idx = db.dashboard.navHistory.findIndex((r) => normalizeDateStr(r.日期) === targetDate);
    if (idx === -1 && origDate) {
      idx = db.dashboard.navHistory.findIndex((r) => normalizeDateStr(r.日期) === origDate);
    }
    if (idx !== -1) {
      db.dashboard.navHistory[idx] = { ...db.dashboard.navHistory[idx], ...cleanRec };
    } else {
      db.dashboard.navHistory.push({ ...cleanRec, _rowIndex: db.dashboard.navHistory.length + 2 });
    }
    db.dashboard.navHistory.sort((a, b) => normalizeDateStr(a.日期).localeCompare(normalizeDateStr(b.日期)));
  } else if (operation === 'deleteNavSnapshot') {
    const targetDate = normalizeDateStr(id || (data && data.日期));
    db.dashboard.navHistory = (db.dashboard.navHistory || []).filter(
      (r) => normalizeDateStr(r.日期) !== targetDate && (!rowIndex || r._rowIndex !== Number(rowIndex))
    );
  } else if (sheet === '1_持股明細' || sheet === 'holdings') {
    const list = db.dashboard.holdings;
    if (operation === 'create') {
      const usdTwd = toNum(db.dashboard.meta && db.dashboard.meta.usdTwd) || 32.15;
      const brokerFund = (db.dashboard.funds || []).find((f) => String(f.券商 || '').trim() === String(data.券商 || '').trim()) || null;
      const brokerCcy = brokerFund ? normalizeCurrency(brokerFund.幣別) : 'TWD';
      const ccyLabel = brokerCcy === 'USD' ? 'US$' : 'NT$';
      const isUS = isUSMarket(data.市場);
      const isTwdSubBroker = brokerCcy === 'TWD' && isUS;
      const rawTradeFx = toNum(payload.tradeFxRate !== undefined && payload.tradeFxRate !== '' ? payload.tradeFxRate : data.成交匯率);
      const tradeFxRate = isTwdSubBroker ? ((rawTradeFx !== null && rawTradeFx > 0) ? roundTo(rawTradeFx, 4) : usdTwd) : 1;
      const rawBuyFee = toNum(payload.buyFee !== undefined ? payload.buyFee : data.買進手續費) || 0;
      const feeCcy = payload.feeCurrency ? normalizeCurrency(payload.feeCurrency) : (isUS ? 'USD' : brokerCcy);
      const feeRelFx = feeCcy === brokerCcy
        ? 1
        : (feeCcy === 'USD' ? (isTwdSubBroker ? tradeFxRate : usdTwd) : (usdTwd > 0 ? 1 / usdTwd : 1));
      const buyFeeInFeeCcy = Math.max(0, roundByCurrency(rawBuyFee, feeCcy));
      const buyFee = Math.max(0, roundByCurrency(buyFeeInFeeCcy * feeRelFx, brokerCcy));
      const rawMode = String(payload.fundingMode || '').trim().toLowerCase();
      const isBuyDeduct = rawMode ? rawMode === 'buy' : payload.deductCash === true;
      const baseOutlay = isTwdSubBroker
        ? computeHoldingCapitalOutlayInCcy(data, 'USD', tradeFxRate)
        : computeHoldingCapitalOutlayInCcy(data, brokerCcy, usdTwd);
      const totalPaid = (isTwdSubBroker && feeCcy === 'USD')
        ? Math.round((baseOutlay + buyFeeInFeeCcy) * tradeFxRate)
        : roundByCurrency(baseOutlay + buyFee, brokerCcy);

      const dividendTotal = Math.max(0, roundTo(toNum(payload.dividendTotal !== undefined ? payload.dividendTotal : data.累計除權息金額) || 0, 2));
      const createdHolding = {
        ...data,
        ID: data.ID || `H-DEMO-${Date.now().toString().slice(-6)}`,
        _rowIndex: list.length + 2,
        成交匯率: isTwdSubBroker ? tradeFxRate : '',
        實付總成本: totalPaid,
        買進手續費: buyFee,
        buyFee,
        累計除權息金額: dividendTotal,
        dividendTotal,
        期初庫存: !isBuyDeduct,
        更新時間: formatDateTimeNow(),
      };
      list.push(createdHolding);

      if (isBuyDeduct) {
        const brokerName = String(createdHolding.券商 || '').trim();
        db.dashboard.transactions = db.dashboard.transactions || [];
        db.dashboard.transactions.unshift({
          ID: `T-DEMO-${Date.now().toString().slice(-6)}`,
          _rowIndex: db.dashboard.transactions.length + 2,
          日期: formatDateToday(),
          券商: brokerName,
          市場: isUS ? 'US' : 'TW',
          代號: createdHolding.代號,
          名稱: createdHolding.名稱,
          買賣別: '買進',
          交易類型: createdHolding.交易類型 || '現股',
          股數: Math.abs(toNum(createdHolding.股數) || 0),
          成交價: toNum(createdHolding.成本均價) || 0,
          手續費與稅: buyFee,
          手續費: buyFee,
          交易稅: 0,
          '交易稅率%': 0,
          已實現損益: 0,
          現金異動金額: roundByCurrency(-totalPaid, brokerCcy),
          持倉自有成本異動: totalPaid,
          幣別: brokerCcy,
          成交匯率: isTwdSubBroker ? tradeFxRate : '',
          策略: createdHolding.採用策略 || '',
          備註: `新買進（實付 ${ccyLabel} ${totalPaid}${buyFee > 0 ? `，含手續費 ${ccyLabel} ${buyFee}` : ''}）`,
        });
      }
    } else if (operation === 'update') {
      const idx = list.findIndex((h) => h.ID === id || (rowIndex && h._rowIndex === Number(rowIndex)));
      if (idx === -1) throw new Error('找不到該筆持股');
      const usdTwd = toNum(db.dashboard.meta && db.dashboard.meta.usdTwd) || 32.15;
      const merged = { ...list[idx], ...data, 更新時間: formatDateTimeNow() };
      const brokerFund = (db.dashboard.funds || []).find((f) => String(f.券商 || '').trim() === String(merged.券商 || '').trim()) || null;
      const brokerCcy = brokerFund ? normalizeCurrency(brokerFund.幣別) : 'TWD';
      const rawFee = data.買進手續費 !== undefined && data.買進手續費 !== ''
        ? data.買進手續費
        : (payload.buyFee !== undefined && payload.buyFee !== '' ? payload.buyFee : list[idx].買進手續費);
      const buyFeeInCcy = Math.max(0, roundByCurrency(toNum(rawFee) || 0, brokerCcy));
      merged.買進手續費 = buyFeeInCcy;
      merged.buyFee = buyFeeInCcy;
      const rawDiv = data.累計除權息金額 !== undefined && data.累計除權息金額 !== ''
        ? data.累計除權息金額
        : (payload.dividendTotal !== undefined && payload.dividendTotal !== '' ? payload.dividendTotal : list[idx].累計除權息金額);
      const divVal = Math.max(0, roundTo(toNum(rawDiv) || 0, 2));
      merged.累計除權息金額 = divVal;
      merged.dividendTotal = divVal;
      if (data.實付總成本 === undefined || data.實付總成本 === '') {
        merged.實付總成本 = roundByCurrency(computeHoldingCapitalOutlayInCcy(merged, brokerCcy, usdTwd) + buyFeeInCcy, brokerCcy);
      }
      list[idx] = merged;
    } else if (operation === 'delete') {
      db.dashboard.holdings = list.filter((h) => h.ID !== id && (!rowIndex || h._rowIndex !== Number(rowIndex)));
    }
  } else if (sheet === '2_資金與槓桿' || sheet === 'funds') {
    const list = db.dashboard.funds;
    if (operation === 'create') {
      const nextSort = getNextSortOrderValue(list);
      const sortVal = parseSortOrderValue(data.排序) ?? nextSort;
      list.push({ ...data, 排序: sortVal, sortOrder: sortVal, _rowIndex: list.length + 2 });
    } else if (operation === 'update') {
      const idx = list.findIndex((f) => f.券商 === id || (rowIndex && f._rowIndex === Number(rowIndex)));
      if (idx === -1) throw new Error('找不到該帳戶');
      list[idx] = { ...list[idx], ...data };
    } else if (operation === 'delete') {
      db.dashboard.funds = list.filter((f) => f.券商 !== id && (!rowIndex || f._rowIndex !== Number(rowIndex)));
    }
  } else if (sheet === '4_策略與智慧單規則' || sheet === 'strategies') {
    const list = db.dashboard.strategies;
    const normalizedData = {
      ...data,
      策略名稱: String(data.策略名稱 ?? '').trim(),
      ID: data.ID !== undefined && data.ID !== null ? String(data.ID).trim() : '',
    };
    if (operation === 'create') {
      const nextSort = getNextSortOrderValue(list);
      const sortVal = parseSortOrderValue(normalizedData.排序) ?? nextSort;
      list.push({ ...normalizedData, 排序: sortVal, sortOrder: sortVal, _rowIndex: list.length + 2 });
    } else if (operation === 'update') {
      const idx = list.findIndex((s) =>
        (rowIndex && s._rowIndex === Number(rowIndex)) ||
        stratNameEq(s.策略名稱, id)
      );
      if (idx === -1) throw new Error('找不到該策略規則');
      list[idx] = { ...list[idx], ...normalizedData };
    } else if (operation === 'delete') {
      db.dashboard.strategies = list.filter((s) =>
        !(rowIndex && s._rowIndex === Number(rowIndex)) &&
        !stratNameEq(s.策略名稱, id)
      );
    }
  }

  // 展示模式同步模擬後端：當資金/部位/質押/流水變動後，若已略過帳戶的差異金額已改變，自動恢復紅燈警示
  const shouldCheckAutoReset = operation !== 'reconcileFund'
    && !(sheet === '2_資金與槓桿' && data && isTruthyFlag(data.略過狀態));
  if (shouldCheckAutoReset) {
    const usdTwd = toNum(db.dashboard.meta && db.dashboard.meta.usdTwd) || 32.15;
    (db.dashboard.funds || []).forEach((f) => {
      if (!isTruthyFlag(f.略過狀態)) return;
      const snap = computeBrokerFundSnapshot(f, db.dashboard.holdings || [], db.dashboard.cashflows || [], db.dashboard.pledges || [], usdTwd, null, db.dashboard.transactions || []);
      if (snap.reconcileDiff === null) return;
      const oldSkip = toNum(f.已略過差異金額);
      if (snap.reconcileDiff === 0 || oldSkip === null || Math.round(oldSkip) !== snap.reconcileDiff) {
        f.略過狀態 = false;
        f.已略過差異金額 = '';
      }
    });
  }

  saveDemoDB(db);
  state.dashboard = db.dashboard;
  return { ok: true, mode: 'demo' };
}

// ============================ SWR 資料載入 ============================

function stratNameEq(a, b) {
  return String(a ?? '').trim() === String(b ?? '').trim();
}

function findStrategyRecord(meta = {}) {
  const strategies = sortStrategies((state.dashboard && state.dashboard.strategies) || []);
  const targetId = meta.id !== undefined && meta.id !== null ? String(meta.id).trim() : '';
  const targetName = meta.name !== undefined && meta.name !== null ? String(meta.name).trim() : '';
  const targetRow = meta.rowIndex !== undefined && meta.rowIndex !== '' && meta.rowIndex !== null
    ? Number(meta.rowIndex)
    : null;
  const targetIdx = meta.index !== undefined && meta.index !== '' && meta.index !== null
    ? Number(meta.index)
    : null;

  if (targetId) {
    const byId = strategies.find((s) => String(s.ID ?? '').trim() === targetId);
    if (byId) return byId;
  }
  if (Number.isInteger(targetRow) && targetRow >= 2) {
    const byRow = strategies.find((s) => Number(s._rowIndex) === targetRow);
    if (byRow) return byRow;
  }
  if (targetName) {
    const byName = strategies.find((s) => stratNameEq(s.策略名稱, targetName));
    if (byName) return byName;
  }
  if (Number.isInteger(targetIdx) && targetIdx >= 0 && targetIdx < strategies.length) {
    return strategies[targetIdx];
  }
  return null;
}

function parseSortOrderValue(val) {
  if (val === '' || val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function getNextSortOrderValue(list) {
  const arr = Array.isArray(list) ? list : [];
  let maxSort = 0;
  arr.forEach((item) => {
    const s = parseSortOrderValue(item && (item.sortOrder !== undefined ? item.sortOrder : item.排序));
    if (s !== null && s > maxSort) maxSort = s;
  });
  if (maxSort === 0 && arr.length > 0) maxSort = arr.length;
  return maxSort + 1;
}

function getLocalSortOrder(target) {
  const key = target === 'strategies' ? STORAGE_KEYS.STRATEGY_SORT_ORDER : STORAGE_KEYS.ACCOUNT_SORT_ORDER;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((x) => String(x ?? '').trim()).filter(Boolean);
  } catch (_) {
    return [];
  }
}

function setLocalSortOrder(target, orderList) {
  const key = target === 'strategies' ? STORAGE_KEYS.STRATEGY_SORT_ORDER : STORAGE_KEYS.ACCOUNT_SORT_ORDER;
  const clean = Array.isArray(orderList)
    ? orderList.map((x) => String(x ?? '').trim()).filter(Boolean)
    : [];
  try {
    localStorage.setItem(key, JSON.stringify(clean));
  } catch (_) { /* ignore */ }
  return clean;
}

function getAccountSortKeys(item) {
  if (typeof item === 'string' || typeof item === 'number') {
    const s = String(item).trim();
    return s ? [s] : [];
  }
  if (!item || typeof item !== 'object') return [];
  const name = String(item.券商 ?? item.broker ?? item.name ?? '').trim();
  return name ? [name] : [];
}

function getStrategySortKeys(item) {
  if (typeof item === 'string' || typeof item === 'number') {
    const s = String(item).trim();
    return s ? [s] : [];
  }
  if (!item || typeof item !== 'object') return [];
  const keys = [];
  const idKey = item.ID !== undefined && item.ID !== null ? String(item.ID).trim() : '';
  const nameKey = item.策略名稱 !== undefined && item.策略名稱 !== null
    ? String(item.策略名稱).trim()
    : (item.name !== undefined && item.name !== null ? String(item.name).trim() : '');
  if (idKey) keys.push(idKey);
  if (nameKey && nameKey !== idKey) keys.push(nameKey);
  return keys;
}

function sortByOrderPreference(list, target) {
  const arr = Array.isArray(list) ? list.slice() : [];
  if (arr.length <= 1) return arr;
  const localOrder = getLocalSortOrder(target);
  const rankMap = {};
  localOrder.forEach((k, idx) => {
    if (rankMap[k] === undefined) rankMap[k] = idx;
  });
  const getKeys = target === 'strategies' ? getStrategySortKeys : getAccountSortKeys;

  return arr
    .map((item, origIdx) => {
      const keys = getKeys(item);
      let localRank = Infinity;
      for (let i = 0; i < keys.length; i++) {
        if (rankMap[keys[i]] !== undefined) {
          localRank = rankMap[keys[i]];
          break;
        }
      }
      const remoteSort = (item && typeof item === 'object')
        ? parseSortOrderValue(item.sortOrder !== undefined ? item.sortOrder : item.排序)
        : null;
      return {
        item,
        origIdx,
        hasLocal: Number.isFinite(localRank),
        localRank,
        hasRemote: remoteSort !== null,
        remoteSort: remoteSort !== null ? remoteSort : Infinity,
      };
    })
    .sort((a, b) => {
      if (a.hasLocal && b.hasLocal) {
        if (a.localRank !== b.localRank) return a.localRank - b.localRank;
        return a.origIdx - b.origIdx;
      }
      if (a.hasLocal !== b.hasLocal) return a.hasLocal ? -1 : 1;
      if (a.hasRemote && b.hasRemote) {
        if (a.remoteSort !== b.remoteSort) return a.remoteSort - b.remoteSort;
        return a.origIdx - b.origIdx;
      }
      if (a.hasRemote !== b.hasRemote) return a.hasRemote ? -1 : 1;
      return a.origIdx - b.origIdx;
    })
    .map((x) => x.item);
}

function sortAccounts(list) {
  return sortByOrderPreference(list, 'accounts');
}

function sortStrategies(list) {
  return sortByOrderPreference(list, 'strategies');
}

function isLegacyUnknownActionError(err) {
  const msg = String((err && err.message) || err || '');
  return /不支援|禁止寫入|unknown\s*(action|operation)|無效的?\s*(action|operation)/i.test(msg);
}

function normalizeDashboardData(data) {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data.funds)) {
    data.funds = sortAccounts(
      data.funds.map((f) => ({
        ...f,
        sortOrder: parseSortOrderValue(f && (f.sortOrder !== undefined ? f.sortOrder : f.排序)),
      }))
    );
  }
  if (Array.isArray(data.brokerAccounts)) {
    data.brokerAccounts = sortAccounts(
      data.brokerAccounts.map((acc) => ({
        ...acc,
        sortOrder: parseSortOrderValue(acc && (acc.sortOrder !== undefined ? acc.sortOrder : acc.排序)),
      }))
    );
  }
  if (Array.isArray(data.strategies)) {
    data.strategies = sortStrategies(
      data.strategies.map((s) => ({
        ...s,
        ID: s && s.ID !== undefined && s.ID !== null ? String(s.ID).trim() : '',
        策略名稱: s && s.策略名稱 !== undefined && s.策略名稱 !== null ? String(s.策略名稱).trim() : '',
        備註: s && s.備註 !== undefined && s.備註 !== null ? String(s.備註) : '',
        sortOrder: parseSortOrderValue(s && (s.sortOrder !== undefined ? s.sortOrder : s.排序)),
      }))
    );
  }
  if (Array.isArray(data.holdings)) {
    data.holdings = data.holdings.map((h) => ({
      ...h,
      代號: h && h.代號 !== undefined && h.代號 !== null ? String(h.代號).trim() : '',
      名稱: h && h.名稱 !== undefined && h.名稱 !== null ? String(h.名稱) : '',
      採用策略: h && h.採用策略 !== undefined && h.採用策略 !== null ? String(h.採用策略).trim() : '',
    }));
  }
  if (Array.isArray(data.transactions)) {
    data.transactions = data.transactions.map((t) => ({
      ...t,
      策略: t && t.策略 !== undefined && t.策略 !== null ? String(t.策略).trim() : '',
    }));
  }
  if (data.maCache && typeof data.maCache === 'object' && !Array.isArray(data.maCache)) {
    const normCache = {};
    Object.keys(data.maCache).forEach((rawKey) => {
      const entry = data.maCache[rawKey];
      if (!entry || typeof entry !== 'object') return;
      const sym = String(entry.代號 !== undefined && entry.代號 !== null ? entry.代號 : rawKey).trim().toUpperCase();
      if (!sym) return;
      let slopes = entry.slopes;
      if (!slopes || typeof slopes !== 'object') {
        try { slopes = JSON.parse(entry.MA斜率JSON || '{}'); } catch (_) { slopes = {}; }
      }
      let crosses = entry.crosses;
      if (!crosses || typeof crosses !== 'object') {
        try { crosses = JSON.parse(entry.MA交叉JSON || '{}'); } catch (_) { crosses = {}; }
      }
      normCache[sym] = {
        ...entry,
        代號: sym,
        市場: String(entry.市場 || 'TW').trim().toUpperCase(),
        最新收盤日: String(entry.最新收盤日 || '').trim(),
        最新收盤價: toNum(entry.最新收盤價),
        前一日收盤價: toNum(entry.前一日收盤價),
        MA5: toNum(entry.MA5),
        MA10: toNum(entry.MA10),
        MA20: toNum(entry.MA20),
        MA60: toNum(entry.MA60),
        MA120: toNum(entry.MA120),
        MA240: toNum(entry.MA240),
        slopes: (slopes && typeof slopes === 'object') ? slopes : {},
        crosses: (crosses && typeof crosses === 'object') ? crosses : {},
        均線排列狀態: String(entry.均線排列狀態 || 'neutral').trim(),
        更新時間: String(entry.更新時間 || '').trim(),
      };
    });
    data.maCache = normCache;
  } else if (!data.maCache) {
    data.maCache = {};
  }
  if (Array.isArray(data.maRules)) {
    data.maRules = data.maRules.map((r) => ({
      ...r,
      規則ID: String(r && r.規則ID !== undefined && r.規則ID !== null ? r.規則ID : '').trim(),
      套用範圍: String((r && r.套用範圍) || 'strategy').trim().toLowerCase(),
      目標對象: String(r && r.目標對象 !== undefined && r.目標對象 !== null ? r.目標對象 : '').trim(),
      規則名稱: String((r && r.規則名稱) || '').trim(),
      條件類型: String((r && r.條件類型) || 'price_below_ma').trim(),
      主均線: Number(r && r.主均線) || 20,
      次均線: r && r.次均線 !== '' && r.次均線 !== null && r.次均線 !== undefined ? Number(r.次均線) : '',
      門檻數值: r && r.門檻數值 !== '' && r.門檻數值 !== null && r.門檻數值 !== undefined ? Number(r.門檻數值) : '',
      警示等級: String((r && r.警示等級) || 'warn').trim().toLowerCase(),
      行動備註: String((r && r.行動備註) || '').trim(),
      啟用: r && (r.啟用 === '' || r.啟用 === undefined || r.啟用 === null) ? true : isTruthyFlag(r && r.啟用),
    }));
  } else if (!data.maRules) {
    data.maRules = [];
  }
  return data;
}

function applyDashboardPayload(data, syncedAtIso = new Date().toISOString()) {
  if (!data) return;
  state.dashboard = normalizeDashboardData(data);
  localStorage.setItem(STORAGE_KEYS.CACHE_DASHBOARD, JSON.stringify({ cachedAt: syncedAtIso, data: state.dashboard }));
  if (data.sectors) {
    state.sectors = data.sectors;
    state.sectorsLoadedOnce = true;
    localStorage.setItem(STORAGE_KEYS.CACHE_SECTORS, JSON.stringify({ cachedAt: syncedAtIso, data: data.sectors }));
  }
  state.lastUpdatedText = `更新於 ${formatShortTime(syncedAtIso)}`;
  renderAllDashboardBoundViews();
  updateHeaderMeta();
}

function restoreSectorsFromLocalCache() {
  const cachedSectorsRaw = localStorage.getItem(STORAGE_KEYS.CACHE_SECTORS);
  if (cachedSectorsRaw) {
    try {
      const parsed = JSON.parse(cachedSectorsRaw);
      if (parsed && parsed.data) {
        state.sectors = parsed.data;
        state.sectorsLoadedOnce = true;
        return true;
      }
    } catch (_) { /* ignore */ }
  }
  const cachedDashRaw = localStorage.getItem(STORAGE_KEYS.CACHE_DASHBOARD);
  if (cachedDashRaw) {
    try {
      const parsedDash = JSON.parse(cachedDashRaw);
      if (parsedDash && parsedDash.data && parsedDash.data.sectors) {
        state.sectors = parsedDash.data.sectors;
        state.sectorsLoadedOnce = true;
        return true;
      }
    } catch (_) { /* ignore */ }
  }
  return false;
}

async function loadDashboardSWR(forceNetwork = true) {
  if (isDemoMode()) {
    const demo = getDemoDB();
    state.dashboard = normalizeDashboardData(demo.dashboard);
    if (demo.sectors) {
      state.sectors = demo.sectors;
      state.sectorsLoadedOnce = true;
    }
    state.lastUpdatedText = '展示模式 (本地模擬)';
    renderAllDashboardBoundViews();
    updateHeaderMeta();
    return;
  }

  let hasCache = false;
  const cachedRaw = localStorage.getItem(STORAGE_KEYS.CACHE_DASHBOARD);
  if (cachedRaw) {
    try {
      const cached = JSON.parse(cachedRaw);
      if (cached && cached.data) {
        state.dashboard = normalizeDashboardData(cached.data);
        if (cached.data.sectors) {
          state.sectors = cached.data.sectors;
          state.sectorsLoadedOnce = true;
        } else {
          restoreSectorsFromLocalCache();
        }
        hasCache = true;
        state.lastUpdatedText = `快取 ${formatShortTime(cached.cachedAt)}`;
        renderAllDashboardBoundViews();
        updateHeaderMeta();
      }
    } catch (_) { /* ignore */ }
  } else {
    restoreSectorsFromLocalCache();
  }

  if (!forceNetwork) return;

  try {
    const res = await apiGet('getDashboard', { timeoutMs: 25000, retries: 1, retryDelayMs: 800 });
    applyDashboardPayload(res.data, new Date().toISOString());
  } catch (err) {
    if (!hasCache) {
      showToast(`讀取試算表失敗：${err.message}`, 'err');
      state.lastUpdatedText = `連線失敗 (${err.message})`;
      updateHeaderMeta();
    } else {
      state.lastUpdatedText = `快取檢視 (${err.message})`;
      updateHeaderMeta();
      showToast(`網路連線異常（${err.message}），已保留最近一次快取畫面`, 'warn');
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

  const hasCachedSectors = Boolean(state.sectors) || restoreSectorsFromLocalCache();
  if (hasCachedSectors) {
    renderSectorsView();
  }

  if (!forceNetwork) return;

  try {
    const res = await apiGet('getSectors', { timeoutMs: 25000, retries: 1, retryDelayMs: 800 });
    state.sectors = res.data;
    state.sectorsLoadedOnce = true;
    localStorage.setItem(STORAGE_KEYS.CACHE_SECTORS, JSON.stringify({ cachedAt: new Date().toISOString(), data: res.data }));
    renderSectorsView();
  } catch (err) {
    showToast(`類股資料載入失敗：${err.message}${state.sectors ? '（保留快取資料）' : ''}`, 'err');
    if (!state.sectors) {
      renderSectorsLoadError(err.message);
    }
  }
}

async function handleReloadFromSheet() {
  if (state.isReloadingSheet) return;
  const btn = document.getElementById('btn-refresh');
  state.isReloadingSheet = true;
  if (btn) btn.classList.add('is-spinning');
  try {
    if (isDemoMode()) {
      const db = getDemoDB();
      state.dashboard = normalizeDashboardData(db.dashboard);
      state.lastUpdatedText = `已重整 ${formatShortTime(new Date().toISOString())}`;
      renderAllDashboardBoundViews();
      updateHeaderMeta();
      showToast('✅ 已從展示資料庫重新載入', 'ok');
    } else {
      await loadDashboardSWR(true);
      showToast('✅ 已從試算表重新載入', 'ok');
    }
  } catch (err) {
    showToast(`重新載入失敗：${err && err.message ? err.message : err}`, 'err');
  } finally {
    state.isReloadingSheet = false;
    if (btn) btn.classList.remove('is-spinning');
  }
}

async function handleRunDailyUpdate() {
  if (state.isRefreshing) return;
  const btn = document.getElementById('btn-refresh');
  const inlineBtn = document.getElementById('btn-sync-now-inline');
  state.isRefreshing = true;
  if (btn) btn.classList.add('is-spinning');
  if (inlineBtn) {
    inlineBtn.disabled = true;
    inlineBtn.textContent = '更新股價中...';
  }

  try {
    if (isDemoMode()) {
      const db = getDemoDB();
      const nowStr = formatDateTimeNow();
      let updatedCount = 0;
      db.dashboard.holdings.forEach((h) => {
        const deltaPct = (Math.random() - 0.48) * 1.4;
        const oldPrice = toNum(h.現價) || toNum(h.成本均價) || 100;
        const nextPrice = roundTo(oldPrice * (1 + deltaPct / 100), isUSMarket(h.市場) ? 2 : 1);
        h.現價 = nextPrice;
        h['漲跌幅%'] = roundTo((toNum(h['漲跌幅%']) || 0) + deltaPct * 0.35, 2);
        h.更新時間 = nowStr;
        updatedCount++;
      });
      db.dashboard.meta = db.dashboard.meta || {};
      const existingQuoteDate = db.dashboard.meta.quoteDate || (db.dashboard.meta.lastUpdateSummary && db.dashboard.meta.lastUpdateSummary.quoteDate) || '2026-12-09';
      db.dashboard.meta.quoteDate = existingQuoteDate;
      db.dashboard.meta.lastSyncAt = nowStr;
      db.dashboard.meta.lastUpdateSummary = { date: existingQuoteDate, quoteDate: existingQuoteDate, lastSyncAt: nowStr, timestamp: nowStr };
      saveDemoDB(db);
      state.dashboard = normalizeDashboardData(db.dashboard);
      state.lastUpdatedText = `已模擬更新 ${formatShortTime(new Date().toISOString())}`;
      renderAllDashboardBoundViews();
      updateHeaderMeta();
      showToast(`✅ 已更新 ${updatedCount} 檔最新股價與今日淨值（展示模擬）`, 'ok');
    } else {
      showToast('正在抓取最新股價、匯率與更新今日淨值...', 'warn');
      let res;
      try {
        res = await apiPost(
          { action: 'runDailyUpdate', operation: 'runDailyUpdate', skipMA: true, skipSectors: true, force: true },
          { timeoutMs: 60000 }
        );
      } catch (postErr) {
        const errMsg = String((postErr && postErr.message) || '');
        if (/不支援|禁止寫入|unknown/i.test(errMsg)) {
          res = await apiGet('syncPortfolioFast', { timeoutMs: 30000, retries: 1, retryDelayMs: 800 });
        } else {
          throw postErr;
        }
      }

      if (res && res.data) {
        applyDashboardPayload(res.data, new Date().toISOString());
      } else {
        await loadDashboardSWR(true);
      }

      const summary = (res && res.summary) || {};
      const updatedCount = res.updatedCount ?? summary.updatedCount ?? (state.dashboard.holdings || []).length;
      const failedSymbols = Array.isArray(res.failedSymbols)
        ? res.failedSymbols
        : (Array.isArray(summary.failedSymbols) ? summary.failedSymbols : []);
      const qDate = res.quoteDate || summary.quoteDate || '';
      const dateHint = qDate ? `（基準日 ${normalizeDateStr(qDate).replace(/-/g, '/')}）` : '';

      if (failedSymbols.length > 0) {
        showToast(`✅ 已更新 ${updatedCount} 檔最新股價與今日淨值${dateHint}（未更新：${failedSymbols.join(', ')}）`, 'warn');
      } else {
        showToast(`✅ 已更新 ${updatedCount} 檔最新股價與今日淨值${dateHint}`, 'ok');
      }
    }
  } catch (err) {
    showToast(`更新股價失敗：${err && err.message ? err.message : err}`, 'err');
  } finally {
    state.isRefreshing = false;
    if (btn) btn.classList.remove('is-spinning');
    if (inlineBtn) {
      inlineBtn.disabled = false;
      inlineBtn.textContent = '⚡ 更新股價與淨值';
    }
  }
}

function handleManualRefreshPrices() {
  return handleRunDailyUpdate();
}

async function handleImportAllSectors() {
  if (state.isImportingSectors) return;
  const btn = document.getElementById('btn-import-all-sectors');
  state.isImportingSectors = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '更新全市場中...';
  }

  try {
    if (isDemoMode()) {
      await loadSectorsSWR(false);
      showToast('✅ 已更新全市場台股類股（展示模式）', 'ok');
      return;
    }

    showToast('正在更新全市場 1,800+ 檔台股類股與 21 日趨勢（約 15~30 秒）...', 'warn');
    const res = await apiGet('importSectors', { timeoutMs: 90000, retries: 0 });
    if (res && res.sectors) {
      state.sectors = res.sectors;
      state.sectorsLoadedOnce = true;
      localStorage.setItem(STORAGE_KEYS.CACHE_SECTORS, JSON.stringify({ cachedAt: new Date().toISOString(), data: res.sectors }));
      renderSectorsView();
    } else {
      await loadSectorsSWR(true);
    }
    const cnt = (res && res.result && res.result.importedCount) || (state.sectors && state.sectors.summary && state.sectors.summary.totalStocks) || '';
    showToast(`✅ 已更新全市場台股類股${cnt ? `（共 ${cnt} 檔）` : ''}`, 'ok');
  } catch (err) {
    showToast(`更新全市場類股失敗：${err.message}`, 'err');
  } finally {
    state.isImportingSectors = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = '更新全市場類股';
    }
  }
}

// ============================ 帳戶清單 & 全資產財務計算 ============================

/**
 * 動態取得使用者已建立的帳戶名稱清單（絕不寫死任何預設券商）
 */
function getUserAccountsList() {
  const sortedFunds = sortAccounts(state.dashboard.funds || []);
  const set = new Set();
  sortedFunds.forEach((f) => {
    const name = String(f.券商 || '').trim();
    if (name) set.add(name);
  });
  return Array.from(set);
}

function getAllFilterableAccountNames() {
  const set = new Set(getUserAccountsList());
  (state.dashboard.holdings || []).forEach((h) => {
    const name = String(h.券商 || '').trim();
    if (name) set.add(name);
  });
  return sortAccounts(Array.from(set));
}

function normalizeCurrency(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'USD' || s === 'US$' || s === '$' || s === '美元' || s === '美金') return 'USD';
  return 'TWD';
}

function roundByCurrency(val, currency) {
  const n = Number(val) || 0;
  return normalizeCurrency(currency) === 'USD' ? roundTo(n, 2) : Math.round(n);
}

function getCurrencyTolerance(currency) {
  return normalizeCurrency(currency) === 'USD' ? 0.05 : 1;
}

function getBrokerFundRow(brokerName) {
  const target = String(brokerName || '').trim();
  if (!target) return null;
  return ((state.dashboard && state.dashboard.funds) || []).find(
    (f) => String(f.券商 || '').trim() === target
  ) || null;
}

function getBrokerCurrency(brokerName) {
  const row = getBrokerFundRow(brokerName);
  return row ? normalizeCurrency(row.幣別) : 'TWD';
}

function getUsdTwdRate() {
  const meta = (state.dashboard && state.dashboard.meta) || {};
  const rate = toNum(meta.usdTwdRate ?? meta.usdTwd);
  return rate && rate > 0 ? rate : 32.0;
}

function getUsdTwdUpdatedAt() {
  const meta = (state.dashboard && state.dashboard.meta) || {};
  return String(meta.usdTwdUpdatedAt || '').trim();
}

function isTruthyFlag(val) {
  if (val === true || val === 1) return true;
  if (val === false || val === 0 || val === null || val === undefined) return false;
  const s = String(val).trim().toUpperCase();
  return s === 'TRUE' || s === '1' || s === 'Y' || s === 'YES' || s === '是';
}

function getFundFieldNum(fundRow, primaryKey, fallbackKeys) {
  const p = toNum(fundRow[primaryKey]);
  if (p !== null) return p;
  if (Array.isArray(fallbackKeys)) {
    for (let i = 0; i < fallbackKeys.length; i++) {
      const fb = toNum(fundRow[fallbackKeys[i]]);
      if (fb !== null) return fb;
    }
  }
  return null;
}

function mMoney(str) {
  return state.privacyMode ? '****' : str;
}

function mQty(str) {
  return state.privacyMode ? '****' : str;
}

function updatePrivacyToggleUI() {
  const btn = document.getElementById('btn-toggle-privacy');
  const eyeOpen = document.getElementById('icon-eye-open');
  const eyeOff = document.getElementById('icon-eye-off');
  if (!btn || !eyeOpen || !eyeOff) return;
  btn.classList.toggle('is-privacy-on', state.privacyMode);
  eyeOpen.classList.toggle('hidden', state.privacyMode);
  eyeOff.classList.toggle('hidden', !state.privacyMode);
  btn.title = state.privacyMode ? '目前隱藏資產金額（點擊恢復顯示）' : '隱藏資產金額（只顯示報酬率與維持率%）';
}

/**
 * 計算單筆部位實際占用的帳戶現金（現股/權證全額、融資扣自備款、融券扣保證金成數、期權扣占用保證金）
 */
const DEFAULT_US_FEE_PARAMS = {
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

const US_FEE_PRESETS = {
  zero: { label: 'Firstrade / Schwab（免佣金）', mode: 'zero', perShare: 0, minFee: 0, maxPercent: 1, percentRate: 0, pctMinFee: 0, pctMaxFee: '', flatFee: 0 },
  ibkr_tiered: { label: 'IBKR 階梯式（Tiered）', mode: 'per_share', perShare: 0.0035, minFee: 0.35, maxPercent: 1 },
  ibkr_fixed: { label: 'IBKR 固定式（Fixed）', mode: 'per_share', perShare: 0.005, minFee: 1.0, maxPercent: 1 },
  tw_subbroker: { label: '台灣複委託（比例＋低消）', mode: 'percent', percentRate: 0.1, pctMinFee: 0, pctMaxFee: '' },
  flat: { label: '自訂每筆固定手續費', mode: 'flat', flatFee: 0 },
};

function normalizeUsFeeMode(rawMode, fallbackFlatFee) {
  const m = String(rawMode || '').trim().toLowerCase();
  if (m === 'zero' || m === 'per_share' || m === 'percent' || m === 'flat') return m;
  return (toNum(fallbackFlatFee) || 0) > 0 ? 'flat' : 'zero';
}

function parseUsFeeParams(rawParams, legacyFlatFee) {
  let obj = {};
  if (rawParams && typeof rawParams === 'object') {
    obj = rawParams;
  } else if (typeof rawParams === 'string' && rawParams.trim()) {
    try { obj = JSON.parse(rawParams) || {}; } catch (_) { obj = {}; }
  }
  const numOr = (val, def) => {
    const n = toNum(val);
    return (n !== null && n >= 0) ? n : def;
  };
  const optNum = (val) => {
    if (val === '' || val === null || val === undefined) return '';
    const n = toNum(val);
    return (n !== null && n >= 0) ? n : '';
  };
  const boolOr = (val, def) => {
    if (val === undefined || val === null || val === '') return def;
    return isTruthyFlag(val);
  };
  const legacyFlat = numOr(legacyFlatFee, 0);
  return {
    perShare: numOr(obj.perShare, DEFAULT_US_FEE_PARAMS.perShare),
    minFee: numOr(obj.minFee, DEFAULT_US_FEE_PARAMS.minFee),
    maxPercent: numOr(obj.maxPercent, DEFAULT_US_FEE_PARAMS.maxPercent),
    percentRate: numOr(obj.percentRate, DEFAULT_US_FEE_PARAMS.percentRate),
    pctMinFee: numOr(obj.pctMinFee, DEFAULT_US_FEE_PARAMS.pctMinFee),
    pctMaxFee: optNum(obj.pctMaxFee),
    flatFee: (obj.flatFee !== undefined && obj.flatFee !== '') ? numOr(obj.flatFee, 0) : roundTo(legacyFlat, 2),
    secFeeEnabled: boolOr(obj.secFeeEnabled, DEFAULT_US_FEE_PARAMS.secFeeEnabled),
    secFeeRatePct: numOr(obj.secFeeRatePct, DEFAULT_US_FEE_PARAMS.secFeeRatePct),
    tafEnabled: boolOr(obj.tafEnabled, DEFAULT_US_FEE_PARAMS.tafEnabled),
    tafPerShare: numOr(obj.tafPerShare, DEFAULT_US_FEE_PARAMS.tafPerShare),
    tafMaxFee: numOr(obj.tafMaxFee, DEFAULT_US_FEE_PARAMS.tafMaxFee),
  };
}

function getUsFeeModeSummaryText(mode, params) {
  const up = params || DEFAULT_US_FEE_PARAMS;
  if (mode === 'per_share') return `$${up.perShare}/股 低消$${up.minFee} 上限${up.maxPercent}%`;
  if (mode === 'percent') return `${up.percentRate}% 低消$${up.pctMinFee}${up.pctMaxFee !== '' ? ` 上限$${up.pctMaxFee}` : ''}`;
  if (mode === 'flat') return `每筆固定 US$${formatNum(up.flatFee || 0, 2)}`;
  return '免佣金 $0';
}

function getBrokerFeeConfig(brokerNameOrFund) {
  const fundRow = typeof brokerNameOrFund === 'object' && brokerNameOrFund
    ? brokerNameOrFund
    : ((state.dashboard && state.dashboard.funds) || []).find(
        (f) => String(f.券商 || '').trim() === String(brokerNameOrFund || '').trim()
      ) || {};
  const currency = normalizeCurrency(fundRow.幣別);
  const rawDiscount = toNum(fundRow['手續費折數(折)']);
  const discount = (rawDiscount !== null && rawDiscount >= 0 && rawDiscount <= 10) ? rawDiscount : 6;
  const rawBoardMin = toNum(fundRow.整股最低手續費);
  const boardMinFee = (rawBoardMin !== null && rawBoardMin >= 0) ? Math.floor(rawBoardMin) : 20;
  const rawOddMin = toNum(fundRow.零股最低手續費);
  const oddMinFee = (rawOddMin !== null && rawOddMin >= 0) ? Math.floor(rawOddMin) : 1;
  const rawFutOpt = toNum(fundRow.期權每口手續費);
  const futOptFee = (rawFutOpt !== null && rawFutOpt >= 0) ? Math.floor(rawFutOpt) : 0;
  const rawUsFlat = toNum(fundRow.美股單筆手續費);
  const usFlatFee = (rawUsFlat !== null && rawUsFlat >= 0) ? roundTo(rawUsFlat, 2) : 0;
  const usFeeMode = normalizeUsFeeMode(fundRow.美股費率模式, usFlatFee);
  const usFeeParams = parseUsFeeParams(fundRow.美股費率參數, usFlatFee);
  const enableTwSubBroker = currency === 'TWD' ? isTruthyFlag(fundRow.啟用台幣複委託) : false;
  return {
    currency,
    discount,
    boardMinFee,
    oddMinFee,
    futOptFee,
    usFlatFee: usFeeMode === 'flat' ? roundTo(usFeeParams.flatFee, 2) : usFlatFee,
    usFeeMode,
    usFeeParams,
    enableTwSubBroker,
  };
}

function getDefaultTaxRate(code, tradeType, market) {
  if (isUSMarket(market)) return 0;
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

function calcFeesAndTax(params) {
  const p = params || {};
  const side = String(p.side || 'buy').toLowerCase();
  const isUS = isUSMarket(p.market);
  const tradeType = String(p.tradeType || '現股').trim();
  const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
  const qty = Math.abs(toNum(p.shares) || 0);
  const px = Math.max(0, toNum(p.price) || 0);
  const mult = isDeriv ? (toNum(p.multiplier) || 1) : 1;
  const turnover = px * qty;
  const notional = px * qty * mult;
  const cfg = p.brokerConfig || getBrokerFeeConfig(p.broker);

  let fee = 0;
  let rawFee = 0;
  let minFee = 0;
  let secFee = 0;
  let tafFee = 0;
  let taxRate = 0;
  let tax = 0;
  let feeFormulaText = '';
  let taxFormulaText = '';

  if (isUS) {
    const mode = normalizeUsFeeMode(cfg.usFeeMode, cfg.usFlatFee);
    const up = parseUsFeeParams(cfg.usFeeParams, cfg.usFlatFee);
    if (qty > 0 && turnover > 0) {
      if (mode === 'zero') {
        fee = 0;
        feeFormulaText = '美股免佣金模板 US$ 0.00（可手動覆寫）';
      } else if (mode === 'flat') {
        fee = roundTo(up.flatFee || 0, 2);
        feeFormulaText = `每筆固定手續費 US$ ${formatNum(fee, 2)}（可手動覆寫）`;
      } else if (mode === 'per_share') {
        const byShare = qty * (up.perShare || 0);
        const withMin = Math.max(byShare, up.minFee || 0);
        const cap = (up.maxPercent && up.maxPercent > 0) ? turnover * (up.maxPercent / 100) : Infinity;
        fee = roundTo(Math.min(withMin, cap), 2);
        const appliedCap = withMin > cap ? `，觸及上限 ${up.maxPercent}%` : (byShare < (up.minFee || 0) ? `，套用低消 US$${formatNum(up.minFee || 0, 2)}` : '');
        feeFormulaText = `按股 $${up.perShare} × ${formatPrice(qty, 4)} 股 ＝ US$${formatNum(fee, 2)}${appliedCap}`;
      } else if (mode === 'percent') {
        const byPct = turnover * ((up.percentRate || 0) / 100);
        let applied = Math.max(byPct, up.pctMinFee || 0);
        let note = '';
        if (byPct < (up.pctMinFee || 0)) note += `，套用低消 US$${formatNum(up.pctMinFee || 0, 2)}`;
        if (up.pctMaxFee !== '' && up.pctMaxFee !== null && up.pctMaxFee !== undefined && Number(up.pctMaxFee) >= 0 && applied > Number(up.pctMaxFee)) {
          applied = Number(up.pctMaxFee);
          note += `，觸及上限 US$${formatNum(applied, 2)}`;
        }
        fee = roundTo(applied, 2);
        feeFormulaText = `比例 ${up.percentRate}% × US$${formatNum(turnover, 2)} ＝ US$${formatNum(fee, 2)}${note}`;
      }
    } else {
      feeFormulaText = `美股費率模板：${getUsFeeModeSummaryText(mode, up)}`;
    }

    if (side === 'sell') {
      if (qty > 0 && turnover > 0) {
        if (up.secFeeEnabled && up.secFeeRatePct > 0) {
          secFee = Math.max(0.01, Math.ceil(turnover * (up.secFeeRatePct / 100) * 100 - 1e-9) / 100);
        }
        if (up.tafEnabled && up.tafPerShare > 0) {
          const rawTaf = Math.max(0.01, Math.ceil(qty * up.tafPerShare * 100 - 1e-9) / 100);
          tafFee = (up.tafMaxFee && up.tafMaxFee > 0) ? Math.min(up.tafMaxFee, rawTaf) : rawTaf;
        }
      }
      tax = roundTo(secFee + tafFee, 2);
      taxRate = up.secFeeEnabled ? up.secFeeRatePct : 0;
      const parts = [];
      if (up.secFeeEnabled && up.secFeeRatePct > 0) parts.push(`SEC(${up.secFeeRatePct}%) US$${formatNum(secFee, 2)}`);
      else parts.push('SEC 關閉');
      if (up.tafEnabled && up.tafPerShare > 0) parts.push(`TAF US$${formatNum(tafFee, 2)}`);
      else parts.push('TAF 暫免/關閉');
      taxFormulaText = `賣出監管規費：${parts.join(' ＋ ')} ＝ US$${formatNum(tax, 2)}（進位至 0.01，可手動覆寫）`;
    }
  } else if (isDeriv) {
    fee = qty > 0 ? Math.floor(qty * cfg.futOptFee) : 0;
    feeFormulaText = `期權 ${qty} 口 × ${cfg.futOptFee} 元/口 ＝ ${fee} 元`;
    if (side === 'sell') {
      taxRate = (p.taxRateOverride !== undefined && p.taxRateOverride !== null && p.taxRateOverride !== '')
        ? Math.max(0, toNum(p.taxRateOverride) || 0)
        : getDefaultTaxRate(p.code, tradeType, p.market);
      tax = Math.floor(notional * (taxRate / 100));
      taxFormulaText = `契約價值 ${formatNum(Math.round(notional), 0)} × ${taxRate}% ＝ ${formatNum(tax, 0)} 元（無條件捨去）`;
    }
  } else {
    if (turnover > 0) {
      rawFee = Math.floor(turnover * 0.001425 * (cfg.discount / 10));
      minFee = qty < 1000 ? cfg.oddMinFee : cfg.boardMinFee;
      fee = Math.max(rawFee, minFee);
      const minLabel = qty < 1000 ? `零股低消 ${minFee} 元` : `低消 ${minFee} 元`;
      const appliedMinNote = rawFee < minFee ? `，套用${minLabel}` : `（${minLabel}）`;
      feeFormulaText = `法定 0.1425% × ${cfg.discount}折 ＝ ${rawFee} 元${appliedMinNote}`;
    } else {
      feeFormulaText = `法定 0.1425% × ${cfg.discount}折（${qty > 0 && qty < 1000 ? `零股低消 ${cfg.oddMinFee} 元` : `低消 ${cfg.boardMinFee} 元`}）`;
    }
    if (side === 'sell') {
      taxRate = (p.taxRateOverride !== undefined && p.taxRateOverride !== null && p.taxRateOverride !== '')
        ? Math.max(0, toNum(p.taxRateOverride) || 0)
        : getDefaultTaxRate(p.code, tradeType, p.market);
      tax = Math.floor(turnover * (taxRate / 100));
      taxFormulaText = `成交金額 ${formatNum(Math.round(turnover), 0)} × ${taxRate}% ＝ ${formatNum(tax, 0)} 元（無條件捨去）`;
    }
  }

  return {
    fee,
    rawFee,
    minFee,
    tax,
    taxRate,
    secFee,
    tafFee,
    total: isUS ? roundTo(fee + tax, 2) : (fee + tax),
    turnover,
    notional,
    feeFormulaText,
    taxFormulaText,
  };
}

function computeHoldingCapitalOutlayInCcy(h, accountCurrency, usdTwd) {
  if (!h) return 0;
  const ccy = normalizeCurrency(accountCurrency);
  const isUS = isUSMarket(h.市場);
  const storedFx = toNum(h.成交匯率);
  const fxRate = (ccy === 'TWD' && isUS && storedFx !== null && storedFx > 0) ? storedFx : (toNum(usdTwd) || 32.0);
  const relFx = ccy === 'USD'
    ? (isUS ? 1 : (fxRate > 0 ? 1 / fxRate : 1))
    : (isUS ? fxRate : 1);
  const shares = Math.abs(toNum(h.股數) || 0);
  const cost = toNum(h.成本均價) || 0;
  const tradeType = String(h.交易類型 || '現股').trim();

  if (tradeType === '期貨' || tradeType === '選擇權') {
    return (toNum(h.占用保證金) || 0) * relFx;
  }

  const costBasis = shares * cost * relFx;
  if (tradeType === '融資') {
    const ratio = toNum(h['融資成數%']) !== null ? toNum(h['融資成數%']) : 60;
    return costBasis * (1 - ratio / 100);
  }
  if (tradeType === '融券') {
    const ratio = toNum(h['融券成數%']) !== null ? toNum(h['融券成數%']) : 90;
    return costBasis * (ratio / 100);
  }
  return costBasis;
}

function computeHoldingCapitalOutlayTwd(h, usdTwd) {
  return computeHoldingCapitalOutlayInCcy(h, 'TWD', usdTwd);
}

function getHoldingDividendRaw(h) {
  if (!h) return 0;
  const raw = h.累計除權息金額 !== undefined && h.累計除權息金額 !== '' ? h.累計除權息金額 : h.dividendTotal;
  return Math.max(0, roundTo(toNum(raw) || 0, 2));
}

function getHoldingDividendTwd(h, usdTwd) {
  const raw = getHoldingDividendRaw(h);
  if (raw <= 0) return 0;
  return isUSMarket(h && h.市場) ? Math.round(raw * (toNum(usdTwd) || 32.15)) : Math.round(raw);
}

function getUnrealizedViewPrefs() {
  return {
    includeDividend: Boolean(state.pnlIncludeDividend),
    includeFeeTax: state.pnlIncludeFeeTax !== false,
    discountMode: state.unrealizedFeeMode || 'broker',
    customDiscount: (() => {
      const raw = toNum(state.unrealizedCustomDiscount);
      return (raw !== null && raw >= 0 && raw <= 10) ? raw : 2.8;
    })(),
  };
}

function resolveUnrealizedFeeConfig(brokerName, prefs = null) {
  const mode = (prefs && prefs.discountMode) || state.unrealizedFeeMode || 'broker';
  const baseCfg = getBrokerFeeConfig(brokerName);
  if (mode === 'full10') {
    return { ...baseCfg, discount: 10 };
  }
  if (mode === 'custom') {
    const raw = toNum(prefs ? prefs.customDiscount : state.unrealizedCustomDiscount);
    const customDisc = (raw !== null && raw >= 0 && raw <= 10) ? raw : 2.8;
    return { ...baseCfg, discount: customDisc };
  }
  return baseCfg;
}

function getUnrealizedFeeModeLabel(prefs = null) {
  const mode = (prefs && prefs.discountMode) || state.unrealizedFeeMode || 'broker';
  if (mode === 'full10') return '10折對照';
  if (mode === 'custom') {
    const raw = toNum(prefs ? prefs.customDiscount : state.unrealizedCustomDiscount);
    const customDisc = (raw !== null && raw >= 0 && raw <= 10) ? raw : 2.8;
    return `自訂 ${customDisc}折`;
  }
  return '各券商折數';
}

function getUnrealizedModeCaption(prefs = null) {
  const p = prefs || getUnrealizedViewPrefs();
  const divLabel = p.includeDividend ? '含息' : '不含息';
  const feeLabel = p.includeFeeTax
    ? `含稅費（${getUnrealizedFeeModeLabel(p)}）`
    : '不含稅費（純價差）';
  return `目前口徑：${divLabel}・${feeLabel}`;
}

function syncUnrealizedFeeToolbarUI() {
  const includeDiv = Boolean(state.pnlIncludeDividend);
  const includeFeeTax = state.pnlIncludeFeeTax !== false;
  const mode = state.unrealizedFeeMode || 'broker';

  document.querySelectorAll('[data-pnl-include-dividend]').forEach((btn) => {
    const isBtnInc = btn.dataset.pnlIncludeDividend === '1';
    btn.classList.toggle('active', isBtnInc === includeDiv);
  });
  document.querySelectorAll('[data-pnl-include-fee-tax]').forEach((btn) => {
    const isBtnFee = btn.dataset.pnlIncludeFeeTax === '1';
    btn.classList.toggle('active', isBtnFee === includeFeeTax);
  });
  document.querySelectorAll('[data-unrealized-fee-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.unrealizedFeeMode === mode);
    if (btn.closest('#unrealized-discount-group')) {
      btn.disabled = !includeFeeTax;
    }
  });

  const discountGroup = document.getElementById('unrealized-discount-group');
  if (discountGroup) {
    discountGroup.classList.toggle('is-disabled', !includeFeeTax);
    discountGroup.setAttribute('aria-disabled', includeFeeTax ? 'false' : 'true');
  }

  const customWrap = document.getElementById('unrealized-custom-discount-wrap');
  const customInp = document.getElementById('input-unrealized-custom-discount');
  if (customWrap) customWrap.classList.toggle('hidden', !includeFeeTax || mode !== 'custom');
  if (customInp) {
    customInp.disabled = !includeFeeTax;
    if (document.activeElement !== customInp) {
      customInp.value = state.unrealizedCustomDiscount;
    }
  }
}

function setPnlIncludeDividend(val) {
  const next = Boolean(val);
  state.pnlIncludeDividend = next;
  localStorage.setItem(STORAGE_KEYS.PNL_INCLUDE_DIVIDEND, next ? '1' : '0');
  syncUnrealizedFeeToolbarUI();
  renderDashboardView();
  renderPortfolioView();
}

function setPnlIncludeFeeTax(val) {
  const next = Boolean(val);
  state.pnlIncludeFeeTax = next;
  localStorage.setItem(STORAGE_KEYS.PNL_INCLUDE_FEE_TAX, next ? '1' : '0');
  syncUnrealizedFeeToolbarUI();
  renderDashboardView();
  renderPortfolioView();
}

function setUnrealizedFeeMode(mode, customDiscount = undefined) {
  const validMode = (mode === 'full10' || mode === 'custom') ? mode : 'broker';
  state.unrealizedFeeMode = validMode;
  localStorage.setItem(STORAGE_KEYS.UNREALIZED_FEE_MODE, validMode);
  if (customDiscount !== undefined) {
    const parsed = toNum(customDiscount);
    const clamped = (parsed !== null && parsed >= 0 && parsed <= 10) ? parsed : 2.8;
    state.unrealizedCustomDiscount = clamped;
    localStorage.setItem(STORAGE_KEYS.UNREALIZED_CUSTOM_DISCOUNT, String(clamped));
  }
  syncUnrealizedFeeToolbarUI();
  renderDashboardView();
  renderPortfolioView();
}

/**
 * 統一計算單筆持倉在指定檢視口徑（含息/不含息 × 含稅費/不含稅費 × 折數模式）下的未實現損益與報酬率
 * - 相容台股現股/權證/融資/融券/期權、美國券商 USD 原幣、以及台幣交割複委託
 * - 絕不變動投資部位淨值、全資產淨值、現金餘額或對帳差異
 */
function calcDisplayUnrealized(h, viewPrefs = null, ctx = {}) {
  const p = viewPrefs ? {
    includeDividend: Boolean(viewPrefs.includeDividend),
    includeFeeTax: viewPrefs.includeFeeTax !== false,
    discountMode: viewPrefs.discountMode || 'broker',
    customDiscount: viewPrefs.customDiscount ?? 2.8,
  } : getUnrealizedViewPrefs();

  const usdTwd = toNum(ctx.usdTwd) || getUsdTwdRate();
  const isUS = isUSMarket(h && h.市場);
  const brokerCcy = getBrokerCurrency(h && h.券商);
  const isUsdBroker = brokerCcy === 'USD';
  const isSubBroker = !isUsdBroker && isUS;
  const fx = isUS ? usdTwd : 1;
  const shares = Math.abs(toNum(h && h.股數) || 0);
  const cost = toNum(h && h.成本均價) || 0;
  const price = toNum(h && h.現價) || cost;
  const tradeType = String((h && h.交易類型) || '現股').trim();
  const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
  const dir = String((h && h.方向) || '做多/買方').trim();
  const isShortDir = isDeriv && (dir.includes('空') || dir.includes('賣'));
  const mult = isDeriv ? (toNum(h && h.合約乘數) || 1) : 1;
  const occMargin = isDeriv ? (toNum(h && h.占用保證金) || 0) : 0;
  const marginRatio = toNum(h && h['融資成數%']) !== null ? toNum(h['融資成數%']) : 60;
  const shortRatio = toNum(h && h['融券成數%']) !== null ? toNum(h['融券成數%']) : 90;

  const costBasis = shares * cost * mult;
  const buyFeeNative = getHoldingBuyFeeInCcy(h, brokerCcy);
  const buyFeeTwd = isUsdBroker ? Math.round(buyFeeNative * usdTwd) : buyFeeNative;
  const buyFeeInHoldingCcy = isUS
    ? (isUsdBroker ? buyFeeNative : (fx > 0 ? buyFeeNative / fx : 0))
    : (isUsdBroker ? buyFeeNative * usdTwd : buyFeeNative);
  const totalCostWithFee = costBasis + buyFeeInHoldingCcy;
  const marketValue = shares * price * mult;
  const marketValueTwd = marketValue * fx;
  const marginDebtTwd = tradeType === '融資' ? costBasis * fx * (marginRatio / 100) : 0;

  // 預估賣出成本（台股依檢視折數模式；美股依券商美股模板＋SEC/TAF，不受台股折數切換影響）
  const usBrokerCfg = isUS ? getBrokerFeeConfig(h && h.券商) : null;
  const exitFeeCfg = isUS ? usBrokerCfg : resolveUnrealizedFeeConfig(h && h.券商, p);
  const exitCalc = calcFeesAndTax({
    side: 'sell',
    market: h && h.市場,
    code: h && h.代號,
    tradeType,
    shares,
    price,
    multiplier: mult,
    brokerConfig: exitFeeCfg,
  });
  const estSellFeeUsd = isUS ? exitCalc.fee : 0;
  const estSellTaxUsd = isUS ? exitCalc.tax : 0;
  const estSellSecUsd = isUS ? (exitCalc.secFee || 0) : 0;
  const estSellTafUsd = isUS ? (exitCalc.tafFee || 0) : 0;
  const estSellFeeTwd = isUS ? Math.round(estSellFeeUsd * fx) : exitCalc.fee;
  const estSellTaxTwd = isUS ? Math.round(estSellTaxUsd * fx) : exitCalc.tax;
  const estExitDiscount = exitFeeCfg.discount;

  const ownCostNative = getHoldingOwnCostInCcy(h, brokerCcy, usdTwd);
  const ownCostTwd = isUsdBroker ? ownCostNative * usdTwd : ownCostNative;
  const dividendRaw = getHoldingDividendRaw(h);
  const dividendTwd = getHoldingDividendTwd(h, usdTwd);

  // 計算「純買進成交成本 (rawCost)」與「含費自有成本 (ownCostWithFee)」
  let rawCostTwd = 0;
  let ownCostWithFeeTwd = ownCostTwd;
  let rawCostUsd = 0;
  let ownCostWithFeeUsd = 0;
  let grossDerivPnl = 0;
  let grossShortPnl = 0;
  let effectiveAvgCost = cost;
  let pricePnlWithFeeTwd = 0;
  let pricePnlNoFeeTwd = 0;
  let pricePnlWithFeeUsd = 0;
  let pricePnlNoFeeUsd = 0;

  if (isDeriv) {
    grossDerivPnl = (isShortDir ? (cost - price) : (price - cost)) * shares * mult;
    rawCostTwd = occMargin > 0 ? Math.round(occMargin * fx) : Math.round(costBasis * fx);
    ownCostWithFeeTwd = Math.round(rawCostTwd + buyFeeTwd);
    pricePnlWithFeeTwd = Math.round(grossDerivPnl * fx - buyFeeTwd - estSellFeeTwd - estSellTaxTwd);
    pricePnlNoFeeTwd = Math.round(grossDerivPnl * fx);
    if (isUS) {
      rawCostUsd = occMargin > 0 ? occMargin : costBasis;
      ownCostWithFeeUsd = roundTo(rawCostUsd + buyFeeInHoldingCcy, 2);
      pricePnlWithFeeUsd = roundTo(grossDerivPnl - buyFeeInHoldingCcy - estSellFeeUsd - estSellTaxUsd, 2);
      pricePnlNoFeeUsd = roundTo(grossDerivPnl, 2);
    }
  } else if (tradeType === '融券') {
    grossShortPnl = costBasis - marketValue;
    ownCostWithFeeTwd = ownCostTwd > 0 ? ownCostTwd : Math.round(costBasis * fx * (shortRatio / 100) + buyFeeTwd);
    rawCostTwd = Math.max(0, Math.round(ownCostWithFeeTwd - buyFeeTwd));
    pricePnlWithFeeTwd = Math.round(grossShortPnl * fx - buyFeeTwd - estSellFeeTwd - estSellTaxTwd);
    pricePnlNoFeeTwd = Math.round(grossShortPnl * fx);
    if (isUS) {
      ownCostWithFeeUsd = isUsdBroker ? ownCostNative : (fx > 0 ? ownCostWithFeeTwd / fx : 0);
      rawCostUsd = Math.max(0, roundTo(ownCostWithFeeUsd - buyFeeInHoldingCcy, 2));
      pricePnlWithFeeUsd = roundTo(grossShortPnl - buyFeeInHoldingCcy - estSellFeeUsd - estSellTaxUsd, 2);
      pricePnlNoFeeUsd = roundTo(grossShortPnl, 2);
    }
  } else if (tradeType === '融資') {
    effectiveAvgCost = (shares * mult) > 0 ? (totalCostWithFee / (shares * mult)) : cost;
    ownCostWithFeeTwd = ownCostTwd;
    rawCostTwd = Math.max(0, Math.round(ownCostTwd - buyFeeTwd));
    pricePnlWithFeeTwd = Math.round(marketValueTwd - marginDebtTwd - estSellFeeTwd - estSellTaxTwd - ownCostTwd);
    pricePnlNoFeeTwd = Math.round(marketValueTwd - marginDebtTwd - rawCostTwd);
    if (isUS) {
      ownCostWithFeeUsd = isUsdBroker ? ownCostNative : (fx > 0 ? ownCostTwd / fx : 0);
      rawCostUsd = Math.max(0, roundTo(ownCostWithFeeUsd - buyFeeInHoldingCcy, 2));
      const marginDebtUsd = costBasis * (marginRatio / 100);
      pricePnlWithFeeUsd = roundTo(marketValue - marginDebtUsd - estSellFeeUsd - estSellTaxUsd - ownCostWithFeeUsd, 2);
      pricePnlNoFeeUsd = roundTo(marketValue - marginDebtUsd - rawCostUsd, 2);
    }
  } else {
    // 現股 / 權證 / 美股 / 台幣複委託
    effectiveAvgCost = (shares * mult) > 0 ? (totalCostWithFee / (shares * mult)) : cost;
    ownCostWithFeeTwd = ownCostTwd;
    rawCostTwd = Math.max(0, Math.round(ownCostTwd - buyFeeTwd));
    pricePnlWithFeeTwd = Math.round(marketValueTwd - estSellFeeTwd - estSellTaxTwd - ownCostTwd);
    pricePnlNoFeeTwd = Math.round(marketValueTwd - rawCostTwd);
    if (isUS) {
      ownCostWithFeeUsd = isUsdBroker ? ownCostNative : (fx > 0 ? ownCostTwd / fx : 0);
      rawCostUsd = Math.max(0, roundTo(ownCostWithFeeUsd - buyFeeInHoldingCcy, 2));
      pricePnlWithFeeUsd = roundTo(marketValue - estSellFeeUsd - estSellTaxUsd - ownCostWithFeeUsd, 2);
      pricePnlNoFeeUsd = roundTo(marketValue - rawCostUsd, 2);
    }
  }

  // 永遠保留「含稅費＋含息」參考值（供「不含息」狀態下的除權息副列顯示）
  const pnlWithDivTwd = (p.includeFeeTax ? pricePnlWithFeeTwd : pricePnlNoFeeTwd) + dividendTwd;
  const pnlWithDivUsd = isUS ? roundTo((p.includeFeeTax ? pricePnlWithFeeUsd : pricePnlNoFeeUsd) + dividendRaw, 2) : 0;

  // 套用使用者選擇的「含稅費/不含稅費」與「含息/不含息」
  const pricePnlTwd = p.includeFeeTax ? pricePnlWithFeeTwd : pricePnlNoFeeTwd;
  const pricePnlUsd = p.includeFeeTax ? pricePnlWithFeeUsd : pricePnlNoFeeUsd;
  const displayPnlTwd = pricePnlTwd + (p.includeDividend ? dividendTwd : 0);
  const displayPnlUsd = isUS ? roundTo(pricePnlUsd + (p.includeDividend ? dividendRaw : 0), 2) : 0;

  const costBaseTwd = p.includeFeeTax ? ownCostWithFeeTwd : rawCostTwd;
  const costBaseUsd = isUS ? (p.includeFeeTax ? ownCostWithFeeUsd : rawCostUsd) : 0;
  const displayPnlPct = costBaseTwd > 0 ? roundTo((displayPnlTwd / costBaseTwd) * 100, 2) : 0;
  const pnlWithDivPct = costBaseTwd > 0 ? roundTo((pnlWithDivTwd / costBaseTwd) * 100, 2) : 0;

  return {
    isUS,
    isSubBroker,
    brokerCcy,
    isUsdBroker,
    isDeriv,
    dir,
    isShortDir,
    mult,
    occMargin,
    marginRatio,
    shortRatio,
    fx,
    shares,
    cost,
    price,
    costBasis,
    buyFeeNative,
    buyFeeTwd,
    buyFeeInHoldingCcy,
    effectiveAvgCost,
    displayAvgCost: p.includeFeeTax ? effectiveAvgCost : cost,
    marketValue,
    marketValueTwd,
    marginDebtTwd,
    grossDerivPnl,
    grossShortPnl,
    estSellFeeUsd,
    estSellTaxUsd,
    estSellSecUsd,
    estSellTafUsd,
    estSellFeeTwd,
    estSellTaxTwd,
    estExitTaxRate: exitCalc.taxRate,
    estExitDiscount,
    ownCostNative,
    ownCostTwd: ownCostWithFeeTwd,
    rawCostTwd,
    ownCostWithFeeTwd,
    rawCostUsd,
    ownCostWithFeeUsd,
    costBaseTwd,
    costBaseUsd,
    dividendRaw,
    dividendTwd,
    pricePnlTwd,
    pricePnlUsd,
    displayPnlTwd,
    displayPnlUsd,
    displayPnlPct,
    pnlWithDivTwd,
    pnlWithDivUsd,
    pnlWithDivPct,
    includeDividend: p.includeDividend,
    includeFeeTax: p.includeFeeTax,
  };
}

/**
 * 取得單筆持股既有的「買進手續費 (TWD)」（沿用 1_持股明細 既有 買進手續費 欄）
 */
function getHoldingBuyFeeInCcy(h, accountCurrency) {
  if (!h) return 0;
  const raw = h.買進手續費 !== undefined && h.買進手續費 !== '' ? h.買進手續費 : h.buyFee;
  return Math.max(0, roundByCurrency(toNum(raw) || 0, accountCurrency));
}

function getHoldingBuyFeeTwd(h) {
  return getHoldingBuyFeeInCcy(h, 'TWD');
}

function getHoldingOwnCostInCcy(h, accountCurrency, usdTwd) {
  if (!h) return 0;
  const ccy = normalizeCurrency(accountCurrency);
  const tol = getCurrencyTolerance(ccy);
  const buyFee = getHoldingBuyFeeInCcy(h, ccy);
  const baseOutlay = roundByCurrency(computeHoldingCapitalOutlayInCcy(h, ccy, usdTwd), ccy);
  const storedOwnCost = toNum(h.實付總成本);
  if (storedOwnCost !== null && storedOwnCost >= 0) {
    const roundedStored = roundByCurrency(storedOwnCost, ccy);
    if (buyFee > 0 && Math.abs(roundedStored - baseOutlay) <= tol) {
      return roundByCurrency(baseOutlay + buyFee, ccy);
    }
    return roundedStored;
  }
  return roundByCurrency(baseOutlay + buyFee, ccy);
}

function getHoldingOwnCostTwd(h, usdTwd) {
  return getHoldingOwnCostInCcy(h, 'TWD', usdTwd);
}

function resolveTxCashAndOwnCost(tx, accountCurrencyOrUsdTwd, maybeUsdTwd) {
  const isThreeArg = typeof accountCurrencyOrUsdTwd === 'string';
  const accCcy = isThreeArg ? normalizeCurrency(accountCurrencyOrUsdTwd) : 'TWD';
  const usdTwd = isThreeArg ? (toNum(maybeUsdTwd) || 32.0) : (toNum(accountCurrencyOrUsdTwd) || 32.0);
  const buySell = String(tx.買賣別 || '').trim();
  const txRealized = roundByCurrency(toNum(tx.已實現損益) || 0, accCcy);
  const storedCash = toNum(tx.現金異動金額);
  const storedOwnCost = toNum(tx.持倉自有成本異動);

  if (storedCash !== null) {
    const cashDelta = roundByCurrency(storedCash, accCcy);
    const ownCostDelta = storedOwnCost !== null
      ? roundByCurrency(storedOwnCost, accCcy)
      : roundByCurrency(txRealized - cashDelta, accCcy);
    return {
      cashDelta,
      ownCostDelta,
      txRealized,
      isLegacy: false,
    };
  }

  const shares = Math.abs(toNum(tx.股數) || 0);
  const price = toNum(tx.成交價) || 0;
  const fee = Math.max(0, roundByCurrency(toNum(tx.手續費與稅) || 0, accCcy));
  const isUS = isUSMarket(tx.市場);
  const relFx = accCcy === 'USD'
    ? (isUS ? 1 : (usdTwd > 0 ? 1 / usdTwd : 1))
    : (isUS ? usdTwd : 1);
  const tradeType = String(tx.交易類型 || '現股').trim();

  if (buySell === '對帳調整') {
    return { cashDelta: 0, ownCostDelta: 0, txRealized, isLegacy: false };
  }

  if (buySell === '買進') {
    const outlay = roundByCurrency(
      computeHoldingCapitalOutlayInCcy(
        { 市場: tx.市場, 股數: shares, 成本均價: price, 交易類型: tradeType, 占用保證金: 0 },
        accCcy,
        usdTwd
      ) + fee,
      accCcy
    );
    return { cashDelta: roundByCurrency(-outlay, accCcy), ownCostDelta: outlay, txRealized: 0, isLegacy: true };
  }

  let cashDelta = 0;
  if (tradeType === '現股' || tradeType === '權證') {
    cashDelta = roundByCurrency(shares * price * relFx - fee, accCcy);
  } else if (tradeType === '融資') {
    cashDelta = roundByCurrency(shares * price * relFx * 0.4 - fee, accCcy);
  } else {
    cashDelta = txRealized;
  }
  return { cashDelta, ownCostDelta: roundByCurrency(txRealized - cashDelta, accCcy), txRealized, isLegacy: true };
}

/**
 * 計算單一帳戶的現金流、質押、融資維持率與三色對帳狀態
 * 若後端 getDashboard 已回傳單一引擎計算之 brokerAccounts，直接採用後端結果以維持前後端絕對一致
 */
function computeBrokerFundSnapshot(fundRow, allHoldings, allCashflows, allPledges, usdTwd, serverAccountMap = null, allTransactions = null) {
  const broker = String(fundRow.券商 || '').trim();
  const accountType = String(fundRow.帳戶類型 || '證券戶').trim();
  const currency = normalizeCurrency(fundRow.幣別);
  const isUsdAccount = currency === 'USD';
  const accFx = isUsdAccount ? (toNum(usdTwd) || 32.0) : 1;
  const tol = getCurrencyTolerance(currency);
  const feeCfg = getBrokerFeeConfig(fundRow);

  const brokerHoldings = (allHoldings || []).filter((h) => String(h.券商 || '').trim() === broker);
  const brokerCashflows = (allCashflows || []).filter((c) => String(c.帳戶名稱 || '').trim() === broker);
  const brokerRawPledges = (allPledges || []).filter((p) => String(p.券商 || '').trim() === broker);
  const brokerTxs = (allTransactions || (state.dashboard && state.dashboard.transactions) || []).filter(
    (t) => String(t.券商 || '').trim() === broker
  );

  let cashflowIn = 0;
  let cashflowOut = 0;
  let principalTransferIn = 0;
  let principalTransferOut = 0;
  brokerCashflows.forEach((cf) => {
    const amt = Math.abs(toNum(cf.金額) || 0);
    const kind = String(cf.收支別 || '支出').trim();
    const cat = String(cf.類別圖示 || '').trim();
    if (kind === '收入') {
      cashflowIn += amt;
      if (cat.includes('轉入本金')) principalTransferIn += amt;
    } else {
      cashflowOut += amt;
      if (cat.includes('轉出本金')) principalTransferOut += amt;
    }
  });
  cashflowIn = roundByCurrency(cashflowIn, currency);
  cashflowOut = roundByCurrency(cashflowOut, currency);
  principalTransferIn = roundByCurrency(principalTransferIn, currency);
  principalTransferOut = roundByCurrency(principalTransferOut, currency);
  const cashflowDelta = roundByCurrency(cashflowIn - cashflowOut, currency);

  const initialPrincipal = roundByCurrency(getFundFieldNum(fundRow, '初始本金', ['總本金含貸款', '投入總本金']) ?? 0, currency);
  const rawLoan = toNum(fundRow.貸款金額) || 0;
  const loanRate = toNum(fundRow['貸款利率%']) || 0;
  const initialRealizedPnL = roundByCurrency(getFundFieldNum(fundRow, '初始已實現累積金額', ['累計已實現損益']) ?? 0, currency);
  const rawInitCash = toNum(fundRow.初始帳戶剩餘現金);
  const initialCash = rawInitCash !== null ? roundByCurrency(rawInitCash, currency) : null;
  const isSkipped = isTruthyFlag(fundRow.略過狀態);
  const rawSkippedDiff = toNum(fundRow.已略過差異金額);
  const skippedDiff = rawSkippedDiff !== null ? roundByCurrency(rawSkippedDiff, currency) : null;
  const warnRatio = toNum(fundRow['維持率警示水位%']) ?? state.defaultWarnRatio ?? 150;

  const isLiabilityAccount = accountType === '貸款/負債';
  const isBankAccount = accountType === '銀行活存/外幣';
  const isInvestmentAccount = !isLiabilityAccount && !isBankAccount;
  const effectiveLoanNative = roundByCurrency(isLiabilityAccount ? (rawLoan > 0 ? rawLoan : initialPrincipal) : rawLoan, currency);
  const effectiveLoanTwd = Math.round(effectiveLoanNative * accFx);

  let marginDebtNative = 0;
  let marginOwnNative = 0;
  let marginMarketValNative = 0;
  let shortDepositNative = 0;
  let occupiedMarginNative = 0;
  let marginMonthlyInterestTwd = 0;
  let pledgedHoldingsMarketValNative = 0;
  let totalHoldingsOwnCostNative = 0;
  let holdingsEquityNative = 0;

  const holdingById = {};
  const holdingByCode = {};

  brokerHoldings.forEach((h) => {
    const isUS = isUSMarket(h.市場);
    const relFx = isUsdAccount
      ? (isUS ? 1 : (usdTwd > 0 ? 1 / usdTwd : 1))
      : (isUS ? usdTwd : 1);
    const shares = Math.abs(toNum(h.股數) || 0);
    const cost = toNum(h.成本均價) || 0;
    const price = toNum(h.現價) || cost;
    const tradeType = String(h.交易類型 || '現股').trim();

    if (h.ID) holdingById[h.ID] = { h, price, fx: relFx, shares };
    if (h.代號) holdingByCode[String(h.代號).trim().toUpperCase()] = { h, price, fx: relFx, shares };

    totalHoldingsOwnCostNative += getHoldingOwnCostInCcy(h, currency, usdTwd);

    if (tradeType === '期貨' || tradeType === '選擇權') {
      const dir = String(h.方向 || '做多/買方').trim();
      const isShortDir = dir.includes('空') || dir.includes('賣');
      const mult = toNum(h.合約乘數) || 1;
      const occM = (toNum(h.占用保證金) || 0) * relFx;
      const derivPnl = (isShortDir ? (cost - price) : (price - cost)) * shares * mult * relFx;
      occupiedMarginNative += occM;
      holdingsEquityNative += occM + derivPnl;
      return;
    }

    const marginRatio = toNum(h['融資成數%']) !== null ? toNum(h['融資成數%']) : 60;
    const shortRatio = toNum(h['融券成數%']) !== null ? toNum(h['融券成數%']) : 90;
    const marginRate = toNum(h['融資利率%']) || 0;
    const costBasisNative = shares * cost * relFx;
    const marketValNative = shares * price * relFx;

    if (tradeType === '融資') {
      const debt = costBasisNative * (marginRatio / 100);
      marginDebtNative += debt;
      marginOwnNative += (costBasisNative - debt);
      marginMarketValNative += marketValNative;
      holdingsEquityNative += marketValNative;
      if (debt > 0 && marginRate > 0) {
        marginMonthlyInterestTwd += ((debt * accFx) * (marginRate / 100)) / 12;
      }
    } else if (tradeType === '融券') {
      const sDep = costBasisNative * (shortRatio / 100);
      shortDepositNative += sDep;
      holdingsEquityNative += sDep + (costBasisNative - marketValNative);
    } else {
      holdingsEquityNative += marketValNative;
      if (tradeType === '現股' && isTruthyFlag(h.是否質押)) {
        const pShares = Math.min(shares, Math.max(0, toNum(h.質押股數) || 0));
        pledgedHoldingsMarketValNative += pShares * price * relFx;
      }
    }
  });
  totalHoldingsOwnCostNative = roundByCurrency(totalHoldingsOwnCostNative, currency);

  // 統計該券商多筆質押借款與單筆維持率（原幣）
  let pledgeLoanTotalNative = 0;
  let pledgedCashInNative = 0;
  let pledgeMonthlyInterestTwd = 0;
  let allocatedCollateralValTotalNative = 0;

  const enrichedPledges = brokerRawPledges.map((pl) => {
    const loanAmt = Math.abs(toNum(pl.質押借款金額) || 0);
    const rate = toNum(pl['質押利率%']) || 0;
    const rawIn = pl.資金入交割戶;
    const intoCash = (rawIn === '' || rawIn === undefined || rawIn === null) ? true : isTruthyFlag(rawIn);
    const collaterals = safeJsonParse(pl.擔保品明細JSON, []);

    let collateralValNative = 0;
    const resolvedItems = (Array.isArray(collaterals) ? collaterals : []).map((c) => {
      const info = holdingById[c.holdingId] || holdingByCode[String(c.code || '').trim().toUpperCase()] || null;
      const sh = Math.abs(toNum(c.shares) || 0);
      const val = info ? sh * info.price * info.fx : 0;
      collateralValNative += val;
      return {
        holdingId: c.holdingId || (info && info.h.ID) || '',
        code: c.code || (info && info.h.代號) || '',
        name: c.name || (info && info.h.名稱) || '',
        shares: sh,
        marketValTwd: val * accFx,
      };
    });

    const maintenanceRatio = loanAmt > 0 ? (collateralValNative / loanAmt) * 100 : null;
    const monthlyInterest = loanAmt > 0 && rate > 0 ? ((loanAmt * accFx) * (rate / 100)) / 12 : 0;

    pledgeLoanTotalNative += loanAmt;
    if (intoCash) pledgedCashInNative += loanAmt;
    pledgeMonthlyInterestTwd += monthlyInterest;
    allocatedCollateralValTotalNative += collateralValNative;

    return {
      ...pl,
      _loanAmt: loanAmt,
      _rate: rate,
      _intoCash: intoCash,
      _items: resolvedItems,
      _collateralValTwd: collateralValNative * accFx,
      _maintenanceRatio: maintenanceRatio,
      _isDanger: maintenanceRatio !== null && maintenanceRatio < warnRatio,
      _monthlyInterest: monthlyInterest,
    };
  });
  pledgeLoanTotalNative = roundByCurrency(pledgeLoanTotalNative, currency);
  pledgedCashInNative = roundByCurrency(pledgedCashInNative, currency);

  const effectivePledgeCollateralNative = pledgedHoldingsMarketValNative > 0
    ? pledgedHoldingsMarketValNative
    : allocatedCollateralValTotalNative;
  const brokerPledgeRatio = pledgeLoanTotalNative > 0 ? (effectivePledgeCollateralNative / pledgeLoanTotalNative) * 100 : null;
  const brokerMarginRatio = marginDebtNative > 0 ? (marginMarketValNative / marginDebtNative) * 100 : null;

  const loanMonthlyInterestTwd = effectiveLoanTwd > 0 && loanRate > 0
    ? (effectiveLoanTwd * (loanRate / 100)) / 12
    : 0;

  let txBuyOutflowNative = 0;
  let txSellInflowNative = 0;
  let txAdjustCashNative = 0;
  let txCashDeltaTotalNative = 0;
  let txRealizedPnLTotalNative = 0;
  let legacyTxCount = 0;

  brokerTxs.forEach((tx) => {
    const buySell = String(tx.買賣別 || '').trim();
    const resolved = resolveTxCashAndOwnCost(tx, currency, usdTwd);
    if (resolved.isLegacy) legacyTxCount++;
    txCashDeltaTotalNative += resolved.cashDelta;
    txRealizedPnLTotalNative += resolved.txRealized;
    if (buySell === '買進') txBuyOutflowNative += resolved.cashDelta;
    else if (buySell === '賣出' || buySell === '平倉/回補') txSellInflowNative += resolved.cashDelta;
    else if (buySell === '對帳調整') txAdjustCashNative += resolved.cashDelta;
  });
  txBuyOutflowNative = roundByCurrency(txBuyOutflowNative, currency);
  txSellInflowNative = roundByCurrency(txSellInflowNative, currency);
  txAdjustCashNative = roundByCurrency(txAdjustCashNative, currency);
  txCashDeltaTotalNative = roundByCurrency(txCashDeltaTotalNative, currency);
  txRealizedPnLTotalNative = roundByCurrency(txRealizedPnLTotalNative, currency);

  const localNetPrincipalNative = roundByCurrency(initialPrincipal + principalTransferIn - principalTransferOut, currency);
  const localRealizedNative = roundByCurrency(initialRealizedPnL + txRealizedPnLTotalNative, currency);
  const localCurCashNative = (!isLiabilityAccount && initialCash !== null)
    ? roundByCurrency(initialCash + txCashDeltaTotalNative + cashflowDelta + pledgedCashInNative, currency)
    : null;
  const localSysCashNative = isLiabilityAccount
    ? roundByCurrency(cashflowDelta, currency)
    : roundByCurrency(initialPrincipal + initialRealizedPnL + txRealizedPnLTotalNative - totalHoldingsOwnCostNative + cashflowDelta + pledgedCashInNative, currency);

  const rawDiff = (!isLiabilityAccount && localCurCashNative !== null)
    ? roundByCurrency(localCurCashNative - localSysCashNative, currency)
    : null;
  const localDiff = rawDiff !== null ? (Math.abs(rawDiff) <= tol ? 0 : rawDiff) : null;

  let localStatus = 'none';
  if (!isLiabilityAccount) {
    if (localDiff === 0) {
      localStatus = 'green';
    } else if (isSkipped && initialCash === null) {
      localStatus = 'blue';
    } else if (isSkipped && localDiff !== null && skippedDiff !== null && Math.abs(skippedDiff - localDiff) <= tol) {
      localStatus = 'blue';
    } else if (!isSkipped && initialCash === null) {
      localStatus = 'unset';
    } else {
      localStatus = 'red';
    }
  }

  // 優先採用 Code.gs 單一對帳引擎計算之欄位（非展示模式）
  const srv = (!isDemoMode() && serverAccountMap && serverAccountMap[broker]) ? serverAccountMap[broker] : null;
  const finalNetPrincipalNative = srv
    ? (toNum(srv.nativeNetPrincipal) ?? toNum(srv.netPrincipalTwd) ?? localNetPrincipalNative)
    : localNetPrincipalNative;
  const finalRealizedNative = srv
    ? (toNum(srv.nativeRealizedPnL) ?? toNum(srv.currentRealizedPnLTwd) ?? localRealizedNative)
    : localRealizedNative;
  const finalCurCashNative = srv
    ? (srv.nativeCurrentCash !== undefined ? srv.nativeCurrentCash : (srv.currentAccountCashTwd !== undefined ? srv.currentAccountCashTwd : localCurCashNative))
    : localCurCashNative;
  const finalSysCashNative = srv
    ? (toNum(srv.nativeSystemCash) ?? toNum(srv.systemCashTwd) ?? localSysCashNative)
    : localSysCashNative;
  const finalDiff = srv ? (srv.reconcileDiff !== undefined ? srv.reconcileDiff : localDiff) : localDiff;
  const finalStatus = srv && srv.reconcileStatus ? srv.reconcileStatus : localStatus;
  const finalDetail = (srv && srv.reconcileDetail) || {
    currency,
    initialPrincipal,
    initialRealizedPnL,
    initialCash,
    netPrincipalTwd: finalNetPrincipalNative,
    principalTransferIn,
    principalTransferOut,
    txBuyOutflowTwd: txBuyOutflowNative,
    txSellInflowTwd: txSellInflowNative,
    txAdjustCashTwd: txAdjustCashNative,
    txCashDeltaTotalTwd: txCashDeltaTotalNative,
    txRealizedPnLTotalTwd: txRealizedPnLTotalNative,
    currentRealizedPnLTwd: finalRealizedNative,
    cashflowDelta,
    pledgedCashInTwd: pledgedCashInNative,
    totalHoldingsOwnCostTwd: totalHoldingsOwnCostNative,
    currentAccountCashTwd: finalCurCashNative,
    systemCashTwd: finalSysCashNative,
    reconcileDiff: finalDiff,
    legacyTxCount,
  };

  const finalNetPrincipalTwd = srv && srv.netPrincipalTwd !== undefined ? toNum(srv.netPrincipalTwd) : Math.round(finalNetPrincipalNative * accFx);
  const finalRealizedTwd = srv && srv.currentRealizedPnLTwd !== undefined ? toNum(srv.currentRealizedPnLTwd) : Math.round(finalRealizedNative * accFx);
  const finalCurCashTwd = finalCurCashNative !== null ? Math.round(finalCurCashNative * accFx) : null;
  const finalSysCashTwd = srv && srv.systemCashTwd !== undefined ? toNum(srv.systemCashTwd) : Math.round(finalSysCashNative * accFx);
  const marginDebtTwd = marginDebtNative * accFx;
  const marginMarketValTwd = marginMarketValNative * accFx;
  const marginOwnTwd = marginOwnNative * accFx;
  const pledgedHoldingsMarketValTwd = pledgedHoldingsMarketValNative * accFx;
  const pledgeLoanTotalTwd = pledgeLoanTotalNative * accFx;
  const pledgedCashInTwd = pledgedCashInNative * accFx;
  const totalHoldingsOwnCostTwd = totalHoldingsOwnCostNative * accFx;
  const nativeAccountNav = roundByCurrency(holdingsEquityNative + finalSysCashNative - marginDebtNative - pledgeLoanTotalNative, currency);

  return {
    broker,
    accountType,
    currency,
    usFlatFee: feeCfg.usFlatFee,
    usFeeMode: feeCfg.usFeeMode,
    usFeeParams: feeCfg.usFeeParams,
    enableTwSubBroker: feeCfg.enableTwSubBroker,
    isUsdAccount,
    isLiabilityAccount,
    isBankAccount,
    isInvestmentAccount,
    initialPrincipal: isLiabilityAccount ? 0 : initialPrincipal,
    initialRealizedPnL,
    // 原幣欄位
    nativeNetPrincipal: isLiabilityAccount ? 0 : finalNetPrincipalNative,
    nativeRealizedPnL: finalRealizedNative,
    nativeCurrentCash: finalCurCashNative,
    nativeSystemCash: finalSysCashNative,
    nativeCashflowDelta: cashflowDelta,
    nativeLoanAmount: effectiveLoanNative,
    nativeMarginDebt: roundByCurrency(marginDebtNative, currency),
    nativePledgeLoanTotal: pledgeLoanTotalNative,
    nativeHoldingsOwnCost: totalHoldingsOwnCostNative,
    nativeAccountNav,
    // 折合台幣欄位（相容總覽彙總與既有畫面）
    netPrincipalTwd: isLiabilityAccount ? 0 : finalNetPrincipalTwd,
    principal: isLiabilityAccount ? 0 : finalNetPrincipalTwd,
    loanAmount: effectiveLoanTwd,
    loanAmountNative: effectiveLoanNative,
    loanRate,
    realizedPnL: finalRealizedTwd,
    currentRealizedPnLTwd: finalRealizedTwd,
    initialCash,
    currentAccountCashTwd: finalCurCashTwd,
    systemCashTwd: finalSysCashTwd,
    availableCashTwd: finalSysCashTwd,
    isSkipped,
    skippedDiff,
    warnRatio,
    cashflowDelta,
    totalHoldingsOwnCostTwd,
    txCashDeltaTotalTwd: finalDetail.txCashDeltaTotalTwd || 0,
    txRealizedPnLTotalTwd: finalDetail.txRealizedPnLTotalTwd || 0,
    marginDebtTwd,
    marginMarketValTwd,
    marginOwnTwd,
    brokerMarginRatio,
    isMarginDanger: brokerMarginRatio !== null && brokerMarginRatio < warnRatio,
    pledgedHoldingsMarketValTwd,
    pledgeLoanTotalTwd,
    pledgedCashInTwd,
    brokerPledgeRatio,
    isPledgeDanger: brokerPledgeRatio !== null && brokerPledgeRatio < warnRatio,
    enrichedPledges,
    shortDepositTwd: shortDepositNative * accFx,
    occupiedMarginTwd: occupiedMarginNative * accFx,
    marginAndShortDepositTwd: (marginOwnNative + shortDepositNative + occupiedMarginNative) * accFx,
    reconcileDiff: finalDiff,
    reconcileStatus: finalStatus,
    legacyTxCount: finalDetail.legacyTxCount || 0,
    reconcileDetail: finalDetail,
    monthlyInterest: loanMonthlyInterestTwd + marginMonthlyInterestTwd + pledgeMonthlyInterestTwd,
  };
}

/**
 * 彙整全資產淨值、投資部位、現金存款與負債槓桿
 */
function computePortfolioMetrics(brokerFilter = 'ALL', marketFilter = 'ALL') {
  const usdTwd = getUsdTwdRate();
  const allHoldings = state.dashboard.holdings || [];
  const allFunds = state.dashboard.funds || [];
  const allCashflows = state.dashboard.cashflows || [];
  const allPledges = state.dashboard.pledges || [];
  const allTransactions = state.dashboard.transactions || [];

  const serverAccountMap = {};
  (state.dashboard.brokerAccounts || []).forEach((acc) => {
    if (acc && acc.broker) serverAccountMap[String(acc.broker).trim()] = acc;
  });

  const filteredFunds = sortAccounts(allFunds).filter(
    (f) => brokerFilter === 'ALL' || String(f.券商).trim() === brokerFilter
  );
  const brokerSnaps = filteredFunds.map((f) =>
    computeBrokerFundSnapshot(f, allHoldings, allCashflows, allPledges, usdTwd, serverAccountMap, allTransactions)
  );
  const warnByBroker = {};
  brokerSnaps.forEach((s) => { warnByBroker[s.broker] = s.warnRatio; });

  const holdingsByBroker = allHoldings.filter(
    (h) => brokerFilter === 'ALL' || String(h.券商).trim() === brokerFilter
  );

  let twMarketValTwd = 0;
  let twShortDepositTwd = 0;
  let twShortPnlTwd = 0;
  let twMarginDebtTwd = 0;
  let twDerivMarginTwd = 0;
  let twDerivPnlTwd = 0;
  let twUnrealizedPnlTwd = 0;

  let usMarketValUsd = 0;
  let usCostAllUsd = 0;
  let usDerivMarginUsd = 0;
  let usDerivPnlUsd = 0;
  let usUnrealizedPnlUsd = 0;

  let totalExposureTwd = 0;
  let totalUnrealizedPnlTwd = 0;
  let totalCostBaseAllTwd = 0;
  let twCostBaseTwd = 0;
  let usCostBaseTwd = 0;
  let usCostBaseUsd = 0;
  let totalDividendAllTwd = 0;
  let twDividendTwd = 0;
  let usDividendTwd = 0;
  let twUnrealizedNetPnlTwd = 0;
  let usUnrealizedNetPnlTwd = 0;

  const viewPrefs = getUnrealizedViewPrefs();

  const enrichedHoldings = holdingsByBroker
    .map((h) => {
      const c = calcDisplayUnrealized(h, viewPrefs, { usdTwd });
      const {
        isUS, isSubBroker, brokerCcy, isUsdBroker, isDeriv, dir, mult, occMargin,
        fx, shares, cost, price, costBasis, buyFeeNative, buyFeeTwd, effectiveAvgCost,
        displayAvgCost, marketValue, marketValueTwd, marginDebtTwd, grossDerivPnl,
        grossShortPnl, estSellFeeUsd, estSellTaxUsd, estSellSecUsd, estSellTafUsd,
        estSellFeeTwd, estSellTaxTwd, estExitTaxRate, estExitDiscount, ownCostTwd,
        rawCostTwd, costBaseTwd, costBaseUsd, dividendRaw, dividendTwd, displayPnlTwd,
        displayPnlUsd, displayPnlPct, pnlWithDivTwd, pnlWithDivUsd, pnlWithDivPct,
      } = c;
      const tradeType = String(h.交易類型 || '現股').trim();
      const maintRatio = tradeType === '融資' && marginDebtTwd > 0
        ? (marketValueTwd / marginDebtTwd) * 100
        : null;
      const warnRatio = warnByBroker[String(h.券商 || '').trim()] ?? state.defaultWarnRatio ?? 150;
      const isPledged = tradeType === '現股' && isTruthyFlag(h.是否質押);
      const pledgedShares = isPledged ? Math.min(shares, Math.max(0, toNum(h.質押股數) || 0)) : 0;

      const pnlTwd = displayPnlTwd;
      const pnl = isUS ? displayPnlUsd : (fx > 0 ? pnlTwd / fx : pnlTwd);
      const pnlPct = displayPnlPct;
      const totalCostWithFeeTwd = ownCostTwd;

      const matchMarket = marketFilter === 'ALL' || (marketFilter === 'US' ? isUS : !isUS);
      if (matchMarket) {
        totalExposureTwd += marketValueTwd;
        totalUnrealizedPnlTwd += pnlTwd;
        totalCostBaseAllTwd += costBaseTwd;
        totalDividendAllTwd += dividendTwd;
      }

      if (isUS) {
        usDividendTwd += dividendTwd;
        usUnrealizedNetPnlTwd += pnlTwd;
        usCostBaseTwd += costBaseTwd;
        usCostBaseUsd += costBaseUsd;
        if (isDeriv) {
          usDerivMarginUsd += occMargin;
          usDerivPnlUsd += grossDerivPnl;
        } else {
          usMarketValUsd += marketValue;
          usCostAllUsd += costBasis;
        }
        usUnrealizedPnlUsd += pnl;
      } else {
        twDividendTwd += dividendTwd;
        twUnrealizedNetPnlTwd += pnlTwd;
        twUnrealizedPnlTwd += pnlTwd;
        twCostBaseTwd += costBaseTwd;
        if (isDeriv) {
          twDerivMarginTwd += occMargin;
          twDerivPnlTwd += grossDerivPnl;
        } else if (tradeType === '融資') {
          twMarginDebtTwd += costBasis * (c.marginRatio / 100);
          twMarketValTwd += marketValue;
        } else if (tradeType === '融券') {
          twShortDepositTwd += costBasis * (c.shortRatio / 100);
          twShortPnlTwd += grossShortPnl;
        } else {
          twMarketValTwd += marketValue;
        }
      }

      return {
        ...h,
        _isUS: isUS,
        _isSubBroker: isSubBroker,
        _brokerCurrency: brokerCcy,
        _isUsdBroker: isUsdBroker,
        _isDeriv: isDeriv,
        _direction: dir,
        _mult: mult,
        _occMargin: occMargin,
        _fx: fx,
        _shares: shares,
        _cost: cost,
        _buyFeeNative: buyFeeNative,
        _buyFeeTwd: buyFeeTwd,
        _estSellFeeUsd: estSellFeeUsd,
        _estSellTaxUsd: estSellTaxUsd,
        _estSellSecUsd: estSellSecUsd,
        _estSellTafUsd: estSellTafUsd,
        _estSellFeeTwd: estSellFeeTwd,
        _estSellTaxTwd: estSellTaxTwd,
        _estExitTaxRate: estExitTaxRate,
        _estExitDiscount: estExitDiscount,
        _dividendRaw: dividendRaw,
        _dividendTwd: dividendTwd,
        _ownCostTwd: ownCostTwd,
        _rawCostTwd: rawCostTwd,
        _costBaseTwd: costBaseTwd,
        _costBaseUsd: costBaseUsd,
        _effectiveAvgCost: effectiveAvgCost,
        _displayAvgCost: displayAvgCost,
        _totalCostWithFeeTwd: totalCostWithFeeTwd,
        _includeDividend: c.includeDividend,
        _includeFeeTax: c.includeFeeTax,
        _price: price,
        _marketValue: marketValue,
        _marketValueTwd: marketValueTwd,
        _pnl: pnl,
        _pnlTwd: pnlTwd,
        _pnlPct: pnlPct,
        _pnlWithDivTwd: pnlWithDivTwd,
        _pnlWithDivUsd: pnlWithDivUsd,
        _pnlWithDivPct: pnlWithDivPct,
        _marginDebtTwd: marginDebtTwd,
        _maintRatio: maintRatio,
        _warnRatio: warnRatio,
        _isRatioDanger: maintRatio !== null && maintRatio < warnRatio,
        _isPledged: isPledged,
        _pledgedShares: pledgedShares,
      };
    })
    .filter((h) => marketFilter === 'ALL' || (marketFilter === 'US' ? h._isUS : !h._isUS));

  const totalPrincipalAssetAccounts = brokerSnaps.reduce((s, b) => s + b.principal, 0);
  const totalBrokerLoan = brokerSnaps.reduce((s, b) => s + b.loanAmount, 0);
  const totalRealizedPnL = brokerSnaps.reduce((s, b) => s + b.realizedPnL, 0);
  const totalAvailableCashTwd = brokerSnaps.reduce((s, b) => s + b.availableCashTwd, 0);
  const investAvailableCashTwd = brokerSnaps
    .filter((b) => b.isInvestmentAccount)
    .reduce((s, b) => s + b.availableCashTwd, 0);
  const usdInvestCashUsd = brokerSnaps
    .filter((b) => b.isInvestmentAccount && b.currency === 'USD')
    .reduce((s, b) => s + (b.nativeSystemCash || 0), 0);
  const usdMarginDebtUsd = brokerSnaps
    .filter((b) => b.isInvestmentAccount && b.currency === 'USD')
    .reduce((s, b) => s + (b.nativeMarginDebt || 0), 0);
  const usdPledgeLoanUsd = brokerSnaps
    .filter((b) => b.isInvestmentAccount && b.currency === 'USD')
    .reduce((s, b) => s + (b.nativePledgeLoanTotal || 0), 0);
  const usdBankCashUsd = brokerSnaps
    .filter((b) => b.isBankAccount && b.currency === 'USD')
    .reduce((s, b) => s + (b.nativeSystemCash || 0), 0);
  const usdLiabilityCashflowUsd = brokerSnaps
    .filter((b) => b.isLiabilityAccount && b.currency === 'USD')
    .reduce((s, b) => s + (b.nativeSystemCash || 0), 0);
  const usdBrokerLoanUsd = brokerSnaps
    .filter((b) => b.currency === 'USD')
    .reduce((s, b) => s + (b.nativeLoanAmount || 0), 0);
  const usPrincipalUsd = roundTo(
    brokerSnaps
      .filter((b) => b.currency === 'USD')
      .reduce((s, b) => s + (b.nativeNetPrincipal || 0), 0),
    2
  );
  const bankCashTwd = brokerSnaps
    .filter((b) => b.isBankAccount)
    .reduce((s, b) => s + b.availableCashTwd, 0);
  const liabilityCashflowTwd = brokerSnaps
    .filter((b) => b.isLiabilityAccount)
    .reduce((s, b) => s + b.availableCashTwd, 0);
  const totalMarginDebtAll = brokerSnaps.reduce((s, b) => s + b.marginDebtTwd, 0);
  const totalPledgeLoanAll = brokerSnaps.reduce((s, b) => s + b.pledgeLoanTotalTwd, 0);
  const totalMonthlyInterest = brokerSnaps.reduce((s, b) => s + b.monthlyInterest, 0);
  const hasUsdAccounts = brokerSnaps.some((b) => b.currency === 'USD');

  const usHoldingsEquityUsd = usMarketValUsd + usDerivMarginUsd + usDerivPnlUsd;
  const usHoldingsEquityTwd = usHoldingsEquityUsd * usdTwd;
  const usNetUsd = roundTo(usHoldingsEquityUsd + usdInvestCashUsd - usdMarginDebtUsd - usdPledgeLoanUsd, 2);
  const usNetTwd = usNetUsd * usdTwd;
  const usAccountCashUsd = roundTo(usdInvestCashUsd + usdBankCashUsd, 2);
  const usAccountDebtUsd = roundTo(usdMarginDebtUsd + usdPledgeLoanUsd + usdBrokerLoanUsd, 2);
  const usAccountNavUsd = roundTo(usNetUsd + usdBankCashUsd + usdLiabilityCashflowUsd - usdBrokerLoanUsd, 2);
  const usAccountNavTwd = Math.round(usAccountNavUsd * usdTwd);

  // 證券與期權持倉總市值/權益（不含現金與借款）
  const twHoldingsEquityTwd =
    twMarketValTwd + twShortDepositTwd + twShortPnlTwd + twDerivMarginTwd + twDerivPnlTwd;
  const investEquityTwd = twHoldingsEquityTwd + usHoldingsEquityTwd;

  // 投資部位淨值 = 證券與期權持倉總市值 + 證券/期貨戶可用現金 - 融資總額 - 質押借款總額
  const investNavTwd =
    investEquityTwd + investAvailableCashTwd - twMarginDebtTwd - (usdMarginDebtUsd * usdTwd) - totalPledgeLoanAll;

  // 全資產淨值 = 投資部位淨值 + 銀行活存與現金 - 一般貸款/負債
  const totalNetWorthTwd =
    investNavTwd + bankCashTwd + liabilityCashflowTwd - totalBrokerLoan;
  const combinedNavTwd = totalNetWorthTwd;

  const twInvestCashTwd = investAvailableCashTwd - (usdInvestCashUsd * usdTwd);
  const twBankCashTwd = bankCashTwd - (usdBankCashUsd * usdTwd);
  const twLiabilityCashflowTwd = liabilityCashflowTwd - (usdLiabilityCashflowUsd * usdTwd);
  const twPledgeLoanTwd = totalPledgeLoanAll - (usdPledgeLoanUsd * usdTwd);
  const twBrokerLoanTwd = totalBrokerLoan - (usdBrokerLoanUsd * usdTwd);
  const twPrincipalTwd = brokerSnaps
    .filter((b) => b.currency !== 'USD')
    .reduce((s, b) => s + (b.principal || 0), 0);
  const twAccountCashTwd = twInvestCashTwd + twBankCashTwd;
  const twAccountDebtTwd = twMarginDebtTwd + twPledgeLoanTwd + twBrokerLoanTwd;

  const twNetTwd = investNavTwd - usNetTwd;
  // 確保台股帳戶資產淨值 + 美股帳戶資產淨值(折合TWD) === 全資產淨值（含活存與一般貸款）
  const twAccountNavTwd = totalNetWorthTwd - usAccountNavTwd;
  const twUnrealizedPnlPct = twCostBaseTwd > 0
    ? roundTo((twUnrealizedNetPnlTwd / twCostBaseTwd) * 100, 2)
    : 0;
  const totalDebtAll = totalBrokerLoan + totalMarginDebtAll + totalPledgeLoanAll;

  const isSingleUsdBroker = brokerFilter !== 'ALL' && brokerSnaps.length === 1 && brokerSnaps[0].currency === 'USD';
  const displayUsdPrimary = marketFilter === 'US' || isSingleUsdBroker;

  let displayNavTwd = totalNetWorthTwd;
  let displayUnrealizedPnlTwd = totalUnrealizedPnlTwd;
  let displayUnrealizedCostBaseTwd = totalCostBaseAllTwd;
  let displayDividendTwd = totalDividendAllTwd;
  let leverageDenominatorTwd = investNavTwd;

  if (marketFilter === 'TW') {
    displayNavTwd = twNetTwd;
    displayUnrealizedPnlTwd = twUnrealizedNetPnlTwd;
    displayUnrealizedCostBaseTwd = twCostBaseTwd;
    displayDividendTwd = twDividendTwd;
    leverageDenominatorTwd = twNetTwd;
  } else if (marketFilter === 'US') {
    displayNavTwd = usNetTwd;
    displayUnrealizedPnlTwd = usUnrealizedNetPnlTwd;
    displayUnrealizedCostBaseTwd = usCostBaseTwd;
    displayDividendTwd = usDividendTwd;
    leverageDenominatorTwd = usNetTwd;
  }
  const displayUnrealizedPnlPct = displayUnrealizedCostBaseTwd > 0
    ? roundTo((displayUnrealizedPnlTwd / displayUnrealizedCostBaseTwd) * 100, 2)
    : 0;
  const displayUnrealizedWithDivTwd = viewPrefs.includeDividend
    ? displayUnrealizedPnlTwd
    : (displayUnrealizedPnlTwd + displayDividendTwd);
  const unrealizedFeeModeLabel = getUnrealizedFeeModeLabel(viewPrefs);
  const unrealizedModeCaption = getUnrealizedModeCaption(viewPrefs);

  // USD 主顯示數值（單選 USD 帳戶或切換 US 市場時使用）
  const displayUnrealizedPnlUsd = roundTo(usUnrealizedPnlUsd, 2);
  const displayUnrealizedPnlUsdPct = usCostBaseUsd > 0
    ? roundTo((displayUnrealizedPnlUsd / usCostBaseUsd) * 100, 2)
    : 0;
  const displayDividendUsd = roundTo(usdTwd > 0 ? displayDividendTwd / usdTwd : 0, 2);
  const displayUnrealizedWithDivUsd = viewPrefs.includeDividend
    ? displayUnrealizedPnlUsd
    : roundTo(displayUnrealizedPnlUsd + displayDividendUsd, 2);
  const displayInvestNavUsd = isSingleUsdBroker
    ? (brokerSnaps[0].nativeAccountNav || 0)
    : roundTo(usdTwd > 0 ? investNavTwd / usdTwd : 0, 2);
  const displayTotalNetWorthUsd = roundTo(usdTwd > 0 ? totalNetWorthTwd / usdTwd : 0, 2);
  const displayExposureUsd = roundTo(usdTwd > 0 ? totalExposureTwd / usdTwd : 0, 2);
  const displayInvestCashUsd = isSingleUsdBroker
    ? (brokerSnaps[0].nativeSystemCash || 0)
    : roundTo(usdTwd > 0 ? investAvailableCashTwd / usdTwd : 0, 2);
  const displayMarginDebtUsd = roundTo(usdTwd > 0 ? totalMarginDebtAll / usdTwd : 0, 2);
  const displayPledgeLoanUsd = roundTo(usdTwd > 0 ? totalPledgeLoanAll / usdTwd : 0, 2);
  const displayEquityUsd = isSingleUsdBroker
    ? roundTo(usdTwd > 0 ? investEquityTwd / usdTwd : 0, 2)
    : roundTo(usHoldingsEquityUsd, 2);

  // 槓桿倍數 = 總持倉曝險市值 ÷ 投資部位淨值
  const leverageRatio = leverageDenominatorTwd > 0 ? totalExposureTwd / leverageDenominatorTwd : 0;

  return {
    usdTwd,
    marketFilter,
    hasUsdAccounts,
    isSingleUsdBroker,
    displayUsdPrimary,
    usdInvestCashUsd,
    combinedNavTwd,
    totalNetWorthTwd,
    investNavTwd,
    investAvailableCashTwd,
    bankCashTwd,
    liabilityCashflowTwd,
    leverageDenominatorTwd,
    twNetTwd,
    twHoldingsEquityTwd,
    twInvestCashTwd,
    twBankCashTwd,
    twLiabilityCashflowTwd,
    twMarginDebtTwd,
    twPledgeLoanTwd,
    twBrokerLoanTwd,
    twAccountCashTwd,
    twAccountDebtTwd,
    twPrincipalTwd,
    twAccountNavTwd,
    twUnrealizedNetPnlTwd,
    twUnrealizedPnlPct,
    usNetUsd,
    usNetTwd,
    usHoldingsEquityUsd,
    usdBankCashUsd,
    usdLiabilityCashflowUsd,
    usdMarginDebtUsd,
    usdPledgeLoanUsd,
    usdBrokerLoanUsd,
    usAccountCashUsd,
    usAccountDebtUsd,
    usPrincipalUsd,
    usAccountNavUsd,
    usAccountNavTwd,
    usUnrealizedPnlUsd: displayUnrealizedPnlUsd,
    usUnrealizedPnlPct: displayUnrealizedPnlUsdPct,
    usCostAllUsd,
    displayNavTwd,
    displayUnrealizedPnlTwd,
    displayUnrealizedCostBaseTwd,
    displayUnrealizedPnlPct,
    displayDividendTwd,
    displayUnrealizedWithDivTwd,
    displayUnrealizedPnlUsd,
    displayUnrealizedPnlUsdPct,
    displayDividendUsd,
    displayUnrealizedWithDivUsd,
    displayInvestNavUsd,
    displayTotalNetWorthUsd,
    displayExposureUsd,
    displayInvestCashUsd,
    displayMarginDebtUsd,
    displayPledgeLoanUsd,
    displayEquityUsd,
    unrealizedFeeModeLabel,
    unrealizedModeCaption,
    unrealizedViewPrefs: viewPrefs,
    totalExposureTwd,
    investEquityTwd,
    totalPrincipalAssetAccounts,
    totalBrokerLoan,
    totalMarginDebtAll,
    totalPledgeLoanAll,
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
    rows,
    latestDate: latest ? latest._date : '',
    earliestDate: rows.length > 0 ? rows[0]._date : '',
  };
}

// ==================== 模組一：本地時區日期區間與自訂報酬查詢 ====================

function formatYyMmDd(ymd) {
  const norm = normalizeDateStr(ymd);
  if (!norm || !/^\d{4}-\d{2}-\d{2}$/.test(norm)) return '--.--.--';
  return `${norm.slice(2, 4)}.${norm.slice(5, 7)}.${norm.slice(8, 10)}`;
}

function formatRangeShort(startYmd, endYmd) {
  if (!startYmd || !endYmd) return '(--.--.----)';
  return `(${formatYyMmDd(startYmd)}-${formatYyMmDd(endYmd)})`;
}

function shiftLocalDateYmd(ymd, delta = {}) {
  const norm = normalizeDateStr(ymd) || formatDateToday();
  const parts = norm.split('-').map(Number);
  const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  if (delta.years) d.setFullYear(d.getFullYear() + delta.years);
  if (delta.months) d.setMonth(d.getMonth() + delta.months);
  if (delta.days) d.setDate(d.getDate() + delta.days);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function getPeriodDateRanges(navRows) {
  const rows = (navRows || [])
    .map((r) => ({ ...r, _date: normalizeDateStr(r.日期) }))
    .filter((r) => r._date && /^\d{4}-\d{2}-\d{2}$/.test(r._date))
    .sort((a, b) => (a._date < b._date ? -1 : a._date > b._date ? 1 : 0));

  const endDate = rows.length > 0 ? rows[rows.length - 1]._date : formatDateToday();
  const earliestDate = rows.length > 0 ? rows[0]._date : endDate;
  const year = endDate.slice(0, 4);
  const month = Number(endDate.slice(5, 7));
  const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;

  const rawMtdStart = `${year}-${pad2(month)}-01`;
  const rawQtdStart = `${year}-${pad2(qStartMonth)}-01`;
  const rawYtdStart = `${year}-01-01`;

  const alignStart = (rawStart) => (earliestDate && earliestDate > rawStart ? earliestDate : rawStart);

  const mtdStart = alignStart(rawMtdStart);
  const qtdStart = alignStart(rawQtdStart);
  const ytdStart = alignStart(rawYtdStart);

  return {
    earliestDate,
    endDate,
    mtd: { start: mtdStart, end: endDate, label: formatRangeShort(mtdStart, endDate) },
    qtd: { start: qtdStart, end: endDate, label: formatRangeShort(qtdStart, endDate) },
    ytd: { start: ytdStart, end: endDate, label: formatRangeShort(ytdStart, endDate) },
  };
}

function saveCustomReturnPrefs() {
  try {
    localStorage.setItem(STORAGE_KEYS.CUSTOM_RETURN_RANGE, JSON.stringify({
      open: Boolean(state.customReturn && state.customReturn.open),
      preset: String((state.customReturn && state.customReturn.preset) || '30d'),
      startDate: String((state.customReturn && state.customReturn.startDate) || ''),
      endDate: String((state.customReturn && state.customReturn.endDate) || ''),
    }));
  } catch (_) { /* ignore */ }
}

function getSortedValidNavRows(navRows) {
  return (navRows || [])
    .map((r) => ({ ...r, _date: normalizeDateStr(r.日期) }))
    .filter((r) => r._date && /^\d{4}-\d{2}-\d{2}$/.test(r._date))
    .sort((a, b) => (a._date < b._date ? -1 : a._date > b._date ? 1 : 0));
}

function snapNavRowForDate(sortedRows, targetYmd, snapFirstIfBefore = false) {
  if (!Array.isArray(sortedRows) || sortedRows.length === 0 || !targetYmd) return null;
  for (let i = sortedRows.length - 1; i >= 0; i--) {
    if (sortedRows[i]._date <= targetYmd) return sortedRows[i];
  }
  return snapFirstIfBefore ? sortedRows[0] : null;
}

function resolveNavValueForMarket(row, marketFilter) {
  if (!row) return null;
  if (marketFilter === 'TW') return toNum(row['台股淨值TWD']);
  if (marketFilter === 'US') return toNum(row['美股淨值USD']);
  return toNum(row['投資部位淨值TWD']) ?? toNum(row['合併總淨值TWD']) ?? toNum(row['全資產淨值TWD']);
}

function computeCustomRangeReturn(navRows, startInput, endInput, marketFilter = 'ALL', benchmarks = []) {
  const sorted = getSortedValidNavRows(navRows);
  if (sorted.length < 2) {
    return { valid: false, reason: '歷史淨值紀錄不足 2 筆，暫無法計算區間報酬。', minDate: sorted[0] ? sorted[0]._date : '', maxDate: sorted[0] ? sorted[0]._date : '' };
  }
  const minDate = sorted[0]._date;
  const maxDate = sorted[sorted.length - 1]._date;
  let sDate = normalizeDateStr(startInput) || minDate;
  let eDate = normalizeDateStr(endInput) || maxDate;
  if (sDate > eDate) {
    const tmp = sDate;
    sDate = eDate;
    eDate = tmp;
  }

  const startRow = snapNavRowForDate(sorted, sDate, true);
  const endRow = snapNavRowForDate(sorted, eDate, false);
  if (!startRow || !endRow || startRow._date === endRow._date) {
    return { valid: false, reason: '選定區間內不足 2 筆不同交易日的有效紀錄。', minDate, maxDate, startDate: sDate, endDate: eDate };
  }

  const startVal = resolveNavValueForMarket(startRow, marketFilter);
  const endVal = resolveNavValueForMarket(endRow, marketFilter);
  if (startVal === null || endVal === null || !Number.isFinite(startVal) || !Number.isFinite(endVal) || startVal <= 0) {
    return { valid: false, reason: '該區間起點淨值無效或為 0，請調整日期。', minDate, maxDate, startDate: sDate, endDate: eDate };
  }

  const pct = roundTo(((endVal - startVal) / startVal) * 100, 2);
  const diffVal = endVal - startVal;

  // 若起迄日之 基準報酬JSON 有記錄相同基準，試算同期大盤與超額報酬
  let benchCompare = null;
  try {
    const startSnapRaw = startRow['基準報酬JSON'];
    const endSnapRaw = endRow['基準報酬JSON'];
    if (startSnapRaw && endSnapRaw) {
      const startArr = typeof startSnapRaw === 'string' ? JSON.parse(startSnapRaw) : startSnapRaw;
      const endArr = typeof endSnapRaw === 'string' ? JSON.parse(endSnapRaw) : endSnapRaw;
      if (Array.isArray(startArr) && Array.isArray(endArr)) {
        const preferred = (benchmarks || []).find((b) =>
          marketFilter === 'ALL' ? true : (isUSMarket(b.市場別) ? marketFilter === 'US' : marketFilter === 'TW')
        );
        const targetSym = preferred ? String(preferred.代號 || '').trim() : '';
        const sObj = startArr.find((x) => x && String(x.symbol || '').trim() === targetSym) || startArr[0];
        const eObj = sObj ? endArr.find((x) => x && String(x.symbol || '').trim() === String(sObj.symbol || '').trim()) : null;
        if (sObj && eObj && sObj.ytd !== null && eObj.ytd !== null && Number.isFinite(Number(sObj.ytd)) && Number.isFinite(Number(eObj.ytd))) {
          const bPct = roundTo((((1 + Number(eObj.ytd) / 100) / (1 + Number(sObj.ytd) / 100)) - 1) * 100, 2);
          if (Number.isFinite(bPct)) {
            benchCompare = {
              name: eObj.name || sObj.name || sObj.symbol,
              pct: bPct,
              excessPct: roundTo(pct - bPct, 2),
            };
          }
        }
      }
    }
  } catch (_) { /* ignore */ }

  return {
    valid: true,
    minDate,
    maxDate,
    startDate: sDate,
    endDate: eDate,
    actualStart: startRow._date,
    actualEnd: endRow._date,
    actualRangeLabel: formatRangeShort(startRow._date, endRow._date),
    startVal,
    endVal,
    diffVal,
    pct,
    isUsd: marketFilter === 'US',
    benchCompare,
  };
}

function getPresetDatesForRange(presetKey, minDate, maxDate) {
  if (!maxDate) return { startDate: '', endDate: '' };
  if (presetKey === 'all') return { startDate: minDate || maxDate, endDate: maxDate };
  const map = {
    '7d': { days: -7 },
    '30d': { days: -30 },
    '3m': { months: -3 },
    '6m': { months: -6 },
    '1y': { years: -1 },
  };
  const shift = map[presetKey] || { days: -30 };
  let startDate = shiftLocalDateYmd(maxDate, shift);
  if (minDate && startDate < minDate) startDate = minDate;
  return { startDate, endDate: maxDate };
}

function buildCustomReturnPanelHtml(navRows, marketFilter, benchmarks) {
  const sorted = getSortedValidNavRows(navRows);
  const minDate = sorted.length > 0 ? sorted[0]._date : '';
  const maxDate = sorted.length > 0 ? sorted[sorted.length - 1]._date : '';
  if (!state.customReturn) {
    state.customReturn = { open: false, preset: '30d', startDate: '', endDate: '' };
  }
  if (!state.customReturn.startDate && maxDate) {
    const def = getPresetDatesForRange(state.customReturn.preset || '30d', minDate, maxDate);
    state.customReturn.startDate = def.startDate;
    state.customReturn.endDate = def.endDate;
  }
  const cr = state.customReturn;
  const presets = [
    { key: '7d', label: '近7天' },
    { key: '30d', label: '近30天' },
    { key: '3m', label: '近3月' },
    { key: '6m', label: '近半年' },
    { key: '1y', label: '近1年' },
    { key: 'all', label: '全部(成立以來)' },
  ];

  const calc = cr.open ? computeCustomRangeReturn(sorted, cr.startDate, cr.endDate, marketFilter, benchmarks) : null;
  let resultHtml = '';
  if (cr.open && calc) {
    if (!calc.valid) {
      resultHtml = `<div class="custom-return-result"><div class="kpi-sub">${escapeHtml(calc.reason || '資料不足')}</div></div>`;
    } else {
      const pctCls = calc.pct > 0 ? 'text-up' : calc.pct < 0 ? 'text-down' : '';
      const diffTxt = calc.isUsd
        ? mMoney(formatSignedCurrencyUsd(calc.diffVal, 2))
        : mMoney(formatSignedCurrencyTwd(calc.diffVal));
      const benchHtml = calc.benchCompare
        ? `<div class="custom-return-meta">同期大盤（${escapeHtml(calc.benchCompare.name)}）：<strong class="${calc.benchCompare.pct > 0 ? 'text-up' : calc.benchCompare.pct < 0 ? 'text-down' : ''}">${formatSignedPct(calc.benchCompare.pct)}</strong> ｜ 超額：<strong class="${calc.benchCompare.excessPct > 0 ? 'text-up' : calc.benchCompare.excessPct < 0 ? 'text-down' : ''}">${formatSignedPct(calc.benchCompare.excessPct)}</strong></div>`
        : '';
      resultHtml = `
        <div class="custom-return-result">
          <div class="custom-return-result-grid">
            <div>
              <div class="custom-return-stat-label">區間個人報酬率</div>
              <div class="custom-return-stat-val ${pctCls}">${formatSignedPct(calc.pct)}</div>
            </div>
            <div>
              <div class="custom-return-stat-label">區間淨值變化</div>
              <div class="custom-return-stat-val ${pctCls}">${diffTxt}</div>
            </div>
          </div>
          <div class="custom-return-meta">實際採計：${escapeHtml(calc.actualRangeLabel)}</div>
          ${benchHtml}
        </div>
      `;
    }
  }

  return `
    <div class="custom-return-panel">
      <button type="button" id="btn-toggle-custom-return" class="custom-return-toggle" data-toggle-custom-return="1">
        <span>📅 自訂時間區間查詢</span>
        <span>${cr.open ? '收合 ▴' : '展開 ▾'}</span>
      </button>
      ${cr.open ? `
        <div class="custom-return-body">
          <div class="custom-return-presets">
            ${presets.map((p) => `<button type="button" class="custom-preset-pill ${cr.preset === p.key ? 'active' : ''}" data-custom-return-preset="${p.key}">${p.label}</button>`).join('')}
          </div>
          <div class="custom-return-inputs">
            <div>
              <label for="custom-return-start">開始日期</label>
              <input id="custom-return-start" type="date" class="input-control input-control-sm" value="${escapeHtml(cr.startDate)}" ${minDate ? `min="${escapeHtml(minDate)}"` : ''} ${maxDate ? `max="${escapeHtml(maxDate)}"` : ''} />
            </div>
            <div>
              <label for="custom-return-end">結束日期</label>
              <input id="custom-return-end" type="date" class="input-control input-control-sm" value="${escapeHtml(cr.endDate)}" ${minDate ? `min="${escapeHtml(minDate)}"` : ''} ${maxDate ? `max="${escapeHtml(maxDate)}"` : ''} />
            </div>
          </div>
          ${resultHtml}
        </div>
      ` : ''}
    </div>
  `;
}

// ==================== 模組三：均線規則引擎與 APP 內提醒中心 ====================

const MA_LEVEL_META = {
  danger: { icon: '🔴', label: '風險／出場', badgeCls: 'ma-trigger-danger', order: 0 },
  warn: { icon: '🟡', label: '注意／過熱', badgeCls: 'ma-trigger-warn', order: 1 },
  opportunity: { icon: '🟢', label: '進場／加碼', badgeCls: 'ma-trigger-opportunity', order: 2 },
};

const MA_CONDITION_LABELS = {
  price_below_ma: '收盤跌破均線',
  price_above_ma: '收盤站上均線',
  bias_below: '負乖離 <= 門檻%',
  bias_above: '正乖離 >= 門檻%',
  ma_cross_up: '均線黃金交叉',
  ma_cross_down: '均線死亡交叉',
  ma_slope_down: '均線下彎',
  ma_slope_up: '均線上彎',
};

function getMaAlertsReadSet() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.MA_ALERTS_READ);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch (_) {
    return new Set();
  }
}

function saveMaAlertsReadSet(set) {
  try {
    localStorage.setItem(STORAGE_KEYS.MA_ALERTS_READ, JSON.stringify(Array.from(set)));
  } catch (_) { /* ignore */ }
}

function getMaValueFromEntry(entry, period) {
  if (!entry) return null;
  const v = toNum(entry[`MA${period}`]);
  return v !== null && Number.isFinite(v) && v > 0 ? v : null;
}

function getMaSlopeFromEntry(entry, period) {
  if (!entry || !entry.slopes || typeof entry.slopes !== 'object') return null;
  return entry.slopes[String(period)] || null;
}

function evaluateMaAlerts(holdings, maCache, maRules) {
  const cache = (maCache && typeof maCache === 'object') ? maCache : {};
  const rules = Array.isArray(maRules) ? maRules : [];
  const readSet = getMaAlertsReadSet();

  // 去重跨券商同代號標的並保留所有綁定策略；一併納入規則額外監控之 symbol 觀察股
  const symbolMap = new Map();
  (holdings || []).forEach((h) => {
    const tradeType = String(h.交易類型 || '現股').trim();
    if (tradeType === '期貨' || tradeType === '選擇權') return;
    const sym = String(h.代號 ?? '').trim().toUpperCase();
    if (!sym) return;
    if (!symbolMap.has(sym)) {
      symbolMap.set(sym, { symbol: sym, name: String(h.名稱 || sym), market: isUSMarket(h.市場) ? 'US' : 'TW', strategies: new Set(), isHolding: true });
    }
    const item = symbolMap.get(sym);
    const st = String(h.採用策略 ?? '').trim();
    if (st) item.strategies.add(st);
  });

  rules.forEach((r) => {
    if (String(r.套用範圍 || '').trim().toLowerCase() !== 'symbol') return;
    const sym = String(r.目標對象 ?? '').trim().toUpperCase();
    if (!sym) return;
    if (!symbolMap.has(sym)) {
      const mkt = /^\d{4,6}[A-Z]?$/i.test(sym) ? 'TW' : 'US';
      symbolMap.set(sym, { symbol: sym, name: sym, market: mkt, strategies: new Set(), isHolding: false });
    }
  });

  const alerts = [];
  rules.forEach((rule) => {
    if (rule.啟用 === false) return;
    const ruleId = String(rule.規則ID ?? '').trim();
    const scope = String(rule.套用範圍 || 'strategy').trim().toLowerCase();
    const targetObj = String(rule.目標對象 ?? '').trim();
    const cond = String(rule.條件類型 || 'price_below_ma').trim();
    const mainMa = Number(rule.主均線) || 20;
    const subMa = Number(rule.次均線) || 0;
    const threshold = rule.門檻數值 !== '' && rule.門檻數值 !== null && rule.門檻數值 !== undefined ? Number(rule.門檻數值) : null;
    const level = MA_LEVEL_META[rule.警示等級] ? rule.警示等級 : 'warn';

    symbolMap.forEach((info) => {
      const matchTarget = scope === 'symbol'
        ? info.symbol === targetObj.toUpperCase()
        : Array.from(info.strategies).some((s) => stratNameEq(s, targetObj));
      if (!matchTarget) return;

      const entry = cache[info.symbol];
      if (!entry) return;
      const close = toNum(entry.最新收盤價);
      const maVal = getMaValueFromEntry(entry, mainMa);
      if (close === null || close <= 0) return;

      let triggered = false;
      let detail = '';
      const biasPct = (maVal !== null && maVal > 0) ? roundTo(((close - maVal) / maVal) * 100, 2) : null;

      if (cond === 'price_below_ma') {
        if (maVal !== null && close < maVal) {
          triggered = true;
          detail = `收盤 ${close} < MA${mainMa} (${maVal})，乖離 ${formatSignedPct(biasPct)}`;
        }
      } else if (cond === 'price_above_ma') {
        if (maVal !== null && close > maVal) {
          triggered = true;
          detail = `收盤 ${close} > MA${mainMa} (${maVal})，乖離 ${formatSignedPct(biasPct)}`;
        }
      } else if (cond === 'bias_below') {
        if (maVal !== null && threshold !== null && Number.isFinite(threshold) && biasPct <= threshold) {
          triggered = true;
          detail = `MA${mainMa} 負乖離 ${formatSignedPct(biasPct)} <= ${threshold}%`;
        }
      } else if (cond === 'bias_above') {
        if (maVal !== null && threshold !== null && Number.isFinite(threshold) && biasPct >= threshold) {
          triggered = true;
          detail = `MA${mainMa} 正乖離 ${formatSignedPct(biasPct)} >= +${threshold}%`;
        }
      } else if (cond === 'ma_cross_up' || cond === 'ma_cross_down') {
        const pairKey = subMa > 0 ? `${Math.min(mainMa, subMa)}_${Math.max(mainMa, subMa)}` : '';
        const crossVal = entry.crosses && pairKey ? entry.crosses[pairKey] : null;
        if (cond === 'ma_cross_up' && crossVal === 'golden') {
          triggered = true;
          detail = `MA${Math.min(mainMa, subMa)} 與 MA${Math.max(mainMa, subMa)} 剛發生黃金交叉`;
        } else if (cond === 'ma_cross_down' && crossVal === 'dead') {
          triggered = true;
          detail = `MA${Math.min(mainMa, subMa)} 與 MA${Math.max(mainMa, subMa)} 剛發生死亡交叉`;
        }
      } else if (cond === 'ma_slope_down') {
        if (getMaSlopeFromEntry(entry, mainMa) === 'down') {
          triggered = true;
          detail = `MA${mainMa} 斜率下彎（${maVal !== null ? maVal : '-'}）`;
        }
      } else if (cond === 'ma_slope_up') {
        if (getMaSlopeFromEntry(entry, mainMa) === 'up') {
          triggered = true;
          detail = `MA${mainMa} 斜率上彎（${maVal !== null ? maVal : '-'}）`;
        }
      }

      if (!triggered) return;
      const latestDate = String(entry.最新收盤日 || formatDateToday()).trim();
      const readKey = `${latestDate}::${ruleId}::${info.symbol}`;
      alerts.push({
        readKey,
        isRead: readSet.has(readKey),
        ruleId,
        ruleName: String(rule.規則名稱 || MA_CONDITION_LABELS[cond] || cond),
        level,
        symbol: info.symbol,
        name: info.name,
        market: info.market,
        close,
        maPeriod: mainMa,
        maVal,
        biasPct,
        latestDate,
        note: String(rule.行動備註 || '').trim(),
        detail,
      });
    });
  });

  alerts.sort((a, b) => {
    const la = MA_LEVEL_META[a.level] ? MA_LEVEL_META[a.level].order : 9;
    const lb = MA_LEVEL_META[b.level] ? MA_LEVEL_META[b.level].order : 9;
    if (la !== lb) return la - lb;
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    return String(a.symbol ?? '').localeCompare(String(b.symbol ?? ''));
  });

  return alerts;
}

function getCurrentMaAlerts() {
  return evaluateMaAlerts(
    (state.dashboard && state.dashboard.holdings) || [],
    (state.dashboard && state.dashboard.maCache) || {},
    (state.dashboard && state.dashboard.maRules) || []
  );
}

function updateMaAlertIndicators() {
  const alerts = getCurrentMaAlerts();
  const unreadAlerts = alerts.filter((a) => !a.isRead);
  const unreadCount = unreadAlerts.length;

  const bellBtn = document.getElementById('btn-ma-alerts-bell');
  const bellBadge = document.getElementById('ma-bell-badge');
  if (bellBtn) bellBtn.classList.toggle('has-unread', unreadCount > 0);
  if (bellBadge) {
    bellBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    bellBadge.classList.toggle('hidden', unreadCount === 0);
  }

  const tabBadge = document.getElementById('strategy-ma-tab-badge');
  if (tabBadge) {
    tabBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    tabBadge.classList.toggle('hidden', unreadCount === 0);
  }

  const bannerEl = document.getElementById('dashboard-ma-alert-banner');
  if (bannerEl) {
    if (unreadCount === 0 || state.maAlertBannerCollapsed) {
      bannerEl.classList.add('hidden');
      bannerEl.innerHTML = '';
    } else {
      const symCount = new Set(unreadAlerts.map((a) => a.symbol)).size;
      bannerEl.classList.remove('hidden');
      bannerEl.innerHTML = `
        <div class="ma-alert-banner-main" data-open-ma-alerts="1">
          <span>🔔</span>
          <span>今日有 <strong>${symCount}</strong> 檔標的（${unreadCount} 則）觸發均線規則 → 查看</span>
        </div>
        <div class="ma-alert-banner-actions">
          <button type="button" class="btn btn-secondary btn-xs" data-dismiss-ma-banner="1">收合</button>
        </div>
      `;
    }
  }
}

function markMaAlertRead(readKey) {
  if (!readKey) return;
  const set = getMaAlertsReadSet();
  set.add(String(readKey));
  saveMaAlertsReadSet(set);
  updateMaAlertIndicators();
  if (!document.getElementById('modal-ma-alerts').classList.contains('hidden')) {
    renderMaAlertsModalBody();
  }
}

function markAllMaAlertsRead() {
  const alerts = getCurrentMaAlerts();
  const set = getMaAlertsReadSet();
  alerts.forEach((a) => set.add(a.readKey));
  saveMaAlertsReadSet(set);
  updateMaAlertIndicators();
  renderMaAlertsModalBody();
  showToast('已全部標記為已讀', 'ok');
}

function renderMaAlertsModalBody() {
  const bodyEl = document.getElementById('ma-alerts-modal-body');
  if (!bodyEl) return;
  const alerts = getCurrentMaAlerts();
  if (alerts.length === 0) {
    bodyEl.innerHTML = '<div class="empty-state" style="padding:18px;">今日尚無均線規則觸發提醒。</div>';
    return;
  }

  const groups = ['danger', 'warn', 'opportunity'];
  bodyEl.innerHTML = groups
    .map((lvl) => {
      const list = alerts.filter((a) => a.level === lvl);
      if (list.length === 0) return '';
      const meta = MA_LEVEL_META[lvl];
      return `
        <div class="ma-alert-group">
          <div class="ma-alert-group-title">${meta.icon} ${meta.label}（${list.length}）</div>
          ${list
            .map(
              (a) => `
              <div class="ma-alert-item ${a.isRead ? 'is-read' : ''}">
                <div class="ma-alert-item-main">
                  <div class="ma-alert-item-head">${escapeHtml(a.symbol)} ${escapeHtml(a.name)} ・ ${escapeHtml(a.ruleName)}</div>
                  <div class="ma-alert-item-sub">${escapeHtml(a.detail)}${a.note ? ` ｜ 建議：${escapeHtml(a.note)}` : ''}</div>
                  <div class="ma-alert-item-sub">基準日：${escapeHtml(a.latestDate)}</div>
                </div>
                <div class="ma-rule-actions">
                  ${!a.isRead ? `<button type="button" class="btn btn-secondary btn-xs" data-mark-ma-read="${escapeHtml(a.readKey)}">標記已讀</button>` : '<span class="badge badge-neutral">已讀</span>'}
                  <button type="button" class="btn btn-secondary btn-xs" data-jump-ma-symbol="${escapeHtml(a.symbol)}">查看</button>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      `;
    })
    .join('');
}

function openMaAlertsModal() {
  renderMaAlertsModalBody();
  openModal('modal-ma-alerts');
}

function setStrategySubTab(subTab) {
  try {
    const raw = String(subTab ?? '').trim().toLowerCase();
    const next = raw === 'ma' ? 'ma' : 'list';
    state.strategySubTab = next;
    try {
      localStorage.setItem(STORAGE_KEYS.STRATEGY_SUBTAB, next);
    } catch (_) { /* ignore */ }
    renderStrategyView();
  } catch (err) {
    console.error('[setStrategySubTab]', err);
    if (typeof showToast === 'function') {
      showToast(`切換策略子頁籤失敗：${err && err.message ? err.message : err}`, 'err');
    } else if (typeof alert === 'function') {
      alert(`切換策略子頁籤失敗：${err && err.message ? err.message : err}`);
    }
  }
}

function jumpToMaRadarSymbol(symbol) {
  const cleanSym = String(symbol ?? '').trim().toUpperCase();
  state.maHighlightSymbol = cleanSym;
  state.maFilter = 'ALL';
  state.strategySubTab = 'ma';
  try {
    localStorage.setItem(STORAGE_KEYS.STRATEGY_SUBTAB, 'ma');
  } catch (_) { /* ignore */ }
  const alertsModal = document.getElementById('modal-ma-alerts');
  if (alertsModal && !alertsModal.classList.contains('hidden')) {
    closeModal('modal-ma-alerts');
  }
  switchTab('strategy');
  renderStrategyView();
  if (cleanSym) {
    setTimeout(() => {
      const target = document.getElementById(`ma-card-${cleanSym}`);
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  }
}

function buildHoldingMaQuickHtml(symbol) {
  const sym = String(symbol ?? '').trim().toUpperCase();
  const entry = state.dashboard && state.dashboard.maCache && state.dashboard.maCache[sym];
  if (!entry) return '';
  const arrow = (s) => (s === 'up' ? '↗' : s === 'down' ? '↘' : s === 'flat' ? '→' : '-');
  const close = toNum(entry.最新收盤價);
  const tagFor = (p, label) => {
    const mv = getMaValueFromEntry(entry, p);
    if (mv === null) return `${label}:-`;
    const cls = close !== null && close >= mv ? 'text-down' : 'text-up';
    return `<span class="${cls}">${label}${arrow(getMaSlopeFromEntry(entry, p))}</span>`;
  };
  const alerts = getCurrentMaAlerts().filter((a) => a.symbol === sym);
  const alertHtml = alerts.length > 0
    ? `<span class="ma-trigger-pill ${MA_LEVEL_META[alerts[0].level].badgeCls}">${MA_LEVEL_META[alerts[0].level].icon} ${alerts.length}則觸發</span>`
    : '';
  return `
    <div class="holding-ma-quick-row" data-jump-ma-symbol="${escapeHtml(sym)}" title="點擊前往均線雷達檢視詳細技術面">
      <span>📈 均線：</span>
      <span>${tagFor(20, '月')} / ${tagFor(60, '季')} / ${tagFor(240, '年')}</span>
      ${alertHtml}
    </div>
  `;
}

function renderMaRadarAndRulesView() {
  const listEl = document.getElementById('ma-radar-list');
  const pillsEl = document.getElementById('ma-radar-filter-pills');
  const metaEl = document.getElementById('ma-radar-meta');
  const rulesListEl = document.getElementById('ma-rules-list');
  const presetSelectEl = document.getElementById('ma-preset-target-select');
  if (!listEl || !pillsEl || !rulesListEl) return;

  const holdings = (state.dashboard && state.dashboard.holdings) || [];
  const maCache = (state.dashboard && state.dashboard.maCache) || {};
  const maRules = (state.dashboard && state.dashboard.maRules) || [];
  const strategies = sortStrategies((state.dashboard && state.dashboard.strategies) || []);
  const alerts = evaluateMaAlerts(holdings, maCache, maRules);

  // 收集去重標的
  const targetMap = new Map();
  holdings.forEach((h) => {
    const tt = String(h.交易類型 || '現股').trim();
    if (tt === '期貨' || tt === '選擇權') return;
    const sym = String(h.代號 ?? '').trim().toUpperCase();
    if (!sym) return;
    if (!targetMap.has(sym)) {
      targetMap.set(sym, { symbol: sym, name: String(h.名稱 || sym), market: isUSMarket(h.市場) ? 'US' : 'TW', strategies: new Set(), isWatch: false });
    }
    const st = String(h.採用策略 ?? '').trim();
    if (st) targetMap.get(sym).strategies.add(st);
  });
  maRules.forEach((r) => {
    if (String(r.套用範圍 || '').trim().toLowerCase() !== 'symbol') return;
    const sym = String(r.目標對象 ?? '').trim().toUpperCase();
    if (!sym || targetMap.has(sym)) return;
    const mkt = /^\d{4,6}[A-Z]?$/i.test(sym) ? 'TW' : 'US';
    targetMap.set(sym, { symbol: sym, name: sym, market: mkt, strategies: new Set(), isWatch: true });
  });

  const allTargets = Array.from(targetMap.values());
  let latestUpdate = '';
  Object.values(maCache).forEach((entry) => {
    if (entry && entry.更新時間 && entry.更新時間 > latestUpdate) latestUpdate = entry.更新時間;
  });
  if (metaEl) {
    metaEl.textContent = `口徑：未還原收盤價（近 2 年日 K）｜${latestUpdate ? `最後更新：${latestUpdate}` : '尚未更新均線快取'}`;
  }

  // 篩選膠囊
  const filterDefs = [
    { key: 'ALL', label: '全部', count: allTargets.length },
    { key: 'TRIGGERED', label: '僅看有觸發', count: allTargets.filter((t) => alerts.some((a) => a.symbol === t.symbol)).length },
    { key: 'BULL', label: '多頭排列', count: allTargets.filter((t) => (maCache[t.symbol] && maCache[t.symbol].均線排列狀態) === 'bull').length },
    { key: 'BEAR', label: '空頭排列', count: allTargets.filter((t) => (maCache[t.symbol] && maCache[t.symbol].均線排列狀態) === 'bear').length },
    ...strategies.map((s) => {
      const sName = String(s.策略名稱 ?? '').trim();
      return {
        key: `STRAT::${sName}`,
        label: sName,
        count: allTargets.filter((t) => Array.from(t.strategies).some((x) => stratNameEq(x, sName))).length,
      };
    }),
  ];

  pillsEl.innerHTML = filterDefs
    .map((p) => {
      const active = state.maFilter === p.key;
      return `<button type="button" class="strategy-filter-pill ${active ? 'active' : ''}" data-ma-filter="${escapeHtml(p.key)}"><span>${escapeHtml(p.label)}</span><span class="strategy-pill-count">${p.count}</span></button>`;
    })
    .join('');

  const filtered = allTargets.filter((t) => {
    const f = state.maFilter || 'ALL';
    if (f === 'ALL') return true;
    if (f === 'TRIGGERED') return alerts.some((a) => a.symbol === t.symbol);
    if (f === 'BULL') return (maCache[t.symbol] && maCache[t.symbol].均線排列狀態) === 'bull';
    if (f === 'BEAR') return (maCache[t.symbol] && maCache[t.symbol].均線排列狀態) === 'bear';
    if (f.startsWith('STRAT::')) {
      const targetStrat = f.slice(7);
      return Array.from(t.strategies).some((x) => stratNameEq(x, targetStrat));
    }
    return true;
  });

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="empty-state">目前篩選條件下無監控標的，或請先點擊「🔄 立即更新均線」。</div>';
  } else {
    const alignMeta = {
      bull: { label: '多頭排列', cls: 'ma-align-bull' },
      bear: { label: '空頭排列', cls: 'ma-align-bear' },
      neutral: { label: '盤整糾結', cls: 'ma-align-neutral' },
    };
    const slopeArrow = (s) => (s === 'up' ? '↗' : s === 'down' ? '↘' : s === 'flat' ? '→' : '');
    const periods = [5, 10, 20, 60, 120, 240];

    listEl.innerHTML = filtered
      .map((t) => {
        const entry = maCache[t.symbol] || null;
        const close = entry ? toNum(entry.最新收盤價) : null;
        const alignInfo = alignMeta[entry ? entry.均線排列狀態 : 'neutral'] || alignMeta.neutral;
        const symAlerts = alerts.filter((a) => a.symbol === t.symbol);
        const isHi = state.maHighlightSymbol && state.maHighlightSymbol === t.symbol;
        const cellsHtml = periods
          .map((p) => {
            const mv = entry ? getMaValueFromEntry(entry, p) : null;
            if (mv === null) {
              return `<div class="ma-cell"><div class="ma-cell-head">${p}MA</div><div class="ma-cell-price">-</div><div class="ma-cell-bias">-</div></div>`;
            }
            const bias = close !== null && close > 0 ? roundTo(((close - mv) / mv) * 100, 2) : null;
            const isAbove = close !== null && close >= mv;
            const sArrow = slopeArrow(getMaSlopeFromEntry(entry, p));
            return `
              <div class="ma-cell ${close !== null ? (isAbove ? 'is-above' : 'is-below') : ''}">
                <div class="ma-cell-head">${p}MA ${sArrow}</div>
                <div class="ma-cell-price">${formatPrice(mv, t.market === 'US' ? 2 : 2)}</div>
                <div class="ma-cell-bias">${bias !== null ? formatSignedPct(bias) : '-'}</div>
              </div>
            `;
          })
          .join('');

        return `
          <div id="ma-card-${escapeHtml(t.symbol)}" class="ma-radar-card ${isHi ? 'is-highlighted' : ''}">
            <div class="ma-radar-head">
              <div>
                <div class="ma-radar-title">
                  <span>${escapeHtml(t.symbol)}</span>
                  <span>${escapeHtml(t.name)}</span>
                  <span class="ma-align-badge ${alignInfo.cls}">${alignInfo.label}</span>
                  ${t.isWatch ? '<span class="badge badge-neutral">觀察股</span>' : ''}
                </div>
                <div class="ma-radar-sub">
                  ${entry ? `收盤 ${t.market === 'US' ? 'US$' : ''}${formatPrice(close, 2)} ｜ 日期 ${escapeHtml(entry.最新收盤日 || '--')}` : '尚未建立 2 年均線快取，請點右側更新'}
                </div>
              </div>
              <div class="ma-radar-actions">
                <button type="button" class="btn btn-secondary btn-xs" data-refresh-ma-symbol="${escapeHtml(t.symbol)}">🔄</button>
                <button type="button" class="btn btn-primary btn-xs" data-add-ma-rule-symbol="${escapeHtml(t.symbol)}">＋ 設規則</button>
              </div>
            </div>
            ${symAlerts.length > 0 ? `
              <div class="ma-triggered-strip">
                ${symAlerts.map((a) => `<span class="ma-trigger-pill ${MA_LEVEL_META[a.level].badgeCls}">${MA_LEVEL_META[a.level].icon} ${escapeHtml(a.ruleName)}${a.note ? `（${escapeHtml(a.note)}）` : ''}</span>`).join('')}
              </div>
            ` : ''}
            <div class="ma-grid-6">${cellsHtml}</div>
          </div>
        `;
      })
      .join('');
  }

  // 範本目標策略下拉
  if (presetSelectEl) {
    const prev = presetSelectEl.value;
    presetSelectEl.innerHTML = strategies.length
      ? strategies.map((s) => {
          const n = String(s.策略名稱 ?? '').trim();
          return `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`;
        }).join('')
      : '<option value="無策略">無策略</option>';
    if (prev && strategies.some((s) => stratNameEq(s.策略名稱, prev))) {
      presetSelectEl.value = prev;
    }
  }

  // 規則管理清單
  if (maRules.length === 0) {
    rulesListEl.innerHTML = '<div class="empty-state">尚未建立均線策略規則，可點擊上方「⚡ 一鍵套用範本」或「+ 新增均線規則」。</div>';
  } else {
    rulesListEl.innerHTML = maRules
      .map((r) => {
        const meta = MA_LEVEL_META[r.警示等級] || MA_LEVEL_META.warn;
        const scopeLabel = r.套用範圍 === 'symbol' ? `代號 ${r.目標對象}` : `策略 ${r.目標對象}`;
        const condLabel = MA_CONDITION_LABELS[r.條件類型] || r.條件類型;
        const detailTxt = (r.條件類型 === 'ma_cross_up' || r.條件類型 === 'ma_cross_down')
          ? `MA${r.主均線} × MA${r.次均線 || 20}`
          : (r.條件類型 === 'bias_below' || r.條件類型 === 'bias_above')
            ? `MA${r.主均線} 門檻 ${r.門檻數值}%`
            : `MA${r.主均線}`;
        return `
          <div class="ma-rule-card ${r.啟用 === false ? 'is-disabled' : ''}">
            <div class="ma-rule-info">
              <div class="ma-rule-title-row">
                <span class="ma-trigger-pill ${meta.badgeCls}">${meta.icon} ${meta.label}</span>
                <span>${escapeHtml(r.規則名稱)}</span>
                <span class="badge badge-neutral">${escapeHtml(scopeLabel)}</span>
              </div>
              <div class="ma-rule-meta">${escapeHtml(condLabel)}（${escapeHtml(detailTxt)}）${r.行動備註 ? ` ｜ 行動：${escapeHtml(r.行動備註)}` : ''}</div>
            </div>
            <div class="ma-rule-actions">
              <button type="button" class="btn btn-secondary btn-xs" data-toggle-ma-rule="${escapeHtml(r.規則ID)}">${r.啟用 === false ? '已停用' : '啟用中'}</button>
              <button type="button" class="btn btn-secondary btn-xs" data-edit-ma-rule="${escapeHtml(r.規則ID)}">編輯</button>
              <button type="button" class="btn btn-danger btn-xs" data-delete-ma-rule="${escapeHtml(r.規則ID)}">刪除</button>
            </div>
          </div>
        `;
      })
      .join('');
  }
}

function toggleMaRuleFormFields() {
  const scope = document.getElementById('ma-rule-scope').value;
  document.getElementById('ma-rule-target-strategy-wrap').classList.toggle('hidden', scope === 'symbol');
  document.getElementById('ma-rule-target-symbol-wrap').classList.toggle('hidden', scope !== 'symbol');
  const cond = document.getElementById('ma-rule-condition').value;
  document.getElementById('ma-rule-sub-ma-wrap').classList.toggle('hidden', !(cond === 'ma_cross_up' || cond === 'ma_cross_down'));
  document.getElementById('ma-rule-threshold-wrap').classList.toggle('hidden', !(cond === 'bias_below' || cond === 'bias_above'));
}

function openMaRuleModal(ruleId = '', presetOpts = {}) {
  const form = document.getElementById('form-ma-rule');
  if (!form) return;
  form.reset();

  const stratSel = document.getElementById('ma-rule-target-strategy');
  const strategies = sortStrategies((state.dashboard && state.dashboard.strategies) || []);
  stratSel.innerHTML = strategies.length
    ? strategies.map((s) => {
        const n = String(s.策略名稱 ?? '').trim();
        return `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`;
      }).join('')
    : '<option value="無策略">無策略</option>';

  const delBtn = document.getElementById('btn-delete-ma-rule-modal');
  const rules = (state.dashboard && state.dashboard.maRules) || [];
  const existing = ruleId ? rules.find((r) => String(r.規則ID ?? '').trim() === String(ruleId).trim()) : null;

  if (existing) {
    document.getElementById('modal-ma-rule-title').textContent = '編輯均線策略規則';
    document.getElementById('ma-rule-id').value = existing.規則ID;
    document.getElementById('ma-rule-scope').value = existing.套用範圍 === 'symbol' ? 'symbol' : 'strategy';
    if (existing.套用範圍 === 'symbol') {
      document.getElementById('ma-rule-target-symbol').value = String(existing.目標對象 ?? '').trim();
    } else {
      const targetStr = String(existing.目標對象 ?? '').trim();
      if (targetStr && !strategies.some((s) => stratNameEq(s.策略名稱, targetStr))) {
        stratSel.innerHTML += `<option value="${escapeHtml(targetStr)}">${escapeHtml(targetStr)}</option>`;
      }
      stratSel.value = targetStr;
    }
    document.getElementById('ma-rule-name').value = existing.規則名稱 || '';
    document.getElementById('ma-rule-condition').value = existing.條件類型 || 'price_below_ma';
    document.getElementById('ma-rule-main-ma').value = String(existing.主均線 || 20);
    document.getElementById('ma-rule-sub-ma').value = String(existing.次均線 || 20);
    document.getElementById('ma-rule-threshold').value = existing.門檻數值 !== '' ? existing.門檻數值 : '';
    document.getElementById('ma-rule-level').value = existing.警示等級 || 'warn';
    document.getElementById('ma-rule-note').value = existing.行動備註 || '';
    document.getElementById('ma-rule-enabled').checked = existing.啟用 !== false;
    delBtn.classList.remove('hidden');
  } else {
    document.getElementById('modal-ma-rule-title').textContent = '新增均線策略規則';
    document.getElementById('ma-rule-id').value = '';
    if (presetOpts && presetOpts.symbol) {
      document.getElementById('ma-rule-scope').value = 'symbol';
      document.getElementById('ma-rule-target-symbol').value = String(presetOpts.symbol).trim().toUpperCase();
    } else {
      document.getElementById('ma-rule-scope').value = 'strategy';
    }
    document.getElementById('ma-rule-condition').value = 'price_below_ma';
    document.getElementById('ma-rule-main-ma').value = '20';
    document.getElementById('ma-rule-sub-ma').value = '60';
    document.getElementById('ma-rule-level').value = 'warn';
    document.getElementById('ma-rule-enabled').checked = true;
    delBtn.classList.add('hidden');
  }

  toggleMaRuleFormFields();
  openModal('modal-ma-rule');
}

async function saveMaRuleFromForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  const scope = document.getElementById('ma-rule-scope').value;
  const target = scope === 'symbol'
    ? String(document.getElementById('ma-rule-target-symbol').value || '').trim().toUpperCase()
    : String(document.getElementById('ma-rule-target-strategy').value || '').trim();
  const name = String(document.getElementById('ma-rule-name').value || '').trim();
  if (!target || !name) {
    showToast('請填寫目標對象與規則名稱', 'warn');
    return;
  }

  const rulePayload = {
    規則ID: String(document.getElementById('ma-rule-id').value || '').trim(),
    套用範圍: scope,
    目標對象: target,
    規則名稱: name,
    條件類型: document.getElementById('ma-rule-condition').value,
    主均線: Number(document.getElementById('ma-rule-main-ma').value) || 20,
    次均線: Number(document.getElementById('ma-rule-sub-ma').value) || '',
    門檻數值: document.getElementById('ma-rule-threshold').value !== '' ? Number(document.getElementById('ma-rule-threshold').value) : '',
    警示等級: document.getElementById('ma-rule-level').value,
    行動備註: String(document.getElementById('ma-rule-note').value || '').trim(),
    啟用: document.getElementById('ma-rule-enabled').checked,
  };

  try {
    const res = await apiPost({ operation: 'saveMaRule', data: rulePayload });
    if (res && res.result && Array.isArray(res.result.maRules)) {
      state.dashboard.maRules = res.result.maRules;
      normalizeDashboardData(state.dashboard);
    }
    closeModal('modal-ma-rule');
    renderMaRadarAndRulesView();
    updateMaAlertIndicators();
    showToast('已儲存均線策略規則', 'ok');
  } catch (err) {
    showToast(`儲存均線規則失敗：${err.message || err}`, 'err');
  }
}

async function deleteMaRuleById(ruleId) {
  const id = String(ruleId ?? '').trim();
  if (!id) return;
  if (!window.confirm('確定刪除此均線策略規則？')) return;
  try {
    const res = await apiPost({ operation: 'deleteMaRule', id });
    if (res && res.result && Array.isArray(res.result.maRules)) {
      state.dashboard.maRules = res.result.maRules;
      normalizeDashboardData(state.dashboard);
    } else {
      state.dashboard.maRules = (state.dashboard.maRules || []).filter((r) => String(r.規則ID ?? '').trim() !== id);
    }
    const modal = document.getElementById('modal-ma-rule');
    if (modal && !modal.classList.contains('hidden')) closeModal('modal-ma-rule');
    renderMaRadarAndRulesView();
    updateMaAlertIndicators();
    showToast('已刪除均線規則', 'ok');
  } catch (err) {
    showToast(`刪除均線規則失敗：${err.message || err}`, 'err');
  }
}

async function toggleMaRuleEnabled(ruleId) {
  const id = String(ruleId ?? '').trim();
  const rule = ((state.dashboard && state.dashboard.maRules) || []).find((r) => String(r.規則ID ?? '').trim() === id);
  if (!rule) return;
  try {
    const res = await apiPost({
      operation: 'saveMaRule',
      data: { ...rule, 啟用: !(rule.啟用 !== false) },
    });
    if (res && res.result && Array.isArray(res.result.maRules)) {
      state.dashboard.maRules = res.result.maRules;
      normalizeDashboardData(state.dashboard);
    }
    renderMaRadarAndRulesView();
    updateMaAlertIndicators();
  } catch (err) {
    showToast(`切換規則狀態失敗：${err.message || err}`, 'err');
  }
}

async function applyMaRulePreset(presetKey) {
  const targetSel = document.getElementById('ma-preset-target-select');
  const targetStrat = targetSel && targetSel.value ? String(targetSel.value).trim() : '';
  if (!targetStrat) {
    showToast('請先建立或選擇目標策略', 'warn');
    return;
  }

  const presets = {
    right_growth: [
      { 規則名稱: '跌破 10MA 減碼', 條件類型: 'price_below_ma', 主均線: 10, 次均線: '', 門檻數值: '', 警示等級: 'warn', 行動備註: '減碼一半' },
      { 規則名稱: '跌破 20MA 防守', 條件類型: 'price_below_ma', 主均線: 20, 次均線: '', 門檻數值: '', 警示等級: 'danger', 行動備註: '考慮清倉' },
      { 規則名稱: '20MA 正乖離過熱', 條件類型: 'bias_above', 主均線: 20, 次均線: '', 門檻數值: 20, 警示等級: 'warn', 行動備註: '過熱勿追高' },
    ],
    left_annual_bias: [
      { 規則名稱: '年線負乖離 -5%', 條件類型: 'bias_below', 主均線: 240, 次均線: '', 門檻數值: -5, 警示等級: 'opportunity', 行動備註: '加碼第 1 階' },
      { 規則名稱: '年線負乖離 -10%', 條件類型: 'bias_below', 主均線: 240, 次均線: '', 門檻數值: -10, 警示等級: 'opportunity', 行動備註: '加碼第 2 階' },
      { 規則名稱: '年線負乖離 -15%', 條件類型: 'bias_below', 主均線: 240, 次均線: '', 門檻數值: -15, 警示等級: 'opportunity', 行動備註: '加碼第 3 階' },
    ],
  };

  const list = presets[presetKey];
  if (!list) return;
  try {
    for (let i = 0; i < list.length; i++) {
      const res = await apiPost({
        operation: 'saveMaRule',
        data: { ...list[i], 套用範圍: 'strategy', 目標對象: targetStrat, 啟用: true },
      });
      if (res && res.result && Array.isArray(res.result.maRules)) {
        state.dashboard.maRules = res.result.maRules;
      }
    }
    normalizeDashboardData(state.dashboard);
    renderMaRadarAndRulesView();
    updateMaAlertIndicators();
    showToast(`已為「${targetStrat}」套用 ${list.length} 條範本規則`, 'ok');
  } catch (err) {
    showToast(`套用範本失敗：${err.message || err}`, 'err');
  }
}

async function triggerRefreshMovingAverages(symbols = []) {
  const btn = document.getElementById('btn-refresh-ma');
  if (btn) { btn.disabled = true; btn.textContent = '更新中...'; }
  try {
    const res = await apiPost({ operation: 'refreshMovingAverages', symbols }, { timeoutMs: 120000 });
    const r = res && res.result ? res.result : res;
    if (r && r.maCache) {
      state.dashboard.maCache = r.maCache;
      normalizeDashboardData(state.dashboard);
      try {
        localStorage.setItem(STORAGE_KEYS.CACHE_DASHBOARD, JSON.stringify({ cachedAt: new Date().toISOString(), data: state.dashboard }));
      } catch (_) { /* ignore */ }
    }
    renderMaRadarAndRulesView();
    updateMaAlertIndicators();
    showToast(`✅ 均線快取已更新 ${r ? (r.updatedCount || 0) : 0} 檔${r && r.partial ? '（分批保留進度）' : ''}`, 'ok');
  } catch (err) {
    showToast(`更新均線失敗：${err.message || err}`, 'err');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 立即更新均線'; }
  }
}

// ============================ 當日可勾選智慧單提醒引擎 ============================

function getTodayAlertChecksSet() {
  const key = STORAGE_KEYS.ALERT_CHECKS_PREFIX + formatDateToday();
  try {
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (_) {
    return new Set();
  }
}

function toggleTodayAlertCheck(alertId, checked) {
  const key = STORAGE_KEYS.ALERT_CHECKS_PREFIX + formatDateToday();
  const set = getTodayAlertChecksSet();
  if (checked) set.add(alertId);
  else set.delete(alertId);
  localStorage.setItem(key, JSON.stringify(Array.from(set)));
}

function buildSmartOrderAlerts(holdings, brokerSnaps = []) {
  const strategies = state.dashboard.strategies || [];
  const checkedSet = getTodayAlertChecksSet();
  const alerts = [];

  // 1. 融資 / 質押維持率低於警示水位通知（需求 6）
  (brokerSnaps || []).forEach((b) => {
    if (b.isMarginDanger && b.brokerMarginRatio !== null) {
      const alertId = `ratio-broker-margin::${b.broker}`;
      alerts.push({
        alertId,
        checked: checkedSet.has(alertId),
        type: 'stop',
        priority: 0,
        holdingId: '',
        title: `🚨 ${b.broker} — 整戶融資維持率跌破警戒 (${b.brokerMarginRatio.toFixed(1)}%)`,
        desc: `已低於您設定的警示水位 ${b.warnRatio}%，請評估補足保證金或適度減碼。`,
      });
    }
    if (b.isPledgeDanger && b.brokerPledgeRatio !== null) {
      const alertId = `ratio-broker-pledge::${b.broker}`;
      alerts.push({
        alertId,
        checked: checkedSet.has(alertId),
        type: 'stop',
        priority: 0,
        holdingId: '',
        brokerForPledge: b.broker,
        title: `🚨 ${b.broker} — 整體質押維持率跌破警戒 (${b.brokerPledgeRatio.toFixed(1)}%)`,
        desc: `整體質押維持率低於 ${b.warnRatio}% 警示水位，請點擊管理質押補入擔保品或償還部分借款。`,
      });
    }
    (b.enrichedPledges || []).forEach((pl, idx) => {
      if (pl._isDanger && pl._maintenanceRatio !== null) {
        const alertId = `ratio-pledge::${pl.ID}`;
        alerts.push({
          alertId,
          checked: checkedSet.has(alertId),
          type: 'stop',
          priority: 0,
          holdingId: '',
          brokerForPledge: b.broker,
          title: `⚠️ ${b.broker} 質押借款 #${idx + 1} 維持率過低 (${pl._maintenanceRatio.toFixed(1)}%)`,
          desc: `單筆維持率低於警示水位 ${b.warnRatio}%（利率 ${pl._rate}%），請盡速調整擔保品或還款。`,
        });
      }
    });
  });

  holdings.forEach((h) => {
    if (h._isRatioDanger && h._maintRatio !== null) {
      const alertId = `ratio-holding::${h.ID}`;
      alerts.push({
        alertId,
        checked: checkedSet.has(alertId),
        type: 'stop',
        priority: 0,
        holdingId: h.ID,
        title: `⚠️ ${h.代號} ${h.名稱} (${h.券商}) — 融資維持率 ${h._maintRatio.toFixed(1)}% 警戒`,
        desc: `個股融資維持率低於設定水位 ${h._warnRatio}%，建議檢視風險控管或償還部分融資。`,
      });
    }

    const cost = toNum(h.成本均價);
    const price = toNum(h.現價);
    if (!cost || !price || cost <= 0) return;

    const stratName = String(h.採用策略 || '').trim();
    const strat = strategies.find((s) => String(s.策略名稱).trim() === stratName);
    if (!strat) return;

    const sType = String(strat.策略類型 || 'none').trim().toLowerCase();
    if (sType === 'none' || sType === 'dividend') return;

    const customParams = safeJsonParse(h.智慧單參數JSON, {});
    const isShort = String(h.交易類型 || '').trim() === '融券'
      || ((h.交易類型 === '期貨' || h.交易類型 === '選擇權') && String(h.方向 || '').includes('空'));
    const curProfitPct = isShort ? ((cost - price) / cost) * 100 : ((price - cost) / cost) * 100;

    if (sType === 'grid') {
      const gridPct = toNum(customParams.gridPct) ?? toNum(strat['網格間距%']);
      if (!gridPct || gridPct <= 0) return;

      const anchor = toNum(customParams.anchorPrice) || cost;
      const lastTrade = toNum(customParams.lastTradePrice) || anchor;
      const trendDir = customParams.trendDir || 'none';
      const trendStep = toNum(customParams.trendStep) || 0;
      const lv = computeDynamicGridLevels({
        anchorPrice: anchor,
        lastTradePrice: lastTrade,
        gridPct,
        trendDir,
        trendStep,
      });

      const buyTrigger = isShort ? lv.nextSell : lv.nextBuy;
      const sellTrigger = isShort ? lv.nextBuy : lv.nextSell;
      const distBuy = ((price - buyTrigger) / buyTrigger) * 100;
      const distSell = ((sellTrigger - price) / sellTrigger) * 100;

      if ((!isShort && price <= buyTrigger * 1.02) || (isShort && price >= buyTrigger * 0.98)) {
        const hit = !isShort ? price <= buyTrigger : price >= buyTrigger;
        const alertId = `${h.ID}::grid-buy`;
        alerts.push({
          alertId,
          checked: checkedSet.has(alertId),
          type: 'grid',
          priority: hit ? 2 : 3,
          holdingId: h.ID,
          title: `${h.代號} ${h.名稱} — ${hit ? '已觸及網格買進點' : '接近網格買進區'}`,
          desc: `現價 ${formatPrice(price, 2)}（買進觸發 ${formatPrice(buyTrigger, 2)}，距 ${Math.abs(distBuy).toFixed(1)}%｜${lv.buyBasisNote}），請依當下部位彈性買進。`,
        });
      } else if ((!isShort && price >= sellTrigger * 0.98) || (isShort && price <= sellTrigger * 1.02)) {
        const hit = !isShort ? price >= sellTrigger : price <= sellTrigger;
        const alertId = `${h.ID}::grid-sell`;
        alerts.push({
          alertId,
          checked: checkedSet.has(alertId),
          type: 'trail',
          priority: hit ? 2 : 3,
          holdingId: h.ID,
          title: `${h.代號} ${h.名稱} — ${hit ? '已觸及網格賣出點' : '接近網格賣出區'}`,
          desc: `現價 ${formatPrice(price, 2)}（賣出觸發 ${formatPrice(sellTrigger, 2)}，距 ${Math.abs(distSell).toFixed(1)}%｜${lv.sellBasisNote}），請依當下部位彈性減碼。`,
        });
      }
      return;
    }

    if (sType === 'swing') {
      const stopPct = toNum(customParams.stopPct) ?? toNum(strat['防守停損%']) ?? 0;
      const breakevenPct = toNum(customParams.breakevenPct) ?? toNum(strat['保本啟動獲利%']) ?? 0;
      const tiers = parseTrailingTiers(customParams.tiers || strat.階梯移動停利JSON);

      let activeTier = null;
      tiers.forEach((t) => {
        if (curProfitPct >= t.minProfitPct) activeTier = t;
      });

      if (activeTier && !isShort) {
        const rawTrailStop = price * (1 - activeTier.pullbackPct / 100);
        const protectedStop = breakevenPct > 0 && curProfitPct >= breakevenPct
          ? Math.max(cost, rawTrailStop)
          : rawTrailStop;
        const alertId = `${h.ID}::swing-trail`;
        alerts.push({
          alertId,
          checked: checkedSet.has(alertId),
          type: 'trail',
          priority: 2,
          holdingId: h.ID,
          title: `${h.代號} ${h.名稱} — 獲利 ${formatSignedPct(curProfitPct)}，建議上調移動停利`,
          desc: `依回檔 ${activeTier.pullbackPct}% 階梯，移動停利保護線約在 ${formatPrice(protectedStop, 2)}。`,
        });
      } else if (breakevenPct > 0 && curProfitPct >= breakevenPct) {
        const alertId = `${h.ID}::swing-be`;
        alerts.push({
          alertId,
          checked: checkedSet.has(alertId),
          type: 'trail',
          priority: 2,
          holdingId: h.ID,
          title: `${h.代號} ${h.名稱} — 已達保本門檻 (+${breakevenPct}%)`,
          desc: `請將智慧單停損上移至成本線 ${formatPrice(cost, 2)}。`,
        });
      } else if (stopPct > 0 && curProfitPct <= -(stopPct * 0.7)) {
        const stopPrice = isShort ? cost * (1 + stopPct / 100) : cost * (1 - stopPct / 100);
        const breached = curProfitPct <= -stopPct;
        const alertId = `${h.ID}::swing-stop`;
        alerts.push({
          alertId,
          checked: checkedSet.has(alertId),
          type: 'stop',
          priority: breached ? 1 : 2,
          holdingId: h.ID,
          title: breached
            ? `${h.代號} ${h.名稱} — 已觸及防守停損 (-${stopPct}%)`
            : `${h.代號} ${h.名稱} — 逼近防守停損價`,
          desc: `現價 ${formatPrice(price, 2)}（報酬 ${formatSignedPct(curProfitPct)}），防守停損價為 ${formatPrice(stopPrice, 2)}。`,
        });
      }
    }
  });

  // 未勾選排上方，已勾選自動排到最下方
  alerts.sort((a, b) => {
    if (a.checked !== b.checked) return a.checked ? 1 : -1;
    return a.priority - b.priority;
  });
  return alerts;
}

// ============================ 畫面渲染：頂部 & 總覽 ============================

function resolveQuoteDateAndSyncDisplay() {
  const meta = (state.dashboard && state.dashboard.meta) || {};
  const summary = meta.lastUpdateSummary || {};
  // 嚴禁使用系統當下 new Date() 作為報價基準日，僅讀取後端真實交易日
  let rawQuoteDate = meta.quoteDate || summary.quoteDate || '';
  if (!rawQuoteDate && state.sectors && state.sectors.summary && state.sectors.summary.latestUpdatedDate) {
    rawQuoteDate = state.sectors.summary.latestUpdatedDate;
  }
  const formattedQuoteDate = rawQuoteDate ? normalizeDateStr(rawQuoteDate).replace(/-/g, '/') : '--/--/--';

  const rawSyncAt = meta.lastSyncAt || summary.lastSyncAt || summary.timestamp || '';
  let syncTimeStr = '--:--';
  if (rawSyncAt) {
    const m = String(rawSyncAt).match(/(\d{2}:\d{2})/);
    if (m) syncTimeStr = m[1];
    else syncTimeStr = formatShortTime(rawSyncAt);
  }
  return { formattedQuoteDate, syncTimeStr };
}

function renderQuoteStatusBar() {
  const quoteEl = document.getElementById('dashboard-quote-text');
  if (!quoteEl) return;
  const { formattedQuoteDate, syncTimeStr } = resolveQuoteDateAndSyncDisplay();
  const fxRate = getUsdTwdRate();
  const fxUpdatedAt = getUsdTwdUpdatedAt();
  const fxTimeHint = fxUpdatedAt ? ` · ${formatShortTime(fxUpdatedAt)}` : '';
  quoteEl.innerHTML = `報價基準日：${escapeHtml(formattedQuoteDate)}（最後同步：${escapeHtml(syncTimeStr)}） <span class="fx-rate-pill num">匯率 1 USD = ${fxRate.toFixed(2)} TWD${escapeHtml(fxTimeHint)}</span>`;
}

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
  renderQuoteStatusBar();
}

function renderAllDashboardBoundViews() {
  renderDashboardView();
  renderPortfolioView();
  renderStrategyView();
  renderJournalView();
  updateMaAlertIndicators();
  if (state.sectorsLoadedOnce) {
    renderSectorsView();
  }
  if (!document.getElementById('modal-leverage-help').classList.contains('hidden')) {
    renderFormulaHelpModal(state.activeFormulaHelpType || 'leverage');
  }
}

function renderFormulaHelpModal(helpType = 'leverage') {
  const bodyEl = document.getElementById('leverage-help-body');
  const titleEl = document.getElementById('modal-leverage-help-title');
  if (!bodyEl) return;

  const type = helpType || 'leverage';
  state.activeFormulaHelpType = type;

  const m = computePortfolioMetrics(state.dashboardBroker, state.dashboardMarket);
  const scope = m.isSingleUsdBroker ? 'US' : (state.dashboardMarket || 'ALL');
  const isTwScope = scope === 'TW';
  const isUsScope = scope === 'US';
  const usdTwd = m.usdTwd > 0 ? m.usdTwd : 32.0;

  const fmtUsdWithTwd = (usdVal) => `${mMoney(formatCurrencyUsd(usdVal, 2))} <span class="usd-sub-twd">(≈ ${mMoney(formatCurrencyTwd(Math.round(usdVal * usdTwd)))})</span>`;
  const scopeFxHint = (isUsScope || m.hasUsdAccounts)
    ? `<div class="fee-formula-hint" style="margin-top:8px;">匯率基準：1 USD = ${usdTwd.toFixed(2)} TWD${isUsScope ? '（以美股原幣 USD 計算，括號為折合台幣）' : '（USD 部位依此即時匯率折算彙總）'}</div>`
    : '';

  if (type === 'investNav') {
    if (isUsScope) {
      const equity = m.usHoldingsEquityUsd || 0;
      const cash = m.usdInvestCashUsd || 0;
      const margin = m.usdMarginDebtUsd || 0;
      const pledge = m.usdPledgeLoanUsd || 0;
      const nav = m.usNetUsd || 0;
      if (titleEl) titleEl.textContent = '美股投資部位淨值 (USD) 說明';
      const liveExpr = `${mMoney(formatCurrencyUsd(equity, 2))} ＋ ${mMoney(formatCurrencyUsd(cash, 2))} － ${mMoney(formatCurrencyUsd(margin, 2))} － ${mMoney(formatCurrencyUsd(pledge, 2))} ＝ <strong>${mMoney(formatCurrencyUsd(nav, 2))}</strong>`;
      bodyEl.innerHTML = `
        <div class="leverage-formula-box">
          <div class="leverage-formula-title">1. 計算公式（僅統計美股 USD 帳戶）</div>
          <div class="leverage-formula-expr">美股持倉總市值 ＋ 美元投資戶可用現金 － 美元融資 － 美元質押借款</div>
          <div class="leverage-formula-title" style="margin-top:10px;">2. 當前即時數字代入</div>
          <div class="leverage-live-calc num">${liveExpr}</div>
          ${scopeFxHint}
        </div>
        <div class="leverage-breakdown-list">
          <div class="leverage-breakdown-row"><span class="text-secondary">美股持倉總市值（股票＋期權現值）</span><strong class="num">${fmtUsdWithTwd(equity)}</strong></div>
          <div class="leverage-breakdown-row"><span class="text-secondary">＋ 美元投資戶可用現金</span><strong class="num">${fmtUsdWithTwd(cash)}</strong></div>
          <div class="leverage-breakdown-row"><span class="text-secondary">－ 美元融資借款總額</span><strong class="num text-warn">${fmtUsdWithTwd(margin)}</strong></div>
          <div class="leverage-breakdown-row"><span class="text-secondary">－ 美元質押借款總額</span><strong class="num text-warn">${fmtUsdWithTwd(pledge)}</strong></div>
          <div class="leverage-breakdown-row"><span class="text-primary"><strong>＝ 美股投資部位淨值</strong></span><strong class="num text-primary">${fmtUsdWithTwd(nav)}</strong></div>
        </div>
        <div class="leverage-formula-box" style="margin-bottom:0;">
          <div class="leverage-formula-title">3. 指標說明</div>
          <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.6;">僅計算美股（USD）投資帳戶內的自有淨權益，與首頁美股卡片完全一致。</div>
        </div>
      `;
      return;
    }

    const equity = isTwScope ? (m.twHoldingsEquityTwd || 0) : (m.investEquityTwd || 0);
    const cash = isTwScope ? (m.twInvestCashTwd || 0) : (m.investAvailableCashTwd || 0);
    const margin = isTwScope ? (m.twMarginDebtTwd || 0) : (m.totalMarginDebtAll || 0);
    const pledge = isTwScope ? (m.twPledgeLoanTwd || 0) : (m.totalPledgeLoanAll || 0);
    const nav = isTwScope ? (m.twNetTwd || 0) : (m.investNavTwd || 0);
    if (titleEl) titleEl.textContent = isTwScope ? '台股投資部位淨值 (TWD) 說明' : '投資部位淨值 (Portfolio NAV) 說明';
    const liveExpr = `${mMoney(formatCurrencyTwd(equity))} ＋ ${mMoney(formatCurrencyTwd(cash))} － ${mMoney(formatCurrencyTwd(margin))} － ${mMoney(formatCurrencyTwd(pledge))} ＝ <strong>${mMoney(formatCurrencyTwd(nav))}</strong>`;
    bodyEl.innerHTML = `
      <div class="leverage-formula-box">
        <div class="leverage-formula-title">1. 計算公式（${isTwScope ? '僅統計台股 TWD 帳戶' : '合併總覽・折合台幣'}）</div>
        <div class="leverage-formula-expr">持倉總市值（股票＋期權現值）＋ 投資帳戶可用現金（證券／期貨戶）－ 融資借款總額 － 質押借款總額</div>
        <div class="leverage-formula-title" style="margin-top:10px;">2. 當前即時數字代入</div>
        <div class="leverage-live-calc num">${liveExpr}</div>
        ${isTwScope ? '' : scopeFxHint}
      </div>
      <div class="leverage-breakdown-list">
        <div class="leverage-breakdown-row"><span class="text-secondary">持倉總市值（股票＋期權現值）</span><strong class="num">${mMoney(formatCurrencyTwd(equity))}</strong></div>
        <div class="leverage-breakdown-row"><span class="text-secondary">＋ 投資帳戶可用現金（證券／期貨戶）</span><strong class="num">${mMoney(formatCurrencyTwd(cash))}</strong></div>
        <div class="leverage-breakdown-row"><span class="text-secondary">－ 融資借款總額</span><strong class="num text-warn">${mMoney(formatCurrencyTwd(margin))}</strong></div>
        <div class="leverage-breakdown-row"><span class="text-secondary">－ 質押借款總額</span><strong class="num text-warn">${mMoney(formatCurrencyTwd(pledge))}</strong></div>
        <div class="leverage-breakdown-row"><span class="text-primary"><strong>＝ ${isTwScope ? '台股投資部位淨值' : '投資部位淨值'}</strong></span><strong class="num text-primary">${mMoney(formatCurrencyTwd(nav))}</strong></div>
      </div>
      <div class="leverage-formula-box" style="margin-bottom:0;">
        <div class="leverage-formula-title">3. 指標說明</div>
        <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.6;">代表放在${isTwScope ? '台股' : '全部'}投資帳戶內的自有淨權益（已扣除融資與質押負債），也是計算槓桿倍數的精準分母。</div>
      </div>
    `;
    return;
  }

  if (type === 'totalNav') {
    if (isUsScope) {
      const investNav = m.usNetUsd || 0;
      const bankNetCash = (m.usdBankCashUsd || 0) + (m.usdLiabilityCashflowUsd || 0);
      const loan = m.usdBrokerLoanUsd || 0;
      const totalNav = m.usAccountNavUsd || 0;
      if (titleEl) titleEl.textContent = '美股帳戶資產淨值 (USD) 說明';
      const liveExpr = `${mMoney(formatCurrencyUsd(investNav, 2))} ＋ ${mMoney(formatCurrencyUsd(bankNetCash, 2))} － ${mMoney(formatCurrencyUsd(loan, 2))} ＝ <strong>${mMoney(formatCurrencyUsd(totalNav, 2))}</strong>`;
      bodyEl.innerHTML = `
        <div class="leverage-formula-box">
          <div class="leverage-formula-title">1. 計算公式（僅統計美股 USD 帳戶）</div>
          <div class="leverage-formula-expr">美股投資部位淨值 ＋ 美元活存現金 － 美元貸款／負債總額</div>
          <div class="leverage-formula-title" style="margin-top:10px;">2. 當前即時數字代入</div>
          <div class="leverage-live-calc num">${liveExpr}</div>
          ${scopeFxHint}
        </div>
        <div class="leverage-breakdown-list">
          <div class="leverage-breakdown-row"><span class="text-secondary">美股投資部位淨值</span><strong class="num">${fmtUsdWithTwd(investNav)}</strong></div>
          <div class="leverage-breakdown-row"><span class="text-secondary">＋ 美元活存現金</span><strong class="num">${fmtUsdWithTwd(bankNetCash)}</strong></div>
          <div class="leverage-breakdown-row"><span class="text-secondary">－ 美元貸款／負債總額</span><strong class="num text-warn">${fmtUsdWithTwd(loan)}</strong></div>
          <div class="leverage-breakdown-row"><span class="text-primary"><strong>＝ 美股帳戶資產淨值</strong></span><strong class="num text-primary">${fmtUsdWithTwd(totalNav)}</strong></div>
        </div>
        <div class="leverage-formula-box" style="margin-bottom:0;">
          <div class="leverage-formula-title">3. 指標說明</div>
          <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.6;">僅計算美股／USD 帳戶加計美元活存並扣除美元負債後的總資產淨值，與首頁美股卡片完全一致。</div>
        </div>
      `;
      return;
    }

    const investNav = isTwScope ? (m.twNetTwd || 0) : (m.investNavTwd || 0);
    const bankNetCash = isTwScope
      ? ((m.twBankCashTwd || 0) + (m.twLiabilityCashflowTwd || 0))
      : ((m.bankCashTwd || 0) + (m.liabilityCashflowTwd || 0));
    const loan = isTwScope ? (m.twBrokerLoanTwd || 0) : (m.totalBrokerLoan || 0);
    const totalNav = isTwScope ? (m.twAccountNavTwd || 0) : (m.totalNetWorthTwd || 0);
    if (titleEl) titleEl.textContent = isTwScope ? '台股帳戶資產淨值 (TWD) 說明' : '全資產淨值 (Total Net Worth) 說明';
    const liveExpr = `${mMoney(formatCurrencyTwd(investNav))} ＋ ${mMoney(formatCurrencyTwd(bankNetCash))} － ${mMoney(formatCurrencyTwd(loan))} ＝ <strong>${mMoney(formatCurrencyTwd(totalNav))}</strong>`;
    bodyEl.innerHTML = `
      <div class="leverage-formula-box">
        <div class="leverage-formula-title">1. 計算公式（${isTwScope ? '僅統計台股 TWD 帳戶' : '合併總覽・折合台幣'}）</div>
        <div class="leverage-formula-expr">投資部位淨值 ＋ ${isTwScope ? '台幣銀行活存與現金' : '銀行活存與外幣現金'} － 一般貸款／負債總額</div>
        <div class="leverage-formula-title" style="margin-top:10px;">2. 當前即時數字代入</div>
        <div class="leverage-live-calc num">${liveExpr}</div>
        ${isTwScope ? '' : scopeFxHint}
      </div>
      <div class="leverage-breakdown-list">
        <div class="leverage-breakdown-row"><span class="text-secondary">${isTwScope ? '台股投資部位淨值' : '投資部位淨值 (Portfolio NAV)'}</span><strong class="num">${mMoney(formatCurrencyTwd(investNav))}</strong></div>
        <div class="leverage-breakdown-row"><span class="text-secondary">＋ ${isTwScope ? '台幣銀行活存與現金' : '銀行活存與外幣現金'}</span><strong class="num">${mMoney(formatCurrencyTwd(bankNetCash))}</strong></div>
        <div class="leverage-breakdown-row"><span class="text-secondary">－ ${isTwScope ? '台幣一般貸款／負債總額' : '一般貸款／負債總額'}</span><strong class="num text-warn">${mMoney(formatCurrencyTwd(loan))}</strong></div>
        <div class="leverage-breakdown-row"><span class="text-primary"><strong>＝ ${isTwScope ? '台股帳戶資產淨值' : '全資產淨值 (Total Net Worth)'}</strong></span><strong class="num text-primary">${mMoney(formatCurrencyTwd(totalNav))}</strong></div>
      </div>
      <div class="leverage-formula-box" style="margin-bottom:0;">
        <div class="leverage-formula-title">3. 指標說明</div>
        <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.6;">代表加計${isTwScope ? '台幣' : '所有'}銀行現金並扣除一般貸款後的真實總淨值，與首頁畫面數字 100% 一致。</div>
      </div>
    `;
    return;
  }

  if (titleEl) titleEl.textContent = '槓桿倍數計算說明';
  const denom = m.leverageDenominatorTwd;
  const exposure = m.totalExposureTwd;
  const denomUsd = isUsScope ? (m.usNetUsd || 0) : (usdTwd > 0 ? denom / usdTwd : 0);
  const exposureUsd = usdTwd > 0 ? exposure / usdTwd : 0;
  const lev = m.leverageRatio;
  const scopeLabel = isTwScope
    ? '台股投資部位淨值'
    : isUsScope
      ? '美股投資部位淨值'
      : '投資部位淨值';

  const denomNote = denom > 0
    ? (isUsScope
        ? `${mMoney(formatCurrencyUsd(exposureUsd, 2))} ÷ ${mMoney(formatCurrencyUsd(denomUsd, 2))} = <strong>${lev.toFixed(2)}x</strong>`
        : `${mMoney(formatCurrencyTwd(exposure))} ÷ ${mMoney(formatCurrencyTwd(denom))} = <strong>${lev.toFixed(2)}x</strong>`)
    : `${scopeLabel} ≤ 0（無法作為有效分母，顯示 ${lev.toFixed(2)}x）`;

  bodyEl.innerHTML = `
    <div class="leverage-formula-box">
      <div class="leverage-formula-title">1. 計算公式</div>
      <div class="leverage-formula-expr">槓桿倍數 ＝ 總持倉曝險市值 ÷ ${escapeHtml(scopeLabel)}</div>
      <div class="leverage-formula-title" style="margin-top:10px;">2. 當前即時數字代入</div>
      <div class="leverage-live-calc num">${denomNote}</div>
      ${isTwScope ? '' : scopeFxHint}
    </div>
    <div class="leverage-breakdown-list">
      <div class="leverage-breakdown-row">
        <span class="text-secondary">總持倉曝險市值（股票＋期權名目曝險）</span>
        <strong class="num">${isUsScope ? fmtUsdWithTwd(exposureUsd) : mMoney(formatCurrencyTwd(exposure))}</strong>
      </div>
      <div class="leverage-breakdown-row">
        <span class="text-secondary">÷ ${escapeHtml(scopeLabel)}</span>
        <strong class="num">${isUsScope ? fmtUsdWithTwd(denomUsd) : mMoney(formatCurrencyTwd(denom))}</strong>
      </div>
      <div class="leverage-breakdown-row">
        <span class="text-primary"><strong>＝ 當前槓桿倍數</strong></span>
        <strong class="num text-primary">${lev.toFixed(2)}x</strong>
      </div>
    </div>
    <div class="leverage-formula-box" style="margin-bottom:0;">
      <div class="leverage-formula-title">3. 簡短判讀</div>
      <ul class="leverage-guide-list">
        <li><strong>1.00x</strong>：代表無槓桿全現股滿倉。</li>
        <li><strong>&lt; 1.00x</strong>：代表投資帳戶尚留有部分未投入現金。</li>
        <li><strong>&gt; 1.00x</strong>：代表有使用融資、股票質押或期貨/選擇權槓桿（以總曝險市值除以投資部位淨值計算）。</li>
      </ul>
    </div>
  `;
}

function renderLeverageHelpModal() {
  renderFormulaHelpModal('leverage');
}

function openFormulaHelpModal(helpType = 'leverage') {
  renderFormulaHelpModal(helpType);
  openModal('modal-leverage-help');
}

function openLeverageHelpModal() {
  openFormulaHelpModal('leverage');
}

function renderDashboardView() {
  renderQuoteStatusBar();
  const accounts = getAllFilterableAccountNames();
  if (state.dashboardBroker !== 'ALL' && !accounts.includes(state.dashboardBroker)) {
    state.dashboardBroker = 'ALL';
  }

  const pillItems = [{ key: 'ALL', label: '全資產總覽' }, ...accounts.map((b) => ({ key: b, label: b }))];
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
  const brokerPrefix = state.dashboardBroker === 'ALL' ? '' : `${escapeHtml(state.dashboardBroker)} ・ `;

  let heroMainBlock = '';
  if (state.dashboardMarket === 'ALL' && m.isSingleUsdBroker) {
    const usdSnap = m.brokerSnaps[0];
    heroMainBlock = `
      <div class="hero-nav-dual">
        <div class="hero-nav-col">
          <div class="hero-label-row">
            <span class="hero-label">${brokerPrefix}投資部位淨值 (USD 原幣)</span>
            <button type="button" class="leverage-help-btn" data-formula-help="investNav" title="查看投資部位淨值計算公式" aria-label="投資部位淨值計算說明">?</button>
          </div>
          <div class="hero-nav-primary num">${mMoney(formatCurrencyUsd(usdSnap.nativeAccountNav, 2))}</div>
          <div class="hero-nav-caption num">≈ ${mMoney(formatCurrencyTwd(m.investNavTwd))}｜可用現金 ${mMoney(formatCurrencyUsd(usdSnap.nativeSystemCash, 2))}</div>
        </div>
        <div class="hero-nav-col">
          <div class="hero-label-row">
            <span class="hero-label">${brokerPrefix}全資產淨值</span>
            <button type="button" class="leverage-help-btn" data-formula-help="totalNav" title="查看全資產淨值計算公式" aria-label="全資產淨值計算說明">?</button>
          </div>
          <div class="hero-nav-secondary num">${mMoney(formatCurrencyUsd(m.displayTotalNetWorthUsd, 2))}</div>
          <div class="hero-nav-caption num">≈ ${mMoney(formatCurrencyTwd(m.totalNetWorthTwd))}</div>
        </div>
      </div>
    `;
  } else if (state.dashboardMarket === 'ALL') {
    const bankLoanDiffCaption = m.totalBrokerLoan > 0
      ? `含銀行活存 ${mMoney(formatCompactTwd(m.bankCashTwd))} − 貸款 ${mMoney(formatCompactTwd(m.totalBrokerLoan))}`
      : `含銀行活存 ${mMoney(formatCompactTwd(m.bankCashTwd))}`;
    heroMainBlock = `
      <div class="hero-nav-dual">
        <div class="hero-nav-col">
          <div class="hero-label-row">
            <span class="hero-label">${brokerPrefix}全資產淨值 (Total Net Worth)</span>
            <button type="button" class="leverage-help-btn" data-formula-help="totalNav" title="查看全資產淨值計算公式" aria-label="全資產淨值計算說明">?</button>
          </div>
          <div class="hero-nav-primary num">${mMoney(formatCurrencyTwd(m.totalNetWorthTwd))}</div>
          <div class="hero-nav-caption num">${bankLoanDiffCaption}</div>
        </div>
        <div class="hero-nav-col">
          <div class="hero-label-row">
            <span class="hero-label">${brokerPrefix}投資部位淨值 (Portfolio NAV)</span>
            <button type="button" class="leverage-help-btn" data-formula-help="investNav" title="查看投資部位淨值計算公式" aria-label="投資部位淨值計算說明">?</button>
          </div>
          <div class="hero-nav-secondary num">${mMoney(formatCurrencyTwd(m.investNavTwd))}</div>
          <div class="hero-nav-caption num">證券/期貨現金 ${mMoney(formatCompactTwd(m.investAvailableCashTwd))}${m.usdInvestCashUsd > 0 ? `（含 ${mMoney(formatCurrencyUsd(m.usdInvestCashUsd, 2))}）` : ''}</div>
        </div>
      </div>
    `;
  } else if (state.dashboardMarket === 'US') {
    heroMainBlock = `
      <div class="hero-nav-dual">
        <div class="hero-nav-col">
          <div class="hero-label-row">
            <span class="hero-label">${brokerPrefix}美股帳戶資產淨值 (USD)</span>
            <button type="button" class="leverage-help-btn" data-formula-help="totalNav" title="查看美股帳戶資產淨值計算公式" aria-label="美股帳戶資產淨值計算說明">?</button>
          </div>
          <div class="hero-nav-primary num">${mMoney(formatCurrencyUsd(m.usAccountNavUsd, 2))}</div>
          <div class="hero-nav-caption num">≈ ${mMoney(formatCurrencyTwd(m.usAccountNavTwd))}｜可用現金 ${mMoney(formatCurrencyUsd(m.usAccountCashUsd, 2))}${m.usAccountDebtUsd > 0 ? ` − 負債 ${mMoney(formatCurrencyUsd(m.usAccountDebtUsd, 2))}` : ''}</div>
        </div>
        <div class="hero-nav-col">
          <div class="hero-label-row">
            <span class="hero-label">${brokerPrefix}美股投資部位淨值</span>
            <button type="button" class="leverage-help-btn" data-formula-help="investNav" title="查看美股投資部位淨值計算公式" aria-label="美股投資部位淨值計算說明">?</button>
          </div>
          <div class="hero-nav-secondary num">${mMoney(formatCurrencyUsd(m.usNetUsd, 2))}</div>
          <div class="hero-nav-caption num">≈ ${mMoney(formatCurrencyTwd(m.usNetTwd))}</div>
        </div>
      </div>
    `;
  } else {
    heroMainBlock = `
      <div class="hero-nav-dual">
        <div class="hero-nav-col">
          <div class="hero-label-row">
            <span class="hero-label">${brokerPrefix}台股帳戶資產淨值 (TWD)</span>
            <button type="button" class="leverage-help-btn" data-formula-help="totalNav" title="查看全資產淨值計算公式" aria-label="全資產淨值計算說明">?</button>
          </div>
          <div class="hero-nav-primary num">${mMoney(formatCurrencyTwd(m.twAccountNavTwd))}</div>
          <div class="hero-nav-caption num">${m.twBrokerLoanTwd > 0 ? `含銀行活存 ${mMoney(formatCompactTwd(m.twBankCashTwd))} − 貸款 ${mMoney(formatCompactTwd(m.twBrokerLoanTwd))}` : `含可用現金 ${mMoney(formatCompactTwd(m.twAccountCashTwd))}`}</div>
        </div>
        <div class="hero-nav-col">
          <div class="hero-label-row">
            <span class="hero-label">${brokerPrefix}台股投資部位淨值</span>
            <button type="button" class="leverage-help-btn" data-formula-help="investNav" title="查看投資部位淨值計算公式" aria-label="投資部位淨值計算說明">?</button>
          </div>
          <div class="hero-nav-secondary num">${mMoney(formatCurrencyTwd(m.twNetTwd))}</div>
          <div class="hero-nav-caption num">證券/期貨現金 ${mMoney(formatCompactTwd(m.twInvestCashTwd))}</div>
        </div>
      </div>
    `;
  }

  const vp = m.unrealizedViewPrefs || getUnrealizedViewPrefs();
  const heroPnlPct = m.displayUsdPrimary ? m.displayUnrealizedPnlUsdPct : m.displayUnrealizedPnlPct;
  const unrealizedHeroDisplay = m.displayUsdPrimary
    ? `${mMoney(formatSignedCurrencyUsd(m.displayUnrealizedPnlUsd, 2))} (${formatSignedPct(heroPnlPct)}) <span class="usd-sub-twd">(${mMoney(formatSignedCurrencyTwd(m.displayUnrealizedPnlTwd))})</span>`
    : `${mMoney(formatSignedCurrencyTwd(m.displayUnrealizedPnlTwd))} (${formatSignedPct(heroPnlPct)})`;
  const dividendHeroDisplay = m.displayUsdPrimary
    ? (vp.includeDividend
        ? `${mMoney(`+${formatCurrencyUsd(m.displayDividendUsd, 2)}`)}（已計入上方未實現損益）`
        : `${mMoney(`+${formatCurrencyUsd(m.displayDividendUsd, 2)}`)}（含息總未實現：<strong class="num ${m.displayUnrealizedWithDivTwd > 0 ? 'text-up' : m.displayUnrealizedWithDivTwd < 0 ? 'text-down' : ''}">${mMoney(formatSignedCurrencyUsd(m.displayUnrealizedWithDivUsd, 2))}</strong>）`)
    : (vp.includeDividend
        ? `${mMoney(`+${formatCurrencyTwd(m.displayDividendTwd)}`)}（已計入上方未實現損益）`
        : `${mMoney(`+${formatCurrencyTwd(m.displayDividendTwd)}`)}（含息總未實現：<strong class="num ${m.displayUnrealizedWithDivTwd > 0 ? 'text-up' : m.displayUnrealizedWithDivTwd < 0 ? 'text-down' : ''}">${mMoney(formatSignedCurrencyTwd(m.displayUnrealizedWithDivTwd))}</strong>）`);

  document.getElementById('dashboard-hero-cards').innerHTML = `
    <div class="hero-nav-card">
      <div class="hero-top">
        <div style="flex:1;min-width:0;">
          ${heroMainBlock}
          <div class="hero-subline">
            <span>未實現損益：<strong class="num ${pnlClass}">${unrealizedHeroDisplay}</strong></span>
          </div>
          <div class="hero-pnl-controls">
            <div class="segmented-row pnl-seg-group" role="group" aria-label="首頁除權息顯示模式">
              <button type="button" class="seg-btn ${vp.includeDividend ? 'active' : ''}" data-pnl-include-dividend="1">含息</button>
              <button type="button" class="seg-btn ${!vp.includeDividend ? 'active' : ''}" data-pnl-include-dividend="0">不含息</button>
            </div>
            <div class="segmented-row pnl-seg-group" role="group" aria-label="首頁稅費顯示模式">
              <button type="button" class="seg-btn ${vp.includeFeeTax ? 'active' : ''}" data-pnl-include-fee-tax="1">含稅費</button>
              <button type="button" class="seg-btn ${!vp.includeFeeTax ? 'active' : ''}" data-pnl-include-fee-tax="0">不含稅費</button>
            </div>
          </div>
          <div class="hero-mode-caption">
            <span>${escapeHtml(m.unrealizedModeCaption || getUnrealizedModeCaption(vp))}</span>
            ${(vp.includeFeeTax && !m.displayUsdPrimary) ? `<button type="button" class="unrealized-mode-chip" data-cycle-unrealized-fee-mode="1" title="點擊切換未實現賣出手續費折數對照模式">${escapeHtml(m.unrealizedFeeModeLabel || '各券商折數')} ↻</button>` : ''}
          </div>
          ${(m.displayDividendTwd || 0) > 0 ? `
            <div class="hero-dividend-subline">
              ${vp.includeDividend ? '已計入持股除權息：' : '累計持股除權息：'}<strong class="num text-up">${dividendHeroDisplay}</strong>
            </div>
          ` : ''}
        </div>
        <div class="leverage-pill ${levClass}">
          <span class="leverage-num num ${levTextClass}">${lev.toFixed(2)}x</span>
          <div class="leverage-caption-row">
            <span class="leverage-caption">槓桿倍數</span>
            <button id="btn-leverage-help" type="button" class="leverage-help-btn" data-formula-help="leverage" title="查看槓桿倍數計算公式" aria-label="槓桿倍數計算說明">?</button>
          </div>
        </div>
      </div>
      <div class="leverage-meter">
        <div class="meter-track">
          <div class="meter-fill" style="width:${meterPct.toFixed(1)}%;background:${meterColor};"></div>
        </div>
      </div>
    </div>

    <div class="market-summary-grid">
      <button type="button" class="market-summary-card ${state.dashboardMarket === 'TW' ? 'is-active' : ''}" data-dash-market="TW">
        <div class="market-summary-head">
          <span class="market-summary-title">🇹🇼 台股帳戶</span>
          <span class="market-summary-badge">TWD</span>
        </div>
        <div class="market-summary-nav-block">
          <div class="market-summary-nav-label">資產淨值</div>
          <div class="market-summary-nav-val num">${mMoney(formatCurrencyTwd(m.twAccountNavTwd))}</div>
          <div class="market-summary-fx-sub num">${(m.twBankCashTwd !== 0 || m.twBrokerLoanTwd !== 0) ? `投資部位 ${mMoney(formatCompactTwd(m.twNetTwd))}` : `含現金 ${mMoney(formatCompactTwd(m.twAccountCashTwd))}`}</div>
        </div>
        <div class="market-summary-rows">
          <div class="market-summary-row">
            <span>市值 / 現金</span>
            <span class="num">${mMoney(formatCompactTwd(m.twHoldingsEquityTwd))} / ${mMoney(formatCompactTwd(m.twAccountCashTwd))}</span>
          </div>
          <div class="market-summary-row">
            <span>未實現損益</span>
            <span class="num ${m.twUnrealizedNetPnlTwd > 0 ? 'text-up' : m.twUnrealizedNetPnlTwd < 0 ? 'text-down' : ''}">${mMoney(formatSignedCurrencyTwd(m.twUnrealizedNetPnlTwd))} (${formatSignedPct(m.twUnrealizedPnlPct)})</span>
          </div>
        </div>
      </button>

      <button type="button" class="market-summary-card ${state.dashboardMarket === 'US' ? 'is-active' : ''}" data-dash-market="US">
        <div class="market-summary-head">
          <span class="market-summary-title">🇺🇸 美股帳戶</span>
          <span class="market-summary-badge is-usd">USD</span>
        </div>
        <div class="market-summary-nav-block">
          <div class="market-summary-nav-label">資產淨值</div>
          <div class="market-summary-nav-val num">${mMoney(formatCurrencyUsd(m.usAccountNavUsd, 2))}</div>
          <div class="market-summary-fx-sub num">≈ ${mMoney(formatCurrencyTwd(m.usAccountNavTwd))}</div>
        </div>
        <div class="market-summary-rows">
          <div class="market-summary-row">
            <span>市值 / 現金</span>
            <span class="num">${mMoney(formatCurrencyUsd(m.usHoldingsEquityUsd, 2))} / ${mMoney(formatCurrencyUsd(m.usAccountCashUsd, 2))}</span>
          </div>
          <div class="market-summary-row">
            <span>未實現損益</span>
            <span class="num ${m.usUnrealizedPnlUsd > 0 ? 'text-up' : m.usUnrealizedPnlUsd < 0 ? 'text-down' : ''}">${mMoney(formatSignedCurrencyUsd(m.usUnrealizedPnlUsd, 2))} (${formatSignedPct(m.usUnrealizedPnlPct)})</span>
          </div>
        </div>
      </button>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">台／美資產淨值結算</div>
        <div class="kpi-val num" style="font-size:14.5px;">台 ${mMoney(formatCompactTwd(m.twAccountNavTwd))}</div>
        <div class="kpi-sub num">美 ${mMoney(formatCurrencyUsd(m.usAccountNavUsd, 2))} (${mMoney(formatCompactTwd(m.usAccountNavTwd))})</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">總持倉曝險市值</div>
        <div class="kpi-val kpi-exposure-val num">${m.displayUsdPrimary ? mMoney(formatCurrencyUsd(m.displayExposureUsd, 2)) : mMoney(formatCurrencyTwd(Math.round(m.totalExposureTwd)))}</div>
        <div class="kpi-sub num">${m.displayUsdPrimary ? `≈ ${mMoney(formatCurrencyTwd(Math.round(m.totalExposureTwd)))}` : '含股票＋期權名目曝險'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">總負債 (貸款＋融資＋質押)</div>
        <div class="kpi-val num ${m.totalDebtAll > 0 ? 'text-warn' : ''}">${mMoney(formatCompactTwd(m.totalDebtAll))}</div>
        <div class="kpi-sub">貸款 ${mMoney(formatCompactTwd(m.totalBrokerLoan))} / 融質 ${mMoney(formatCompactTwd(m.totalMarginDebtAll + m.totalPledgeLoanAll))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">預估月利息 / 已實現</div>
        <div class="kpi-val num ${m.totalMonthlyInterest > 0 ? 'text-danger' : ''}">${mMoney(formatCurrencyTwd(m.totalMonthlyInterest))}</div>
        <div class="kpi-sub num">累計已實現 ${mMoney(formatSignedCurrencyTwd(m.totalRealizedPnL))}</div>
      </div>
    </div>
  `;

  renderNavHistoryChartCard(m);

  // 2. 台美股報酬率對比 7_比較基準設定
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

  const periodRanges = getPeriodDateRanges(state.dashboard.navHistory || []);
  const periods = [
    { key: 'mtd', title: '當月報酬 (MTD)', shortTitle: '當月報酬', benchCol: '當月報酬%', range: periodRanges.mtd.label },
    { key: 'qtd', title: '當季報酬 (QTD)', shortTitle: '當季報酬', benchCol: '當季報酬%', range: periodRanges.qtd.label },
    { key: 'ytd', title: '當年報酬 (YTD)', shortTitle: '當年報酬', benchCol: '當年報酬%', range: periodRanges.ytd.label },
  ];

  const showTwRow = state.dashboardMarket === 'ALL' || state.dashboardMarket === 'TW';
  const showUsRow = state.dashboardMarket === 'ALL' || state.dashboardMarket === 'US';

  const kpiStripHtml = `
    <div class="returns-kpi-strip">
      ${periods.map((p) => {
        const primaryVal = showTwRow ? returnsData.tw[p.key] : returnsData.us[p.key];
        const primaryCls = primaryVal > 0 ? 'text-up' : primaryVal < 0 ? 'text-down' : '';
        const primaryLabel = showTwRow ? formatSignedPct(returnsData.tw[p.key]) : formatSignedPct(returnsData.us[p.key]);
        const subText = (showTwRow && showUsRow) ? `美 ${formatSignedPct(returnsData.us[p.key])}` : (showTwRow ? '台股帳戶' : '美股帳戶');
        return `
          <div class="returns-kpi-card">
            <div>
              <div class="returns-kpi-title">${p.shortTitle}</div>
              <div class="returns-kpi-date">${escapeHtml(p.range)}</div>
            </div>
            <div class="returns-kpi-vals">
              <div class="returns-kpi-main ${primaryCls}">${primaryLabel}</div>
              <div class="returns-kpi-sub">${subText}</div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  document.getElementById('dashboard-returns-card').innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">台美股報酬率 vs. 比較基準</h2>
        <p class="card-subtitle">自由增減對照指數，台股與美股分開計算</p>
      </div>
      <button id="btn-manage-benchmarks" type="button" class="btn btn-secondary btn-sm">＋ 管理追蹤基準</button>
    </div>
    ${kpiStripHtml}
    ${periods
      .map((p) => {
        const filteredBenches = benchmarks.filter(
          (b) => state.dashboardMarket === 'ALL' || (isUSMarket(b.市場別) ? state.dashboardMarket === 'US' : state.dashboardMarket === 'TW')
        );
        return `
          <div class="period-compare-group">
            <div class="period-compare-head"><span>${p.title}</span><span class="period-compare-date">${escapeHtml(p.range)}</span></div>
            ${showTwRow ? renderBar('台股帳戶', returnsData.tw[p.key], 'tw') : ''}
            ${showUsRow ? renderBar('美股帳戶', returnsData.us[p.key], 'us') : ''}
            ${filteredBenches.map((b) => renderBar(b.顯示名稱 || b.代號, toNum(b[p.benchCol]), 'bench')).join('')}
          </div>
        `;
      })
      .join('')}
    ${buildCustomReturnPanelHtml(state.dashboard.navHistory || [], state.dashboardMarket, benchmarks)}
  `;

  // 3. Percento 全資產配置圓餅圖（股票部位 vs 現金存款 vs 負債槓桿）+ 前五大部位
  const investVal = Math.max(0, m.investEquityTwd);
  const cashVal = Math.max(0, m.totalAvailableCashTwd);
  const debtVal = Math.max(0, m.totalDebtAll);
  const totalStructure = investVal + cashVal + debtVal;

  const pInvest = totalStructure > 0 ? (investVal / totalStructure) * 100 : 0;
  const pCash = totalStructure > 0 ? (cashVal / totalStructure) * 100 : 0;
  const pDebt = totalStructure > 0 ? (debtVal / totalStructure) * 100 : 0;

  const deg1 = (pInvest / 100) * 360;
  const deg2 = deg1 + (pCash / 100) * 360;
  const donutGradient = totalStructure > 0
    ? `conic-gradient(#38bdf8 0deg ${deg1.toFixed(1)}deg, #2dd4bf ${deg1.toFixed(1)}deg ${deg2.toFixed(1)}deg, #f59e0b ${deg2.toFixed(1)}deg 360deg)`
    : 'conic-gradient(rgba(148,163,184,0.2) 0deg 360deg)';

  const topHoldings = [...m.enrichedHoldings]
    .sort((a, b) => b._marketValueTwd - a._marketValueTwd)
    .slice(0, 5);
  const navBase = m.displayNavTwd > 0 ? m.displayNavTwd : m.totalExposureTwd;

  document.getElementById('dashboard-allocation-card').innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">全資產結構分佈 (Percento)</h2>
        <p class="card-subtitle">投資部位 vs. 現金存款 vs. 負債槓桿</p>
      </div>
      <button type="button" class="btn btn-xray-shortcut btn-xs" data-jump-xray="1">配置分析 →</button>
    </div>

    <div class="asset-donut-wrap">
      <div class="asset-donut" style="background:${donutGradient};">
        <div class="asset-donut-center">
          <span class="text-muted">投資佔比</span>
          <strong class="num" style="font-size:13px;">${pInvest.toFixed(0)}%</strong>
        </div>
      </div>
      <div class="asset-donut-legend">
        <div class="asset-legend-row">
          <span><span class="legend-dot stack-invest"></span> 股票／期權部位</span>
          <strong class="num">${mMoney(formatCompactTwd(investVal))} (${pInvest.toFixed(1)}%)</strong>
        </div>
        <div class="asset-legend-row">
          <span><span class="legend-dot stack-cash"></span> 現金與活存餘額</span>
          <strong class="num">${mMoney(formatCompactTwd(cashVal))} (${pCash.toFixed(1)}%)</strong>
        </div>
        <div class="asset-legend-row">
          <span><span class="legend-dot stack-debt"></span> 貸款、融資與質押負債</span>
          <strong class="num text-warn">${mMoney(formatCompactTwd(debtVal))} (${pDebt.toFixed(1)}%)</strong>
        </div>
      </div>
    </div>

    <div class="stacked-bar">
      <div class="stack-invest" style="width:${pInvest.toFixed(1)}%"></div>
      <div class="stack-cash" style="width:${pCash.toFixed(1)}%"></div>
      <div class="stack-debt" style="width:${pDebt.toFixed(1)}%"></div>
    </div>

    ${
      topHoldings.length === 0
        ? '<div class="empty-state">尚未新增任何持股或部位</div>'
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
                    <span>${mMoney(formatCompactTwd(h._marketValueTwd))}</span>
                    <span class="badge badge-neutral">${weight.toFixed(1)}%</span>
                  </div>
                </div>
              `;
            })
            .join('')
    }
  `;

  // 4. 可勾選今日智慧單與維持率提醒（勾選後畫刪除線並移至最下方）
  const alerts = buildSmartOrderAlerts(m.enrichedHoldings, m.brokerSnaps);
  const doneCount = alerts.filter((a) => a.checked).length;

  document.getElementById('dashboard-alerts-card').innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">今日智慧單與維持率提醒</h2>
        <p class="card-subtitle">勾選已完成項目將加上刪除線並移至最下方（當日記憶不重置）</p>
      </div>
      <span class="badge badge-neutral">${doneCount} / ${alerts.length} 已處理</span>
    </div>
    ${
      alerts.length === 0
        ? '<div class="empty-state">目前無觸發智慧單或維持率警戒的部位。</div>'
        : `<div class="alert-list">
            ${alerts
              .map(
                (a) => `
              <div class="alert-item alert-${a.type} ${a.checked ? 'is-checked' : ''}">
                <label class="alert-left">
                  <input type="checkbox" class="alert-checkbox" data-alert-check="${escapeHtml(a.alertId)}" ${a.checked ? 'checked' : ''} />
                  <div>
                    <div class="alert-title">${escapeHtml(a.title)}</div>
                    <div class="alert-desc">${escapeHtml(a.desc)}</div>
                  </div>
                </label>
                ${
                  a.brokerForPledge
                    ? `<button type="button" class="btn btn-secondary btn-sm" data-manage-pledge="${escapeHtml(a.brokerForPledge)}">質押</button>`
                    : `<button type="button" class="btn btn-secondary btn-sm" data-jump-strategy="${escapeHtml(a.holdingId)}">試算</button>`
                }
              </div>`
              )
              .join('')}
          </div>`
    }
  `;
}

// ============================ 資產走勢折線圖 & 歷史時光機 ============================

function getNormalizedNavSeries(liveMetrics = null) {
  const byDate = new Map();
  (state.dashboard.navHistory || []).forEach((r) => {
    const dt = normalizeDateStr(r.日期);
    if (!dt) return;
    const totalNav = toNum(r.全資產淨值TWD) ?? toNum(r.合併總淨值TWD) ?? toNum(r.總淨值TWD);
    const investNav = toNum(r.投資部位淨值TWD);
    if (totalNav === null && investNav === null && toNum(r.台股淨值TWD) === null && toNum(r.美股淨值TWD) === null) return;
    const resolvedTotal = totalNav ?? ((toNum(r.台股淨值TWD) || 0) + (toNum(r.美股淨值TWD) || 0));
    byDate.set(dt, {
      ...r,
      _date: dt,
      _isLive: false,
      合併總淨值TWD: resolvedTotal,
      全資產淨值TWD: resolvedTotal,
      投資部位淨值TWD: investNav ?? resolvedTotal,
    });
  });

  const today = formatDateToday();
  const hasAnyAccountOrHolding = (state.dashboard.funds || []).length > 0 || (state.dashboard.holdings || []).length > 0;
  if (!byDate.has(today) && (hasAnyAccountOrHolding || byDate.size > 0)) {
    const fullLive = (liveMetrics && state.dashboardBroker === 'ALL' && state.dashboardMarket === 'ALL')
      ? liveMetrics
      : computePortfolioMetrics('ALL', 'ALL');
    byDate.set(today, {
      日期: today,
      _date: today,
      _isLive: true,
      合併總淨值TWD: Math.round(fullLive.totalNetWorthTwd),
      全資產淨值TWD: Math.round(fullLive.totalNetWorthTwd),
      投資部位淨值TWD: Math.round(fullLive.investNavTwd),
      台股淨值TWD: Math.round(fullLive.twNetTwd),
      美股淨值USD: roundTo(fullLive.usNetUsd, 2),
      美股淨值TWD: Math.round(fullLive.usNetTwd),
      總投入本金: Math.round(fullLive.totalPrincipalAssetAccounts),
      總持股曝險市值: Math.round(fullLive.totalExposureTwd),
      槓桿倍數: roundTo(fullLive.leverageRatio, 2),
      預估月利息: Math.round(fullLive.totalMonthlyInterest),
    });
  }

  return Array.from(byDate.values()).sort((a, b) => (a._date < b._date ? -1 : a._date > b._date ? 1 : 0));
}

function shiftDateDays(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function filterNavSeriesByRange(series, range) {
  if (!series || series.length === 0 || range === 'ALL') return series || [];
  const latestDate = series[series.length - 1]._date;
  let cutoff = '';
  if (range === '1M') cutoff = shiftDateDays(latestDate, -30);
  else if (range === '3M') cutoff = shiftDateDays(latestDate, -90);
  else if (range === '6M') cutoff = shiftDateDays(latestDate, -180);
  else if (range === 'YTD') cutoff = `${latestDate.slice(0, 4)}-01-01`;
  else if (range === '1Y') cutoff = shiftDateDays(latestDate, -365);

  if (!cutoff) return series;
  let firstIdx = series.findIndex((r) => r._date >= cutoff);
  if (firstIdx === -1) return series.slice(-Math.min(2, series.length));
  const filtered = series.slice(firstIdx);
  if (filtered.length < 2 && firstIdx > 0) {
    return series.slice(firstIdx - 1);
  }
  return filtered;
}

function getNavMetricValue(row, metric) {
  if (!row) return 0;
  if (metric === 'invest') return toNum(row.投資部位淨值TWD) ?? toNum(row.全資產淨值TWD) ?? toNum(row.合併總淨值TWD) ?? 0;
  if (metric === 'tw') return toNum(row.台股淨值TWD) ?? 0;
  if (metric === 'us') return toNum(row.美股淨值TWD) ?? 0;
  if (metric === 'exposure') return toNum(row.總持股曝險市值) ?? 0;
  if (metric === 'leverage') return toNum(row.槓桿倍數) ?? 0;
  return toNum(row.全資產淨值TWD) ?? toNum(row.合併總淨值TWD) ?? toNum(row.總淨值TWD) ?? 0;
}

function findNearestNavRecord(series, targetDate) {
  if (!series || series.length === 0) return null;
  if (!targetDate) return series[series.length - 1];
  const exact = series.find((r) => r._date === targetDate);
  if (exact) return exact;
  let bestBefore = null;
  for (let i = 0; i < series.length; i++) {
    if (series[i]._date <= targetDate) bestBefore = series[i];
    else break;
  }
  return bestBefore || series[0];
}

function formatNavMetricDisplay(val, metric) {
  if (metric === 'leverage') return `${Number(val || 0).toFixed(2)}x`;
  return mMoney(formatCurrencyTwd(val));
}

function formatNavAxisLabel(val, metric) {
  if (metric === 'leverage') return `${Number(val || 0).toFixed(2)}x`;
  return mMoney(formatCompactTwd(val));
}

function renderNavSnapshotInspector(record, latestRecord) {
  const container = document.getElementById('nav-snapshot-inspector');
  if (!container || !record) return;

  const combined = toNum(record.全資產淨值TWD) ?? toNum(record.合併總淨值TWD) ?? toNum(record.總淨值TWD) ?? 0;
  const investNav = toNum(record.投資部位淨值TWD);
  const tw = toNum(record.台股淨值TWD);
  const usTwd = toNum(record.美股淨值TWD);
  const usUsd = toNum(record.美股淨值USD);
  const principal = toNum(record.總投入本金);
  const exposure = toNum(record.總持股曝險市值);
  const lev = toNum(record.槓桿倍數);
  const interest = toNum(record.預估月利息);

  const latestCombined = latestRecord ? (toNum(latestRecord.全資產淨值TWD) ?? toNum(latestRecord.合併總淨值TWD) ?? toNum(latestRecord.總淨值TWD) ?? 0) : combined;
  const diffFromThenToNow = latestCombined - combined;
  const diffPctFromThen = combined > 0 ? (diffFromThenToNow / combined) * 100 : 0;
  const isSameAsLatest = latestRecord && record._date === latestRecord._date;

  const showNearestNote = Boolean(state.navLookupRequestedDate && state.navLookupRequestedDate !== record._date);

  container.innerHTML = `
    <div class="nav-inspector-head">
      <div class="nav-inspector-date-row">
        <span class="nav-inspector-date num">📅 ${escapeHtml(record._date)}</span>
        <span class="badge ${record._isLive ? 'badge-holding' : 'badge-neutral'}">${record._isLive ? '今日即時推算' : '歷史收盤快照'}</span>
        ${
          !isSameAsLatest
            ? `<span class="badge ${diffFromThenToNow >= 0 ? 'text-up' : 'text-down'}">至今 ${mMoney(formatSignedCurrencyTwd(diffFromThenToNow))} (${formatSignedPct(diffPctFromThen)})</span>`
            : ''
        }
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-edit-nav-date="${escapeHtml(record._date)}">
        ${record._isLive ? '💾 存成今日快照' : '✏️ 編輯此日'}
      </button>
    </div>

    ${
      showNearestNote
        ? `<div class="nav-nearest-note">ℹ️ 查無 ${escapeHtml(state.navLookupRequestedDate)} 當日紀錄，已自動顯示最接近交易日 ${escapeHtml(record._date)}</div>`
        : ''
    }

    <div class="nav-inspector-grid">
      <div class="nav-inspector-cell">
        <div class="nav-inspector-label">全資產 / 投資部位淨值</div>
        <div class="nav-inspector-val num">${mMoney(formatCompactTwd(combined))} / ${investNav !== null ? mMoney(formatCompactTwd(investNav)) : '--'}</div>
      </div>
      <div class="nav-inspector-cell">
        <div class="nav-inspector-label">台股 / 美股部位淨值</div>
        <div class="nav-inspector-val num">${tw !== null ? mMoney(formatCompactTwd(tw)) : '--'} / ${usTwd !== null ? mMoney(formatCompactTwd(usTwd)) : (usUsd !== null ? mMoney(`$${formatNum(usUsd, 0)}`) : '--')}</div>
      </div>
      <div class="nav-inspector-cell">
        <div class="nav-inspector-label">總投入本金 / 槓桿</div>
        <div class="nav-inspector-val num">${principal !== null ? mMoney(formatCompactTwd(principal)) : '--'} ・ ${lev !== null ? `${lev.toFixed(2)}x` : '--'}</div>
      </div>
      <div class="nav-inspector-cell">
        <div class="nav-inspector-label">曝險市值 / 月利息</div>
        <div class="nav-inspector-val num">${exposure !== null ? mMoney(formatCompactTwd(exposure)) : '--'} ・ ${interest !== null ? mMoney(formatCurrencyTwd(interest)) : '--'}</div>
      </div>
    </div>
  `;
}

function renderNavHistoryChartCard(liveMetrics = null) {
  const card = document.getElementById('dashboard-nav-chart-card');
  if (!card) return;

  const series = getNormalizedNavSeries(liveMetrics);
  if (series.length === 0) {
    state._navChartMeta = null;
    card.innerHTML = `
      <div class="card-header-row">
        <div>
          <h2 class="card-title">資產走勢與歷史查詢</h2>
          <p class="card-subtitle">每日自動結算並累積「3_每日淨值紀錄」，支援任意歷史日期回查</p>
        </div>
        <button id="btn-add-nav-snapshot" type="button" class="btn btn-secondary btn-sm">＋ 補登紀錄</button>
      </div>
      <div class="empty-state">尚無歷史淨值快照，請先建立帳戶、執行刷新或手動補登歷史紀錄。</div>
    `;
    return;
  }

  const filtered = filterNavSeriesByRange(series, state.navChartRange);
  const metric = state.navChartMetric || 'combined';
  const latestRec = series[series.length - 1];

  let activeRec = state.navSelectedDate
    ? series.find((r) => r._date === state.navSelectedDate) || findNearestNavRecord(series, state.navSelectedDate)
    : latestRec;

  // 若切換區間後目前焦點不在區間內且非明確搜尋過去日期，回到區間最新一筆
  if (!state.navLookupRequestedDate && !filtered.some((r) => r._date === activeRec._date)) {
    activeRec = filtered[filtered.length - 1];
    state.navSelectedDate = activeRec._date;
  }

  const ranges = [
    { key: '1M', label: '1M' },
    { key: '3M', label: '3M' },
    { key: '6M', label: '6M' },
    { key: 'YTD', label: 'YTD' },
    { key: '1Y', label: '1Y' },
    { key: 'ALL', label: '全部' },
  ];

  const metrics = [
    { key: 'combined', label: '全資產淨值' },
    { key: 'invest', label: '投資部位淨值' },
    { key: 'tw', label: '台股淨值' },
    { key: 'us', label: '美股淨值' },
    { key: 'exposure', label: '曝險市值' },
    { key: 'leverage', label: '槓桿倍數' },
  ];

  // 區間統計
  const firstF = filtered[0];
  const lastF = filtered[filtered.length - 1];
  const vals = filtered.map((r) => getNavMetricValue(r, metric));
  const firstVal = vals[0];
  const lastVal = vals[vals.length - 1];
  const periodDelta = lastVal - firstVal;
  const periodPct = firstVal > 0 && metric !== 'leverage' ? (periodDelta / firstVal) * 100 : null;
  const periodHigh = Math.max(...vals);
  const periodLow = Math.min(...vals);

  const principals = (metric === 'combined' || metric === 'invest')
    ? filtered.map((r) => toNum(r.總投入本金)).filter((v) => v !== null && v > 0)
    : [];

  const allYVals = vals.concat(principals);
  let yMin = Math.min(...allYVals);
  let yMax = Math.max(...allYVals);
  if (yMax === yMin) {
    const pad = metric === 'leverage' ? 0.15 : Math.max(10000, Math.abs(yMin) * 0.06);
    yMin -= pad;
    yMax += pad;
  } else {
    const span = yMax - yMin;
    yMin -= span * 0.08;
    yMax += span * 0.08;
  }

  const W = 640;
  const H = 220;
  const padL = 58;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xForIdx = (i) => (filtered.length === 1 ? padL + plotW / 2 : padL + (i / (filtered.length - 1)) * plotW);
  const yForVal = (v) => padT + ((yMax - v) / (yMax - yMin)) * plotH;

  const points = filtered.map((r, i) => ({
    idx: i,
    date: r._date,
    val: vals[i],
    svgX: roundTo(xForIdx(i), 2),
    svgY: roundTo(yForVal(vals[i]), 2),
  }));

  state._navChartMeta = { series, filtered, points };

  const lineCoords = points.map((p) => `${p.svgX},${p.svgY}`).join(' ');
  const areaPath = points.length >= 2
    ? `M ${points[0].svgX},${padT + plotH} L ${points.map((p) => `${p.svgX},${p.svgY}`).join(' L ')} L ${points[points.length - 1].svgX},${padT + plotH} Z`
    : '';

  const principalPoints = principals.length >= 2
    ? filtered
        .map((r, i) => {
          const pv = toNum(r.總投入本金);
          return pv !== null && pv > 0 ? `${roundTo(xForIdx(i), 2)},${roundTo(yForVal(pv), 2)}` : null;
        })
        .filter(Boolean)
        .join(' ')
    : '';

  // 水平格線 (4 條)
  const gridRows = [0, 0.333, 0.666, 1].map((t) => {
    const y = roundTo(padT + t * plotH, 2);
    const v = yMax - t * (yMax - yMin);
    return { y, label: formatNavAxisLabel(v, metric) };
  });

  // X 軸日期標籤（首 / 中 / 尾）
  const xLabelIndices = filtered.length === 1
    ? [0]
    : filtered.length === 2
      ? [0, 1]
      : [0, Math.floor((filtered.length - 1) / 2), filtered.length - 1];

  // 找出焦點在 SVG 上的位置（若不在當前 filtered 內，鎖定到最近點視覺）
  const activePoint = points.find((p) => p.date === activeRec._date) || points[points.length - 1];
  const activeSeriesIdx = series.findIndex((r) => r._date === activeRec._date);
  const canPrev = activeSeriesIdx > 0;
  const canNext = activeSeriesIdx !== -1 && activeSeriesIdx < series.length - 1;

  const deltaClass = metric === 'leverage'
    ? 'text-primary'
    : periodDelta > 0
      ? 'text-up'
      : periodDelta < 0
        ? 'text-down'
        : 'text-muted';
  const deltaText = metric === 'leverage'
    ? `${periodDelta >= 0 ? '+' : ''}${periodDelta.toFixed(2)}x`
    : `${mMoney(formatSignedCurrencyTwd(periodDelta))}${periodPct !== null ? ` (${formatSignedPct(periodPct)})` : ''}`;

  card.innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">資產走勢與歷史查詢</h2>
        <p class="card-subtitle">
          拖曳或點擊曲線切換日期，亦可輸入過去日期回查資產狀態
          ${state.dashboardBroker !== 'ALL' ? '（圖表依全帳戶每日淨值紀錄繪製）' : ''}
        </p>
      </div>
      <button id="btn-add-nav-snapshot" type="button" class="btn btn-secondary btn-sm">＋ 補登紀錄</button>
    </div>

    <div class="nav-chart-toolbar">
      <div class="nav-pill-group" role="tablist" aria-label="走勢圖時間區間">
        ${ranges
          .map(
            (r) =>
              `<button type="button" class="nav-pill-btn ${state.navChartRange === r.key ? 'active' : ''}" data-nav-range="${r.key}">${r.label}</button>`
          )
          .join('')}
      </div>
      <div class="nav-pill-group" role="tablist" aria-label="走勢圖指標切換">
        ${metrics
          .map(
            (mt) =>
              `<button type="button" class="nav-pill-btn ${metric === mt.key ? 'active' : ''}" data-nav-metric="${mt.key}">${mt.label}</button>`
          )
          .join('')}
      </div>
    </div>

    <div class="nav-period-summary">
      <div class="nav-period-summary-main">
        <span class="text-muted num">${escapeHtml(firstF._date)} → ${escapeHtml(lastF._date)}（${filtered.length} 筆）</span>
        <strong class="num ${deltaClass}">區間變動 ${deltaText}</strong>
      </div>
      <div class="nav-period-summary-hl num">
        <span>高 ${formatNavMetricDisplay(periodHigh, metric)}</span>
        <span>低 ${formatNavMetricDisplay(periodLow, metric)}</span>
      </div>
    </div>

    <div class="nav-chart-stage">
      <svg class="nav-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="資產走勢折線圖">
        <defs>
          <linearGradient id="navAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.28"></stop>
            <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.01"></stop>
          </linearGradient>
        </defs>

        ${gridRows
          .map(
            (g) => `
          <line class="nav-svg-grid" x1="${padL}" y1="${g.y}" x2="${W - padR}" y2="${g.y}"></line>
          <text class="nav-svg-axis-text" x="${padL - 6}" y="${g.y + 3.5}" text-anchor="end">${escapeHtml(g.label)}</text>`
          )
          .join('')}

        ${areaPath ? `<path d="${areaPath}" fill="url(#navAreaGrad)"></path>` : ''}
        ${principalPoints ? `<polyline class="nav-svg-principal" points="${principalPoints}"></polyline>` : ''}
        ${points.length >= 2 ? `<polyline class="nav-svg-line" points="${lineCoords}"></polyline>` : ''}

        ${xLabelIndices
          .map((idx, pos) => {
            const p = points[idx];
            const anchor = pos === 0 && xLabelIndices.length > 1 ? 'start' : pos === xLabelIndices.length - 1 && xLabelIndices.length > 1 ? 'end' : 'middle';
            return `<text class="nav-svg-axis-text" x="${p.svgX}" y="${H - 7}" text-anchor="${anchor}">${escapeHtml(p.date.slice(5))}</text>`;
          })
          .join('')}

        <line id="nav-svg-crosshair" class="nav-svg-crosshair" x1="${activePoint.svgX}" y1="${padT}" x2="${activePoint.svgX}" y2="${padT + plotH}"></line>
        <circle id="nav-svg-halo" class="nav-svg-dot-halo" cx="${activePoint.svgX}" cy="${activePoint.svgY}" r="9"></circle>
        <circle id="nav-svg-dot" class="nav-svg-dot" cx="${activePoint.svgX}" cy="${activePoint.svgY}" r="4.5"></circle>

        <rect x="0" y="0" width="${W}" height="${H}" fill="transparent" data-nav-scrub="1"></rect>
      </svg>

      <div class="nav-chart-legend">
        <span>━ ${escapeHtml(metrics.find((mt) => mt.key === metric)?.label || '合併淨值')}${principalPoints ? '　┄ 總投入本金參考線' : ''}</span>
        <span>左右滑動或點擊圖表檢視單日細節</span>
      </div>
    </div>

    <div class="nav-lookup-bar">
      <div class="nav-lookup-date-wrap">
        <label for="nav-lookup-date">指定日期查詢</label>
        <input id="nav-lookup-date" type="date" class="input-control nav-date-input" value="${escapeHtml(activeRec._date)}" />
      </div>
      <div class="nav-step-btns">
        <button type="button" class="btn btn-secondary btn-sm" data-nav-step="-1" ${canPrev ? '' : 'disabled'}>◀ 前一筆</button>
        <button type="button" class="btn btn-secondary btn-sm" data-nav-step="1" ${canNext ? '' : 'disabled'}>後一筆 ▶</button>
        <button type="button" class="btn btn-secondary btn-sm" data-nav-step="latest" ${activeSeriesIdx === series.length - 1 ? 'disabled' : ''}>最新</button>
      </div>
    </div>

    <div id="nav-snapshot-inspector" class="nav-inspector-card"></div>
  `;

  renderNavSnapshotInspector(activeRec, latestRec);
}

function scrubNavChartAtClientX(clientX, svgEl) {
  const meta = state._navChartMeta;
  if (!meta || !meta.points || meta.points.length === 0 || !svgEl) return;

  const rect = svgEl.getBoundingClientRect();
  if (!rect.width) return;

  const svgX = ((clientX - rect.left) / rect.width) * 640;
  let best = meta.points[0];
  let bestDist = Math.abs(svgX - best.svgX);
  for (let i = 1; i < meta.points.length; i++) {
    const d = Math.abs(svgX - meta.points[i].svgX);
    if (d < bestDist) {
      bestDist = d;
      best = meta.points[i];
    }
  }

  if (state.navSelectedDate === best.date && !state.navLookupRequestedDate) return;

  state.navSelectedDate = best.date;
  state.navLookupRequestedDate = '';

  const cross = document.getElementById('nav-svg-crosshair');
  const halo = document.getElementById('nav-svg-halo');
  const dot = document.getElementById('nav-svg-dot');
  if (cross) {
    cross.setAttribute('x1', best.svgX);
    cross.setAttribute('x2', best.svgX);
  }
  if (halo) {
    halo.setAttribute('cx', best.svgX);
    halo.setAttribute('cy', best.svgY);
  }
  if (dot) {
    dot.setAttribute('cx', best.svgX);
    dot.setAttribute('cy', best.svgY);
  }

  const dateInput = document.getElementById('nav-lookup-date');
  if (dateInput) dateInput.value = best.date;

  const activeRec = meta.series.find((r) => r._date === best.date) || meta.filtered[best.idx];
  const latestRec = meta.series[meta.series.length - 1];
  renderNavSnapshotInspector(activeRec, latestRec);

  const activeIdx = meta.series.findIndex((r) => r._date === best.date);
  const prevBtn = document.querySelector('#dashboard-nav-chart-card [data-nav-step="-1"]');
  const nextBtn = document.querySelector('#dashboard-nav-chart-card [data-nav-step="1"]');
  const latestBtn = document.querySelector('#dashboard-nav-chart-card [data-nav-step="latest"]');
  if (prevBtn) prevBtn.disabled = activeIdx <= 0;
  if (nextBtn) nextBtn.disabled = activeIdx === -1 || activeIdx >= meta.series.length - 1;
  if (latestBtn) latestBtn.disabled = activeIdx === meta.series.length - 1;
}

function openNavSnapshotModal(dateStr = '') {
  const form = document.getElementById('form-nav-snapshot');
  form.reset();
  const delBtn = document.getElementById('btn-delete-nav-snapshot');

  const series = getNormalizedNavSeries();
  const existingSaved = dateStr
    ? (state.dashboard.navHistory || []).find((r) => normalizeDateStr(r.日期) === normalizeDateStr(dateStr))
    : null;
  const virtualRec = dateStr && !existingSaved
    ? series.find((r) => r._date === normalizeDateStr(dateStr))
    : null;

  if (existingSaved) {
    document.getElementById('modal-nav-snapshot-title').textContent = `編輯歷史快照 (${normalizeDateStr(existingSaved.日期)})`;
    document.getElementById('nav-snap-orig-date').value = normalizeDateStr(existingSaved.日期);
    document.getElementById('nav-snap-row-index').value = existingSaved._rowIndex || '';
    document.getElementById('nav-snap-date').value = normalizeDateStr(existingSaved.日期);
    document.getElementById('nav-snap-combined').value = toNum(existingSaved.全資產淨值TWD) ?? toNum(existingSaved.合併總淨值TWD) ?? toNum(existingSaved.總淨值TWD) ?? '';
    document.getElementById('nav-snap-invest').value = toNum(existingSaved.投資部位淨值TWD) ?? '';
    document.getElementById('nav-snap-tw').value = toNum(existingSaved.台股淨值TWD) ?? '';
    document.getElementById('nav-snap-us-twd').value = toNum(existingSaved.美股淨值TWD) ?? '';
    document.getElementById('nav-snap-us-usd').value = toNum(existingSaved.美股淨值USD) ?? '';
    document.getElementById('nav-snap-principal').value = toNum(existingSaved.總投入本金) ?? '';
    document.getElementById('nav-snap-exposure').value = toNum(existingSaved.總持股曝險市值) ?? '';
    document.getElementById('nav-snap-leverage').value = toNum(existingSaved.槓桿倍數) ?? '';
    document.getElementById('nav-snap-interest').value = toNum(existingSaved.預估月利息) ?? '';
    delBtn.classList.remove('hidden');
  } else if (virtualRec) {
    document.getElementById('modal-nav-snapshot-title').textContent = `寫入當日資產快照 (${virtualRec._date})`;
    document.getElementById('nav-snap-orig-date').value = '';
    document.getElementById('nav-snap-row-index').value = '';
    document.getElementById('nav-snap-date').value = virtualRec._date;
    document.getElementById('nav-snap-combined').value = toNum(virtualRec.全資產淨值TWD) ?? toNum(virtualRec.合併總淨值TWD) ?? '';
    document.getElementById('nav-snap-invest').value = toNum(virtualRec.投資部位淨值TWD) ?? '';
    document.getElementById('nav-snap-tw').value = toNum(virtualRec.台股淨值TWD) ?? '';
    document.getElementById('nav-snap-us-twd').value = toNum(virtualRec.美股淨值TWD) ?? '';
    document.getElementById('nav-snap-us-usd').value = toNum(virtualRec.美股淨值USD) ?? '';
    document.getElementById('nav-snap-principal').value = toNum(virtualRec.總投入本金) ?? '';
    document.getElementById('nav-snap-exposure').value = toNum(virtualRec.總持股曝險市值) ?? '';
    document.getElementById('nav-snap-leverage').value = toNum(virtualRec.槓桿倍數) ?? '';
    document.getElementById('nav-snap-interest').value = toNum(virtualRec.預估月利息) ?? '';
    delBtn.classList.add('hidden');
  } else {
    document.getElementById('modal-nav-snapshot-title').textContent = '補登歷史資產快照';
    document.getElementById('nav-snap-orig-date').value = '';
    document.getElementById('nav-snap-row-index').value = '';
    document.getElementById('nav-snap-date').value = dateStr || formatDateToday();
    delBtn.classList.add('hidden');
  }

  openModal('modal-nav-snapshot');
}

// ============================ 分頁二：資產帳戶、部位與收支流水 ============================

function formatCompactHoldingQty(shares, isUS, isDeriv) {
  const n = Math.abs(toNum(shares) || 0);
  if (isDeriv) return `${formatPrice(n, 2)}口`;
  if (isUS) return `${formatPrice(n, 6)}股`;
  if (n >= 1000 && n % 1000 === 0) return `${n / 1000}張`;
  return `${formatNum(n, 0)}股`;
}

function buildAccountHoldingsSummaryHtml(brokerName, enrichedHoldings) {
  const bySymbol = new Map();
  (enrichedHoldings || []).forEach((h) => {
    if (String(h.券商 || '').trim() !== brokerName) return;
    const sym = String(h.代號 || '').trim().toUpperCase();
    if (!sym) return;
    const prev = bySymbol.get(sym) || {
      symbol: sym,
      totalShares: 0,
      totalMarketValueTwd: 0,
      isUS: Boolean(h._isUS),
      isDeriv: Boolean(h._isDeriv),
    };
    prev.totalShares += h._shares || 0;
    prev.totalMarketValueTwd += h._marketValueTwd || 0;
    if (!h._isDeriv) prev.isDeriv = false;
    bySymbol.set(sym, prev);
  });

  const list = Array.from(bySymbol.values()).sort((a, b) => b.totalMarketValueTwd - a.totalMarketValueTwd);
  if (list.length === 0) {
    return '<div class="fund-holdings-summary">持有庫存：目前無持倉</div>';
  }

  const top3 = list.slice(0, 3).map((item) => {
    const qtyLabel = formatCompactHoldingQty(item.totalShares, item.isUS, item.isDeriv);
    return `<strong>${escapeHtml(item.symbol)}</strong> (${mQty(qtyLabel)})`;
  });
  const suffix = list.length > 3 ? `...等 ${list.length} 檔` : '';
  return `<div class="fund-holdings-summary">持有庫存：${top3.join('、')}${suffix}</div>`;
}

function buildReconcileDetailDrawerHtml(b) {
  const d = b.reconcileDetail || {};
  const ccy = normalizeCurrency(d.currency || b.currency);
  const fmtCcy = (v) => mMoney(formatCurrencyByCode(v || 0, ccy));
  const fmtSigned = (v) => mMoney(formatSignedCurrencyByCode(v || 0, ccy));
  const initCashTxt = d.initialCash !== null && d.initialCash !== undefined
    ? fmtCcy(d.initialCash)
    : '尚未設定';
  const curCashTxt = d.currentAccountCashTwd !== null && d.currentAccountCashTwd !== undefined
    ? fmtCcy(d.currentAccountCashTwd)
    : '尚未設定';
  const diffTxt = d.reconcileDiff !== null && d.reconcileDiff !== undefined
    ? fmtSigned(d.reconcileDiff)
    : '--';
  const netTransferTxt = (d.principalTransferIn || d.principalTransferOut)
    ? `（轉入本金 +${mMoney(formatNum(d.principalTransferIn || 0, ccy === 'USD' ? 2 : 0))} / 轉出本金 -${mMoney(formatNum(d.principalTransferOut || 0, ccy === 'USD' ? 2 : 0))}）`
    : '';

  return `
    <div class="reconcile-detail-drawer">
      <div class="reconcile-detail-section">
        <div class="reconcile-detail-section-title">1. 固定初始值（建帳快照・${ccy} 原幣）</div>
        <div class="reconcile-detail-row"><span>初始本金</span><strong class="num">${fmtCcy(d.initialPrincipal)}</strong></div>
        <div class="reconcile-detail-row"><span>初始已實現累積金額</span><strong class="num">${fmtSigned(d.initialRealizedPnL)}</strong></div>
        <div class="reconcile-detail-row"><span>初始帳戶剩餘現金</span><strong class="num">${initCashTxt}</strong></div>
      </div>
      <div class="reconcile-detail-section">
        <div class="reconcile-detail-section-title">2. 建帳後累計</div>
        <div class="reconcile-detail-row"><span>買進現金流出</span><strong class="num">${fmtSigned(d.txBuyOutflowTwd)}</strong></div>
        <div class="reconcile-detail-row"><span>賣出淨回收</span><strong class="num">${fmtSigned(d.txSellInflowTwd)}</strong></div>
        ${d.txAdjustCashTwd ? `<div class="reconcile-detail-row"><span>對帳現金調整</span><strong class="num">${fmtSigned(d.txAdjustCashTwd)}</strong></div>` : ''}
        <div class="reconcile-detail-row"><span>建帳後已實現損益</span><strong class="num">${fmtSigned(d.txRealizedPnLTotalTwd)}</strong></div>
        <div class="reconcile-detail-row"><span>資金流水淨額${netTransferTxt}</span><strong class="num">${fmtSigned(d.cashflowDelta)}</strong></div>
        <div class="reconcile-detail-row"><span>已入戶質押借款</span><strong class="num">${fmtCcy(d.pledgedCashInTwd)}</strong></div>
        <div class="reconcile-detail-row"><span>目前持股實付自有成本</span><strong class="num">${fmtCcy(d.totalHoldingsOwnCostTwd)}</strong></div>
      </div>
      <div class="reconcile-detail-section">
        <div class="reconcile-detail-section-title">3. 結果比對（${ccy} 原幣${ccy === 'USD' ? '，容許誤差 ±0.05' : ''}）</div>
        <div class="reconcile-detail-row"><span>目前帳戶現金（初始現金＋交易異動＋流水＋質押）</span><strong class="num">${curCashTxt}</strong></div>
        <div class="reconcile-detail-row"><span>系統推算現金（初始本金＋總已實現－持股自有成本＋流水＋質押）</span><strong class="num">${fmtCcy(d.systemCashTwd)}</strong></div>
        <div class="reconcile-detail-row"><span>差異金額（目前帳戶現金 － 系統推算現金）</span><strong class="num">${diffTxt}</strong></div>
      </div>
      ${d.legacyTxCount > 0 ? `<div class="reconcile-legacy-warn">⚠️ 此帳戶有 ${d.legacyTxCount} 筆早期交易紀錄缺少「現金異動金額」欄位，系統已依預設公式相容估算；如有誤差請點「核對實際現金」補對齊。</div>` : ''}
    </div>
  `;
}

function renderPortfolioView() {
  const topTab = state.portfolioTopTab === 'xray' ? 'xray' : 'accounts';
  const btnTopAcc = document.getElementById('port-toptab-accounts');
  const btnTopXray = document.getElementById('port-toptab-xray');
  const paneAcc = document.getElementById('portfolio-accounts-pane');
  const paneXray = document.getElementById('portfolio-xray-pane');
  if (btnTopAcc) {
    btnTopAcc.classList.toggle('active', topTab === 'accounts');
    btnTopAcc.setAttribute('aria-selected', topTab === 'accounts' ? 'true' : 'false');
  }
  if (btnTopXray) {
    btnTopXray.classList.toggle('active', topTab === 'xray');
    btnTopXray.setAttribute('aria-selected', topTab === 'xray' ? 'true' : 'false');
  }
  if (paneAcc) paneAcc.classList.toggle('hidden', topTab !== 'accounts');
  if (paneXray) paneXray.classList.toggle('hidden', topTab !== 'xray');

  const allMetrics = computePortfolioMetrics('ALL', 'ALL');
  if (topTab === 'xray') {
    if (typeof renderPortfolioXrayView === 'function') {
      renderPortfolioXrayView(allMetrics);
    }
    return;
  }

  const snaps = allMetrics.brokerSnaps;

  document.getElementById('funds-summary-strip').innerHTML = `
    <span>淨投入本金：<strong class="num">${mMoney(formatCurrencyTwd(allMetrics.totalPrincipalAssetAccounts))}</strong></span>
    <span>貸款＋融資＋質押：<strong class="num ${allMetrics.totalDebtAll > 0 ? 'text-warn' : ''}">${mMoney(formatCurrencyTwd(allMetrics.totalDebtAll))}</strong></span>
    <span>系統推算可用現金：<strong class="num">${mMoney(formatCurrencyTwd(allMetrics.totalAvailableCashTwd))}</strong></span>
  `;

  const fundsListEl = document.getElementById('funds-list');
  if (snaps.length === 0) {
    fundsListEl.innerHTML = '<div class="empty-state">尚未建立任何券商或資金帳戶，請先點擊右上角「+ 新增帳戶」。</div>';
  } else {
    fundsListEl.innerHTML = snaps
      .map((b) => {
        const ccy = normalizeCurrency(b.currency);
        const isUsd = ccy === 'USD';
        const fmtCcy = (v) => formatCurrencyByCode(v, ccy);
        const fmtCompact = (v) => formatCompactByCode(v, ccy);
        const fmtSigned = (v) => formatSignedCurrencyByCode(v, ccy);
        const sysCashNative = isUsd ? (b.nativeSystemCash || 0) : b.availableCashTwd;
        const curCashNative = isUsd ? b.nativeCurrentCash : b.currentAccountCashTwd;
        const principalNative = isUsd ? (b.nativeNetPrincipal || 0) : b.principal;
        const realizedNative = isUsd ? (b.nativeRealizedPnL || 0) : b.realizedPnL;
        const loanNative = isUsd ? (b.nativeLoanAmount || 0) : b.loanAmount;
        const marginNative = isUsd ? (b.nativeMarginDebt || 0) : b.marginDebtTwd;
        const pledgeNative = isUsd ? (b.nativePledgeLoanTotal || 0) : b.pledgeLoanTotalTwd;
        const cashflowNative = isUsd ? (b.nativeCashflowDelta || 0) : b.cashflowDelta;
        const navTwdApprox = isUsd ? Math.round((b.nativeAccountNav || 0) * allMetrics.usdTwd) : 0;

        const cashClass = sysCashNative < 0 ? 'text-danger' : 'text-primary';
        const pnlClass = realizedNative > 0 ? 'text-up' : realizedNative < 0 ? 'text-down' : '';
        const showPledgeBtn = !isUsd && (b.accountType === '證券戶' || b.pledgedHoldingsMarketValTwd > 0 || b.pledgeLoanTotalTwd > 0);
        const isDetailOpen = Boolean(state.reconcileDetailExpanded && state.reconcileDetailExpanded[b.broker]);
        const detailToggleBtn = !b.isLiabilityAccount
          ? `<button type="button" class="reconcile-detail-btn" data-toggle-reconcile-detail="${escapeHtml(b.broker)}">查看對帳明細 ${isDetailOpen ? '▴' : '▾'}</button>`
          : '';
        const drawerHtml = (!b.isLiabilityAccount && isDetailOpen) ? buildReconcileDetailDrawerHtml(b) : '';
        const verifyBtnHtml = !b.isLiabilityAccount
          ? `<button type="button" class="btn btn-sm btn-reconcile-verify" data-verify-actual-cash="${escapeHtml(b.broker)}">核對實際現金</button>`
          : '';

        let reconcileHtml = '';
        if (b.reconcileStatus === 'green') {
          reconcileHtml = `
            <div class="reconcile-box is-green">
              <div class="reconcile-top-row">
                <span>✅ 帳戶金額已吻合（目前帳戶現金與系統推算一致：${mMoney(fmtCcy(sysCashNative))}）</span>
                ${detailToggleBtn}
              </div>
              <div class="reconcile-actions">${verifyBtnHtml}</div>
              ${drawerHtml}
            </div>
          `;
        } else if (b.reconcileStatus === 'red') {
          const signDiff = fmtSigned(b.reconcileDiff);
          const curCashDisplay = curCashNative !== null && curCashNative !== undefined ? mMoney(fmtCcy(curCashNative)) : '--';
          reconcileHtml = `
            <div class="reconcile-box is-red">
              <div class="reconcile-top-row">
                <div class="reconcile-red-title">⚠️ <strong>帳戶金額不符，差異金額：${mMoney(signDiff)}</strong></div>
                ${detailToggleBtn}
              </div>
              <div class="reconcile-red-sub num">
                目前帳戶現金 ${curCashDisplay} vs. 系統推算 ${mMoney(fmtCcy(sysCashNative))}
              </div>
              <div class="reconcile-actions">
                <button type="button" class="btn btn-sm btn-reconcile-apply" data-reconcile-apply="${escapeHtml(b.broker)}">計入已實現損益</button>
                <button type="button" class="btn btn-sm btn-reconcile-skip" data-reconcile-skip="${escapeHtml(b.broker)}">略過</button>
                ${verifyBtnHtml}
              </div>
              ${drawerHtml}
            </div>
          `;
        } else if (b.reconcileStatus === 'blue') {
          const skipTxt = b.reconcileDiff !== null
            ? `已略過差異（差異金額：${mMoney(fmtSigned(b.reconcileDiff))}）`
            : '已略過期初對帳（尚未核對初始現金）';
          reconcileHtml = `
            <div class="reconcile-box is-blue">
              <div class="reconcile-top-row">
                <span>ℹ️ ${skipTxt}</span>
                ${detailToggleBtn}
              </div>
              <div class="reconcile-actions">${verifyBtnHtml}</div>
              ${drawerHtml}
            </div>
          `;
        } else if (b.reconcileStatus === 'unset') {
          reconcileHtml = `
            <div class="reconcile-box is-blue">
              <div class="reconcile-top-row">
                <span>ℹ️ 尚未設定初始帳戶剩餘現金（系統推算現金：${mMoney(fmtCcy(sysCashNative))}）</span>
                ${detailToggleBtn}
              </div>
              <div class="reconcile-actions">${verifyBtnHtml}</div>
              ${drawerHtml}
            </div>
          `;
        }

        const marginRatioBadge = b.brokerMarginRatio !== null
          ? `<span class="ratio-badge num ${b.isMarginDanger ? 'ratio-danger' : 'ratio-safe'}">${b.isMarginDanger ? '⚠️ ' : ''}整戶融資維持率 ${b.brokerMarginRatio.toFixed(1)}%</span>`
          : '';
        const pledgeRatioBadge = b.brokerPledgeRatio !== null
          ? `<span class="ratio-badge num ${b.isPledgeDanger ? 'ratio-danger' : 'ratio-safe'}">${b.isPledgeDanger ? '⚠️ ' : ''}整體質押維持率 ${b.brokerPledgeRatio.toFixed(1)}%</span>`
          : '';

        const hasAnyBrokerHolding = (allMetrics.enrichedHoldings || []).some(
          (h) => String(h.券商 || '').trim() === b.broker
        );
        const holdingsSummaryHtml = (b.isInvestmentAccount || hasAnyBrokerHolding)
          ? buildAccountHoldingsSummaryHtml(b.broker, allMetrics.enrichedHoldings)
          : '';

        return `
          <div class="fund-card">
            <div class="fund-card-head">
              <div>
                <span class="fund-broker-name">${escapeHtml(b.broker)}</span>
                <span class="badge badge-spot" style="margin-left:6px;">${escapeHtml(b.accountType)}</span>
                ${isUsd ? '<span class="badge-usd" style="margin-left:5px;">USD</span>' : ''}
              </div>
              <div class="fund-card-actions">
                ${showPledgeBtn ? `<button type="button" class="fund-pledge-link-btn" data-manage-pledge="${escapeHtml(b.broker)}">質押價值 ${mMoney(formatCompactTwd(b.pledgedHoldingsMarketValTwd))}</button>` : ''}
                <button type="button" class="btn btn-secondary btn-sm" data-edit-fund="${escapeHtml(b.broker)}">編輯</button>
              </div>
            </div>
            ${isUsd && b.isInvestmentAccount ? `
              <div class="kpi-sub num" style="margin-bottom:6px;">
                帳戶總淨值：<strong class="text-primary">${mMoney(formatCurrencyUsd(b.nativeAccountNav, 2))}</strong><span class="usd-sub-twd">≈ ${mMoney(formatCurrencyTwd(navTwdApprox))}</span>
              </div>
            ` : ''}
            <div class="fund-metrics-grid">
              <div>
                <div class="fund-metric-label">${b.isLiabilityAccount ? '負債總額' : '目前淨投入本金'}</div>
                <div class="fund-metric-val num ${b.isLiabilityAccount ? 'text-warn' : ''}">${mMoney(fmtCompact(b.isLiabilityAccount ? loanNative : principalNative))}</div>
                ${isUsd ? `<div class="kpi-sub num" style="font-size:10px;">≈ ${mMoney(formatCompactTwd((b.isLiabilityAccount ? loanNative : principalNative) * allMetrics.usdTwd))}</div>` : ''}
              </div>
              <div>
                <div class="fund-metric-label">貸款 / 利率</div>
                <div class="fund-metric-val num ${loanNative > 0 ? 'text-warn' : ''}">${mMoney(fmtCompact(loanNative))} (${b.loanRate}%)</div>
              </div>
              <div>
                <div class="fund-metric-label">目前累計已實現</div>
                <div class="fund-metric-val num ${pnlClass}">${mMoney(fmtSigned(realizedNative))}</div>
              </div>
            </div>
            <div class="fund-auto-strip num">
              <span>系統推算現金：<strong class="${cashClass}">${mMoney(fmtCompact(sysCashNative))}</strong></span>
              <span>目前帳戶現金：<strong>${curCashNative !== null && curCashNative !== undefined ? mMoney(fmtCompact(curCashNative)) : '尚未設定'}</strong></span>
              <span>融資 / 質押借款：<strong>${mMoney(fmtCompact(marginNative))} / ${mMoney(fmtCompact(pledgeNative))}</strong></span>
              <span>流水淨變動：<strong class="${cashflowNative >= 0 ? 'text-up' : 'text-down'}">${mMoney(fmtSigned(cashflowNative))}</strong></span>
            </div>
            ${holdingsSummaryHtml}
            ${(marginRatioBadge || pledgeRatioBadge) ? `<div class="fund-ratio-row">${marginRatioBadge}${pledgeRatioBadge}<span class="kpi-sub num">警示水位 ${b.warnRatio}%</span></div>` : ''}
            ${reconcileHtml}
          </div>
        `;
      })
      .join('');
  }

  const sub = state.portfolioSubTab;
  document.getElementById('subtab-holdings').classList.toggle('active', sub === 'holdings');
  document.getElementById('subtab-transactions').classList.toggle('active', sub === 'transactions');
  document.getElementById('subtab-cashflows').classList.toggle('active', sub === 'cashflows');

  document.getElementById('portfolio-holdings-panel').classList.toggle('hidden', sub !== 'holdings');
  document.getElementById('portfolio-transactions-panel').classList.toggle('hidden', sub !== 'transactions');
  document.getElementById('portfolio-cashflows-panel').classList.toggle('hidden', sub !== 'cashflows');

  document.getElementById('btn-add-holding').classList.toggle('hidden', sub !== 'holdings');
  document.getElementById('btn-add-cashflow-inline').classList.toggle('hidden', sub !== 'cashflows');

  if (sub === 'holdings') renderHoldingsListPanel(allMetrics);
  else if (sub === 'transactions') renderTransactionsPanel();
  else renderCashflowsPanel();
}

function getPortfolioHoldingsFilterBrokers(enrichedHoldings) {
  const set = new Set();
  (state.dashboard.funds || []).forEach((f) => {
    const name = String(f.券商 || '').trim();
    const accType = String(f.帳戶類型 || '證券戶').trim();
    if (name && accType !== '銀行活存/外幣' && accType !== '貸款/負債') {
      set.add(name);
    }
  });
  (enrichedHoldings || []).forEach((h) => {
    const name = String(h.券商 || '').trim();
    if (name) set.add(name);
  });
  return Array.from(set);
}

function getHoldingTradeBadgeMeta(h) {
  const tradeType = String(h.交易類型 || '現股').trim();
  const tradeBadgeClass =
    tradeType === '融資' ? 'badge-margin' :
    tradeType === '融券' ? 'badge-short' :
    tradeType === '權證' ? 'badge-warrant' :
    (tradeType === '期貨' || tradeType === '選擇權') ? 'badge-deriv' : 'badge-spot';
  const marginRate = toNum(h['融資利率%']) || 0;
  let tradeLabel = tradeType;
  if (tradeType === '融資' && marginRate > 0) tradeLabel = `融資 ${marginRate}%`;
  if (h._isDeriv) tradeLabel = `${tradeType}・${h._direction || '做多'} (×${h._mult})`;
  return { tradeType, tradeBadgeClass, tradeLabel };
}

function groupHoldingsByBrokerAndSymbol(filtered, totalNavBase) {
  const map = new Map();
  (filtered || []).forEach((h) => {
    const broker = String(h.券商 || '').trim();
    const symbol = String(h.代號 || '').trim().toUpperCase();
    const key = `${broker}::${symbol}::${h._isUS ? 'US' : 'TW'}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        broker,
        symbol,
        name: h.名稱 || symbol,
        isUS: Boolean(h._isUS),
        lots: [],
      });
    }
    map.get(key).lots.push(h);
  });

  const groups = Array.from(map.values()).map((g) => {
    g.lots.sort((a, b) => b._marketValueTwd - a._marketValueTwd);
    const first = g.lots[0];
    const hasDerivOnly = g.lots.every((l) => l._isDeriv);
    let totalShares = 0;
    let weightSum = 0;
    let weightedCostSum = 0;
    let totalMarketValueTwd = 0;
    let totalPnlTwd = 0;
    let totalCostBasisTwd = 0;
    let totalPledgedShares = 0;
    let totalMarginDebtTwd = 0;
    let totalOccMarginTwd = 0;
    let totalBuyFeeTwd = 0;
    let totalEstSellFeeTwd = 0;
    let totalEstSellTaxTwd = 0;
    let totalDividendTwd = 0;
    let dayPct = null;
    const tradeTypeSet = new Set();

    g.lots.forEach((l) => {
      const sh = l._shares || 0;
      const mult = l._mult || 1;
      totalShares += sh;
      weightSum += sh * mult;
      weightedCostSum += sh * mult * (l._displayAvgCost ?? l._effectiveAvgCost ?? l._cost ?? 0);
      totalMarketValueTwd += l._marketValueTwd || 0;
      totalPnlTwd += l._pnlTwd || 0;
      totalBuyFeeTwd += l._buyFeeTwd || 0;
      totalEstSellFeeTwd += l._estSellFeeTwd || 0;
      totalEstSellTaxTwd += l._estSellTaxTwd || 0;
      totalDividendTwd += l._dividendTwd || 0;
      totalCostBasisTwd += l._costBaseTwd !== undefined
        ? l._costBaseTwd
        : (l._ownCostTwd !== undefined
          ? l._ownCostTwd
          : (l._totalCostWithFeeTwd !== undefined
            ? l._totalCostWithFeeTwd
            : (l._isDeriv
              ? (l._occMargin > 0 ? l._occMargin * l._fx : sh * (l._cost || 0) * mult * l._fx)
              : (sh * (l._cost || 0) * mult * l._fx))));
      totalPledgedShares += l._pledgedShares || 0;
      totalMarginDebtTwd += l._marginDebtTwd || 0;
      if (l._isDeriv && l._occMargin > 0) totalOccMarginTwd += l._occMargin * l._fx;
      tradeTypeSet.add(String(l.交易類型 || '現股').trim());
      if (dayPct === null && !l._isDeriv) {
        const d = toNum(l['漲跌幅%']);
        if (d !== null) dayPct = d;
      }
    });

    const avgCost = weightSum > 0 ? weightedCostSum / weightSum : (first._displayAvgCost ?? first._effectiveAvgCost ?? first._cost ?? 0);
    const latestPrice = first._price || avgCost;
    const totalPnlPct = g.lots.length === 1
      ? first._pnlPct
      : (totalCostBasisTwd > 0 ? roundTo((totalPnlTwd / totalCostBasisTwd) * 100, 2) : 0);
    const includeDividend = Boolean(state.pnlIncludeDividend);
    const includeFeeTax = state.pnlIncludeFeeTax !== false;
    const totalPnlWithDivTwd = includeDividend ? totalPnlTwd : (totalPnlTwd + totalDividendTwd);
    const totalPnlWithDivPct = totalCostBasisTwd > 0 ? roundTo((totalPnlWithDivTwd / totalCostBasisTwd) * 100, 2) : 0;
    const weightPct = totalNavBase > 0 ? (totalMarketValueTwd / totalNavBase) * 100 : 0;

    return {
      ...g,
      name: first.名稱 || g.symbol,
      hasDerivOnly,
      isSubBroker: Boolean(first._isSubBroker),
      includeDividend,
      includeFeeTax,
      totalShares,
      avgCost,
      totalBuyFeeTwd,
      totalEstSellFeeTwd,
      totalEstSellTaxTwd,
      totalDividendTwd,
      totalPnlWithDivTwd,
      totalPnlWithDivPct,
      latestPrice,
      dayPct,
      totalMarketValueTwd,
      totalPnlTwd,
      totalPnlPct,
      totalPledgedShares,
      totalMarginDebtTwd,
      totalOccMarginTwd,
      weightPct,
      tradeTypes: Array.from(tradeTypeSet),
    };
  });

  const sortBy = state.portfolioSortBy || 'marketValue';
  groups.sort((a, b) => {
    if (sortBy === 'pnl') {
      if (b.totalPnlTwd !== a.totalPnlTwd) return b.totalPnlTwd - a.totalPnlTwd;
    } else if (sortBy === 'dayPct') {
      const da = a.dayPct !== null ? a.dayPct : -999999;
      const db = b.dayPct !== null ? b.dayPct : -999999;
      if (db !== da) return db - da;
    }
    return b.totalMarketValueTwd - a.totalMarketValueTwd;
  });

  return groups;
}

function renderSingleHoldingCardHtml(h, totalNavBase) {
  const isUS = Boolean(h._isUS);
  const currencyPrefix = isUS ? 'US$' : 'NT$';
  const pnlClass = h._pnlTwd > 0 ? 'text-up' : h._pnlTwd < 0 ? 'text-down' : 'text-muted';
  const dayPct = toNum(h['漲跌幅%']);
  const dayPctClass = dayPct > 0 ? 'text-up' : dayPct < 0 ? 'text-down' : 'text-muted';
  const weightPct = totalNavBase > 0 ? (h._marketValueTwd / totalNavBase) * 100 : 0;
  const { tradeBadgeClass, tradeLabel } = getHoldingTradeBadgeMeta(h);

  const qtyDisplay = h._isDeriv
    ? mQty(`${formatPrice(h._shares, 2)} 口`)
    : mQty(formatSharesDisplay(h._shares, isUS));

  const pledgeBadge = h._isPledged
    ? `<span class="badge badge-pledge num">已質押 ${mQty(formatPrice(h._pledgedShares, 2))} 股 / 總持有 ${mQty(formatPrice(h._shares, 2))} 股</span>`
    : '';

  const maintBadge = h._maintRatio !== null
    ? `<span class="ratio-badge num ${h._isRatioDanger ? 'ratio-danger' : 'ratio-safe'}">${h._isRatioDanger ? '⚠️ ' : ''}維持率 ${h._maintRatio.toFixed(1)}%</span>`
    : '';

  const pnlMainText = isUS
    ? mMoney(formatSignedCurrencyUsd(h._pnl, 2))
    : mMoney(formatSignedCurrencyTwd(h._pnlTwd));
  const mvMainText = isUS
    ? `${mMoney(formatCurrencyUsd(h._marketValue, 2))}<div class="kpi-sub num" style="font-size:10px;margin-top:1px;">≈ ${mMoney(formatCompactTwd(h._marketValueTwd))}</div>`
    : mMoney(formatCompactTwd(h._marketValueTwd));
  const includeDiv = h._includeDividend !== undefined ? Boolean(h._includeDividend) : Boolean(state.pnlIncludeDividend);
  const includeFee = h._includeFeeTax !== undefined ? Boolean(h._includeFeeTax) : (state.pnlIncludeFeeTax !== false);
  const divRowHtml = (h._dividendTwd || 0) > 0
    ? (includeDiv
        ? `<div class="holding-dividend-row num"><span class="holding-div-included-badge">已計入除權息 ${mMoney(isUS ? `+${formatCurrencyUsd(h._dividendRaw, 2)}` : `+NT$${formatNum(h._dividendTwd, 0)}`)}</span></div>`
        : (isUS
            ? `<div class="holding-dividend-row num">累計除權息 <strong class="text-up">${mMoney(`+${formatCurrencyUsd(h._dividendRaw, 2)}`)}</strong>｜含息總損益 <strong class="${h._pnlWithDivTwd > 0 ? 'text-up' : h._pnlWithDivTwd < 0 ? 'text-down' : 'text-muted'}">${mMoney(formatSignedCurrencyUsd(h._pnlWithDivUsd, 2))}</strong> (${formatSignedPct(h._pnlWithDivPct)})</div>`
            : `<div class="holding-dividend-row num">累計除權息 <strong class="text-up">${mMoney(`+NT$${formatNum(h._dividendTwd, 0)}`)}</strong>｜含息總損益 <strong class="${h._pnlWithDivTwd > 0 ? 'text-up' : h._pnlWithDivTwd < 0 ? 'text-down' : 'text-muted'}">${mMoney(formatSignedCurrencyTwd(h._pnlWithDivTwd))}</strong> (${formatSignedPct(h._pnlWithDivPct)})</div>`))
    : '';
  const buyFeeHint = (includeFee && (h._buyFeeNative || 0) > 0)
    ? `<div class="kpi-sub num" style="font-size:10px;margin-top:1px;">含買進費 ${mMoney(h._brokerCurrency === 'USD' ? formatCurrencyUsd(h._buyFeeNative, 2) : `NT$${formatNum(h._buyFeeNative, 0)}`)}</div>`
    : '';

  return `
    <article class="holding-card">
      <div class="holding-top">
        <div>
          <div class="holding-title-line">
            <span class="holding-symbol num">${escapeHtml(h.代號)}</span>
            <span class="holding-name">${escapeHtml(h.名稱)}</span>
            <span class="badge ${tradeBadgeClass}">${escapeHtml(tradeLabel)}</span>
            <span class="badge badge-neutral">${escapeHtml(h.券商)}</span>
            ${isUS ? '<span class="badge-usd">USD</span>' : ''}
            ${h._isSubBroker ? '<span class="badge-subbroker">台幣複委託</span>' : ''}
            ${pledgeBadge}
            ${maintBadge}
          </div>
          <div class="kpi-sub" style="margin-top:4px;">
            曝險佔淨值 <strong class="num">${weightPct.toFixed(1)}%</strong>
            ${dayPct !== null && !h._isDeriv ? ` ｜ 今日 <strong class="num ${dayPctClass}">${formatSignedPct(dayPct)}</strong>` : ''}
            ${h._isDeriv && h._occMargin > 0 ? ` ｜ 保證金 <strong class="num">${mMoney(formatCompactTwd(h._occMargin * h._fx))}</strong>` : ''}
            ${h._marginDebtTwd > 0 ? ` ｜ 融資借款 <strong class="num">${mMoney(formatCompactTwd(h._marginDebtTwd))}</strong>` : ''}
          </div>
        </div>
        <div class="holding-pnl-col">
          <div class="holding-pnl-val num ${pnlClass}">${pnlMainText}</div>
          <div class="holding-pnl-pct num ${pnlClass}">${formatSignedPct(h._pnlPct)}</div>
        </div>
      </div>

      ${divRowHtml}
      ${!includeFee ? `
        <div class="holding-pure-spread-hint">純價差模式（未扣除買賣手續費與稅費）</div>
      ` : (!isUS ? `
        <div class="holding-exit-cost-hint num">
          預估賣出成本：手續費 ${mMoney(`NT$${formatNum(h._estSellFeeTwd || 0, 0)}`)} ＋ 交易稅 ${mMoney(`NT$${formatNum(h._estSellTaxTwd || 0, 0)}`)}（以 ${h._estExitDiscount ?? 6} 折計）
        </div>
      ` : `
        <div class="holding-exit-cost-hint num">
          預估賣出成本：手續費 ${mMoney(formatCurrencyUsd(h._estSellFeeUsd || 0, 2))} ＋ 監管規費 ${mMoney(formatCurrencyUsd(h._estSellTaxUsd || 0, 2))}${h._isSubBroker ? `（≈ ${mMoney(`NT$${formatNum((h._estSellFeeTwd || 0) + (h._estSellTaxTwd || 0), 0)}`)}，不受台股折數切換影響）` : '（不受台股折數切換影響）'}
        </div>
      `)}

      <div class="holding-mid-grid">
        <div>
          <div class="holding-mid-label">${h._isDeriv ? '口數' : '持有數量'}</div>
          <div class="holding-mid-val num">${qtyDisplay}</div>
        </div>
        <div>
          <div class="holding-mid-label">現價</div>
          <div class="holding-mid-val num">${mMoney(`${currencyPrefix}${formatPrice(h._price, isUS ? 4 : 2)}`)}</div>
        </div>
        <div>
          <div class="holding-mid-label">成本均價</div>
          <div class="holding-mid-val num">${mMoney(`${currencyPrefix}${formatPrice(h._displayAvgCost ?? h._effectiveAvgCost ?? h._cost, isUS ? 4 : 2)}`)}</div>
          ${buyFeeHint}
        </div>
        <div>
          <div class="holding-mid-label">${h._isDeriv ? '名目曝險' : (isUS ? '市值 (USD)' : '市值(TWD)')}</div>
          <div class="holding-mid-val num">${mvMainText}</div>
        </div>
      </div>

      <div class="holding-bottom-bar">
        <span>${h.智慧單設定紀錄 ? `智慧單：${escapeHtml(h.智慧單設定紀錄)}` : `策略：${escapeHtml(h.採用策略 || '未指定')}`}</span>
        <div class="holding-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-record-dividend="${escapeHtml(h.ID)}">＋ 除權息</button>
          <button type="button" class="btn btn-secondary btn-sm" data-jump-strategy="${escapeHtml(h.ID)}">智慧單試算</button>
          <button type="button" class="btn btn-danger btn-sm" data-sell-holding="${escapeHtml(h.ID)}">${h._isDeriv ? '平倉' : '賣出'}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-edit-holding="${escapeHtml(h.ID)}">編輯</button>
        </div>
      </div>
    </article>
  `;
}

function renderHoldingSublotHtml(h) {
  const isUS = Boolean(h._isUS);
  const currencyPrefix = isUS ? 'US$' : 'NT$';
  const pnlClass = h._pnlTwd > 0 ? 'text-up' : h._pnlTwd < 0 ? 'text-down' : 'text-muted';
  const { tradeBadgeClass, tradeLabel } = getHoldingTradeBadgeMeta(h);
  const qtyDisplay = h._isDeriv
    ? mQty(`${formatPrice(h._shares, 2)} 口`)
    : mQty(formatSharesDisplay(h._shares, isUS));
  const pledgeTxt = h._isPledged
    ? `<span class="badge badge-pledge num">已質押 ${mQty(formatPrice(h._pledgedShares, 0))} 股</span>`
    : '';
  const maintTxt = h._maintRatio !== null
    ? `<span class="ratio-badge num ${h._isRatioDanger ? 'ratio-danger' : 'ratio-safe'}">維持率 ${h._maintRatio.toFixed(1)}%</span>`
    : '';
  const pnlText = isUS
    ? `${mMoney(formatSignedCurrencyUsd(h._pnl, 2))} (${formatSignedPct(h._pnlPct)})`
    : `${mMoney(formatSignedCurrencyTwd(h._pnlTwd))} (${formatSignedPct(h._pnlPct)})`;
  const mvText = isUS
    ? `${mMoney(formatCurrencyUsd(h._marketValue, 2))} (≈${mMoney(formatCompactTwd(h._marketValueTwd))})`
    : mMoney(formatCompactTwd(h._marketValueTwd));

  const includeDiv = h._includeDividend !== undefined ? Boolean(h._includeDividend) : Boolean(state.pnlIncludeDividend);
  const includeFee = h._includeFeeTax !== undefined ? Boolean(h._includeFeeTax) : (state.pnlIncludeFeeTax !== false);
  return `
    <div class="holding-sublot-item">
      <div class="holding-sublot-top">
        <div class="holding-sublot-meta">
          <span class="badge ${tradeBadgeClass}">${escapeHtml(tradeLabel)}</span>
          <strong class="num">${qtyDisplay}</strong>
          <span class="kpi-sub num">成本 ${mMoney(`${currencyPrefix}${formatPrice(h._displayAvgCost ?? h._effectiveAvgCost ?? h._cost, isUS ? 4 : 2)}`)}${(includeFee && (h._buyFeeNative || 0) > 0) ? `（含買進費 ${mMoney(h._brokerCurrency === 'USD' ? formatCurrencyUsd(h._buyFeeNative, 2) : `NT$${formatNum(h._buyFeeNative, 0)}`)}）` : ''}</span>
          <span class="kpi-sub num">市值 ${mvText}</span>
          ${pledgeTxt}
          ${maintTxt}
        </div>
        <div class="holding-pnl-col">
          <span class="num ${pnlClass}" style="font-weight:700;font-size:12.5px;">${pnlText}</span>
        </div>
      </div>
      <div class="holding-sublot-bottom">
        <span>${h.智慧單設定紀錄 ? `智慧單：${escapeHtml(h.智慧單設定紀錄)}` : `策略：${escapeHtml(h.採用策略 || '未指定')}`}</span>
        <div class="holding-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-record-dividend="${escapeHtml(h.ID)}">＋ 除權息</button>
          <button type="button" class="btn btn-secondary btn-sm" data-jump-strategy="${escapeHtml(h.ID)}">智慧單試算</button>
          <button type="button" class="btn btn-danger btn-sm" data-sell-holding="${escapeHtml(h.ID)}">${h._isDeriv ? '平倉' : '賣出'}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-edit-holding="${escapeHtml(h.ID)}">編輯</button>
        </div>
      </div>
      ${(h._dividendTwd || 0) > 0 ? (includeDiv ? `
        <div class="holding-dividend-row num">
          <span class="holding-div-included-badge">已計入除權息 ${mMoney(isUS ? `+${formatCurrencyUsd(h._dividendRaw, 2)}` : `+NT$${formatNum(h._dividendTwd, 0)}`)}</span>
        </div>
      ` : (isUS ? `
        <div class="holding-dividend-row num">
          累計除權息 <strong class="text-up">${mMoney(`+${formatCurrencyUsd(h._dividendRaw, 2)}`)}</strong>｜含息總損益 <strong class="${h._pnlWithDivTwd > 0 ? 'text-up' : h._pnlWithDivTwd < 0 ? 'text-down' : 'text-muted'}">${mMoney(formatSignedCurrencyUsd(h._pnlWithDivUsd, 2))}</strong> (${formatSignedPct(h._pnlWithDivPct)})
        </div>
      ` : `
        <div class="holding-dividend-row num">
          累計除權息 <strong class="text-up">${mMoney(`+NT$${formatNum(h._dividendTwd, 0)}`)}</strong>｜含息總損益 <strong class="${h._pnlWithDivTwd > 0 ? 'text-up' : h._pnlWithDivTwd < 0 ? 'text-down' : 'text-muted'}">${mMoney(formatSignedCurrencyTwd(h._pnlWithDivTwd))}</strong> (${formatSignedPct(h._pnlWithDivPct)})
        </div>
      `)) : ''}
      ${!includeFee ? `
        <div class="holding-pure-spread-hint">純價差模式（未扣除買賣手續費與稅費）</div>
      ` : (!isUS ? `
        <div class="holding-exit-cost-hint num">
          預估賣出成本：手續費 ${mMoney(`NT$${formatNum(h._estSellFeeTwd || 0, 0)}`)} ＋ 交易稅 ${mMoney(`NT$${formatNum(h._estSellTaxTwd || 0, 0)}`)}（以 ${h._estExitDiscount ?? 6} 折計）
        </div>
      ` : `
        <div class="holding-exit-cost-hint num">
          預估賣出成本：手續費 ${mMoney(formatCurrencyUsd(h._estSellFeeUsd || 0, 2))} ＋ 監管規費 ${mMoney(formatCurrencyUsd(h._estSellTaxUsd || 0, 2))}
        </div>
      `)}
      ${buildHoldingMaQuickHtml(h.代號)}
    </div>
  `;
}

function renderGroupedHoldingCardHtml(g, totalNavBase) {
  if (g.lots.length === 1) {
    return renderSingleHoldingCardHtml(g.lots[0], totalNavBase);
  }

  const fx = getUsdTwdRate();
  const currencyPrefix = g.isUS ? 'US$' : 'NT$';
  const groupMarketValUsd = g.isUS ? g.lots.reduce((s, l) => s + (l._marketValue || 0), 0) : 0;
  const groupPnlUsd = g.isUS ? g.lots.reduce((s, l) => s + (l._pnl || 0), 0) : 0;
  const groupDivRaw = g.isUS ? g.lots.reduce((s, l) => s + (l._dividendRaw || 0), 0) : 0;
  const groupPnlWithDivUsd = g.isUS ? roundTo(groupPnlUsd + groupDivRaw, 2) : 0;
  const groupBuyFeeNative = g.isUS ? g.lots.reduce((s, l) => s + (l._buyFeeNative || 0), 0) : g.totalBuyFeeTwd;
  const groupBrokerCcy = g.lots[0] && g.lots[0]._brokerCurrency ? g.lots[0]._brokerCurrency : 'TWD';
  const pnlClass = g.totalPnlTwd > 0 ? 'text-up' : g.totalPnlTwd < 0 ? 'text-down' : 'text-muted';
  const dayPctClass = g.dayPct > 0 ? 'text-up' : g.dayPct < 0 ? 'text-down' : 'text-muted';
  const isExpanded = Boolean(state.holdingGroupExpanded[g.key]);

  const qtyDisplay = g.hasDerivOnly
    ? mQty(`${formatPrice(g.totalShares, 2)} 口`)
    : mQty(formatSharesDisplay(g.totalShares, g.isUS));

  const pledgeTotalBadge = g.totalPledgedShares > 0
    ? `<span class="badge badge-pledge num">質押總計 ${mQty(formatPrice(g.totalPledgedShares, 0))} 股</span>`
    : '';

  const typeBadges = g.tradeTypes
    .map((t) => `<span class="badge badge-spot">${escapeHtml(t)}</span>`)
    .join('');

  return `
    <article class="holding-card holding-group-card ${isExpanded ? 'is-expanded' : ''}">
      <button type="button" class="holding-group-header" data-toggle-holding-group="${escapeHtml(g.key)}" aria-expanded="${isExpanded}">
        <div class="holding-top">
          <div>
            <div class="holding-title-line">
              <span class="holding-symbol num">${escapeHtml(g.symbol)}</span>
              <span class="holding-name">${escapeHtml(g.name)}</span>
              <span class="badge badge-neutral">${escapeHtml(g.broker)}</span>
              ${g.isUS ? '<span class="badge-usd">USD</span>' : ''}
              ${g.isSubBroker ? '<span class="badge-subbroker">台幣複委託</span>' : ''}
              <span class="badge badge-holding num">共 ${g.lots.length} 筆</span>
              ${typeBadges}
              ${pledgeTotalBadge}
            </div>
            <div class="kpi-sub" style="margin-top:4px;">
              曝險佔淨值 <strong class="num">${g.weightPct.toFixed(1)}%</strong>
              ${g.dayPct !== null && !g.hasDerivOnly ? ` ｜ 今日 <strong class="num ${dayPctClass}">${formatSignedPct(g.dayPct)}</strong>` : ''}
              ${g.totalMarginDebtTwd > 0 ? ` ｜ 融資借款 <strong class="num">${mMoney(formatCompactTwd(g.totalMarginDebtTwd))}</strong>` : ''}
            </div>
          </div>
          <div class="holding-pnl-col" style="display:flex;align-items:flex-start;gap:6px;">
            <div>
              <div class="holding-pnl-val num ${pnlClass}">${g.isUS ? mMoney(formatSignedCurrencyUsd(groupPnlUsd, 2)) : mMoney(formatSignedCurrencyTwd(g.totalPnlTwd))}</div>
              <div class="holding-pnl-pct num ${pnlClass}">${formatSignedPct(g.totalPnlPct)}</div>
            </div>
            <span class="holding-group-chevron" aria-hidden="true">▾</span>
          </div>
        </div>

        ${(g.totalDividendTwd || 0) > 0 ? (g.includeDividend ? `
          <div class="holding-dividend-row num" style="text-align:left;">
            <span class="holding-div-included-badge">已計入除權息 ${mMoney(g.isUS ? `+${formatCurrencyUsd(groupDivRaw, 2)}` : `+NT$${formatNum(g.totalDividendTwd, 0)}`)}</span>
          </div>
        ` : (g.isUS ? `
          <div class="holding-dividend-row num" style="text-align:left;">
            累計除權息 <strong class="text-up">${mMoney(`+${formatCurrencyUsd(groupDivRaw, 2)}`)}</strong>｜含息總損益 <strong class="${g.totalPnlWithDivTwd > 0 ? 'text-up' : g.totalPnlWithDivTwd < 0 ? 'text-down' : 'text-muted'}">${mMoney(formatSignedCurrencyUsd(groupPnlWithDivUsd, 2))}</strong> (${formatSignedPct(g.totalPnlWithDivPct)})
          </div>
        ` : `
          <div class="holding-dividend-row num" style="text-align:left;">
            累計除權息 <strong class="text-up">${mMoney(`+NT$${formatNum(g.totalDividendTwd, 0)}`)}</strong>｜含息總損益 <strong class="${g.totalPnlWithDivTwd > 0 ? 'text-up' : g.totalPnlWithDivTwd < 0 ? 'text-down' : 'text-muted'}">${mMoney(formatSignedCurrencyTwd(g.totalPnlWithDivTwd))}</strong> (${formatSignedPct(g.totalPnlWithDivPct)})
          </div>
        `)) : ''}

        <div class="holding-mid-grid">
          <div>
            <div class="holding-mid-label">${g.hasDerivOnly ? '合併口數' : '合併總數量'}</div>
            <div class="holding-mid-val num">${qtyDisplay}</div>
          </div>
          <div>
            <div class="holding-mid-label">現價</div>
            <div class="holding-mid-val num">${mMoney(`${currencyPrefix}${formatPrice(g.latestPrice, g.isUS ? 4 : 2)}`)}</div>
          </div>
          <div>
            <div class="holding-mid-label">加權均價</div>
            <div class="holding-mid-val num">${mMoney(`${currencyPrefix}${formatPrice(g.avgCost, g.isUS ? 4 : 2)}`)}</div>
            ${(g.includeFeeTax !== false && (groupBuyFeeNative || 0) > 0) ? `<div class="kpi-sub num" style="font-size:10px;margin-top:1px;">含買進費 ${mMoney(groupBrokerCcy === 'USD' ? formatCurrencyUsd(groupBuyFeeNative, 2) : `NT$${formatNum(groupBuyFeeNative, 0)}`)}</div>` : ''}
          </div>
          <div>
            <div class="holding-mid-label">${g.hasDerivOnly ? '合併名目曝險' : '合併總市值'}</div>
            <div class="holding-mid-val num">${g.isUS ? `${mMoney(formatCurrencyUsd(groupMarketValUsd, 2))}<div class="kpi-sub num" style="font-size:10px;margin-top:1px;">≈ ${mMoney(formatCompactTwd(groupMarketValUsd * fx))}</div>` : mMoney(formatCompactTwd(g.totalMarketValueTwd))}</div>
          </div>
        </div>
      </button>

      ${isExpanded ? `
        <div class="holding-group-children">
          ${g.lots.map((lot) => renderHoldingSublotHtml(lot)).join('')}
        </div>
      ` : ''}
    </article>
  `;
}

function renderCompactHoldingsTableHtml(groups) {
  return `
    <div class="holdings-compact-table-wrap">
      <table class="holdings-compact-table">
        <thead>
          <tr>
            <th>標的 / 帳戶</th>
            <th class="is-num">總數量 / 均價</th>
            <th class="is-num">現價 / 今日%</th>
            <th class="is-num">總損益</th>
          </tr>
        </thead>
        <tbody>
          ${groups
            .map((g) => {
              const currencyPrefix = g.isUS ? 'US$' : 'NT$';
              const groupPnlUsd = g.isUS ? g.lots.reduce((s, l) => s + (l._pnl || 0), 0) : 0;
              const groupDivRaw = g.isUS ? g.lots.reduce((s, l) => s + (l._dividendRaw || 0), 0) : 0;
              const pnlClass = g.totalPnlTwd > 0 ? 'text-up' : g.totalPnlTwd < 0 ? 'text-down' : 'text-muted';
              const dayPctClass = g.dayPct > 0 ? 'text-up' : g.dayPct < 0 ? 'text-down' : 'text-muted';
              const qtyTxt = mQty(formatCompactHoldingQty(g.totalShares, g.isUS, g.hasDerivOnly));
              const isExpanded = Boolean(state.holdingGroupExpanded[g.key]);
              const dayTxt = g.dayPct !== null && !g.hasDerivOnly ? formatSignedPct(g.dayPct) : '--';

              return `
                <tr class="holdings-compact-row" data-toggle-holding-group="${escapeHtml(g.key)}">
                  <td>
                    <div class="holdings-compact-sym num">${escapeHtml(g.symbol)} <span style="font-weight:500;font-size:12px;">${escapeHtml(g.name)}</span>${g.isUS ? ' <span class="badge-usd" style="font-size:9px;padding:0 4px;">USD</span>' : ''}${g.isSubBroker ? ' <span class="badge-subbroker" style="font-size:9px;padding:0 4px;">台幣複委託</span>' : ''}</div>
                    <div class="holdings-compact-sub">${escapeHtml(g.broker)}${g.lots.length > 1 ? ` · ${g.lots.length}筆` : ''}${g.totalPledgedShares > 0 ? ' · 質押' : ''}</div>
                  </td>
                  <td class="is-num num">
                    <div>${qtyTxt}</div>
                    <div class="holdings-compact-sub">${mMoney(`${currencyPrefix}${formatPrice(g.avgCost, g.isUS ? 4 : 2)}`)}${(g.includeFeeTax !== false && !g.isUS && (g.totalBuyFeeTwd || 0) > 0) ? ` · 含買進費 ${mMoney(`NT$${formatNum(g.totalBuyFeeTwd, 0)}`)}` : ''}</div>
                  </td>
                  <td class="is-num num">
                    <div>${mMoney(`${currencyPrefix}${formatPrice(g.latestPrice, g.isUS ? 4 : 2)}`)}</div>
                    <div class="${dayPctClass}" style="font-size:11px;font-weight:600;">${dayTxt}</div>
                  </td>
                  <td class="is-num num ${pnlClass}">
                    <div style="font-weight:700;">${g.isUS ? mMoney(formatSignedCurrencyUsd(groupPnlUsd, 2)) : mMoney(formatSignedCurrencyTwd(g.totalPnlTwd))}</div>
                    <div style="font-size:11px;">${formatSignedPct(g.totalPnlPct)}</div>
                    ${(g.totalDividendTwd || 0) > 0 ? `<div class="compact-div-sub">${g.includeDividend ? '已含息' : '息'} ${mMoney(g.isUS ? `+${formatCurrencyUsd(groupDivRaw, 2)}` : `+${formatNum(g.totalDividendTwd, 0)}`)}</div>` : ''}
                  </td>
                </tr>
                ${isExpanded ? `
                  <tr class="holdings-compact-detail-row">
                    <td colspan="4">
                      <div class="holdings-compact-actions">
                        ${g.lots
                          .map((lot) => {
                            const { tradeLabel } = getHoldingTradeBadgeMeta(lot);
                            const lotQty = lot._isDeriv
                              ? mQty(`${formatPrice(lot._shares, 2)}口`)
                              : mQty(formatCompactHoldingQty(lot._shares, lot._isUS, false));
                            const lotPnlCls = lot._pnlTwd > 0 ? 'text-up' : lot._pnlTwd < 0 ? 'text-down' : 'text-muted';
                            return `
                              <div class="holdings-compact-action-item">
                                <span>
                                  <strong>${escapeHtml(tradeLabel)}</strong> · ${lotQty} @ ${mMoney(`${currencyPrefix}${formatPrice(lot._effectiveAvgCost ?? lot._cost, 2)}`)}${(lot._buyFeeTwd || 0) > 0 ? `（含買進費 ${mMoney(`NT$${formatNum(lot._buyFeeTwd, 0)}`)}）` : ''}
                                  ｜ 損益 <strong class="num ${lotPnlCls}">${mMoney(formatSignedCurrencyTwd(lot._pnlTwd))}</strong>
                                  ${lot.採用策略 ? ` ｜ ${escapeHtml(lot.採用策略)}` : ''}
                                </span>
                                <span class="holding-actions">
                                  <button type="button" class="btn btn-secondary btn-sm" data-record-dividend="${escapeHtml(lot.ID)}">除權息</button>
                                  <button type="button" class="btn btn-secondary btn-sm" data-jump-strategy="${escapeHtml(lot.ID)}">試算</button>
                                  <button type="button" class="btn btn-danger btn-sm" data-sell-holding="${escapeHtml(lot.ID)}">${lot._isDeriv ? '平倉' : '賣出'}</button>
                                  <button type="button" class="btn btn-secondary btn-sm" data-edit-holding="${escapeHtml(lot.ID)}">編輯</button>
                                </span>
                              </div>
                            `;
                          })
                          .join('')}
                      </div>
                    </td>
                  </tr>
                ` : ''}
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderHoldingsListPanel(allMetrics) {
  const accounts = getPortfolioHoldingsFilterBrokers(allMetrics.enrichedHoldings);
  if (state.portfolioBroker !== 'ALL' && !accounts.includes(state.portfolioBroker)) {
    state.portfolioBroker = 'ALL';
  }

  document.getElementById('portfolio-market-pills').innerHTML = [
    { key: 'ALL', label: '全部市場' },
    { key: 'TW', label: 'TW 台股/期權' },
    { key: 'US', label: 'US 美股' },
  ]
    .map(
      (m) =>
        `<button type="button" class="seg-btn ${state.portfolioMarket === m.key ? 'active' : ''}" data-port-market="${m.key}">${m.label}</button>`
    )
    .join('');

  document.getElementById('portfolio-broker-pills').innerHTML = [
    { key: 'ALL', label: '全部帳戶' },
    ...accounts.map((b) => ({ key: b, label: b })),
  ]
    .map(
      (p) =>
        `<button type="button" class="pill-btn ${state.portfolioBroker === p.key ? 'active' : ''}" data-port-broker="${escapeHtml(p.key)}">${escapeHtml(p.label)}</button>`
    )
    .join('');

  const sortSelect = document.getElementById('portfolio-sort-select');
  if (sortSelect) sortSelect.value = state.portfolioSortBy || 'marketValue';

  const viewToggleBtn = document.getElementById('btn-toggle-holdings-view');
  if (viewToggleBtn) {
    viewToggleBtn.textContent = state.portfolioViewMode === 'compact' ? '▦ 群組卡片' : '☰ 精簡列表';
  }
  syncUnrealizedFeeToolbarUI();

  const totalNavBase = allMetrics.combinedNavTwd > 0 ? allMetrics.combinedNavTwd : allMetrics.totalExposureTwd;
  const filtered = allMetrics.enrichedHoldings.filter((h) => {
    const matchBroker = state.portfolioBroker === 'ALL' || String(h.券商).trim() === state.portfolioBroker;
    const matchMarket = state.portfolioMarket === 'ALL' || (state.portfolioMarket === 'US' ? h._isUS : !h._isUS);
    return matchBroker && matchMarket;
  });

  const holdingsListEl = document.getElementById('holdings-list');
  if (filtered.length === 0) {
    holdingsListEl.innerHTML = '<div class="empty-state">此篩選條件下尚無持股或衍生性商品部位。</div>';
    return;
  }

  const groups = groupHoldingsByBrokerAndSymbol(filtered, totalNavBase);
  if (state.portfolioViewMode === 'compact') {
    holdingsListEl.innerHTML = renderCompactHoldingsTableHtml(groups);
  } else {
    holdingsListEl.innerHTML = groups.map((g) => renderGroupedHoldingCardHtml(g, totalNavBase)).join('');
  }
}

function renderTransactionsPanel() {
  const accounts = getAllFilterableAccountNames();
  document.getElementById('tx-broker-pills').innerHTML = [
    { key: 'ALL', label: '全部帳戶' },
    ...accounts.map((b) => ({ key: b, label: b })),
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
                日期 ${escapeHtml(normalizeDateStr(t.日期))} ｜ 數量 ${mQty(formatPrice(toNum(t.股數) || 0, 4))} @ ${mMoney(`${isUS ? '$' : 'NT$'}${formatPrice(toNum(t.成交價) || 0, 2)}`)} ｜ ${(t.手續費 !== undefined && t.手續費 !== '') || (t.交易稅 !== undefined && t.交易稅 !== '') ? `手續費 ${mMoney(formatNum(toNum(t.手續費) || 0, 0))}${(toNum(t.交易稅) || 0) > 0 ? ` ／ 交易稅 ${mMoney(formatNum(toNum(t.交易稅) || 0, 0))}${toNum(t['交易稅率%']) ? ` (${toNum(t['交易稅率%'])}%)` : ''}` : ''}` : `費稅 ${mMoney(formatNum(toNum(t.手續費與稅) || 0, 0))}`}
              </div>
            </div>
            <div class="holding-pnl-col">
              <div class="holding-pnl-val num ${pnlClass}">${mMoney(formatSignedCurrencyTwd(pnl))}</div>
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

function renderCashflowsPanel() {
  const accounts = getUserAccountsList();
  document.getElementById('cashflow-account-pills').innerHTML = [
    { key: 'ALL', label: '全部帳戶' },
    ...accounts.map((a) => ({ key: a, label: a })),
  ]
    .map(
      (p) =>
        `<button type="button" class="pill-btn ${state.cashflowAccountFilter === p.key ? 'active' : ''}" data-cf-account="${escapeHtml(p.key)}">${escapeHtml(p.label)}</button>`
    )
    .join('');

  const flows = (state.dashboard.cashflows || [])
    .filter((c) => state.cashflowAccountFilter === 'ALL' || String(c.帳戶名稱).trim() === state.cashflowAccountFilter)
    .slice()
    .sort((a, b) => (String(b.日期 || '') > String(a.日期 || '') ? 1 : -1));

  const listEl = document.getElementById('cashflows-list');
  if (flows.length === 0) {
    listEl.innerHTML = '<div class="empty-state">尚無資金收支流水，點擊右上角「＋記帳」3 秒新增。</div>';
    return;
  }

  listEl.innerHTML = flows
    .map((c) => {
      const isIncome = String(c.收支別 || '').trim() === '收入';
      const amt = Math.abs(toNum(c.金額) || 0);
      const cfCcy = c.幣別 ? normalizeCurrency(c.幣別) : getBrokerCurrency(c.帳戶名稱);
      const cfAmtDisplay = cfCcy === 'USD'
        ? `${isIncome ? '+' : '-'}${formatCurrencyUsd(amt, 2)}`
        : `${isIncome ? '+' : '-'}NT$ ${formatNum(amt, 0)}`;
      return `
        <article class="holding-card">
          <div class="holding-top">
            <div>
              <div class="holding-title-line">
                <span class="holding-symbol">${escapeHtml(c.類別圖示 || '⚖️ 其他調整')}</span>
                <span class="badge ${isIncome ? 'badge-margin' : 'badge-short'}">${escapeHtml(c.收支別)}</span>
                <span class="badge badge-neutral">${escapeHtml(c.帳戶名稱)}</span>
                ${cfCcy === 'USD' ? '<span class="badge-usd">USD</span>' : ''}
              </div>
              <div class="kpi-sub" style="margin-top:4px;">
                日期 ${escapeHtml(normalizeDateStr(c.日期))}${c.備註 ? ` ｜ ${escapeHtml(c.備註)}` : ''}
              </div>
            </div>
            <div class="holding-pnl-col">
              <div class="holding-pnl-val num ${isIncome ? 'text-up' : 'text-down'}">${mMoney(cfAmtDisplay)}</div>
              <button type="button" class="btn btn-secondary btn-sm" style="margin-top:4px;" data-edit-cashflow="${escapeHtml(c.ID)}">編輯</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

// ============================ 分頁三：策略檢查表與智慧單試算 ============================

const STRATEGY_FILTER_UNASSIGNED = '__UNASSIGNED__';

function setStrategyPageFilter(filterKey) {
  const next = filterKey === undefined || filterKey === null || filterKey === ''
    ? 'ALL'
    : String(filterKey).trim();
  state.strategyPageFilter = next || 'ALL';
  try {
    localStorage.setItem(STORAGE_KEYS.STRATEGY_PAGE_FILTER, state.strategyPageFilter);
  } catch (_) { /* ignore */ }
  renderStrategyFilterAndFocusPanel();
  renderStrategyRulesList();
}

function getStrategyHoldingCountMap(holdings) {
  const countMap = new Map();
  let unassignedCount = 0;
  (holdings || []).forEach((h) => {
    const sName = String(h.採用策略 ?? '').trim();
    if (!sName) {
      unassignedCount++;
      return;
    }
    countMap.set(sName, (countMap.get(sName) || 0) + 1);
  });
  return { countMap, unassignedCount };
}

function renderStrategyFilterAndFocusPanel() {
  const pillsEl = document.getElementById('strategy-filter-pills');
  const selectEl = document.getElementById('strategy-filter-select');
  const focusEl = document.getElementById('strategy-focus-panel');
  if (!pillsEl || !focusEl) return;

  const strategies = sortStrategies(state.dashboard.strategies || []);
  const allMetrics = computePortfolioMetrics('ALL', 'ALL');
  const enrichedHoldings = allMetrics.enrichedHoldings || [];
  const { countMap, unassignedCount } = getStrategyHoldingCountMap(enrichedHoldings);

  // 驗證記憶中的篩選策略是否仍存在（若已刪除則自動退回 ALL）
  let currentFilter = String(state.strategyPageFilter ?? 'ALL').trim() || 'ALL';
  if (
    currentFilter !== 'ALL' &&
    currentFilter !== STRATEGY_FILTER_UNASSIGNED &&
    !strategies.some((s) => stratNameEq(s.策略名稱, currentFilter))
  ) {
    currentFilter = 'ALL';
    state.strategyPageFilter = 'ALL';
    try {
      localStorage.setItem(STORAGE_KEYS.STRATEGY_PAGE_FILTER, 'ALL');
    } catch (_) { /* ignore */ }
  }

  const pillDefs = [
    { key: 'ALL', label: '全部', count: enrichedHoldings.length },
    ...strategies.map((s) => {
      const sName = String(s.策略名稱 ?? '').trim();
      return {
        key: sName,
        label: sName || '（未命名策略）',
        count: countMap.get(sName) || 0,
      };
    }),
    { key: STRATEGY_FILTER_UNASSIGNED, label: '未分類', count: unassignedCount },
  ];

  pillsEl.innerHTML = pillDefs
    .map((p) => {
      const isActive = p.key === currentFilter || (
        p.key !== 'ALL' &&
        p.key !== STRATEGY_FILTER_UNASSIGNED &&
        currentFilter !== 'ALL' &&
        currentFilter !== STRATEGY_FILTER_UNASSIGNED &&
        stratNameEq(p.key, currentFilter)
      );
      return `<button type="button" class="strategy-filter-pill ${isActive ? 'active' : ''}" role="tab" aria-selected="${isActive ? 'true' : 'false'}" data-strategy-filter="${escapeHtml(p.key)}"><span>${escapeHtml(p.label)}</span><span class="strategy-pill-count">${p.count}</span></button>`;
    })
    .join('');

  if (selectEl) {
    selectEl.innerHTML = pillDefs
      .map((p) => {
        const isSelected = p.key === currentFilter || (
          p.key !== 'ALL' &&
          p.key !== STRATEGY_FILTER_UNASSIGNED &&
          currentFilter !== 'ALL' &&
          currentFilter !== STRATEGY_FILTER_UNASSIGNED &&
          stratNameEq(p.key, currentFilter)
        );
        return `<option value="${escapeHtml(p.key)}" ${isSelected ? 'selected' : ''}>${escapeHtml(p.label)} (${p.count})</option>`;
      })
      .join('');
    selectEl.value = currentFilter;
  }

  if (currentFilter === 'ALL') {
    focusEl.classList.add('hidden');
    focusEl.innerHTML = '';
    return;
  }

  focusEl.classList.remove('hidden');
  const isUnassigned = currentFilter === STRATEGY_FILTER_UNASSIGNED;
  const matchedIdx = isUnassigned
    ? -1
    : strategies.findIndex((s) => stratNameEq(s.策略名稱, currentFilter));
  const stratObj = matchedIdx >= 0 ? strategies[matchedIdx] : null;
  const filteredHoldings = enrichedHoldings.filter((h) => {
    const hStrat = String(h.採用策略 ?? '').trim();
    return isUnassigned ? hStrat === '' : stratNameEq(hStrat, currentFilter);
  });

  const totalMvTwd = filteredHoldings.reduce((s, h) => s + (Number(h._marketValueTwd) || 0), 0);
  const totalUsdMvTwd = filteredHoldings.reduce((s, h) => s + (h._isUS ? (Number(h._marketValueTwd) || 0) : 0), 0);
  const totalCostTwd = filteredHoldings.reduce((s, h) => s + (Number(h._costBaseTwd) || 0), 0);
  const totalPnlTwd = filteredHoldings.reduce((s, h) => s + (Number(h._pnlTwd) || 0), 0);
  const totalPnlPct = totalCostTwd > 0 ? roundTo((totalPnlTwd / totalCostTwd) * 100, 2) : 0;
  const weightDenom = allMetrics.investNavTwd > 0 ? allMetrics.investNavTwd : allMetrics.totalExposureTwd;
  const weightPct = weightDenom > 0 ? roundTo((totalMvTwd / weightDenom) * 100, 1) : 0;
  const pnlCls = totalPnlTwd > 0 ? 'text-up' : totalPnlTwd < 0 ? 'text-down' : '';

  const typeLabelMap = { none: '無策略', dividend: '長線存股', grid: '存股網格', swing: '波段策略' };
  let ruleBadgesHtml = '';
  let rulesDescHtml = '';
  let editBtnHtml = '';
  let addHoldingBtnHtml = '';
  const displayName = isUnassigned ? '未分類持股' : (String(stratObj ? stratObj.策略名稱 : currentFilter).trim());

  if (stratObj) {
    const sName = String(stratObj.策略名稱 ?? '').trim();
    const sId = String(stratObj.ID ?? '').trim();
    const sRow = stratObj._rowIndex !== undefined && stratObj._rowIndex !== null ? String(stratObj._rowIndex) : '';
    const sType = String(stratObj.策略類型 ?? 'none').trim().toLowerCase();
    const checks = parseChecklistItems(stratObj.買進前檢查項目JSON);
    const tiers = parseTrailingTiers(stratObj.階梯移動停利JSON);
    const noteText = String(stratObj.備註 ?? '').trim();
    const badgeParts = [`<span class="badge badge-spot">${escapeHtml(typeLabelMap[sType] || sType)}</span>`];
    if (sType === 'grid' && stratObj['網格間距%']) badgeParts.push(`<span class="badge badge-margin">網格 ${escapeHtml(stratObj['網格間距%'])}%</span>`);
    if (sType === 'swing' && stratObj['防守停損%']) badgeParts.push(`<span class="badge badge-margin">停損 ${escapeHtml(stratObj['防守停損%'])}%</span>`);
    if (sType === 'swing' && stratObj['保本啟動獲利%']) badgeParts.push(`<span class="badge badge-neutral">保本 +${escapeHtml(stratObj['保本啟動獲利%'])}%</span>`);
    if (sType === 'swing' && tiers.length) badgeParts.push(`<span class="badge badge-neutral">移動停利 ${tiers.length} 階</span>`);
    if (checks.length) badgeParts.push(`<span class="badge badge-neutral">檢查 ${checks.length} 項</span>`);
    ruleBadgesHtml = badgeParts.join('');
    rulesDescHtml = noteText
      ? escapeHtml(noteText)
      : (checks.length > 0 ? `已設定 ${checks.length} 項買進前檢查規則` : '尚未填寫規則');
    editBtnHtml = `<button type="button" class="btn btn-secondary btn-sm" data-edit-strategy="${escapeHtml(sName)}" data-strategy-id="${escapeHtml(sId)}" data-strategy-row-index="${escapeHtml(sRow)}" data-strategy-index="${matchedIdx}">編輯策略</button>`;
    addHoldingBtnHtml = `<button type="button" class="btn btn-primary btn-sm" data-add-holding-for-strategy="${escapeHtml(sName)}">+ 新增此策略持股</button>`;
  } else {
    rulesDescHtml = '尚未綁定任何策略標籤的持股部位';
    addHoldingBtnHtml = `<button type="button" class="btn btn-primary btn-sm" data-add-holding-for-strategy="">+ 新增持股</button>`;
  }

  const pnlModeHint = typeof getUnrealizedModeCaption === 'function'
    ? getUnrealizedModeCaption().replace(/^目前口徑：/, '')
    : '';
  const summaryHtml = `
    <div class="strategy-focus-summary">
      <div class="strategy-focus-head">
        <div>
          <div class="strategy-focus-title-row">
            <h3 class="strategy-focus-name">${escapeHtml(displayName)}</h3>
            ${ruleBadgesHtml}
            <span class="badge badge-neutral">${filteredHoldings.length} 檔部位</span>
          </div>
          <p class="strategy-focus-rules">${rulesDescHtml}</p>
        </div>
        <div class="strategy-focus-actions">
          ${editBtnHtml}
          ${addHoldingBtnHtml}
        </div>
      </div>
      <div class="strategy-focus-stats">
        <div class="strategy-stat-cell">
          <div class="strategy-stat-label">總市值（折合台幣）</div>
          <div class="strategy-stat-value">${mMoney(formatCurrencyTwd(totalMvTwd))}</div>
          ${totalUsdMvTwd > 0 ? `<div class="strategy-stat-sub">含美股 ${mMoney(formatCompactTwd(totalUsdMvTwd))}</div>` : '<div class="strategy-stat-sub">依即時匯率換算</div>'}
        </div>
        <div class="strategy-stat-cell">
          <div class="strategy-stat-label">佔投資部位權重</div>
          <div class="strategy-stat-value">${weightPct.toFixed(1)}%</div>
          <div class="strategy-stat-sub">以投資部位淨值計算</div>
        </div>
        <div class="strategy-stat-cell">
          <div class="strategy-stat-label">投入總成本</div>
          <div class="strategy-stat-value">${mMoney(formatCurrencyTwd(totalCostTwd))}</div>
          <div class="strategy-stat-sub">${state.pnlIncludeFeeTax === false ? '純價差成本基礎' : '含買進手續費基礎'}</div>
        </div>
        <div class="strategy-stat-cell">
          <div class="strategy-stat-label">未實現損益</div>
          <div class="strategy-stat-value ${pnlCls}">${mMoney(formatSignedCurrencyTwd(totalPnlTwd))}</div>
          <div class="strategy-stat-sub ${pnlCls}">${formatSignedPct(totalPnlPct)}${pnlModeHint ? ` ・ ${escapeHtml(pnlModeHint)}` : ''}</div>
        </div>
      </div>
    </div>
  `;

  let holdingsHtml = '';
  if (filteredHoldings.length === 0) {
    holdingsHtml = `
      <div class="strategy-empty-state">
        <p>此策略目前尚無持股</p>
        <div class="strategy-empty-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-strategy-filter="ALL">返回全部策略</button>
          ${isUnassigned
            ? '<button type="button" class="btn btn-primary btn-sm" data-add-holding-for-strategy="">+ 新增持股</button>'
            : `<button type="button" class="btn btn-primary btn-sm" data-add-holding-for-strategy="${escapeHtml(displayName)}">+ 新增持股至此策略</button>`}
        </div>
      </div>
    `;
  } else {
    const sortedRows = filteredHoldings.slice().sort((a, b) => (Number(b._marketValueTwd) || 0) - (Number(a._marketValueTwd) || 0));
    holdingsHtml = `
      <div class="strategy-focus-holdings">
        ${sortedRows
          .map((h) => {
            const isUS = Boolean(h._isUS);
            const isUsdAcc = getBrokerCurrency(h.券商) === 'USD';
            const sharesText = mMoney(formatSharesDisplay(Math.abs(toNum(h.股數) || 0), isUS));
            const avgCostText = mMoney(isUS ? formatCurrencyUsd(h._displayAvgCost || h.成本均價, 2) : formatNum(h._displayAvgCost || h.成本均價, 2));
            const priceText = isUS ? formatCurrencyUsd(h._price || h.現價, 2) : formatNum(h._price || h.現價, 2);
            const rowPnlNative = isUsdAcc ? (Number(h._pnl) || 0) : (Number(h._pnlTwd) || 0);
            const rowPnlCls = rowPnlNative > 0 ? 'text-up' : rowPnlNative < 0 ? 'text-down' : '';
            const rowPnlText = isUS && isUsdAcc
              ? `${mMoney(formatSignedCurrencyUsd(h._pnl || 0, 2))} (${formatSignedPct(h._pnlPct || 0)})`
              : `${mMoney(formatSignedCurrencyTwd(h._pnlTwd || 0))} (${formatSignedPct(h._pnlPct || 0)})`;
            const usdSubText = isUsdAcc ? ` ≈ ${mMoney(formatSignedCurrencyTwd(h._pnlTwd || 0))}` : '';
            const isShortOrDeriv = h._isDeriv || String(h.交易類型 || '').trim() === '融券';
            return `
              <div class="strategy-holding-row">
                <div class="strategy-holding-main">
                  <div class="strategy-holding-title">
                    <span>${escapeHtml(h.代號)}</span>
                    <span>${escapeHtml(h.名稱)}</span>
                    <span class="badge badge-neutral">${escapeHtml(h.券商)}</span>
                    <span class="badge badge-spot">${escapeHtml(h.交易類型 || '現股')}</span>
                  </div>
                  <div class="strategy-holding-meta">
                    數量：${sharesText} ｜ 均價：${avgCostText} ｜ 現價：${escapeHtml(priceText)}
                  </div>
                  ${buildHoldingMaQuickHtml(h.代號)}
                </div>
                <div class="strategy-holding-metrics">
                  <span class="strategy-holding-price">市值 ${mMoney(formatCurrencyTwd(h._marketValueTwd || 0))}</span>
                  <span class="strategy-holding-pnl ${rowPnlCls}">${rowPnlText}${usdSubText}</span>
                </div>
                <div class="strategy-holding-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-jump-strategy="${escapeHtml(h.ID)}">智慧單試算</button>
                  <button type="button" class="btn btn-danger btn-sm" data-sell-holding="${escapeHtml(h.ID)}">${isShortOrDeriv ? '平倉' : '賣出'}</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-edit-holding="${escapeHtml(h.ID)}">編輯</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  focusEl.innerHTML = summaryHtml + holdingsHtml;
}

function openSortOrderModal(target) {
  try {
    const cleanTarget = String(target ?? '').trim().toLowerCase() === 'strategies' ? 'strategies' : 'accounts';
    const settingsModal = document.getElementById('modal-settings');
    if (settingsModal && !settingsModal.classList.contains('hidden')) {
      closeModal('modal-settings');
    }

    let items = [];
    if (cleanTarget === 'accounts') {
      const funds = sortAccounts((state.dashboard && state.dashboard.funds) || []);
      items = funds
        .map((f) => {
          if (!f || typeof f !== 'object') return null;
          const name = String(f.券商 ?? '').trim();
          if (!name) return null;
          const accType = String(f.帳戶類型 ?? '證券戶').trim();
          const ccy = normalizeCurrency(f.幣別);
          return { key: name, label: name, meta: `${accType} · ${ccy}` };
        })
        .filter(Boolean);
    } else {
      const strategies = sortStrategies((state.dashboard && state.dashboard.strategies) || []);
      const typeLabelMap = { none: '無策略', dividend: '長線存股', grid: '存股網格', swing: '波段策略' };
      items = strategies
        .map((s) => {
          if (!s || typeof s !== 'object') return null;
          const name = String(s.策略名稱 ?? '').trim();
          const id = s.ID !== undefined && s.ID !== null ? String(s.ID).trim() : '';
          const key = id || name;
          if (!key) return null;
          const sType = String(s.策略類型 ?? 'none').trim().toLowerCase();
          return { key, label: name || '（未命名策略）', meta: typeLabelMap[sType] || sType };
        })
        .filter(Boolean);
    }

    state.sortModal = { target: cleanTarget, items, dragIndex: -1, touchDrag: null };
    const titleEl = document.getElementById('modal-sort-order-title');
    const subtitleEl = document.getElementById('sort-order-subtitle');
    if (titleEl) titleEl.textContent = cleanTarget === 'accounts' ? '調整帳戶排序' : '調整策略排序';
    if (subtitleEl) {
      subtitleEl.textContent = cleanTarget === 'accounts'
        ? '拖曳左側 ☰ 或點擊右側 ↑ ↓ 調整帳戶順序，儲存後同步套用至全站清單與下拉選單。'
        : '拖曳左側 ☰ 或點擊右側 ↑ ↓ 調整策略順序，儲存後同步套用至策略檢視與所有策略下拉選單。';
    }
    renderSortOrderModalList();
    openModal('modal-sort-order');
  } catch (err) {
    console.error('[openSortOrderModal]', err);
    if (typeof showToast === 'function') {
      showToast(`開啟排序視窗失敗：${err && err.message ? err.message : err}`, 'err');
    } else if (typeof alert === 'function') {
      alert(`開啟排序視窗失敗：${err && err.message ? err.message : err}`);
    }
  }
}

function renderSortOrderModalList() {
  const listEl = document.getElementById('sort-order-list');
  if (!listEl) return;
  const items = (state.sortModal && state.sortModal.items) || [];
  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state" style="padding:16px;">目前沒有可排序的${state.sortModal && state.sortModal.target === 'strategies' ? '策略' : '帳戶'}。</div>`;
    return;
  }

  listEl.innerHTML = items
    .map((it, idx) => `
      <div class="sort-order-row" role="listitem" draggable="true" data-sort-idx="${idx}" data-sort-key="${escapeHtml(it.key)}">
        <span class="sort-drag-handle" aria-label="拖曳排序" title="拖曳調整順序">☰</span>
        <span class="sort-order-rank">${idx + 1}</span>
        <div class="sort-order-info">
          <div class="sort-order-name">${escapeHtml(it.label)}</div>
          <div class="sort-order-meta">${escapeHtml(it.meta || '')}</div>
        </div>
        <div class="sort-order-actions">
          <button type="button" class="sort-move-btn" data-sort-move="up" data-sort-idx="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="上移">↑</button>
          <button type="button" class="sort-move-btn" data-sort-move="down" data-sort-idx="${idx}" ${idx === items.length - 1 ? 'disabled' : ''} aria-label="下移">↓</button>
        </div>
      </div>
    `)
    .join('');
}

function clearSortDragIndicators() {
  document.querySelectorAll('#sort-order-list .sort-order-row').forEach((row) => {
    row.classList.remove('is-dragging', 'is-drag-over-top', 'is-drag-over-bottom');
  });
}

function moveSortOrderItem(fromIdx, toIdx) {
  const items = state.sortModal && state.sortModal.items;
  if (!Array.isArray(items)) return;
  if (fromIdx < 0 || fromIdx >= items.length) return;
  const clampedTo = Math.max(0, Math.min(items.length - 1, toIdx));
  if (fromIdx === clampedTo) return;
  const [moved] = items.splice(fromIdx, 1);
  items.splice(clampedTo, 0, moved);
  renderSortOrderModalList();
}

async function saveSortOrderModal() {
  const target = state.sortModal && state.sortModal.target === 'strategies' ? 'strategies' : 'accounts';
  const items = (state.sortModal && state.sortModal.items) || [];
  const orderList = items.map((it) => String(it.key ?? '').trim()).filter(Boolean);

  // 1. 立即寫入 localStorage 並套用畫面
  setLocalSortOrder(target, orderList);
  const rankMap = {};
  orderList.forEach((k, idx) => { rankMap[k] = idx + 1; });

  if (target === 'accounts') {
    (state.dashboard.funds || []).forEach((f) => {
      const nameKey = String(f.券商 ?? '').trim();
      if (rankMap[nameKey] !== undefined) {
        f.排序 = rankMap[nameKey];
        f.sortOrder = rankMap[nameKey];
      }
    });
    state.dashboard.funds = sortAccounts(state.dashboard.funds || []);
    if (Array.isArray(state.dashboard.brokerAccounts)) {
      state.dashboard.brokerAccounts = sortAccounts(state.dashboard.brokerAccounts);
    }
  } else {
    (state.dashboard.strategies || []).forEach((s) => {
      const idKey = s.ID !== undefined && s.ID !== null ? String(s.ID).trim() : '';
      const nameKey = String(s.策略名稱 ?? '').trim();
      const rank = (idKey && rankMap[idKey] !== undefined)
        ? rankMap[idKey]
        : (nameKey && rankMap[nameKey] !== undefined ? rankMap[nameKey] : null);
      if (rank !== null) {
        s.排序 = rank;
        s.sortOrder = rank;
      }
    });
    state.dashboard.strategies = sortStrategies(state.dashboard.strategies || []);
  }

  try {
    localStorage.setItem(STORAGE_KEYS.CACHE_DASHBOARD, JSON.stringify({
      cachedAt: new Date().toISOString(),
      data: state.dashboard,
    }));
  } catch (_) { /* ignore */ }

  renderAllDashboardBoundViews();
  updateHeaderMeta();
  closeModal('modal-sort-order');

  if (orderList.length === 0) return;

  // 2. 跨裝置同步至 Google Sheets（若為舊版 Code.gs 則靜默保留本機排序）
  const hasApi = Boolean(getApiUrl());
  try {
    await apiPost({ operation: 'saveSortOrder', target, orderList });
    showToast(hasApi ? '已儲存排序並同步至雲端' : '已儲存排序順序', 'ok');
  } catch (err) {
    if (isLegacyUnknownActionError(err)) {
      showToast('已儲存本機排序（更新 Code.gs 後可跨裝置同步）', 'ok');
    } else {
      showToast(`已儲存本機排序，但雲端同步失敗：${err.message || err}`, 'warn');
    }
  }
}

function renderStrategyView() {
  const subTab = state.strategySubTab === 'ma' ? 'ma' : 'list';
  state.strategySubTab = subTab;
  const btnList = document.getElementById('strat-subtab-list');
  const btnMa = document.getElementById('strat-subtab-ma');
  const paneList = document.getElementById('strategy-subpane-list');
  const paneMa = document.getElementById('strategy-subpane-ma');
  if (btnList) {
    btnList.classList.toggle('active', subTab === 'list');
    if (typeof btnList.setAttribute === 'function') btnList.setAttribute('aria-selected', subTab === 'list' ? 'true' : 'false');
  }
  if (btnMa) {
    btnMa.classList.toggle('active', subTab === 'ma');
    if (typeof btnMa.setAttribute === 'function') btnMa.setAttribute('aria-selected', subTab === 'ma' ? 'true' : 'false');
  }
  if (paneList) {
    paneList.classList.toggle('hidden', subTab !== 'list');
    if (paneList.style) paneList.style.display = subTab === 'list' ? '' : 'none';
  }
  if (paneMa) {
    paneMa.classList.toggle('hidden', subTab !== 'ma');
    if (paneMa.style) paneMa.style.display = subTab === 'ma' ? '' : 'none';
  }

  const strategies = sortStrategies(state.dashboard.strategies || []);
  const holdings = state.dashboard.holdings || [];
  const accounts = getUserAccountsList();

  renderStrategyFilterAndFocusPanel();
  renderMaRadarAndRulesView();

  const stratSelect = document.getElementById('calc-strategy-select');
  const selectedNorm = String(state.selectedStrategyName ?? '').trim();
  if (!selectedNorm || !strategies.some((s) => stratNameEq(s.策略名稱, selectedNorm))) {
    state.selectedStrategyName = strategies[0] ? String(strategies[0].策略名稱 ?? '').trim() : '';
    state.checklistChecked = {};
    syncCalculatorInputsFromStrategy(strategies[0]);
  } else {
    state.selectedStrategyName = selectedNorm;
  }

  stratSelect.innerHTML = strategies.length
    ? strategies
        .map((s) => {
          const sName = String(s.策略名稱 ?? '').trim();
          return `<option value="${escapeHtml(sName)}" ${stratNameEq(sName, state.selectedStrategyName) ? 'selected' : ''}>${escapeHtml(sName)}</option>`;
        })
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

  // 動態填入帳戶下拉選單（不寫死任何券商）
  const brokerSelect = document.getElementById('calc-broker');
  const prevBroker = brokerSelect.value;
  brokerSelect.innerHTML = accounts.length
    ? accounts.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('')
    : '<option value="">（請先至「資產」建立帳戶）</option>';
  if (prevBroker && accounts.includes(prevBroker)) brokerSelect.value = prevBroker;

  renderStrategyCalculatorUI();
  renderStrategyRulesList();
}

function applyTheme(themeKey) {
  const key = THEME_META[themeKey] ? themeKey : 'navy';
  state.uiTheme = key;
  document.documentElement.dataset.theme = key;
  localStorage.setItem(STORAGE_KEYS.UI_THEME, key);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', THEME_META[key].themeColor);
  document.querySelectorAll('#theme-picker-grid [data-theme-pick]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themePick === key);
  });
  if (state.activeTab === 'portfolio' && state.portfolioTopTab === 'xray' && typeof renderPortfolioXrayView === 'function') {
    renderPortfolioXrayView();
  }
}

/**
 * 動態網格核心算式（順勢沿用原始基準價，反轉改用最後一次成交價作為新基準）
 */
function computeDynamicGridLevels({ anchorPrice, lastTradePrice, gridPct, trendDir, trendStep }) {
  const pct = Number(gridPct) || 0;
  const step = Math.max(0, Math.floor(Number(trendStep) || 0));
  const dir = (trendDir === 'up' || trendDir === 'down') ? trendDir : 'none';
  const anchor = Number(anchorPrice) || 0;
  const lastTrade = Number(lastTradePrice) || anchor;

  if (!anchor || !pct) {
    return {
      anchorPrice: anchor,
      lastTradePrice: lastTrade,
      gridPct: pct,
      trendDir: dir,
      trendStep: step,
      nextSell: null,
      nextSell2: null,
      nextSell3: null,
      nextBuy: null,
      nextBuy2: null,
      nextBuy3: null,
      sellStepNum: 1,
      buyStepNum: 1,
      sellBasisNote: '',
      buyBasisNote: '',
    };
  }

  // 向上賣出判斷：若目前是上漲連段或尚未觸發，沿用 anchorPrice 的第 step+1 階；若原本在下跌中，屬於反轉，改以 lastTradePrice 重算 +1 階
  const sellIsCont = dir === 'up' || dir === 'none';
  const sellBase = sellIsCont ? anchor : lastTrade;
  const sellStartStep = dir === 'up' ? step + 1 : 1;
  const nextSell = roundTo(sellBase * (1 + (sellStartStep * pct) / 100), 4);
  const nextSell2 = roundTo(sellBase * (1 + ((sellStartStep + 1) * pct) / 100), 4);
  const nextSell3 = roundTo(sellBase * (1 + ((sellStartStep + 2) * pct) / 100), 4);
  const sellBasisNote = sellIsCont
    ? `順勢第 ${sellStartStep} 格（基準 ${formatPrice(sellBase, 2)}）`
    : `反轉重設第 1 格（前低買價 ${formatPrice(sellBase, 2)}）`;

  // 向下買進判斷：若目前是下跌連段或尚未觸發，沿用 anchorPrice 的第 step+1 階；若原本在上漲中，屬於反轉，改以 lastTradePrice 重算 -1 階
  const buyIsCont = dir === 'down' || dir === 'none';
  const buyBase = buyIsCont ? anchor : lastTrade;
  const buyStartStep = dir === 'down' ? step + 1 : 1;
  const calcDown = (base, k) => Math.max(0.01, roundTo(base * (1 - (k * pct) / 100), 4));
  const nextBuy = calcDown(buyBase, buyStartStep);
  const nextBuy2 = calcDown(buyBase, buyStartStep + 1);
  const nextBuy3 = calcDown(buyBase, buyStartStep + 2);
  const buyBasisNote = buyIsCont
    ? `順勢第 ${buyStartStep} 格（基準 ${formatPrice(buyBase, 2)}）`
    : `反轉重設第 1 格（前高賣價 ${formatPrice(buyBase, 2)}）`;

  return {
    anchorPrice: anchor,
    lastTradePrice: lastTrade,
    gridPct: pct,
    trendDir: dir,
    trendStep: step,
    nextSell,
    nextSell2,
    nextSell3,
    nextBuy,
    nextBuy2,
    nextBuy3,
    sellStepNum: sellStartStep,
    buyStepNum: buyStartStep,
    sellBasisNote,
    buyBasisNote,
  };
}

function stepDynamicGridSimulation(action) {
  const baseInputPrice = toNum(document.getElementById('calc-price').value);
  const anchorEl = document.getElementById('calc-anchor-price');
  const lastEl = document.getElementById('calc-last-trade-price');
  const dirEl = document.getElementById('calc-trend-dir');
  const stepEl = document.getElementById('calc-trend-step');
  const gridPct = toNum(document.getElementById('calc-grid-pct').value);

  if (action === 'reset') {
    anchorEl.value = baseInputPrice || '';
    lastEl.value = baseInputPrice || '';
    dirEl.value = 'none';
    stepEl.value = 0;
    renderStrategyCalculatorUI();
    return;
  }

  const curAnchor = toNum(anchorEl.value) || baseInputPrice;
  const curLast = toNum(lastEl.value) || curAnchor;
  if (!curAnchor || !gridPct) {
    showToast('請先填入價格與網格間距 %', 'warn');
    return;
  }

  const curDir = dirEl.value || 'none';
  const curStep = toNum(stepEl.value) || 0;
  const lv = computeDynamicGridLevels({
    anchorPrice: curAnchor,
    lastTradePrice: curLast,
    gridPct,
    trendDir: curDir,
    trendStep: curStep,
  });

  if (action === 'up') {
    if (curDir === 'down') {
      // 由跌反轉向上：以反轉前最後買價作為新基準，第 1 格成交
      anchorEl.value = roundTo(curLast, 2);
      dirEl.value = 'up';
      stepEl.value = 1;
      lastEl.value = roundTo(lv.nextSell, 2);
    } else {
      // 順勢一路向上：保留原始基準價，階數 +1
      anchorEl.value = roundTo(curAnchor, 2);
      dirEl.value = 'up';
      stepEl.value = curStep + 1;
      lastEl.value = roundTo(lv.nextSell, 2);
    }
  } else if (action === 'down') {
    if (curDir === 'up') {
      // 由漲反轉向下：以反轉前最後賣價作為新基準，第 1 格成交
      anchorEl.value = roundTo(curLast, 2);
      dirEl.value = 'down';
      stepEl.value = 1;
      lastEl.value = roundTo(lv.nextBuy, 2);
    } else {
      // 順勢一路向下：保留原始基準價，階數 +1
      anchorEl.value = roundTo(curAnchor, 2);
      dirEl.value = 'down';
      stepEl.value = curStep + 1;
      lastEl.value = roundTo(lv.nextBuy, 2);
    }
  }

  renderStrategyCalculatorUI();
}

function syncCalculatorInputsFromStrategy(strat) {
  if (!strat) return;
  const sType = String(strat.策略類型 || 'none').trim().toLowerCase();
  if (sType === 'grid') {
    document.getElementById('calc-grid-pct').value = strat['網格間距%'] !== '' && strat['網格間距%'] !== undefined ? strat['網格間距%'] : '';
    const p = toNum(document.getElementById('calc-price').value);
    if (!document.getElementById('calc-anchor-price').value && p) document.getElementById('calc-anchor-price').value = p;
    if (!document.getElementById('calc-last-trade-price').value && p) document.getElementById('calc-last-trade-price').value = p;
  } else if (sType === 'swing') {
    document.getElementById('calc-stop-pct').value = strat['防守停損%'] !== '' && strat['防守停損%'] !== undefined ? strat['防守停損%'] : '';
    document.getElementById('calc-breakeven-pct').value = strat['保本啟動獲利%'] !== '' && strat['保本啟動獲利%'] !== undefined ? strat['保本啟動獲利%'] : '';
    document.getElementById('calc-trailing-lines').value = formatTrailingTiersToLines(strat.階梯移動停利JSON);
  }
}

function renderStrategyCalculatorUI() {
  const strategies = state.dashboard.strategies || [];
  const currentStrat = strategies.find((s) => stratNameEq(s.策略名稱, state.selectedStrategyName)) || strategies[0];
  const sType = currentStrat ? String(currentStrat.策略類型 || 'none').trim().toLowerCase() : 'none';

  const noticeEl = document.getElementById('calc-strategy-type-notice');
  const gridRow = document.getElementById('calc-grid-inputs-row');
  const swingRow = document.getElementById('calc-swing-inputs-row');
  const checklistSec = document.getElementById('calc-checklist-section');
  const smartCardsEl = document.getElementById('calc-smart-order-cards');

  gridRow.classList.toggle('hidden', sType !== 'grid');
  swingRow.classList.toggle('hidden', sType !== 'swing');
  checklistSec.classList.toggle('hidden', sType === 'none');

  if (sType === 'none') {
    noticeEl.textContent = '「無策略」純紀錄模式：不需勾選檢查清單，寫入後盤後不會跳出提醒。';
    noticeEl.className = 'status-banner is-info';
    noticeEl.classList.remove('hidden');
  } else if (sType === 'dividend') {
    noticeEl.textContent = '「長線存股」模式：僅顯示買進前檢查清單，無停損價與網格買賣點。';
    noticeEl.className = 'status-banner is-ok';
    noticeEl.classList.remove('hidden');
  } else {
    noticeEl.classList.add('hidden');
  }

  const checklistItems = sType === 'none' ? [] : parseChecklistItems(currentStrat ? currentStrat.買進前檢查項目JSON : '[]');
  const container = document.getElementById('calc-checklist-container');
  const progressBadge = document.getElementById('calc-checklist-progress');
  const confirmBtn = document.getElementById('btn-confirm-buy-holding');

  if (checklistItems.length === 0) {
    container.innerHTML = '<div class="text-muted" style="font-size:12.5px;">無需檢查項目，可直接寫入。</div>';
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

  const price = toNum(document.getElementById('calc-price').value);
  const qty = toNum(document.getElementById('calc-qty').value);
  const isUS = document.getElementById('calc-market').value === 'US';
  const unitLabel = isUS ? 'USD' : '元';
  const estAmount = price && qty ? price * qty * (isUS ? getUsdTwdRate() : 1) : null;

  if (sType === 'none' || sType === 'dividend') {
    smartCardsEl.innerHTML = `
      <div class="checklist-header" style="margin-bottom:0;">
        <span>${sType === 'none' ? '純紀錄模式（無智慧單參數）' : '長線存股模式（無停損／無網格）'}</span>
        ${estAmount ? `<span class="num text-muted" style="font-size:12px;">預計金額 ${mMoney(formatCompactTwd(estAmount))}</span>` : ''}
      </div>
    `;
  } else if (sType === 'grid') {
    const gridPct = toNum(document.getElementById('calc-grid-pct').value);
    const anchor = toNum(document.getElementById('calc-anchor-price').value) || price;
    const lastTrade = toNum(document.getElementById('calc-last-trade-price').value) || anchor;
    const trendDir = document.getElementById('calc-trend-dir').value || 'none';
    const trendStep = toNum(document.getElementById('calc-trend-step').value) || 0;
    const lv = computeDynamicGridLevels({
      anchorPrice: anchor,
      lastTradePrice: lastTrade,
      gridPct,
      trendDir,
      trendStep,
    });

    const dirLabel = trendDir === 'up'
      ? `一路上漲賣出中 (已過 ${trendStep} 格)`
      : trendDir === 'down'
      ? `一路下跌買進中 (已過 ${trendStep} 格)`
      : '剛建倉（雙向皆以原基準價起算）';

    smartCardsEl.innerHTML = `
      <div class="checklist-header" style="margin-bottom:4px;">
        <span>存股策略 — 順勢沿用 / 反轉重設網格</span>
        ${estAmount ? `<span class="num text-muted" style="font-size:12px;">部位約 ${mMoney(formatCompactTwd(estAmount))}</span>` : ''}
      </div>
      ${
        !gridPct || !anchor
          ? '<div class="text-warn" style="font-size:12.5px;">請輸入「買進／基準價格」與「網格間距 %」，張數依您當下部位彈性決定。</div>'
          : `<div class="kpi-sub" style="margin-bottom:6px;">
              狀態：<strong>${dirLabel}</strong> ｜ 連段基準 <strong class="num">${formatPrice(anchor, 2)}</strong> ｜ 最後成交 <strong class="num">${formatPrice(lastTrade, 2)}</strong>
            </div>
            <div class="smart-order-grid">
              <div class="smart-param-card">
                <div class="smart-param-label">下一格向上賣出價</div>
                <div class="smart-param-val num text-up">${formatPrice(lv.nextSell, 2)} ${unitLabel}</div>
                <div class="smart-param-sub">${lv.sellBasisNote}・張數自訂</div>
              </div>
              <div class="smart-param-card">
                <div class="smart-param-label">下一格向下買進價</div>
                <div class="smart-param-val num text-down">${formatPrice(lv.nextBuy, 2)} ${unitLabel}</div>
                <div class="smart-param-sub">${lv.buyBasisNote}・張數自訂</div>
              </div>
            </div>
            <div class="grid-ladder-preview">
              <div class="tier-row num">
                <span>向上連賣預測 (第${lv.sellStepNum}/${lv.sellStepNum + 1}/${lv.sellStepNum + 2}格)</span>
                <strong class="text-up">${formatPrice(lv.nextSell, 2)} → ${formatPrice(lv.nextSell2, 2)} → ${formatPrice(lv.nextSell3, 2)}</strong>
              </div>
              <div class="tier-row num">
                <span>向下連買預測 (第${lv.buyStepNum}/${lv.buyStepNum + 1}/${lv.buyStepNum + 2}格)</span>
                <strong class="text-down">${formatPrice(lv.nextBuy, 2)} → ${formatPrice(lv.nextBuy2, 2)} → ${formatPrice(lv.nextBuy3, 2)}</strong>
              </div>
            </div>
            <div class="grid-sim-bar">
              <button type="button" class="btn btn-secondary" data-grid-sim="up">📈 觸發上漲賣出</button>
              <button type="button" class="btn btn-secondary" data-grid-sim="down">📉 觸發下跌買進</button>
              <button type="button" class="btn btn-secondary" data-grid-sim="reset">↺ 重置基準</button>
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
        <span>波段策略 — 停損／保本與階梯移動停利（無網格）</span>
        ${estAmount ? `<span class="num text-muted" style="font-size:12px;">部位約 ${mMoney(formatCompactTwd(estAmount))}</span>` : ''}
      </div>
      <div class="smart-order-grid">
        <div class="smart-param-card">
          <div class="smart-param-label">初始防守停損價 (${stopPct ? `-${stopPct}%` : '未設'})</div>
          <div class="smart-param-val num text-down">${stopPrice ? `${formatPrice(stopPrice, 2)} ${unitLabel}` : '--'}</div>
          <div class="smart-param-sub">進場掛單防守</div>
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
                      <span>回檔 <strong>${t.pullbackPct}%</strong> 停利${protectP ? ` (約 ${formatPrice(protectP, 2)})` : ''}</span>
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
  const currentStrat = strategies.find((s) => stratNameEq(s.策略名稱, state.selectedStrategyName)) || strategies[0];
  const sType = currentStrat ? String(currentStrat.策略類型 || 'none').trim().toLowerCase() : 'none';
  const price = toNum(document.getElementById('calc-price').value);
  const unit = document.getElementById('calc-market').value === 'US' ? 'USD' : '元';

  if (sType === 'none') return '純紀錄部位';
  if (sType === 'dividend') return '長線存股紀律買進';
  if (sType === 'grid') {
    const gridPct = toNum(document.getElementById('calc-grid-pct').value);
    const anchor = toNum(document.getElementById('calc-anchor-price').value) || price;
    const lastTrade = toNum(document.getElementById('calc-last-trade-price').value) || anchor;
    const trendDir = document.getElementById('calc-trend-dir').value || 'none';
    const trendStep = toNum(document.getElementById('calc-trend-step').value) || 0;
    if (!anchor || !gridPct) return `動態網格 ${gridPct || '--'}%`;
    const lv = computeDynamicGridLevels({ anchorPrice: anchor, lastTradePrice: lastTrade, gridPct, trendDir, trendStep });
    const dirTxt = trendDir === 'up' ? `連漲${trendStep}格` : trendDir === 'down' ? `連跌${trendStep}格` : '基準';
    return `動態網格 ${gridPct}% (${dirTxt} 基準${formatPrice(anchor, 2)})｜買 ${formatPrice(lv.nextBuy, 2)}${unit}｜賣 ${formatPrice(lv.nextSell, 2)}${unit}`;
  }
  const stopPct = toNum(document.getElementById('calc-stop-pct').value) || 0;
  const bePct = toNum(document.getElementById('calc-breakeven-pct').value) || 0;
  const stopTxt = price && stopPct ? `停損 ${formatPrice(price * (1 - stopPct / 100), 2)}${unit}` : `停損 ${stopPct}%`;
  const beTxt = bePct ? `｜保本 +${bePct}%` : '';
  return `${stopTxt}${beTxt}`;
}

function buildSmartOrderParamsPayload() {
  const strategies = state.dashboard.strategies || [];
  const currentStrat = strategies.find((s) => stratNameEq(s.策略名稱, state.selectedStrategyName)) || strategies[0];
  const sType = currentStrat ? String(currentStrat.策略類型 || 'none').trim().toLowerCase() : 'none';

  if (sType === 'grid') {
    const price = toNum(document.getElementById('calc-price').value);
    const anchor = toNum(document.getElementById('calc-anchor-price').value) || price || '';
    const lastTrade = toNum(document.getElementById('calc-last-trade-price').value) || anchor || '';
    return {
      gridPct: toNum(document.getElementById('calc-grid-pct').value) || '',
      anchorPrice: anchor,
      lastTradePrice: lastTrade,
      trendDir: document.getElementById('calc-trend-dir').value || 'none',
      trendStep: toNum(document.getElementById('calc-trend-step').value) || 0,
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
  const strategies = sortStrategies(state.dashboard.strategies || []);
  const container = document.getElementById('strategy-rules-list');

  if (strategies.length === 0) {
    container.innerHTML = '<div class="empty-state">尚未建立策略模板，請點擊「+ 新增策略」。</div>';
    return;
  }

  const typeLabelMap = { none: '無策略', dividend: '長線存股', grid: '存股網格', swing: '波段策略' };
  const activeFilter = String(state.strategyPageFilter ?? 'ALL').trim();

  container.innerHTML = strategies
    .map((s, idx) => {
      const sName = String(s.策略名稱 ?? '').trim();
      const sId = String(s.ID ?? '').trim();
      const sRow = s._rowIndex !== undefined && s._rowIndex !== null ? String(s._rowIndex) : '';
      const sType = String(s.策略類型 ?? 'none').trim().toLowerCase();
      const checks = parseChecklistItems(s.買進前檢查項目JSON);
      const tiers = parseTrailingTiers(s.階梯移動停利JSON);
      const isSelected = activeFilter !== 'ALL' && activeFilter !== STRATEGY_FILTER_UNASSIGNED && stratNameEq(activeFilter, sName);
      return `
        <div class="strategy-rule-card ${isSelected ? 'is-selected-strategy' : ''}">
          <div class="strategy-rule-head strategy-rule-head-clickable" data-select-strategy-card="${escapeHtml(sName)}" title="點擊檢視此策略持股">
            <span class="strategy-rule-name">${escapeHtml(sName || '（未命名策略）')}</span>
            <div class="strategy-rule-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-strategy="${escapeHtml(sName)}" data-strategy-id="${escapeHtml(sId)}" data-strategy-row-index="${escapeHtml(sRow)}" data-strategy-index="${idx}">編輯</button>
              <button type="button" class="btn btn-danger btn-sm" data-delete-strategy="${escapeHtml(sName)}" data-strategy-id="${escapeHtml(sId)}" data-strategy-row-index="${escapeHtml(sRow)}" data-strategy-index="${idx}">刪除</button>
            </div>
          </div>
          <div class="strategy-rule-params">
            <span class="badge badge-spot">${escapeHtml(typeLabelMap[sType] || sType)}</span>
            ${sType === 'grid' && s['網格間距%'] ? `<span class="badge badge-margin">網格 ${escapeHtml(s['網格間距%'])}%</span>` : ''}
            ${sType === 'grid' ? '<span class="badge badge-neutral">順勢沿用 / 反轉重設</span>' : ''}
            ${sType === 'swing' && s['防守停損%'] ? `<span class="badge badge-margin">停損 ${escapeHtml(s['防守停損%'])}%</span>` : ''}
            ${sType === 'swing' && s['保本啟動獲利%'] ? `<span class="badge badge-neutral">保本 +${escapeHtml(s['保本啟動獲利%'])}%</span>` : ''}
            ${sType === 'swing' && tiers.length ? `<span class="badge badge-neutral">移動停利 ${tiers.length} 階</span>` : ''}
          </div>
          <div class="kpi-sub">檢查項目 ${checks.length} 項${s.備註 ? ` ・ ${escapeHtml(s.備註)}` : ''}</div>
        </div>
      `;
    })
    .join('');
}

// ============================ 分頁四：類股雷達（純台股） ============================

function normalizeSectorStock(st) {
  return {
    market: st.market || 'TW',
    symbol: String(st.c !== undefined ? st.c : (st.symbol || '')).trim(),
    name: String(st.n !== undefined ? st.n : (st.name || '')).trim(),
    price: toNum(st.p !== undefined ? st.p : st.price),
    changePct: toNum(st.d1 !== undefined ? st.d1 : st.changePct),
    change5d: toNum(st.d5 !== undefined ? st.d5 : st.change5d),
    change20d: toNum(st.d20 !== undefined ? st.d20 : st.change20d),
  };
}

function renderSectorsLoadError(errMsg) {
  const listEl = document.getElementById('sector-list');
  const summaryEl = document.getElementById('sector-summary-text');
  if (summaryEl) summaryEl.textContent = `載入失敗（${errMsg || '請稍後重試'}）`;
  if (listEl) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div style="margin-bottom:8px;">類股資料載入失敗：${escapeHtml(errMsg || '連線異常')}</div>
        <button id="btn-retry-sectors" type="button" class="btn btn-secondary btn-sm">重新載入類股</button>
      </div>
    `;
  }
}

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

  const majorOrder = ['電子上游', '電子中游', '電子下游', '網通光電', '金融', '傳產', 'ETF'];
  const majorCategories = (data.majorCategories || []).slice().sort((a, b) => {
    const ia = majorOrder.indexOf(a.majorCategory);
    const ib = majorOrder.indexOf(b.majorCategory);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return String(a.majorCategory).localeCompare(String(b.majorCategory), 'zh-Hant');
  });

  // 優先使用 subCategoryRanking；並從 majorCategories[].subGroups 展平精簡成分股 {c, n, p, d1, d5, d20}
  const mergedStocksBySub = {};
  const fallbackSubMap = {};
  majorCategories.forEach((m) => {
    (m.subGroups || []).forEach((sg) => {
      const subName = String(sg.subCategory || '').trim();
      if (!subName) return;
      if (!mergedStocksBySub[subName]) mergedStocksBySub[subName] = new Map();
      (sg.stocks || []).forEach((rawSt) => {
        if (isUSMarket(rawSt.market)) return;
        const st = normalizeSectorStock(rawSt);
        if (st.symbol && !mergedStocksBySub[subName].has(st.symbol)) {
          mergedStocksBySub[subName].set(st.symbol, st);
        }
      });
      if (!fallbackSubMap[subName]) {
        fallbackSubMap[subName] = {
          subCategory: subName,
          majorCategories: [m.majorCategory],
          count: sg.count,
          avgChangePct: sg.avgChangePct,
          avgChange5d: sg.avgChange5d,
          avgChange20d: sg.avgChange20d,
        };
      }
    });
  });

  const rankingSource = (data.subCategoryRanking && data.subCategoryRanking.length > 0)
    ? data.subCategoryRanking
    : Object.values(fallbackSubMap);
  const allSubCount = rankingSource.length;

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
    groups = rankingSource.map((r) => {
      const subStocks = Array.isArray(r.stocks) && r.stocks.length > 0
        ? r.stocks.filter((st) => !isUSMarket(st.market)).map(normalizeSectorStock)
        : Array.from((mergedStocksBySub[r.subCategory] || new Map()).values());
      return {
        key: `ALL::${r.subCategory}`,
        subCategory: r.subCategory,
        majorLabel: (r.majorCategories || []).join('・'),
        count: r.count || subStocks.length,
        avgChangePct: r.avgChangePct,
        avgChange5d: r.avgChange5d,
        avgChange20d: r.avgChange20d,
        stocks: subStocks,
      };
    });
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
      stocks: (sg.stocks || []).filter((st) => !isUSMarket(st.market)).map(normalizeSectorStock),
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

// ============================ 分頁五：心得與覆盤紀錄 ============================

function renderJournalView() {
  const journals = (state.dashboard.journals || [])
    .slice()
    .sort((a, b) => {
      const da = normalizeDateStr(a.日期);
      const db = normalizeDateStr(b.日期);
      if (da !== db) return db > da ? 1 : -1;
      const ua = String(a.更新時間 || '');
      const ub = String(b.更新時間 || '');
      if (ua !== ub) return ub > ua ? 1 : -1;
      const ia = String(a.ID || '');
      const ib = String(b.ID || '');
      if (ia !== ib) return ib > ia ? 1 : -1;
      return (b._rowIndex || 0) - (a._rowIndex || 0);
    });

  const tags = ['ALL', '紀律執行', '盤勢觀察', '追高檢討', '心態調整', '交易心得'];
  journals.forEach((j) => {
    const t = String(j['心情/盤勢標籤'] || '').trim();
    if (t && !tags.includes(t)) tags.push(t);
  });

  document.getElementById('journal-tag-pills').innerHTML = tags
    .map(
      (t) =>
        `<button type="button" class="pill-btn ${state.journalTagFilter === t ? 'active' : ''}" data-journal-tag="${escapeHtml(t)}">${t === 'ALL' ? '全部筆記' : escapeHtml(t)}</button>`
    )
    .join('');

  const q = state.journalSearch.trim().toLowerCase();
  const filtered = journals.filter((j) => {
    const tag = String(j['心情/盤勢標籤'] || '').trim();
    if (state.journalTagFilter !== 'ALL' && tag !== state.journalTagFilter) return false;
    if (!q) return true;
    const hay = `${j.標題 || ''} ${j.關聯標的代號 || ''} ${tag} ${j.心得內容 || ''}`.toLowerCase();
    return hay.includes(q);
  });

  const listEl = document.getElementById('journal-timeline-list');
  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="card empty-state">目前尚無符合條件的覆盤筆記，點擊「+ 寫覆盤」開始記錄吧！</div>';
    return;
  }

  listEl.innerHTML = filtered
    .map((j) => {
      const tag = String(j['心情/盤勢標籤'] || '交易心得').trim();
      const tagCls = tag.includes('檢討') ? 'badge-margin' : tag.includes('紀律') ? 'badge-holding' : 'badge-spot';
      return `
        <article class="journal-card">
          <div class="journal-card-head">
            <div>
              <div class="holding-title-line">
                <span class="badge badge-neutral num">${escapeHtml(normalizeDateStr(j.日期))}</span>
                <span class="badge ${tagCls}">${escapeHtml(tag)}</span>
                ${j.關聯標的代號 ? `<span class="badge badge-neutral num">${escapeHtml(j.關聯標的代號)}</span>` : ''}
              </div>
              <h3 class="journal-title">${escapeHtml(j.標題)}</h3>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-edit-journal="${escapeHtml(j.ID)}">編輯</button>
          </div>
          <p class="journal-content">${escapeHtml(j.心得內容)}</p>
        </article>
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

function populateGeminiModelSelect(selectedModel = 'gemini-3.8-flash', loadedModels = []) {
  const selectEl = document.getElementById('input-gemini-model');
  const customInput = document.getElementById('input-gemini-custom-model');
  if (!selectEl) return;

  const defaults = [
    { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash（預設・最新快速視覺模型）' },
    { id: 'gemini-3.6-flash', label: 'gemini-3.6-flash' },
    { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash（備援相容模型）' },
  ];
  const seen = new Set();
  const options = [];
  (Array.isArray(loadedModels) ? loadedModels : []).forEach((id) => {
    const clean = String(id || '').replace(/^models\//, '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    options.push({ id: clean, label: `${clean}（帳號可用）` });
  });
  defaults.forEach((d) => {
    if (!seen.has(d.id)) {
      seen.add(d.id);
      options.push(d);
    }
  });

  selectEl.innerHTML = options
    .map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.label)}</option>`)
    .concat('<option value="__custom__">手動輸入模型 ID...</option>')
    .join('');

  const targetModel = String(selectedModel || 'gemini-3.8-flash').trim() || 'gemini-3.8-flash';
  if (seen.has(targetModel)) {
    selectEl.value = targetModel;
    if (customInput) {
      customInput.classList.add('hidden');
      customInput.value = '';
    }
  } else {
    selectEl.value = '__custom__';
    if (customInput) {
      customInput.classList.remove('hidden');
      customInput.value = targetModel;
    }
  }
}

function openSettingsModal() {
  applyTheme(state.uiTheme);
  document.getElementById('input-gas-url').value = getApiUrl();
  document.getElementById('input-default-warn-ratio').value = state.defaultWarnRatio || 150;
  const geminiKeyInput = document.getElementById('input-gemini-api-key');
  if (geminiKeyInput) {
    geminiKeyInput.type = 'password';
    geminiKeyInput.value = getGeminiApiKey();
  }
  populateGeminiModelSelect(getGeminiModel(), getGeminiLoadedModels());
  const toggleKeyBtn = document.getElementById('btn-toggle-gemini-key');
  if (toggleKeyBtn) toggleKeyBtn.textContent = '顯示';
  const keyStatus = document.getElementById('gemini-key-test-status');
  if (keyStatus) keyStatus.classList.add('hidden');
  document.getElementById('settings-test-status').classList.add('hidden');
  openModal('modal-settings');
}

function ensureAccountExistsOrPrompt() {
  if (getUserAccountsList().length === 0) {
    openModal('modal-require-account');
    return false;
  }
  return true;
}

function toggleHoldingTradeFields() {
  const t = document.getElementById('holding-trade-type').value;
  const isDeriv = t === '期貨' || t === '選擇權';
  const isSpot = t === '現股';
  document.getElementById('holding-shares-label').textContent = isDeriv ? '口數 *' : '股數 *';
  document.getElementById('holding-derivative-fields').classList.toggle('hidden', !isDeriv);
  document.getElementById('holding-margin-fields').classList.toggle('hidden', t !== '融資');
  document.getElementById('holding-short-fields').classList.toggle('hidden', t !== '融券');
  document.getElementById('holding-pledge-fields').classList.toggle('hidden', !isSpot);

  const isPledged = isSpot && document.getElementById('holding-is-pledged').checked;
  document.getElementById('holding-pledged-shares-wrap').classList.toggle('hidden', !isPledged);
}

function syncHoldingCurrencyLinkage(triggerSource = 'init') {
  const brokerEl = document.getElementById('holding-broker');
  const marketEl = document.getElementById('holding-market');
  const warnEl = document.getElementById('holding-currency-warn');
  const fxWrap = document.getElementById('holding-fx-rate-wrap');
  const fxInput = document.getElementById('holding-fx-rate');
  const costLabel = document.getElementById('holding-cost-label');
  const priceLabel = document.getElementById('holding-price-label');
  const divLabel = document.getElementById('holding-dividend-label');
  const feeLabel = document.getElementById('holding-buy-fee-label');
  const isEditing = Boolean((document.getElementById('holding-id')?.value || '').trim());
  if (!brokerEl || !marketEl) return;

  let broker = brokerEl.value.trim();
  let brokerCcy = getBrokerCurrency(broker);
  let brokerCfg = getBrokerFeeConfig(broker);

  if (triggerSource === 'broker') {
    if (brokerCcy === 'USD') {
      marketEl.value = 'US';
    }
  } else if (triggerSource === 'market' && !isEditing) {
    if (marketEl.value === 'US' && brokerCcy !== 'USD' && !brokerCfg.enableTwSubBroker) {
      const subOption = Array.from(brokerEl.options).find((opt) => getBrokerCurrency(opt.value) === 'USD' || getBrokerFeeConfig(opt.value).enableTwSubBroker);
      if (subOption) {
        brokerEl.value = subOption.value;
        broker = subOption.value;
        brokerCcy = getBrokerCurrency(broker);
        brokerCfg = getBrokerFeeConfig(broker);
      }
    }
  }

  const isUsdBroker = brokerCcy === 'USD';
  const isUS = isUSMarket(marketEl.value);
  const isTwdSubBroker = !isUsdBroker && isUS;
  const priceUnit = isUS ? 'US$' : 'NT$';
  const feeUnit = isUS ? 'US$' : (isUsdBroker ? 'US$' : 'NT$');
  const ccyUnit = isUsdBroker ? 'US$' : 'NT$';
  if (costLabel) costLabel.textContent = `成本均價 (${priceUnit}) *`;
  if (priceLabel) priceLabel.textContent = `現價 (${priceUnit})`;
  if (divLabel) divLabel.textContent = `累計除權息金額 (${ccyUnit})`;
  if (feeLabel) feeLabel.textContent = `買進手續費 (${feeUnit})`;

  if (fxWrap) {
    fxWrap.classList.toggle('hidden', !isTwdSubBroker);
    if (isTwdSubBroker && fxInput && !(toNum(fxInput.value) > 0)) {
      fxInput.value = roundTo(getUsdTwdRate(), 4);
    }
  }

  if (warnEl) {
    if (isTwdSubBroker && !brokerCfg.enableTwSubBroker) {
      warnEl.textContent = '⚠️ 此台幣帳戶尚未勾選「啟用美股複委託（台幣交割）」；您仍可輸入成交結匯匯率記帳，或前往帳戶編輯開啟複委託費率模板。';
      warnEl.classList.remove('hidden');
    } else {
      warnEl.classList.add('hidden');
    }
  }
}

function recalcHoldingBuyFee(forceAuto = false) {
  const feeEl = document.getElementById('holding-buy-fee');
  const labelEl = document.getElementById('holding-buy-fee-label');
  const formulaEl = document.getElementById('holding-buy-fee-formula');
  if (!feeEl) return;

  const isEditing = Boolean((document.getElementById('holding-id')?.value || '').trim());
  const broker = document.getElementById('holding-broker').value.trim();
  const brokerCcy = getBrokerCurrency(broker);
  const isUsdBroker = brokerCcy === 'USD';
  const market = document.getElementById('holding-market').value;
  const isUS = isUSMarket(market);
  if (labelEl) {
    labelEl.textContent = `買進手續費 (${(isUsdBroker || isUS) ? 'US$' : 'NT$'})`;
  }

  const checkedRadio = document.querySelector('input[name="holding-funding-mode"]:checked');
  const mode = checkedRadio ? checkedRadio.value : 'buy';
  if (!isEditing && mode !== 'buy') {
    if (!state.holdingFeeManual || forceAuto) {
      feeEl.value = 0;
      state.holdingFeeManual = false;
    }
    if (formulaEl) {
      formulaEl.textContent = state.holdingFeeManual
        ? '已手動覆寫期初手續費（若上方填寫的成本均價已含手續費，請維持 0 元以免重複計算）'
        : '若上方填寫的成本均價已含手續費，請維持 0 元以免重複計算';
    }
    return;
  }

  const res = calcFeesAndTax({
    side: 'buy',
    broker,
    market,
    code: document.getElementById('holding-symbol').value.trim(),
    tradeType: document.getElementById('holding-trade-type').value,
    shares: toNum(document.getElementById('holding-shares').value) || 0,
    price: toNum(document.getElementById('holding-cost').value) || 0,
    multiplier: toNum(document.getElementById('holding-multiplier').value) || 1,
  });

  if (!state.holdingFeeManual || forceAuto) {
    feeEl.value = res.fee;
    state.holdingFeeManual = false;
  }
  if (formulaEl) {
    if (isEditing && state.holdingFeeManual) {
      formulaEl.textContent = `${res.feeFormulaText}（目前沿用已存紀錄，修改後按儲存即可更新）`;
    } else {
      formulaEl.textContent = state.holdingFeeManual
        ? `${res.feeFormulaText}（已手動覆寫）`
        : res.feeFormulaText;
    }
  }
}

function updateHoldingFundingPreview() {
  const groupEl = document.getElementById('holding-funding-mode-group');
  const previewEl = document.getElementById('holding-funding-preview');
  const feeWrap = document.getElementById('holding-buy-fee-wrap');
  const fxPreviewEl = document.getElementById('holding-fx-preview');
  if (!groupEl || !previewEl) return;

  if (feeWrap) feeWrap.classList.remove('hidden');

  const usdTwd = getUsdTwdRate();
  const broker = document.getElementById('holding-broker').value.trim();
  const brokerCcy = getBrokerCurrency(broker);
  const market = document.getElementById('holding-market').value;
  const isUS = isUSMarket(market);
  const isTwdSubBroker = brokerCcy === 'TWD' && isUS;
  const tradeFx = isTwdSubBroker ? ((toNum(document.getElementById('holding-fx-rate')?.value) > 0) ? toNum(document.getElementById('holding-fx-rate').value) : usdTwd) : 1;
  const rawBuyFee = Math.max(0, toNum(document.getElementById('holding-buy-fee')?.value) || 0);
  const shares = toNum(document.getElementById('holding-shares').value) || 0;
  const cost = toNum(document.getElementById('holding-cost').value) || 0;
  const sample = {
    市場: market,
    股數: shares,
    成本均價: cost,
    交易類型: document.getElementById('holding-trade-type').value,
    占用保證金: toNum(document.getElementById('holding-occupied-margin').value) || 0,
    '融資成數%': toNum(document.getElementById('holding-margin-ratio').value) ?? 60,
    '融券成數%': toNum(document.getElementById('holding-short-ratio').value) ?? 90,
  };

  if (fxPreviewEl && isTwdSubBroker) {
    const usdTotal = roundTo(computeHoldingCapitalOutlayInCcy(sample, 'USD', tradeFx) + rawBuyFee, 2);
    const twdTotal = Math.round(usdTotal * tradeFx);
    fxPreviewEl.textContent = usdTotal > 0
      ? `原幣合計 US$${formatNum(usdTotal, 2)} × ${tradeFx} ≈ NT$ ${formatNum(twdTotal, 0)}`
      : `預設帶入即時匯率 ${roundTo(usdTwd, 4)}，可改為實際交割結匯匯率`;
  }

  const checkedRadio = document.querySelector('input[name="holding-funding-mode"]:checked');
  const mode = checkedRadio ? checkedRadio.value : 'buy';
  if (mode !== 'buy') {
    previewEl.textContent = '不扣除帳戶現金（標記為期初庫存）';
    return;
  }

  const outlayInCcy = isTwdSubBroker
    ? Math.round((computeHoldingCapitalOutlayInCcy(sample, 'USD', tradeFx) + rawBuyFee) * tradeFx)
    : roundByCurrency(computeHoldingCapitalOutlayInCcy(sample, brokerCcy, usdTwd) + rawBuyFee, brokerCcy);
  previewEl.textContent = outlayInCcy > 0
    ? `預計扣款：${formatCurrencyByCode(outlayInCcy, brokerCcy)}`
    : '請輸入股數與成本均價';
}

function openHoldingModal(holdingId = '', opts = {}) {
  if (!holdingId && !ensureAccountExistsOrPrompt()) return;

  const form = document.getElementById('form-holding');
  form.reset();
  document.getElementById('holding-symbol-suggest').classList.add('hidden');
  document.getElementById('holding-name-suggest').classList.add('hidden');

  const accounts = getUserAccountsList();
  const brokerSelect = document.getElementById('holding-broker');
  brokerSelect.innerHTML = accounts
    .map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`)
    .join('');

  const stratSelect = document.getElementById('holding-strategy');
  const strategies = sortStrategies(state.dashboard.strategies || []);
  stratSelect.innerHTML = strategies
    .map((s) => {
      const sName = String(s.策略名稱 ?? '').trim();
      return `<option value="${escapeHtml(sName)}">${escapeHtml(sName)}</option>`;
    })
    .join('') || '<option value="無策略">無策略</option>';

  const fundingGroup = document.getElementById('holding-funding-mode-group');
  const shortcutBar = document.getElementById('holding-screenshot-shortcut-bar');
  const buyRadio = document.getElementById('holding-funding-buy');
  const delBtn = document.getElementById('btn-delete-holding');
  if (state.usLookupTimer) {
    clearTimeout(state.usLookupTimer);
    state.usLookupTimer = null;
  }
  state.usLookupSeq = (state.usLookupSeq || 0) + 1;
  state.holdingNameAutoValue = '';
  setHoldingUsLookupHint('');
  if (!holdingId) {
    state.holdingNameManual = false;
    document.getElementById('modal-holding-title').textContent = '新增部位';
    document.getElementById('holding-id').value = '';
    document.getElementById('holding-row-index').value = '';
    if (accounts[0]) brokerSelect.value = accounts[0];
    document.getElementById('holding-market').value = 'TW';
    document.getElementById('holding-trade-type').value = '現股';
    document.getElementById('holding-direction').value = '做多/買方';
    document.getElementById('holding-multiplier').value = 50;
    document.getElementById('holding-occupied-margin').value = 0;
    document.getElementById('holding-margin-ratio').value = 60;
    document.getElementById('holding-margin-rate').value = 6.25;
    document.getElementById('holding-short-ratio').value = 90;
    document.getElementById('holding-is-pledged').checked = false;
    document.getElementById('holding-pledged-shares').value = '';
    const buyFeeEl = document.getElementById('holding-buy-fee');
    if (buyFeeEl) buyFeeEl.value = 0;
    const fxEl = document.getElementById('holding-fx-rate');
    if (fxEl) fxEl.value = roundTo(getUsdTwdRate(), 4);
    const divTotalEl = document.getElementById('holding-dividend-total');
    if (divTotalEl) divTotalEl.value = 0;
    const divLabelEl = document.getElementById('holding-dividend-label');
    if (divLabelEl) divLabelEl.textContent = '累計除權息金額 (NT$)';
    state.holdingFeeManual = false;
    if (opts && opts.defaultStrategy !== undefined && opts.defaultStrategy !== null) {
      const defStrat = String(opts.defaultStrategy).trim();
      if (defStrat && defStrat !== 'ALL' && defStrat !== STRATEGY_FILTER_UNASSIGNED) {
        if (!strategies.some((s) => stratNameEq(s.策略名稱, defStrat))) {
          stratSelect.innerHTML += `<option value="${escapeHtml(defStrat)}">${escapeHtml(defStrat)}</option>`;
        }
        stratSelect.value = defStrat;
      }
    }
    if (buyRadio) buyRadio.checked = true;
    if (fundingGroup) fundingGroup.classList.remove('hidden');
    if (shortcutBar) shortcutBar.classList.remove('hidden');
    delBtn.classList.add('hidden');
  } else {
    const h = (state.dashboard.holdings || []).find((item) => item.ID === holdingId);
    if (!h) return;
    if (h.券商 && !accounts.includes(h.券商)) {
      brokerSelect.innerHTML += `<option value="${escapeHtml(h.券商)}">${escapeHtml(h.券商)}</option>`;
    }
    document.getElementById('modal-holding-title').textContent = `編輯部位 ${h.代號}`;
    document.getElementById('holding-id').value = h.ID || '';
    document.getElementById('holding-row-index').value = h._rowIndex || '';
    brokerSelect.value = h.券商 || accounts[0] || '';
    document.getElementById('holding-market').value = isUSMarket(h.市場) ? 'US' : 'TW';
    document.getElementById('holding-symbol').value = h.代號 || '';
    document.getElementById('holding-name').value = h.名稱 || '';
    state.holdingNameManual = Boolean((h.名稱 || '').trim());
    document.getElementById('holding-shares').value = h.股數 ?? '';
    document.getElementById('holding-cost').value = h.成本均價 ?? '';
    document.getElementById('holding-price').value = h.現價 ?? '';
    document.getElementById('holding-trade-type').value = h.交易類型 || '現股';
    document.getElementById('holding-direction').value = h.方向 || '做多/買方';
    document.getElementById('holding-multiplier').value = toNum(h.合約乘數) || 50;
    document.getElementById('holding-occupied-margin').value = toNum(h.占用保證金) || 0;
    document.getElementById('holding-margin-ratio').value = toNum(h['融資成數%']) ?? 60;
    document.getElementById('holding-margin-rate').value = toNum(h['融資利率%']) ?? 6.25;
    document.getElementById('holding-short-ratio').value = toNum(h['融券成數%']) ?? 90;
    const isSpotPledged = String(h.交易類型 || '現股').trim() === '現股' && isTruthyFlag(h.是否質押);
    document.getElementById('holding-is-pledged').checked = isSpotPledged;
    document.getElementById('holding-pledged-shares').value = isSpotPledged ? (toNum(h.質押股數) ?? '') : '';
    const buyFeeEl = document.getElementById('holding-buy-fee');
    const hBrokerCcy = getBrokerCurrency(h.券商);
    const hIsSubBroker = hBrokerCcy === 'TWD' && isUSMarket(h.市場);
    const hFx = toNum(h.成交匯率) || getUsdTwdRate();
    if (buyFeeEl) {
      const storedFee = getHoldingBuyFeeInCcy(h, hBrokerCcy);
      buyFeeEl.value = hIsSubBroker && hFx > 0 ? roundTo(storedFee / hFx, 2) : storedFee;
    }
    const fxEl = document.getElementById('holding-fx-rate');
    if (fxEl) fxEl.value = roundTo(hFx, 4);
    const divTotalEl = document.getElementById('holding-dividend-total');
    if (divTotalEl) divTotalEl.value = getHoldingDividendRaw(h);
    const divLabelEl = document.getElementById('holding-dividend-label');
    if (divLabelEl) divLabelEl.textContent = `累計除權息金額 (${getBrokerCurrency(h.券商) === 'USD' ? 'US$' : 'NT$'})`;
    state.holdingFeeManual = true;
    const hStratName = String(h.採用策略 ?? '').trim();
    if (hStratName && !strategies.some((s) => stratNameEq(s.策略名稱, hStratName))) {
      stratSelect.innerHTML += `<option value="${escapeHtml(hStratName)}">${escapeHtml(hStratName)}</option>`;
    }
    stratSelect.value = hStratName || (strategies[0] ? String(strategies[0].策略名稱 ?? '').trim() : '');
    document.getElementById('holding-smart-note').value = h.智慧單設定紀錄 || '';
    if (fundingGroup) fundingGroup.classList.add('hidden');
    if (shortcutBar) shortcutBar.classList.add('hidden');
    delBtn.classList.remove('hidden');
  }
  toggleHoldingTradeFields();
  syncHoldingCurrencyLinkage(holdingId ? 'init' : 'broker');
  recalcHoldingBuyFee(!holdingId);
  updateHoldingFundingPreview();
  openModal('modal-holding');
}

const US_STOCK_BUILTIN_DICT = {
  // 大盤 / 指數 / 股息 / 產業 ETF
  VOO: 'Vanguard S&P 500 ETF',
  VTI: 'Vanguard Total Stock Market ETF',
  VT: 'Vanguard Total World Stock ETF',
  VXUS: 'Vanguard Total International Stock ETF',
  VEA: 'Vanguard FTSE Developed Markets ETF',
  VWO: 'Vanguard FTSE Emerging Markets ETF',
  SPY: 'SPDR S&P 500 ETF Trust',
  SPLG: 'SPDR Portfolio S&P 500 ETF',
  IVV: 'iShares Core S&P 500 ETF',
  QQQ: 'Invesco QQQ Trust',
  QQQM: 'Invesco NASDAQ 100 ETF',
  DIA: 'SPDR Dow Jones Industrial Average ETF',
  IWM: 'iShares Russell 2000 ETF',
  SCHD: 'Schwab US Dividend Equity ETF',
  VYM: 'Vanguard High Dividend Yield ETF',
  VIG: 'Vanguard Dividend Appreciation ETF',
  JEPI: 'JPMorgan Equity Premium Income ETF',
  JEPQ: 'JPMorgan Nasdaq Equity Premium Income ETF',
  VUG: 'Vanguard Growth ETF',
  SCHG: 'Schwab U.S. Large-Cap Growth ETF',
  SOXX: 'iShares Semiconductor ETF',
  SMH: 'VanEck Semiconductor ETF',
  XLK: 'Technology Select Sector SPDR Fund',
  XLF: 'Financial Select Sector SPDR Fund',
  XLV: 'Health Care Select Sector SPDR Fund',
  XLE: 'Energy Select Sector SPDR Fund',
  ARKK: 'ARK Innovation ETF',
  TQQQ: 'ProShares UltraPro QQQ',
  SSO: 'ProShares Ultra S&P500',
  UPRO: 'ProShares UltraPro S&P500',
  // 債券 / 現金等價 / 商品 ETF
  SGOV: 'iShares 0-3 Month Treasury Bond ETF',
  SHV: 'iShares Short Treasury Bond ETF',
  BIL: 'SPDR Bloomberg 1-3 Month T-Bill ETF',
  SHY: 'iShares 1-3 Year Treasury Bond ETF',
  IEI: 'iShares 3-7 Year Treasury Bond ETF',
  IEF: 'iShares 7-10 Year Treasury Bond ETF',
  TLT: 'iShares 20+ Year Treasury Bond ETF',
  EDV: 'Vanguard Extended Duration Treasury ETF',
  BND: 'Vanguard Total Bond Market ETF',
  BNDW: 'Vanguard Total World Bond ETF',
  BNDX: 'Vanguard Total International Bond ETF',
  AGG: 'iShares Core U.S. Aggregate Bond ETF',
  LQD: 'iShares iBoxx $ Investment Grade Corporate Bond ETF',
  HYG: 'iShares iBoxx $ High Yield Corporate Bond ETF',
  TIP: 'iShares TIPS Bond ETF',
  GLD: 'SPDR Gold Shares',
  IAU: 'iShares Gold Trust',
  // 倫敦掛牌愛爾蘭註冊 ETF
  'VWRA.L': 'Vanguard FTSE All-World UCITS ETF (USD)',
  'VWRD.L': 'Vanguard FTSE All-World UCITS ETF Dist',
  'CSPX.L': 'iShares Core S&P 500 UCITS ETF',
  'VUAA.L': 'Vanguard S&P 500 UCITS ETF (Acc)',
  'IWDA.L': 'iShares Core MSCI World UCITS ETF',
  'EIMI.L': 'iShares Core MSCI EM IMI UCITS ETF',
  'AGGU.L': 'iShares Core Global Aggregate Bond UCITS ETF',
  'DTLA.L': 'iShares $ Treasury Bond 20+yr UCITS ETF',
  'IB01.L': 'iShares $ Treasury Bond 0-1yr UCITS ETF',
  // 常見美股個股
  AAPL: 'Apple Inc.',
  MSFT: 'Microsoft Corporation',
  NVDA: 'NVIDIA Corporation',
  GOOGL: 'Alphabet Inc. Class A',
  GOOG: 'Alphabet Inc. Class C',
  AMZN: 'Amazon.com, Inc.',
  META: 'Meta Platforms, Inc.',
  TSLA: 'Tesla, Inc.',
  'BRK.B': 'Berkshire Hathaway Inc. Class B',
  'BRK-B': 'Berkshire Hathaway Inc. Class B',
  TSM: 'Taiwan Semiconductor Manufacturing (ADR)',
  AVGO: 'Broadcom Inc.',
  AMD: 'Advanced Micro Devices, Inc.',
  NFLX: 'Netflix, Inc.',
  COST: 'Costco Wholesale Corporation',
  PLTR: 'Palantir Technologies Inc.',
  ORCL: 'Oracle Corporation',
  JPM: 'JPMorgan Chase & Co.',
  BAC: 'Bank of America Corporation',
  V: 'Visa Inc.',
  MA: 'Mastercard Incorporated',
  LLY: 'Eli Lilly and Company',
  UNH: 'UnitedHealth Group Incorporated',
  JNJ: 'Johnson & Johnson',
  ABBV: 'AbbVie Inc.',
  ASML: 'ASML Holding N.V.',
  ARM: 'Arm Holdings plc',
  INTC: 'Intel Corporation',
  MU: 'Micron Technology, Inc.',
  QCOM: 'QUALCOMM Incorporated',
  CRM: 'Salesforce, Inc.',
  ADBE: 'Adobe Inc.',
  NOW: 'ServiceNow, Inc.',
  INTU: 'Intuit Inc.',
  IBM: 'International Business Machines Corp.',
  KO: 'The Coca-Cola Company',
  PEP: 'PepsiCo, Inc.',
  DIS: 'The Walt Disney Company',
  NKE: 'NIKE, Inc.',
  MCD: "McDonald's Corporation",
  WMT: 'Walmart Inc.',
  PG: 'The Procter & Gamble Company',
  XOM: 'Exxon Mobil Corporation',
  CVX: 'Chevron Corporation',
  COIN: 'Coinbase Global, Inc.',
  MSTR: 'MicroStrategy Incorporated',
  APP: 'AppLovin Corporation',
  CRWD: 'CrowdStrike Holdings, Inc.',
  PANW: 'Palo Alto Networks, Inc.',
  SMCI: 'Super Micro Computer, Inc.',
  MRVL: 'Marvell Technology, Inc.',
  TXN: 'Texas Instruments Incorporated',
  SOFI: 'SoFi Technologies, Inc.',
  HOOD: 'Robinhood Markets, Inc.',
};

function getUsStockNameCache() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.US_STOCK_NAME_CACHE);
    const parsed = raw ? JSON.parse(raw) : {};
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveUsStockNameCacheEntry(symbol, info) {
  const key = String(symbol || '').trim().toUpperCase();
  if (!key || !info || !info.name) return;
  try {
    const cache = getUsStockNameCache();
    cache[key] = {
      name: String(info.name).trim(),
      price: (toNum(info.price) !== null && toNum(info.price) > 0) ? roundTo(toNum(info.price), 4) : null,
      currency: String(info.currency || 'USD').trim().toUpperCase(),
      updatedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEYS.US_STOCK_NAME_CACHE, JSON.stringify(cache));
  } catch (_) {
    // 忽略儲存空間配額例外
  }
}

function lookupLocalUsStock(rawSymbol) {
  const sym = String(rawSymbol || '').trim().toUpperCase();
  if (!sym) return null;
  const altKey = sym.includes('-') ? sym.replace(/-/g, '.') : (sym.includes('.') && !/\.(L|IL|DE|SW|AS|PA|TO|V|AX|HK|T|SI)$/i.test(sym) ? sym.replace(/\./g, '-') : sym);
  const cache = getUsStockNameCache();
  const cachedHit = cache[sym] || cache[altKey];
  if (cachedHit && cachedHit.name) {
    return {
      ok: true,
      symbol: sym,
      name: cachedHit.name,
      price: cachedHit.price ?? null,
      currency: cachedHit.currency || 'USD',
      source: 'cache',
    };
  }
  const builtInName = US_STOCK_BUILTIN_DICT[sym] || US_STOCK_BUILTIN_DICT[altKey];
  if (builtInName) {
    return {
      ok: true,
      symbol: sym,
      name: builtInName,
      price: null,
      currency: sym.endsWith('.L') ? 'USD' : 'USD',
      source: 'builtin',
    };
  }
  return null;
}

function shouldUseUsSymbolLookup(rawSymbol) {
  const sym = String(rawSymbol || '').trim().toUpperCase();
  if (!sym) return false;
  const market = document.getElementById('holding-market')?.value || 'TW';
  const broker = document.getElementById('holding-broker')?.value || '';
  const tradeType = document.getElementById('holding-trade-type')?.value || '現股';
  const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
  if (market === 'US') return true;
  if (getBrokerCurrency(broker) === 'USD') return true;
  if (isDeriv) return false;
  return /^[A-Z][A-Z0-9.\-]{0,11}$/.test(sym);
}

function setHoldingUsLookupHint(text = '', tone = '') {
  const el = document.getElementById('holding-us-lookup-hint');
  if (!el) return;
  if (!text) {
    el.textContent = '';
    el.className = 'fee-formula-hint hidden';
    return;
  }
  const colorStyle = tone === 'ok'
    ? 'var(--text-up, #10b981)'
    : tone === 'warn'
      ? 'var(--text-warn, #f59e0b)'
      : 'var(--text-muted)';
  el.textContent = text;
  el.style.color = colorStyle;
  el.classList.remove('hidden');
}

function applyUsLookupResult(info, opts = {}) {
  if (!info || !info.name) return;
  const nameEl = document.getElementById('holding-name');
  if (nameEl) {
    const curVal = nameEl.value.trim();
    const canOverwrite = Boolean(
      opts.forceOverwrite ||
      !state.holdingNameManual ||
      !curVal ||
      (state.holdingNameAutoValue && curVal === state.holdingNameAutoValue)
    );
    if (canOverwrite) {
      nameEl.value = info.name;
      state.holdingNameAutoValue = info.name;
      state.holdingNameManual = false;
    }
  }
  const refPx = toNum(info.price);
  if (refPx !== null && refPx > 0) {
    const curSym = (info.currency && info.currency !== 'USD') ? `${info.currency} ` : 'US$ ';
    setHoldingUsLookupHint(`Yahoo 參考價：${curSym}${formatPrice(refPx, 4)}（僅供提示，不覆蓋成交價）`, 'ok');
  } else if (info.source === 'builtin' || info.source === 'cache') {
    setHoldingUsLookupHint(`已自動帶入名稱（${info.source === 'cache' ? '本地快取' : '內建字典'}，可點 🔍 取得即時參考價）`, '');
  } else {
    setHoldingUsLookupHint(`已自動帶入名稱：${info.name}`, 'ok');
  }
}

async function triggerUsSymbolLookup(opts = {}) {
  const symEl = document.getElementById('holding-symbol');
  if (!symEl) return null;
  const rawVal = symEl.value.trim().toUpperCase();
  if (!rawVal) {
    setHoldingUsLookupHint('');
    return null;
  }
  if (!shouldUseUsSymbolLookup(rawVal)) return null;

  // 若輸入純英文字母且原值含小寫，統一轉大寫
  if (symEl.value !== rawVal && /^[A-Za-z][A-Za-z0-9.\-]*$/.test(rawVal)) {
    symEl.value = rawVal;
  }

  // 第一層：本地字典 / localStorage 快取（0ms 秒帶）
  if (!opts.forceRemote) {
    const localHit = lookupLocalUsStock(rawVal);
    if (localHit) {
      applyUsLookupResult(localHit, { forceOverwrite: opts.forceOverwrite });
      return localHit;
    }
  }

  // 展示模式若無 API URL，僅使用本地字典
  if (isDemoMode() || !getApiUrl()) {
    const localFallback = lookupLocalUsStock(rawVal);
    if (localFallback) {
      applyUsLookupResult(localFallback, { forceOverwrite: opts.forceOverwrite });
      return localFallback;
    }
    setHoldingUsLookupHint('查無此代號（展示模式僅支援內建字典），請手動輸入名稱', 'warn');
    return null;
  }

  // 第二層：即時呼叫 GAS lookupSymbol
  const seq = (state.usLookupSeq || 0) + 1;
  state.usLookupSeq = seq;
  setHoldingUsLookupHint('🔍 正在查詢美股名稱...', '');

  try {
    const res = await apiGet('lookupSymbol', {
      query: { symbol: rawVal },
      timeoutMs: 12000,
      retries: 0,
    });
    if (seq !== state.usLookupSeq) return null;
    if (res && res.ok && res.name) {
      saveUsStockNameCacheEntry(rawVal, res);
      applyUsLookupResult(res, { forceOverwrite: opts.forceOverwrite });
      return res;
    }
    setHoldingUsLookupHint('查無此代號，請確認拼字或手動輸入名稱', 'warn');
    return null;
  } catch (err) {
    if (seq !== state.usLookupSeq) return null;
    const msg = String((err && err.message) || '');
    if (/查無此美股代號|查無/.test(msg)) {
      setHoldingUsLookupHint('查無此代號，請確認拼字或手動輸入名稱', 'warn');
    } else {
      setHoldingUsLookupHint('暫時無法查詢代號名稱，請手動輸入名稱（不影響存檔）', 'warn');
    }
    return null;
  }
}

function scheduleUsSymbolLookup(delayMs = 600) {
  if (state.usLookupTimer) {
    clearTimeout(state.usLookupTimer);
    state.usLookupTimer = null;
  }
  const sym = (document.getElementById('holding-symbol')?.value || '').trim().toUpperCase();
  if (!sym || !shouldUseUsSymbolLookup(sym)) {
    setHoldingUsLookupHint('');
    return;
  }
  // 命中本地快取／內建字典時 0ms 立即帶出，不必等待防抖或呼叫 GAS
  const localHit = lookupLocalUsStock(sym);
  if (localHit) {
    applyUsLookupResult(localHit);
    return;
  }
  state.usLookupTimer = setTimeout(() => {
    state.usLookupTimer = null;
    triggerUsSymbolLookup();
  }, delayMs);
}

function renderStockAutocomplete(fieldType) {
  const market = document.getElementById('holding-market').value;
  const tradeType = document.getElementById('holding-trade-type').value;
  const symBox = document.getElementById('holding-symbol-suggest');
  const nameBox = document.getElementById('holding-name-suggest');

  if (market !== 'TW' || tradeType === '期貨' || tradeType === '選擇權') {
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

function readUsFeeFormValues() {
  const mode = normalizeUsFeeMode(document.getElementById('fund-us-fee-mode')?.value || 'zero', 0);
  const perShare = Math.max(0, toNum(document.getElementById('fund-us-per-share')?.value) ?? DEFAULT_US_FEE_PARAMS.perShare);
  const minFee = Math.max(0, toNum(document.getElementById('fund-us-min-fee')?.value) ?? DEFAULT_US_FEE_PARAMS.minFee);
  const maxPercent = Math.max(0, toNum(document.getElementById('fund-us-max-pct')?.value) ?? DEFAULT_US_FEE_PARAMS.maxPercent);
  const percentRate = Math.max(0, toNum(document.getElementById('fund-us-percent-rate')?.value) ?? DEFAULT_US_FEE_PARAMS.percentRate);
  const pctMinFee = Math.max(0, toNum(document.getElementById('fund-us-pct-min-fee')?.value) ?? DEFAULT_US_FEE_PARAMS.pctMinFee);
  const rawPctMax = (document.getElementById('fund-us-pct-max-fee')?.value || '').trim();
  const pctMaxFee = rawPctMax !== '' && toNum(rawPctMax) !== null && toNum(rawPctMax) >= 0 ? toNum(rawPctMax) : '';
  const flatFee = Math.max(0, roundTo(toNum(document.getElementById('fund-us-flat-fee')?.value) || 0, 2));
  const secFeeEnabled = Boolean(document.getElementById('fund-us-sec-enabled')?.checked);
  const secFeeRatePct = Math.max(0, toNum(document.getElementById('fund-us-sec-rate')?.value) ?? DEFAULT_US_FEE_PARAMS.secFeeRatePct);
  const tafEnabled = Boolean(document.getElementById('fund-us-taf-enabled')?.checked);
  const tafPerShare = Math.max(0, toNum(document.getElementById('fund-us-taf-per-share')?.value) ?? DEFAULT_US_FEE_PARAMS.tafPerShare);
  const tafMaxFee = Math.max(0, toNum(document.getElementById('fund-us-taf-max')?.value) ?? DEFAULT_US_FEE_PARAMS.tafMaxFee);
  return {
    mode,
    params: {
      perShare,
      minFee,
      maxPercent,
      percentRate,
      pctMinFee,
      pctMaxFee,
      flatFee,
      secFeeEnabled,
      secFeeRatePct,
      tafEnabled,
      tafPerShare,
      tafMaxFee,
    },
  };
}

function writeUsFeeFormValues(mode, params) {
  const up = parseUsFeeParams(params, params && params.flatFee);
  const m = normalizeUsFeeMode(mode, up.flatFee);
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };
  setVal('fund-us-fee-mode', m);
  setVal('fund-us-per-share', up.perShare);
  setVal('fund-us-min-fee', up.minFee);
  setVal('fund-us-max-pct', up.maxPercent);
  setVal('fund-us-percent-rate', up.percentRate);
  setVal('fund-us-pct-min-fee', up.pctMinFee);
  setVal('fund-us-pct-max-fee', up.pctMaxFee === '' ? '' : up.pctMaxFee);
  setVal('fund-us-flat-fee', up.flatFee);
  setChk('fund-us-sec-enabled', up.secFeeEnabled);
  setVal('fund-us-sec-rate', up.secFeeRatePct);
  setChk('fund-us-taf-enabled', up.tafEnabled);
  setVal('fund-us-taf-per-share', up.tafPerShare);
  setVal('fund-us-taf-max', up.tafMaxFee);
}

function applyUsFeePresetToForm(presetKey) {
  const preset = US_FEE_PRESETS[presetKey];
  if (!preset) return;
  const cur = readUsFeeFormValues().params;
  const nextParams = { ...cur };
  if (preset.perShare !== undefined) nextParams.perShare = preset.perShare;
  if (preset.minFee !== undefined) nextParams.minFee = preset.minFee;
  if (preset.maxPercent !== undefined) nextParams.maxPercent = preset.maxPercent;
  if (preset.percentRate !== undefined) nextParams.percentRate = preset.percentRate;
  if (preset.pctMinFee !== undefined) nextParams.pctMinFee = preset.pctMinFee;
  if (preset.pctMaxFee !== undefined) nextParams.pctMaxFee = preset.pctMaxFee;
  if (preset.flatFee !== undefined) nextParams.flatFee = preset.flatFee;
  writeUsFeeFormValues(preset.mode, nextParams);
  document.querySelectorAll('[data-us-fee-preset]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.usFeePreset === presetKey);
  });
  updateFundFeeSectionUI();
}

function updateFundFeeSectionUI() {
  const accType = document.getElementById('fund-account-type').value;
  const currency = normalizeCurrency(document.getElementById('fund-currency')?.value || 'TWD');
  const isUsd = currency === 'USD';
  const feeSec = document.getElementById('fund-fee-section');
  const usFeeSec = document.getElementById('fund-us-fee-section');
  const enableSubEl = document.getElementById('fund-enable-tw-subbroker');
  const enableSub = !isUsd && Boolean(enableSubEl && enableSubEl.checked);
  const rateBadge = document.getElementById('fund-fee-discount-rate');
  const discInput = document.getElementById('fund-fee-discount');

  const showFeeCfg = accType === '證券戶' || accType === '期貨保證金戶';
  if (feeSec) feeSec.classList.toggle('hidden', !showFeeCfg || isUsd);
  if (usFeeSec) usFeeSec.classList.toggle('hidden', !showFeeCfg || (!isUsd && !enableSub));

  const { mode, params } = readUsFeeFormValues();
  document.getElementById('fund-us-per-share-fields')?.classList.toggle('hidden', mode !== 'per_share');
  document.getElementById('fund-us-percent-fields')?.classList.toggle('hidden', mode !== 'percent');
  document.getElementById('fund-us-flat-fields')?.classList.toggle('hidden', mode !== 'flat');
  const usSummaryBadge = document.getElementById('fund-us-fee-summary-badge');
  if (usSummaryBadge) usSummaryBadge.textContent = getUsFeeModeSummaryText(mode, params);

  const unitLabel = isUsd ? 'US$' : 'TWD';
  const noteHtml = '<small class="fund-init-label-note">(建帳時填入，平時買賣不會改變)</small>';
  const pLbl = document.getElementById('fund-initial-principal-label');
  const rLbl = document.getElementById('fund-initial-realized-label');
  const cLbl = document.getElementById('fund-initial-cash-label');
  const lLbl = document.getElementById('fund-loan-amount-label');
  if (pLbl) pLbl.innerHTML = `初始本金 (${unitLabel})${noteHtml}`;
  if (rLbl) rLbl.innerHTML = `初始已實現累積金額 (${unitLabel})${noteHtml}`;
  if (cLbl) cLbl.innerHTML = `初始帳戶剩餘現金 (${unitLabel})${noteHtml}`;
  if (lLbl) lLbl.textContent = `額外信用貸款 (${unitLabel})`;

  if (rateBadge && discInput) {
    const disc = toNum(discInput.value);
    const effectiveDisc = (disc !== null && disc >= 0 && disc <= 10) ? disc : 6;
    const effectiveRatePct = roundTo(0.1425 * (effectiveDisc / 10), 4);
    rateBadge.textContent = `折後費率 ${effectiveRatePct}%`;
  }
}

function updateFundModalReconcileHint() {
  updateFundFeeSectionUI();
  const accType = document.getElementById('fund-account-type').value;
  const currency = normalizeCurrency(document.getElementById('fund-currency')?.value || 'TWD');
  const isUsd = currency === 'USD';
  const tol = getCurrencyTolerance(currency);
  const initSec = document.getElementById('fund-init-section');
  const saveBtn = document.getElementById('btn-save-fund');
  const hintEl = document.getElementById('fund-reconcile-hint');
  const applyBtn = document.getElementById('btn-apply-inferred-fund');

  if (accType === '貸款/負債') {
    initSec.classList.add('hidden');
    saveBtn.disabled = false;
    return;
  }
  initSec.classList.remove('hidden');

  const pVal = toNum(document.getElementById('fund-initial-principal').value.trim());
  const rVal = toNum(document.getElementById('fund-initial-realized').value.trim());
  const cVal = toNum(document.getElementById('fund-initial-cash').value.trim());
  const skip = document.getElementById('fund-skip-reconcile').checked;

  const filledCount = [pVal, rVal, cVal].filter((v) => v !== null).length;

  const origBroker = document.getElementById('fund-original-broker').value.trim();
  let usedOffset = 0;
  if (origBroker) {
    const f = (state.dashboard.funds || []).find((item) => item.券商 === origBroker);
    if (f) {
      const snap = computeBrokerFundSnapshot(
        { ...f, 幣別: currency },
        state.dashboard.holdings || [],
        state.dashboard.cashflows || [],
        state.dashboard.pledges || [],
        getUsdTwdRate(),
        null,
        state.dashboard.transactions || []
      );
      const d = snap.reconcileDetail || {};
      usedOffset = (d.totalHoldingsOwnCostTwd || 0) + (d.txCashDeltaTotalTwd || 0) - (d.txRealizedPnLTotalTwd || 0);
    }
  }

  applyBtn.classList.add('hidden');
  applyBtn.dataset.inferField = '';
  applyBtn.dataset.inferVal = '';

  if (skip) {
    hintEl.className = 'status-banner is-info';
    hintEl.textContent = 'ℹ️ 已勾選「暫時略過」：可直接建立或儲存帳戶（卡片將先標示藍色已略過），後續填完持股仍可隨時對帳。';
    saveBtn.disabled = false;
    return;
  }

  if (filledCount < 2) {
    hintEl.className = 'status-banner is-err';
    hintEl.textContent = `期初防呆：請至少填寫 2 個初始金額欄位（目前已填 ${filledCount}/3 欄），或勾選「暫時略過」才可建立。`;
    saveBtn.disabled = true;
    return;
  }

  saveBtn.disabled = false;
  if (filledCount === 2) {
    let inferField = '';
    let inferVal = 0;
    let inferLabel = '';
    if (cVal === null) {
      inferField = 'fund-initial-cash';
      inferVal = roundByCurrency(pVal + rVal - usedOffset, currency);
      inferLabel = '初始帳戶剩餘現金';
    } else if (rVal === null) {
      inferField = 'fund-initial-realized';
      inferVal = roundByCurrency(cVal + usedOffset - pVal, currency);
      inferLabel = '初始已實現累積金額';
    } else {
      inferField = 'fund-initial-principal';
      inferVal = roundByCurrency(cVal + usedOffset - rVal, currency);
      inferLabel = '初始本金';
    }
    hintEl.className = 'status-banner is-ok';
    hintEl.textContent = `✅ 已填 2 欄！依目前部位推算「${inferLabel}」約為 ${formatCurrencyByCode(inferVal, currency)}（可點下方按鈕自動帶入參考，或直接儲存待填完持股再對帳）。`;
    applyBtn.textContent = `帶入推算「${inferLabel}」(${formatNum(inferVal, isUsd ? 2 : 0)})`;
    applyBtn.dataset.inferField = inferField;
    applyBtn.dataset.inferVal = String(inferVal);
    applyBtn.classList.remove('hidden');
  } else {
    const estInitCash = roundByCurrency(pVal + rVal - usedOffset, currency);
    const diff = roundByCurrency(cVal - estInitCash, currency);
    if (Math.abs(diff) <= tol) {
      hintEl.className = 'status-banner is-ok';
      hintEl.textContent = '✅ 三欄齊全且與目前對帳公式完全吻合！';
    } else {
      hintEl.className = 'status-banner is-info';
      hintEl.textContent = `儲存後對帳差異將為 ${formatSignedCurrencyByCode(diff, currency)}，可於帳戶卡片直接「計入已實現損益」或「略過」。`;
    }
  }
}

function openVerifyCashModal(brokerName) {
  const f = (state.dashboard.funds || []).find((item) => String(item.券商 || '').trim() === brokerName);
  if (!f) return;
  const ccy = normalizeCurrency(f.幣別);
  const isUsd = ccy === 'USD';
  const serverMap = {};
  (state.dashboard.brokerAccounts || []).forEach((acc) => { if (acc && acc.broker) serverMap[String(acc.broker).trim()] = acc; });
  const snap = computeBrokerFundSnapshot(
    f,
    state.dashboard.holdings || [],
    state.dashboard.cashflows || [],
    state.dashboard.pledges || [],
    getUsdTwdRate(),
    serverMap,
    state.dashboard.transactions || []
  );
  const curCashNative = isUsd ? snap.nativeCurrentCash : snap.currentAccountCashTwd;
  const sysCashNative = isUsd ? (snap.nativeSystemCash || 0) : snap.systemCashTwd;

  document.getElementById('verify-cash-broker').value = brokerName;
  document.getElementById('modal-verify-cash-title').textContent = `核對實際現金餘額：${brokerName}`;
  const lbl = document.getElementById('verify-cash-actual-label');
  if (lbl) lbl.textContent = `請輸入券商／銀行實際餘額 (${isUsd ? 'US$' : 'TWD'}) *`;
  const curCashTxt = curCashNative !== null && curCashNative !== undefined ? formatCurrencyByCode(curCashNative, ccy) : '尚未設定';
  document.getElementById('verify-cash-current-banner').textContent =
    `目前帳戶現金：${curCashTxt} ｜ 系統推算現金：${formatCurrencyByCode(sysCashNative, ccy)}`;
  const actualInput = document.getElementById('verify-cash-actual');
  actualInput.value = curCashNative !== null && curCashNative !== undefined ? curCashNative : roundByCurrency(sysCashNative, ccy);
  updateVerifyCashPreview();
  openModal('modal-verify-cash');
}

function updateVerifyCashPreview() {
  const broker = document.getElementById('verify-cash-broker').value.trim();
  const f = (state.dashboard.funds || []).find((item) => String(item.券商 || '').trim() === broker);
  const preview = document.getElementById('verify-cash-preview');
  if (!f || !preview) return;
  const actual = toNum(document.getElementById('verify-cash-actual').value);
  if (actual === null) {
    preview.classList.add('hidden');
    return;
  }
  const ccy = normalizeCurrency(f.幣別);
  const isUsd = ccy === 'USD';
  const tol = getCurrencyTolerance(ccy);
  const serverMap = {};
  (state.dashboard.brokerAccounts || []).forEach((acc) => { if (acc && acc.broker) serverMap[String(acc.broker).trim()] = acc; });
  const snap = computeBrokerFundSnapshot(
    f,
    state.dashboard.holdings || [],
    state.dashboard.cashflows || [],
    state.dashboard.pledges || [],
    getUsdTwdRate(),
    serverMap,
    state.dashboard.transactions || []
  );
  const sysCashNative = isUsd ? (snap.nativeSystemCash || 0) : snap.systemCashTwd;
  const suggestedDiff = roundByCurrency(actual - sysCashNative, ccy);
  preview.classList.remove('hidden');
  if (Math.abs(suggestedDiff) <= tol) {
    preview.className = 'status-banner is-ok';
    preview.textContent = `✅ 實際餘額與系統推算現金吻合（差異 ${formatCurrencyByCode(0, ccy)}）。`;
  } else {
    preview.className = 'status-banner is-warn';
    preview.textContent = `實際餘額與系統推算相差 ${formatSignedCurrencyByCode(suggestedDiff, ccy)}：點「計入已實現損益」將寫入一筆對帳調整紀錄並自動對齊，不會改寫初始剩餘現金。`;
  }
}

function openFundModal(brokerName = '') {
  const form = document.getElementById('form-fund');
  form.reset();
  const delBtn = document.getElementById('btn-delete-fund');
  const previewEl = document.getElementById('fund-auto-preview');
  const ccyEl = document.getElementById('fund-currency');
  const usFeeEl = document.getElementById('fund-us-flat-fee');

  if (!brokerName) {
    document.getElementById('modal-fund-title').textContent = '新增資金帳戶';
    document.getElementById('fund-original-broker').value = '';
    document.getElementById('fund-row-index').value = '';
    document.getElementById('fund-account-type').value = '證券戶';
    if (ccyEl) ccyEl.value = 'TWD';
    document.getElementById('fund-initial-principal').value = '';
    document.getElementById('fund-initial-realized').value = '';
    document.getElementById('fund-initial-cash').value = '';
    document.getElementById('fund-skip-reconcile').checked = false;
    document.getElementById('fund-warn-ratio').value = state.defaultWarnRatio || 150;
    const discEl = document.getElementById('fund-fee-discount');
    const boardMinEl = document.getElementById('fund-board-min-fee');
    const oddMinEl = document.getElementById('fund-odd-min-fee');
    const futFeeEl = document.getElementById('fund-fut-opt-fee');
    if (discEl) discEl.value = 6;
    if (boardMinEl) boardMinEl.value = 20;
    if (oddMinEl) oddMinEl.value = 1;
    if (futFeeEl) futFeeEl.value = 0;
    const enableSubEl = document.getElementById('fund-enable-tw-subbroker');
    if (enableSubEl) enableSubEl.checked = false;
    writeUsFeeFormValues('zero', DEFAULT_US_FEE_PARAMS);
    document.querySelectorAll('[data-us-fee-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.usFeePreset === 'zero');
    });
    previewEl.innerHTML = '<span class="text-muted">儲存後將自動依持股、質押與收支流水計算系統現金與對帳狀態。</span>';
    delBtn.classList.add('hidden');
  } else {
    const f = (state.dashboard.funds || []).find((item) => item.券商 === brokerName);
    if (!f) return;
    const ccy = normalizeCurrency(f.幣別);
    const isUsd = ccy === 'USD';
    const serverMap = {};
    (state.dashboard.brokerAccounts || []).forEach((acc) => { if (acc && acc.broker) serverMap[String(acc.broker).trim()] = acc; });
    const snap = computeBrokerFundSnapshot(
      f,
      state.dashboard.holdings || [],
      state.dashboard.cashflows || [],
      state.dashboard.pledges || [],
      getUsdTwdRate(),
      serverMap,
      state.dashboard.transactions || []
    );
    document.getElementById('modal-fund-title').textContent = `編輯帳戶：${f.券商}`;
    document.getElementById('fund-original-broker').value = f.券商 || '';
    document.getElementById('fund-row-index').value = f._rowIndex || '';
    document.getElementById('fund-broker').value = f.券商 || '';
    document.getElementById('fund-account-type').value = f.帳戶類型 || '證券戶';
    if (ccyEl) ccyEl.value = ccy;

    const initP = getFundFieldNum(f, '初始本金', ['總本金含貸款', '投入總本金']);
    const initR = getFundFieldNum(f, '初始已實現累積金額', ['累計已實現損益']);
    const initC = toNum(f.初始帳戶剩餘現金);
    document.getElementById('fund-initial-principal').value = initP !== null ? initP : '';
    document.getElementById('fund-initial-realized').value = initR !== null ? initR : '';
    document.getElementById('fund-initial-cash').value = initC !== null ? initC : '';
    document.getElementById('fund-skip-reconcile').checked = isTruthyFlag(f.略過狀態);

    document.getElementById('fund-loan-amount').value = f.貸款金額 ?? 0;
    document.getElementById('fund-loan-rate').value = f['貸款利率%'] ?? 0;
    document.getElementById('fund-warn-ratio').value = toNum(f['維持率警示水位%']) ?? state.defaultWarnRatio ?? 150;
    const feeCfg = getBrokerFeeConfig(f);
    const discEl = document.getElementById('fund-fee-discount');
    const boardMinEl = document.getElementById('fund-board-min-fee');
    const oddMinEl = document.getElementById('fund-odd-min-fee');
    const futFeeEl = document.getElementById('fund-fut-opt-fee');
    if (discEl) discEl.value = feeCfg.discount;
    if (boardMinEl) boardMinEl.value = feeCfg.boardMinFee;
    if (oddMinEl) oddMinEl.value = feeCfg.oddMinFee;
    if (futFeeEl) futFeeEl.value = feeCfg.futOptFee;
    const enableSubEl = document.getElementById('fund-enable-tw-subbroker');
    if (enableSubEl) enableSubEl.checked = Boolean(feeCfg.enableTwSubBroker);
    writeUsFeeFormValues(feeCfg.usFeeMode, feeCfg.usFeeParams);
    document.querySelectorAll('[data-us-fee-preset]').forEach((btn) => {
      btn.classList.remove('active');
    });
    document.getElementById('fund-note').value = f.備註 || '';
    const sysCashNative = isUsd ? (snap.nativeSystemCash || 0) : snap.availableCashTwd;
    const cfNative = isUsd ? (snap.nativeCashflowDelta || 0) : snap.cashflowDelta;
    previewEl.innerHTML = `
      <span>系統推算現金：<strong class="num">${mMoney(formatCurrencyByCode(sysCashNative, ccy))}</strong></span>
      <span>流水變動：<strong class="num">${mMoney(formatSignedCurrencyByCode(cfNative, ccy))}</strong></span>
      <span>融資／質押借款：<strong class="num">${mMoney(formatCompactByCode(isUsd ? ((snap.nativeMarginDebt || 0) + (snap.nativePledgeLoanTotal || 0)) : (snap.marginDebtTwd + snap.pledgeLoanTotalTwd), ccy))}</strong></span>
    `;
    delBtn.classList.remove('hidden');
  }
  updateFundModalReconcileHint();
  openModal('modal-fund');
}

function recalcSellFeesAndTax(opts = {}) {
  const id = document.getElementById('sell-holding-id').value;
  const h = (state.dashboard.holdings || []).find((item) => item.ID === id);
  if (!h) return;

  const isUS = isUSMarket(h.市場);
  const brokerCcy = getBrokerCurrency(h.券商);
  const isUsdBroker = brokerCcy === 'USD';
  const usdTwd = (isUS || isUsdBroker) ? getUsdTwdRate() : 1;
  const currencyLabel = isUsdBroker ? 'US$' : (isUS ? 'US$' : 'NT$');
  const tradeType = String(h.交易類型 || '現股').trim();
  const isMargin = tradeType === '融資';
  const sellShares = toNum(document.getElementById('sell-shares').value) || 0;
  const sellPrice = toNum(document.getElementById('sell-price').value) || 0;
  const costAvg = toNum(h.成本均價) || 0;
  const mult = (tradeType === '期貨' || tradeType === '選擇權') ? (toNum(h.合約乘數) || 1) : 1;

  const priceLabel = document.getElementById('sell-price-label');
  const feeLabel = document.getElementById('sell-fee-label');
  const taxLabel = document.getElementById('sell-tax-label');
  const taxSecTitle = document.getElementById('sell-tax-section-title');
  const taxRateField = document.getElementById('sell-tax-rate-field');
  const taxGrid = document.getElementById('sell-tax-grid');
  const taxPillsWrap = document.getElementById('sell-tax-pills-wrap');
  const sellFxWrap = document.getElementById('sell-fx-rate-wrap');
  const isTwdSubBroker = !isUsdBroker && isUS;
  if (priceLabel) priceLabel.textContent = `成交單價 (${isUS ? 'US$' : 'NT$'}) *`;
  if (feeLabel) feeLabel.textContent = `賣出手續費 (${currencyLabel})`;
  if (taxSecTitle) taxSecTitle.textContent = isUS ? '賣出監管規費設定 (SEC / FINRA TAF)' : '交易稅 / 證交稅設定';
  if (taxLabel) taxLabel.textContent = isUS ? '賣出監管規費 (SEC/TAF) (US$)' : `交易稅金額 (${currencyLabel})`;
  if (taxRateField) taxRateField.classList.toggle('hidden', isUS);
  if (taxGrid) taxGrid.classList.toggle('is-single-col', isUS);
  if (taxPillsWrap) taxPillsWrap.classList.toggle('hidden', isUS);
  if (sellFxWrap) sellFxWrap.classList.toggle('hidden', !isTwdSubBroker);

  const taxRateEl = document.getElementById('sell-tax-rate');
  const feeEl = document.getElementById('sell-fee');
  const taxEl = document.getElementById('sell-tax');
  const feeFormulaEl = document.getElementById('sell-fee-formula');
  const taxFormulaEl = document.getElementById('sell-tax-formula');
  const repayEl = document.getElementById('sell-repay-margin');

  const defaultTaxRate = getDefaultTaxRate(h.代號, tradeType, h.市場);
  if (opts.forceTaxRate || !state.sellFeeState.manualTaxRate) {
    if (taxRateEl) taxRateEl.value = defaultTaxRate;
    if (opts.forceTaxRate) state.sellFeeState.manualTaxRate = false;
  }
  const activeTaxRate = Math.max(0, toNum(taxRateEl?.value) ?? defaultTaxRate);

  const calc = calcFeesAndTax({
    side: 'sell',
    broker: h.券商,
    market: h.市場,
    code: h.代號,
    tradeType,
    shares: sellShares,
    price: sellPrice,
    multiplier: mult,
    taxRateOverride: activeTaxRate,
  });

  if (opts.forceFee || !state.sellFeeState.manualFee) {
    if (feeEl) feeEl.value = calc.fee;
    if (opts.forceFee) state.sellFeeState.manualFee = false;
  }
  if (opts.forceTax || !state.sellFeeState.manualTax) {
    if (taxEl) taxEl.value = calc.tax;
    if (opts.forceTax) state.sellFeeState.manualTax = false;
  }

  if (isMargin && repayEl && (opts.forceRepayMargin || !state.sellFeeState.manualRepayMargin)) {
    const marginRatio = toNum(h['融資成數%']) !== null ? toNum(h['融資成數%']) : 60;
    repayEl.value = Math.round(costAvg * sellShares * (isUS ? usdTwd : 1) * (marginRatio / 100));
    if (opts.forceRepayMargin) state.sellFeeState.manualRepayMargin = false;
  }

  if (feeFormulaEl) {
    feeFormulaEl.textContent = state.sellFeeState.manualFee
      ? `${calc.feeFormulaText}（已手動覆寫）`
      : calc.feeFormulaText;
  }
  if (taxFormulaEl) {
    taxFormulaEl.textContent = state.sellFeeState.manualTax
      ? `${calc.taxFormulaText}（已手動覆寫）`
      : calc.taxFormulaText;
  }

  document.querySelectorAll('[data-sell-tax-rate]').forEach((btn) => {
    const r = Number(btn.dataset.sellTaxRate);
    btn.classList.toggle('active', Math.abs(r - activeTaxRate) < 1e-6);
  });
}

function openSellModal(holdingId) {
  const h = (state.dashboard.holdings || []).find((item) => item.ID === holdingId);
  if (!h) return;

  const isUS = isUSMarket(h.市場);
  const tradeType = String(h.交易類型 || '現股').trim();
  const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
  const isMargin = tradeType === '融資';
  const shares = Math.abs(toNum(h.股數) || 0);
  const price = toNum(h.現價) || toNum(h.成本均價) || 0;

  state.sellFeeState = {
    manualFee: false,
    manualTax: false,
    manualTaxRate: false,
    manualRepayMargin: false,
  };

  document.getElementById('modal-sell-title').textContent = `${isDeriv ? '平倉' : '賣出'}：${h.代號} ${h.名稱}`;
  document.getElementById('sell-holding-id').value = h.ID;
  document.getElementById('sell-holding-row-index').value = h._rowIndex || '';
  const brokerCcy = getBrokerCurrency(h.券商);
  const origBuyFee = getHoldingBuyFeeInCcy(h, brokerCcy);
  document.getElementById('sell-holding-summary').textContent =
    `目前持有 ${isDeriv ? `${shares} 口 (${h.方向 || '做多'} ×${h.合約乘數 || 1})` : formatSharesDisplay(shares, isUS)}｜成交均價 ${isUS ? 'US$' : 'NT$'}${formatPrice(toNum(h.成本均價) || 0, isUS ? 4 : 2)}${origBuyFee > 0 ? `（含買進手續費 ${formatCurrencyByCode(origBuyFee, brokerCcy)}）` : ''}｜帳戶：${h.券商}${brokerCcy === 'USD' ? ' [USD]' : ''}`;
  document.getElementById('sell-shares').value = shares;
  document.getElementById('sell-shares').max = shares;
  document.getElementById('sell-price').value = price;
  document.getElementById('sell-date').value = formatDateToday();
  document.getElementById('sell-note').value = '';

  const marginFields = document.getElementById('sell-margin-fields');
  if (marginFields) marginFields.classList.toggle('hidden', !isMargin);
  const marginIntEl = document.getElementById('sell-margin-interest');
  if (marginIntEl) marginIntEl.value = 0;
  const sellFxEl = document.getElementById('sell-fx-rate');
  if (sellFxEl) {
    sellFxEl.value = roundTo(getUsdTwdRate(), 4);
  }

  recalcSellFeesAndTax({ forceFee: true, forceTax: true, forceTaxRate: true, forceRepayMargin: true });
  updateSellPreview();
  openModal('modal-sell');
}

function updateSellPreview() {
  const id = document.getElementById('sell-holding-id').value;
  const h = (state.dashboard.holdings || []).find((item) => item.ID === id);
  if (!h) return;

  const isUS = isUSMarket(h.市場);
  const brokerCcy = getBrokerCurrency(h.券商);
  const isUsdBroker = brokerCcy === 'USD';
  const isTwdSubBroker = !isUsdBroker && isUS;
  const liveFx = getUsdTwdRate();
  const rawSellFx = toNum(document.getElementById('sell-fx-rate')?.value);
  const fx = isTwdSubBroker ? ((rawSellFx !== null && rawSellFx > 0) ? rawSellFx : liveFx) : liveFx;
  const relFx = isUsdBroker
    ? (isUS ? 1 : (fx > 0 ? 1 / fx : 1))
    : (isUS ? fx : 1);
  const fmtCcy = (v) => formatCurrencyByCode(v, brokerCcy);
  const fmtSigned = (v) => formatSignedCurrencyByCode(v, brokerCcy);

  const sellShares = toNum(document.getElementById('sell-shares').value) || 0;
  const sellPrice = toNum(document.getElementById('sell-price').value) || 0;
  const rawSellFee = Math.max(0, toNum(document.getElementById('sell-fee').value) || 0);
  const rawSellTax = Math.max(0, toNum(document.getElementById('sell-tax').value) || 0);
  const sellFee = roundByCurrency(rawSellFee * (isUsdBroker || !isUS ? 1 : fx), brokerCcy);
  const sellTax = roundByCurrency(rawSellTax * (isUsdBroker || !isUS ? 1 : fx), brokerCcy);
  const fxPreviewEl = document.getElementById('sell-fx-preview');
  if (fxPreviewEl && isTwdSubBroker) {
    const netUsd = roundTo(sellPrice * sellShares - rawSellFee - rawSellTax, 2);
    fxPreviewEl.textContent = sellShares > 0 && sellPrice > 0
      ? `原幣淨回收 US$${formatNum(netUsd, 2)} × ${fx} ≈ NT$ ${formatNum(Math.round(netUsd * fx), 0)}（自然反映匯差）`
      : `預設帶入即時匯率 ${roundTo(liveFx, 4)}，可手動改為實際賣出結匯匯率`;
  }
  const cost = toNum(h.成本均價) || 0;
  const currentShares = Math.abs(toNum(h.股數) || 0);
  const tradeType = String(h.交易類型 || '現股').trim();
  const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
  const isMargin = tradeType === '融資';
  const isShort = tradeType === '融券' || (isDeriv && String(h.方向 || '').includes('空'));
  const mult = isDeriv ? (toNum(h.合約乘數) || 1) : 1;

  const origOwnCost = getHoldingOwnCostInCcy(h, brokerCcy, fx);
  const origBuyFee = getHoldingBuyFeeInCcy(h, brokerCcy);
  const isFullClose = currentShares > 0 && sellShares >= currentShares - 1e-6;
  const sellRatio = currentShares > 0 ? Math.min(1, sellShares / currentShares) : 1;
  const removedCost = isFullClose ? origOwnCost : roundByCurrency(origOwnCost * sellRatio, brokerCcy);
  const removedBuyFee = isFullClose ? origBuyFee : roundByCurrency(origBuyFee * sellRatio, brokerCcy);

  const turnover = roundByCurrency(sellPrice * sellShares * mult * relFx, brokerCcy);
  const repaidMargin = isMargin ? Math.max(0, roundByCurrency(toNum(document.getElementById('sell-repay-margin')?.value) || 0, brokerCcy)) : 0;
  const marginInterest = isMargin ? Math.max(0, roundByCurrency(toNum(document.getElementById('sell-margin-interest')?.value) || 0, brokerCcy)) : 0;

  const fmtCompactInline = (v) => isUsdBroker ? formatCurrencyUsd(v, 2) : `NT$${formatNum(Math.round(v), 0)}`;
  let netProceeds = 0;
  let realizedPnL = 0;
  let buyCostRowLabel = `買進成本（含攤提買進手續費 ${fmtCompactInline(removedBuyFee)}）`;
  let buyCostRowValue = fmtCcy(removedCost);
  if (isDeriv || tradeType === '融券') {
    const grossPnL = (isShort ? (cost - sellPrice) : (sellPrice - cost)) * sellShares * mult * relFx;
    realizedPnL = roundByCurrency(grossPnL - sellFee - sellTax - removedBuyFee, brokerCcy);
    netProceeds = roundByCurrency(removedCost + realizedPnL, brokerCcy);
    buyCostRowLabel = `買進／建倉成本（含攤提買進手續費 ${fmtCompactInline(removedBuyFee)}）`;
    buyCostRowValue = `-${fmtCcy(removedBuyFee)}`;
  } else if (isMargin) {
    netProceeds = roundByCurrency(sellPrice * sellShares * relFx - sellFee - sellTax - repaidMargin - marginInterest, brokerCcy);
    realizedPnL = roundByCurrency(netProceeds - removedCost, brokerCcy);
    buyCostRowLabel = `融資自有成本（含攤提買進手續費 ${fmtCompactInline(removedBuyFee)}）`;
  } else {
    netProceeds = roundByCurrency(sellPrice * sellShares * relFx - sellFee - sellTax, brokerCcy);
    realizedPnL = roundByCurrency(netProceeds - removedCost, brokerCcy);
  }

  const divInCcy = isUsdBroker ? getHoldingDividendRaw(h) : getHoldingDividendTwd(h, fx);
  const proratedDiv = isFullClose ? divInCcy : roundByCurrency(divInCcy * sellRatio, brokerCcy);
  const divRefHtml = divInCcy > 0 ? `
    <div class="sell-dividend-ref-line num">
      含本次攤提歷史除權息 ${mMoney(fmtCompactInline(proratedDiv))} → 含息累計總損益：<strong class="${realizedPnL + proratedDiv > 0 ? 'text-up' : realizedPnL + proratedDiv < 0 ? 'text-down' : ''}">${mMoney(fmtSigned(realizedPnL + proratedDiv))}</strong>（僅供參考，不影響本次入帳現金）
    </div>
  ` : '';

  const pnlCls = realizedPnL > 0 ? 'text-up' : realizedPnL < 0 ? 'text-down' : '';
  document.getElementById('sell-pnl-preview').innerHTML = `
    <div class="sell-settlement-line"><span>${isDeriv ? '契約名目總額' : '成交總額'}</span><strong class="num">${fmtCcy(turnover)}</strong></div>
    <div class="sell-settlement-line"><span>－ 賣出手續費</span><strong class="num">-${fmtCcy(sellFee)}</strong></div>
    <div class="sell-settlement-line"><span>－ ${isUS ? '賣出監管規費 (SEC/TAF)' : `交易稅 (${toNum(document.getElementById('sell-tax-rate')?.value) ?? 0}%)`}</span><strong class="num">-${fmtCcy(sellTax)}</strong></div>
    ${isMargin ? `
      <div class="sell-settlement-line"><span>－ 償還融資金額</span><strong class="num">-${fmtCcy(repaidMargin)}</strong></div>
      <div class="sell-settlement-line"><span>－ 融資利息</span><strong class="num">-${fmtCcy(marginInterest)}</strong></div>
    ` : ''}
    <div class="sell-settlement-line"><span>${buyCostRowLabel}</span><strong class="num">${buyCostRowValue}</strong></div>
    <div class="sell-settlement-line sell-settlement-total">
      <span>預估淨回收現金：<strong class="num">${fmtCcy(netProceeds)}</strong></span>
      <span>預估已實現損益：<strong class="num ${pnlCls}">${fmtSigned(realizedPnL)}</strong></span>
    </div>
    ${divRefHtml}
  `;
}

function recalcDividendModal(opts = {}) {
  const id = document.getElementById('dividend-holding-id')?.value;
  const h = (state.dashboard.holdings || []).find((item) => item.ID === id);
  if (!h) return;
  const isUS = isUSMarket(h.市場);
  const shares = Math.abs(toNum(h.股數) || 0);
  const origCostAvg = toNum(h.成本均價) || 0;
  const origDiv = getHoldingDividendRaw(h);

  const cashPerShare = Math.max(0, toNum(document.getElementById('dividend-cash-per-share')?.value) || 0);
  const remitFee = Math.max(0, Math.round(toNum(document.getElementById('dividend-remit-fee')?.value) || 0));
  const usTaxRate = Math.min(100, Math.max(0, toNum(document.getElementById('dividend-us-tax-rate')?.value) ?? 30));
  const cashNetEl = document.getElementById('dividend-cash-net');

  if (cashNetEl && (opts.forceCash || !state.dividendModalManual.cashNet)) {
    const grossCash = cashPerShare * shares;
    if (grossCash <= 0) {
      cashNetEl.value = 0;
    } else if (isUS) {
      cashNetEl.value = Math.max(0, roundTo(grossCash * (1 - usTaxRate / 100), 2));
    } else {
      cashNetEl.value = Math.max(0, roundTo(grossCash - remitFee, 0));
    }
    if (opts.forceCash) state.dividendModalManual.cashNet = false;
  }

  document.querySelectorAll('[data-us-div-tax-rate]').forEach((btn) => {
    const r = Number(btn.dataset.usDivTaxRate);
    btn.classList.toggle('active', Math.abs(r - usTaxRate) < 1e-6);
  });

  const stockPerShare = Math.max(0, toNum(document.getElementById('dividend-stock-per-share')?.value) || 0);
  const stockSharesEl = document.getElementById('dividend-stock-shares');
  if (stockSharesEl && (opts.forceStock || !state.dividendModalManual.stockShares)) {
    stockSharesEl.value = stockPerShare > 0 ? Math.floor((stockPerShare / 10) * shares) : 0;
    if (opts.forceStock) state.dividendModalManual.stockShares = false;
  }

  const cashNetVal = Math.max(0, toNum(cashNetEl?.value) || 0);
  const stockSharesVal = Math.max(0, toNum(stockSharesEl?.value) || 0);
  const syncCash = Boolean(document.getElementById('dividend-sync-cashflow')?.checked);
  const newDivTotal = roundTo(origDiv + cashNetVal, 2);
  const newShares = roundTo(shares + stockSharesVal, 6);
  const newAvgCost = (newShares > 0 && shares > 0 && origCostAvg > 0)
    ? roundTo((shares * origCostAvg) / newShares, 4)
    : origCostAvg;
  const unit = isUS ? 'US$' : 'NT$';
  const isTwdSubBroker = isUS && getBrokerCurrency(h.券商) === 'TWD';
  const divFxEl = document.getElementById('dividend-fx-rate');
  const divFxPreview = document.getElementById('dividend-fx-preview');
  const divFx = isTwdSubBroker ? ((toNum(divFxEl?.value) > 0) ? toNum(divFxEl.value) : getUsdTwdRate()) : 1;
  if (divFxPreview && isTwdSubBroker) {
    divFxPreview.textContent = cashNetVal > 0
      ? `折合台幣入帳 ≈ NT$ ${formatNum(Math.round(cashNetVal * divFx), 0)}（US$${formatNum(cashNetVal, 2)} × ${divFx}）`
      : `台幣複委託股息將依此匯率換算台幣寫入現金流水`;
  }

  const previewEl = document.getElementById('dividend-live-preview');
  if (previewEl) {
    const taxNote = isUS && cashPerShare > 0
      ? `（稅前 ${formatCurrencyUsd(cashPerShare * shares, 2)}，預扣 ${usTaxRate}%）`
      : '';
    previewEl.innerHTML = `
      <span>新累計除權息：<strong class="num text-up">${mMoney(`${unit} ${formatPrice(newDivTotal, 2)}`)}</strong>${taxNote}</span>
      ${stockSharesVal > 0 ? `<span>配股後：<strong class="num">${formatPrice(newShares, 6)} 股</strong>（均價降至 ${formatPrice(newAvgCost, isUS ? 4 : 2)}）</span>` : ''}
      <span>${syncCash && cashNetVal > 0 ? '將同步寫入「💰 股息入帳」流水' : '僅更新除權息累計（不動帳戶現金）'}</span>
    `;
  }
}

function openDividendModal(holdingId) {
  const h = (state.dashboard.holdings || []).find((item) => item.ID === holdingId);
  if (!h) return;
  const isUS = isUSMarket(h.市場);
  const shares = Math.abs(toNum(h.股數) || 0);
  const origDiv = getHoldingDividendRaw(h);

  state.dividendModalManual = { cashNet: false, stockShares: false };
  document.getElementById('dividend-holding-id').value = h.ID || '';
  document.getElementById('dividend-holding-row-index').value = h._rowIndex || '';
  document.getElementById('modal-dividend-title').textContent = `記錄除權息：${h.代號} ${h.名稱}`;
  document.getElementById('dividend-holding-summary').textContent =
    `持有 ${formatSharesDisplay(shares, isUS)}｜帳戶：${h.券商}｜目前累計除權息：${isUS ? 'US$' : 'NT$'}${formatPrice(origDiv, 2)}`;
  document.getElementById('dividend-ex-date').value = formatDateToday();
  document.getElementById('dividend-cash-per-share').value = '';
  const cpsLbl = document.getElementById('dividend-cash-per-share-label');
  if (cpsLbl) cpsLbl.textContent = `每股配息 (${isUS ? 'US$' : '元'})`;
  document.getElementById('dividend-tw-remit-wrap')?.classList.toggle('hidden', isUS);
  document.getElementById('dividend-us-tax-wrap')?.classList.toggle('hidden', !isUS);
  document.getElementById('dividend-us-tax-pills')?.classList.toggle('hidden', !isUS);
  const isTwdSubBroker = isUS && getBrokerCurrency(h.券商) === 'TWD';
  document.getElementById('dividend-fx-rate-wrap')?.classList.toggle('hidden', !isTwdSubBroker);
  const divFxEl = document.getElementById('dividend-fx-rate');
  if (divFxEl) divFxEl.value = roundTo(getUsdTwdRate(), 4);
  document.getElementById('dividend-remit-fee').value = isUS ? 0 : 10;
  const usTaxInput = document.getElementById('dividend-us-tax-rate');
  if (usTaxInput) usTaxInput.value = 30;
  document.getElementById('dividend-cash-net').value = 0;
  document.getElementById('dividend-cash-net-label').textContent = `實領除權息金額 (${isUS ? 'US$' : 'NT$'})`;
  document.getElementById('dividend-stock-per-share').value = '';
  document.getElementById('dividend-stock-shares').value = 0;
  document.getElementById('dividend-sync-cashflow').checked = true;
  document.getElementById('dividend-note').value = '';

  recalcDividendModal({ forceCash: true, forceStock: true });
  openModal('modal-dividend');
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

function openStrategyModal(strategyName = '', meta = {}) {
  const form = document.getElementById('form-strategy');
  form.reset();
  const delBtn = document.getElementById('btn-delete-strategy');

  const normName = String(strategyName ?? '').trim();
  const hasRow = meta && meta.rowIndex !== undefined && meta.rowIndex !== '' && meta.rowIndex !== null;
  const hasIdx = meta && meta.index !== undefined && meta.index !== '' && meta.index !== null;
  const hasId = meta && meta.id !== undefined && String(meta.id).trim() !== '';
  const isCreate = !normName && !hasRow && !hasIdx && !hasId;

  if (isCreate) {
    document.getElementById('modal-strategy-title').textContent = '新增策略規則';
    document.getElementById('strategy-original-name').value = '';
    document.getElementById('strategy-row-index').value = '';
    document.getElementById('strategy-type').value = 'swing';
    delBtn.classList.add('hidden');
  } else {
    const s = findStrategyRecord({ id: meta.id, name: normName, rowIndex: meta.rowIndex, index: meta.index });
    if (!s) {
      showToast(`找不到策略「${normName || meta.id || ''}」的資料，請重新整理後再試`, 'warn');
      return;
    }
    const sName = String(s.策略名稱 ?? '').trim();
    document.getElementById('modal-strategy-title').textContent = `編輯策略：${sName}`;
    document.getElementById('strategy-original-name').value = sName;
    document.getElementById('strategy-row-index').value = s._rowIndex !== undefined && s._rowIndex !== null ? String(s._rowIndex) : '';
    document.getElementById('strategy-name').value = sName;
    document.getElementById('strategy-type').value = String(s.策略類型 ?? 'none').trim() || 'none';
    document.getElementById('strategy-grid-pct').value = s['網格間距%'] ?? '';
    document.getElementById('strategy-stoploss-pct').value = s['防守停損%'] ?? '';
    document.getElementById('strategy-breakeven-pct').value = s['保本啟動獲利%'] ?? '';
    document.getElementById('strategy-trailing-lines').value = formatTrailingTiersToLines(s.階梯移動停利JSON);
    document.getElementById('strategy-checklist-lines').value = parseChecklistItems(s.買進前檢查項目JSON).join('\n');
    document.getElementById('strategy-note').value = String(s.備註 ?? '');
    delBtn.classList.remove('hidden');
  }
  toggleStrategyModalFields();
  openModal('modal-strategy');
}

async function deleteStrategyRecord(meta = {}) {
  const s = findStrategyRecord(meta);
  const targetName = s ? String(s.策略名稱 ?? '').trim() : String(meta.name ?? '').trim();
  const targetRow = s && s._rowIndex !== undefined && s._rowIndex !== null
    ? Number(s._rowIndex)
    : (meta.rowIndex !== undefined && meta.rowIndex !== '' && meta.rowIndex !== null ? Number(meta.rowIndex) : undefined);

  if (!s && !targetName && !targetRow) {
    showToast('找不到要刪除的策略資料，請重新整理後再試', 'warn');
    return false;
  }
  const label = targetName || `第 ${targetRow} 列`;
  if (!confirm(`確定要刪除策略「${label}」嗎？`)) return false;

  try {
    await apiPost({
      sheet: '4_策略與智慧單規則',
      operation: 'delete',
      id: targetName !== '' ? targetName : undefined,
      rowIndex: targetRow && Number.isInteger(targetRow) ? targetRow : undefined,
    });
    if (stratNameEq(state.selectedStrategyName, targetName)) {
      state.selectedStrategyName = '';
    }
    closeModal('modal-strategy');
    await loadDashboardSWR(true);
    showToast(`已刪除策略「${label}」`, 'ok');
    return true;
  } catch (err) {
    showToast(`刪除失敗：${err.message}`, 'err');
    return false;
  }
}

function setCashflowTypeUI(cfType) {
  document.getElementById('cashflow-type').value = cfType;
  document.getElementById('cf-type-in').classList.toggle('active', cfType === '收入');
  document.getElementById('cf-type-out').classList.toggle('active', cfType === '支出');
}

function setCashflowCategoryUI(catLabel) {
  document.getElementById('cashflow-category').value = catLabel;
  document.querySelectorAll('#cashflow-category-chips .cf-cat-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cfCat === catLabel);
  });
}

function syncCashflowCurrencyUI() {
  const accName = document.getElementById('cashflow-account')?.value || '';
  const ccy = getBrokerCurrency(accName);
  const isUsd = ccy === 'USD';
  const lbl = document.getElementById('cashflow-amount-label');
  const inp = document.getElementById('cashflow-amount');
  if (lbl) lbl.textContent = `金額 (${isUsd ? 'US$' : 'TWD'}) *`;
  if (inp) inp.placeholder = isUsd ? '例如：150.50' : '例如：15000';
}

function openCashflowModal(cashflowId = '') {
  if (!ensureAccountExistsOrPrompt()) return;
  const form = document.getElementById('form-cashflow');
  form.reset();

  const accounts = getUserAccountsList();
  const accSelect = document.getElementById('cashflow-account');
  accSelect.innerHTML = accounts
    .map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}${getBrokerCurrency(a) === 'USD' ? ' (USD)' : ''}</option>`)
    .join('');

  const delBtn = document.getElementById('btn-delete-cashflow');
  if (!cashflowId) {
    document.getElementById('modal-cashflow-title').textContent = '極簡資金收支記帳';
    document.getElementById('cashflow-id').value = '';
    document.getElementById('cashflow-row-index').value = '';
    document.getElementById('cashflow-date').value = formatDateToday();
    if (accounts[0]) accSelect.value = accounts[0];
    setCashflowTypeUI('收入');
    setCashflowCategoryUI('💰 股息入帳');
    delBtn.classList.add('hidden');
  } else {
    const cf = (state.dashboard.cashflows || []).find((c) => c.ID === cashflowId);
    if (!cf) return;
    document.getElementById('modal-cashflow-title').textContent = '編輯資金收支';
    document.getElementById('cashflow-id').value = cf.ID || '';
    document.getElementById('cashflow-row-index').value = cf._rowIndex || '';
    document.getElementById('cashflow-date').value = normalizeDateStr(cf.日期) || formatDateToday();
    accSelect.value = cf.帳戶名稱 || accounts[0] || '';
    document.getElementById('cashflow-amount').value = toNum(cf.金額) || '';
    document.getElementById('cashflow-note').value = cf.備註 || '';
    setCashflowTypeUI(cf.收支別 || '收入');
    setCashflowCategoryUI(cf.類別圖示 || '⚖️ 其他調整');
    delBtn.classList.remove('hidden');
  }
  syncCashflowCurrencyUI();
  openModal('modal-cashflow');
}

function openJournalModal(journalId = '') {
  const form = document.getElementById('form-journal');
  form.reset();
  const delBtn = document.getElementById('btn-delete-journal');

  if (!journalId) {
    document.getElementById('modal-journal-title').textContent = '寫覆盤筆記';
    document.getElementById('journal-id').value = '';
    document.getElementById('journal-row-index').value = '';
    document.getElementById('journal-date').value = formatDateToday();
    document.getElementById('journal-tag').value = '紀律執行';
    delBtn.classList.add('hidden');
  } else {
    const j = (state.dashboard.journals || []).find((item) => item.ID === journalId);
    if (!j) return;
    document.getElementById('modal-journal-title').textContent = '編輯覆盤筆記';
    document.getElementById('journal-id').value = j.ID || '';
    document.getElementById('journal-row-index').value = j._rowIndex || '';
    document.getElementById('journal-date').value = normalizeDateStr(j.日期) || formatDateToday();
    document.getElementById('journal-title').value = j.標題 || '';
    document.getElementById('journal-symbol').value = j.關聯標的代號 || '';
    document.getElementById('journal-tag').value = j['心情/盤勢標籤'] || '交易心得';
    document.getElementById('journal-content').value = j.心得內容 || '';
    delBtn.classList.remove('hidden');
  }
  openModal('modal-journal');
}

// ============================ 券商多筆質押借款管理視窗 ============================

function getAvailablePledgeCapByHolding(broker, excludePledgeId = '') {
  const holdings = (state.dashboard.holdings || []).filter(
    (h) => String(h.券商 || '').trim() === broker && String(h.交易類型 || '現股').trim() === '現股' && isTruthyFlag(h.是否質押)
  );
  const usedOther = {};
  (state.dashboard.pledges || []).forEach((pl) => {
    if (String(pl.券商 || '').trim() !== broker) return;
    if (excludePledgeId && pl.ID === excludePledgeId) return;
    safeJsonParse(pl.擔保品明細JSON, []).forEach((c) => {
      if (c.holdingId) {
        usedOther[c.holdingId] = (usedOther[c.holdingId] || 0) + Math.abs(toNum(c.shares) || 0);
      }
    });
  });

  const usdTwd = getUsdTwdRate();
  return holdings.map((h) => {
    const totalPledged = Math.min(Math.abs(toNum(h.股數) || 0), Math.max(0, toNum(h.質押股數) || 0));
    const alreadyAllocated = usedOther[h.ID] || 0;
    const remainingCap = Math.max(0, totalPledged - alreadyAllocated);
    const fx = isUSMarket(h.市場) ? usdTwd : 1;
    const unitPriceTwd = (toNum(h.現價) || toNum(h.成本均價) || 0) * fx;
    return {
      holdingId: h.ID,
      code: h.代號,
      name: h.名稱,
      totalPledged,
      alreadyAllocated,
      remainingCap,
      unitPriceTwd,
    };
  });
}

function openPledgeModal(brokerName) {
  if (!brokerName) return;
  state.activePledgeBroker = brokerName;
  loadPledgeLoanIntoForm('');
  renderPledgeModalContent();
  openModal('modal-pledge');
}

function renderPledgeModalContent() {
  const broker = state.activePledgeBroker;
  const fundRow = (state.dashboard.funds || []).find((f) => String(f.券商 || '').trim() === broker);
  if (!fundRow) return;

  const snap = computeBrokerFundSnapshot(
    fundRow,
    state.dashboard.holdings || [],
    state.dashboard.cashflows || [],
    state.dashboard.pledges || [],
    getUsdTwdRate()
  );

  document.getElementById('modal-pledge-title').textContent = `${broker} — 質押借款管理`;
  const ratioTxt = snap.brokerPledgeRatio !== null ? `${snap.brokerPledgeRatio.toFixed(1)}%` : '--';
  const ratioCls = snap.isPledgeDanger ? 'text-danger' : 'text-up';
  document.getElementById('pledge-broker-summary').innerHTML = `
    <span>已設質押現股總市值：<strong class="num">${mMoney(formatCurrencyTwd(snap.pledgedHoldingsMarketValTwd))}</strong></span>
    <span>質押借款總額：<strong class="num text-warn">${mMoney(formatCurrencyTwd(snap.pledgeLoanTotalTwd))}</strong></span>
    <span>整體質押維持率：<strong class="num ${ratioCls}">${ratioTxt}</strong> (警戒 ${snap.warnRatio}%)</span>
  `;

  const listEl = document.getElementById('pledge-loans-list');
  const loans = snap.enrichedPledges || [];
  if (loans.length === 0) {
    listEl.innerHTML = '<div class="empty-state">此券商尚未建立質押借款紀錄，請使用下方表單新增。</div>';
  } else {
    listEl.innerHTML = loans
      .map((pl, idx) => {
        const mrText = pl._maintenanceRatio !== null ? `${pl._maintenanceRatio.toFixed(1)}%` : '--';
        const itemsText = (pl._items || [])
          .map((c) => `${escapeHtml(c.code)} ${escapeHtml(c.name)} (${mQty(formatNum(c.shares, 0))}股)`)
          .join('、') || '無擔保品明細';
        return `
          <article class="pledge-loan-card">
            <div class="holding-top">
              <div>
                <div class="holding-title-line">
                  <strong>借款 #${idx + 1}</strong>
                  <span class="badge badge-pledge num">${mMoney(formatCurrencyTwd(pl._loanAmt))}</span>
                  <span class="badge badge-neutral num">利率 ${pl._rate}%</span>
                  <span class="ratio-badge num ${pl._isDanger ? 'ratio-danger' : 'ratio-safe'}">${pl._isDanger ? '⚠️ ' : ''}維持率 ${mrText}</span>
                  ${pl._intoCash ? '<span class="badge badge-holding">已入交割戶</span>' : '<span class="badge badge-neutral">未入交割戶</span>'}
                </div>
                <div class="kpi-sub" style="margin-top:4px;">擔保品：${itemsText}</div>
                <div class="kpi-sub" style="margin-top:2px;">
                  擔保品市值 <strong class="num">${mMoney(formatCurrencyTwd(pl._collateralValTwd))}</strong> ｜ 月息約 <strong class="num">${mMoney(formatCurrencyTwd(pl._monthlyInterest))}</strong>${pl.借款日期 ? ` ｜ ${escapeHtml(normalizeDateStr(pl.借款日期))}` : ''}${pl.備註 ? ` ｜ ${escapeHtml(pl.備註)}` : ''}
                </div>
              </div>
              <div class="holding-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-edit-pledge="${escapeHtml(pl.ID)}">編輯</button>
                <button type="button" class="btn btn-danger btn-sm" data-delete-pledge="${escapeHtml(pl.ID)}">刪除</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }
}

function loadPledgeLoanIntoForm(pledgeId = '') {
  const broker = state.activePledgeBroker;
  const form = document.getElementById('form-pledge-loan');
  form.reset();
  document.getElementById('pledge-broker').value = broker;

  const existing = pledgeId ? (state.dashboard.pledges || []).find((p) => p.ID === pledgeId) : null;
  const cancelBtn = document.getElementById('btn-pledge-cancel-edit');
  const pickedMap = {};

  if (existing) {
    document.getElementById('pledge-form-title').textContent = '編輯質押借款明細';
    document.getElementById('pledge-id').value = existing.ID || '';
    document.getElementById('pledge-row-index').value = existing._rowIndex || '';
    document.getElementById('pledge-loan-amount').value = toNum(existing.質押借款金額) || '';
    document.getElementById('pledge-loan-rate').value = toNum(existing['質押利率%']) ?? 2.35;
    document.getElementById('pledge-loan-date').value = normalizeDateStr(existing.借款日期) || formatDateToday();
    document.getElementById('pledge-note').value = existing.備註 || '';
    const rawIn = existing.資金入交割戶;
    document.getElementById('pledge-into-cash').checked = (rawIn === '' || rawIn === undefined || rawIn === null) ? true : isTruthyFlag(rawIn);
    safeJsonParse(existing.擔保品明細JSON, []).forEach((c) => {
      if (c.holdingId) pickedMap[c.holdingId] = Math.abs(toNum(c.shares) || 0);
    });
    cancelBtn.classList.remove('hidden');
  } else {
    document.getElementById('pledge-form-title').textContent = '＋ 新增一筆質押借款';
    document.getElementById('pledge-id').value = '';
    document.getElementById('pledge-row-index').value = '';
    document.getElementById('pledge-loan-rate').value = 2.35;
    document.getElementById('pledge-loan-date').value = formatDateToday();
    document.getElementById('pledge-into-cash').checked = true;
    cancelBtn.classList.add('hidden');
  }

  const caps = getAvailablePledgeCapByHolding(broker, pledgeId);
  const pickerEl = document.getElementById('pledge-collateral-picker');
  if (caps.length === 0) {
    pickerEl.innerHTML = '<div class="empty-state" style="padding:12px;">此券商尚無勾選「質押」的現股，請先到持股編輯頁勾選質押並填入質押股數。</div>';
  } else {
    pickerEl.innerHTML = caps
      .map((item) => {
        const checked = pickedMap[item.holdingId] !== undefined;
        const val = checked ? pickedMap[item.holdingId] : item.remainingCap;
        return `
          <div class="pledge-collateral-row">
            <label class="pledge-collateral-check">
              <input type="checkbox" data-pledge-check="${escapeHtml(item.holdingId)}" data-pledge-code="${escapeHtml(item.code)}" data-pledge-name="${escapeHtml(item.name)}" data-pledge-unit-price="${item.unitPriceTwd}" ${checked ? 'checked' : ''} ${item.remainingCap <= 0 && !checked ? 'disabled' : ''} />
              <div>
                <strong>${escapeHtml(item.code)} ${escapeHtml(item.name)}</strong>
                <div class="kpi-sub">總質押 ${mQty(formatNum(item.totalPledged, 0))} 股 ｜ 可用餘額 ${mQty(formatNum(item.remainingCap, 0))} 股</div>
              </div>
            </label>
            <input type="number" step="any" min="0" max="${item.remainingCap}" class="input-control pledge-collateral-shares-input" data-pledge-shares="${escapeHtml(item.holdingId)}" value="${val}" ${checked ? '' : 'disabled'} />
          </div>
        `;
      })
      .join('');
  }
  updatePledgeLivePreview();
}

function updatePledgeLivePreview() {
  const broker = state.activePledgeBroker;
  const fundRow = (state.dashboard.funds || []).find((f) => String(f.券商 || '').trim() === broker);
  const warnRatio = (fundRow && toNum(fundRow['維持率警示水位%'])) ?? state.defaultWarnRatio ?? 150;

  let collateralVal = 0;
  document.querySelectorAll('#pledge-collateral-picker [data-pledge-check]:checked').forEach((chk) => {
    const hid = chk.dataset.pledgeCheck;
    const unitP = toNum(chk.dataset.pledgeUnitPrice) || 0;
    const shInput = document.querySelector(`#pledge-collateral-picker [data-pledge-shares="${CSS.escape(hid)}"]`);
    const sh = Math.max(0, toNum(shInput && shInput.value) || 0);
    collateralVal += sh * unitP;
  });

  const loanAmt = toNum(document.getElementById('pledge-loan-amount').value) || 0;
  const rate = toNum(document.getElementById('pledge-loan-rate').value) || 0;
  const ratio = loanAmt > 0 ? (collateralVal / loanAmt) * 100 : null;
  const monthlyInt = loanAmt > 0 && rate > 0 ? (loanAmt * (rate / 100)) / 12 : 0;
  const isDanger = ratio !== null && ratio < warnRatio;

  document.getElementById('pledge-live-preview').innerHTML = `
    <span>本筆擔保品市值：<strong class="num">${mMoney(formatCurrencyTwd(collateralVal))}</strong></span>
    <span>預估單筆維持率：<strong class="num ${isDanger ? 'text-danger' : 'text-up'}">${ratio !== null ? `${ratio.toFixed(1)}%` : '--'}</strong></span>
    <span>預估月利息：<strong class="num">${mMoney(formatCurrencyTwd(monthlyInt))}</strong></span>
  `;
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
    if (!state.sectorsLoadedOnce) loadSectorsSWR(true);
    else renderSectorsView();
  } else if (tabName === 'portfolio') {
    renderPortfolioView();
  }
}

function jumpToPortfolioXray() {
  state.portfolioTopTab = 'xray';
  switchTab('portfolio');
  try {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (_) {
    window.scrollTo(0, 0);
  }
}

function jumpToStrategyWithHolding(holdingId) {
  const h = (state.dashboard.holdings || []).find((item) => item.ID === holdingId);
  if (!h) return;

  state.selectedCalcHoldingId = h.ID;
  const hStrat = String(h.採用策略 ?? '').trim();
  if (hStrat && (state.dashboard.strategies || []).some((s) => stratNameEq(s.策略名稱, hStrat))) {
    state.selectedStrategyName = hStrat;
  }
  state.checklistChecked = {};

  const strat = (state.dashboard.strategies || []).find((s) => stratNameEq(s.策略名稱, state.selectedStrategyName));
  syncCalculatorInputsFromStrategy(strat);

  const custom = safeJsonParse(h.智慧單參數JSON, {});
  const fallbackBase = toNum(h.成本均價) || toNum(h.現價) || '';
  if (custom.gridPct) document.getElementById('calc-grid-pct').value = custom.gridPct;
  document.getElementById('calc-anchor-price').value = custom.anchorPrice || fallbackBase;
  document.getElementById('calc-last-trade-price').value = custom.lastTradePrice || custom.anchorPrice || fallbackBase;
  document.getElementById('calc-trend-dir').value = custom.trendDir || 'none';
  document.getElementById('calc-trend-step').value = custom.trendStep ?? 0;
  if (custom.stopPct) document.getElementById('calc-stop-pct').value = custom.stopPct;
  if (custom.breakevenPct) document.getElementById('calc-breakeven-pct').value = custom.breakevenPct;
  if (custom.tiers) document.getElementById('calc-trailing-lines').value = formatTrailingTiersToLines(custom.tiers);

  switchTab('strategy');
  renderStrategyView();

  const brokerSelect = document.getElementById('calc-broker');
  if (h.券商) brokerSelect.value = h.券商;
  document.getElementById('calc-market').value = isUSMarket(h.市場) ? 'US' : 'TW';
  document.getElementById('calc-trade-type').value = h.交易類型 || '現股';
  document.getElementById('calc-symbol').value = h.代號 || '';
  document.getElementById('calc-name').value = h.名稱 || '';
  document.getElementById('calc-price').value = toNum(h.現價) || toNum(h.成本均價) || '';
  document.getElementById('calc-qty').value = toNum(h.股數) || '';

  renderStrategyCalculatorUI();
}

function bindEvents() {
  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('btn-toggle-privacy').addEventListener('click', () => {
    state.privacyMode = !state.privacyMode;
    localStorage.setItem(STORAGE_KEYS.PRIVACY_MODE, state.privacyMode ? '1' : '0');
    updatePrivacyToggleUI();
    renderAllDashboardBoundViews();
    if (!document.getElementById('modal-pledge').classList.contains('hidden')) {
      renderPledgeModalContent();
    }
    showToast(state.privacyMode ? '已切換為隱私遮罩模式（金額與股數顯示 ****）' : '已恢復顯示完整資產金額', 'ok');
  });
  document.getElementById('btn-quick-cashflow').addEventListener('click', () => openCashflowModal(''));
  document.getElementById('btn-refresh').addEventListener('click', handleReloadFromSheet);
  const inlineSyncBtn = document.getElementById('btn-sync-now-inline');
  if (inlineSyncBtn) inlineSyncBtn.addEventListener('click', handleRunDailyUpdate);
  document.getElementById('btn-settings').addEventListener('click', openSettingsModal);

  document.getElementById('btn-goto-add-account').addEventListener('click', () => {
    closeModal('modal-require-account');
    state.portfolioTopTab = 'accounts';
    switchTab('portfolio');
    openFundModal('');
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // 總覽互動（含智慧單提醒勾選排序、含息/含稅費雙開關 & 未實現手續費折數快切）
  document.getElementById('view-dashboard').addEventListener('click', (e) => {
    if (e.target.closest('[data-jump-xray]')) {
      jumpToPortfolioXray();
      return;
    }
    const incDivBtn = e.target.closest('[data-pnl-include-dividend]');
    if (incDivBtn) {
      setPnlIncludeDividend(incDivBtn.dataset.pnlIncludeDividend === '1');
      return;
    }
    const incFeeBtn = e.target.closest('[data-pnl-include-fee-tax]');
    if (incFeeBtn) {
      setPnlIncludeFeeTax(incFeeBtn.dataset.pnlIncludeFeeTax === '1');
      return;
    }
    const cycleFeeBtn = e.target.closest('[data-cycle-unrealized-fee-mode]');
    if (cycleFeeBtn) {
      if (state.pnlIncludeFeeTax === false) return;
      const order = ['broker', 'full10', 'custom'];
      const curIdx = order.indexOf(state.unrealizedFeeMode || 'broker');
      const nextMode = order[(curIdx + 1) % order.length];
      setUnrealizedFeeMode(nextMode);
      showToast(`未實現賣出費檢視已切換：${getUnrealizedFeeModeLabel()}`, 'ok');
      return;
    }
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
    const formulaHelpBtn = e.target.closest('[data-formula-help]');
    if (formulaHelpBtn) {
      openFormulaHelpModal(formulaHelpBtn.dataset.formulaHelp);
      return;
    }
    if (e.target.closest('#btn-leverage-help')) {
      openFormulaHelpModal('leverage');
      return;
    }
    if (e.target.closest('#btn-manage-benchmarks')) {
      openBenchmarksModal();
      return;
    }
    const rangeBtn = e.target.closest('[data-nav-range]');
    if (rangeBtn) {
      state.navChartRange = rangeBtn.dataset.navRange;
      state.navLookupRequestedDate = '';
      renderNavHistoryChartCard();
      return;
    }
    const metricBtn = e.target.closest('[data-nav-metric]');
    if (metricBtn) {
      state.navChartMetric = metricBtn.dataset.navMetric;
      renderNavHistoryChartCard();
      return;
    }
    const stepBtn = e.target.closest('[data-nav-step]');
    if (stepBtn && state._navChartMeta && state._navChartMeta.series.length > 0) {
      const series = state._navChartMeta.series;
      const curDate = state.navSelectedDate || series[series.length - 1]._date;
      const curIdx = series.findIndex((r) => r._date === curDate);
      const stepVal = stepBtn.dataset.navStep;
      let nextIdx = series.length - 1;
      if (stepVal === '-1') nextIdx = Math.max(0, (curIdx === -1 ? series.length - 1 : curIdx) - 1);
      else if (stepVal === '1') nextIdx = Math.min(series.length - 1, (curIdx === -1 ? series.length - 1 : curIdx) + 1);
      const nextRec = series[nextIdx];
      state.navSelectedDate = nextRec._date;
      state.navLookupRequestedDate = '';
      if (!state._navChartMeta.filtered.some((r) => r._date === nextRec._date)) {
        state.navChartRange = 'ALL';
      }
      renderNavHistoryChartCard();
      return;
    }
    if (e.target.closest('#btn-add-nav-snapshot')) {
      openNavSnapshotModal('');
      return;
    }
    const editNavBtn = e.target.closest('[data-edit-nav-date]');
    if (editNavBtn) {
      openNavSnapshotModal(editNavBtn.dataset.editNavDate);
      return;
    }
    const pledgeBtn = e.target.closest('[data-manage-pledge]');
    if (pledgeBtn) {
      openPledgeModal(pledgeBtn.dataset.managePledge);
      return;
    }
    const jumpBtn = e.target.closest('[data-jump-strategy]');
    if (jumpBtn) {
      jumpToStrategyWithHolding(jumpBtn.dataset.jumpStrategy);
    }
  });

  document.getElementById('view-dashboard').addEventListener('change', (e) => {
    if (e.target.matches('[data-alert-check]')) {
      toggleTodayAlertCheck(e.target.dataset.alertCheck, e.target.checked);
      renderDashboardView();
      return;
    }
    if (e.target.id === 'nav-lookup-date') {
      const picked = e.target.value;
      const series = (state._navChartMeta && state._navChartMeta.series) || getNormalizedNavSeries();
      if (!series.length) return;
      if (!picked) {
        state.navSelectedDate = series[series.length - 1]._date;
        state.navLookupRequestedDate = '';
        renderNavHistoryChartCard();
        return;
      }
      const nearest = findNearestNavRecord(series, picked);
      if (nearest) {
        state.navLookupRequestedDate = picked;
        state.navSelectedDate = nearest._date;
        if (state._navChartMeta && !state._navChartMeta.filtered.some((r) => r._date === nearest._date)) {
          state.navChartRange = 'ALL';
        }
        renderNavHistoryChartCard();
      }
    }
  });

  let isScrubbingNav = false;
  document.getElementById('view-dashboard').addEventListener('pointerdown', (e) => {
    const scrubTarget = e.target.closest('[data-nav-scrub="1"]');
    if (!scrubTarget) return;
    isScrubbingNav = true;
    scrubNavChartAtClientX(e.clientX, scrubTarget.closest('svg'));
  });
  document.getElementById('view-dashboard').addEventListener('pointermove', (e) => {
    const scrubTarget = e.target.closest('[data-nav-scrub="1"]');
    if (!scrubTarget) return;
    if (isScrubbingNav || e.pointerType === 'mouse') {
      scrubNavChartAtClientX(e.clientX, scrubTarget.closest('svg'));
    }
  });
  window.addEventListener('pointerup', () => {
    isScrubbingNav = false;
  });

  // 資產、部位、交易紀錄與收支流水互動
  document.getElementById('view-portfolio').addEventListener('click', (e) => {
    const topTabBtn = e.target.closest('[data-port-toptab]');
    if (topTabBtn) {
      state.portfolioTopTab = topTabBtn.dataset.portToptab === 'xray' ? 'xray' : 'accounts';
      renderPortfolioView();
      return;
    }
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
    const cfAccBtn = e.target.closest('[data-cf-account]');
    if (cfAccBtn) {
      state.cashflowAccountFilter = cfAccBtn.dataset.cfAccount;
      renderPortfolioView();
      return;
    }
    const managePledge = e.target.closest('[data-manage-pledge]');
    if (managePledge) { openPledgeModal(managePledge.dataset.managePledge); return; }

    const reconcileApply = e.target.closest('[data-reconcile-apply]');
    if (reconcileApply) {
      const broker = reconcileApply.dataset.reconcileApply;
      apiPost({ operation: 'reconcileFund', broker, mode: 'applyToRealized' })
        .then(() => loadDashboardSWR(true))
        .then(() => showToast(`已將「${broker}」差異計入已實現損益，帳戶金額已吻合 ✅`, 'ok'))
        .catch((err) => showToast(`對帳更新失敗：${err.message}`, 'err'));
      return;
    }

    const reconcileSkip = e.target.closest('[data-reconcile-skip]');
    if (reconcileSkip) {
      const broker = reconcileSkip.dataset.reconcileSkip;
      apiPost({ operation: 'reconcileFund', broker, mode: 'skip' })
        .then(() => loadDashboardSWR(true))
        .then(() => showToast(`已暫時略過「${broker}」期初差異`, 'ok'))
        .catch((err) => showToast(`略過失敗：${err.message}`, 'err'));
      return;
    }

    const toggleDetailBtn = e.target.closest('[data-toggle-reconcile-detail]');
    if (toggleDetailBtn) {
      const broker = toggleDetailBtn.dataset.toggleReconcileDetail;
      state.reconcileDetailExpanded[broker] = !state.reconcileDetailExpanded[broker];
      renderPortfolioView();
      return;
    }

    const verifyCashBtn = e.target.closest('[data-verify-actual-cash]');
    if (verifyCashBtn) {
      openVerifyCashModal(verifyCashBtn.dataset.verifyActualCash);
      return;
    }

    const editFund = e.target.closest('[data-edit-fund]');
    if (editFund) { openFundModal(editFund.dataset.editFund); return; }
    const incDivBtn = e.target.closest('[data-pnl-include-dividend]');
    if (incDivBtn) {
      setPnlIncludeDividend(incDivBtn.dataset.pnlIncludeDividend === '1');
      return;
    }
    const incFeeBtn = e.target.closest('[data-pnl-include-fee-tax]');
    if (incFeeBtn) {
      setPnlIncludeFeeTax(incFeeBtn.dataset.pnlIncludeFeeTax === '1');
      return;
    }
    const unrealizedModeBtn = e.target.closest('[data-unrealized-fee-mode]');
    if (unrealizedModeBtn) {
      if (state.pnlIncludeFeeTax === false) return;
      setUnrealizedFeeMode(unrealizedModeBtn.dataset.unrealizedFeeMode);
      return;
    }
    const delTx = e.target.closest('[data-delete-tx]');
    if (delTx) { openDeleteTxModal(delTx.dataset.deleteTx); return; }
    const editCf = e.target.closest('[data-edit-cashflow]');
    if (editCf) { openCashflowModal(editCf.dataset.editCashflow); return; }

    const toggleViewBtn = e.target.closest('[data-toggle-holdings-view]');
    if (toggleViewBtn) {
      state.portfolioViewMode = state.portfolioViewMode === 'compact' ? 'group' : 'compact';
      renderPortfolioView();
      return;
    }

    const toggleGroupEl = e.target.closest('[data-toggle-holding-group]');
    if (toggleGroupEl) {
      const gKey = toggleGroupEl.dataset.toggleHoldingGroup;
      state.holdingGroupExpanded[gKey] = !state.holdingGroupExpanded[gKey];
      renderPortfolioView();
    }
  });

  // 全域事件委派：策略子頁籤、帳戶/策略排序、跨頁持股操作、自訂報酬區間、均線雷達與提醒中心
  document.addEventListener('click', (e) => {
    const target = e && e.target && typeof e.target.closest === 'function' ? e.target : null;
    if (!target) return;
    try {
      const stratSubtabBtn = target.closest('[data-strategy-subtab]');
      if (stratSubtabBtn) {
        setStrategySubTab(stratSubtabBtn.dataset.strategySubtab);
        return;
      }

      const stratSortActionBtn = target.closest('[data-action="open-strategy-sort"]');
      if (stratSortActionBtn) {
        openSortOrderModal('strategies');
        return;
      }

      const openSortBtn = target.closest('[data-open-sort-modal]');
      if (openSortBtn) {
        openSortOrderModal(openSortBtn.dataset.openSortModal);
        return;
      }

      const openAddStratBtn = target.closest('[data-open-add-strategy]');
      if (openAddStratBtn) {
        openStrategyModal('');
        return;
      }

      const stratFilterBtn = target.closest('[data-strategy-filter]');
      if (stratFilterBtn) {
        setStrategyPageFilter(stratFilterBtn.dataset.strategyFilter);
        return;
      }

      const addHoldingForStratBtn = target.closest('[data-add-holding-for-strategy]');
      if (addHoldingForStratBtn) {
        openHoldingModal('', { defaultStrategy: addHoldingForStratBtn.dataset.addHoldingForStrategy });
        return;
      }

      const editHold = target.closest('[data-edit-holding]');
      if (editHold) { openHoldingModal(editHold.dataset.editHolding); return; }
      const recDiv = target.closest('[data-record-dividend]');
      if (recDiv) { openDividendModal(recDiv.dataset.recordDividend); return; }
      const sellHold = target.closest('[data-sell-holding]');
      if (sellHold) { openSellModal(sellHold.dataset.sellHolding); return; }
      const jumpBtn = target.closest('[data-jump-strategy]');
      if (jumpBtn) { jumpToStrategyWithHolding(jumpBtn.dataset.jumpStrategy); return; }

      // 模組一：自訂報酬區間查詢
      const toggleCrBtn = target.closest('[data-toggle-custom-return]');
      if (toggleCrBtn) {
        state.customReturn.open = !state.customReturn.open;
        saveCustomReturnPrefs();
        renderDashboardView();
        return;
      }
      const presetCrBtn = target.closest('[data-custom-return-preset]');
      if (presetCrBtn) {
        const presetKey = presetCrBtn.dataset.customReturnPreset;
        const sortedNav = getSortedValidNavRows(state.dashboard.navHistory || []);
        const minD = sortedNav.length > 0 ? sortedNav[0]._date : '';
        const maxD = sortedNav.length > 0 ? sortedNav[sortedNav.length - 1]._date : '';
        const nextDates = getPresetDatesForRange(presetKey, minD, maxD);
        state.customReturn.preset = presetKey;
        state.customReturn.open = true;
        state.customReturn.startDate = nextDates.startDate;
        state.customReturn.endDate = nextDates.endDate;
        saveCustomReturnPrefs();
        renderDashboardView();
        return;
      }

      // 模組三：均線雷達、規則與 APP 內提醒中心
      const openAlertsEl = target.closest('[data-open-ma-alerts]');
      if (openAlertsEl) {
        openMaAlertsModal();
        return;
      }
      const dismissBannerBtn = target.closest('[data-dismiss-ma-banner]');
      if (dismissBannerBtn) {
        state.maAlertBannerCollapsed = true;
        updateMaAlertIndicators();
        return;
      }
      const markReadBtn = target.closest('[data-mark-ma-read]');
      if (markReadBtn) {
        markMaAlertRead(markReadBtn.dataset.markMaRead);
        return;
      }
      const jumpMaBtn = target.closest('[data-jump-ma-symbol]');
      if (jumpMaBtn) {
        jumpToMaRadarSymbol(jumpMaBtn.dataset.jumpMaSymbol);
        return;
      }
      const maFilterBtn = target.closest('[data-ma-filter]');
      if (maFilterBtn) {
        state.maFilter = maFilterBtn.dataset.maFilter;
        state.maHighlightSymbol = '';
        renderMaRadarAndRulesView();
        return;
      }
      const refreshMaSymBtn = target.closest('[data-refresh-ma-symbol]');
      if (refreshMaSymBtn) {
        const sym = String(refreshMaSymBtn.dataset.refreshMaSymbol || '').trim();
        if (sym) triggerRefreshMovingAverages([sym]);
        return;
      }
      const addMaRuleSymBtn = target.closest('[data-add-ma-rule-symbol]');
      if (addMaRuleSymBtn) {
        openMaRuleModal('', { symbol: addMaRuleSymBtn.dataset.addMaRuleSymbol });
        return;
      }
      const presetMaBtn = target.closest('[data-apply-ma-preset]');
      if (presetMaBtn) {
        applyMaRulePreset(presetMaBtn.dataset.applyMaPreset);
        return;
      }
      const toggleMaRuleBtn = target.closest('[data-toggle-ma-rule]');
      if (toggleMaRuleBtn) {
        toggleMaRuleEnabled(toggleMaRuleBtn.dataset.toggleMaRule);
        return;
      }
      const editMaRuleBtn = target.closest('[data-edit-ma-rule]');
      if (editMaRuleBtn) {
        openMaRuleModal(editMaRuleBtn.dataset.editMaRule);
        return;
      }
      const delMaRuleBtn = target.closest('[data-delete-ma-rule]');
      if (delMaRuleBtn) {
        deleteMaRuleById(delMaRuleBtn.dataset.deleteMaRule);
      }
    } catch (err) {
      console.error('[global-click]', err);
      const msg = `操作發生錯誤：${err && err.message ? err.message : err}`;
      if (typeof showToast === 'function') showToast(msg, 'err');
      else if (typeof alert === 'function') alert(msg);
    }
  });

  document.getElementById('portfolio-sort-select').addEventListener('change', (e) => {
    state.portfolioSortBy = e.target.value || 'marketValue';
    renderPortfolioView();
  });

  const unrealizedCustomInp = document.getElementById('input-unrealized-custom-discount');
  if (unrealizedCustomInp) {
    unrealizedCustomInp.addEventListener('input', (e) => {
      const val = toNum(e.target.value);
      if (val !== null && val >= 0 && val <= 10) {
        state.unrealizedCustomDiscount = val;
        localStorage.setItem(STORAGE_KEYS.UNREALIZED_CUSTOM_DISCOUNT, String(val));
        renderDashboardView();
        renderPortfolioView();
      }
    });
  }

  // Modal：記錄除權息互動
  ['dividend-cash-per-share', 'dividend-remit-fee', 'dividend-us-tax-rate'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => recalcDividendModal({ forceCash: true }));
  });
  document.getElementById('modal-dividend')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-us-div-tax-rate]');
    if (!pill) return;
    const taxInp = document.getElementById('dividend-us-tax-rate');
    if (taxInp) taxInp.value = pill.dataset.usDivTaxRate;
    state.dividendModalManual.cashNet = false;
    recalcDividendModal({ forceCash: true });
  });
  const divCashNetEl = document.getElementById('dividend-cash-net');
  if (divCashNetEl) {
    divCashNetEl.addEventListener('input', () => {
      state.dividendModalManual.cashNet = true;
      recalcDividendModal();
    });
  }
  const divStockPerShareEl = document.getElementById('dividend-stock-per-share');
  if (divStockPerShareEl) {
    divStockPerShareEl.addEventListener('input', () => recalcDividendModal({ forceStock: true }));
  }
  const divStockSharesEl = document.getElementById('dividend-stock-shares');
  if (divStockSharesEl) {
    divStockSharesEl.addEventListener('input', () => {
      state.dividendModalManual.stockShares = true;
      recalcDividendModal();
    });
  }
  const divSyncEl = document.getElementById('dividend-sync-cashflow');
  if (divSyncEl) divSyncEl.addEventListener('change', () => recalcDividendModal());
  const divFxInputEl = document.getElementById('dividend-fx-rate');
  if (divFxInputEl) {
    divFxInputEl.addEventListener('input', () => recalcDividendModal());
    divFxInputEl.addEventListener('change', () => recalcDividendModal());
  }

  const formDividend = document.getElementById('form-dividend');
  if (formDividend) {
    formDividend.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('dividend-holding-id').value.trim();
      const rowIndex = document.getElementById('dividend-holding-row-index').value.trim();
      const h = (state.dashboard.holdings || []).find((item) => item.ID === id);
      const isTwdSubBroker = h && isUSMarket(h.市場) && getBrokerCurrency(h.券商) === 'TWD';
      const fxRate = isTwdSubBroker ? ((toNum(document.getElementById('dividend-fx-rate')?.value) > 0) ? toNum(document.getElementById('dividend-fx-rate').value) : getUsdTwdRate()) : undefined;
      const exDate = document.getElementById('dividend-ex-date').value;
      const cashDividendNet = Math.max(0, roundTo(toNum(document.getElementById('dividend-cash-net').value) || 0, 2));
      const stockDividendShares = Math.max(0, roundTo(toNum(document.getElementById('dividend-stock-shares').value) || 0, 6));
      const syncToCashFlow = Boolean(document.getElementById('dividend-sync-cashflow').checked);
      const note = document.getElementById('dividend-note').value.trim();
      if (cashDividendNet <= 0 && stockDividendShares <= 0) {
        showToast('請輸入大於 0 的實領現金股利或配股股數', 'warn');
        return;
      }
      try {
        await apiPost({
          operation: 'recordDividend',
          id,
          rowIndex: rowIndex ? Number(rowIndex) : undefined,
          exDate,
          cashDividendNet,
          stockDividendShares,
          syncToCashFlow,
          fxRate,
          tradeFxRate: fxRate,
          note,
        });
        closeModal('modal-dividend');
        await loadDashboardSWR(true);
        showToast('已記錄除權息並更新持股資料 ✅', 'ok');
      } catch (err) {
        showToast(`記錄除權息失敗：${err.message}`, 'err');
      }
    });
  }

  document.getElementById('btn-add-fund').addEventListener('click', () => openFundModal(''));
  document.getElementById('btn-add-holding').addEventListener('click', () => openHoldingModal(''));
  document.getElementById('btn-add-cashflow-inline').addEventListener('click', () => openCashflowModal(''));
  document.getElementById('btn-add-strategy').addEventListener('click', () => openStrategyModal(''));
  document.getElementById('btn-add-journal').addEventListener('click', () => openJournalModal(''));

  // 部位 Modal 動態切換與合約乘數快選
  document.getElementById('holding-trade-type').addEventListener('change', () => {
    toggleHoldingTradeFields();
    renderStockAutocomplete('symbol');
    recalcHoldingBuyFee(false);
    updateHoldingFundingPreview();
  });
  document.getElementById('holding-broker').addEventListener('change', () => {
    syncHoldingCurrencyLinkage('broker');
    recalcHoldingBuyFee(false);
    updateHoldingFundingPreview();
    if (shouldUseUsSymbolLookup(document.getElementById('holding-symbol').value)) {
      scheduleUsSymbolLookup(200);
    }
  });
  document.getElementById('holding-is-pledged').addEventListener('change', (e) => {
    toggleHoldingTradeFields();
    if (e.target.checked && !document.getElementById('holding-pledged-shares').value) {
      document.getElementById('holding-pledged-shares').value = document.getElementById('holding-shares').value || '';
    }
  });
  document.getElementById('btn-pledge-all-shares').addEventListener('click', () => {
    document.getElementById('holding-pledged-shares').value = document.getElementById('holding-shares').value || 0;
  });
  document.getElementById('holding-market').addEventListener('change', () => {
    document.getElementById('holding-symbol-suggest').classList.add('hidden');
    document.getElementById('holding-name-suggest').classList.add('hidden');
    syncHoldingCurrencyLinkage('market');
    recalcHoldingBuyFee(false);
    updateHoldingFundingPreview();
    if (shouldUseUsSymbolLookup(document.getElementById('holding-symbol').value)) {
      scheduleUsSymbolLookup(200);
    } else {
      setHoldingUsLookupHint('');
    }
  });
  [
    'holding-shares',
    'holding-cost',
    'holding-multiplier',
    'holding-occupied-margin',
    'holding-margin-ratio',
    'holding-short-ratio',
  ].forEach((elId) => {
    const el = document.getElementById(elId);
    if (el) {
      el.addEventListener('input', () => {
        recalcHoldingBuyFee(false);
        updateHoldingFundingPreview();
      });
      el.addEventListener('change', () => {
        recalcHoldingBuyFee(false);
        updateHoldingFundingPreview();
      });
    }
  });
  ['holding-funding-buy', 'holding-funding-initial'].forEach((elId) => {
    const el = document.getElementById(elId);
    if (el) {
      el.addEventListener('change', () => {
        state.holdingFeeManual = false;
        recalcHoldingBuyFee(true);
        updateHoldingFundingPreview();
      });
    }
  });
  const holdingBuyFeeEl = document.getElementById('holding-buy-fee');
  if (holdingBuyFeeEl) {
    holdingBuyFeeEl.addEventListener('input', () => {
      state.holdingFeeManual = true;
      recalcHoldingBuyFee(false);
      updateHoldingFundingPreview();
    });
  }
  const holdingFxEl = document.getElementById('holding-fx-rate');
  if (holdingFxEl) {
    holdingFxEl.addEventListener('input', updateHoldingFundingPreview);
    holdingFxEl.addEventListener('change', updateHoldingFundingPreview);
  }
  const resetBuyFeeBtn = document.getElementById('btn-reset-buy-fee');
  if (resetBuyFeeBtn) {
    resetBuyFeeBtn.addEventListener('click', () => {
      state.holdingFeeManual = false;
      recalcHoldingBuyFee(true);
      updateHoldingFundingPreview();
    });
  }
  const holdingSymbolEl = document.getElementById('holding-symbol');
  holdingSymbolEl.addEventListener('input', () => {
    const raw = holdingSymbolEl.value;
    if (/^[a-zA-Z][a-zA-Z0-9.\-]*$/.test(raw.trim())) {
      const upper = raw.toUpperCase();
      if (holdingSymbolEl.value !== upper) {
        const start = holdingSymbolEl.selectionStart;
        const end = holdingSymbolEl.selectionEnd;
        holdingSymbolEl.value = upper;
        if (typeof start === 'number' && typeof end === 'number' && holdingSymbolEl.setSelectionRange) {
          try { holdingSymbolEl.setSelectionRange(start, end); } catch (_) {}
        }
      }
    }
    renderStockAutocomplete('symbol');
    recalcHoldingBuyFee(false);
    scheduleUsSymbolLookup(600);
  });
  holdingSymbolEl.addEventListener('blur', () => {
    if (state.usLookupTimer) {
      clearTimeout(state.usLookupTimer);
      state.usLookupTimer = null;
    }
    const sym = holdingSymbolEl.value.trim().toUpperCase();
    if (sym && shouldUseUsSymbolLookup(sym)) {
      const curName = (document.getElementById('holding-name')?.value || '').trim();
      if (!curName || (!state.holdingNameManual && curName !== state.holdingNameAutoValue)) {
        triggerUsSymbolLookup();
      }
    }
  });
  const btnLookupUs = document.getElementById('btn-lookup-us-symbol');
  if (btnLookupUs) {
    btnLookupUs.addEventListener('click', () => {
      if (state.usLookupTimer) {
        clearTimeout(state.usLookupTimer);
        state.usLookupTimer = null;
      }
      const sym = holdingSymbolEl.value.trim().toUpperCase();
      if (!sym) {
        setHoldingUsLookupHint('請先輸入美股或 ETF 代號（如 VOO、NVDA、VWRA.L）', 'warn');
        return;
      }
      if (!shouldUseUsSymbolLookup(sym)) {
        setHoldingUsLookupHint('台股代號可直接輸入下拉選取；查詢按鈕適用於美股 / ETF', '');
        return;
      }
      triggerUsSymbolLookup({ forceRemote: true, forceOverwrite: true });
    });
  }
  document.getElementById('holding-name').addEventListener('input', (e) => {
    const val = String((e.target && e.target.value) || '').trim();
    state.holdingNameManual = Boolean(val && val !== state.holdingNameAutoValue);
    renderStockAutocomplete('name');
  });

  document.getElementById('modal-holding').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick-stock]');
    if (pick) {
      document.getElementById('holding-symbol').value = pick.dataset.pickStock;
      document.getElementById('holding-name').value = pick.dataset.pickName;
      if (pick.dataset.pickPrice) document.getElementById('holding-price').value = pick.dataset.pickPrice;
      document.getElementById('holding-symbol-suggest').classList.add('hidden');
      document.getElementById('holding-name-suggest').classList.add('hidden');
      return;
    }
    const multBtn = e.target.closest('[data-mult-preset]');
    if (multBtn) {
      document.getElementById('holding-multiplier').value = multBtn.dataset.multPreset;
    }
  });

  // 一個記帳極簡流水互動
  document.getElementById('modal-cashflow').addEventListener('click', (e) => {
    const typeBtn = e.target.closest('[data-cf-type]');
    if (typeBtn) {
      setCashflowTypeUI(typeBtn.dataset.cfType);
      return;
    }
    const catBtn = e.target.closest('[data-cf-cat]');
    if (catBtn) {
      setCashflowCategoryUI(catBtn.dataset.cfCat);
      if (catBtn.dataset.cfDefaultType) setCashflowTypeUI(catBtn.dataset.cfDefaultType);
    }
  });

  document.getElementById('cashflow-account')?.addEventListener('change', () => {
    syncCashflowCurrencyUI();
  });

  document.getElementById('form-cashflow').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('cashflow-id').value.trim();
    const rowIndex = document.getElementById('cashflow-row-index').value.trim();
    const accName = document.getElementById('cashflow-account').value;
    const cfCcy = getBrokerCurrency(accName);
    const data = {
      日期: document.getElementById('cashflow-date').value,
      帳戶名稱: accName,
      收支別: document.getElementById('cashflow-type').value,
      類別圖示: document.getElementById('cashflow-category').value,
      金額: roundByCurrency(toNum(document.getElementById('cashflow-amount').value) || 0, cfCcy),
      幣別: cfCcy,
      備註: document.getElementById('cashflow-note').value.trim(),
    };
    try {
      await apiPost({
        operation: 'saveCashflow',
        id: id || undefined,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        data,
      });
      closeModal('modal-cashflow');
      await loadDashboardSWR(true);
      showToast('已記帳並同步更新帳戶可用現金！', 'ok');
    } catch (err) {
      showToast(`記帳失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-delete-cashflow').addEventListener('click', async () => {
    const id = document.getElementById('cashflow-id').value.trim();
    const rowIndex = document.getElementById('cashflow-row-index').value.trim();
    if (!id || !confirm('確定要刪除這筆資金收支紀錄嗎？')) return;
    try {
      await apiPost({
        operation: 'deleteCashflow',
        id,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
      });
      closeModal('modal-cashflow');
      await loadDashboardSWR(true);
      showToast('已刪除收支紀錄', 'ok');
    } catch (err) {
      showToast(`刪除失敗：${err.message}`, 'err');
    }
  });

  // 覆盤筆記互動
  const jSearch = document.getElementById('journal-search-input');
  const jClear = document.getElementById('btn-clear-journal-search');
  jSearch.addEventListener('input', () => {
    state.journalSearch = jSearch.value;
    jClear.classList.toggle('hidden', !state.journalSearch);
    renderJournalView();
  });
  jClear.addEventListener('click', () => {
    state.journalSearch = '';
    jSearch.value = '';
    jClear.classList.add('hidden');
    renderJournalView();
  });

  document.getElementById('view-journal').addEventListener('click', (e) => {
    const tagBtn = e.target.closest('[data-journal-tag]');
    if (tagBtn) {
      state.journalTagFilter = tagBtn.dataset.journalTag;
      renderJournalView();
      return;
    }
    const editBtn = e.target.closest('[data-edit-journal]');
    if (editBtn) {
      openJournalModal(editBtn.dataset.editJournal);
    }
  });

  document.getElementById('form-journal').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('journal-id').value.trim();
    const rowIndex = document.getElementById('journal-row-index').value.trim();
    const data = {
      日期: document.getElementById('journal-date').value,
      標題: document.getElementById('journal-title').value.trim(),
      關聯標的代號: document.getElementById('journal-symbol').value.trim().toUpperCase(),
      '心情/盤勢標籤': document.getElementById('journal-tag').value,
      心得內容: document.getElementById('journal-content').value.trim(),
    };
    try {
      await apiPost({
        operation: 'saveJournal',
        id: id || undefined,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        data,
      });
      closeModal('modal-journal');
      await loadDashboardSWR(true);
      showToast(id ? '覆盤筆記已更新' : '已儲存覆盤筆記！', 'ok');
    } catch (err) {
      showToast(`儲存失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-delete-journal').addEventListener('click', async () => {
    const id = document.getElementById('journal-id').value.trim();
    const rowIndex = document.getElementById('journal-row-index').value.trim();
    if (!id || !confirm('確定要刪除這則覆盤筆記嗎？')) return;
    try {
      await apiPost({
        operation: 'deleteJournal',
        id,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
      });
      closeModal('modal-journal');
      await loadDashboardSWR(true);
      showToast('已刪除覆盤筆記', 'ok');
    } catch (err) {
      showToast(`刪除失敗：${err.message}`, 'err');
    }
  });

  // 賣出 / 平倉 Modal（手續費與交易稅分離 + 手動覆寫 + 重設自動計算）
  ['sell-shares', 'sell-price'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        recalcSellFeesAndTax();
        updateSellPreview();
      });
    }
  });
  const sellFeeEl = document.getElementById('sell-fee');
  if (sellFeeEl) {
    sellFeeEl.addEventListener('input', () => {
      state.sellFeeState.manualFee = true;
      recalcSellFeesAndTax();
      updateSellPreview();
    });
  }
  const sellTaxRateEl = document.getElementById('sell-tax-rate');
  if (sellTaxRateEl) {
    sellTaxRateEl.addEventListener('input', () => {
      state.sellFeeState.manualTaxRate = true;
      state.sellFeeState.manualTax = false;
      recalcSellFeesAndTax({ forceTax: true });
      updateSellPreview();
    });
  }
  const sellTaxEl = document.getElementById('sell-tax');
  if (sellTaxEl) {
    sellTaxEl.addEventListener('input', () => {
      state.sellFeeState.manualTax = true;
      recalcSellFeesAndTax();
      updateSellPreview();
    });
  }
  const sellRepayEl = document.getElementById('sell-repay-margin');
  if (sellRepayEl) {
    sellRepayEl.addEventListener('input', () => {
      state.sellFeeState.manualRepayMargin = true;
      updateSellPreview();
    });
  }
  const sellMarginIntEl = document.getElementById('sell-margin-interest');
  if (sellMarginIntEl) {
    sellMarginIntEl.addEventListener('input', updateSellPreview);
  }
  const sellFxEl = document.getElementById('sell-fx-rate');
  if (sellFxEl) {
    sellFxEl.addEventListener('input', updateSellPreview);
    sellFxEl.addEventListener('change', updateSellPreview);
  }
  const resetSellFeeBtn = document.getElementById('btn-reset-sell-fee');
  if (resetSellFeeBtn) {
    resetSellFeeBtn.addEventListener('click', () => {
      recalcSellFeesAndTax({ forceFee: true });
      updateSellPreview();
    });
  }
  const resetSellTaxBtn = document.getElementById('btn-reset-sell-tax');
  if (resetSellTaxBtn) {
    resetSellTaxBtn.addEventListener('click', () => {
      recalcSellFeesAndTax({ forceTaxRate: true, forceTax: true });
      updateSellPreview();
    });
  }
  document.getElementById('modal-sell').addEventListener('click', (e) => {
    const pill = e.target.closest('[data-sell-tax-rate]');
    if (!pill) return;
    const rate = Number(pill.dataset.sellTaxRate);
    if (sellTaxRateEl) sellTaxRateEl.value = rate;
    state.sellFeeState.manualTaxRate = true;
    state.sellFeeState.manualTax = false;
    recalcSellFeesAndTax({ forceTax: true });
    updateSellPreview();
  });

  document.getElementById('form-sell').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('sell-holding-id').value;
    const rowIndex = document.getElementById('sell-holding-row-index').value;
    const h = (state.dashboard.holdings || []).find((item) => item.ID === id);
    const isUS = h ? isUSMarket(h.市場) : false;
    const brokerCcy = h ? getBrokerCurrency(h.券商) : 'TWD';
    const isUsdBroker = brokerCcy === 'USD';
    const isTwdSubBroker = !isUsdBroker && isUS;
    const tradeFxRate = isTwdSubBroker
      ? ((toNum(document.getElementById('sell-fx-rate')?.value) > 0) ? roundTo(toNum(document.getElementById('sell-fx-rate').value), 4) : getUsdTwdRate())
      : undefined;
    const isMargin = h && String(h.交易類型 || '').trim() === '融資';
    const sellFee = Math.max(0, toNum(document.getElementById('sell-fee').value) || 0);
    const sellTax = Math.max(0, toNum(document.getElementById('sell-tax').value) || 0);
    const taxRate = Math.max(0, toNum(document.getElementById('sell-tax-rate').value) || 0);
    const repaidMarginLoan = isMargin ? Math.max(0, roundByCurrency(toNum(document.getElementById('sell-repay-margin')?.value) || 0, brokerCcy)) : undefined;
    const marginInterest = isMargin ? Math.max(0, roundByCurrency(toNum(document.getElementById('sell-margin-interest')?.value) || 0, brokerCcy)) : undefined;
    try {
      const res = await apiPost({
        operation: 'sellHolding',
        id,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        sellShares: toNum(document.getElementById('sell-shares').value),
        sellPrice: toNum(document.getElementById('sell-price').value),
        sellFee,
        sellTax,
        taxRate,
        feeAndTax: roundByCurrency(sellFee + sellTax, isUsdBroker || isUS ? 'USD' : 'TWD'),
        feeCurrency: (isUsdBroker || isUS) ? 'USD' : 'TWD',
        tradeFxRate,
        repaidMarginLoan,
        marginInterest,
        date: document.getElementById('sell-date').value,
        note: document.getElementById('sell-note').value.trim(),
      });
      closeModal('modal-sell');
      await loadDashboardSWR(true);
      const pnl = res.result && res.result.realizedPnLTwd;
      const resCcy = (res.result && res.result.currency) || brokerCcy;
      showToast(`平倉成功！已實現損益 ${pnl !== undefined ? formatSignedCurrencyByCode(pnl, resCcy) : ''}`, 'ok');
    } catch (err) {
      showToast(`平倉失敗：${err.message}`, 'err');
    }
  });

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
    state.selectedStrategyName = String(e.target.value ?? '').trim();
    state.checklistChecked = {};
    const strat = (state.dashboard.strategies || []).find((s) => stratNameEq(s.策略名稱, state.selectedStrategyName));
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
    'calc-grid-pct', 'calc-anchor-price', 'calc-last-trade-price', 'calc-trend-dir', 'calc-trend-step',
    'calc-stop-pct', 'calc-breakeven-pct', 'calc-trailing-lines',
  ].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderStrategyCalculatorUI);
    document.getElementById(id).addEventListener('change', renderStrategyCalculatorUI);
  });

  document.getElementById('calc-smart-order-cards').addEventListener('click', (e) => {
    const simBtn = e.target.closest('[data-grid-sim]');
    if (simBtn) {
      stepDynamicGridSimulation(simBtn.dataset.gridSim);
    }
  });

  document.getElementById('theme-picker-grid').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-theme-pick]');
    if (pick) {
      applyTheme(pick.dataset.themePick);
      showToast(`已切換介面主題：${THEME_META[pick.dataset.themePick]?.label || pick.dataset.themePick}`, 'ok');
    }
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
          智慧單參數JSON: JSON.stringify(buildSmartOrderParamsPayload()),
          智慧單設定紀錄: buildSmartOrderSummaryText(),
        },
      });
      await loadDashboardSWR(true);
      showToast('已更新該部位的策略與智慧單參數！', 'ok');
    } catch (err) {
      showToast(`更新失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-confirm-buy-holding').addEventListener('click', async () => {
    if (!ensureAccountExistsOrPrompt()) return;
    const broker = document.getElementById('calc-broker').value.trim();
    const market = document.getElementById('calc-market').value;
    const tradeType = document.getElementById('calc-trade-type').value;
    const symbol = document.getElementById('calc-symbol').value.trim().toUpperCase();
    const name = document.getElementById('calc-name').value.trim();
    const price = toNum(document.getElementById('calc-price').value);
    const qty = toNum(document.getElementById('calc-qty').value);

    if (!broker || !symbol || !price || !qty) {
      showToast('請完整填寫帳戶、代號、買進價與數量！', 'warn');
      return;
    }

    const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
    try {
      await apiPost({
        sheet: '1_持股明細',
        operation: 'create',
        fundingMode: 'buy',
        deductCash: true,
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
          方向: isDeriv ? '做多/買方' : '',
          合約乘數: isDeriv ? 50 : '',
          占用保證金: isDeriv ? 0 : '',
          '融資成數%': tradeType === '融資' ? 60 : '',
          '融券成數%': tradeType === '融券' ? 90 : '',
          '融資利率%': tradeType === '融資' ? 6.25 : '',
          採用策略: state.selectedStrategyName,
          智慧單參數JSON: JSON.stringify(buildSmartOrderParamsPayload()),
          智慧單設定紀錄: buildSmartOrderSummaryText(),
        },
      });
      state.checklistChecked = {};
      await loadDashboardSWR(true);
      showToast(`已依策略紀律寫入 ${symbol}！`, 'ok');
    } catch (err) {
      showToast(`寫入失敗：${err.message}`, 'err');
    }
  });

  const strategyFilterSelect = document.getElementById('strategy-filter-select');
  if (strategyFilterSelect) {
    strategyFilterSelect.addEventListener('change', (e) => {
      setStrategyPageFilter(e.target.value);
    });
  }

  // 自訂報酬區間日期輸入監聽
  const dashReturnsCard = document.getElementById('dashboard-returns-card');
  if (dashReturnsCard) {
    dashReturnsCard.addEventListener('change', (e) => {
      if (e.target.id === 'custom-return-start' || e.target.id === 'custom-return-end') {
        const sEl = document.getElementById('custom-return-start');
        const eEl = document.getElementById('custom-return-end');
        let sVal = sEl ? sEl.value : state.customReturn.startDate;
        let eVal = eEl ? eEl.value : state.customReturn.endDate;
        if (sVal && eVal && sVal > eVal) {
          const tmp = sVal; sVal = eVal; eVal = tmp;
        }
        state.customReturn.startDate = sVal;
        state.customReturn.endDate = eVal;
        state.customReturn.preset = 'custom';
        state.customReturn.open = true;
        saveCustomReturnPrefs();
        renderDashboardView();
      }
    });
  }

  // 均線提醒中心與規則表單事件
  const bellBtn = document.getElementById('btn-ma-alerts-bell');
  if (bellBtn) bellBtn.addEventListener('click', openMaAlertsModal);
  const markAllReadBtn = document.getElementById('btn-mark-all-ma-read');
  if (markAllReadBtn) markAllReadBtn.addEventListener('click', markAllMaAlertsRead);
  const goMaRadarBtn = document.getElementById('btn-go-ma-radar');
  if (goMaRadarBtn) {
    goMaRadarBtn.addEventListener('click', () => {
      closeModal('modal-ma-alerts');
      setStrategySubTab('ma');
      switchTab('strategy');
    });
  }
  const btnRefreshMa = document.getElementById('btn-refresh-ma');
  if (btnRefreshMa) btnRefreshMa.addEventListener('click', () => triggerRefreshMovingAverages([]));
  const btnAddMaRule = document.getElementById('btn-add-ma-rule');
  if (btnAddMaRule) btnAddMaRule.addEventListener('click', () => openMaRuleModal(''));
  const maScopeSel = document.getElementById('ma-rule-scope');
  if (maScopeSel) maScopeSel.addEventListener('change', toggleMaRuleFormFields);
  const maCondSel = document.getElementById('ma-rule-condition');
  if (maCondSel) maCondSel.addEventListener('change', toggleMaRuleFormFields);
  const formMaRule = document.getElementById('form-ma-rule');
  if (formMaRule) formMaRule.addEventListener('submit', saveMaRuleFromForm);
  const btnDelMaRuleModal = document.getElementById('btn-delete-ma-rule-modal');
  if (btnDelMaRuleModal) {
    btnDelMaRuleModal.addEventListener('click', () => {
      const id = document.getElementById('ma-rule-id').value;
      if (id) deleteMaRuleById(id);
    });
  }

  const strategyFocusPanel = document.getElementById('strategy-focus-panel');
  if (strategyFocusPanel) {
    strategyFocusPanel.addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-strategy]');
      if (!editBtn) return;
      openStrategyModal(editBtn.dataset.editStrategy, {
        id: editBtn.dataset.strategyId,
        rowIndex: editBtn.dataset.strategyRowIndex,
        index: editBtn.dataset.strategyIndex,
      });
    });
  }

  document.getElementById('strategy-rules-list').addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-strategy]');
    if (editBtn) {
      openStrategyModal(editBtn.dataset.editStrategy, {
        id: editBtn.dataset.strategyId,
        rowIndex: editBtn.dataset.strategyRowIndex,
        index: editBtn.dataset.strategyIndex,
      });
      return;
    }
    const delBtn = e.target.closest('[data-delete-strategy]');
    if (delBtn) {
      deleteStrategyRecord({
        id: delBtn.dataset.strategyId,
        name: delBtn.dataset.deleteStrategy,
        rowIndex: delBtn.dataset.strategyRowIndex,
        index: delBtn.dataset.strategyIndex,
      });
      return;
    }
    const cardHead = e.target.closest('[data-select-strategy-card]');
    if (cardHead) {
      setStrategyPageFilter(cardHead.dataset.selectStrategyCard);
      const section = document.getElementById('strategy-filter-section');
      if (section && typeof section.scrollIntoView === 'function') {
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  });

  // 帳戶 / 策略自由排序 Modal 互動（按鈕上下移 + 桌面拖曳 + 手機觸控拖曳）
  const sortModalEl = document.getElementById('modal-sort-order');
  const sortListEl = document.getElementById('sort-order-list');
  const saveSortBtn = document.getElementById('btn-save-sort-order');
  if (sortModalEl) {
    sortModalEl.addEventListener('click', (e) => {
      const moveBtn = e.target.closest('[data-sort-move]');
      if (!moveBtn || moveBtn.disabled) return;
      const idx = Number(moveBtn.dataset.sortIdx);
      if (!Number.isInteger(idx)) return;
      const dir = moveBtn.dataset.sortMove;
      moveSortOrderItem(idx, dir === 'up' ? idx - 1 : idx + 1);
    });
  }
  if (saveSortBtn) {
    saveSortBtn.addEventListener('click', saveSortOrderModal);
  }
  if (sortListEl) {
    sortListEl.addEventListener('dragstart', (e) => {
      const row = e.target.closest('.sort-order-row');
      if (!row) return;
      const idx = Number(row.dataset.sortIdx);
      if (!Number.isInteger(idx)) return;
      state.sortModal.dragIndex = idx;
      row.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', String(idx)); } catch (_) { /* ignore */ }
      }
    });
    sortListEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      const row = e.target.closest('.sort-order-row');
      if (!row) return;
      const targetIdx = Number(row.dataset.sortIdx);
      if (!Number.isInteger(targetIdx) || targetIdx === state.sortModal.dragIndex) return;
      const rect = row.getBoundingClientRect();
      const insertAfter = e.clientY > rect.top + rect.height / 2;
      sortListEl.querySelectorAll('.sort-order-row').forEach((r) => {
        if (r === row) return;
        r.classList.remove('is-drag-over-top', 'is-drag-over-bottom');
      });
      row.classList.toggle('is-drag-over-top', !insertAfter);
      row.classList.toggle('is-drag-over-bottom', insertAfter);
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    });
    sortListEl.addEventListener('dragleave', (e) => {
      const row = e.target.closest('.sort-order-row');
      if (row) row.classList.remove('is-drag-over-top', 'is-drag-over-bottom');
    });
    sortListEl.addEventListener('drop', (e) => {
      e.preventDefault();
      const row = e.target.closest('.sort-order-row');
      const fromIdx = state.sortModal.dragIndex;
      state.sortModal.dragIndex = -1;
      if (!row || !Number.isInteger(fromIdx) || fromIdx < 0) {
        clearSortDragIndicators();
        return;
      }
      const rawTo = Number(row.dataset.sortIdx);
      const rect = row.getBoundingClientRect();
      const insertAfter = e.clientY > rect.top + rect.height / 2;
      clearSortDragIndicators();
      if (!Number.isInteger(rawTo)) return;
      let toIdx = insertAfter ? rawTo + 1 : rawTo;
      if (fromIdx < toIdx) toIdx--;
      moveSortOrderItem(fromIdx, toIdx);
    });
    sortListEl.addEventListener('dragend', () => {
      state.sortModal.dragIndex = -1;
      clearSortDragIndicators();
    });

    // 手機觸控拖曳（僅從左側 ☰ 把手觸發，不影響清單捲動）
    sortListEl.addEventListener('touchstart', (e) => {
      const handle = e.target.closest('.sort-drag-handle');
      if (!handle) return;
      const row = handle.closest('.sort-order-row');
      if (!row || !e.touches || !e.touches[0]) return;
      const idx = Number(row.dataset.sortIdx);
      if (!Number.isInteger(idx)) return;
      state.sortModal.touchDrag = { fromIdx: idx, toIdx: idx, insertAfter: false };
      row.classList.add('is-dragging');
    }, { passive: true });
    sortListEl.addEventListener('touchmove', (e) => {
      if (!state.sortModal.touchDrag || !e.touches || !e.touches[0]) return;
      e.preventDefault();
      const touch = e.touches[0];
      const elAtPoint = document.elementFromPoint(touch.clientX, touch.clientY);
      const targetRow = elAtPoint && elAtPoint.closest ? elAtPoint.closest('.sort-order-row') : null;
      if (!targetRow || !sortListEl.contains(targetRow)) return;
      const rawTo = Number(targetRow.dataset.sortIdx);
      if (!Number.isInteger(rawTo)) return;
      const rect = targetRow.getBoundingClientRect();
      const insertAfter = touch.clientY > rect.top + rect.height / 2;
      sortListEl.querySelectorAll('.sort-order-row').forEach((r) => {
        if (r === targetRow && rawTo !== state.sortModal.touchDrag.fromIdx) {
          r.classList.toggle('is-drag-over-top', !insertAfter);
          r.classList.toggle('is-drag-over-bottom', insertAfter);
        } else {
          r.classList.remove('is-drag-over-top', 'is-drag-over-bottom');
        }
      });
      state.sortModal.touchDrag.toIdx = rawTo;
      state.sortModal.touchDrag.insertAfter = insertAfter;
    }, { passive: false });
    const finishTouchDrag = () => {
      const td = state.sortModal.touchDrag;
      state.sortModal.touchDrag = null;
      clearSortDragIndicators();
      if (!td) return;
      let toIdx = td.insertAfter ? td.toIdx + 1 : td.toIdx;
      if (td.fromIdx < toIdx) toIdx--;
      if (td.fromIdx !== toIdx) {
        moveSortOrderItem(td.fromIdx, toIdx);
      }
    };
    sortListEl.addEventListener('touchend', finishTouchDrag);
    sortListEl.addEventListener('touchcancel', finishTouchDrag);
  }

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

  const importSectorsBtn = document.getElementById('btn-import-all-sectors');
  if (importSectorsBtn) {
    importSectorsBtn.addEventListener('click', handleImportAllSectors);
  }

  document.getElementById('view-sectors').addEventListener('click', (e) => {
    if (e.target.closest('#btn-retry-sectors')) {
      loadSectorsSWR(true);
      return;
    }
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
      statusEl.textContent = `連線成功！已讀取 ${(json.data.funds || []).length} 個帳戶、${(json.data.holdings || []).length} 筆部位與 ${(json.data.stockLookup || []).length} 檔台股字典`;
      statusEl.classList.add('is-ok');
    } catch (err) {
      statusEl.textContent = `連線失敗：${err.message}（請確認 Web App 部署權限為「所有人」）`;
      statusEl.classList.add('is-err');
    }
  });

  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    const newUrl = document.getElementById('input-gas-url').value.trim();
    const warnVal = toNum(document.getElementById('input-default-warn-ratio').value);
    if (warnVal && warnVal >= 100 && warnVal <= 300) {
      state.defaultWarnRatio = warnVal;
      localStorage.setItem(STORAGE_KEYS.DEFAULT_WARN_RATIO, String(warnVal));
    }

    const geminiKeyEl = document.getElementById('input-gemini-api-key');
    const geminiModelEl = document.getElementById('input-gemini-model');
    const geminiCustomEl = document.getElementById('input-gemini-custom-model');
    if (geminiKeyEl) {
      const kVal = geminiKeyEl.value.replace(/\s+/g, '');
      if (kVal) {
        if (/[^\x20-\x7E]/.test(kVal)) {
          showToast('Gemini API Key 含有無效字元，請重新貼上', 'err');
          return;
        }
        localStorage.setItem(STORAGE_KEYS.GEMINI_API_KEY, kVal);
      } else {
        localStorage.removeItem(STORAGE_KEYS.GEMINI_API_KEY);
      }
    }
    if (geminiModelEl && geminiModelEl.value) {
      const chosenModel = geminiModelEl.value === '__custom__'
        ? ((geminiCustomEl && geminiCustomEl.value) || '').trim()
        : geminiModelEl.value.trim();
      if (chosenModel) {
        localStorage.setItem(STORAGE_KEYS.GEMINI_MODEL, chosenModel);
      }
    }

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
    showToast(newUrl ? '已儲存 Web App URL 並同步試算表' : '已儲存設定（展示模式）', 'ok');
  });

  const geminiModelSelect = document.getElementById('input-gemini-model');
  if (geminiModelSelect) {
    geminiModelSelect.addEventListener('change', (e) => {
      const customInp = document.getElementById('input-gemini-custom-model');
      if (customInp) customInp.classList.toggle('hidden', e.target.value !== '__custom__');
    });
  }

  const testGeminiKeyBtn = document.getElementById('btn-test-gemini-key');
  if (testGeminiKeyBtn) {
    testGeminiKeyBtn.addEventListener('click', testGeminiKeyAndLoadModels);
  }

  const verifyCashActualInp = document.getElementById('verify-cash-actual');
  if (verifyCashActualInp) {
    verifyCashActualInp.addEventListener('input', updateVerifyCashPreview);
  }

  const submitVerifyCash = async (subMode) => {
    const broker = document.getElementById('verify-cash-broker').value.trim();
    const actualCash = toNum(document.getElementById('verify-cash-actual').value);
    if (!broker || actualCash === null) {
      showToast('請填入有效的實際帳戶餘額', 'warn');
      return;
    }
    try {
      await apiPost({
        operation: 'reconcileFund',
        broker,
        mode: 'verifyActualCash',
        actualCash,
        subMode,
      });
      closeModal('modal-verify-cash');
      await loadDashboardSWR(true);
      showToast(
        subMode === 'skip'
          ? `已將「${broker}」轉為略過藍燈（未改寫初始現金）`
          : `已完成「${broker}」實際餘額對齊（已寫入對帳調整紀錄） ✅`,
        'ok'
      );
    } catch (err) {
      showToast(`對帳失敗：${err.message}`, 'err');
    }
  };

  const verifyApplyBtn = document.getElementById('btn-verify-cash-apply');
  if (verifyApplyBtn) verifyApplyBtn.addEventListener('click', () => submitVerifyCash('applyToRealized'));
  const verifySkipBtn = document.getElementById('btn-verify-cash-skip');
  if (verifySkipBtn) verifySkipBtn.addEventListener('click', () => submitVerifyCash('skip'));

  const toggleGeminiKeyBtn = document.getElementById('btn-toggle-gemini-key');
  if (toggleGeminiKeyBtn) {
    toggleGeminiKeyBtn.addEventListener('click', () => {
      const inp = document.getElementById('input-gemini-api-key');
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      toggleGeminiKeyBtn.textContent = show ? '隱藏' : '顯示';
    });
  }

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

  // Modal：部位 CRUD 表單
  document.getElementById('form-holding').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('holding-id').value.trim();
    const rowIndex = document.getElementById('holding-row-index').value.trim();
    const market = document.getElementById('holding-market').value;
    const tradeType = document.getElementById('holding-trade-type').value;
    const isDeriv = tradeType === '期貨' || tradeType === '選擇權';
    const priceRaw = document.getElementById('holding-price').value.trim();
    const shares = toNum(document.getElementById('holding-shares').value) || 0;
    const isSpotPledged = tradeType === '現股' && document.getElementById('holding-is-pledged').checked;
    const pledgedShares = isSpotPledged ? (toNum(document.getElementById('holding-pledged-shares').value) ?? 0) : 0;

    if (isSpotPledged && (pledgedShares < 0 || pledgedShares > shares + 1e-6)) {
      showToast(`質押股數 (${pledgedShares}) 必須介於 0 與持有股數 (${shares}) 之間！`, 'err');
      return;
    }

    const data = {
      券商: document.getElementById('holding-broker').value.trim(),
      市場: market,
      代號: document.getElementById('holding-symbol').value.trim().toUpperCase(),
      名稱: document.getElementById('holding-name').value.trim(),
      股數: shares,
      成本均價: toNum(document.getElementById('holding-cost').value) || 0,
      現價: priceRaw === '' ? '' : toNum(priceRaw),
      交易類型: tradeType,
      方向: isDeriv ? document.getElementById('holding-direction').value : '',
      合約乘數: isDeriv ? (toNum(document.getElementById('holding-multiplier').value) || 1) : '',
      占用保證金: isDeriv ? (toNum(document.getElementById('holding-occupied-margin').value) || 0) : '',
      '融資成數%': tradeType === '融資' ? (toNum(document.getElementById('holding-margin-ratio').value) ?? 60) : '',
      '融券成數%': tradeType === '融券' ? (toNum(document.getElementById('holding-short-ratio').value) ?? 90) : '',
      '融資利率%': tradeType === '融資' ? (toNum(document.getElementById('holding-margin-rate').value) ?? 6.25) : '',
      採用策略: document.getElementById('holding-strategy').value,
      智慧單設定紀錄: document.getElementById('holding-smart-note').value.trim(),
      是否質押: isSpotPledged,
      質押股數: isSpotPledged ? pledgedShares : 0,
    };

    const fundingRadio = !id ? document.querySelector('input[name="holding-funding-mode"]:checked') : null;
    const fundingMode = fundingRadio ? fundingRadio.value : 'buy';
    const brokerCcy = getBrokerCurrency(data.券商);
    const isUS = isUSMarket(market);
    const isTwdSubBroker = brokerCcy === 'TWD' && isUS;
    const feeCurrency = (brokerCcy === 'USD' || isUS) ? 'USD' : 'TWD';
    const rawTradeFx = isTwdSubBroker ? toNum(document.getElementById('holding-fx-rate')?.value) : null;
    const tradeFxRate = isTwdSubBroker ? ((rawTradeFx !== null && rawTradeFx > 0) ? roundTo(rawTradeFx, 4) : getUsdTwdRate()) : undefined;
    const inputBuyFee = Math.max(0, roundByCurrency(toNum(document.getElementById('holding-buy-fee')?.value) || 0, feeCurrency));
    const inputDividendTotal = Math.max(0, roundTo(toNum(document.getElementById('holding-dividend-total')?.value) || 0, 2));
    data.累計除權息金額 = inputDividendTotal;
    if (isTwdSubBroker) {
      data.成交匯率 = tradeFxRate;
    }
    if (id) {
      data.買進手續費 = isTwdSubBroker ? Math.round(inputBuyFee * tradeFxRate) : inputBuyFee;
    }

    try {
      await apiPost({
        sheet: '1_持股明細',
        operation: id ? 'update' : 'create',
        id: id || undefined,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        fundingMode: id ? undefined : fundingMode,
        deductCash: id ? undefined : fundingMode === 'buy',
        buyFee: inputBuyFee,
        dividendTotal: inputDividendTotal,
        feeCurrency,
        tradeFxRate,
        data,
      });
      closeModal('modal-holding');
      await loadDashboardSWR(true);
      const toastMsg = id
        ? '部位已更新'
        : (fundingMode === 'buy' ? '已新增部位並寫入買進交易紀錄（不改期初欄位）' : '已補登期初既有庫存（不扣除帳戶現金）');
      showToast(toastMsg, 'ok');
    } catch (err) {
      showToast(`儲存失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-delete-holding').addEventListener('click', async () => {
    const id = document.getElementById('holding-id').value.trim();
    const rowIndex = document.getElementById('holding-row-index').value.trim();
    if (!id || !confirm('確定要刪除這筆部位紀錄嗎？')) return;
    try {
      await apiPost({
        sheet: '1_持股明細',
        operation: 'delete',
        id,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
      });
      closeModal('modal-holding');
      await loadDashboardSWR(true);
      showToast('已刪除部位紀錄', 'ok');
    } catch (err) {
      showToast(`刪除失敗：${err.message}`, 'err');
    }
  });

  // Modal：全資產帳戶 CRUD 與三選二即時檢核
  [
    'fund-account-type',
    'fund-currency',
    'fund-initial-principal',
    'fund-initial-realized',
    'fund-initial-cash',
    'fund-skip-reconcile',
    'fund-fee-discount',
    'fund-enable-tw-subbroker',
    'fund-us-fee-mode',
    'fund-us-per-share',
    'fund-us-min-fee',
    'fund-us-max-pct',
    'fund-us-percent-rate',
    'fund-us-pct-min-fee',
    'fund-us-pct-max-fee',
    'fund-us-flat-fee',
    'fund-us-sec-enabled',
    'fund-us-sec-rate',
    'fund-us-taf-enabled',
    'fund-us-taf-per-share',
    'fund-us-taf-max',
  ].forEach((elId) => {
    const el = document.getElementById(elId);
    if (el) {
      el.addEventListener('input', updateFundModalReconcileHint);
      el.addEventListener('change', updateFundModalReconcileHint);
    }
  });
  document.getElementById('modal-fund')?.addEventListener('click', (e) => {
    const presetBtn = e.target.closest('[data-us-fee-preset]');
    if (!presetBtn) return;
    applyUsFeePresetToForm(presetBtn.dataset.usFeePreset);
  });

  document.getElementById('btn-apply-inferred-fund').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.inferField && btn.dataset.inferVal !== undefined) {
      document.getElementById(btn.dataset.inferField).value = btn.dataset.inferVal;
      updateFundModalReconcileHint();
    }
  });

  document.getElementById('form-fund').addEventListener('submit', async (e) => {
    e.preventDefault();
    const origBroker = document.getElementById('fund-original-broker').value.trim();
    const rowIndex = document.getElementById('fund-row-index').value.trim();
    const accType = document.getElementById('fund-account-type').value;
    const isLiability = accType === '貸款/負債';

    const pRaw = document.getElementById('fund-initial-principal').value.trim();
    const rRaw = document.getElementById('fund-initial-realized').value.trim();
    const cRaw = document.getElementById('fund-initial-cash').value.trim();
    const skip = document.getElementById('fund-skip-reconcile').checked;
    const loanAmt = toNum(document.getElementById('fund-loan-amount').value) || 0;

    if (!isLiability) {
      const filledCount = [toNum(pRaw), toNum(rRaw), toNum(cRaw)].filter((v) => v !== null).length;
      if (!skip && filledCount < 2) {
        showToast('請至少填寫 2 個初始金額欄位，或勾選「暫時略過」', 'err');
        return;
      }
    }

    const initPrincipalVal = isLiability ? loanAmt : (toNum(pRaw) !== null ? toNum(pRaw) : '');
    const initRealizedVal = isLiability ? 0 : (toNum(rRaw) !== null ? toNum(rRaw) : '');
    const initCashVal = isLiability ? '' : (toNum(cRaw) !== null ? toNum(cRaw) : '');
    const warnRatio = toNum(document.getElementById('fund-warn-ratio').value) || state.defaultWarnRatio || 150;

    const isInvestAccount = accType === '證券戶' || accType === '期貨保證金戶';
    const currency = normalizeCurrency(document.getElementById('fund-currency')?.value || 'TWD');
    const discRaw = toNum(document.getElementById('fund-fee-discount')?.value);
    const boardMinRaw = toNum(document.getElementById('fund-board-min-fee')?.value);
    const oddMinRaw = toNum(document.getElementById('fund-odd-min-fee')?.value);
    const futFeeRaw = toNum(document.getElementById('fund-fut-opt-fee')?.value);
    const usCfg = readUsFeeFormValues();
    const enableTwSubBroker = currency === 'TWD' && Boolean(document.getElementById('fund-enable-tw-subbroker')?.checked);

    const data = {
      券商: document.getElementById('fund-broker').value.trim(),
      帳戶類型: accType,
      幣別: currency,
      美股單筆手續費: usCfg.mode === 'flat' ? Math.max(0, roundTo(usCfg.params.flatFee || 0, 2)) : 0,
      美股費率模式: usCfg.mode,
      美股費率參數: JSON.stringify(usCfg.params),
      啟用台幣複委託: enableTwSubBroker,
      初始本金: initPrincipalVal,
      初始已實現累積金額: initRealizedVal,
      初始帳戶剩餘現金: initCashVal,
      略過狀態: !isLiability && skip,
      已略過差異金額: !isLiability && skip ? '' : '',
      總本金含貸款: initPrincipalVal === '' ? 0 : initPrincipalVal,
      累計已實現損益: initRealizedVal === '' ? 0 : initRealizedVal,
      貸款金額: loanAmt,
      '貸款利率%': toNum(document.getElementById('fund-loan-rate').value) || 0,
      '維持率警示水位%': warnRatio,
      備註: document.getElementById('fund-note').value.trim(),
    };
    if (isInvestAccount) {
      data['手續費折數(折)'] = (discRaw !== null && discRaw >= 0 && discRaw <= 10) ? discRaw : 6;
      data.整股最低手續費 = (boardMinRaw !== null && boardMinRaw >= 0) ? Math.floor(boardMinRaw) : 20;
      data.零股最低手續費 = (oddMinRaw !== null && oddMinRaw >= 0) ? Math.floor(oddMinRaw) : 1;
      data.期權每口手續費 = (futFeeRaw !== null && futFeeRaw >= 0) ? Math.floor(futFeeRaw) : 0;
    }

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
      showToast(origBroker ? '帳戶已更新' : '已新增資金帳戶', 'ok');
    } catch (err) {
      showToast(`儲存失敗：${err.message}`, 'err');
    }
  });

  // Modal：質押借款多筆管理
  document.getElementById('modal-pledge').addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-edit-pledge]');
    if (editBtn) {
      loadPledgeLoanIntoForm(editBtn.dataset.editPledge);
      return;
    }
    const delBtn = e.target.closest('[data-delete-pledge]');
    if (delBtn) {
      const pid = delBtn.dataset.deletePledge;
      if (!confirm('確定要刪除這筆質押借款紀錄嗎？')) return;
      try {
        await apiPost({ operation: 'deletePledge', id: pid });
        await loadDashboardSWR(true);
        loadPledgeLoanIntoForm('');
        renderPledgeModalContent();
        showToast('已刪除該筆質押借款', 'ok');
      } catch (err) {
        showToast(`刪除失敗：${err.message}`, 'err');
      }
    }
  });

  document.getElementById('modal-pledge').addEventListener('change', (e) => {
    if (e.target.matches('[data-pledge-check]')) {
      const hid = e.target.dataset.pledgeCheck;
      const shInput = document.querySelector(`#pledge-collateral-picker [data-pledge-shares="${CSS.escape(hid)}"]`);
      if (shInput) shInput.disabled = !e.target.checked;
      updatePledgeLivePreview();
    }
  });

  document.getElementById('modal-pledge').addEventListener('input', (e) => {
    if (
      e.target.matches('[data-pledge-shares]') ||
      e.target.id === 'pledge-loan-amount' ||
      e.target.id === 'pledge-loan-rate'
    ) {
      updatePledgeLivePreview();
    }
  });

  document.getElementById('btn-pledge-cancel-edit').addEventListener('click', () => {
    loadPledgeLoanIntoForm('');
  });

  document.getElementById('form-pledge-loan').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('pledge-id').value.trim();
    const rowIndex = document.getElementById('pledge-row-index').value.trim();
    const broker = document.getElementById('pledge-broker').value.trim();
    const loanAmt = toNum(document.getElementById('pledge-loan-amount').value) || 0;
    const rate = toNum(document.getElementById('pledge-loan-rate').value) || 0;
    const loanDate = document.getElementById('pledge-loan-date').value || formatDateToday();
    const note = document.getElementById('pledge-note').value.trim();
    const intoCash = document.getElementById('pledge-into-cash').checked;

    const collaterals = [];
    let validErr = '';
    document.querySelectorAll('#pledge-collateral-picker [data-pledge-check]:checked').forEach((chk) => {
      const hid = chk.dataset.pledgeCheck;
      const shInput = document.querySelector(`#pledge-collateral-picker [data-pledge-shares="${CSS.escape(hid)}"]`);
      const maxCap = toNum(shInput && shInput.max) || 0;
      const sh = Math.abs(toNum(shInput && shInput.value) || 0);
      if (sh <= 0) {
        validErr = `${chk.dataset.pledgeCode} 的質押股數必須大於 0`;
      } else if (sh > maxCap + 1e-6) {
        validErr = `${chk.dataset.pledgeCode} 撥入 ${sh} 股超過可用質押餘額 ${maxCap} 股`;
      } else {
        collaterals.push({
          holdingId: hid,
          code: chk.dataset.pledgeCode || '',
          name: chk.dataset.pledgeName || '',
          shares: sh,
        });
      }
    });

    if (validErr) {
      showToast(validErr, 'err');
      return;
    }
    if (collaterals.length === 0) {
      showToast('請至少勾選一檔擔保品現股並輸入撥入股數', 'warn');
      return;
    }

    try {
      await apiPost({
        operation: 'savePledge',
        id: id || undefined,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        data: {
          券商: broker,
          質押借款金額: loanAmt,
          '質押利率%': rate,
          擔保品明細JSON: JSON.stringify(collaterals),
          資金入交割戶: intoCash,
          借款日期: loanDate,
          備註: note,
        },
      });
      await loadDashboardSWR(true);
      loadPledgeLoanIntoForm('');
      renderPledgeModalContent();
      showToast(id ? '已更新質押借款明細' : '已新增質押借款紀錄', 'ok');
    } catch (err) {
      showToast(`儲存失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-delete-fund').addEventListener('click', async () => {
    const origBroker = document.getElementById('fund-original-broker').value.trim();
    const rowIndex = document.getElementById('fund-row-index').value.trim();
    if (!origBroker || !confirm(`確定要刪除「${origBroker}」帳戶紀錄嗎？`)) return;
    try {
      await apiPost({
        sheet: '2_資金與槓桿',
        operation: 'delete',
        id: origBroker,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
      });
      closeModal('modal-fund');
      await loadDashboardSWR(true);
      showToast('已刪除帳戶', 'ok');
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
      策略名稱: String(document.getElementById('strategy-name').value ?? '').trim(),
      策略類型: sType,
      初始基數設定: '',
      '網格間距%': sType === 'grid' ? (toNum(document.getElementById('strategy-grid-pct').value) ?? '') : '',
      每階買賣張數: '',
      '防守停損%': sType === 'swing' ? (toNum(document.getElementById('strategy-stoploss-pct').value) ?? '') : '',
      '保本啟動獲利%': sType === 'swing' ? (toNum(document.getElementById('strategy-breakeven-pct').value) ?? '') : '',
      階梯移動停利JSON: sType === 'swing' ? JSON.stringify(tiers) : '',
      買進前檢查項目JSON: JSON.stringify(checklistLines),
      備註: String(document.getElementById('strategy-note').value ?? '').trim(),
    };
    const isUpdate = origName !== '' || rowIndex !== '';

    try {
      await apiPost({
        sheet: '4_策略與智慧單規則',
        operation: isUpdate ? 'update' : 'create',
        id: origName !== '' ? origName : undefined,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        data,
      });
      state.selectedStrategyName = data.策略名稱;
      closeModal('modal-strategy');
      await loadDashboardSWR(true);
      showToast(isUpdate ? '策略規則已更新' : '已新增策略規則', 'ok');
    } catch (err) {
      showToast(`儲存失敗：${err.message}`, 'err');
    }
  });

  document.getElementById('btn-delete-strategy').addEventListener('click', async () => {
    const origName = String(document.getElementById('strategy-original-name').value ?? '').trim();
    const rowIndex = String(document.getElementById('strategy-row-index').value ?? '').trim();
    await deleteStrategyRecord({ name: origName, rowIndex });
  });

  // Modal 12：補登 / 編輯歷史資產快照
  document.getElementById('form-nav-snapshot').addEventListener('submit', async (e) => {
    e.preventDefault();
    const origDate = document.getElementById('nav-snap-orig-date').value.trim();
    const rowIndex = document.getElementById('nav-snap-row-index').value.trim();
    const targetDate = document.getElementById('nav-snap-date').value;
    const totalNavVal = toNum(document.getElementById('nav-snap-combined').value);
    const investNavRaw = document.getElementById('nav-snap-invest').value;
    if (!targetDate || totalNavVal === null) {
      showToast('請填寫日期與全資產淨值！', 'warn');
      return;
    }

    const data = {
      日期: targetDate,
      origDate: origDate || undefined,
      合併總淨值TWD: totalNavVal,
      全資產淨值TWD: totalNavVal,
      投資部位淨值TWD: investNavRaw === '' ? '' : toNum(investNavRaw),
      台股淨值TWD: document.getElementById('nav-snap-tw').value === '' ? '' : toNum(document.getElementById('nav-snap-tw').value),
      美股淨值TWD: document.getElementById('nav-snap-us-twd').value === '' ? '' : toNum(document.getElementById('nav-snap-us-twd').value),
      美股淨值USD: document.getElementById('nav-snap-us-usd').value === '' ? '' : toNum(document.getElementById('nav-snap-us-usd').value),
      總投入本金: document.getElementById('nav-snap-principal').value === '' ? '' : toNum(document.getElementById('nav-snap-principal').value),
      總持股曝險市值: document.getElementById('nav-snap-exposure').value === '' ? '' : toNum(document.getElementById('nav-snap-exposure').value),
      槓桿倍數: document.getElementById('nav-snap-leverage').value === '' ? '' : toNum(document.getElementById('nav-snap-leverage').value),
      預估月利息: document.getElementById('nav-snap-interest').value === '' ? '' : toNum(document.getElementById('nav-snap-interest').value),
    };

    try {
      await apiPost({
        operation: 'saveNavSnapshot',
        id: origDate || targetDate,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
        data,
      });
      state.navSelectedDate = targetDate;
      state.navLookupRequestedDate = '';
      closeModal('modal-nav-snapshot');
      await loadDashboardSWR(true);
      showToast(`已儲存 ${targetDate} 歷史資產快照`, 'ok');
    } catch (err) {
      if (String(err.message).includes('不支援')) {
        showToast('後端 GAS 尚未更新，請更新 Code.gs 並重新部署，或直接於試算表「3_每日淨值紀錄」編輯', 'warn');
      } else {
        showToast(`儲存失敗：${err.message}`, 'err');
      }
    }
  });

  document.getElementById('btn-delete-nav-snapshot').addEventListener('click', async () => {
    const origDate = document.getElementById('nav-snap-orig-date').value.trim();
    const rowIndex = document.getElementById('nav-snap-row-index').value.trim();
    if (!origDate || !confirm(`確定要刪除 ${origDate} 的歷史快照嗎？`)) return;
    try {
      await apiPost({
        operation: 'deleteNavSnapshot',
        id: origDate,
        rowIndex: rowIndex ? Number(rowIndex) : undefined,
      });
      state.navSelectedDate = '';
      state.navLookupRequestedDate = '';
      closeModal('modal-nav-snapshot');
      await loadDashboardSWR(true);
      showToast(`已刪除 ${origDate} 歷史快照`, 'ok');
    } catch (err) {
      if (String(err.message).includes('不支援')) {
        showToast('後端 GAS 尚未更新，請更新 Code.gs 並重新部署後再刪除', 'warn');
      } else {
        showToast(`刪除失敗：${err.message}`, 'err');
      }
    }
  });
}

// ============================ 📷 券商截圖 AI 自動辨識匯入 ============================

function buildBrokerScreenshotPrompt() {
  const today = formatDateToday();
  return [
    '你是台灣股市與美國券商（Firstrade、Charles Schwab、Interactive Brokers / IBKR、Webull 等）App 截圖結構化解析助手。請仔細辨識圖片中的所有交易或庫存明細，並嚴格只回傳純 JSON（不要加上 ```json 或任何 Markdown 標記、不要多餘解釋文字）。',
    '',
    '回傳格式可為純 JSON 陣列 [{...}]，或物件 {"detectedBroker":"偵測到的券商名稱","items":[{...}]}。',
    '每筆物件必須包含以下欄位：',
    '- "actionType": 字串，只能是 "buy" | "sell" | "initial_inventory" 其一。判斷規則：',
    '  1. 若畫面顯示買進成交回報（如「買進/買入成交、Bought / Buy / Filled Buy」）填 "buy"。',
    '  2. 若畫面顯示賣出成交回報（如「賣出/平倉成交、Sold / Sell / Filled Sell、交易稅」）填 "sell"。',
    '  3. 若畫面屬於整頁庫存總覽（出現「庫存市值、未實現損益、成本均價、Positions / Market Value / Unrealized Gain / Avg Cost」，而非單日成交回報）一律填 "initial_inventory"。',
    '- "code": 標的代號純字串，台股務必保留前導零（如 "0050"、"2330"）；美股填英文代號（如 "VOO"、"NVDA"、"AAPL"、"BRK.B"）。',
    '- "name": 標的簡稱（例如 "元大台灣50"、"Vanguard S&P 500 ETF"）。',
    '- "market": "TW" 或 "US"。',
    '- "currency": "TWD" 或 "USD"（美股券商填 "USD"，台股券商填 "TWD"）。',
    '- "tradeType": 只能是 "現股" | "融資" | "融券" | "權證" | "期貨" | "選擇權"（無法判斷預設 "現股"）。',
    '- "shares": 純數字總股數。若台股畫面顯示張數（例如 "2張"），務必換算為總股數（2000）；零股或美股小數股（如 1.2534）直接填浮點數。',
    '- "price": 純數字單價。買入/賣出填「成交均價/Avg Fill Price」；庫存總覽畫面則填入「成本均價/Avg Cost」（勿填現價）。',
    '- "fee": 純數字「手續費/Commission」金額（美股保留小數點 2 位）；若畫面未顯示請填 null（勿把交易稅加進來）。',
    '- "tax": 純數字「交易稅/證交稅/期交稅」或美股賣出監管規費（SEC/TAF）金額；"buy" / "initial_inventory" 請填 0；賣出畫面未顯示稅費或規費請填 null（系統會依目標帳戶模板自動補算）。',
    '- "taxRate": （選填）純數字交易稅率%（台股一般股 0.3、ETF 0.1、當沖 0.15、債券ETF 0；美股 0）；無法判斷請填 null。',
    `- "tradeDate": 成交日期 "YYYY-MM-DD"；若畫面未顯示年份或日期則預設 "${today}"。`,
    '- "detectedBroker": （選填）若截圖標題或水印出現券商名稱（如元大、永豐、凱基、富邦、國泰、Firstrade、Schwab、IBKR、Webull 等）請填入，否則留空字串。',
  ].join('\n');
}

function normalizeAiTradeActionType(rawAction) {
  const s = String(rawAction || '').trim().toLowerCase();
  if (s === 'sell' || s.includes('賣') || s.includes('平倉') || s.includes('回補')) return 'sell';
  if (
    s === 'initial_inventory' ||
    s === 'initial' ||
    s === 'inventory' ||
    s.includes('庫存') ||
    s.includes('期初')
  ) {
    return 'initial_inventory';
  }
  return 'buy';
}

function normalizeAiSharesValue(rawShares) {
  if (typeof rawShares === 'number') {
    return Number.isFinite(rawShares) ? Math.abs(rawShares) : 0;
  }
  const str = String(rawShares || '').replace(/,/g, '').trim();
  if (!str) return 0;
  const zhangMatch = str.match(/(-?\d+(?:\.\d+)?)\s*張/);
  if (zhangMatch) {
    return Math.abs(Number(zhangMatch[1]) * 1000);
  }
  const numMatch = str.match(/-?\d+(?:\.\d+)?/);
  return numMatch ? Math.abs(Number(numMatch[0])) : 0;
}

function normalizeAiNumericValue(rawVal, fallback = 0) {
  if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : fallback;
  const cleaned = String(rawVal ?? '').replace(/[,$NTnt\s元]/g, '').trim();
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function lookupStockNameFromCode(code, market) {
  if (isUSMarket(market)) return '';
  const sym = String(code || '').trim().toUpperCase();
  const list = (state.dashboard && state.dashboard.stockLookup) || [];
  const hit = list.find((s) => String(s.code || '').trim().toUpperCase() === sym);
  return hit ? String(hit.name || '').trim() : '';
}

function parseAiTradeJsonResponse(rawText) {
  let parsed = rawText;
  if (typeof rawText === 'string') {
    let cleaned = rawText.trim();
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    if (!cleaned.startsWith('[') && !cleaned.startsWith('{')) {
      const firstArr = cleaned.indexOf('[');
      const lastArr = cleaned.lastIndexOf(']');
      const firstObj = cleaned.indexOf('{');
      const lastObj = cleaned.lastIndexOf('}');
      if (firstArr !== -1 && lastArr > firstArr && (firstObj === -1 || firstArr < firstObj)) {
        cleaned = cleaned.slice(firstArr, lastArr + 1);
      } else if (firstObj !== -1 && lastObj > firstObj) {
        cleaned = cleaned.slice(firstObj, lastObj + 1);
      }
    }
    parsed = JSON.parse(cleaned);
  }

  let detectedBroker = '';
  let rawItems = [];
  if (Array.isArray(parsed)) {
    rawItems = parsed;
  } else if (parsed && typeof parsed === 'object') {
    detectedBroker = String(parsed.detectedBroker || parsed.broker || parsed.account || '').trim();
    if (Array.isArray(parsed.items)) rawItems = parsed.items;
    else if (Array.isArray(parsed.trades)) rawItems = parsed.trades;
    else if (Array.isArray(parsed.data)) rawItems = parsed.data;
    else if (parsed.code || parsed.symbol) rawItems = [parsed];
  }

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('JSON 內沒有找到任何可匯入的交易或庫存明細');
  }

  const validTradeTypes = ['現股', '融資', '融券', '權證', '期貨', '選擇權'];
  const defaultStrat = (state.dashboard && state.dashboard.strategies && state.dashboard.strategies[0] && state.dashboard.strategies[0].策略名稱) || '';

  const items = rawItems.map((row) => {
    const item = row && typeof row === 'object' ? row : {};
    if (!detectedBroker) {
      detectedBroker = String(item.detectedBroker || item.broker || item.account || '').trim();
    }
    const rawCode = String(item.code ?? item.symbol ?? '').trim().toUpperCase();
    const inferredMarket = item.market
      ? (isUSMarket(item.market) ? 'US' : 'TW')
      : (item.currency && normalizeCurrency(item.currency) === 'USD'
          ? 'US'
          : (/^[A-Z][A-Z0-9.-]*$/.test(rawCode) ? 'US' : 'TW'));
    const isUsItem = inferredMarket === 'US';
    const itemCurrency = isUsItem ? 'USD' : normalizeCurrency(item.currency || 'TWD');
    const code = rawCode;
    const rawType = String(item.tradeType || '現股').trim();
    const tradeType = validTradeTypes.includes(rawType) ? rawType : '現股';
    const rawName = String(item.name || '').trim();
    const name = rawName || lookupStockNameFromCode(code, inferredMarket) || code;
    const shares = normalizeAiSharesValue(item.shares);
    const price = Math.max(0, normalizeAiNumericValue(item.price, 0));
    const actionType = normalizeAiTradeActionType(item.actionType || item.action);
    const hasFeeProp = item.fee !== undefined && item.fee !== null && String(item.fee).trim() !== '';
    const hasTaxProp = item.tax !== undefined && item.tax !== null && String(item.tax).trim() !== '';
    const hasTaxRateProp = item.taxRate !== undefined && item.taxRate !== null && String(item.taxRate).trim() !== '';
    const hasLegacyCombined = item.feeAndTax !== undefined && item.feeAndTax !== null && String(item.feeAndTax).trim() !== '';

    const parsedFee = hasFeeProp
      ? Math.max(0, roundByCurrency(normalizeAiNumericValue(item.fee, 0), itemCurrency))
      : (hasLegacyCombined ? Math.max(0, roundByCurrency(normalizeAiNumericValue(item.feeAndTax, 0), itemCurrency)) : null);
    const parsedTax = (actionType === 'sell' && !isUsItem)
      ? (hasTaxProp ? Math.max(0, Math.round(normalizeAiNumericValue(item.tax, 0))) : (hasLegacyCombined && !hasFeeProp ? 0 : null))
      : 0;
    const parsedTaxRate = (actionType === 'sell' && !isUsItem)
      ? (hasTaxRateProp ? Math.max(0, normalizeAiNumericValue(item.taxRate, 0)) : getDefaultTaxRate(code, tradeType, inferredMarket))
      : 0;
    const rawDate = String(item.tradeDate || item.date || '').trim().replace(/\//g, '-').slice(0, 10);
    const tradeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : formatDateToday();
    const strategy = String(item.strategy || '').trim() || defaultStrat;

    return {
      actionType,
      market: inferredMarket,
      currency: itemCurrency,
      code,
      name,
      tradeType,
      shares,
      price,
      fee: parsedFee !== null ? parsedFee : 0,
      tax: parsedTax !== null ? parsedTax : 0,
      taxRate: parsedTaxRate,
      feeAndTax: roundByCurrency((parsedFee !== null ? parsedFee : 0) + (parsedTax !== null ? parsedTax : 0), itemCurrency),
      _feeDetected: parsedFee !== null,
      _taxDetected: actionType !== 'sell' || isUsItem || parsedTax !== null,
      _manualFee: false,
      _manualTax: false,
      _manualTaxRate: hasTaxRateProp,
      tradeDate,
      strategy,
    };
  });

  return { detectedBroker, items };
}

function matchBrokerAccountFromHint(hint, accounts) {
  const list = Array.isArray(accounts) ? accounts : [];
  const rawHint = String(hint || '').trim();
  const rows = (state.screenshotImport && state.screenshotImport.rows) || [];
  const allUsRows = rows.length > 0 && rows.every((r) => isUSMarket(r.market));

  if (!rawHint || list.length === 0) {
    if (allUsRows) {
      const usdAcc = list.find((a) => getBrokerCurrency(a) === 'USD');
      if (usdAcc) return usdAcc;
    }
    return list[0] || '';
  }

  const lowerHint = rawHint.toLowerCase();
  const exact = list.find((a) => a.toLowerCase() === lowerHint || lowerHint.includes(a.toLowerCase()) || a.toLowerCase().includes(lowerHint));
  if (exact) return exact;

  const brandKeywords = [
    '元大', '永豐', '凱基', '富邦', '國泰', '中信', '中國信託', '群益', '玉山',
    '台新', '華南', '合庫', '第一', '兆豐', '新光', '口袋', '國票', '統一',
    '康和', '元富', '日盛', '聯邦', 'firstrade', '第一證券', 'schwab', 'charles schwab',
    '嘉信', 'td ameritrade', 'ibkr', 'interactive brokers', 'ib', '盈透', 'webull', '微牛',
  ];
  for (let i = 0; i < brandKeywords.length; i++) {
    const kw = brandKeywords[i];
    if (lowerHint.includes(kw)) {
      const hit = list.find((a) => a.toLowerCase().includes(kw));
      if (hit) return hit;
    }
  }
  if (allUsRows) {
    const usdAcc = list.find((a) => getBrokerCurrency(a) === 'USD');
    if (usdAcc) return usdAcc;
  }
  return list[0] || '';
}

function compressImageToJpegBase64(file, maxWidth = 1200, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      try {
        const origW = img.naturalWidth || img.width || maxWidth;
        const origH = img.naturalHeight || img.height || maxWidth;
        const scale = origW > maxWidth ? maxWidth / origW : 1;
        const targetW = Math.max(1, Math.round(origW * scale));
        const targetH = Math.max(1, Math.round(origH * scale));
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
        const sizeKb = Math.max(1, Math.round((base64.length * 3) / 4 / 1024));
        resolve({ mimeType: 'image/jpeg', data: base64, sizeKb, width: targetW, height: targetH });
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
        canvas.width = 0;
        canvas.height = 0;
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`無法讀取圖片「${file.name}」`));
    };
    img.src = objectUrl;
  });
}

function diagnoseGeminiFetchError(err, model) {
  const onlineState = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
  const host = 'generativelanguage.googleapis.com';
  if (err && err.name === 'AbortError') {
    return new Error(`請求逾時 (45s)｜網路狀態：${onlineState}｜模型：${model}｜網域：${host}（請檢查行動網路穩定度或切換模型再試）`);
  }
  const rawMsg = (err && err.message) || String(err || 'Failed to fetch');
  if (err instanceof TypeError || /failed to fetch|load failed|networkerror/i.test(rawMsg)) {
    return new Error(
      `${rawMsg}｜網路狀態：${onlineState}｜模型：${model}｜請求網域：${host} — 可能受瀏覽器快取、擋廣告/DNS/VPN 或舊版 Service Worker 阻擋（請於設定測試 Key 或改用「免 API 模式」）`
    );
  }
  return err instanceof Error ? err : new Error(rawMsg);
}

async function fetchGeminiAvailableModels(rawApiKey) {
  const cleanKey = cleanAndValidateGeminiApiKey(rawApiKey);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 20000) : null;

  let resp;
  try {
    resp = await fetch(endpoint, {
      method: 'GET',
      signal: controller ? controller.signal : undefined,
    });
  } catch (err) {
    throw diagnoseGeminiFetchError(err, 'models.list');
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  const rawBody = await resp.text();
  let json = null;
  try {
    json = JSON.parse(rawBody);
  } catch (_) {
    json = null;
  }

  if (!resp.ok) {
    const apiMsg = (json && json.error && json.error.message) || rawBody.slice(0, 140) || `HTTP ${resp.status}`;
    throw new Error(`HTTP ${resp.status}：${apiMsg}`);
  }

  const models = Array.isArray(json && json.models) ? json.models : [];
  return models
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, '').trim())
    .filter(Boolean);
}

async function testGeminiKeyAndLoadModels() {
  const keyInput = document.getElementById('input-gemini-api-key');
  const statusEl = document.getElementById('gemini-key-test-status');
  const testBtn = document.getElementById('btn-test-gemini-key');
  if (!keyInput || !statusEl) return;

  statusEl.classList.remove('hidden', 'is-ok', 'is-err', 'is-warn');
  statusEl.textContent = '正在連線 Gemini API 並讀取可用模型清單...';
  if (testBtn) testBtn.disabled = true;

  try {
    const cleanKey = cleanAndValidateGeminiApiKey(keyInput.value);
    keyInput.value = cleanKey;
    localStorage.setItem(STORAGE_KEYS.GEMINI_API_KEY, cleanKey);

    const availableModels = await fetchGeminiAvailableModels(cleanKey);
    if (availableModels.length === 0) {
      throw new Error('連線成功但此 Key 查無支援 generateContent 的模型');
    }

    localStorage.setItem(STORAGE_KEYS.GEMINI_LOADED_MODELS, JSON.stringify(availableModels));
    const currentModel = getGeminiModel();
    const preferred = availableModels.includes(currentModel)
      ? currentModel
      : (availableModels.find((m) => m.includes('flash')) || availableModels[0]);
    localStorage.setItem(STORAGE_KEYS.GEMINI_MODEL, preferred);
    populateGeminiModelSelect(preferred, availableModels);

    statusEl.textContent = `✅ Key 驗證成功！已載入 ${availableModels.length} 個可用模型（目前選用：${preferred}）`;
    statusEl.classList.add('is-ok');
  } catch (err) {
    statusEl.textContent = `❌ 測試失敗：${err.message}`;
    statusEl.classList.add('is-err');
  } finally {
    if (testBtn) testBtn.disabled = false;
  }
}

async function callGeminiVisionForScreenshots(files, rawApiKey, model, onProgress = null) {
  const cleanKey = cleanAndValidateGeminiApiKey(rawApiKey);
  if (!files || files.length === 0) throw new Error('請先選擇至少一張券商截圖');

  let encodedParts = [];
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 45000) : null;

  try {
    encodedParts = await Promise.all(files.map((f) => compressImageToJpegBase64(f, 1200, 0.82)));
    const totalKb = encodedParts.reduce((s, p) => s + (p.sizeKb || 0), 0);
    const sizeDetail = encodedParts.map((p, idx) => `#${idx + 1} ${p.sizeKb}KB (${p.width}×${p.height})`).join('、');
    if (typeof onProgress === 'function') {
      onProgress(`圖片壓縮完成（共 ${encodedParts.length} 張，合計 ${totalKb} KB：${sizeDetail}），正送出至 ${model}...`);
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
    const parts = [{ text: buildBrokerScreenshotPrompt() }];
    encodedParts.forEach((imgPart) => {
      parts.push({
        inline_data: {
          mime_type: imgPart.mimeType,
          data: imgPart.data,
        },
      });
    });

    let resp;
    try {
      resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });
    } catch (fetchErr) {
      throw diagnoseGeminiFetchError(fetchErr, model);
    }

    const rawBody = await resp.text();
    let json = null;
    try {
      json = JSON.parse(rawBody);
    } catch (_) {
      json = null;
    }

    if (!resp.ok) {
      const apiMsg = (json && json.error && json.error.message) || rawBody.slice(0, 140) || `HTTP ${resp.status}`;
      throw new Error(`HTTP ${resp.status}：${apiMsg}`);
    }

    const candidateText = json
      && json.candidates
      && json.candidates[0]
      && json.candidates[0].content
      && Array.isArray(json.candidates[0].content.parts)
      ? json.candidates[0].content.parts.map((p) => p.text || '').join('\n')
      : '';

    if (!candidateText.trim()) {
      throw new Error('Gemini 未回傳有效辨識內容，請改用更清晰的截圖或切換不同模型');
    }
    const parsed = parseAiTradeJsonResponse(candidateText);
    parsed.compressedTotalKb = totalKb;
    return parsed;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    // 辨識完成後立即釋放壓縮後 Base64 記憶體，絕不保留任何圖片內容
    encodedParts.forEach((p) => { p.data = ''; });
    encodedParts = [];
  }
}

function setScreenshotStatusBanner(text = '', type = '') {
  const banner = document.getElementById('screenshot-status-banner');
  if (!banner) return;
  if (!text) {
    banner.classList.add('hidden');
    banner.textContent = '';
    banner.className = 'status-banner hidden';
    return;
  }
  banner.textContent = text;
  banner.className = `status-banner ${type === 'err' ? 'is-err' : type === 'warn' ? 'is-warn' : 'is-ok'}`;
  banner.classList.remove('hidden');
}

function getInvestmentAccountsForImport() {
  const allAccounts = getUserAccountsList();
  const investOnly = sortAccounts(state.dashboard.funds || [])
    .filter((f) => {
      const name = String(f.券商 || '').trim();
      const accType = String(f.帳戶類型 || '證券戶').trim();
      return name && accType !== '銀行活存/外幣' && accType !== '貸款/負債';
    })
    .map((f) => String(f.券商 || '').trim());
  const deduped = Array.from(new Set(investOnly));
  return deduped.length > 0 ? sortAccounts(deduped) : allAccounts;
}

function populateScreenshotTargetBrokerSelect(preferredHint = '') {
  const select = document.getElementById('screenshot-target-broker');
  const hintBadge = document.getElementById('screenshot-broker-hint');
  if (!select) return;
  const accounts = getInvestmentAccountsForImport();
  select.innerHTML = accounts
    .map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`)
    .join('');

  if (preferredHint) {
    const matched = matchBrokerAccountFromHint(preferredHint, accounts);
    if (matched) select.value = matched;
    if (hintBadge) {
      hintBadge.textContent = `偵測券商：${preferredHint}`;
      hintBadge.classList.remove('hidden');
    }
  } else if (hintBadge) {
    hintBadge.classList.add('hidden');
  }
}

function switchScreenshotImportMode(mode) {
  const nextMode = mode === 'manual' ? 'manual' : 'ai';
  state.screenshotImport.mode = nextMode;
  const btnAi = document.getElementById('btn-import-mode-ai');
  const btnManual = document.getElementById('btn-import-mode-manual');
  const aiPanel = document.getElementById('screenshot-ai-panel');
  const manualPanel = document.getElementById('screenshot-manual-panel');

  if (btnAi) btnAi.classList.toggle('active', nextMode === 'ai');
  if (btnManual) btnManual.classList.toggle('active', nextMode === 'manual');
  if (aiPanel) aiPanel.classList.toggle('hidden', nextMode !== 'ai');
  if (manualPanel) manualPanel.classList.toggle('hidden', nextMode !== 'manual');
}

function renderScreenshotApiKeyNotice() {
  const notice = document.getElementById('screenshot-apikey-notice');
  if (!notice) return;
  const hasKey = Boolean(getGeminiApiKey());
  if (hasKey) {
    notice.classList.add('hidden');
    notice.innerHTML = '';
    return;
  }
  notice.classList.remove('hidden');
  notice.innerHTML = `
    尚未設定 Gemini API Key，無法直接呼叫 AI 辨識。您可以
    <button type="button" class="btn btn-secondary btn-sm" id="btn-notice-open-settings" style="margin:0 4px;">前往設定 API Key</button>
    或使用
    <button type="button" class="btn btn-secondary btn-sm" id="btn-notice-switch-manual" style="margin-left:4px;">免 API 複製提示詞貼回 JSON</button>
  `;
}

function renderScreenshotFilesList() {
  const files = state.screenshotImport.files || [];
  const listEl = document.getElementById('screenshot-files-list');
  const runBtn = document.getElementById('btn-run-gemini-ocr');
  const clearBtn = document.getElementById('btn-clear-screenshot-files');

  if (listEl) {
    if (files.length === 0) {
      listEl.classList.add('hidden');
      listEl.innerHTML = '';
    } else {
      listEl.classList.remove('hidden');
      listEl.innerHTML = files
        .map((f, idx) => `
          <span class="screenshot-file-chip">
            <span>🖼️ ${escapeHtml(f.name)}</span>
            <button type="button" class="modal-close" style="font-size:12px;" data-remove-screenshot-file="${idx}" aria-label="移除圖片">✕</button>
          </span>
        `)
        .join('');
    }
  }
  if (runBtn) {
    runBtn.disabled = files.length === 0 || state.screenshotImport.isRecognizing;
    runBtn.textContent = state.screenshotImport.isRecognizing
      ? `辨識處理中 (${getGeminiModel()})...`
      : `✨ 開始 AI 辨識 (${files.length} 張)`;
  }
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', files.length === 0 || state.screenshotImport.isRecognizing);
  }
}

function hydrateScreenshotRowFees(row, brokerName, opts = {}) {
  if (!row) return row;
  const broker = brokerName || (document.getElementById('screenshot-target-broker')?.value || '').trim();
  if (row.actionType === 'initial_inventory') {
    row.fee = 0;
    row.tax = 0;
    row.taxRate = 0;
    row.feeAndTax = 0;
    return row;
  }

  const side = row.actionType === 'sell' ? 'sell' : 'buy';
  if (side === 'sell' && (opts.forceTaxRate || !row._manualTaxRate)) {
    row.taxRate = getDefaultTaxRate(row.code, row.tradeType, row.market);
  }
  const calc = calcFeesAndTax({
    side,
    broker,
    market: row.market,
    code: row.code,
    tradeType: row.tradeType,
    shares: row.shares,
    price: row.price,
    taxRateOverride: side === 'sell' ? row.taxRate : 0,
  });

  if (opts.forceFee || (!row._manualFee && !row._feeDetected)) {
    row.fee = calc.fee;
  }
  if (side === 'buy') {
    row.tax = 0;
    row.taxRate = 0;
  } else if (isUSMarket(row.market)) {
    row.taxRate = calc.taxRate;
    if (opts.forceTax || (!row._manualTax && !row._taxDetected)) {
      row.tax = calc.tax;
    }
  } else if (opts.forceTax || (!row._manualTax && !row._taxDetected)) {
    row.tax = calc.tax;
  }
  const feeCcy = isUSMarket(row.market) ? 'USD' : getBrokerCurrency(broker);
  row.feeAndTax = roundByCurrency((Math.max(0, toNum(row.fee) || 0)) + (Math.max(0, toNum(row.tax) || 0)), feeCcy);
  return row;
}

function updateScreenshotReviewSummary() {
  const summaryEl = document.getElementById('screenshot-review-summary');
  const confirmBtn = document.getElementById('btn-confirm-screenshot-import');
  const targetBroker = (document.getElementById('screenshot-target-broker')?.value || '').trim();
  const brokerCcy = targetBroker ? getBrokerCurrency(targetBroker) : 'TWD';
  const isUsdBroker = brokerCcy === 'USD';
  const rows = state.screenshotImport.rows || [];
  const usdTwd = getUsdTwdRate();

  let buyTotal = 0;
  let sellTotal = 0;
  let initTotal = 0;
  let buyCnt = 0;
  let sellCnt = 0;
  let initCnt = 0;

  rows.forEach((r) => {
    const isUsRow = isUSMarket(r.market);
    const relFx = isUsdBroker
      ? (isUsRow ? 1 : (usdTwd > 0 ? 1 / usdTwd : 1))
      : (isUsRow ? usdTwd : 1);
    const gross = Math.abs(toNum(r.shares) || 0) * (toNum(r.price) || 0) * relFx;
    const feeFx = isUsRow
      ? (isUsdBroker ? 1 : usdTwd)
      : (isUsdBroker ? (usdTwd > 0 ? 1 / usdTwd : 1) : 1);
    const fee = Math.max(0, toNum(r.fee) || 0) * feeFx;
    const tax = r.actionType === 'sell' ? Math.max(0, toNum(r.tax) || 0) * feeFx : 0;
    const totalFeeTax = fee + tax;
    if (r.actionType === 'sell') {
      sellCnt++;
      sellTotal += Math.max(0, gross - totalFeeTax);
    } else if (r.actionType === 'initial_inventory') {
      initCnt++;
      initTotal += gross;
    } else {
      buyCnt++;
      buyTotal += gross + fee;
    }
  });

  if (summaryEl) {
    if (rows.length === 0) {
      summaryEl.innerHTML = '<span>請上傳截圖辨識，或點「＋ 手動加一列」新增明細後確認匯入</span>';
    } else {
      summaryEl.innerHTML = `
        <span>共 <strong>${rows.length}</strong> 筆明細（${brokerCcy} 帳戶）</span>
        ${buyCnt > 0 ? `<span>買進 ${buyCnt} 筆預估扣款：<strong class="num text-danger">-${formatCurrencyByCode(buyTotal, brokerCcy)}</strong></span>` : ''}
        ${sellCnt > 0 ? `<span>賣出 ${sellCnt} 筆預估回收：<strong class="num text-up">+${formatCurrencyByCode(sellTotal, brokerCcy)}</strong></span>` : ''}
        ${initCnt > 0 ? `<span>期初庫存 ${initCnt} 筆（不扣現金）：<strong class="num">${formatCurrencyByCode(initTotal, brokerCcy)}</strong></span>` : ''}
      `;
    }
  }
  if (confirmBtn) {
    confirmBtn.disabled = rows.length === 0 || state.screenshotImport.isSubmitting;
    confirmBtn.textContent = state.screenshotImport.isSubmitting ? '批次匯入中...' : `確認全部匯入 (${rows.length})`;
  }
}

function renderScreenshotReviewTable() {
  const container = document.getElementById('screenshot-review-rows');
  if (!container) return;
  const rows = state.screenshotImport.rows || [];
  const strategies = sortStrategies((state.dashboard && state.dashboard.strategies) || []);
  const strategyOptions = ['<option value="">（不指定）</option>']
    .concat(strategies.map((s) => `<option value="${escapeHtml(s.策略名稱)}">${escapeHtml(s.策略名稱)}</option>`));

  if (rows.length === 0) {
    container.innerHTML = '<div class="empty-state" style="padding:16px;">尚未載入辨識明細；上傳截圖執行辨識或貼上 JSON 後，所有可編輯列會顯示於此處。</div>';
    updateScreenshotReviewSummary();
    return;
  }

  container.innerHTML = rows
    .map((r, idx) => {
      const actionBadgeCls = r.actionType === 'sell'
        ? 'badge-short'
        : r.actionType === 'initial_inventory'
          ? 'badge-holding'
          : 'badge-margin';
      const actionTitle = r.actionType === 'sell'
        ? '賣出成交'
        : r.actionType === 'initial_inventory'
          ? '期初庫存（不扣現金）'
          : '新買進（扣現金）';

      return `
        <div class="screenshot-review-card" data-review-row-idx="${idx}">
          <div class="screenshot-review-card-head">
            <span class="badge ${actionBadgeCls}">#${idx + 1} ${actionTitle}</span>
            <button type="button" class="btn btn-danger btn-sm" data-delete-review-row="${idx}">刪除誤判列</button>
          </div>
          <div class="screenshot-review-grid">
            <div class="form-group">
              <label>動作類型</label>
              <select class="input-control" data-review-field="actionType" data-idx="${idx}">
                <option value="buy" ${r.actionType === 'buy' ? 'selected' : ''}>新買進（扣現金）</option>
                <option value="sell" ${r.actionType === 'sell' ? 'selected' : ''}>賣出（扣庫存加現金）</option>
                <option value="initial_inventory" ${r.actionType === 'initial_inventory' ? 'selected' : ''}>期初庫存（不扣現金）</option>
              </select>
            </div>
            <div class="form-group">
              <label>市場 / 交易別</label>
              <div style="display:flex;gap:4px;">
                <select class="input-control" style="flex:0 0 64px;" data-review-field="market" data-idx="${idx}">
                  <option value="TW" ${r.market === 'TW' ? 'selected' : ''}>TW</option>
                  <option value="US" ${r.market === 'US' ? 'selected' : ''}>US</option>
                </select>
                <select class="input-control" style="flex:1;" data-review-field="tradeType" data-idx="${idx}">
                  ${['現股', '融資', '融券', '權證', '期貨', '選擇權'].map((t) => `<option value="${t}" ${r.tradeType === t ? 'selected' : ''}>${t}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="form-group">
              <label>標的代號 *</label>
              <input type="text" class="input-control num" value="${escapeHtml(r.code)}" data-review-field="code" data-idx="${idx}" placeholder="0050" />
            </div>
            <div class="form-group">
              <label>標的名稱</label>
              <input type="text" class="input-control" value="${escapeHtml(r.name)}" data-review-field="name" data-idx="${idx}" placeholder="元大台灣50" />
            </div>
            <div class="form-group">
              <label>總股數 *</label>
              <input type="number" step="any" min="0" class="input-control num" value="${r.shares}" data-review-field="shares" data-idx="${idx}" />
            </div>
            <div class="form-group">
              <label>成交／成本單價 *</label>
              <input type="number" step="any" min="0" class="input-control num" value="${r.price}" data-review-field="price" data-idx="${idx}" />
            </div>
            <div class="form-group">
              <label>手續費 (${r.market === 'US' ? 'US$' : '元'})</label>
              <input type="number" step="any" min="0" class="input-control num${r.actionType === 'initial_inventory' ? ' review-field-locked' : ''}" value="${r.actionType === 'initial_inventory' ? 0 : (toNum(r.fee) || 0)}" ${r.actionType === 'initial_inventory' ? 'disabled' : ''} data-review-field="fee" data-idx="${idx}" />
            </div>
            <div class="form-group">
              <label>${r.market === 'US' ? '賣出規費 (US$)' : '交易稅 / 稅率%'}</label>
              <div style="display:flex;gap:4px;">
                <input type="number" step="any" min="0" class="input-control num${r.actionType !== 'sell' ? ' review-field-locked' : ''}" style="flex:1;" value="${r.actionType === 'sell' ? (toNum(r.tax) || 0) : 0}" ${r.actionType !== 'sell' ? 'disabled' : ''} data-review-field="tax" data-idx="${idx}" />
                <input type="number" step="0.001" min="0" class="input-control num${r.actionType !== 'sell' || r.market === 'US' ? ' review-field-locked' : ''}" style="flex:0 0 68px;" value="${r.actionType === 'sell' && r.market !== 'US' ? (toNum(r.taxRate) ?? getDefaultTaxRate(r.code, r.tradeType, r.market)) : 0}" ${r.actionType !== 'sell' || r.market === 'US' ? 'disabled' : ''} data-review-field="taxRate" data-idx="${idx}" title="交易稅率%" />
              </div>
            </div>
            <div class="form-group">
              <label>成交日期 / 策略</label>
              <div style="display:flex;gap:4px;">
                <input type="date" class="input-control" style="flex:1;min-width:105px;" value="${escapeHtml(r.tradeDate)}" data-review-field="tradeDate" data-idx="${idx}" />
                <select class="input-control" style="flex:1;" data-review-field="strategy" data-idx="${idx}">
                  ${strategyOptions.join('')}
                </select>
              </div>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  // 套用策略初始選取值
  rows.forEach((r, idx) => {
    const sel = container.querySelector(`select[data-review-field="strategy"][data-idx="${idx}"]`);
    if (sel) sel.value = r.strategy || '';
  });

  updateScreenshotReviewSummary();
}

function clearScreenshotTransientState() {
  state.screenshotImport.files = [];
  state.screenshotImport.rows = [];
  state.screenshotImport.detectedBroker = '';
  state.screenshotImport.isRecognizing = false;
  state.screenshotImport.isSubmitting = false;
  const fileInput = document.getElementById('screenshot-file-input');
  if (fileInput) fileInput.value = '';
  const manualJsonEl = document.getElementById('screenshot-manual-json');
  if (manualJsonEl) manualJsonEl.value = '';
}

function openScreenshotImportModal(sourceHint = '') {
  if (!ensureAccountExistsOrPrompt()) return;
  if (sourceHint === 'holding') closeModal('modal-holding');
  if (sourceHint === 'sell') closeModal('modal-sell');

  clearScreenshotTransientState();
  setScreenshotStatusBanner('');
  switchScreenshotImportMode('ai');
  renderScreenshotApiKeyNotice();
  renderScreenshotFilesList();
  populateScreenshotTargetBrokerSelect('');
  renderScreenshotReviewTable();
  openModal('modal-screenshot-import');
}

async function handleConfirmScreenshotImport() {
  const broker = String(document.getElementById('screenshot-target-broker').value || '').trim();
  const rows = state.screenshotImport.rows || [];
  if (!broker) {
    setScreenshotStatusBanner('請先選擇要匯入的目標券商／帳戶。', 'err');
    return;
  }
  if (rows.length === 0) {
    setScreenshotStatusBanner('核對清單為空，請先辨識或加入至少一筆明細。', 'err');
    return;
  }

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r.code || '').trim() || !(toNum(r.shares) > 0) || !(toNum(r.price) > 0)) {
      setScreenshotStatusBanner(`第 ${i + 1} 列缺少有效代號、股數或單價，請先修正或刪除誤判列。`, 'err');
      return;
    }
  }

  state.screenshotImport.isSubmitting = true;
  updateScreenshotReviewSummary();
  setScreenshotStatusBanner('');

  try {
    const brokerCcy = getBrokerCurrency(broker);
    const liveFx = getUsdTwdRate();
    const payloadItems = rows.map((r) => {
      const isUsItem = isUSMarket(r.market);
      const itemCcy = isUsItem ? 'USD' : brokerCcy;
      const feeVal = r.actionType === 'initial_inventory' ? 0 : Math.max(0, roundByCurrency(toNum(r.fee) || 0, itemCcy));
      const taxVal = r.actionType === 'sell' ? Math.max(0, roundByCurrency(toNum(r.tax) || 0, itemCcy)) : 0;
      const taxRateVal = r.actionType === 'sell' ? Math.max(0, toNum(r.taxRate) || 0) : 0;
      const itemTradeFx = (brokerCcy === 'TWD' && isUsItem) ? liveFx : undefined;
      return {
        actionType: r.actionType,
        market: r.market,
        currency: itemCcy,
        code: r.code,
        name: r.name,
        tradeType: r.tradeType,
        shares: roundTo(toNum(r.shares) || 0, 6),
        price: toNum(r.price) || 0,
        fee: feeVal,
        tax: taxVal,
        taxRate: taxRateVal,
        feeAndTax: roundByCurrency(feeVal + taxVal, itemCcy),
        tradeFxRate: itemTradeFx,
        tradeDate: r.tradeDate,
        strategy: r.strategy,
      };
    });
    const res = await apiPost({
      operation: 'batchImportTrades',
      broker,
      items: payloadItems,
    });
    clearScreenshotTransientState();
    closeModal('modal-screenshot-import');
    await loadDashboardSWR(true);
    const r = (res && res.result) || {};
    const countMsg = r.totalImported ? `已匯入 ${r.totalImported} 筆` : `已匯入 ${rows.length} 筆`;
    showToast(`${countMsg}至「${broker}」✅`, 'ok');
  } catch (err) {
    setScreenshotStatusBanner(`批次匯入失敗：${err.message}`, 'err');
    showToast(`批次匯入失敗：${err.message}`, 'err');
  } finally {
    state.screenshotImport.isSubmitting = false;
    updateScreenshotReviewSummary();
  }
}

function bindScreenshotImportEvents() {
  document.addEventListener('click', (e) => {
    const openBtn = e.target.closest('[data-open-screenshot-import]');
    if (openBtn) {
      openScreenshotImportModal(openBtn.dataset.openScreenshotImport || '');
    }
  });

  const modal = document.getElementById('modal-screenshot-import');
  if (!modal) return;

  const fileInput = document.getElementById('screenshot-file-input');
  const dropzone = document.getElementById('screenshot-dropzone');

  const appendSelectedFiles = (fileList) => {
    const incoming = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith('image/'));
    if (incoming.length === 0) {
      showToast('請選擇圖片檔案（JPG / PNG / WebP 等）', 'warn');
      return;
    }
    state.screenshotImport.files = state.screenshotImport.files.concat(incoming);
    renderScreenshotFilesList();
    setScreenshotStatusBanner('');
  };

  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      appendSelectedFiles(e.dataTransfer && e.dataTransfer.files);
    });
    fileInput.addEventListener('change', (e) => {
      appendSelectedFiles(e.target.files);
      e.target.value = '';
    });
  }

  modal.addEventListener('click', async (e) => {
    const modeBtn = e.target.closest('[data-import-mode]');
    if (modeBtn) {
      switchScreenshotImportMode(modeBtn.dataset.importMode);
      return;
    }

    if (e.target.closest('#btn-notice-open-settings')) {
      closeModal('modal-screenshot-import');
      openSettingsModal();
      return;
    }

    if (e.target.closest('#btn-notice-switch-manual')) {
      switchScreenshotImportMode('manual');
      return;
    }

    const rmFileBtn = e.target.closest('[data-remove-screenshot-file]');
    if (rmFileBtn) {
      const idx = Number(rmFileBtn.dataset.removeScreenshotFile);
      state.screenshotImport.files.splice(idx, 1);
      renderScreenshotFilesList();
      return;
    }

    if (e.target.closest('#btn-clear-screenshot-files')) {
      state.screenshotImport.files = [];
      renderScreenshotFilesList();
      return;
    }

    if (e.target.closest('#btn-run-gemini-ocr')) {
      const files = state.screenshotImport.files || [];
      const apiKey = getGeminiApiKey();
      const model = getGeminiModel();
      state.screenshotImport.isRecognizing = true;
      renderScreenshotFilesList();
      setScreenshotStatusBanner(`正在使用 Canvas 壓縮圖片（最大寬度 1200px）並準備呼叫 ${model}...`, 'ok');

      try {
        const parsed = await callGeminiVisionForScreenshots(files, apiKey, model, (progressMsg) => {
          setScreenshotStatusBanner(progressMsg, 'ok');
        });
        state.screenshotImport.rows = parsed.items;
        state.screenshotImport.detectedBroker = parsed.detectedBroker || '';
        state.screenshotImport.files = [];
        if (parsed.detectedBroker) {
          populateScreenshotTargetBrokerSelect(parsed.detectedBroker);
        }
        const activeBroker = (document.getElementById('screenshot-target-broker')?.value || '').trim();
        state.screenshotImport.rows.forEach((row) => hydrateScreenshotRowFees(row, activeBroker));
        renderScreenshotReviewTable();
        const kbHint = parsed.compressedTotalKb ? `（圖片壓縮約 ${parsed.compressedTotalKb} KB）` : '';
        setScreenshotStatusBanner(`✅ 成功辨識 ${parsed.items.length} 筆明細${kbHint}！請核對下方欄位後點擊「確認全部匯入」。`, 'ok');
      } catch (err) {
        setScreenshotStatusBanner(`AI 辨識失敗：${err.message}`, 'err');
      } finally {
        state.screenshotImport.isRecognizing = false;
        renderScreenshotFilesList();
      }
      return;
    }

    if (e.target.closest('#btn-copy-ai-prompt')) {
      const promptText = buildBrokerScreenshotPrompt();
      try {
        await navigator.clipboard.writeText(promptText);
        showToast('已複製券商截圖 AI 解析提示詞 ✅', 'ok');
      } catch (_) {
        showToast('無法存取剪貼簿，請手動授權剪貼簿權限', 'warn');
      }
      return;
    }

    if (e.target.closest('#btn-parse-manual-json')) {
      const rawJson = (document.getElementById('screenshot-manual-json').value || '').trim();
      if (!rawJson) {
        setScreenshotStatusBanner('請先貼上 AI 回傳的 JSON 陣列內容。', 'warn');
        return;
      }
      try {
        const parsed = parseAiTradeJsonResponse(rawJson);
        state.screenshotImport.rows = parsed.items;
        state.screenshotImport.detectedBroker = parsed.detectedBroker || '';
        if (parsed.detectedBroker) {
          populateScreenshotTargetBrokerSelect(parsed.detectedBroker);
        }
        const activeBroker = (document.getElementById('screenshot-target-broker')?.value || '').trim();
        state.screenshotImport.rows.forEach((row) => hydrateScreenshotRowFees(row, activeBroker));
        renderScreenshotReviewTable();
        setScreenshotStatusBanner(`✅ 已載入 ${parsed.items.length} 筆明細至核對清單，請確認後匯入。`, 'ok');
      } catch (err) {
        setScreenshotStatusBanner(`JSON 解析失敗：${err.message}`, 'err');
      }
      return;
    }

    if (e.target.closest('#btn-add-review-row')) {
      const defaultStrat = (state.dashboard && state.dashboard.strategies && state.dashboard.strategies[0] && state.dashboard.strategies[0].策略名稱) || '';
      const newRow = {
        actionType: 'buy',
        market: 'TW',
        code: '',
        name: '',
        tradeType: '現股',
        shares: 1000,
        price: 0,
        fee: 0,
        tax: 0,
        taxRate: 0,
        feeAndTax: 0,
        _feeDetected: false,
        _taxDetected: false,
        _manualFee: false,
        _manualTax: false,
        _manualTaxRate: false,
        tradeDate: formatDateToday(),
        strategy: defaultStrat,
      };
      hydrateScreenshotRowFees(newRow, (document.getElementById('screenshot-target-broker')?.value || '').trim());
      state.screenshotImport.rows.push(newRow);
      renderScreenshotReviewTable();
      return;
    }

    const delRowBtn = e.target.closest('[data-delete-review-row]');
    if (delRowBtn) {
      const idx = Number(delRowBtn.dataset.deleteReviewRow);
      state.screenshotImport.rows.splice(idx, 1);
      renderScreenshotReviewTable();
      return;
    }

    if (e.target.closest('#btn-confirm-screenshot-import')) {
      handleConfirmScreenshotImport();
    }
  });

  const targetBrokerSel = document.getElementById('screenshot-target-broker');
  if (targetBrokerSel) {
    targetBrokerSel.addEventListener('change', () => {
      const nextBroker = targetBrokerSel.value.trim();
      state.screenshotImport.rows.forEach((row) => hydrateScreenshotRowFees(row, nextBroker));
      renderScreenshotReviewTable();
    });
  }

  const reviewRowsEl = document.getElementById('screenshot-review-rows');
  if (reviewRowsEl) {
    const syncReviewField = (e) => {
      const el = e.target;
      const field = el && el.dataset && el.dataset.reviewField;
      const idx = el && el.dataset && Number(el.dataset.idx);
      if (!field || !Number.isInteger(idx) || !state.screenshotImport.rows[idx]) return;

      const row = state.screenshotImport.rows[idx];
      const activeBroker = (document.getElementById('screenshot-target-broker')?.value || '').trim();
      const rowFeeCcy = isUSMarket(row.market) ? 'USD' : getBrokerCurrency(activeBroker);
      if (field === 'fee') {
        row.fee = Math.max(0, roundByCurrency(toNum(el.value) || 0, rowFeeCcy));
        row._manualFee = true;
        row.feeAndTax = roundByCurrency(row.fee + (row.actionType === 'sell' ? (toNum(row.tax) || 0) : 0), rowFeeCcy);
        updateScreenshotReviewSummary();
      } else if (field === 'tax') {
        row.tax = Math.max(0, roundByCurrency(toNum(el.value) || 0, rowFeeCcy));
        row._manualTax = true;
        row.feeAndTax = roundByCurrency((toNum(row.fee) || 0) + row.tax, rowFeeCcy);
        updateScreenshotReviewSummary();
      } else if (field === 'taxRate') {
        row.taxRate = Math.max(0, toNum(el.value) || 0);
        row._manualTaxRate = true;
        row._manualTax = false;
        hydrateScreenshotRowFees(row, activeBroker, { forceTax: true });
        const taxInput = reviewRowsEl.querySelector(`input[data-review-field="tax"][data-idx="${idx}"]`);
        if (taxInput) taxInput.value = row.tax;
        updateScreenshotReviewSummary();
      } else if (field === 'shares' || field === 'price') {
        row[field] = Math.max(0, toNum(el.value) || 0);
        hydrateScreenshotRowFees(row, activeBroker);
        const feeInput = reviewRowsEl.querySelector(`input[data-review-field="fee"][data-idx="${idx}"]`);
        const taxInput = reviewRowsEl.querySelector(`input[data-review-field="tax"][data-idx="${idx}"]`);
        if (feeInput) feeInput.value = row.fee;
        if (taxInput && row.actionType === 'sell') taxInput.value = row.tax;
        updateScreenshotReviewSummary();
      } else if (field === 'code') {
        row.code = String(el.value || '').trim().toUpperCase();
        if (!row.name && row.code) {
          const autoName = lookupStockNameFromCode(row.code, row.market);
          if (autoName) {
            row.name = autoName;
            const nameInput = reviewRowsEl.querySelector(`input[data-review-field="name"][data-idx="${idx}"]`);
            if (nameInput) nameInput.value = autoName;
          }
        }
        if (row.actionType === 'sell' && !row._manualTaxRate) {
          hydrateScreenshotRowFees(row, activeBroker, { forceTaxRate: true });
          const taxRateInput = reviewRowsEl.querySelector(`input[data-review-field="taxRate"][data-idx="${idx}"]`);
          const taxInput = reviewRowsEl.querySelector(`input[data-review-field="tax"][data-idx="${idx}"]`);
          if (taxRateInput) taxRateInput.value = row.taxRate;
          if (taxInput) taxInput.value = row.tax;
          updateScreenshotReviewSummary();
        }
      } else if (field === 'actionType') {
        row.actionType = el.value;
        row._manualFee = false;
        row._manualTax = false;
        row._manualTaxRate = false;
        hydrateScreenshotRowFees(row, activeBroker, { forceFee: true, forceTax: true, forceTaxRate: true });
        renderScreenshotReviewTable();
      } else if (field === 'market' || field === 'tradeType') {
        row[field] = el.value;
        hydrateScreenshotRowFees(row, activeBroker, { forceFee: !row._manualFee, forceTax: !row._manualTax, forceTaxRate: !row._manualTaxRate });
        renderScreenshotReviewTable();
      } else {
        row[field] = el.value;
        updateScreenshotReviewSummary();
      }
    };

    reviewRowsEl.addEventListener('input', syncReviewField);
    reviewRowsEl.addEventListener('change', syncReviewField);
  }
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

function formatCurrencyUsd(num, decimals = 2) {
  const n = Number(num || 0);
  return `US$ ${formatNum(Math.abs(n) < 1e-9 ? 0 : n, decimals)}`;
}

function formatSignedCurrencyUsd(num, decimals = 2) {
  const n = roundTo(Number(num || 0), decimals);
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  return `${sign}US$ ${formatNum(Math.abs(n), decimals)}`;
}

function formatCurrencyByCode(num, currency) {
  return normalizeCurrency(currency) === 'USD'
    ? formatCurrencyUsd(num, 2)
    : formatCurrencyTwd(num);
}

function formatSignedCurrencyByCode(num, currency) {
  return normalizeCurrency(currency) === 'USD'
    ? formatSignedCurrencyUsd(num, 2)
    : formatSignedCurrencyTwd(num);
}

function formatCompactByCode(num, currency) {
  return normalizeCurrency(currency) === 'USD'
    ? formatCurrencyUsd(num, 2)
    : formatCompactTwd(num);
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
  if (isUS) return `${formatPrice(shares, 6)} 股`;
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
  const duration = type === 'err' ? 6500 : type === 'warn' ? 4800 : 3200;
  setTimeout(() => toast.remove(), duration);
}

// ============================ 📊 持股配置分析（Portfolio X-Ray） ============================

const XRAY_DEFAULT_BROAD_ETFS = new Set([
  '0050', '006208', '0056', '00878', '00713', '00850', '00692', '00919', '00929', '00940',
  '00915', '00918', '00646', '00662', '00679B', '00687B', '00720B', '00937B', '00751B',
  '00772B', '00933B', '00719B', '00864B',
  'VOO', 'VTI', 'VT', 'QQQ', 'QQQM', 'VWRA.L', 'VWRA', 'CSPX.L', 'CSPX', 'SPY', 'IVV',
  'SCHD', 'VYM', 'VXUS', 'VEA', 'VWO', 'BND', 'AGG', 'TLT', 'SGOV', 'IEF', 'SHY', 'BIL',
  'BNDW', 'LQD', 'TIP',
]);

const XRAY_BOND_ETFS = new Set([
  '00679B', '00687B', '00720B', '00937B', '00751B', '00772B', '00933B', '00719B', '00864B',
  '00697B', '00761B', '00795B', '00740B',
  'TLT', 'IEF', 'SHY', 'SGOV', 'BIL', 'BND', 'AGG', 'LQD', 'HYG', 'TIP', 'VGSH', 'VGIT',
  'VGLT', 'BNDW', 'EDV', 'TMF', 'GLD', 'IAU', 'SLV', '00635U',
]);

const XRAY_HIGH_DIV_ETFS = new Set([
  '0056', '00878', '00713', '00919', '00929', '00940', '00915', '00918', '00900', '00701',
  '00939', 'SCHD', 'VYM', 'HDV', 'JEPI', 'JEPQ', 'DGRO', 'VIG',
]);

const XRAY_US_CATEGORY_DICT = {
  // 大盤／指數 ETF
  VOO: '大盤／市值 ETF', VTI: '大盤／市值 ETF', VT: '大盤／市值 ETF', SPY: '大盤／市值 ETF',
  IVV: '大盤／市值 ETF', QQQ: '大盤／市值 ETF', QQQM: '大盤／市值 ETF',
  'VWRA.L': '大盤／市值 ETF', VWRA: '大盤／市值 ETF', 'CSPX.L': '大盤／市值 ETF', CSPX: '大盤／市值 ETF',
  VXUS: '大盤／市值 ETF', VEA: '大盤／市值 ETF', VWO: '大盤／市值 ETF',
  // 半導體
  NVDA: '半導體', TSM: '半導體', AMD: '半導體', AVGO: '半導體', ASML: '半導體',
  MU: '半導體', INTC: '半導體', QCOM: '半導體', ARM: '半導體', TXN: '半導體',
  AMAT: '半導體', LRCX: '半導體', KLAC: '半導體', MRVL: '半導體', SMH: '半導體', SOXX: '半導體',
  // 科技成長／AI／雲端
  AAPL: '科技成長', MSFT: '科技成長', GOOG: '科技成長', GOOGL: '科技成長', META: '科技成長',
  AMZN: '科技成長', NFLX: '科技成長', ORCL: '科技成長', CRM: '科技成長', PLTR: '科技成長',
  SNOW: '科技成長', PANW: '科技成長', CRWD: '科技成長', NET: '科技成長', NOW: '科技成長',
  ADBE: '科技成長', APP: '科技成長', SHOP: '科技成長', UBER: '科技成長', IBM: '科技成長',
  CSCO: '科技成長', XLK: '科技成長',
  // 電動車／工業
  TSLA: '電動車／工業', RIVN: '電動車／工業', CAT: '電動車／工業', GE: '電動車／工業',
  LMT: '電動車／工業', RTX: '電動車／工業', BA: '電動車／工業', DE: '電動車／工業',
  // 金融／數位資產
  'BRK.B': '金融／數位資產', 'BRK-B': '金融／數位資產', JPM: '金融／數位資產', V: '金融／數位資產',
  MA: '金融／數位資產', BAC: '金融／數位資產', GS: '金融／數位資產', MS: '金融／數位資產',
  BLK: '金融／數位資產', SCHW: '金融／數位資產', COIN: '金融／數位資產', MSTR: '金融／數位資產',
  IBIT: '金融／數位資產', FBTC: '金融／數位資產', PYPL: '金融／數位資產', SOFI: '金融／數位資產',
  HOOD: '金融／數位資產', XLF: '金融／數位資產',
  // 醫療生技
  LLY: '醫療生技', UNH: '醫療生技', JNJ: '醫療生技', NVO: '醫療生技', ABBV: '醫療生技',
  MRK: '醫療生技', PFE: '醫療生技', ISRG: '醫療生技', TMO: '醫療生技', XLV: '醫療生技',
  // 消費民生
  COST: '消費民生', WMT: '消費民生', KO: '消費民生', PEP: '消費民生', PG: '消費民生',
  MCD: '消費民生', SBUX: '消費民生', NKE: '消費民生', DIS: '消費民生', HD: '消費民生',
  // 能源／公用／原物料
  XOM: '能源／原物料', CVX: '能源／原物料', NEE: '能源／原物料', CEG: '能源／原物料',
  VST: '能源／原物料', O: '能源／原物料', VNQ: '能源／原物料', XLE: '能源／原物料',
};

const XRAY_CATEGORY_PRESETS = [
  '大盤／市值 ETF',
  '高股息 ETF',
  '債券／避險 ETF',
  '半導體',
  '科技成長',
  '金融／數位資產',
  '電動車／工業',
  '醫療生技',
  '消費民生',
  '能源／原物料',
  '傳產／其他',
  '期權／衍生品',
];

const XRAY_PALETTE = [
  '#38bdf8', '#a78bfa', '#2dd4bf', '#f59e0b', '#f472b6', '#34d399',
  '#60a5fa', '#fb923c', '#c084fc', '#f87171', '#818cf8', '#94a3b8',
];

function xrayNormSymbol(raw) {
  return String(raw || '').trim().toUpperCase();
}

function loadXrayBroadEtfOverrides() {
  return safeJsonParse(localStorage.getItem(STORAGE_KEYS.XRAY_BROAD_ETF_OVERRIDES), {}) || {};
}

function saveXrayBroadEtfOverrides(map) {
  localStorage.setItem(STORAGE_KEYS.XRAY_BROAD_ETF_OVERRIDES, JSON.stringify(map || {}));
}

function loadXrayCategoryOverrides() {
  return safeJsonParse(localStorage.getItem(STORAGE_KEYS.XRAY_CATEGORY_OVERRIDES), {}) || {};
}

function saveXrayCategoryOverrides(map) {
  localStorage.setItem(STORAGE_KEYS.XRAY_CATEGORY_OVERRIDES, JSON.stringify(map || {}));
}

function loadXrayRebalanceConfig() {
  const def = {
    mode: 'asset',
    assetTargets: { '台股': 40, '美股': 40, '債券避險': 10, '現金': 10 },
    strategyTargets: {},
    newCashInput: 50000,
  };
  const saved = safeJsonParse(localStorage.getItem(STORAGE_KEYS.XRAY_REBALANCE_CONFIG), null);
  if (!saved || typeof saved !== 'object') return def;
  return {
    mode: saved.mode === 'strategy' ? 'strategy' : 'asset',
    assetTargets: { ...def.assetTargets, ...(saved.assetTargets || {}) },
    strategyTargets: { ...(saved.strategyTargets || {}) },
    newCashInput: Number.isFinite(Number(saved.newCashInput)) ? Math.max(0, Number(saved.newCashInput)) : def.newCashInput,
  };
}

function saveXrayRebalanceConfig(cfg) {
  localStorage.setItem(STORAGE_KEYS.XRAY_REBALANCE_CONFIG, JSON.stringify(cfg));
}

function loadXrayAiReport() {
  return safeJsonParse(localStorage.getItem(STORAGE_KEYS.XRAY_AI_REPORT), null);
}

function saveXrayAiReport(obj) {
  localStorage.setItem(STORAGE_KEYS.XRAY_AI_REPORT, JSON.stringify(obj));
}

function buildTwSectorLookupMap() {
  const map = {};
  const data = state.sectors;
  if (!data || !Array.isArray(data.majorCategories)) return map;
  data.majorCategories.forEach((maj) => {
    const majorName = String(maj.majorCategory || '').trim();
    (maj.subGroups || []).forEach((sg) => {
      const subName = String(sg.subCategory || '').trim();
      (sg.stocks || []).forEach((rawSt) => {
        const st = normalizeSectorStock(rawSt);
        const sym = xrayNormSymbol(st.symbol);
        if (sym && !map[sym]) {
          map[sym] = { majorCategory: majorName, subCategory: subName };
        }
      });
    });
  });
  return map;
}

function isXrayBroadEtf(symbol, name, broadOverrides) {
  const sym = xrayNormSymbol(symbol);
  if (broadOverrides && Object.prototype.hasOwnProperty.call(broadOverrides, sym)) {
    return Boolean(broadOverrides[sym]);
  }
  if (XRAY_DEFAULT_BROAD_ETFS.has(sym) || XRAY_BOND_ETFS.has(sym) || XRAY_HIGH_DIV_ETFS.has(sym)) {
    return true;
  }
  const n = String(name || '');
  if (/台灣50|S&P\s*500|高股息|美債|公司債|公債|全世界|大盤/i.test(n)) return true;
  return false;
}

function isXrayBondHolding(symbol, name, resolvedCat) {
  const sym = xrayNormSymbol(symbol);
  if (resolvedCat && /債券|避險|黃金/.test(resolvedCat)) return true;
  if (XRAY_BOND_ETFS.has(sym)) return true;
  if (/美債|公司債|金融債|債券|公債|黃金|Bond|Treasury/i.test(String(name || ''))) return true;
  return false;
}

function resolveXrayHoldingCategory(h, twSectorMap, categoryOverrides) {
  const sym = xrayNormSymbol(h.代號);
  const name = String(h.名稱 || '').trim();
  const isUS = Boolean(h._isUS);
  let autoCategory = '';

  if (h._isDeriv) {
    autoCategory = '期權／衍生品';
  } else if (XRAY_BOND_ETFS.has(sym) || /美債|公司債|金融債|債券|公債|Bond|Treasury/i.test(name)) {
    autoCategory = '債券／避險 ETF';
  } else if (XRAY_HIGH_DIV_ETFS.has(sym) || /高股息|高息|Dividend/i.test(name)) {
    autoCategory = '高股息 ETF';
  } else if (XRAY_DEFAULT_BROAD_ETFS.has(sym) || /台灣50|S&P\s*500|納斯達克|全世界/i.test(name)) {
    autoCategory = '大盤／市值 ETF';
  } else if (!isUS && twSectorMap[sym]) {
    const info = twSectorMap[sym];
    if (info.majorCategory === 'ETF') {
      autoCategory = '主題型 ETF';
    } else {
      autoCategory = info.subCategory || info.majorCategory || '台股其他';
    }
  } else if (XRAY_US_CATEGORY_DICT[sym]) {
    autoCategory = XRAY_US_CATEGORY_DICT[sym];
  } else if (isUS) {
    autoCategory = '美股其他';
  } else {
    autoCategory = '台股其他';
  }

  const custom = categoryOverrides && categoryOverrides[sym] ? String(categoryOverrides[sym]).trim() : '';
  return {
    category: custom || autoCategory,
    autoCategory,
    isCustom: Boolean(custom),
  };
}

function getXrayThemeTokens() {
  const cs = getComputedStyle(document.documentElement);
  return {
    textPrimary: cs.getPropertyValue('--text-primary').trim() || '#f1f5f9',
    textSecondary: cs.getPropertyValue('--text-secondary').trim() || '#94a3b8',
    textMuted: cs.getPropertyValue('--text-muted').trim() || '#64748b',
    bgCard: cs.getPropertyValue('--bg-card').trim() || '#131f33',
    bgInput: cs.getPropertyValue('--bg-input').trim() || '#0e1829',
    border: cs.getPropertyValue('--border').trim() || 'rgba(148,163,184,0.16)',
    accent: cs.getPropertyValue('--accent').trim() || '#38bdf8',
  };
}

function destroyXrayCharts() {
  const charts = (state.xray && state.xray.charts) || {};
  Object.keys(charts).forEach((k) => {
    try {
      if (charts[k] && typeof charts[k].destroy === 'function') charts[k].destroy();
    } catch (_) {}
    delete charts[k];
  });
}

function computePortfolioXrayData(allMetrics = null) {
  const m = allMetrics || computePortfolioMetrics('ALL', 'ALL');
  const usdTwd = m.usdTwd || getUsdTwdRate();
  const holdings = m.enrichedHoldings || [];
  const snaps = m.brokerSnaps || [];
  const broadOverrides = loadXrayBroadEtfOverrides();
  const categoryOverrides = loadXrayCategoryOverrides();
  const twSectorMap = buildTwSectorLookupMap();

  const totalExposureTwd = Math.max(0, m.totalExposureTwd || 0);
  const investEquityTwd = Math.max(0, m.investEquityTwd || 0);
  const rawInvestCashTwd = m.investAvailableCashTwd || 0;
  const posInvestCashTwd = Math.max(0, rawInvestCashTwd);
  const bankCashTwd = Math.max(0, m.bankCashTwd || 0);
  const investNavTwd = m.investNavTwd || 0;
  const totalNetWorthTwd = m.totalNetWorthTwd || 0;
  const navDenom = investNavTwd > 0 ? investNavTwd : (totalExposureTwd > 0 ? totalExposureTwd : 1);
  const holdingDenom = totalExposureTwd > 0 ? totalExposureTwd : 1;

  // 質押擔保品總市值與借款總額（與各券商計算口徑一致）
  let totalPledgedCollateralTwd = 0;
  let totalMarginMarketValTwd = 0;
  snaps.forEach((b) => {
    const allocVal = (b.enrichedPledges || []).reduce((s, p) => s + (p._collateralValTwd || 0), 0);
    totalPledgedCollateralTwd += b.pledgedHoldingsMarketValTwd > 0 ? b.pledgedHoldingsMarketValTwd : allocVal;
    totalMarginMarketValTwd += b.marginMarketValTwd || 0;
  });
  const totalPledgeLoanTwd = Math.max(0, m.totalPledgeLoanAll || 0);
  const totalMarginDebtTwd = Math.max(0, m.totalMarginDebtAll || 0);
  const overallPledgeRatio = totalPledgeLoanTwd > 0 ? (totalPledgedCollateralTwd / totalPledgeLoanTwd) * 100 : null;
  const overallMarginRatio = totalMarginDebtTwd > 0 ? (totalMarginMarketValTwd / totalMarginDebtTwd) * 100 : null;

  // 1. 跨券商同代號合併（標的集中度 + 分類）
  const tickerMap = new Map();
  let twStockValTwd = 0;
  let usStockValTwd = 0;
  let derivValTwd = 0;
  let twdAssetValTwd = 0;
  let usdAssetValTwd = 0;
  let untaggedValTwd = 0;
  let untaggedCount = 0;

  const strategyMap = new Map();
  const sectorAggMap = new Map();
  const tradeTypeMap = new Map();

  holdings.forEach((h) => {
    const sym = xrayNormSymbol(h.代號);
    const mvTwd = Math.max(0, h._marketValueTwd || 0);
    const isUS = Boolean(h._isUS);
    const isDeriv = Boolean(h._isDeriv);
    const tradeType = String(h.交易類型 || '現股').trim();
    const rawStrat = String(h.採用策略 ?? '').trim();
    const isUntagged = !rawStrat || rawStrat === '無策略' || rawStrat === '未分類';
    const stratName = isUntagged ? '未分類' : rawStrat;

    if (isUntagged) {
      untaggedValTwd += mvTwd;
      untaggedCount += 1;
    }

    if (isDeriv) derivValTwd += mvTwd;
    else if (isUS) usStockValTwd += mvTwd;
    else twStockValTwd += mvTwd;

    // 幣別曝險（美股或複委託美股皆屬 USD 資產曝險）
    if (isUS) usdAssetValTwd += mvTwd;
    else twdAssetValTwd += mvTwd;

    const catInfo = resolveXrayHoldingCategory(h, twSectorMap, categoryOverrides);
    const isBroad = !isDeriv && isXrayBroadEtf(sym, h.名稱, broadOverrides);

    // 合併標的
    if (!tickerMap.has(sym)) {
      tickerMap.set(sym, {
        symbol: sym,
        name: String(h.名稱 || sym).trim(),
        isUS,
        isDeriv,
        isBroadEtf: isBroad,
        category: catInfo.category,
        autoCategory: catInfo.autoCategory,
        isCustomCategory: catInfo.isCustom,
        marketValueTwd: 0,
        costBaseTwd: 0,
        pnlTwd: 0,
        totalShares: 0,
        lots: [],
      });
    }
    const tk = tickerMap.get(sym);
    tk.marketValueTwd += mvTwd;
    tk.costBaseTwd += Math.max(0, h._costBaseTwd || 0);
    tk.pnlTwd += (h._pnlTwd || 0);
    tk.totalShares += (h._shares || 0);
    tk.lots.push({
      id: h.ID,
      broker: String(h.券商 || '未指定').trim(),
      tradeType,
      shares: h._shares || 0,
      marketValueTwd: mvTwd,
      isPledged: Boolean(h._isPledged),
      pledgedShares: h._pledgedShares || 0,
      strategy: stratName,
    });

    // 產業類別彙整
    if (!sectorAggMap.has(catInfo.category)) {
      sectorAggMap.set(catInfo.category, { name: catInfo.category, valueTwd: 0, count: 0, symbols: new Set() });
    }
    const secRow = sectorAggMap.get(catInfo.category);
    secRow.valueTwd += mvTwd;
    secRow.count += 1;
    secRow.symbols.add(sym);

    // 策略彙整
    if (!strategyMap.has(stratName)) {
      strategyMap.set(stratName, { name: stratName, valueTwd: 0, costBaseTwd: 0, pnlTwd: 0, count: 0 });
    }
    const stRow = strategyMap.get(stratName);
    stRow.valueTwd += mvTwd;
    stRow.costBaseTwd += Math.max(0, h._costBaseTwd || 0);
    stRow.pnlTwd += (h._pnlTwd || 0);
    stRow.count += 1;

    // 交易結構（現股未質押 / 質押中現股 / 融資 / 融券 / 權證 / 期權衍生品）
    if (tradeType === '現股' && h._isPledged && (h._pledgedShares || 0) > 0 && (h._shares || 0) > 0) {
      const pledgedRatio = Math.min(1, h._pledgedShares / h._shares);
      const pledgedVal = mvTwd * pledgedRatio;
      const unpledgedVal = mvTwd - pledgedVal;
      if (pledgedVal > 0) {
        tradeTypeMap.set('質押中現股', (tradeTypeMap.get('質押中現股') || 0) + pledgedVal);
      }
      if (unpledgedVal > 0) {
        tradeTypeMap.set('現股（未質押）', (tradeTypeMap.get('現股（未質押）') || 0) + unpledgedVal);
      }
    } else if (isDeriv) {
      tradeTypeMap.set('期權／衍生品', (tradeTypeMap.get('期權／衍生品') || 0) + mvTwd);
    } else if (tradeType === '融資') {
      tradeTypeMap.set('融資', (tradeTypeMap.get('融資') || 0) + mvTwd);
    } else if (tradeType === '融券') {
      tradeTypeMap.set('融券', (tradeTypeMap.get('融券') || 0) + mvTwd);
    } else if (tradeType === '權證') {
      tradeTypeMap.set('權證', (tradeTypeMap.get('權證') || 0) + mvTwd);
    } else {
      tradeTypeMap.set('現股（未質押）', (tradeTypeMap.get('現股（未質押）') || 0) + mvTwd);
    }
  });

  // 加上投資現金於幣別結構
  const usdInvestCashTwd = Math.max(0, (m.usdInvestCashUsd || 0) * usdTwd);
  const twdInvestCashTwd = Math.max(0, posInvestCashTwd - usdInvestCashTwd);
  twdAssetValTwd += twdInvestCashTwd;
  usdAssetValTwd += usdInvestCashTwd;

  // 整理排序陣列
  const consolidatedTickers = Array.from(tickerMap.values())
    .map((tk) => ({
      ...tk,
      pctOfHoldings: totalExposureTwd > 0 ? (tk.marketValueTwd / totalExposureTwd) * 100 : 0,
      pctOfNav: investNavTwd > 0 ? (tk.marketValueTwd / investNavTwd) * 100 : 0,
      pnlPct: tk.costBaseTwd > 0 ? (tk.pnlTwd / tk.costBaseTwd) * 100 : 0,
      lots: tk.lots.sort((a, b) => b.marketValueTwd - a.marketValueTwd),
    }))
    .sort((a, b) => b.marketValueTwd - a.marketValueTwd);

  const marketTotalBase = twStockValTwd + usStockValTwd + derivValTwd + posInvestCashTwd;
  const marketItems = [
    { name: '台股部位', valueTwd: twStockValTwd, color: '#38bdf8' },
    { name: '美股部位', valueTwd: usStockValTwd, color: '#a78bfa' },
    { name: '衍生品／期權', valueTwd: derivValTwd, color: '#f59e0b' },
    { name: '投資可用現金', valueTwd: posInvestCashTwd, color: '#2dd4bf' },
  ]
    .filter((x) => x.valueTwd > 0)
    .sort((a, b) => b.valueTwd - a.valueTwd)
    .map((x) => ({
      ...x,
      pctOfGroup: marketTotalBase > 0 ? (x.valueTwd / marketTotalBase) * 100 : 0,
      pctOfHoldings: totalExposureTwd > 0 ? (x.valueTwd / totalExposureTwd) * 100 : 0,
      pctOfNav: investNavTwd > 0 ? (x.valueTwd / investNavTwd) * 100 : 0,
    }));

  const ccyTotalBase = twdAssetValTwd + usdAssetValTwd;
  const ccyItems = [
    { name: 'TWD 台幣資產', valueTwd: twdAssetValTwd, color: '#38bdf8' },
    { name: 'USD 美元資產', valueTwd: usdAssetValTwd, color: '#34d399' },
  ]
    .filter((x) => x.valueTwd > 0)
    .sort((a, b) => b.valueTwd - a.valueTwd)
    .map((x) => ({
      ...x,
      pctOfGroup: ccyTotalBase > 0 ? (x.valueTwd / ccyTotalBase) * 100 : 0,
      pctOfHoldings: totalExposureTwd > 0 ? (x.valueTwd / totalExposureTwd) * 100 : 0,
      pctOfNav: investNavTwd > 0 ? (x.valueTwd / investNavTwd) * 100 : 0,
    }));

  const sectorItems = Array.from(sectorAggMap.values())
    .sort((a, b) => b.valueTwd - a.valueTwd)
    .map((x, idx) => ({
      name: x.name,
      valueTwd: x.valueTwd,
      count: x.count,
      symbolCount: x.symbols.size,
      color: XRAY_PALETTE[idx % XRAY_PALETTE.length],
      pctOfHoldings: totalExposureTwd > 0 ? (x.valueTwd / totalExposureTwd) * 100 : 0,
      pctOfNav: investNavTwd > 0 ? (x.valueTwd / investNavTwd) * 100 : 0,
    }));

  const orderedStratNames = sortStrategies(state.dashboard.strategies || [])
    .map((s) => String(s.策略名稱 ?? '').trim())
    .filter(Boolean);
  const stratOrderRank = {};
  orderedStratNames.forEach((n, i) => { stratOrderRank[n] = i; });
  const strategyItems = Array.from(strategyMap.values())
    .sort((a, b) => {
      const ra = stratOrderRank[a.name] !== undefined ? stratOrderRank[a.name] : Infinity;
      const rb = stratOrderRank[b.name] !== undefined ? stratOrderRank[b.name] : Infinity;
      if (ra !== rb) return ra - rb;
      return b.valueTwd - a.valueTwd;
    })
    .map((x, idx) => ({
      name: x.name,
      valueTwd: x.valueTwd,
      count: x.count,
      pnlTwd: x.pnlTwd,
      avgReturnPct: x.costBaseTwd > 0 ? (x.pnlTwd / x.costBaseTwd) * 100 : 0,
      color: XRAY_PALETTE[idx % XRAY_PALETTE.length],
      pctOfHoldings: totalExposureTwd > 0 ? (x.valueTwd / totalExposureTwd) * 100 : 0,
      pctOfNav: investNavTwd > 0 ? (x.valueTwd / investNavTwd) * 100 : 0,
    }));

  // 各券商總資產（該帳戶持倉市值 + 帳戶正向可用現金）
  const brokerHoldingValMap = {};
  holdings.forEach((h) => {
    const bk = String(h.券商 || '未指定').trim();
    brokerHoldingValMap[bk] = (brokerHoldingValMap[bk] || 0) + Math.max(0, h._marketValueTwd || 0);
  });
  const brokerItemsRaw = snaps
    .filter((b) => !b.isLiabilityAccount)
    .map((b) => {
      const hVal = brokerHoldingValMap[b.broker] || 0;
      const cVal = Math.max(0, b.availableCashTwd || 0);
      return {
        name: b.broker,
        subLabel: `${b.accountType}${b.isUsdAccount ? ' · USD' : ''}`,
        valueTwd: hVal + cVal,
        holdingsValTwd: hVal,
        cashValTwd: cVal,
      };
    })
    .filter((x) => x.valueTwd > 0)
    .sort((a, b) => b.valueTwd - a.valueTwd);

  const brokerTotalBase = brokerItemsRaw.reduce((s, x) => s + x.valueTwd, 0);
  const brokerItems = brokerItemsRaw.map((x, idx) => ({
    ...x,
    color: XRAY_PALETTE[idx % XRAY_PALETTE.length],
    pctOfGroup: brokerTotalBase > 0 ? (x.valueTwd / brokerTotalBase) * 100 : 0,
    pctOfHoldings: totalExposureTwd > 0 ? (x.valueTwd / totalExposureTwd) * 100 : 0,
    pctOfNav: investNavTwd > 0 ? (x.valueTwd / investNavTwd) * 100 : 0,
  }));

  const tradeTypeItems = Array.from(tradeTypeMap.entries())
    .map(([name, valueTwd]) => ({ name, valueTwd }))
    .filter((x) => x.valueTwd > 0)
    .sort((a, b) => b.valueTwd - a.valueTwd)
    .map((x, idx) => ({
      ...x,
      color: XRAY_PALETTE[idx % XRAY_PALETTE.length],
      pctOfHoldings: totalExposureTwd > 0 ? (x.valueTwd / totalExposureTwd) * 100 : 0,
      pctOfNav: investNavTwd > 0 ? (x.valueTwd / investNavTwd) * 100 : 0,
    }));

  // 2. 卡片 A：五大健康度自動診斷
  const nonEtfSingleStocks = consolidatedTickers.filter((t) => !t.isBroadEtf && !t.isDeriv);
  const topSingle = nonEtfSingleStocks[0] || null;
  const maxSinglePct = topSingle ? topSingle.pctOfHoldings : 0;
  const singleLight = maxSinglePct > 25 ? 'red' : maxSinglePct >= 15 ? 'yellow' : 'green';
  const singleBadge = singleLight === 'red' ? '集中過高' : singleLight === 'yellow' ? '略偏集中' : '分散健康';

  const cashDenom = investEquityTwd + posInvestCashTwd;
  const investCashPct = cashDenom > 0 ? (posInvestCashTwd / cashDenom) * 100 : 0;
  const totalCashDenom = investEquityTwd + posInvestCashTwd + bankCashTwd;
  const totalCashWithBankPct = totalCashDenom > 0 ? ((posInvestCashTwd + bankCashTwd) / totalCashDenom) * 100 : 0;
  const cashLight = rawInvestCashTwd < 0 || investCashPct < 5 ? 'red' : investCashPct < 10 ? 'yellow' : 'green';
  const cashBadge = cashLight === 'red' ? '防禦偏低' : cashLight === 'yellow' ? '水位略低' : '防禦充足';

  const lev = m.leverageRatio || 0;
  let levLight = lev > 1.6 ? 'red' : lev > 1.2 ? 'yellow' : 'green';
  if (overallPledgeRatio !== null) {
    if (overallPledgeRatio < 130) levLight = 'red';
    else if (overallPledgeRatio < 140 && levLight === 'green') levLight = 'yellow';
  }
  const levBadge = levLight === 'red' ? '高槓桿警示' : levLight === 'yellow' ? '中度槓桿' : '穩健槓桿';

  const twExposureTotal = holdings.filter((h) => !h._isUS).reduce((s, h) => s + Math.max(0, h._marketValueTwd || 0), 0);
  const usExposureTotal = holdings.filter((h) => h._isUS).reduce((s, h) => s + Math.max(0, h._marketValueTwd || 0), 0);
  const twHoldPct = totalExposureTwd > 0 ? (twExposureTotal / totalExposureTwd) * 100 : 0;
  const usHoldPct = totalExposureTwd > 0 ? (usExposureTotal / totalExposureTwd) * 100 : 0;
  const dominantMarketName = twHoldPct >= usHoldPct ? '台股' : '美股';
  const dominantMarketPct = Math.max(twHoldPct, usHoldPct);
  const marketLight = dominantMarketPct > 85 ? 'red' : dominantMarketPct > 70 ? 'yellow' : 'green';
  const marketBadge = marketLight === 'red' ? '高度單一' : marketLight === 'yellow' ? '偏向單一' : '跨區均衡';

  const untaggedPct = totalExposureTwd > 0 ? (untaggedValTwd / totalExposureTwd) * 100 : 0;
  const taggedPct = totalExposureTwd > 0 ? Math.max(0, 100 - untaggedPct) : 100;
  const stratLight = untaggedPct > 30 ? 'red' : untaggedPct > 10 ? 'yellow' : 'green';
  const stratBadge = stratLight === 'red' ? '缺漏偏多' : stratLight === 'yellow' ? '待補齊' : '歸類完整';

  const healthChecks = [
    {
      key: 'single_stock',
      name: '單一個股集中度',
      light: singleLight,
      badge: singleBadge,
      valueText: topSingle ? `${topSingle.symbol} ${maxSinglePct.toFixed(1)}%` : '0.0%（純ETF）',
      subText: topSingle ? `${topSingle.name}（已排除大盤／分散型 ETF）` : '目前無單一個股持倉',
      explain: topSingle
        ? `已自動排除大盤／分散型 ETF（可於下方「標的集中度」點擊標籤手動切換）。目前權重最高的個股為 ${topSingle.symbol} ${topSingle.name}，佔總持倉 ${maxSinglePct.toFixed(1)}%（佔投資淨值 ${topSingle.pctOfNav.toFixed(1)}%）。判斷標準：<15% 綠燈、15%~25% 黃燈、>25% 紅燈。`
        : '目前所有持倉皆歸類為大盤／分散型 ETF 或衍生品，沒有單一公司黑天鵝集中風險。',
    },
    {
      key: 'cash_defense',
      name: '現金防禦水位',
      light: cashLight,
      badge: cashBadge,
      valueText: `${investCashPct.toFixed(1)}%`,
      subText: `加計銀行活存總現金比例 ${totalCashWithBankPct.toFixed(1)}%`,
      explain: `公式為「投資可用現金 ÷ (持倉總市值 + 投資可用現金)」。目前證券／期貨可用現金為 ${mMoney(formatCompactTwd(rawInvestCashTwd))}（水位 ${investCashPct.toFixed(1)}%）；若一併計入銀行活存 ${mMoney(formatCompactTwd(bankCashTwd))}，整體防禦現金比例為 ${totalCashWithBankPct.toFixed(1)}%。維持 10% 以上有助於大跌時逢低加碼與支應追繳。`,
    },
    {
      key: 'leverage_health',
      name: '槓桿與借款健康度',
      light: levLight,
      badge: levBadge,
      valueText: `${lev.toFixed(2)}x`,
      subText: overallPledgeRatio !== null
        ? `整戶預估質押維持率 ${overallPledgeRatio.toFixed(1)}%`
        : (overallMarginRatio !== null ? `整戶融資維持率 ${overallMarginRatio.toFixed(1)}%` : '目前無質押借款'),
      explain: `目前總曝險市值 ÷ 投資部位淨值 = ${lev.toFixed(2)}x（<=1.2x 綠燈、1.2x~1.6x 黃燈、>1.6x 紅燈）。${
        overallPledgeRatio !== null
          ? `目前質押借款 ${mMoney(formatCompactTwd(totalPledgeLoanTwd))}、質押擔保品市值 ${mMoney(formatCompactTwd(totalPledgedCollateralTwd))}，預估整戶擔保維持率 ${overallPledgeRatio.toFixed(1)}%（130% 為追繳門檻，建議常態維持 166% 以上）。`
          : '目前沒有質押借款，不會面臨質押追繳壓力。'
      }`,
    },
    {
      key: 'market_single',
      name: '市場單一化程度',
      light: marketLight,
      badge: marketBadge,
      valueText: totalExposureTwd > 0 ? `${dominantMarketName} ${dominantMarketPct.toFixed(1)}%` : '--',
      subText: `台股 ${twHoldPct.toFixed(1)}% ｜ 美股 ${usHoldPct.toFixed(1)}%`,
      explain: `顯示最大單一市場佔總持股曝險比例。目前台股佔 ${twHoldPct.toFixed(1)}%、美股佔 ${usHoldPct.toFixed(1)}%。超過 85% 代表高度暴露於單一地區景氣與地緣／匯率風險，可透過美股或全球型 ETF 適度平衡。`,
    },
    {
      key: 'strategy_coverage',
      name: '策略覆蓋率',
      light: stratLight,
      badge: stratBadge,
      valueText: `${taggedPct.toFixed(1)}%`,
      subText: untaggedCount > 0 ? `尚有 ${untaggedCount} 筆（${untaggedPct.toFixed(1)}%）未設定策略` : '全部持股皆已歸類策略',
      explain: untaggedCount > 0
        ? `目前有 ${untaggedCount} 筆持倉（佔總持倉 ${untaggedPct.toFixed(1)}%）尚未設定「採用策略」標籤（或標為無策略）。建議回到「庫存與帳戶」為每筆持股補齊策略歸類，方便統計各策略勝率與紀律覆盤。`
        : '所有持倉皆已明確標註策略標籤，策略覆盤與再平衡歸類完整度 100%！',
    },
  ];

  // 3. 卡片 C：壓力測試試算函數
  const computeStress = (dropPctInput) => {
    const dropPct = Math.min(50, Math.max(0, Number(dropPctInput) || 0));
    const d = dropPct / 100;
    let simLossTwd = 0;
    let simExposureTwd = 0;
    let hasShortPositions = false;

    holdings.forEach((h) => {
      const mv = Math.max(0, h._marketValueTwd || 0);
      const tt = String(h.交易類型 || '現股').trim();
      const dir = String(h.方向 || '做多/買方').trim();
      const isShort = tt === '融券' || (h._isDeriv && (dir.includes('空') || dir.includes('賣')));
      if (isShort) {
        hasShortPositions = true;
        simLossTwd += mv * d;
        simExposureTwd += Math.max(0, mv * (1 - d));
      } else {
        simLossTwd -= mv * d;
        simExposureTwd += Math.max(0, mv * (1 - d));
      }
    });

    const simInvestNavTwd = investNavTwd + simLossTwd;
    const actualNavDropPct = investNavTwd > 0 ? (simLossTwd / investNavTwd) * 100 : 0;
    const simLeverage = simInvestNavTwd > 0 ? (simExposureTwd / simInvestNavTwd) : Infinity;

    let simPledgeRatio = null;
    let simPledgeLight = 'green';
    let pledgeRepayCashTo166 = 0;
    let pledgeAddCollateralTo166 = 0;
    const simPledgedCollateralTwd = totalPledgedCollateralTwd * (1 - d);

    if (totalPledgeLoanTwd > 0) {
      simPledgeRatio = (simPledgedCollateralTwd / totalPledgeLoanTwd) * 100;
      simPledgeLight = simPledgeRatio < 130 ? 'red' : simPledgeRatio < 140 ? 'yellow' : 'green';
      if (simPledgeRatio < 166) {
        pledgeRepayCashTo166 = Math.max(0, Math.ceil(totalPledgeLoanTwd - simPledgedCollateralTwd / 1.66));
        pledgeAddCollateralTo166 = Math.max(0, Math.ceil(1.66 * totalPledgeLoanTwd - simPledgedCollateralTwd));
      }
    }

    const simMarginRatio = totalMarginDebtTwd > 0 ? ((totalMarginMarketValTwd * (1 - d)) / totalMarginDebtTwd) * 100 : null;

    return {
      dropPct,
      simLossTwd,
      simInvestNavTwd,
      actualNavDropPct,
      simExposureTwd,
      simLeverage,
      hasShortPositions,
      totalPledgeLoanTwd,
      simPledgedCollateralTwd,
      simPledgeRatio,
      simPledgeLight,
      pledgeRepayCashTo166,
      pledgeAddCollateralTo166,
      totalMarginDebtTwd,
      simMarginRatio,
    };
  };

  // 4. 卡片 D：再平衡實際資產分類
  const rebalBaseTwd = totalExposureTwd + posInvestCashTwd;
  const assetActualMap = { '台股': 0, '美股': 0, '債券避險': 0, '現金': posInvestCashTwd };
  holdings.forEach((h) => {
    const mv = Math.max(0, h._marketValueTwd || 0);
    const catInfo = resolveXrayHoldingCategory(h, twSectorMap, categoryOverrides);
    if (isXrayBondHolding(h.代號, h.名稱, catInfo.category)) {
      assetActualMap['債券避險'] += mv;
    } else if (h._isUS) {
      assetActualMap['美股'] += mv;
    } else {
      assetActualMap['台股'] += mv;
    }
  });

  const strategyActualMap = {};
  sortStrategies(state.dashboard.strategies || []).forEach((s) => {
    const n = String(s.策略名稱 ?? '').trim();
    if (n && n !== '無策略' && n !== '未分類' && strategyActualMap[n] === undefined) strategyActualMap[n] = 0;
  });
  strategyItems.forEach((st) => {
    strategyActualMap[st.name] = (strategyActualMap[st.name] || 0) + st.valueTwd;
  });
  strategyActualMap['現金'] = posInvestCashTwd;

  return {
    metrics: m,
    usdTwd,
    holdingsCount: holdings.length,
    uniqueTickersCount: consolidatedTickers.length,
    totalExposureTwd,
    investEquityTwd,
    rawInvestCashTwd,
    posInvestCashTwd,
    bankCashTwd,
    investNavTwd,
    totalNetWorthTwd,
    navDenom,
    holdingDenom,
    totalPledgeLoanTwd,
    totalPledgedCollateralTwd,
    overallPledgeRatio,
    overallMarginRatio,
    healthChecks,
    marketItems,
    ccyItems,
    consolidatedTickers,
    sectorItems,
    strategyItems,
    brokerItems,
    tradeTypeItems,
    computeStress,
    rebalBaseTwd,
    assetActualMap,
    strategyActualMap,
  };
}

function renderXrayChartCanvas(canvasId, chartKey, type, labels, values, colors, totalForPct, isHorizontalBar = false) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  if (typeof window.Chart === 'undefined') {
    const wrap = canvas.parentElement;
    if (wrap) {
      wrap.innerHTML = '<div class="empty-state" style="padding:24px 10px;">離線模式無法載入 Chart.js CDN，下方仍提供完整數據與長條排行。</div>';
    }
    return;
  }

  const tokens = getXrayThemeTokens();
  const isPrivacy = Boolean(state.privacyMode);

  if (state.xray.charts[chartKey]) {
    try { state.xray.charts[chartKey].destroy(); } catch (_) {}
  }

  if (type === 'doughnut') {
    state.xray.charts[chartKey] = new window.Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: colors,
          borderColor: tokens.bgCard,
          borderWidth: 2,
          hoverOffset: 5,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: tokens.textSecondary,
              boxWidth: 10,
              boxHeight: 10,
              padding: 10,
              font: { size: 11, weight: '600' },
            },
          },
          tooltip: {
            callbacks: {
              label(ctx) {
                const raw = Number(ctx.raw) || 0;
                const pct = totalForPct > 0 ? (raw / totalForPct) * 100 : 0;
                const amtStr = isPrivacy ? '****' : formatCurrencyTwd(raw);
                return ` ${ctx.label}：${amtStr} (${pct.toFixed(1)}%)`;
              },
            },
          },
        },
      },
    });
  } else {
    state.xray.charts[chartKey] = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: colors,
          borderRadius: 6,
          barThickness: 16,
        }],
      },
      options: {
        indexAxis: isHorizontalBar ? 'y' : 'x',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const pct = Number(ctx.raw) || 0;
                const rawVal = totalForPct > 0 ? (pct / 100) * totalForPct : 0;
                const amtStr = isPrivacy ? '****' : formatCurrencyTwd(rawVal);
                return ` 佔總持倉 ${pct.toFixed(1)}%（${amtStr}）`;
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: {
              color: tokens.textMuted,
              font: { size: 11 },
              callback: (v) => `${v}%`,
            },
            grid: { color: tokens.border },
          },
          y: {
            ticks: {
              color: tokens.textPrimary,
              font: { size: 11, weight: '600' },
            },
            grid: { display: false },
          },
        },
      },
    });
  }
}

function renderXrayRankRowHtml({
  name,
  subName = '',
  swatchColor = '#38bdf8',
  valueTwd = 0,
  pctHoldings = 0,
  pctNav = 0,
  pctBar = null,
  extraBadgesHtml = '',
  extraRightHtml = '',
  expandKey = '',
  isExpanded = false,
  expandedContentHtml = '',
  holdPctLabel = '持倉',
}) {
  const barWidth = Math.min(100, Math.max(2, pctBar !== null ? pctBar : pctHoldings));
  const expandAttrs = expandKey ? `data-xray-toggle-ticker="${escapeHtml(expandKey)}"` : '';
  return `
    <div class="xray-rank-item ${expandKey ? 'is-expandable' : ''}" ${expandAttrs}>
      <div class="xray-rank-top">
        <div class="xray-rank-name-wrap">
          <span class="xray-color-swatch" style="background:${swatchColor};"></span>
          <span class="xray-rank-name">${escapeHtml(name)}</span>
          ${subName ? `<span class="xray-rank-subname">${escapeHtml(subName)}</span>` : ''}
          ${extraBadgesHtml}
        </div>
        <div class="xray-rank-metrics num">
          <span class="xray-metric-chip"><strong>${mMoney(formatCompactTwd(valueTwd))}</strong></span>
          <span class="xray-metric-chip">${escapeHtml(holdPctLabel)} <strong>${pctHoldings.toFixed(1)}%</strong></span>
          <span class="xray-metric-chip">淨值 <strong>${pctNav.toFixed(1)}%</strong></span>
          ${extraRightHtml}
          ${expandKey ? `<span class="xray-health-caret">${isExpanded ? '▴' : '▾'}</span>` : ''}
        </div>
      </div>
      <div class="xray-rank-bar-track">
        <div class="xray-rank-bar-fill" style="width:${barWidth.toFixed(1)}%;background:${swatchColor};"></div>
      </div>
      ${isExpanded && expandedContentHtml ? expandedContentHtml : ''}
    </div>
  `;
}

function renderXrayHealthCard(xray) {
  const el = document.getElementById('xray-card-health');
  if (!el) return;

  const greenCnt = xray.healthChecks.filter((c) => c.light === 'green').length;
  const yellowCnt = xray.healthChecks.filter((c) => c.light === 'yellow').length;
  const redCnt = xray.healthChecks.filter((c) => c.light === 'red').length;

  el.innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">🩺 卡片 A：健康度總覽與風險警示燈</h2>
        <p class="card-subtitle">即時自動診斷 5 項風險指標，點擊任一項目展開白話解析</p>
      </div>
      <div class="xray-health-summary-row">
        <span class="xray-light-badge is-green">🟢 ${greenCnt}</span>
        <span class="xray-light-badge is-yellow">🟡 ${yellowCnt}</span>
        <span class="xray-light-badge is-red">🔴 ${redCnt}</span>
      </div>
    </div>
    <div class="xray-health-grid">
      ${xray.healthChecks.map((c) => {
        const isOpen = Boolean(state.xray.expandedHealth[c.key]);
        return `
          <button type="button" class="xray-health-item is-${c.light}" data-xray-health-toggle="${escapeHtml(c.key)}" title="${escapeHtml(c.explain)}">
            <div class="xray-health-head">
              <div class="xray-health-left">
                <span class="xray-light-dot is-${c.light}"></span>
                <span class="xray-health-name">${escapeHtml(c.name)}</span>
              </div>
              <div class="xray-health-right">
                <span class="xray-health-val num">${escapeHtml(c.valueText)}</span>
                <span class="xray-light-badge is-${c.light}">${escapeHtml(c.badge)}</span>
              </div>
            </div>
            <div class="xray-health-sub">
              <span>${escapeHtml(c.subText)}</span>
              <span class="xray-health-caret">${isOpen ? '收合 ▴' : '說明 ▾'}</span>
            </div>
            ${isOpen ? `<div class="xray-health-explain">${escapeHtml(c.explain)}</div>` : ''}
          </button>
        `;
      }).join('')}
    </div>
  `;
}

function renderXrayDistributionCard(xray) {
  const el = document.getElementById('xray-card-distribution');
  if (!el) return;

  destroyXrayCharts();

  const dims = [
    { key: 'market_ccy', label: '市場與幣別' },
    { key: 'concentration', label: '標的集中度' },
    { key: 'sector', label: '產業與類別' },
    { key: 'strategy', label: '策略分佈' },
    { key: 'broker_type', label: '券商與資產別' },
  ];
  const activeDim = state.xray.activeDim || 'market_ccy';
  const fxNote = `USD/TWD ${xray.usdTwd.toFixed(2)}`;

  let bodyHtml = '';
  const postDrawJobs = [];

  if (xray.holdingsCount === 0 && xray.posInvestCashTwd <= 0) {
    bodyHtml = '<div class="empty-state">尚未建立持股或投資現金資料，請先至「庫存與帳戶」新增部位。</div>';
  } else if (activeDim === 'market_ccy') {
    bodyHtml = `
      <div class="xray-charts-grid is-dual">
        <div class="xray-chart-box">
          <div class="xray-chart-title-row">
            <span class="xray-chart-title">市場與部位結構</span>
            <span class="xray-chart-note num">${escapeHtml(fxNote)}</span>
          </div>
          <div class="xray-canvas-wrap"><canvas id="xray-chart-market"></canvas></div>
        </div>
        <div class="xray-chart-box">
          <div class="xray-chart-title-row">
            <span class="xray-chart-title">幣別曝險比例（TWD vs. USD）</span>
            <span class="xray-chart-note">含複委託美股曝險</span>
          </div>
          <div class="xray-canvas-wrap"><canvas id="xray-chart-ccy"></canvas></div>
        </div>
      </div>
      <div class="xray-rank-section-title">
        <span>市場結構明細（按佔比排序）</span>
        <span class="num">名稱｜市值｜佔總部位%｜佔淨值%</span>
      </div>
      <div class="xray-rank-list">
        ${xray.marketItems.map((it) => renderXrayRankRowHtml({
          name: it.name,
          swatchColor: it.color,
          valueTwd: it.valueTwd,
          pctHoldings: it.pctOfGroup,
          pctNav: it.pctOfNav,
          holdPctLabel: '部位',
        })).join('')}
      </div>
      <div class="xray-rank-section-title">
        <span>幣別曝險明細（統一以最新匯率折算台幣）</span>
        <span class="num">${escapeHtml(fxNote)}</span>
      </div>
      <div class="xray-rank-list">
        ${xray.ccyItems.map((it) => renderXrayRankRowHtml({
          name: it.name,
          swatchColor: it.color,
          valueTwd: it.valueTwd,
          pctHoldings: it.pctOfGroup,
          pctNav: it.pctOfNav,
          holdPctLabel: '幣別',
        })).join('')}
      </div>
    `;
    const mTotal = xray.marketItems.reduce((s, x) => s + x.valueTwd, 0);
    const cTotal = xray.ccyItems.reduce((s, x) => s + x.valueTwd, 0);
    postDrawJobs.push(() => {
      renderXrayChartCanvas(
        'xray-chart-market', 'market', 'doughnut',
        xray.marketItems.map((x) => x.name),
        xray.marketItems.map((x) => Math.round(x.valueTwd)),
        xray.marketItems.map((x) => x.color),
        mTotal
      );
      renderXrayChartCanvas(
        'xray-chart-ccy', 'ccy', 'doughnut',
        xray.ccyItems.map((x) => x.name),
        xray.ccyItems.map((x) => Math.round(x.valueTwd)),
        xray.ccyItems.map((x) => x.color),
        cTotal
      );
    });
  } else if (activeDim === 'concentration') {
    const top10 = xray.consolidatedTickers.slice(0, 10);
    bodyHtml = `
      <div class="xray-charts-grid">
        <div class="xray-chart-box">
          <div class="xray-chart-title-row">
            <span class="xray-chart-title">跨券商合併 Top ${top10.length} 標的集中度（佔總持倉 %）</span>
            <span class="xray-chart-note">點擊下方標籤可切換「大盤ETF／個股」</span>
          </div>
          <div class="xray-canvas-wrap is-bar"><canvas id="xray-chart-top10"></canvas></div>
        </div>
      </div>
      <div class="xray-rank-section-title">
        <span>全部合併標的（共 ${xray.consolidatedTickers.length} 檔，點擊展開各券商分佈）</span>
        <span class="num">${escapeHtml(fxNote)}</span>
      </div>
      <div class="xray-rank-list">
        ${xray.consolidatedTickers.map((tk, idx) => {
          const isExp = Boolean(state.xray.expandedTickers[tk.symbol]);
          const swatch = tk.isBroadEtf ? '#38bdf8' : XRAY_PALETTE[idx % XRAY_PALETTE.length];
          const typeBadge = tk.isDeriv
            ? '<span class="badge badge-deriv">衍生品</span>'
            : `<button type="button" class="xray-etf-toggle-btn ${tk.isBroadEtf ? 'is-etf' : ''}" data-xray-toggle-broad-etf="${escapeHtml(tk.symbol)}" title="點擊切換是否視為大盤／分散型 ETF">${tk.isBroadEtf ? '大盤ETF' : '個股'} ↻</button>`;
          const multiBrokerBadge = tk.lots.length > 1
            ? `<span class="badge badge-neutral">跨 ${new Set(tk.lots.map((l) => l.broker)).size} 帳戶</span>`
            : '';

          const expandedHtml = `
            <div class="xray-sub-brokers">
              ${tk.lots.map((lot) => {
                const shareRatio = tk.totalShares > 0 ? (lot.shares / tk.totalShares) * 100 : 100;
                const valRatio = tk.marketValueTwd > 0 ? (lot.marketValueTwd / tk.marketValueTwd) * 100 : 100;
                const qtyText = state.privacyMode
                  ? `張數比例 ${shareRatio.toFixed(1)}%`
                  : `${formatSharesDisplay(lot.shares, tk.isUS)}（${shareRatio.toFixed(1)}%）`;
                return `
                  <div class="xray-sub-broker-row num">
                    <span>
                      <strong>${escapeHtml(lot.broker)}</strong>
                      <span class="badge badge-spot" style="margin-left:4px;">${escapeHtml(lot.tradeType)}</span>
                      ${lot.isPledged ? '<span class="badge badge-pledge" style="margin-left:3px;">質押</span>' : ''}
                    </span>
                    <span>${escapeHtml(qtyText)} ｜ <strong>${mMoney(formatCompactTwd(lot.marketValueTwd))}</strong> (${valRatio.toFixed(1)}%)</span>
                  </div>
                `;
              }).join('')}
            </div>
          `;

          return renderXrayRankRowHtml({
            name: tk.symbol,
            subName: tk.name,
            swatchColor: swatch,
            valueTwd: tk.marketValueTwd,
            pctHoldings: tk.pctOfHoldings,
            pctNav: tk.pctOfNav,
            extraBadgesHtml: `${typeBadge}${multiBrokerBadge}`,
            expandKey: tk.symbol,
            isExpanded: isExp,
            expandedContentHtml: expandedHtml,
          });
        }).join('')}
      </div>
    `;
    postDrawJobs.push(() => {
      renderXrayChartCanvas(
        'xray-chart-top10', 'top10', 'bar',
        top10.map((t) => `${t.symbol} ${t.name.slice(0, 6)}`),
        top10.map((t) => Number(t.pctOfHoldings.toFixed(2))),
        top10.map((t, i) => (t.isBroadEtf ? '#38bdf8' : XRAY_PALETTE[i % XRAY_PALETTE.length])),
        xray.totalExposureTwd,
        true
      );
    });
  } else if (activeDim === 'sector') {
    bodyHtml = `
      <div class="xray-charts-grid">
        <div class="xray-chart-box">
          <div class="xray-chart-title-row">
            <span class="xray-chart-title">產業與類別分佈（整合 5_類股與成分股 ＋ 美股字典）</span>
            <span class="xray-chart-note num">${escapeHtml(fxNote)}</span>
          </div>
          <div class="xray-canvas-wrap"><canvas id="xray-chart-sector"></canvas></div>
        </div>
      </div>
      <div class="xray-rank-section-title">
        <span>類別佔比排行（按佔比排序）</span>
        <span class="num">名稱｜市值｜佔總持倉%｜佔淨值%</span>
      </div>
      <div class="xray-rank-list">
        ${xray.sectorItems.map((it) => renderXrayRankRowHtml({
          name: it.name,
          subName: `${it.symbolCount} 檔`,
          swatchColor: it.color,
          valueTwd: it.valueTwd,
          pctHoldings: it.pctOfHoldings,
          pctNav: it.pctOfNav,
        })).join('')}
      </div>
      <div class="xray-rank-section-title" style="margin-top:14px;">
        <span>各標的分類標籤（點擊分類標籤可手動覆寫自訂分類）</span>
        <span>儲存於本機</span>
      </div>
      <div class="xray-holding-cat-editor-list">
        ${xray.consolidatedTickers.map((tk) => `
          <div class="xray-holding-cat-row">
            <div style="min-width:0;">
              <strong>${escapeHtml(tk.symbol)}</strong>
              <span class="text-muted" style="margin-left:5px;">${escapeHtml(tk.name)}</span>
              <span class="text-muted num" style="margin-left:6px;">${tk.pctOfHoldings.toFixed(1)}%</span>
            </div>
            <button type="button" class="xray-cat-chip-btn ${tk.isCustomCategory ? 'is-custom' : ''}" data-xray-edit-cat="${escapeHtml(tk.symbol)}" title="點擊手動修改分類">
              ${escapeHtml(tk.category)} ✎
            </button>
          </div>
        `).join('')}
      </div>
    `;
    postDrawJobs.push(() => {
      renderXrayChartCanvas(
        'xray-chart-sector', 'sector', 'doughnut',
        xray.sectorItems.map((x) => x.name),
        xray.sectorItems.map((x) => Math.round(x.valueTwd)),
        xray.sectorItems.map((x) => x.color),
        xray.totalExposureTwd
      );
    });
  } else if (activeDim === 'strategy') {
    bodyHtml = `
      <div class="xray-charts-grid">
        <div class="xray-chart-box">
          <div class="xray-chart-title-row">
            <span class="xray-chart-title">策略資金分佈與未實現報酬</span>
            <span class="xray-chart-note num">${escapeHtml(fxNote)}</span>
          </div>
          <div class="xray-canvas-wrap"><canvas id="xray-chart-strategy"></canvas></div>
        </div>
      </div>
      <div class="xray-rank-section-title">
        <span>各策略統計（含加權平均未實現報酬率）</span>
        <span class="num">市值｜持倉%｜淨值%｜均報酬%</span>
      </div>
      <div class="xray-rank-list">
        ${xray.strategyItems.map((it) => {
          const retCls = it.avgReturnPct > 0 ? 'text-up' : it.avgReturnPct < 0 ? 'text-down' : 'text-muted';
          return renderXrayRankRowHtml({
            name: it.name,
            subName: `${it.count} 筆部位`,
            swatchColor: it.color,
            valueTwd: it.valueTwd,
            pctHoldings: it.pctOfHoldings,
            pctNav: it.pctOfNav,
            extraRightHtml: `<span class="xray-metric-chip">報酬 <strong class="${retCls}">${formatSignedPct(it.avgReturnPct)}</strong></span>`,
          });
        }).join('')}
      </div>
    `;
    postDrawJobs.push(() => {
      renderXrayChartCanvas(
        'xray-chart-strategy', 'strategy', 'doughnut',
        xray.strategyItems.map((x) => x.name),
        xray.strategyItems.map((x) => Math.round(x.valueTwd)),
        xray.strategyItems.map((x) => x.color),
        xray.totalExposureTwd
      );
    });
  } else {
    // broker_type
    const bTotal = xray.brokerItems.reduce((s, x) => s + x.valueTwd, 0);
    bodyHtml = `
      <div class="xray-charts-grid is-dual">
        <div class="xray-chart-box">
          <div class="xray-chart-title-row">
            <span class="xray-chart-title">各券商／帳戶總資產佔比</span>
            <span class="xray-chart-note num">${escapeHtml(fxNote)}</span>
          </div>
          <div class="xray-canvas-wrap"><canvas id="xray-chart-broker"></canvas></div>
        </div>
        <div class="xray-chart-box">
          <div class="xray-chart-title-row">
            <span class="xray-chart-title">交易結構（現股／質押／融資／期權）</span>
            <span class="xray-chart-note">依持股曝險市值</span>
          </div>
          <div class="xray-canvas-wrap"><canvas id="xray-chart-tradetype"></canvas></div>
        </div>
      </div>
      <div class="xray-rank-section-title">
        <span>各券商／帳戶總資產排行</span>
        <span class="num">總資產｜帳戶佔比%｜佔投資淨值%</span>
      </div>
      <div class="xray-rank-list">
        ${xray.brokerItems.map((it) => renderXrayRankRowHtml({
          name: it.name,
          subName: it.subLabel,
          swatchColor: it.color,
          valueTwd: it.valueTwd,
          pctHoldings: it.pctOfGroup,
          pctNav: it.pctOfNav,
          holdPctLabel: '資產',
        })).join('')}
      </div>
      <div class="xray-rank-section-title">
        <span>部位結構明細（現股／質押中／融資／期權）</span>
        <span class="num">市值｜佔總持倉%｜佔投資淨值%</span>
      </div>
      <div class="xray-rank-list">
        ${xray.tradeTypeItems.map((it) => renderXrayRankRowHtml({
          name: it.name,
          swatchColor: it.color,
          valueTwd: it.valueTwd,
          pctHoldings: it.pctOfHoldings,
          pctNav: it.pctOfNav,
        })).join('')}
      </div>
    `;
    postDrawJobs.push(() => {
      renderXrayChartCanvas(
        'xray-chart-broker', 'broker', 'doughnut',
        xray.brokerItems.map((x) => x.name),
        xray.brokerItems.map((x) => Math.round(x.valueTwd)),
        xray.brokerItems.map((x) => x.color),
        bTotal
      );
      renderXrayChartCanvas(
        'xray-chart-tradetype', 'tradetype', 'doughnut',
        xray.tradeTypeItems.map((x) => x.name),
        xray.tradeTypeItems.map((x) => Math.round(x.valueTwd)),
        xray.tradeTypeItems.map((x) => x.color),
        xray.totalExposureTwd
      );
    });
  }

  el.innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">🍩 卡片 B：多維度配置分佈切換器</h2>
        <p class="card-subtitle">由高到低排序呈現市值、佔總持倉% 與佔投資淨值%（匯率 ${escapeHtml(fxNote)}）</p>
      </div>
    </div>
    <div class="xray-dim-pills" role="tablist" aria-label="配置分析維度">
      ${dims.map((d) => `
        <button type="button" class="pill-btn ${activeDim === d.key ? 'active' : ''}" data-xray-dim="${d.key}" role="tab" aria-selected="${activeDim === d.key ? 'true' : 'false'}">${d.label}</button>
      `).join('')}
    </div>
    ${bodyHtml}
  `;

  postDrawJobs.forEach((fn) => fn());
}

function buildXrayStressOutputHtml(xray, dropPct) {
  const sim = xray.computeStress(dropPct);
  const levBefore = xray.metrics.leverageRatio || 0;
  const ampRatio = dropPct > 0 ? Math.abs(sim.actualNavDropPct) / dropPct : levBefore;
  const levStr = Number.isFinite(sim.simLeverage) ? `${sim.simLeverage.toFixed(2)}x` : '爆倉 (∞)';
  const levCls = !Number.isFinite(sim.simLeverage) || sim.simLeverage > 1.6 ? 'text-danger' : sim.simLeverage > 1.2 ? 'text-warn' : 'text-primary';
  const navDropCls = sim.actualNavDropPct <= -30 ? 'text-danger' : sim.actualNavDropPct < 0 ? 'text-down' : '';

  let pledgeBoxHtml = '';
  if (sim.totalPledgeLoanTwd > 0 && sim.simPledgeRatio !== null) {
    const pBadge = sim.simPledgeLight === 'red'
      ? '🚨 追繳警報（< 130%）'
      : sim.simPledgeLight === 'yellow'
        ? '⚠️ 維持率警戒（< 140%）'
        : '✅ 維持率安全（>= 140%）';
    const topupHtml = sim.simPledgeRatio < 166
      ? `<div>若要將維持率拉回 <strong>166%</strong>：需補繳現金還款 <strong class="num text-warn">${mMoney(formatCurrencyTwd(sim.pledgeRepayCashTo166))}</strong>，或補提等值擔保品 <strong class="num text-primary">${mMoney(formatCurrencyTwd(sim.pledgeAddCollateralTo166))}</strong>。</div>`
      : '<div>下跌後仍高於 <strong>166%</strong> 安全水位，無需補繳現金或擔保品。</div>';

    pledgeBoxHtml = `
      <div class="xray-stress-pledge-box is-${sim.simPledgeLight}">
        <div class="xray-stress-pledge-head">
          <strong>🏦 質押擔保維持率壓力模擬</strong>
          <span class="xray-light-badge is-${sim.simPledgeLight} num">${sim.simPledgeRatio.toFixed(1)}% · ${pBadge}</span>
        </div>
        <div class="xray-stress-pledge-detail">
          <div>質押擔保品下跌後市值 <strong class="num">${mMoney(formatCompactTwd(sim.simPledgedCollateralTwd))}</strong> ÷ 質押借款 <strong class="num">${mMoney(formatCompactTwd(sim.totalPledgeLoanTwd))}</strong> = <strong class="num">${sim.simPledgeRatio.toFixed(1)}%</strong></div>
          ${topupHtml}
        </div>
      </div>
    `;
  } else {
    pledgeBoxHtml = `
      <div class="xray-stress-pledge-box is-green">
        <div class="xray-stress-pledge-head">
          <strong>🏦 質押擔保維持率壓力模擬</strong>
          <span class="xray-light-badge is-green">無質押借款</span>
        </div>
        <div class="xray-stress-pledge-detail">目前帳戶無質押借款餘額，股災情境下無質押追繳風險。${sim.simMarginRatio !== null ? `（融資整戶模擬維持率：<strong class="num">${sim.simMarginRatio.toFixed(1)}%</strong>）` : ''}</div>
      </div>
    `;
  }

  return `
    <div class="xray-stress-kpi-grid">
      <div class="xray-stress-kpi">
        <div class="xray-stress-kpi-label">預估帳面虧損金額</div>
        <div class="xray-stress-kpi-val num text-down">${mMoney(formatSignedCurrencyTwd(sim.simLossTwd))}</div>
        <div class="xray-stress-kpi-sub">${sim.hasShortPositions ? '已計入空單避險對沖' : `全部持倉同跌 -${sim.dropPct}%`}</div>
      </div>
      <div class="xray-stress-kpi">
        <div class="xray-stress-kpi-label">剩餘投資部位淨值</div>
        <div class="xray-stress-kpi-val num ${sim.simInvestNavTwd <= 0 ? 'text-danger' : ''}">${mMoney(formatCompactTwd(sim.simInvestNavTwd))}</div>
        <div class="xray-stress-kpi-sub num">原淨值 ${mMoney(formatCompactTwd(xray.investNavTwd))}</div>
      </div>
      <div class="xray-stress-kpi">
        <div class="xray-stress-kpi-label">實際淨值跌幅（含槓桿放大）</div>
        <div class="xray-stress-kpi-val num ${navDropCls}">${formatSignedPct(sim.actualNavDropPct)}</div>
        <div class="xray-stress-kpi-sub num">${levBefore > 1.02 ? `槓桿放大約 ${ampRatio.toFixed(2)} 倍` : '無槓桿放大效應'}</div>
      </div>
      <div class="xray-stress-kpi">
        <div class="xray-stress-kpi-label">下跌後預估新槓桿</div>
        <div class="xray-stress-kpi-val num ${levCls}">${levStr}</div>
        <div class="xray-stress-kpi-sub num">目前槓桿 ${levBefore.toFixed(2)}x</div>
      </div>
    </div>
    ${pledgeBoxHtml}
  `;
}

function renderXrayStressCard(xray) {
  const el = document.getElementById('xray-card-stress');
  if (!el) return;
  const drop = state.xray.stressDropPct;
  const presets = [10, 20, 30, 40];

  el.innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">🌪️ 卡片 C：股災壓力測試模擬器</h2>
        <p class="card-subtitle">拖動滑桿或點選跌幅情境，即時估算槓桿淨值回撤與質押追繳缺口</p>
      </div>
      <span class="xray-fx-pill num">USD/TWD ${xray.usdTwd.toFixed(2)}</span>
    </div>
    <div class="xray-stress-presets">
      ${presets.map((p) => `
        <button type="button" class="pill-btn ${drop === p ? 'active' : ''}" data-xray-stress-preset="${p}">-${p}%</button>
      `).join('')}
      <button type="button" class="pill-btn ${drop === 0 ? 'active' : ''}" data-xray-stress-preset="0">0% 現況</button>
    </div>
    <div class="xray-stress-slider-box">
      <div class="xray-stress-slider-head">
        <span>假設全部持倉同步下跌幅度</span>
        <strong id="xray-stress-drop-readout" class="xray-stress-drop-readout num">-${drop}%</strong>
      </div>
      <input id="xray-stress-slider" type="range" min="0" max="50" step="1" value="${drop}" class="xray-stress-range" aria-label="模擬下跌幅度百分比" />
      <div class="xray-stress-ticks num">
        <span>0%</span><span>-10%</span><span>-20%</span><span>-30%</span><span>-40%</span><span>-50%</span>
      </div>
    </div>
    <div id="xray-stress-output">
      ${buildXrayStressOutputHtml(xray, drop)}
    </div>
  `;
}

function updateXrayStressReadoutOnly(dropPct) {
  state.xray.stressDropPct = Math.min(50, Math.max(0, Number(dropPct) || 0));
  const readout = document.getElementById('xray-stress-drop-readout');
  if (readout) readout.textContent = `-${state.xray.stressDropPct}%`;
  document.querySelectorAll('[data-xray-stress-preset]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.xrayStressPreset) === state.xray.stressDropPct);
  });
  const out = document.getElementById('xray-stress-output');
  if (out) {
    const xray = computePortfolioXrayData();
    out.innerHTML = buildXrayStressOutputHtml(xray, state.xray.stressDropPct);
  }
}

function getRebalanceRowsAndTargets(xray, cfg) {
  const mode = cfg.mode === 'strategy' ? 'strategy' : 'asset';
  const base = xray.rebalBaseTwd;
  let keys = [];
  let actualMap = {};
  let targetMap = {};

  if (mode === 'asset') {
    keys = ['台股', '美股', '債券避險', '現金'];
    actualMap = xray.assetActualMap;
    targetMap = cfg.assetTargets || {};
  } else {
    keys = Object.keys(xray.strategyActualMap);
    if (!keys.includes('現金')) keys.push('現金');
    actualMap = xray.strategyActualMap;
    targetMap = cfg.strategyTargets || {};
    // 若尚未設定過策略目標，預設以目前實際比例四捨五入（且合計 100%）初始化
    const hasAnySaved = keys.some((k) => Number.isFinite(Number(targetMap[k])));
    if (!hasAnySaved && keys.length > 0) {
      let rem = 100;
      keys.forEach((k, idx) => {
        if (idx === keys.length - 1) {
          targetMap[k] = Math.max(0, rem);
        } else {
          const pct = base > 0 ? Math.round(((actualMap[k] || 0) / base) * 100) : Math.floor(100 / keys.length);
          targetMap[k] = Math.min(rem, Math.max(0, pct));
          rem -= targetMap[k];
        }
      });
      cfg.strategyTargets = targetMap;
      saveXrayRebalanceConfig(cfg);
    }
  }

  let targetSum = 0;
  const rows = keys.map((k) => {
    const actualVal = Math.max(0, actualMap[k] || 0);
    const actualPct = base > 0 ? (actualVal / base) * 100 : 0;
    const rawTarget = Number(targetMap[k]);
    const targetPct = Number.isFinite(rawTarget) ? Math.max(0, rawTarget) : 0;
    targetSum += targetPct;
    const devPct = actualPct - targetPct;
    const targetVal = base * (targetPct / 100);
    const adjustTwd = targetVal - actualVal; // >0 需加碼, <0 需減碼
    return { key: k, actualVal, actualPct, targetPct, devPct, targetVal, adjustTwd };
  });

  // 不賣出既有持股的新資金投入分配演算法
  const newCash = Math.max(0, Number(cfg.newCashInput) || 0);
  const newTotal = base + newCash;
  const needs = rows.map((r) => Math.max(0, newTotal * (r.targetPct / 100) - r.actualVal));
  const sumNeed = needs.reduce((s, v) => s + v, 0);

  const allocations = rows.map((r, idx) => {
    let alloc = 0;
    if (newCash > 0) {
      if (sumNeed > 0) {
        alloc = newCash * (needs[idx] / sumNeed);
      } else if (targetSum > 0) {
        alloc = newCash * (r.targetPct / targetSum);
      }
    }
    const postVal = r.actualVal + alloc;
    const postPct = newTotal > 0 ? (postVal / newTotal) * 100 : 0;
    return {
      key: r.key,
      allocTwd: Math.round(alloc),
      shareOfNewCashPct: newCash > 0 ? (alloc / newCash) * 100 : 0,
      postPct,
      targetPct: r.targetPct,
    };
  });

  return { mode, base, targetSum: roundTo(targetSum, 1), rows, newCash, allocations };
}

function buildXrayRebalDynamicParts(xray, cfg) {
  const rb = getRebalanceRowsAndTargets(xray, cfg);
  const sumDiff = roundTo(rb.targetSum - 100, 1);
  const isSumOk = Math.abs(sumDiff) < 0.05;

  const sumStatusHtml = isSumOk
    ? `<span class="xray-sum-status is-ok num">✅ 目標總和 ${rb.targetSum.toFixed(0)}%</span>`
    : `<span class="xray-sum-status is-err num">⚠️ 目標總和 ${rb.targetSum.toFixed(1)}%（${sumDiff > 0 ? '+' : ''}${sumDiff.toFixed(1)}%）</span>
       <button type="button" class="btn btn-secondary btn-xs" data-xray-rebal-normalize="1">自動補齊 100%</button>`;

  const newCashRowsHtml = rb.newCash <= 0
    ? '<div class="empty-state" style="padding:12px;">請輸入準備新投入的金額（NT$），系統將試算「免賣股」最佳分配。</div>'
    : rb.allocations
        .slice()
        .sort((a, b) => b.allocTwd - a.allocTwd)
        .map((a) => `
          <div class="xray-newcash-row">
            <div>
              <strong>${escapeHtml(a.key)}</strong>
              <span class="text-muted num" style="margin-left:6px;">投入後 ${a.postPct.toFixed(1)}%（目標 ${a.targetPct.toFixed(0)}%）</span>
            </div>
            <div class="num" style="text-align:right;">
              ${a.allocTwd > 0
                ? `<strong class="xray-action-under">+${mMoney(formatCurrencyTwd(a.allocTwd))}</strong> <span class="text-muted">(${a.shareOfNewCashPct.toFixed(1)}%)</span>`
                : '<span class="text-muted">暫緩投入 (0%)</span>'}
            </div>
          </div>
        `).join('');

  return { rb, sumStatusHtml, newCashRowsHtml, isSumOk };
}

function renderXrayRebalanceCard(xray) {
  const el = document.getElementById('xray-card-rebalance');
  if (!el) return;

  const cfg = loadXrayRebalanceConfig();
  state.xray.rebalanceMode = cfg.mode;
  state.xray.rebalanceNewCash = cfg.newCashInput;
  const { rb, sumStatusHtml, newCashRowsHtml } = buildXrayRebalDynamicParts(xray, cfg);

  el.innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">⚖️ 卡片 D：目標配置 vs. 實際配置「再平衡試算表」</h2>
        <p class="card-subtitle">自訂理想權重（本機儲存），即時算出偏離與「不賣股」新資金投入分配</p>
      </div>
      <span class="xray-fx-pill num">基準總額 ${mMoney(formatCompactTwd(rb.base))}</span>
    </div>

    <div class="xray-rebal-toolbar">
      <div class="segmented-row" role="tablist" aria-label="再平衡分類模式">
        <button type="button" class="seg-btn ${rb.mode === 'asset' ? 'active' : ''}" data-xray-rebal-mode="asset">市場／資產類</button>
        <button type="button" class="seg-btn ${rb.mode === 'strategy' ? 'active' : ''}" data-xray-rebal-mode="strategy">自訂策略類別</button>
      </div>
      <div id="xray-rebal-sum-wrap" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        ${sumStatusHtml}
      </div>
    </div>

    <div class="xray-rebal-table-wrap">
      <table class="xray-rebal-table">
        <thead>
          <tr>
            <th>類別</th>
            <th>目標 %</th>
            <th>目前實際 %</th>
            <th>偏離 (+/-%)</th>
            <th>建議調整金額 (NT$)</th>
          </tr>
        </thead>
        <tbody id="xray-rebal-tbody">
          ${rb.rows.map((r) => {
            const isOver = r.adjustTwd < -100;
            const isUnder = r.adjustTwd > 100;
            const actionCls = isOver ? 'xray-action-over' : isUnder ? 'xray-action-under' : 'text-muted';
            const actionText = isOver
              ? `減碼/暫緩投入 ${mMoney(formatSignedCurrencyTwd(r.adjustTwd))}`
              : isUnder
                ? `加碼/優先補齊 ${mMoney(formatSignedCurrencyTwd(r.adjustTwd))}`
                : '已達平衡';
            return `
              <tr data-xray-rebal-row="${escapeHtml(r.key)}">
                <td><strong>${escapeHtml(r.key)}</strong><div class="text-muted num" style="font-size:10.5px;">${mMoney(formatCompactTwd(r.actualVal))}</div></td>
                <td><span class="xray-target-cell-wrap"><input type="number" min="0" max="100" step="1" class="xray-target-input num" data-xray-target-key="${escapeHtml(r.key)}" value="${r.targetPct}" aria-label="${escapeHtml(r.key)}目標比例" /><span>%</span></span></td>
                <td class="num">${r.actualPct.toFixed(1)}%</td>
                <td class="num ${r.devPct > 0.5 ? 'xray-action-over' : r.devPct < -0.5 ? 'xray-action-under' : 'text-muted'}" data-xray-cell="dev">${formatSignedPct(r.devPct)}</td>
                <td class="num ${actionCls}" data-xray-cell="adj">${actionText}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>

    <div class="xray-newcash-box">
      <div class="xray-newcash-head">
        <div>
          <strong style="font-size:13px;">💵 新資金投入分配試算（不賣出既有持股）</strong>
          <div class="text-muted" style="font-size:11px;">優先將新資金導向低配類別，免交易稅費拉近目標比例</div>
        </div>
      </div>
      <div class="xray-newcash-input-row">
        <label for="xray-newcash-input" style="font-size:12px;font-weight:700;color:var(--text-secondary);">預計新投入 (NT$)</label>
        <input id="xray-newcash-input" type="number" min="0" step="1000" class="input-control input-control-sm num" value="${rb.newCash}" placeholder="例如：50000" />
        <button type="button" class="pill-btn pill-btn-xs" data-xray-newcash-preset="10000">+1萬</button>
        <button type="button" class="pill-btn pill-btn-xs" data-xray-newcash-preset="30000">+3萬</button>
        <button type="button" class="pill-btn pill-btn-xs" data-xray-newcash-preset="50000">+5萬</button>
        <button type="button" class="pill-btn pill-btn-xs" data-xray-newcash-preset="100000">+10萬</button>
      </div>
      <div id="xray-newcash-results" class="xray-newcash-result-list">
        ${newCashRowsHtml}
      </div>
    </div>
  `;
}

function updateXrayRebalanceInPlace() {
  const xray = computePortfolioXrayData();
  const cfg = loadXrayRebalanceConfig();
  const { rb, sumStatusHtml, newCashRowsHtml } = buildXrayRebalDynamicParts(xray, cfg);

  const sumWrap = document.getElementById('xray-rebal-sum-wrap');
  if (sumWrap) sumWrap.innerHTML = sumStatusHtml;

  rb.rows.forEach((r) => {
    const tr = document.querySelector(`[data-xray-rebal-row="${CSS.escape(r.key)}"]`);
    if (!tr) return;
    const devCell = tr.querySelector('[data-xray-cell="dev"]');
    const adjCell = tr.querySelector('[data-xray-cell="adj"]');
    if (devCell) {
      devCell.className = `num ${r.devPct > 0.5 ? 'xray-action-over' : r.devPct < -0.5 ? 'xray-action-under' : 'text-muted'}`;
      devCell.textContent = formatSignedPct(r.devPct);
    }
    if (adjCell) {
      const isOver = r.adjustTwd < -100;
      const isUnder = r.adjustTwd > 100;
      adjCell.className = `num ${isOver ? 'xray-action-over' : isUnder ? 'xray-action-under' : 'text-muted'}`;
      adjCell.textContent = isOver
        ? `減碼/暫緩投入 ${mMoney(formatSignedCurrencyTwd(r.adjustTwd))}`
        : isUnder
          ? `加碼/優先補齊 ${mMoney(formatSignedCurrencyTwd(r.adjustTwd))}`
          : '已達平衡';
    }
  });

  const newCashBox = document.getElementById('xray-newcash-results');
  if (newCashBox) newCashBox.innerHTML = newCashRowsHtml;
}

function buildXrayAiPromptPayload(xray, privacyOnlyPct = true) {
  const cfg = loadXrayRebalanceConfig();
  const rb = getRebalanceRowsAndTargets(xray, cfg);
  const stress20 = xray.computeStress(20);
  const stress30 = xray.computeStress(30);

  const fmtAmt = (twd) => (privacyOnlyPct ? '' : `｜${formatCurrencyTwd(twd)}`);

  const lines = [
    '你是一位精通台美股資產配置、ETF 與風險控管的資深投資顧問（CFP）。',
    '請根據以下我的投資組合 X-Ray 結構數據，提供專業、直接且可執行的深度配置健檢報告（繁體中文）：',
    '',
    '【1. 組合總覽與槓桿】',
    `- 匯率基準：USD/TWD ${xray.usdTwd.toFixed(2)}`,
    `- 持股檔數（跨券商合併）：${xray.uniqueTickersCount} 檔（共 ${xray.holdingsCount} 筆部位）`,
    `- 槓桿倍數：${(xray.metrics.leverageRatio || 0).toFixed(2)}x`,
    ...(privacyOnlyPct
      ? []
      : [
          `- 投資部位淨值：${formatCurrencyTwd(xray.investNavTwd)}`,
          `- 總持倉曝險市值：${formatCurrencyTwd(xray.totalExposureTwd)}`,
          `- 投資可用現金：${formatCurrencyTwd(xray.rawInvestCashTwd)}（銀行活存：${formatCurrencyTwd(xray.bankCashTwd)}）`,
        ]),
    ...(xray.overallPledgeRatio !== null
      ? [`- 質押借款整戶預估擔保維持率：${xray.overallPledgeRatio.toFixed(1)}%${privacyOnlyPct ? '' : `（借款 ${formatCurrencyTwd(xray.totalPledgeLoanTwd)}）`}`]
      : ['- 質押借款：無']),
    '',
    '【2. 五大健康度診斷】',
    ...xray.healthChecks.map((h) => `- ${h.name}：${h.valueText}（${h.badge}｜${h.subText}）`),
    '',
    '【3. 市場與幣別結構】',
    ...xray.marketItems.map((x) => `- ${x.name}：佔總部位 ${x.pctOfGroup.toFixed(1)}%（佔投資淨值 ${x.pctOfNav.toFixed(1)}%${fmtAmt(x.valueTwd)}）`),
    ...xray.ccyItems.map((x) => `- ${x.name}：${x.pctOfGroup.toFixed(1)}%${fmtAmt(x.valueTwd)}`),
    '',
    '【4. 跨券商合併前 12 大標的】',
    ...xray.consolidatedTickers.slice(0, 12).map((t, i) =>
      `${i + 1}. ${t.symbol} ${t.name} [${t.isBroadEtf ? '大盤ETF' : t.isDeriv ? '衍生品' : '個股'}｜${t.category}]：佔總持倉 ${t.pctOfHoldings.toFixed(1)}%｜佔淨值 ${t.pctOfNav.toFixed(1)}%｜報酬 ${formatSignedPct(t.pnlPct)}${fmtAmt(t.marketValueTwd)}`
    ),
    '',
    '【5. 產業與類別分佈】',
    ...xray.sectorItems.map((x) => `- ${x.name}（${x.symbolCount} 檔）：佔總持倉 ${x.pctOfHoldings.toFixed(1)}%${fmtAmt(x.valueTwd)}`),
    '',
    '【6. 策略分佈】',
    ...xray.strategyItems.map((x) => `- ${x.name}（${x.count} 筆）：佔總持倉 ${x.pctOfHoldings.toFixed(1)}%｜平均未實現報酬 ${formatSignedPct(x.avgReturnPct)}${fmtAmt(x.valueTwd)}`),
    '',
    '【7. 股災壓力測試摘要】',
    `- 持倉同跌 -20%：實際淨值跌幅 ${formatSignedPct(stress20.actualNavDropPct)}，新槓桿 ${Number.isFinite(stress20.simLeverage) ? `${stress20.simLeverage.toFixed(2)}x` : '爆倉'}${stress20.simPledgeRatio !== null ? `，質押維持率 ${stress20.simPledgeRatio.toFixed(1)}%` : ''}`,
    `- 持倉同跌 -30%：實際淨值跌幅 ${formatSignedPct(stress30.actualNavDropPct)}，新槓桿 ${Number.isFinite(stress30.simLeverage) ? `${stress30.simLeverage.toFixed(2)}x` : '爆倉'}${stress30.simPledgeRatio !== null ? `，質押維持率 ${stress30.simPledgeRatio.toFixed(1)}%` : ''}`,
    '',
    `【8. 目標配置偏離（模式：${rb.mode === 'asset' ? '市場／資產類' : '自訂策略'}）】`,
    ...rb.rows.map((r) => `- ${r.key}：目標 ${r.targetPct}% vs. 實際 ${r.actualPct.toFixed(1)}%（偏離 ${formatSignedPct(r.devPct)}）`),
    '',
    '請針對以上資料，提供包含以下 4 個面向的深度分析：',
    '1. 整體配置評分（0~100分）與投資風格定位',
    '2. 3 個最明顯的結構優勢',
    '3. 3 個潛在風險盲點（特別檢視台美科技／半導體重疊、匯率曝險、單一市場與槓桿／質押維持率風險）',
    '4. 具體可執行的再平衡與資金調整建議（短中期優先順序）',
  ];

  return lines.join('\n');
}

function redactMoneyIfPrivacy(text) {
  const s = String(text || '');
  if (!state.privacyMode) return s;
  return s.replace(/(?:NT\$|US\$|\$)\s*[+-]?[\d,]+(?:\.\d+)?(?:萬|億)?/gi, '****');
}

async function runXrayGeminiCheckup() {
  const apiKey = getGeminiApiKey();
  const model = getGeminiModel();
  if (!apiKey) {
    state.xray.aiError = '尚未設定 Gemini API Key，請先點擊右上角「設定」填入 Key，或改用右側「📋 複製結構化數據（免 API 模式）」。';
    renderXrayAiCard(computePortfolioXrayData());
    return;
  }

  const xray = computePortfolioXrayData();
  const privacyOnlyPct = Boolean(state.xray.aiPrivacyOnlyPct);
  const dataPrompt = buildXrayAiPromptPayload(xray, privacyOnlyPct);

  const jsonInstruction = [
    dataPrompt,
    '',
    '請嚴格回傳 JSON 物件（不要加入任何 Markdown 程式碼框），欄位格式如下：',
    '{',
    '  "score": 80,',
    '  "profileTitle": "一句話投資風格定位（例如：積極成長型・科技偏重）",',
    '  "summary": "2~3 句整體配置總評",',
    '  "strengths": [',
    '    { "title": "優勢標題", "detail": "具體數據與說明" }',
    '  ],',
    '  "blindSpots": [',
    '    { "title": "風險盲點標題", "severity": "high | medium | low", "detail": "具體風險分析（含台美科技重疊、匯率、槓桿等）" }',
    '  ],',
    '  "actionPlan": [',
    '    { "step": "執行建議標題", "detail": "具體步驟與優先順序" }',
    '  ]',
    '}',
    '其中 strengths 需 3 項、blindSpots 需 3 項、actionPlan 需 3~4 項。',
  ].join('\n');

  state.xray.aiLoading = true;
  state.xray.aiError = '';
  renderXrayAiCard(xray);

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 45000) : null;

  try {
    const cleanKey = cleanAndValidateGeminiApiKey(apiKey);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
    let resp;
    try {
      resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          contents: [{ parts: [{ text: jsonInstruction }] }],
          generationConfig: {
            temperature: 0.25,
            responseMimeType: 'application/json',
          },
        }),
      });
    } catch (fetchErr) {
      throw diagnoseGeminiFetchError(fetchErr, model);
    }

    const rawBody = await resp.text();
    const json = safeJsonParse(rawBody, null);
    if (!resp.ok) {
      const apiMsg = (json && json.error && json.error.message) || rawBody.slice(0, 160) || `HTTP ${resp.status}`;
      throw new Error(`HTTP ${resp.status}：${apiMsg}`);
    }

    const candidateText = json
      && json.candidates
      && json.candidates[0]
      && json.candidates[0].content
      && Array.isArray(json.candidates[0].content.parts)
      ? json.candidates[0].content.parts.map((p) => p.text || '').join('\n')
      : '';

    if (!candidateText.trim()) {
      throw new Error('Gemini 未回傳有效報告內容，請稍後重試或切換模型');
    }

    const cleanedText = candidateText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = safeJsonParse(cleanedText, null);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('AI 回傳格式無法解析為結構化 JSON，請再試一次');
    }

    const reportObj = {
      generatedAt: formatDateTimeNow(),
      model,
      privacyOnlyPct,
      report: {
        score: Math.min(100, Math.max(0, Math.round(Number(parsed.score) || 75))),
        profileTitle: String(parsed.profileTitle || '多元配置型').trim(),
        summary: String(parsed.summary || '').trim(),
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 4) : [],
        blindSpots: Array.isArray(parsed.blindSpots) ? parsed.blindSpots.slice(0, 4) : [],
        actionPlan: Array.isArray(parsed.actionPlan) ? parsed.actionPlan.slice(0, 5) : [],
      },
    };
    saveXrayAiReport(reportObj);
    showToast('✨ AI 深度配置健檢報告已產生並暫存於本機', 'ok');
  } catch (err) {
    state.xray.aiError = err && err.message ? err.message : 'AI 分析失敗，請稍後重試';
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    state.xray.aiLoading = false;
    renderXrayAiCard(computePortfolioXrayData());
  }
}

async function copyXrayPromptToClipboard() {
  const xray = computePortfolioXrayData();
  const text = buildXrayAiPromptPayload(xray, Boolean(state.xray.aiPrivacyOnlyPct));
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast(
      state.xray.aiPrivacyOnlyPct
        ? '📋 已複製配置健檢數據（僅含百分比與結構，未包含真實金額）'
        : '📋 已複製完整配置健檢數據與提示詞，可直接貼到 AI 聊天室',
      'ok'
    );
  } catch (err) {
    showToast('複製失敗，可點選下方「預覽結構化數據」手動複製', 'warn');
    state.xray.aiShowPromptPreview = true;
    renderXrayAiCard(xray);
  }
}

function renderXrayAiCard(xray) {
  const el = document.getElementById('xray-card-ai');
  if (!el) return;

  const hasKey = Boolean(getGeminiApiKey());
  const model = getGeminiModel();
  const cached = loadXrayAiReport();
  const privacyOnly = Boolean(state.xray.aiPrivacyOnlyPct);

  let reportHtml = '';
  if (cached && cached.report) {
    const r = cached.report;
    const sevMap = {
      high: { cls: 'is-red', label: '高風險' },
      medium: { cls: 'is-yellow', label: '中度留意' },
      low: { cls: 'is-green', label: '低度提醒' },
    };
    reportHtml = `
      <div class="xray-ai-report-card">
        <div class="xray-ai-score-banner">
          <div class="xray-ai-score-circle num">
            <span class="xray-ai-score-num">${r.score}</span>
            <span class="xray-ai-score-unit">/ 100</span>
          </div>
          <div style="min-width:0;flex:1;">
            <div style="font-size:14px;font-weight:800;color:var(--text-primary);">${escapeHtml(redactMoneyIfPrivacy(r.profileTitle))}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:3px;line-height:1.5;">${escapeHtml(redactMoneyIfPrivacy(r.summary))}</div>
          </div>
        </div>

        <div>
          <div class="xray-ai-section-title">🟢 結構優勢</div>
          <div class="xray-ai-list">
            ${(r.strengths || []).map((s) => `
              <div class="xray-ai-bullet">
                <strong>${escapeHtml(redactMoneyIfPrivacy(s.title || ''))}</strong>：${escapeHtml(redactMoneyIfPrivacy(s.detail || ''))}
              </div>
            `).join('')}
          </div>
        </div>

        <div>
          <div class="xray-ai-section-title">⚠️ 潛在風險盲點</div>
          <div class="xray-ai-list">
            ${(r.blindSpots || []).map((b) => {
              const sev = sevMap[String(b.severity || 'medium').toLowerCase()] || sevMap.medium;
              return `
                <div class="xray-ai-bullet">
                  <span class="xray-light-badge ${sev.cls}" style="margin-right:6px;">${sev.label}</span>
                  <strong>${escapeHtml(redactMoneyIfPrivacy(b.title || ''))}</strong>：${escapeHtml(redactMoneyIfPrivacy(b.detail || ''))}
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div>
          <div class="xray-ai-section-title">🎯 具體再平衡與執行建議</div>
          <div class="xray-ai-list">
            ${(r.actionPlan || []).map((a, idx) => `
              <div class="xray-ai-bullet">
                <strong>${idx + 1}. ${escapeHtml(redactMoneyIfPrivacy(a.step || ''))}</strong>：${escapeHtml(redactMoneyIfPrivacy(a.detail || ''))}
              </div>
            `).join('')}
          </div>
        </div>

        <div class="xray-ai-footer">
          <span>產生時間：${escapeHtml(cached.generatedAt || '')}｜模型：${escapeHtml(cached.model || model)}｜${cached.privacyOnlyPct ? '🔒 隱私百分比模式' : '完整金額模式'}</span>
          <button type="button" class="btn btn-secondary btn-xs" data-xray-clear-ai="1">清除暫存報告</button>
        </div>
      </div>
    `;
  }

  const previewHtml = state.xray.aiShowPromptPreview
    ? `<pre class="xray-prompt-preview">${escapeHtml(buildXrayAiPromptPayload(xray, privacyOnly))}</pre>`
    : '';

  el.innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">✨ 卡片 E：AI 深度配置健檢</h2>
        <p class="card-subtitle">雙模式：串接設定頁 Gemini API（目前模型 ${escapeHtml(model)}）或一鍵複製結構化數據</p>
      </div>
      ${!hasKey ? '<button type="button" class="btn btn-secondary btn-xs" data-xray-open-settings="1">設定 API Key</button>' : ''}
    </div>

    <div class="xray-ai-privacy-box">
      <label class="inline-checkbox-row" for="xray-ai-privacy-check">
        <input id="xray-ai-privacy-check" type="checkbox" ${privacyOnly ? 'checked' : ''} />
        <span><strong>僅傳送百分比與結構（隱藏真實資產金額）</strong> — 保護真實身家不外流</span>
      </label>
    </div>

    ${state.xray.aiError ? `<div class="status-banner is-err" style="margin-bottom:10px;">❌ ${escapeHtml(state.xray.aiError)}</div>` : ''}

    <div class="xray-ai-actions">
      <button id="btn-xray-run-ai" type="button" class="btn btn-primary btn-sm" ${state.xray.aiLoading ? 'disabled' : ''}>
        ${state.xray.aiLoading ? '⏳ AI 深度分析中...' : '✨ AI 產生配置健檢報告'}
      </button>
      <button id="btn-xray-copy-prompt" type="button" class="btn btn-secondary btn-sm">
        📋 複製結構化數據（免 API 模式）
      </button>
      <button type="button" class="btn btn-secondary btn-sm" data-xray-toggle-preview="1">
        ${state.xray.aiShowPromptPreview ? '收合預覽' : '檢視送出內容'}
      </button>
    </div>

    ${reportHtml || '<div class="empty-state" style="padding:16px;">點擊上方按鈕立即產生 AI 結構化配置健檢報告，或複製數據貼至任意 AI 討論。</div>'}
    ${previewHtml}
  `;
}

function renderPortfolioXrayView(allMetrics = null) {
  const xray = computePortfolioXrayData(allMetrics);

  const metaBar = document.getElementById('xray-meta-bar');
  if (metaBar) {
    metaBar.innerHTML = `
      <div class="xray-meta-title-wrap">
        <span class="xray-meta-title">📊 持股配置分析（Portfolio X-Ray）</span>
        <span class="xray-meta-sub">跨券商合併 ${xray.uniqueTickersCount} 檔標的（${xray.holdingsCount} 筆部位）｜統一換算台幣權重</span>
      </div>
      <div class="xray-meta-badges">
        <span class="xray-fx-pill num">💱 USD/TWD ${xray.usdTwd.toFixed(2)}</span>
        <span class="xray-fx-pill num">曝險 ${mMoney(formatCompactTwd(xray.totalExposureTwd))}</span>
        <span class="xray-fx-pill num">槓桿 ${(xray.metrics.leverageRatio || 0).toFixed(2)}x</span>
        ${state.privacyMode ? '<span class="xray-fx-pill">👁️ 隱私遮罩已開啟（保留%）</span>' : ''}
      </div>
    `;
  }

  renderXrayHealthCard(xray);
  renderXrayDistributionCard(xray);
  renderXrayStressCard(xray);
  renderXrayRebalanceCard(xray);
  renderXrayAiCard(xray);
}

function openXrayCategoryModal(symbol) {
  const sym = xrayNormSymbol(symbol);
  const xray = computePortfolioXrayData();
  const tk = xray.consolidatedTickers.find((t) => t.symbol === sym);
  if (!tk) return;

  document.getElementById('xray-cat-symbol').value = sym;
  document.getElementById('xray-cat-target-banner').textContent =
    `${tk.symbol} ${tk.name}｜目前分類：${tk.category}（自動辨識：${tk.autoCategory}）`;
  const input = document.getElementById('xray-cat-input');
  input.value = tk.category;
  document.getElementById('xray-cat-broad-etf').checked = Boolean(tk.isBroadEtf);

  const chipsEl = document.getElementById('xray-cat-preset-chips');
  if (chipsEl) {
    chipsEl.innerHTML = XRAY_CATEGORY_PRESETS.map((c) => `
      <button type="button" class="xray-preset-chip ${tk.category === c ? 'active' : ''}" data-xray-preset-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>
    `).join('');
  }
  openModal('modal-xray-category');
}

function bindPortfolioXrayEvents() {
  const pane = document.getElementById('portfolio-xray-pane');
  if (pane) {
    pane.addEventListener('click', (e) => {
      const healthBtn = e.target.closest('[data-xray-health-toggle]');
      if (healthBtn) {
        const k = healthBtn.dataset.xrayHealthToggle;
        state.xray.expandedHealth[k] = !state.xray.expandedHealth[k];
        renderXrayHealthCard(computePortfolioXrayData());
        return;
      }

      const dimBtn = e.target.closest('[data-xray-dim]');
      if (dimBtn) {
        state.xray.activeDim = dimBtn.dataset.xrayDim;
        renderXrayDistributionCard(computePortfolioXrayData());
        return;
      }

      const etfToggleBtn = e.target.closest('[data-xray-toggle-broad-etf]');
      if (etfToggleBtn) {
        e.stopPropagation();
        const sym = xrayNormSymbol(etfToggleBtn.dataset.xrayToggleBroadEtf);
        const overrides = loadXrayBroadEtfOverrides();
        const xray = computePortfolioXrayData();
        const tk = xray.consolidatedTickers.find((t) => t.symbol === sym);
        const nextVal = tk ? !tk.isBroadEtf : true;
        overrides[sym] = nextVal;
        saveXrayBroadEtfOverrides(overrides);
        showToast(`已將 ${sym} 標記為「${nextVal ? '大盤／分散型 ETF' : '單一個股'}」`, 'ok');
        renderPortfolioXrayView();
        return;
      }

      const editCatBtn = e.target.closest('[data-xray-edit-cat]');
      if (editCatBtn) {
        e.stopPropagation();
        openXrayCategoryModal(editCatBtn.dataset.xrayEditCat);
        return;
      }

      const tickerRow = e.target.closest('[data-xray-toggle-ticker]');
      if (tickerRow) {
        const sym = tickerRow.dataset.xrayToggleTicker;
        state.xray.expandedTickers[sym] = !state.xray.expandedTickers[sym];
        renderXrayDistributionCard(computePortfolioXrayData());
        return;
      }

      const stressPreset = e.target.closest('[data-xray-stress-preset]');
      if (stressPreset) {
        const drop = Number(stressPreset.dataset.xrayStressPreset) || 0;
        const slider = document.getElementById('xray-stress-slider');
        if (slider) slider.value = String(drop);
        updateXrayStressReadoutOnly(drop);
        return;
      }

      const rebalModeBtn = e.target.closest('[data-xray-rebal-mode]');
      if (rebalModeBtn) {
        const cfg = loadXrayRebalanceConfig();
        cfg.mode = rebalModeBtn.dataset.xrayRebalMode === 'strategy' ? 'strategy' : 'asset';
        saveXrayRebalanceConfig(cfg);
        renderXrayRebalanceCard(computePortfolioXrayData());
        return;
      }

      if (e.target.closest('[data-xray-rebal-normalize]')) {
        const cfg = loadXrayRebalanceConfig();
        const targetMap = cfg.mode === 'strategy' ? cfg.strategyTargets : cfg.assetTargets;
        const keys = Object.keys(targetMap);
        const total = keys.reduce((s, k) => s + Math.max(0, Number(targetMap[k]) || 0), 0);
        if (keys.length > 0) {
          let rem = 100;
          keys.forEach((k, idx) => {
            if (idx === keys.length - 1) {
              targetMap[k] = Math.max(0, rem);
            } else {
              const v = total > 0 ? Math.round((Math.max(0, Number(targetMap[k]) || 0) / total) * 100) : Math.floor(100 / keys.length);
              targetMap[k] = Math.min(rem, Math.max(0, v));
              rem -= targetMap[k];
            }
          });
          saveXrayRebalanceConfig(cfg);
          renderXrayRebalanceCard(computePortfolioXrayData());
          showToast('已自動正規化所有目標比例總和為 100%', 'ok');
        }
        return;
      }

      const newCashPreset = e.target.closest('[data-xray-newcash-preset]');
      if (newCashPreset) {
        const val = Number(newCashPreset.dataset.xrayNewcashPreset) || 0;
        const cfg = loadXrayRebalanceConfig();
        cfg.newCashInput = val;
        saveXrayRebalanceConfig(cfg);
        const inp = document.getElementById('xray-newcash-input');
        if (inp) inp.value = String(val);
        updateXrayRebalanceInPlace();
        return;
      }

      if (e.target.closest('#btn-xray-run-ai')) {
        runXrayGeminiCheckup();
        return;
      }

      if (e.target.closest('#btn-xray-copy-prompt')) {
        copyXrayPromptToClipboard();
        return;
      }

      if (e.target.closest('[data-xray-toggle-preview]')) {
        state.xray.aiShowPromptPreview = !state.xray.aiShowPromptPreview;
        renderXrayAiCard(computePortfolioXrayData());
        return;
      }

      if (e.target.closest('[data-xray-clear-ai]')) {
        localStorage.removeItem(STORAGE_KEYS.XRAY_AI_REPORT);
        state.xray.aiError = '';
        renderXrayAiCard(computePortfolioXrayData());
        showToast('已清除暫存的 AI 配置健檢報告', 'ok');
        return;
      }

      if (e.target.closest('[data-xray-open-settings]')) {
        openSettingsModal();
      }
    });

    pane.addEventListener('input', (e) => {
      if (e.target.id === 'xray-stress-slider') {
        updateXrayStressReadoutOnly(Number(e.target.value) || 0);
        return;
      }
      if (e.target.matches('[data-xray-target-key]')) {
        const key = e.target.dataset.xrayTargetKey;
        const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
        const cfg = loadXrayRebalanceConfig();
        if (cfg.mode === 'strategy') cfg.strategyTargets[key] = val;
        else cfg.assetTargets[key] = val;
        saveXrayRebalanceConfig(cfg);
        updateXrayRebalanceInPlace();
        return;
      }
      if (e.target.id === 'xray-newcash-input') {
        const val = Math.max(0, Number(e.target.value) || 0);
        const cfg = loadXrayRebalanceConfig();
        cfg.newCashInput = val;
        saveXrayRebalanceConfig(cfg);
        updateXrayRebalanceInPlace();
      }
    });

    pane.addEventListener('change', (e) => {
      if (e.target.id === 'xray-ai-privacy-check') {
        state.xray.aiPrivacyOnlyPct = Boolean(e.target.checked);
        localStorage.setItem(STORAGE_KEYS.XRAY_AI_PRIVACY_ONLY_PCT, state.xray.aiPrivacyOnlyPct ? '1' : '0');
        if (state.xray.aiShowPromptPreview) {
          renderXrayAiCard(computePortfolioXrayData());
        }
      }
    });
  }

  // Modal 17：自訂分類與大盤 ETF 標記
  const catModal = document.getElementById('modal-xray-category');
  if (catModal) {
    catModal.addEventListener('click', (e) => {
      const presetBtn = e.target.closest('[data-xray-preset-cat]');
      if (presetBtn) {
        const val = presetBtn.dataset.xrayPresetCat;
        const inp = document.getElementById('xray-cat-input');
        if (inp) inp.value = val;
        catModal.querySelectorAll('.xray-preset-chip').forEach((b) => {
          b.classList.toggle('active', b.dataset.xrayPresetCat === val);
        });
        return;
      }
      if (e.target.closest('#btn-xray-cat-reset')) {
        const sym = xrayNormSymbol(document.getElementById('xray-cat-symbol').value);
        if (!sym) return;
        const catOverrides = loadXrayCategoryOverrides();
        delete catOverrides[sym];
        saveXrayCategoryOverrides(catOverrides);
        const etfOverrides = loadXrayBroadEtfOverrides();
        delete etfOverrides[sym];
        saveXrayBroadEtfOverrides(etfOverrides);
        closeModal('modal-xray-category');
        renderPortfolioXrayView();
        showToast(`已恢復 ${sym} 的自動分類與屬性設定`, 'ok');
      }
    });
  }

  const catForm = document.getElementById('form-xray-category');
  if (catForm) {
    catForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const sym = xrayNormSymbol(document.getElementById('xray-cat-symbol').value);
      const customCat = String(document.getElementById('xray-cat-input').value || '').trim();
      const isBroad = Boolean(document.getElementById('xray-cat-broad-etf').checked);
      if (!sym) return;

      const catOverrides = loadXrayCategoryOverrides();
      if (customCat) catOverrides[sym] = customCat;
      else delete catOverrides[sym];
      saveXrayCategoryOverrides(catOverrides);

      const etfOverrides = loadXrayBroadEtfOverrides();
      etfOverrides[sym] = isBroad;
      saveXrayBroadEtfOverrides(etfOverrides);

      closeModal('modal-xray-category');
      renderPortfolioXrayView();
      showToast(`已儲存 ${sym} 分類為「${customCat || '自動分類'}」`, 'ok');
    });
  }
}

// ============================ ✨ 多主題節慶與季節特效引擎 ============================

const FESTIVE_MODES = [
  { key: 'auto', emoji: '🤖', label: '自動依節日', shortSub: '智慧偵測' },
  { key: 'christmas', emoji: '❄️', label: '聖誕節', shortSub: '12/15–12/28' },
  { key: 'newyear', emoji: '🎆', label: '跨年煙火', shortSub: '12/29–1/3' },
  { key: 'lunar', emoji: '🧧', label: '農曆新年', shortSub: '農曆 12/25–1/15' },
  { key: 'sakura', emoji: '🌸', label: '春日櫻花', shortSub: '3/15–4/20' },
  { key: 'midautumn', emoji: '🌕', label: '中秋月圓', shortSub: '農曆 8/10–8/18' },
  { key: 'halloween', emoji: '🎃', label: '萬聖節', shortSub: '10/24–11/1' },
  { key: 'off', emoji: '🚫', label: '關閉特效', shortSub: '極致省電' },
];

const FESTIVE_META_MAP = FESTIVE_MODES.reduce((acc, m) => {
  acc[m.key] = m;
  return acc;
}, {});

function getChineseLunarMonthDay(date = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat('zh-TW-u-ca-chinese', { month: 'numeric', day: 'numeric' });
    const parts = fmt.formatToParts(date);
    const mPart = parts.find((p) => p.type === 'month');
    const dPart = parts.find((p) => p.type === 'day');
    if (!mPart || !dPart) return null;

    const rawM = String(mPart.value || '').trim();
    const isLeap = /閏|bis/i.test(rawM);
    let month = NaN;
    if (rawM.includes('正')) month = 1;
    else if (rawM.includes('冬')) month = 11;
    else if (rawM.includes('臘')) month = 12;
    else month = parseInt(rawM.replace(/[^\d]/g, ''), 10);

    const day = parseInt(String(dPart.value || '').replace(/[^\d]/g, ''), 10);
    if (!Number.isFinite(month) || !Number.isFinite(day)) return null;
    return { month, day, isLeap };
  } catch (_) {
    return null;
  }
}

/**
 * 智慧節日判斷（免寫死年份；若國曆與農曆重疊，以農曆大節日優先）
 */
function detectAutoFestiveTheme(date = new Date()) {
  const lunar = getChineseLunarMonthDay(date);
  if (lunar && !lunar.isLeap) {
    // 農曆 12/25 ～ 正月 15 → 農曆新年
    if ((lunar.month === 12 && lunar.day >= 25) || (lunar.month === 1 && lunar.day <= 15)) {
      return 'lunar';
    }
    // 農曆 8/10 ～ 8/18 → 中秋月圓
    if (lunar.month === 8 && lunar.day >= 10 && lunar.day <= 18) {
      return 'midautumn';
    }
  }

  const m = date.getMonth() + 1;
  const d = date.getDate();

  // 國曆 12/15 ～ 12/28 → 聖誕節
  if (m === 12 && d >= 15 && d <= 28) return 'christmas';
  // 國曆 12/29 ～ 1/3 → 跨年煙火
  if ((m === 12 && d >= 29) || (m === 1 && d <= 3)) return 'newyear';
  // 國曆 3/15 ～ 4/20 → 春日櫻花
  if ((m === 3 && d >= 15) || (m === 4 && d <= 20)) return 'sakura';
  // 國曆 10/24 ～ 11/1 → 萬聖節
  if ((m === 10 && d >= 24) || (m === 11 && d === 1)) return 'halloween';

  return null;
}

// 6 種純內嵌 SVG 飛越彩蛋（全部預設朝右 +X；若由右向左飛會自動套用 scaleX(-1) 保持朝向一致）
const FESTIVE_FLYBY_SVGS = {
  christmas() {
    return `
      <svg width="218" height="70" viewBox="0 0 230 74" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- 淡金星塵拖尾 -->
        <g class="festive-twinkle">
          <path d="M12 42L14 37L16 42L21 44L16 46L14 51L12 46L7 44Z" fill="#FBBF24" stroke="#B45309" stroke-width="0.8"/>
          <circle cx="24" cy="30" r="2.2" fill="#FDE047" stroke="#D97706" stroke-width="0.7"/>
          <circle cx="6" cy="32" r="1.6" fill="#FBBF24"/>
          <circle cx="28" cy="54" r="1.8" fill="#FCD34D" stroke="#B45309" stroke-width="0.6"/>
        </g>
        <!-- 禮物袋與禮物盒 -->
        <rect x="34" y="25" width="16" height="16" rx="2.5" fill="#16A34A" stroke="#14532D" stroke-width="1.4"/>
        <path d="M42 25V41M34 33H50" stroke="#FDE047" stroke-width="2"/>
        <rect x="46" y="20" width="14" height="14" rx="2.5" fill="#0284C7" stroke="#0C4A6E" stroke-width="1.3"/>
        <path d="M53 20V34M46 27H60" stroke="#F8FAFC" stroke-width="1.8"/>
        <rect x="56" y="28" width="13" height="13" rx="2" fill="#F59E0B" stroke="#92400E" stroke-width="1.3"/>
        <path d="M62.5 28V41M56 34.5H69" stroke="#DC2626" stroke-width="1.8"/>
        <!-- 聖誕老公公 -->
        <circle cx="77" cy="24" r="7.5" fill="#FDE68A" stroke="#92400E" stroke-width="1.2"/>
        <path d="M71 25C71 31 83 31 83 25Z" fill="#FFFFFF" stroke="#94A3B8" stroke-width="0.9"/>
        <circle cx="80.5" cy="22.5" r="1.2" fill="#1E293B"/>
        <path d="M70 19C72 11 81 10 85 17L70 19Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.2"/>
        <circle cx="70" cy="15" r="2.6" fill="#FFFFFF" stroke="#94A3B8" stroke-width="0.8"/>
        <rect x="70" y="17.5" width="14" height="3.2" rx="1.6" fill="#FFFFFF" stroke="#94A3B8" stroke-width="0.7"/>
        <path d="M69 31C72 28 82 28 86 33L85 43H68Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.3"/>
        <!-- 紅色金邊雪橇 -->
        <path d="M30 40H92C97 40 100 35 103 32C105 38 101 52 90 52H36C31 52 28 47 30 40Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.6"/>
        <path d="M34 44H93" stroke="#FBBF24" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M26 57H96C104 57 109 53 111 48" stroke="#D97706" stroke-width="3" stroke-linecap="round"/>
        <path d="M44 52V57M78 52V57" stroke="#D97706" stroke-width="2.4"/>
        <!-- 韁繩 -->
        <path d="M98 37L142 36L192 34" stroke="#B45309" stroke-width="1.4" stroke-dasharray="3 2"/>
        <!-- 後方馴鹿 -->
        <g transform="translate(116, 17)">
          <ellipse cx="22" cy="24" rx="13" ry="7.5" fill="#B45309" stroke="#78350F" stroke-width="1.3"/>
          <path d="M13 30L9 41M18 31L16 42M27 30L31 41M31 29L37 39" stroke="#78350F" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M30 21L35 12" stroke="#B45309" stroke-width="6" stroke-linecap="round"/>
          <ellipse cx="38" cy="12" rx="6" ry="4.5" fill="#B45309" stroke="#78350F" stroke-width="1.2"/>
          <path d="M35 8L32 2M32 5L29 4M37 8L38 2" stroke="#78350F" stroke-width="1.5" stroke-linecap="round"/>
          <circle cx="40.5" cy="11" r="1.1" fill="#0F172A"/>
          <circle cx="44" cy="12.5" r="1.8" fill="#451A03"/>
          <path d="M9 22L5 19" stroke="#78350F" stroke-width="2" stroke-linecap="round"/>
        </g>
        <!-- 前導紅鼻魯道夫 -->
        <g transform="translate(166, 13)">
          <ellipse cx="22" cy="24" rx="13.5" ry="7.8" fill="#92400E" stroke="#451A03" stroke-width="1.3"/>
          <path d="M13 30L8 41M19 31L17 42M28 30L32 41M32 29L39 38" stroke="#451A03" stroke-width="2.3" stroke-linecap="round"/>
          <path d="M30 21L36 12" stroke="#92400E" stroke-width="6.2" stroke-linecap="round"/>
          <ellipse cx="39" cy="12" rx="6.2" ry="4.6" fill="#92400E" stroke="#451A03" stroke-width="1.2"/>
          <path d="M36 8L33 1M33 4L29 3M38 8L40 1" stroke="#451A03" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="41.5" cy="10.8" r="1.1" fill="#0F172A"/>
          <!-- 發光紅鼻子 -->
          <circle cx="46" cy="12.5" r="4.8" fill="rgba(239,68,68,0.34)"/>
          <circle cx="46" cy="12.5" r="2.6" fill="#EF4444" stroke="#991B1B" stroke-width="0.9"/>
          <path d="M9 22L5 19" stroke="#451A03" stroke-width="2" stroke-linecap="round"/>
        </g>
      </svg>
    `;
  },
  newyear() {
    return `
      <svg width="176" height="54" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="nyTailGrad" x1="4" y1="28" x2="144" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#F59E0B" stop-opacity="0"/>
            <stop offset="55%" stop-color="#F97316" stop-opacity="0.58"/>
            <stop offset="100%" stop-color="#FDE047" stop-opacity="0.95"/>
          </linearGradient>
        </defs>
        <!-- 金橘拖尾 -->
        <path d="M6 28C48 22 98 18 144 21V35C98 38 48 34 6 28Z" fill="url(#nyTailGrad)"/>
        <path d="M26 28L142 25M38 31L142 30" stroke="#FEF08A" stroke-width="1.6" stroke-linecap="round" opacity="0.85"/>
        <!-- 星塵 -->
        <g class="festive-twinkle">
          <path d="M46 16L48 12L50 16L54 18L50 20L48 24L46 20L42 18Z" fill="#FB923C" stroke="#C2410C" stroke-width="0.7"/>
          <path d="M88 40L90 36L92 40L96 42L92 44L90 48L88 44L84 42Z" fill="#FBBF24" stroke="#B45309" stroke-width="0.7"/>
          <circle cx="70" cy="14" r="2.2" fill="#F43F5E"/>
          <circle cx="110" cy="13" r="2" fill="#38BDF8"/>
          <circle cx="118" cy="43" r="2.2" fill="#FBBF24"/>
        </g>
        <!-- 金色流星主體 -->
        <circle cx="151" cy="28" r="18" fill="rgba(245,158,11,0.24)"/>
        <path d="M151 9L156 21L169 22L159 31L162 44L151 37L140 44L143 31L133 22L146 21Z" fill="#FDE047" stroke="#B45309" stroke-width="1.8" stroke-linejoin="round"/>
        <circle cx="151" cy="28" r="5" fill="#FFFBEB"/>
      </svg>
    `;
  },
  lunar() {
    return `
      <svg width="126" height="92" viewBox="0 0 130 96" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- 金色光點 -->
        <g class="festive-twinkle">
          <path d="M14 28L16 23L18 28L23 30L18 32L16 37L14 32L9 30Z" fill="#FBBF24" stroke="#B45309" stroke-width="0.7"/>
          <path d="M112 22L114 18L116 22L120 24L116 26L114 30L112 26L108 24Z" fill="#FDE047" stroke="#B45309" stroke-width="0.7"/>
        </g>
        <!-- 祥雲底座 -->
        <path d="M22 79C14 79 11 70 18 66C19 59 29 57 35 61C41 54 57 54 64 60C72 55 86 57 90 64C98 62 108 67 107 75C106 81 99 84 91 84H28C24 84 22 81 22 79Z" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/>
        <path d="M30 75C35 71 42 71 46 75M70 76C75 72 83 72 87 76" stroke="#F59E0B" stroke-width="1.6" stroke-linecap="round"/>
        <!-- Q 版財神爺身軀（紅袍金領） -->
        <path d="M42 66C44 50 52 44 65 44C78 44 86 50 88 66Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.8"/>
        <path d="M55 46L65 55L75 46" stroke="#FBBF24" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- 臉部與笑容 -->
        <circle cx="65" cy="35" r="13.5" fill="#FDE68A" stroke="#92400E" stroke-width="1.5"/>
        <circle cx="59.5" cy="35" r="2.2" fill="#FDA4AF" opacity="0.75"/>
        <circle cx="71.5" cy="35" r="2.2" fill="#FDA4AF" opacity="0.75"/>
        <path d="M58 31.5C59 30 61.5 30 62.5 31.5M68 31.5C69 30 71.5 30 72.5 31.5" stroke="#451A03" stroke-width="1.7" stroke-linecap="round"/>
        <path d="M60 39C62.5 42 68 42 70.5 39" stroke="#7F1D1D" stroke-width="1.6" stroke-linecap="round"/>
        <!-- 鬍鬚 -->
        <path d="M57 42C55 47 61 49 65 48C69 49 75 47 73 42" fill="#1F2937" opacity="0.88"/>
        <!-- 官帽與翅翼 -->
        <path d="M47 24C48 15 56 10 65 10C74 10 82 15 83 24Z" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.6"/>
        <rect x="46" y="21" width="38" height="5" rx="2.5" fill="#FBBF24" stroke="#B45309" stroke-width="1.3"/>
        <circle cx="65" cy="17" r="3" fill="#FDE047" stroke="#B45309" stroke-width="1"/>
        <!-- 兩側帽翅 -->
        <path d="M46 21C35 16 28 19 29 24C30 28 39 27 46 24Z" fill="#F59E0B" stroke="#92400E" stroke-width="1.3"/>
        <path d="M84 21C95 16 102 19 101 24C100 28 91 27 84 24Z" fill="#F59E0B" stroke="#92400E" stroke-width="1.3"/>
        <!-- 手捧大金元寶 -->
        <path d="M56 54C56 48 76 48 76 54L84 56C82 65 74 68 66 68C58 68 50 65 48 56Z" fill="#FACC15" stroke="#B45309" stroke-width="1.8" stroke-linejoin="round"/>
        <ellipse cx="66" cy="54" rx="10" ry="4.5" fill="#FEF08A" stroke="#CA8A04" stroke-width="1.2"/>
      </svg>
    `;
  },
  sakura() {
    return `
      <svg width="152" height="72" viewBox="0 0 156 76" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- 飄落小櫻花瓣 -->
        <path d="M16 42C20 38 25 40 24 45C22 49 17 48 16 42Z" fill="#F472B6" stroke="#BE185D" stroke-width="0.9"/>
        <path d="M36 22C40 19 45 21 43 26C41 29 37 28 36 22Z" fill="#F9A8D4" stroke="#DB2777" stroke-width="0.9"/>
        <!-- 後方小燕子 -->
        <g transform="translate(22, 32)">
          <path d="M10 22L2 16L13 18L4 27L16 22Z" fill="#1E3A5F"/>
          <path d="M14 19C26 14 42 13 54 17C46 23 30 25 14 19Z" fill="#1E3A5F" stroke="#0F172A" stroke-width="1.1"/>
          <path d="M26 19C35 18 44 18 51 18C45 22 34 23 26 19Z" fill="#FFF7ED"/>
          <path d="M24 16C18 4 8 2 14 10C18 14 28 17 36 16Z" fill="#2563EB" stroke="#1E3A5F" stroke-width="1.1"/>
          <path d="M32 20C28 29 22 33 25 26C28 22 34 21 40 20Z" fill="#1E3A5F"/>
          <path d="M53 16L60 17L54 19Z" fill="#F59E0B"/>
          <circle cx="51" cy="16.5" r="1.1" fill="#FFFFFF"/>
        </g>
        <!-- 前導小燕子 -->
        <g transform="translate(76, 8)">
          <path d="M12 24L2 17L16 20L5 30L19 25Z" fill="#1E3A5F"/>
          <path d="M17 22C31 15 49 14 64 19C54 26 35 28 17 22Z" fill="#1E3A5F" stroke="#0F172A" stroke-width="1.2"/>
          <path d="M31 22C42 20 53 20 60 20C53 25 40 26 31 22Z" fill="#FFF7ED"/>
          <path d="M29 18C22 3 10 1 18 11C22 16 33 19 44 18Z" fill="#3B82F6" stroke="#1E3A5F" stroke-width="1.2"/>
          <path d="M38 23C34 34 26 38 30 30C33 25 40 24 47 23Z" fill="#1E3A5F"/>
          <path d="M62 18L70 19.5L63 21.5Z" fill="#F59E0B"/>
          <circle cx="60" cy="18.5" r="1.2" fill="#FFFFFF"/>
        </g>
      </svg>
    `;
  },
  midautumn() {
    return `
      <svg width="154" height="82" viewBox="0 0 156 84" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="maMoonGrad" cx="42%" cy="38%" r="60%">
            <stop offset="0%" stop-color="#FEF9C3"/>
            <stop offset="65%" stop-color="#FACC15"/>
            <stop offset="100%" stop-color="#D97706"/>
          </radialGradient>
        </defs>
        <!-- 金色圓月 -->
        <circle cx="52" cy="40" r="30" fill="rgba(250,204,21,0.22)"/>
        <circle cx="52" cy="40" r="24" fill="url(#maMoonGrad)" stroke="#B45309" stroke-width="1.6"/>
        <!-- 淡雲 -->
        <path d="M16 56C12 56 10 51 15 49C17 45 25 45 28 48C33 46 41 48 41 53C41 56 37 58 33 58H18Z" fill="#FEF3C7" stroke="#D97706" stroke-width="1.2" opacity="0.9"/>
        <!-- 奔躍玉兔剪影（朝右躍起） -->
        <g transform="translate(68, 16)">
          <!-- 尾巴 -->
          <circle cx="9" cy="30" r="4.2" fill="#78350F" stroke="#FDE047" stroke-width="1.2"/>
          <!-- 後腿蹬起 -->
          <path d="M13 33C8 40 4 45 2 47C7 48 15 43 21 37Z" fill="#78350F" stroke="#FDE047" stroke-width="1.2" stroke-linejoin="round"/>
          <!-- 身體弧線 -->
          <path d="M12 28C22 18 42 15 54 22C50 32 34 38 16 34Z" fill="#78350F" stroke="#FDE047" stroke-width="1.3" stroke-linejoin="round"/>
          <!-- 前腳伸展 -->
          <path d="M47 26C56 26 65 24 70 21C67 27 59 31 48 31Z" fill="#78350F" stroke="#FDE047" stroke-width="1.2" stroke-linejoin="round"/>
          <!-- 頭部 -->
          <ellipse cx="56" cy="18" rx="8.5" ry="6.5" fill="#78350F" stroke="#FDE047" stroke-width="1.3"/>
          <!-- 長耳朵向後飄 -->
          <path d="M51 13C43 5 34 2 31 5C34 9 43 13 49 15Z" fill="#78350F" stroke="#FDE047" stroke-width="1.2"/>
          <path d="M54 12C48 3 41 0 38 2C41 7 47 11 52 14Z" fill="#78350F" stroke="#FDE047" stroke-width="1.2"/>
          <circle cx="59.5" cy="17" r="1.2" fill="#FEF08A"/>
        </g>
        <!-- 星塵 -->
        <g class="festive-twinkle">
          <path d="M142 18L144 14L146 18L150 20L146 22L144 26L142 22L138 20Z" fill="#FDE047" stroke="#B45309" stroke-width="0.7"/>
          <circle cx="132" cy="54" r="2" fill="#FBBF24"/>
        </g>
      </svg>
    `;
  },
  halloween() {
    return `
      <svg width="160" height="80" viewBox="0 0 164 84" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- 紫色星塵拖尾 -->
        <g class="festive-twinkle">
          <path d="M12 48L14 43L16 48L21 50L16 52L14 57L12 52L7 50Z" fill="#A855F7" stroke="#581C87" stroke-width="0.8"/>
          <path d="M30 32L32 28L34 32L38 34L34 36L32 40L30 36L26 34Z" fill="#C084FC" stroke="#6B21A8" stroke-width="0.7"/>
          <circle cx="22" cy="64" r="2.2" fill="#E879F9"/>
          <circle cx="42" cy="66" r="1.8" fill="#A855F7"/>
        </g>
        <!-- 掃帚刷尾與木柄 -->
        <path d="M34 50L56 44L58 58L32 62C34 57 35 54 34 50Z" fill="#D97706" stroke="#78350F" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M38 54L54 50M37 58L55 54" stroke="#92400E" stroke-width="1.2"/>
        <path d="M55 51L152 40" stroke="#78350F" stroke-width="4" stroke-linecap="round"/>
        <rect x="53" y="45" width="6" height="12" rx="2" fill="#F59E0B" stroke="#78350F" stroke-width="1.2"/>
        <!-- Q 版小女巫披風與身體 -->
        <path d="M62 48C68 38 80 34 94 36L106 49L82 54Z" fill="#5B21B6" stroke="#2E1065" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M90 36L105 45L114 43" stroke="#7C3AED" stroke-width="4.5" stroke-linecap="round"/>
        <!-- 可愛臉蛋與長髮 -->
        <path d="M84 26C77 29 74 37 78 42L94 39Z" fill="#F97316" stroke="#9A3412" stroke-width="1.2"/>
        <circle cx="96" cy="30" r="9.5" fill="#FDE68A" stroke="#78350F" stroke-width="1.4"/>
        <circle cx="99.5" cy="29.5" r="1.3" fill="#1E1B4B"/>
        <path d="M97 33.5C99 35 101 34.5 102 33" stroke="#7C2D12" stroke-width="1.3" stroke-linecap="round"/>
        <!-- 尖頂紫女巫帽 -->
        <ellipse cx="95" cy="22" rx="16" ry="4" fill="#4C1D95" stroke="#1E1B4B" stroke-width="1.4"/>
        <path d="M84 21L93 4L106 21Z" fill="#5B21B6" stroke="#1E1B4B" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M86 18H104" stroke="#F59E0B" stroke-width="2.6"/>
        <rect x="94" y="16" width="5" height="4" rx="0.8" fill="#FDE047" stroke="#92400E" stroke-width="0.9"/>
      </svg>
    `;
  },
};

const FestiveFX = (() => {
  let canvas = null;
  let ctx = null;
  let flybyRoot = null;
  let width = 0;
  let height = 0;
  let dpr = 1;

  let savedMode = 'christmas'; // 'auto' | 'christmas' | 'newyear' | 'lunar' | 'sakura' | 'midautumn' | 'halloween' | 'off'
  let activeTheme = null;      // null | 'christmas' | ...
  let particles = [];
  let fireworks = [];
  let rafId = null;
  let lastTs = 0;
  let nextFireworkAt = 0;
  let flybyTimer = null;
  let flybyDirectionToggle = true;
  let resizeTimer = null;

  function isMobileViewport() {
    return window.innerWidth <= 640;
  }

  function getParticleCap(theme) {
    const mobile = isMobileViewport();
    if (theme === 'midautumn') return mobile ? 22 : 30;
    if (theme === 'newyear') return mobile ? 36 : 48;
    if (theme === 'lunar') return mobile ? 34 : 46;
    if (theme === 'halloween') return mobile ? 36 : 48;
    return mobile ? 46 : 64;
  }

  function resizeCanvas() {
    if (!canvas || !ctx) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function clearCanvas() {
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  function makeParticle(theme, randomY = false) {
    const w = width || window.innerWidth || 390;
    const h = height || window.innerHeight || 800;

    if (theme === 'christmas') {
      const isFlake = Math.random() < 0.38;
      return {
        kind: isFlake ? 'flake' : 'dot',
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -14 - Math.random() * 40,
        r: isFlake ? (4.5 + Math.random() * 4.2) : (2.2 + Math.random() * 3.2),
        vy: 0.45 + Math.random() * 0.95,
        vx: -0.25 + Math.random() * 0.5,
        phase: Math.random() * Math.PI * 2,
        swayAmp: 0.4 + Math.random() * 0.9,
        swaySpeed: 0.012 + Math.random() * 0.02,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.02,
        alpha: 0.55 + Math.random() * 0.35,
        color: Math.random() < 0.55 ? '#F0F9FF' : '#BAE6FD',
      };
    }

    if (theme === 'newyear') {
      const colors = ['#F59E0B', '#FB923C', '#F43F5E', '#38BDF8', '#A78BFA', '#10B981'];
      return {
        kind: 'confetti',
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -12 - Math.random() * 50,
        w: 4.5 + Math.random() * 4,
        h: 2.6 + Math.random() * 2.8,
        vy: 0.55 + Math.random() * 0.9,
        vx: -0.45 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 0.04 + Math.random() * 0.06,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.05,
        alpha: 0.48 + Math.random() * 0.32,
        color: colors[Math.floor(Math.random() * colors.length)],
      };
    }

    if (theme === 'lunar') {
      const roll = Math.random();
      const kind = roll < 0.36 ? 'ingot' : roll < 0.68 ? 'redpacket' : 'spark';
      return {
        kind,
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -20 - Math.random() * 50,
        size: kind === 'spark' ? (2.2 + Math.random() * 2.4) : (7.5 + Math.random() * 4.5),
        vy: 0.5 + Math.random() * 0.85,
        vx: -0.3 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 0.025 + Math.random() * 0.04,
        rot: (Math.random() - 0.5) * 0.5,
        rotSpeed: (Math.random() - 0.5) * 0.015,
        alpha: 0.65 + Math.random() * 0.28,
      };
    }

    if (theme === 'sakura') {
      return {
        kind: 'petal',
        x: Math.random() * (w + 120) - 60,
        y: randomY ? Math.random() * h : -16 - Math.random() * 40,
        size: 5.5 + Math.random() * 4.5,
        vy: 0.6 + Math.random() * 0.9,
        vx: 0.45 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 0.03 + Math.random() * 0.045,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.035,
        alpha: 0.62 + Math.random() * 0.3,
        color: Math.random() < 0.5 ? '#F9A8D4' : '#F472B6',
      };
    }

    if (theme === 'midautumn') {
      return {
        kind: 'lantern',
        x: Math.random() * w,
        y: randomY ? Math.random() * h : (h + 24 + Math.random() * 60),
        size: 8.5 + Math.random() * 5.5,
        vy: -(0.38 + Math.random() * 0.55), // 由底向上升空
        vx: (Math.random() - 0.5) * 0.28,
        phase: Math.random() * Math.PI * 2,
        flickerPhase: Math.random() * Math.PI * 2,
        alpha: 0.52 + Math.random() * 0.32,
      };
    }

    // halloween
    const isBat = Math.random() < 0.35;
    const leafColors = ['#EA580C', '#DC2626', '#D97706', '#C2410C'];
    return {
      kind: isBat ? 'bat' : 'leaf',
      x: Math.random() * (w + 80) - 40,
      y: randomY ? Math.random() * h : -18 - Math.random() * 40,
      size: isBat ? (7 + Math.random() * 4.5) : (6.5 + Math.random() * 4.5),
      vy: isBat ? (0.42 + Math.random() * 0.65) : (0.65 + Math.random() * 0.95),
      vx: isBat ? (0.55 + Math.random() * 0.95) : (0.35 + Math.random() * 0.75),
      phase: Math.random() * Math.PI * 2,
      flap: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.04,
      alpha: 0.62 + Math.random() * 0.3,
      color: leafColors[Math.floor(Math.random() * leafColors.length)],
    };
  }

  function spawnFireworkBurst() {
    const cx = width * (0.14 + Math.random() * 0.72);
    const cy = height * (0.07 + Math.random() * 0.22); // 嚴格限定螢幕上方 30%
    const palettes = [
      ['#F59E0B', '#FBBF24', '#FDE047'],
      ['#FB923C', '#F43F5E', '#FBBF24'],
      ['#38BDF8', '#A78BFA', '#F59E0B'],
      ['#EC4899', '#F97316', '#FDE047'],
    ];
    const pal = palettes[Math.floor(Math.random() * palettes.length)];
    const count = isMobileViewport() ? 18 : 26;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 0.9 + Math.random() * 2.1;
      fireworks.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: 0.014 + Math.random() * 0.012,
        r: 1.8 + Math.random() * 1.6,
        color: pal[i % pal.length],
      });
    }
    // 防止煙火粒子過多影響行動裝置流暢度
    const maxSparks = isMobileViewport() ? 55 : 95;
    if (fireworks.length > maxSparks) {
      fireworks.splice(0, fireworks.length - maxSparks);
    }
  }

  function drawSixPointSnowflake(c, r, alpha) {
    c.save();
    c.globalAlpha = alpha;
    c.strokeStyle = '#38BDF8';
    c.lineWidth = 1.25;
    c.shadowColor = 'rgba(2, 132, 199, 0.45)';
    c.shadowBlur = 4;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(-r, 0);
      c.lineTo(r, 0);
      c.stroke();
      // 小分叉
      c.beginPath();
      c.moveTo(r * 0.55, 0);
      c.lineTo(r * 0.78, r * 0.24);
      c.moveTo(r * 0.55, 0);
      c.lineTo(r * 0.78, -r * 0.24);
      c.moveTo(-r * 0.55, 0);
      c.lineTo(-r * 0.78, r * 0.24);
      c.moveTo(-r * 0.55, 0);
      c.lineTo(-r * 0.78, -r * 0.24);
      c.stroke();
      c.rotate(Math.PI / 3);
    }
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.arc(0, 0, r * 0.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawMiniIngot(c, s) {
    c.beginPath();
    c.moveTo(-s, -s * 0.1);
    c.quadraticCurveTo(0, s * 0.9, s, -s * 0.1);
    c.lineTo(s * 0.65, -s * 0.35);
    c.lineTo(-s * 0.65, -s * 0.35);
    c.closePath();
    c.fillStyle = '#FACC15';
    c.fill();
    c.strokeStyle = '#B45309';
    c.lineWidth = 1.1;
    c.stroke();
    c.beginPath();
    c.ellipse(0, -s * 0.32, s * 0.48, s * 0.28, 0, 0, Math.PI * 2);
    c.fillStyle = '#FEF08A';
    c.fill();
    c.strokeStyle = '#CA8A04';
    c.lineWidth = 0.8;
    c.stroke();
  }

  function drawRedEnvelope(c, s) {
    const rw = s * 1.15;
    const rh = s * 1.45;
    c.fillStyle = '#DC2626';
    c.strokeStyle = '#991B1B';
    c.lineWidth = 1;
    c.beginPath();
    c.rect(-rw / 2, -rh / 2, rw, rh);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-rw / 2, -rh * 0.18);
    c.quadraticCurveTo(0, rh * 0.14, rw / 2, -rh * 0.18);
    c.strokeStyle = '#FACC15';
    c.lineWidth = 1.2;
    c.stroke();
    c.beginPath();
    c.arc(0, -rh * 0.04, s * 0.22, 0, Math.PI * 2);
    c.fillStyle = '#FACC15';
    c.fill();
  }

  function drawSakuraPetal(c, s, color) {
    c.beginPath();
    c.moveTo(0, -s);
    c.bezierCurveTo(s * 0.85, -s * 0.7, s * 0.9, s * 0.55, 0, s);
    c.bezierCurveTo(-s * 0.9, s * 0.55, -s * 0.85, -s * 0.7, 0, -s);
    c.fillStyle = color;
    c.fill();
    c.strokeStyle = 'rgba(190, 24, 93, 0.42)';
    c.lineWidth = 0.85;
    c.stroke();
  }

  function drawSkyLantern(c, s, flicker) {
    const lw = s * 1.25;
    const lh = s * 1.65;
    // 暖橘外暈
    const glow = c.createRadialGradient(0, lh * 0.25, 1, 0, lh * 0.1, s * 1.6);
    glow.addColorStop(0, `rgba(251, 191, 36, ${0.42 + flicker * 0.18})`);
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(0, lh * 0.1, s * 1.6, 0, Math.PI * 2);
    c.fill();

    // 天燈本體
    c.beginPath();
    c.moveTo(-lw * 0.36, lh * 0.5);
    c.quadraticCurveTo(-lw * 0.65, -lh * 0.15, -lw * 0.3, -lh * 0.5);
    c.quadraticCurveTo(0, -lh * 0.62, lw * 0.3, -lh * 0.5);
    c.quadraticCurveTo(lw * 0.65, -lh * 0.15, lw * 0.36, lh * 0.5);
    c.closePath();
    const bodyGrad = c.createLinearGradient(0, -lh * 0.5, 0, lh * 0.5);
    bodyGrad.addColorStop(0, '#EA580C');
    bodyGrad.addColorStop(0.55, '#FB923C');
    bodyGrad.addColorStop(1, '#FDE047');
    c.fillStyle = bodyGrad;
    c.fill();
    c.strokeStyle = 'rgba(154, 52, 18, 0.55)';
    c.lineWidth = 1;
    c.stroke();

    // 燈底火光
    c.beginPath();
    c.arc(0, lh * 0.38, s * (0.2 + flicker * 0.07), 0, Math.PI * 2);
    c.fillStyle = '#FEF9C3';
    c.fill();
  }

  function drawMapleLeaf(c, s, color) {
    c.beginPath();
    c.moveTo(0, -s);
    c.lineTo(s * 0.28, -s * 0.35);
    c.lineTo(s * 0.95, -s * 0.4);
    c.lineTo(s * 0.45, s * 0.1);
    c.lineTo(s * 0.72, s * 0.65);
    c.lineTo(0, s * 0.35);
    c.lineTo(-s * 0.72, s * 0.65);
    c.lineTo(-s * 0.45, s * 0.1);
    c.lineTo(-s * 0.95, -s * 0.4);
    c.lineTo(-s * 0.28, -s * 0.35);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.strokeStyle = 'rgba(124, 45, 18, 0.48)';
    c.lineWidth = 0.85;
    c.stroke();
  }

  function drawMiniBat(c, s, flap) {
    const wingY = Math.sin(flap) * s * 0.45;
    c.beginPath();
    c.moveTo(0, -s * 0.22);
    c.quadraticCurveTo(s * 0.55, -s * 0.65 + wingY, s * 1.15, -s * 0.08 + wingY);
    c.quadraticCurveTo(s * 0.65, s * 0.18 + wingY * 0.4, s * 0.3, s * 0.28);
    c.lineTo(0, s * 0.4);
    c.lineTo(-s * 0.3, s * 0.28);
    c.quadraticCurveTo(-s * 0.65, s * 0.18 + wingY * 0.4, -s * 1.15, -s * 0.08 + wingY);
    c.quadraticCurveTo(-s * 0.55, -s * 0.65 + wingY, 0, -s * 0.22);
    c.closePath();
    c.fillStyle = '#312E81';
    c.fill();
    c.strokeStyle = 'rgba(168, 85, 247, 0.55)';
    c.lineWidth = 0.85;
    c.stroke();
  }

  function stepFrame(ts) {
    if (!activeTheme || document.hidden) {
      rafId = null;
      return;
    }

    const dt = lastTs ? Math.min(34, ts - lastTs) / 16.667 : 1;
    lastTs = ts;

    clearCanvas();

    // 1. 跨年煙火定期在上方 30% 綻放
    if (activeTheme === 'newyear') {
      if (ts >= nextFireworkAt) {
        spawnFireworkBurst();
        nextFireworkAt = ts + 1400 + Math.random() * 1700;
      }
      for (let i = fireworks.length - 1; i >= 0; i--) {
        const fw = fireworks[i];
        fw.x += fw.vx * dt;
        fw.y += fw.vy * dt;
        fw.vy += 0.025 * dt;
        fw.vx *= 0.985;
        fw.life -= fw.decay * dt;
        if (fw.life <= 0) {
          fireworks.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, fw.life * 0.64);
        ctx.fillStyle = fw.color;
        ctx.shadowColor = fw.color;
        ctx.shadowBlur = 5;
        ctx.beginPath();
        ctx.arc(fw.x, fw.y, fw.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. 更新與繪製主題粒子
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.phase += (p.swaySpeed || 0.02) * dt;

      if (activeTheme === 'christmas') {
        p.x += (p.vx + Math.sin(p.phase) * p.swayAmp) * dt;
        p.y += p.vy * dt;
        p.rot += p.rotSpeed * dt;
        if (p.y > height + 20) Object.assign(p, makeParticle('christmas', false));
        if (p.x < -20) p.x = width + 18;
        if (p.x > width + 20) p.x = -18;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.kind === 'flake') {
          drawSixPointSnowflake(ctx, p.r, p.alpha);
        } else {
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.strokeStyle = 'rgba(2, 132, 199, 0.5)';
          ctx.lineWidth = 0.9;
          ctx.shadowColor = 'rgba(56, 189, 248, 0.45)';
          ctx.shadowBlur = 5;
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      } else if (activeTheme === 'newyear') {
        p.x += (p.vx + Math.sin(p.phase) * 0.4) * dt;
        p.y += p.vy * dt;
        p.flip += p.flipSpeed * dt;
        p.rot += p.rotSpeed * dt;
        if (p.y > height + 20) Object.assign(p, makeParticle('newyear', false));

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(Math.cos(p.flip), 1);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      } else if (activeTheme === 'lunar') {
        p.x += (p.vx + Math.sin(p.phase) * 0.45) * dt;
        p.y += p.vy * dt;
        p.flip += p.flipSpeed * dt;
        p.rot += p.rotSpeed * dt;
        if (p.y > height + 26) Object.assign(p, makeParticle('lunar', false));

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        if (p.kind === 'spark') {
          ctx.fillStyle = '#F59E0B';
          ctx.shadowColor = 'rgba(217, 119, 6, 0.5)';
          ctx.shadowBlur = 4;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const sx = 0.25 + Math.abs(Math.cos(p.flip)) * 0.75;
          ctx.scale(sx, 1);
          if (p.kind === 'ingot') drawMiniIngot(ctx, p.size);
          else drawRedEnvelope(ctx, p.size);
        }
        ctx.restore();
      } else if (activeTheme === 'sakura') {
        p.x += (p.vx + Math.sin(p.phase) * 0.55) * dt;
        p.y += p.vy * dt;
        p.flip += p.flipSpeed * dt;
        p.rot += p.rotSpeed * dt;
        if (p.y > height + 22 || p.x > width + 30) {
          const next = makeParticle('sakura', false);
          if (Math.random() < 0.35) {
            next.x = -16;
            next.y = Math.random() * height * 0.75;
          }
          Object.assign(p, next);
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(Math.cos(p.flip) * 0.8 + 0.2, Math.sin(p.flip * 0.7) * 0.35 + 0.65);
        ctx.globalAlpha = p.alpha;
        drawSakuraPetal(ctx, p.size, p.color);
        ctx.restore();
      } else if (activeTheme === 'midautumn') {
        p.x += (p.vx + Math.sin(p.phase) * 0.3) * dt;
        p.y += p.vy * dt;
        p.flickerPhase += 0.12 * dt;
        if (p.y < -36) Object.assign(p, makeParticle('midautumn', false));

        const topFade = p.y < height * 0.22 ? Math.max(0, p.y / (height * 0.22)) : 1;
        const flicker = 0.5 + 0.5 * Math.sin(p.flickerPhase);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.sin(p.phase) * 0.08);
        ctx.globalAlpha = p.alpha * topFade;
        drawSkyLantern(ctx, p.size, flicker);
        ctx.restore();
      } else if (activeTheme === 'halloween') {
        p.x += (p.vx + Math.sin(p.phase) * 0.45) * dt;
        p.y += p.vy * dt;
        p.flap += 0.16 * dt;
        p.rot += p.rotSpeed * dt;
        if (p.y > height + 24 || p.x > width + 32) {
          const next = makeParticle('halloween', false);
          if (Math.random() < 0.35) {
            next.x = -20;
            next.y = Math.random() * height * 0.7;
          }
          Object.assign(p, next);
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.globalAlpha = p.alpha;
        if (p.kind === 'bat') {
          drawMiniBat(ctx, p.size, p.flap);
        } else {
          ctx.rotate(p.rot);
          drawMapleLeaf(ctx, p.size, p.color);
        }
        ctx.restore();
      }
    }

    rafId = window.requestAnimationFrame(stepFrame);
  }

  function clearFlyby() {
    if (flybyTimer) {
      clearTimeout(flybyTimer);
      flybyTimer = null;
    }
    if (flybyRoot) flybyRoot.innerHTML = '';
  }

  function triggerFlybyOnce() {
    if (!activeTheme || !flybyRoot || document.hidden) return;
    const svgBuilder = FESTIVE_FLYBY_SVGS[activeTheme];
    if (!svgBuilder) return;

    flybyRoot.innerHTML = '';
    const isL2R = flybyDirectionToggle;
    flybyDirectionToggle = !flybyDirectionToggle;

    const topVh = (8 + Math.random() * 27).toFixed(1); // 螢幕上方 8%～35%
    const durationSec = isMobileViewport() ? (7.2 + Math.random() * 2.2) : (9.2 + Math.random() * 2.8);

    const actor = document.createElement('div');
    actor.className = `festive-flyby-actor ${isL2R ? 'dir-l2r' : 'dir-r2l'}`;
    actor.style.top = `${topVh}vh`;
    actor.style.setProperty('--fly-duration', `${durationSec.toFixed(2)}s`);
    actor.innerHTML = `
      <div class="festive-flyby-bob">
        <div class="festive-flyby-flip ${isL2R ? '' : 'is-flipped'}">
          ${svgBuilder()}
        </div>
      </div>
    `;
    actor.addEventListener('animationend', () => {
      if (actor.parentNode) actor.remove();
    }, { once: true });

    flybyRoot.appendChild(actor);
  }

  function scheduleNextFlyby(isPreview = false) {
    if (flybyTimer) {
      clearTimeout(flybyTimer);
      flybyTimer = null;
    }
    if (!activeTheme || document.hidden) return;

    // 切換主題後 2 秒內（約 1.3s）先飛越一次供預覽；之後每 18～28 秒隨機飛越一次
    const delayMs = isPreview ? 1300 : (18000 + Math.random() * 10000);
    flybyTimer = setTimeout(() => {
      triggerFlybyOnce();
      scheduleNextFlyby(false);
    }, delayMs);
  }

  function stopLoopAndClear() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = 0;
    fireworks = [];
    clearFlyby();
    clearCanvas();
  }

  function startTheme(theme, withPreviewFlyby = true) {
    stopLoopAndClear();
    activeTheme = theme || null;
    if (!activeTheme || document.hidden) return;

    resizeCanvas();
    const cap = getParticleCap(activeTheme);
    particles = [];
    for (let i = 0; i < cap; i++) {
      particles.push(makeParticle(activeTheme, true));
    }
    nextFireworkAt = performance.now() + 250;
    rafId = window.requestAnimationFrame(stepFrame);
    scheduleNextFlyby(withPreviewFlyby);
  }

  function resolveEffectiveTheme(mode) {
    if (mode === 'off') return null;
    if (mode === 'auto') return detectAutoFestiveTheme(new Date());
    if (FESTIVE_FLYBY_SVGS[mode]) return mode;
    return null;
  }

  function getAutoStatusText() {
    const detected = detectAutoFestiveTheme(new Date());
    if (detected && FESTIVE_META_MAP[detected]) {
      return `今日偵測：${FESTIVE_META_MAP[detected].emoji} ${FESTIVE_META_MAP[detected].label}`;
    }
    return '今日非節慶期間（靜音待機）';
  }

  function syncFestiveUI() {
    const headerBtn = document.getElementById('btn-festive-menu');
    const headerEmoji = document.getElementById('festive-header-emoji');
    const popHint = document.getElementById('festive-popover-auto-hint');
    const popList = document.getElementById('festive-popover-list');
    const settingsGrid = document.getElementById('festive-settings-grid');
    const settingsAutoBadge = document.getElementById('festive-settings-auto-badge');

    const effective = resolveEffectiveTheme(savedMode);
    const autoText = getAutoStatusText();

    if (headerEmoji && headerBtn) {
      let displayEmoji = '✨';
      if (savedMode === 'off') {
        displayEmoji = '✨';
      } else if (effective && FESTIVE_META_MAP[effective]) {
        displayEmoji = FESTIVE_META_MAP[effective].emoji;
      } else {
        displayEmoji = '✨';
      }
      headerEmoji.textContent = displayEmoji;
      headerBtn.classList.toggle('is-off', savedMode === 'off');
      headerBtn.classList.toggle('is-active', Boolean(effective));
      const modeLabel = (FESTIVE_META_MAP[savedMode] && FESTIVE_META_MAP[savedMode].label) || '節慶特效';
      headerBtn.title = savedMode === 'auto'
        ? `節慶特效：自動依節日（${autoText}）`
        : `節慶特效：${modeLabel}`;
    }

    if (popHint) popHint.textContent = autoText;
    if (settingsAutoBadge) settingsAutoBadge.textContent = autoText;

    if (popList) {
      popList.innerHTML = FESTIVE_MODES.map((m) => {
        const isSelected = savedMode === m.key;
        const metaTxt = m.key === 'auto'
          ? (detectAutoFestiveTheme(new Date()) ? `${FESTIVE_META_MAP[detectAutoFestiveTheme(new Date())].emoji} 生效中` : '待機')
          : m.shortSub;
        return `
          <button type="button" class="festive-option-btn ${isSelected ? 'active' : ''}" data-festive-select="${m.key}" role="menuitemradio" aria-checked="${isSelected ? 'true' : 'false'}">
            <span class="festive-option-left">
              <span>${m.emoji}</span>
              <span>${escapeHtml(m.label)}</span>
            </span>
            <span class="festive-option-meta">${isSelected ? '✓ ' : ''}${escapeHtml(metaTxt)}</span>
          </button>
        `;
      }).join('');
    }

    if (settingsGrid) {
      settingsGrid.innerHTML = FESTIVE_MODES.map((m) => {
        const isSelected = savedMode === m.key;
        return `
          <button type="button" class="festive-setting-card ${isSelected ? 'active' : ''}" data-festive-select="${m.key}">
            <span class="festive-setting-emoji">${m.emoji}</span>
            <span>${escapeHtml(m.label)}</span>
            <span class="festive-setting-sub">${escapeHtml(m.shortSub)}</span>
          </button>
        `;
      }).join('');
    }
  }

  function setMode(mode, opts = {}) {
    const valid = FESTIVE_META_MAP[mode] ? mode : 'christmas';
    savedMode = valid;
    try {
      localStorage.setItem(STORAGE_KEYS.FESTIVE_THEME, valid);
    } catch (_) {}

    const effective = resolveEffectiveTheme(valid);
    startTheme(effective, true);
    syncFestiveUI();

    if (opts.notify) {
      if (valid === 'off') {
        showToast('🚫 已關閉節慶特效（進入極致省電模式）', 'ok');
      } else if (valid === 'auto') {
        showToast(`🤖 已切換為自動依節日（${getAutoStatusText()}）`, 'ok');
      } else {
        const meta = FESTIVE_META_MAP[valid];
        showToast(`${meta.emoji} 已切換為「${meta.label}」特效（2 秒內飛越彩蛋預覽）`, 'ok');
      }
    }
  }

  function closePopover() {
    const pop = document.getElementById('festive-popover');
    const btn = document.getElementById('btn-festive-menu');
    if (pop) pop.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function togglePopover() {
    const pop = document.getElementById('festive-popover');
    const btn = document.getElementById('btn-festive-menu');
    if (!pop || !btn) return;
    const willOpen = pop.classList.contains('hidden');
    if (willOpen) syncFestiveUI();
    pop.classList.toggle('hidden', !willOpen);
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  }

  function init() {
    canvas = document.getElementById('festive-canvas');
    flybyRoot = document.getElementById('festive-flyby');
    if (!canvas || !flybyRoot) return;
    ctx = canvas.getContext('2d');

    const stored = localStorage.getItem(STORAGE_KEYS.FESTIVE_THEME);
    savedMode = (stored && FESTIVE_META_MAP[stored]) ? stored : 'christmas';

    const menuBtn = document.getElementById('btn-festive-menu');
    const pop = document.getElementById('festive-popover');
    const settingsGrid = document.getElementById('festive-settings-grid');

    if (menuBtn) {
      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePopover();
      });
    }

    if (pop) {
      pop.addEventListener('click', (e) => {
        const opt = e.target.closest('[data-festive-select]');
        if (!opt) return;
        setMode(opt.dataset.festiveSelect, { notify: true });
        closePopover();
      });
    }

    if (settingsGrid) {
      settingsGrid.addEventListener('click', (e) => {
        const opt = e.target.closest('[data-festive-select]');
        if (!opt) return;
        setMode(opt.dataset.festiveSelect, { notify: true });
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.festive-picker-anchor')) {
        closePopover();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePopover();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoopAndClear();
      } else {
        const eff = resolveEffectiveTheme(savedMode);
        if (eff) startTheme(eff, false);
      }
    });

    window.addEventListener('resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!activeTheme) return;
        resizeCanvas();
        const cap = getParticleCap(activeTheme);
        if (particles.length > cap) {
          particles.length = cap;
        } else {
          while (particles.length < cap) {
            particles.push(makeParticle(activeTheme, true));
          }
        }
      }, 150);
    });

    syncFestiveUI();
    const initialEffective = resolveEffectiveTheme(savedMode);
    if (initialEffective) {
      startTheme(initialEffective, true);
    }
  }

  return {
    init,
    setMode,
    detectAutoFestiveTheme,
    getChineseLunarMonthDay,
    getState: () => ({ savedMode, activeTheme, particleCount: particles.length, isRunning: rafId !== null }),
  };
})();

if (typeof window !== 'undefined') {
  window.FestiveFX = FestiveFX;
}

// ============================ 啟動流程 & SW 註冊 ============================

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloading) {
        reloading = true;
        window.location.reload();
      }
    });
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // 清除舊版類股雷達 localStorage 快取，確保顯示最新細項分類結構
  ['stp_cache_sectors_v1', 'stp_cache_sectors_v2', 'stp_cache_sectors_v3', 'stp_cache_dashboard_v3'].forEach((k) => {
    localStorage.removeItem(k);
  });
  applyTheme(state.uiTheme);
  bindEvents();
  bindScreenshotImportEvents();
  bindPortfolioXrayEvents();
  FestiveFX.init();
  updatePrivacyToggleUI();
  updateHeaderMeta();
  loadDashboardSWR(true);
  registerServiceWorker();
});
