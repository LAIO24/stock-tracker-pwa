/**
 * ============================================================================
 * 台美股淨值、槓桿與策略追蹤 PWA — Vanilla JS 前端核心
 * ----------------------------------------------------------------------------
 * - 零依賴（Pure HTML5 / CSS3 / Vanilla JS）
 * - 支援 Stale-While-Revalidate (localStorage 秒開快取 + 背景無縫更新)
 * - 支援純展示模式假資料（未填入 GAS_API_URL 時立即可預覽與操作）
 * - doPost 一律使用 Content-Type: text/plain;charset=utf-8 避開 GAS CORS 預檢
 * ============================================================================
 */

'use strict';

// 可直接在此填入部署後的 Google Apps Script Web App URL，亦可於介面右上角齒輪設定
const GAS_API_URL = '';

const STORAGE_KEYS = {
  API_URL: 'stp_gas_api_url',
  CACHE_DASHBOARD: 'stp_cache_dashboard',
  CACHE_SECTORS: 'stp_cache_sectors',
  DEMO_DB: 'stp_demo_db_v1',
};

const DEFAULT_BROKERS = ['永豐大戶投', '元大投資先生'];

// ============================ 全域應用程式狀態 ============================

const state = {
  activeTab: 'dashboard',
  dashboardBroker: 'ALL',
  portfolioBroker: 'ALL',
  portfolioMarket: 'ALL',

  // 類股雷達狀態
  sectorMajor: 'ALL',
  sectorPeriod: '1d', // '1d' | '5d' | '20d'
  sectorSortDesc: true,
  sectorSearch: '',
  sectorExpanded: {}, // Map<groupKey, boolean>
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
    meta: { usdTwd: 32.15, sp500Live: null, lastUpdateSummary: null },
  },
  sectors: null,
  lastUpdatedText: '尚未更新',
  isRefreshing: false,
};

// ============================ 展示模式假資料 ============================

function createInitialDemoDB() {
  const navHistory = buildDemoNavHistory();
  return {
    dashboard: {
      holdings: [
        {
          ID: 'H-DEMO-001',
          _rowIndex: 2,
          券商: '永豐大戶投',
          市場: 'TW',
          代號: '2330',
          名稱: '台積電',
          股數: 1000,
          成本均價: 960,
          現價: 1035,
          '漲跌幅%': 1.97,
          交易類型: '現股',
          借款金額: 0,
          '貸款利率%': 0,
          採用策略: '網格建倉(起手兩基數)',
          智慧單設定紀錄: '防守停損 864｜移動停利回檔 8% (觸發參考 1050)',
          更新時間: '2026-11-30 14:35:00',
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
          現價: 558,
          '漲跌幅%': 2.57,
          交易類型: '融資',
          借款金額: 300000,
          '貸款利率%': 6.25,
          採用策略: '網格建倉(起手兩基數)',
          智慧單設定紀錄: '防守停損 459｜下一階加碼 484.5｜移動停利回檔 8%',
          更新時間: '2026-11-30 14:35:00',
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
          現價: 138.8,
          '漲跌幅%': 1.83,
          交易類型: '現股',
          借款金額: 0,
          '貸款利率%': 0,
          採用策略: '波段趨勢動能',
          智慧單設定紀錄: '防守停損 114.54｜移動停利回檔 6%',
          更新時間: '2026-11-30 14:35:00',
        },
        {
          ID: 'H-DEMO-004',
          _rowIndex: 5,
          券商: '永豐大戶投',
          市場: 'US',
          代號: 'TSM',
          名稱: '台積電ADR',
          股數: 18.25,
          成本均價: 178,
          現價: 192.4,
          '漲跌幅%': 1.26,
          交易類型: '現股',
          借款金額: 0,
          '貸款利率%': 0,
          採用策略: '網格建倉(起手兩基數)',
          智慧單設定紀錄: '防守停損 160.2｜下一階加碼 169.1',
          更新時間: '2026-11-30 14:35:00',
        },
        {
          ID: 'H-DEMO-005',
          _rowIndex: 6,
          券商: '元大投資先生',
          市場: 'TW',
          代號: '0050',
          名稱: '元大台灣50',
          股數: 5000,
          成本均價: 182.5,
          現價: 194.2,
          '漲跌幅%': 0.88,
          交易類型: '質押',
          借款金額: 420000,
          '貸款利率%': 2.45,
          採用策略: '網格建倉(起手兩基數)',
          智慧單設定紀錄: '質押長抱核心｜回檔 5% 補基數 173.4',
          更新時間: '2026-11-30 14:35:00',
        },
        {
          ID: 'H-DEMO-006',
          _rowIndex: 7,
          券商: '元大投資先生',
          市場: 'TW',
          代號: '3037',
          名稱: '欣興',
          股數: 2000,
          成本均價: 168,
          現價: 158.5,
          '漲跌幅%': -1.55,
          交易類型: '融資',
          借款金額: 190000,
          '貸款利率%': 6.35,
          採用策略: '網格建倉(起手兩基數)',
          智慧單設定紀錄: '下一階加碼 159.6｜防守停損 151.2',
          更新時間: '2026-11-30 14:35:00',
        },
        {
          ID: 'H-DEMO-007',
          _rowIndex: 8,
          券商: '元大投資先生',
          市場: 'TW',
          代號: '4979',
          名稱: '華星光',
          股數: 1000,
          成本均價: 175,
          現價: 159,
          '漲跌幅%': -2.45,
          交易類型: '現股',
          借款金額: 0,
          '貸款利率%': 0,
          採用策略: '網格建倉(起手兩基數)',
          智慧單設定紀錄: '下一階加碼 166.25｜防守停損 157.5',
          更新時間: '2026-11-30 14:35:00',
        },
      ],
      funds: [
        {
          _rowIndex: 2,
          券商: '永豐大戶投',
          投入總本金: 1650000,
          可用現金TWD: 280000,
          可用現金USD: 4200,
          融資總額: 300000,
          質押總額: 0,
          融券保證金: 0,
          備註: '台股核心 + 美股複委託',
        },
        {
          _rowIndex: 3,
          券商: '元大投資先生',
          投入總本金: 1150000,
          可用現金TWD: 195000,
          可用現金USD: 0,
          融資總額: 190000,
          質押總額: 420000,
          融券保證金: 0,
          備註: '0050 質押與波段操作',
        },
      ],
      navHistory,
      strategies: [
        {
          _rowIndex: 2,
          策略名稱: '網格建倉(起手兩基數)',
          初始基數設定: '起手2基數',
          買進前檢查項目JSON: JSON.stringify([
            '確認資金輪動位階與大盤多空環境',
            '確認單檔曝險未超過總資金上限 (20%)',
            '確認關鍵防守停損點與最大可承受虧損',
          ]),
          '網格間距%': 5,
          '移動停利回檔%': 8,
          '防守停損%': 10,
          備註: '起手建立兩基數，回檔達網格間距分批加碼，嚴守移動停利與防守停損。',
        },
        {
          _rowIndex: 3,
          策略名稱: '波段趨勢動能',
          初始基數設定: '單筆突破試單',
          買進前檢查項目JSON: JSON.stringify([
            '確認所屬細項類股為今日或近5日強勢族群',
            '確認成交量放大且突破前高壓力區',
            '確認融資/質押整體槓桿倍數低於 1.6x',
          ]),
          '網格間距%': 3.5,
          '移動停利回檔%': 6,
          '防守停損%': 7,
          備註: '適合強勢主流股右側追擊，採用較緊的移動停利鎖住波段獲利。',
        },
      ],
      meta: {
        usdTwd: 32.18,
        sp500Live: 6032.4,
        lastUpdateSummary: { date: '2026-11-30', timestamp: '2026-11-30 14:35:00' },
      },
    },
    sectors: {
      summary: { totalStocks: 20, majorCategoryCount: 5, subCategoryCount: 8 },
      subCategoryRanking: [
        { subCategory: '光通訊', majorCategories: ['通訊網路'], count: 3, avgChangePct: 3.42, avgChange5d: 8.65, avgChange20d: 18.4, upCount: 3, downCount: 0, flatCount: 0 },
        { subCategory: 'AI伺服器', majorCategories: ['電子上游', '電子中游', '通訊網路'], count: 5, avgChangePct: 2.31, avgChange5d: 6.18, avgChange20d: 14.92, upCount: 4, downCount: 1, flatCount: 0 },
        { subCategory: '電子上游-銅箔基板(CCL)', majorCategories: ['電子上游'], count: 2, avgChangePct: 2.15, avgChange5d: 5.4, avgChange20d: 12.6, upCount: 2, downCount: 0, flatCount: 0 },
        { subCategory: '電子中游-金屬製品', majorCategories: ['電子中游'], count: 2, avgChangePct: 1.85, avgChange5d: 4.9, avgChange20d: 11.2, upCount: 2, downCount: 0, flatCount: 0 },
        { subCategory: '美國半導體ETF', majorCategories: ['美股板塊ETF'], count: 2, avgChangePct: 1.48, avgChange5d: 3.72, avgChange20d: 9.85, upCount: 2, downCount: 0, flatCount: 0 },
        { subCategory: '傳產-重電儲能', majorCategories: ['傳產'], count: 2, avgChangePct: 0.62, avgChange5d: -1.35, avgChange20d: 4.1, upCount: 1, downCount: 1, flatCount: 0 },
        { subCategory: '電子上游-被動元件', majorCategories: ['電子上游'], count: 2, avgChangePct: -0.45, avgChange5d: 1.2, avgChange20d: -2.8, upCount: 0, downCount: 2, flatCount: 0 },
        { subCategory: '電子上游-ABF', majorCategories: ['電子上游'], count: 3, avgChangePct: -1.12, avgChange5d: -3.84, avgChange20d: -6.45, upCount: 1, downCount: 2, flatCount: 0 },
        { subCategory: '電子上游-記憶體製造', majorCategories: ['電子上游'], count: 2, avgChangePct: -1.68, avgChange5d: -4.2, avgChange20d: -9.3, upCount: 0, downCount: 2, flatCount: 0 },
      ],
      majorCategories: [
        {
          majorCategory: '通訊網路',
          stockCount: 3,
          subGroupCount: 2,
          avgChangePct: 3.42,
          avgChange5d: 8.65,
          avgChange20d: 18.4,
          subGroups: [
            {
              majorCategory: '通訊網路',
              subCategory: '光通訊',
              count: 3,
              avgChangePct: 3.42,
              avgChange5d: 8.65,
              avgChange20d: 18.4,
              stocks: [
                { majorCategory: '通訊網路', subCategories: ['光通訊', 'AI伺服器'], market: 'TW', symbol: '6442', name: '光聖', price: 512, changePct: 6.45, change5d: 14.2, change20d: 29.8 },
                { majorCategory: '通訊網路', subCategories: ['光通訊'], market: 'TW', symbol: '3363', name: '上詮', price: 248, changePct: 2.89, change5d: 7.8, change20d: 19.1 },
                { majorCategory: '通訊網路', subCategories: ['光通訊', 'AI伺服器'], market: 'TW', symbol: '4979', name: '華星光', price: 159, changePct: 0.92, change5d: 3.95, change20d: 6.3 },
              ],
            },
            {
              majorCategory: '通訊網路',
              subCategory: 'AI伺服器',
              count: 2,
              avgChangePct: 3.69,
              avgChange5d: 9.08,
              avgChange20d: 18.05,
              stocks: [
                { majorCategory: '通訊網路', subCategories: ['光通訊', 'AI伺服器'], market: 'TW', symbol: '6442', name: '光聖', price: 512, changePct: 6.45, change5d: 14.2, change20d: 29.8 },
                { majorCategory: '通訊網路', subCategories: ['光通訊', 'AI伺服器'], market: 'TW', symbol: '4979', name: '華星光', price: 159, changePct: 0.92, change5d: 3.95, change20d: 6.3 },
              ],
            },
          ],
        },
        {
          majorCategory: '電子中游',
          stockCount: 2,
          subGroupCount: 2,
          avgChangePct: 1.85,
          avgChange5d: 4.9,
          avgChange20d: 11.2,
          subGroups: [
            {
              majorCategory: '電子中游',
              subCategory: '電子中游-金屬製品',
              count: 2,
              avgChangePct: 1.85,
              avgChange5d: 4.9,
              avgChange20d: 11.2,
              stocks: [
                { majorCategory: '電子中游', subCategories: ['電子中游-金屬製品', 'AI伺服器'], market: 'TW', symbol: '2059', name: '川湖', price: 1465, changePct: 2.45, change5d: 6.1, change20d: 14.5 },
                { majorCategory: '電子中游', subCategories: ['電子中游-金屬製品', 'AI伺服器'], market: 'TW', symbol: '8210', name: '勤誠', price: 292, changePct: 1.25, change5d: 3.7, change20d: 7.9 },
              ],
            },
            {
              majorCategory: '電子中游',
              subCategory: 'AI伺服器',
              count: 2,
              avgChangePct: 1.85,
              avgChange5d: 4.9,
              avgChange20d: 11.2,
              stocks: [
                { majorCategory: '電子中游', subCategories: ['電子中游-金屬製品', 'AI伺服器'], market: 'TW', symbol: '2059', name: '川湖', price: 1465, changePct: 2.45, change5d: 6.1, change20d: 14.5 },
                { majorCategory: '電子中游', subCategories: ['電子中游-金屬製品', 'AI伺服器'], market: 'TW', symbol: '8210', name: '勤誠', price: 292, changePct: 1.25, change5d: 3.7, change20d: 7.9 },
              ],
            },
          ],
        },
        {
          majorCategory: '美股板塊ETF',
          stockCount: 2,
          subGroupCount: 1,
          avgChangePct: 1.48,
          avgChange5d: 3.72,
          avgChange20d: 9.85,
          subGroups: [
            {
              majorCategory: '美股板塊ETF',
              subCategory: '美國半導體ETF',
              count: 2,
              avgChangePct: 1.48,
              avgChange5d: 3.72,
              avgChange20d: 9.85,
              stocks: [
                { majorCategory: '美股板塊ETF', subCategories: ['美國半導體ETF'], market: 'US', symbol: 'NVDA', name: 'NVIDIA', price: 138.8, changePct: 1.83, change5d: 4.95, change20d: 13.4 },
                { majorCategory: '美股板塊ETF', subCategories: ['美國半導體ETF'], market: 'US', symbol: 'SOXX', name: 'iShares半導體ETF', price: 229.4, changePct: 1.13, change5d: 2.49, change20d: 6.3 },
              ],
            },
          ],
        },
        {
          majorCategory: '傳產',
          stockCount: 2,
          subGroupCount: 1,
          avgChangePct: 0.62,
          avgChange5d: -1.35,
          avgChange20d: 4.1,
          subGroups: [
            {
              majorCategory: '傳產',
              subCategory: '傳產-重電儲能',
              count: 2,
              avgChangePct: 0.62,
              avgChange5d: -1.35,
              avgChange20d: 4.1,
              stocks: [
                { majorCategory: '傳產', subCategories: ['傳產-重電儲能'], market: 'TW', symbol: '1519', name: '華城', price: 625, changePct: 1.46, change5d: -0.8, change20d: 6.2 },
                { majorCategory: '傳產', subCategories: ['傳產-重電儲能'], market: 'TW', symbol: '1513', name: '中興電', price: 162, changePct: -0.22, change5d: -1.9, change20d: 2.0 },
              ],
            },
          ],
        },
        {
          majorCategory: '電子上游',
          stockCount: 9,
          subGroupCount: 5,
          avgChangePct: -0.21,
          avgChange5d: -0.62,
          avgChange20d: 0.9,
          subGroups: [
            {
              majorCategory: '電子上游',
              subCategory: '電子上游-銅箔基板(CCL)',
              count: 2,
              avgChangePct: 2.15,
              avgChange5d: 5.4,
              avgChange20d: 12.6,
              stocks: [
                { majorCategory: '電子上游', subCategories: ['電子上游-銅箔基板(CCL)', 'AI伺服器'], market: 'TW', symbol: '2383', name: '台光電', price: 558, changePct: 2.57, change5d: 6.4, change20d: 15.1 },
                { majorCategory: '電子上游', subCategories: ['電子上游-銅箔基板(CCL)'], market: 'TW', symbol: '6274', name: '台燿', price: 184, changePct: 1.73, change5d: 4.4, change20d: 10.1 },
              ],
            },
            {
              majorCategory: '電子上游',
              subCategory: 'AI伺服器',
              count: 2,
              avgChangePct: 2.27,
              avgChange5d: 5.5,
              avgChange20d: 13.8,
              stocks: [
                { majorCategory: '電子上游', subCategories: ['電子上游-銅箔基板(CCL)', 'AI伺服器'], market: 'TW', symbol: '2383', name: '台光電', price: 558, changePct: 2.57, change5d: 6.4, change20d: 15.1 },
                { majorCategory: '電子上游', subCategories: ['AI伺服器'], market: 'TW', symbol: '2330', name: '台積電', price: 1035, changePct: 1.97, change5d: 4.6, change20d: 12.5 },
              ],
            },
            {
              majorCategory: '電子上游',
              subCategory: '電子上游-被動元件',
              count: 2,
              avgChangePct: -0.45,
              avgChange5d: 1.2,
              avgChange20d: -2.8,
              stocks: [
                { majorCategory: '電子上游', subCategories: ['電子上游-被動元件'], market: 'TW', symbol: '2327', name: '國巨', price: 595, changePct: -0.34, change5d: 1.5, change20d: -2.1 },
                { majorCategory: '電子上游', subCategories: ['電子上游-被動元件'], market: 'TW', symbol: '2492', name: '華新科', price: 96.5, changePct: -0.56, change5d: 0.9, change20d: -3.5 },
              ],
            },
            {
              majorCategory: '電子上游',
              subCategory: '電子上游-ABF',
              count: 3,
              avgChangePct: -1.12,
              avgChange5d: -3.84,
              avgChange20d: -6.45,
              stocks: [
                { majorCategory: '電子上游', subCategories: ['電子上游-ABF'], market: 'TW', symbol: '3189', name: '景碩', price: 102, changePct: -0.49, change5d: -2.9, change20d: -5.1 },
                { majorCategory: '電子上游', subCategories: ['電子上游-ABF'], market: 'TW', symbol: '8046', name: '南電', price: 141, changePct: -1.32, change5d: -4.1, change20d: -7.8 },
                { majorCategory: '電子上游', subCategories: ['電子上游-ABF'], market: 'TW', symbol: '3037', name: '欣興', price: 158.5, changePct: -1.55, change5d: -4.52, change20d: -6.45 },
              ],
            },
            {
              majorCategory: '電子上游',
              subCategory: '電子上游-記憶體製造',
              count: 2,
              avgChangePct: -1.68,
              avgChange5d: -4.2,
              avgChange20d: -9.3,
              stocks: [
                { majorCategory: '電子上游', subCategories: ['電子上游-記憶體製造'], market: 'TW', symbol: '2408', name: '南亞科', price: 42.6, changePct: -1.39, change5d: -3.8, change20d: -8.6 },
                { majorCategory: '電子上游', subCategories: ['電子上游-記憶體製造'], market: 'TW', symbol: '2344', name: '華邦電', price: 19.85, changePct: -1.97, change5d: -4.6, change20d: -10.0 },
              ],
            },
          ],
        },
      ],
    },
  };
}

function buildDemoNavHistory() {
  return [
    { 日期: '2025-12-31', 總淨值TWD: 2450000, 總投入本金: 2450000, 總持股曝險市值: 2980000, 槓桿倍數: 1.22, 預估月利息: 1850, TAIEX收盤: 23035.1, '0050收盤': 195.8, SP500收盤: 5881.6, '當月報酬%': 2.1, '當季報酬%': 4.8, '當年報酬%': 16.4 },
    { 日期: '2026-09-30', 總淨值TWD: 2890000, 總投入本金: 2700000, 總持股曝險市值: 3650000, 槓桿倍數: 1.26, 預估月利息: 2800, TAIEX收盤: 22224.5, '0050收盤': 184.2, SP500收盤: 5762.5, '當月報酬%': 1.4, '當季報酬%': 5.2, '當年報酬%': 7.8 },
    { 日期: '2026-10-31', 總淨值TWD: 3020000, 總投入本金: 2800000, 總持股曝險市值: 3920000, 槓桿倍數: 1.3, 預估月利息: 3320, TAIEX收盤: 22820.4, '0050收盤': 188.6, SP500收盤: 5890.2, '當月報酬%': 1.04, '當季報酬%': 1.04, '當年報酬%': 9.2 },
    { 日期: '2026-11-16', 總淨值TWD: 3095000, 總投入本金: 2800000, 總持股曝險市值: 4040000, 槓桿倍數: 1.31, 預估月利息: 3427, TAIEX收盤: 23110.2, '0050收盤': 190.8, SP500收盤: 5942.8, '當月報酬%': 2.48, '當季報酬%': 3.55, '當年報酬%': 11.9 },
    { 日期: '2026-11-23', 總淨值TWD: 3142000, 總投入本金: 2800000, 總持股曝險市值: 4105000, 槓桿倍數: 1.31, 預估月利息: 3427, TAIEX收盤: 23285.6, '0050收盤': 192.3, SP500收盤: 5985.1, '當月報酬%': 4.04, '當季報酬%': 5.12, '當年報酬%': 13.6 },
    { 日期: '2026-11-30', 總淨值TWD: 3198434, 總投入本金: 2800000, 總持股曝險市值: 4108434, 槓桿倍數: 1.28, 預估月利息: 3427, TAIEX收盤: 23542.8, '0050收盤': 194.2, SP500收盤: 6032.4, '當月報酬%': 5.91, '當季報酬%': 7.01, '當年報酬%': 15.65 },
  ];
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
    } catch (_) { /* fall through */ }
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
  if (!url) {
    throw new Error('尚未設定 GAS Web App URL');
  }
  const sep = url.includes('?') ? '&' : '?';
  const endpoint = `${url}${sep}action=${encodeURIComponent(action)}&_t=${Date.now()}`;
  const res = await fetch(endpoint, { method: 'GET', cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || '後端回傳錯誤');
  }
  return json;
}

/**
 * 呼叫 GAS doPost：
 * 強制使用 Content-Type: text/plain;charset=utf-8，避免瀏覽器觸發 CORS OPTIONS 預檢失敗
 */
async function apiPost(payload) {
  const url = getApiUrl();
  if (!url) {
    return handleDemoMutation(payload);
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || '寫入試算表失敗');
  }
  return json;
}

function handleDemoMutation(payload) {
  const db = getDemoDB();
  const { sheet, operation, id, rowIndex, data } = payload;

  if (sheet === '1_持股明細' || sheet === 'holdings') {
    const list = db.dashboard.holdings;
    if (operation === 'create') {
      const record = {
        ...data,
        ID: data.ID || `H-DEMO-${Date.now().toString().slice(-6)}`,
        _rowIndex: list.length + 2,
        更新時間: formatDateTimeNow(),
      };
      list.push(record);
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

  // 1. Stale: 優先從 localStorage 秒開渲染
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
    } catch (_) { /* ignore broken cache */ }
  }

  if (!forceNetwork) return;

  // 2. Revalidate: 背景抓取最新試算表資料並無縫重繪
  try {
    const res = await apiGet('getDashboard');
    state.dashboard = res.data;
    const nowIso = new Date().toISOString();
    localStorage.setItem(
      STORAGE_KEYS.CACHE_DASHBOARD,
      JSON.stringify({ cachedAt: nowIso, data: res.data })
    );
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
    localStorage.setItem(
      STORAGE_KEYS.CACHE_SECTORS,
      JSON.stringify({ cachedAt: new Date().toISOString(), data: res.data })
    );
    renderSectorsView();
  } catch (err) {
    showToast(`類股資料載入失敗：${err.message}`, 'err');
    if (!state.sectors) {
      renderSectorsView();
    }
  }
}

async function handleManualRefreshPrices() {
  if (state.isRefreshing) return;
  const btn = document.getElementById('btn-refresh');
  state.isRefreshing = true;
  btn.classList.add('is-spinning');

  try {
    if (isDemoMode()) {
      // 展示模式微幅波動模擬即時刷新
      const db = getDemoDB();
      db.dashboard.holdings.forEach((h) => {
        const deltaPct = (Math.random() - 0.48) * 1.4;
        const oldPrice = toNum(h.現價) || toNum(h.成本均價) || 100;
        const nextPrice = roundTo(oldPrice * (1 + deltaPct / 100), h.市場 === 'US' ? 2 : 1);
        h.現價 = nextPrice;
        h['漲跌幅%'] = roundTo((toNum(h['漲跌幅%']) || 0) + deltaPct * 0.35, 2);
        h.更新時間 = formatDateTimeNow();
      });
      saveDemoDB(db);
      state.dashboard = db.dashboard;
      state.lastUpdatedText = `已模擬刷新 ${formatShortTime(new Date().toISOString())}`;
      renderAllDashboardBoundViews();
      updateHeaderMeta();
      showToast('展示模式已模擬更新最新報價', 'ok');
    } else {
      showToast('正在向證交所 / Google Finance 更新股價...', 'warn');
      await apiGet('refreshPrices');
      await loadDashboardSWR(true);
      if (state.activeTab === 'sectors' || state.sectorsLoadedOnce) {
        await loadSectorsSWR(true);
      }
      showToast('股價與每日淨值結算完成！', 'ok');
    }
  } catch (err) {
    showToast(`刷新失敗：${err.message}`, 'err');
  } finally {
    state.isRefreshing = false;
    btn.classList.remove('is-spinning');
  }
}

// ============================ 核心財務計算 ============================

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
 * 依指定券商（或 ALL）即時彙總淨值、曝險、槓桿與月利息
 */
function computePortfolioMetrics(brokerFilter = 'ALL') {
  const usdTwd = getUsdTwdRate();
  const holdings = (state.dashboard.holdings || []).filter(
    (h) => brokerFilter === 'ALL' || String(h.券商).trim() === brokerFilter
  );
  const funds = (state.dashboard.funds || []).filter(
    (f) => brokerFilter === 'ALL' || String(f.券商).trim() === brokerFilter
  );

  let twValueTwd = 0;
  let usValueTwd = 0;
  let longMarketValueTwd = 0;
  let totalExposureTwd = 0;
  let holdingDebtTwd = 0;
  let estMonthlyInterest = 0;
  let totalUnrealizedPnlTwd = 0;

  const enrichedHoldings = holdings.map((h) => {
    const isUS = isUSMarket(h.市場);
    const fx = isUS ? usdTwd : 1;
    const shares = toNum(h.股數) || 0;
    const cost = toNum(h.成本均價) || 0;
    const price = toNum(h.現價) || cost;
    const tradeType = String(h.交易類型 || '現股').trim();
    const loanAmount = toNum(h.借款金額) || 0;
    const loanRate = toNum(h['貸款利率%']) || 0;

    const marketValueTwd = Math.abs(shares) * price * fx;
    const costBasisTwd = Math.abs(shares) * cost * fx;
    const pnlTwd = tradeType === '融券'
      ? costBasisTwd - marketValueTwd
      : marketValueTwd - costBasisTwd;
    const pnlPct = cost > 0
      ? ((tradeType === '融券' ? (cost - price) : (price - cost)) / cost) * 100
      : 0;

    totalExposureTwd += marketValueTwd;
    totalUnrealizedPnlTwd += pnlTwd;
    if (tradeType !== '融券') {
      longMarketValueTwd += marketValueTwd;
    }
    if (isUS) {
      usValueTwd += marketValueTwd;
    } else {
      twValueTwd += marketValueTwd;
    }

    if (loanAmount > 0) {
      holdingDebtTwd += loanAmount;
      if (loanRate > 0) {
        estMonthlyInterest += (loanAmount * (loanRate / 100)) / 12;
      }
    }

    return {
      ...h,
      _isUS: isUS,
      _fx: fx,
      _shares: shares,
      _cost: cost,
      _price: price,
      _marketValueTwd: marketValueTwd,
      _pnlTwd: pnlTwd,
      _pnlPct: pnlPct,
    };
  });

  let totalPrincipal = 0;
  let totalCashTwd = 0;
  let totalCashUsd = 0;
  let totalMarginDebt = 0;
  let totalPledgeDebt = 0;
  let totalShortDeposit = 0;

  funds.forEach((f) => {
    totalPrincipal += toNum(f.投入總本金) || 0;
    totalCashTwd += toNum(f.可用現金TWD) || 0;
    totalCashUsd += toNum(f.可用現金USD) || 0;
    totalMarginDebt += toNum(f.融資總額) || 0;
    totalPledgeDebt += toNum(f.質押總額) || 0;
    totalShortDeposit += toNum(f.融券保證金) || 0;
  });

  const cashAllTwd = totalCashTwd + totalCashUsd * usdTwd;
  const sheet2Debt = totalMarginDebt + totalPledgeDebt;
  const effectiveDebtTwd = sheet2Debt > 0 ? sheet2Debt : holdingDebtTwd;
  const totalNavTwd = longMarketValueTwd + cashAllTwd + totalShortDeposit - effectiveDebtTwd;
  const leverageRatio = totalNavTwd > 0 ? totalExposureTwd / totalNavTwd : 0;

  // 若 2_資金與槓桿未填寫投入本金，fallback 顯示淨值扣未實現損益作為估算自有資金
  const ownCapital = totalPrincipal > 0 ? totalPrincipal : Math.max(0, totalNavTwd - totalUnrealizedPnlTwd);

  return {
    usdTwd,
    totalNavTwd,
    totalExposureTwd,
    ownCapital,
    totalPrincipal,
    effectiveDebtTwd,
    totalMarginDebt,
    totalPledgeDebt,
    cashAllTwd,
    totalCashTwd,
    totalCashUsd,
    twValueTwd,
    usValueTwd,
    leverageRatio,
    estMonthlyInterest,
    totalUnrealizedPnlTwd,
    enrichedHoldings,
  };
}

/**
 * 依 3_每日淨值紀錄 計算個人與大盤（TAIEX / 0050 / S&P 500）的 MTD / QTD / YTD 報酬%
 */
function computeBenchmarkComparisons() {
  const rows = (state.dashboard.navHistory || [])
    .map((r) => ({
      date: normalizeDateStr(r.日期),
      nav: toNum(r.總淨值TWD),
      principal: toNum(r.總投入本金) || 0,
      taiex: toNum(r.TAIEX收盤),
      etf0050: toNum(r['0050收盤']),
      sp500: toNum(r.SP500收盤),
      mtd: toNum(r['當月報酬%']),
      qtd: toNum(r['當季報酬%']),
      ytd: toNum(r['當年報酬%']),
    }))
    .filter((r) => r.date)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  if (rows.length === 0) {
    return null;
  }

  const latest = rows[rows.length - 1];
  const year = latest.date.slice(0, 4);
  const month = Number(latest.date.slice(5, 7));
  const monthStart = `${year}-${pad2(month)}-01`;
  const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
  const quarterStart = `${year}-${pad2(qStartMonth)}-01`;
  const yearStart = `${year}-01-01`;

  const findBase = (startStr) => {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].date < startStr) return rows[i];
    }
    return rows.find((r) => r.date >= startStr) || rows[0];
  };

  const calcIdxReturn = (base, field) => {
    const b = base ? base[field] : null;
    const c = latest[field];
    if (!b || !c || b <= 0) return null;
    return roundTo(((c - b) / b) * 100, 2);
  };

  const calcNavFallback = (base) => {
    if (!base || !base.nav || !latest.nav) return 0;
    const deltaP = latest.principal - base.principal;
    const profit = (latest.nav - base.nav) - deltaP;
    const adjBase = base.nav + Math.max(0, deltaP);
    return adjBase > 0 ? roundTo((profit / adjBase) * 100, 2) : 0;
  };

  const baseM = findBase(monthStart);
  const baseQ = findBase(quarterStart);
  const baseY = findBase(yearStart);

  return [
    {
      label: '當月 (MTD)',
      personal: latest.mtd !== null ? latest.mtd : calcNavFallback(baseM),
      taiex: calcIdxReturn(baseM, 'taiex'),
      etf0050: calcIdxReturn(baseM, 'etf0050'),
      sp500: calcIdxReturn(baseM, 'sp500'),
    },
    {
      label: '當季 (QTD)',
      personal: latest.qtd !== null ? latest.qtd : calcNavFallback(baseQ),
      taiex: calcIdxReturn(baseQ, 'taiex'),
      etf0050: calcIdxReturn(baseQ, 'etf0050'),
      sp500: calcIdxReturn(baseQ, 'sp500'),
    },
    {
      label: '當年 (YTD)',
      personal: latest.ytd !== null ? latest.ytd : calcNavFallback(baseY),
      taiex: calcIdxReturn(baseY, 'taiex'),
      etf0050: calcIdxReturn(baseY, 'etf0050'),
      sp500: calcIdxReturn(baseY, 'sp500'),
    },
  ];
}

/**
 * 比對持股現價與策略規則，產生今日智慧單提醒
 */
function buildSmartOrderAlerts(holdings) {
  const strategies = state.dashboard.strategies || [];
  const defaultStrat = strategies[0] || { '網格間距%': 5, '移動停利回檔%': 8, '防守停損%': 10 };
  const alerts = [];

  holdings.forEach((h) => {
    const cost = toNum(h.成本均價);
    const price = toNum(h.現價);
    if (!cost || !price || cost <= 0) return;

    const stratName = String(h.採用策略 || '').trim();
    const strat = strategies.find((s) => String(s.策略名稱).trim() === stratName) || defaultStrat;

    const gridPct = toNum(strat['網格間距%']) || 5;
    const trailPct = toNum(strat['移動停利回檔%']) || 8;
    const stopPct = toNum(strat['防守停損%']) || 10;

    const isShort = String(h.交易類型 || '').trim() === '融券';
    const retPct = isShort ? ((cost - price) / cost) * 100 : ((price - cost) / cost) * 100;
    const stopPrice = isShort ? cost * (1 + stopPct / 100) : cost * (1 - stopPct / 100);
    const nextGridPrice = isShort ? cost * (1 + gridPct / 100) : cost * (1 - gridPct / 100);
    const decimals = isUSMarket(h.市場) ? 2 : 1;

    // 1. 接近或跌破防守停損價
    if (retPct <= -(stopPct * 0.7)) {
      const breached = retPct <= -stopPct;
      alerts.push({
        type: 'stop',
        holdingId: h.ID,
        symbol: h.代號,
        name: h.名稱,
        title: breached
          ? `${h.代號} ${h.名稱} — 已觸及防守停損 (-${stopPct}%)`
          : `${h.代號} ${h.名稱} — 逼近防守停損價`,
        desc: `現價 ${formatPrice(price, decimals)}（報酬 ${formatSignedPct(retPct)}），防守停損價為 ${formatPrice(stopPrice, decimals)}，請確認紀律執行或減碼。`,
        priority: breached ? 1 : 2,
      });
    } else if (retPct <= -(gridPct * 0.85)) {
      // 2. 跌至網格下一階加碼區
      alerts.push({
        type: 'grid',
        holdingId: h.ID,
        symbol: h.代號,
        name: h.名稱,
        title: `${h.代號} ${h.名稱} — 進入網格加碼檢查區 (-${gridPct}%)`,
        desc: `現價 ${formatPrice(price, decimals)} 已接近下一階網格價 ${formatPrice(nextGridPrice, decimals)}，可至策略頁檢查條件後掛單。`,
        priority: 3,
      });
    } else if (retPct >= trailPct) {
      // 3. 獲利超過移動停利回檔閾值，建議上調移動停利
      const suggestedProtect = isShort ? price * (1 + trailPct / 100) : price * (1 - trailPct / 100);
      alerts.push({
        type: 'trail',
        holdingId: h.ID,
        symbol: h.代號,
        name: h.名稱,
        title: `${h.代號} ${h.名稱} — 獲利 ${formatSignedPct(retPct)}，建議上調移動停利`,
        desc: `依「${strat.策略名稱 || '預設策略'}」回檔 ${trailPct}% 設定，移動停利保護點位約在 ${formatPrice(suggestedProtect, decimals)}。`,
        priority: 4,
      });
    }
  });

  alerts.sort((a, b) => a.priority - b.priority);
  return alerts;
}

// ============================ 畫面渲染：共用 & 頂部列 ============================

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

// ============================ 分頁一：總覽儀表板 ============================

function renderDashboardView() {
  const brokers = getAllBrokersList();
  if (state.dashboardBroker !== 'ALL' && !brokers.includes(state.dashboardBroker)) {
    state.dashboardBroker = 'ALL';
  }

  // 1. 頂部券商篩選膠囊
  const pillsContainer = document.getElementById('dashboard-broker-pills');
  const pillItems = [{ key: 'ALL', label: '全部加總' }, ...brokers.map((b) => ({ key: b, label: b }))];
  pillsContainer.innerHTML = pillItems
    .map(
      (p) =>
        `<button type="button" class="pill-btn ${state.dashboardBroker === p.key ? 'active' : ''}" data-dash-broker="${escapeHtml(p.key)}">${escapeHtml(p.label)}</button>`
    )
    .join('');

  const metrics = computePortfolioMetrics(state.dashboardBroker);

  // 2. 核心資產卡片
  const lev = metrics.leverageRatio;
  const levClass = lev >= 1.7 ? 'is-high' : lev >= 1.3 ? 'is-warn' : 'is-safe';
  const levTextClass = lev >= 1.7 ? 'text-danger' : lev >= 1.3 ? 'text-warn' : 'text-primary';
  const meterPct = Math.min(100, Math.max(8, (lev / 2.2) * 100));
  const meterColor = lev >= 1.7 ? '#f97316' : lev >= 1.3 ? '#f59e0b' : '#38bdf8';

  const pnlClass = metrics.totalUnrealizedPnlTwd > 0 ? 'text-up' : metrics.totalUnrealizedPnlTwd < 0 ? 'text-down' : '';

  document.getElementById('dashboard-hero-cards').innerHTML = `
    <div class="hero-nav-card">
      <div class="hero-top">
        <div>
          <div class="hero-label">${state.dashboardBroker === 'ALL' ? '總淨值 (折合台幣 TWD)' : `${escapeHtml(state.dashboardBroker)} 淨值`}</div>
          <div class="hero-value num">${formatCurrencyTwd(metrics.totalNavTwd)}</div>
          <div class="hero-subline">
            <span>未實現損益：<strong class="num ${pnlClass}">${formatSignedCurrencyTwd(metrics.totalUnrealizedPnlTwd)}</strong></span>
            <span>可用現金：<strong class="num">${formatCurrencyTwd(metrics.cashAllTwd)}</strong></span>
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
        <div class="kpi-label">總持股曝險市值</div>
        <div class="kpi-val num">${formatCompactTwd(metrics.totalExposureTwd)}</div>
        <div class="kpi-sub">台股 + 美股折合台幣</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">投入總本金</div>
        <div class="kpi-val num">${formatCompactTwd(metrics.ownCapital)}</div>
        <div class="kpi-sub">${metrics.totalPrincipal > 0 ? '來自資金帳戶設定' : '依成本反推估算'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">總負債 (融資＋質押)</div>
        <div class="kpi-val num ${metrics.effectiveDebtTwd > 0 ? 'text-warn' : ''}">${formatCompactTwd(metrics.effectiveDebtTwd)}</div>
        <div class="kpi-sub">融資 ${formatCompactTwd(metrics.totalMarginDebt)} / 質押 ${formatCompactTwd(metrics.totalPledgeDebt)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">預估每月利息成本</div>
        <div class="kpi-val num ${metrics.estMonthlyInterest > 0 ? 'text-danger' : ''}">${formatCurrencyTwd(metrics.estMonthlyInterest)}</div>
        <div class="kpi-sub">年化約 ${formatCompactTwd(metrics.estMonthlyInterest * 12)}</div>
      </div>
    </div>
  `;

  // 3. 報酬率對比大盤卡片
  const comparisons = computeBenchmarkComparisons();
  const returnsEl = document.getElementById('dashboard-returns-card');
  if (!comparisons) {
    returnsEl.innerHTML = `
      <div class="card-header-row">
        <div>
          <h2 class="card-title">報酬率對比大盤</h2>
          <p class="card-subtitle">累積每日淨值紀錄後將自動繪製對比條</p>
        </div>
      </div>
      <div class="empty-state">目前尚無 3_每日淨值紀錄 資料</div>
    `;
  } else {
    const allVals = [];
    comparisons.forEach((c) => {
      [c.personal, c.taiex, c.etf0050, c.sp500].forEach((v) => {
        if (v !== null && Number.isFinite(v)) allVals.push(Math.abs(v));
      });
    });
    const maxAbs = Math.max(10, ...allVals);

    const renderBar = (label, val, isPersonal) => {
      const hasVal = val !== null && Number.isFinite(val);
      const width = hasVal ? Math.min(100, Math.max(4, (Math.abs(val) / maxAbs) * 100)) : 0;
      const valClass = !hasVal ? 'text-muted' : val > 0 ? 'text-up' : val < 0 ? 'text-down' : 'text-muted';
      const fillClass = isPersonal ? (val >= 0 ? 'is-up' : 'is-down') : 'is-bench';
      return `
        <div class="bar-row">
          <span class="bar-label">${label}</span>
          <div class="bar-track">
            <div class="bar-fill ${fillClass}" style="width:${width.toFixed(1)}%"></div>
          </div>
          <span class="bar-val num ${valClass}">${hasVal ? formatSignedPct(val) : '--'}</span>
        </div>
      `;
    };

    returnsEl.innerHTML = `
      <div class="card-header-row">
        <div>
          <h2 class="card-title">報酬率對比大盤</h2>
          <p class="card-subtitle">整體帳戶歷史結算基準對照</p>
        </div>
      </div>
      ${comparisons
        .map(
          (c) => `
        <div class="period-compare-group">
          <div class="period-compare-head">
            <span>${c.label}</span>
            <span class="num ${c.personal >= 0 ? 'text-up' : 'text-down'}">個人 ${formatSignedPct(c.personal)}</span>
          </div>
          ${renderBar('我的帳本', c.personal, true)}
          ${renderBar('TAIEX', c.taiex, false)}
          ${renderBar('0050', c.etf0050, false)}
          ${renderBar('S&P 500', c.sp500, false)}
        </div>`
        )
        .join('')}
    `;
  }

  // 4. 資產配置與前幾大持股佔比
  const totalGrossAssets = metrics.twValueTwd + metrics.usValueTwd + metrics.cashAllTwd;
  const twPct = totalGrossAssets > 0 ? (metrics.twValueTwd / totalGrossAssets) * 100 : 0;
  const usPct = totalGrossAssets > 0 ? (metrics.usValueTwd / totalGrossAssets) * 100 : 0;
  const cashPct = totalGrossAssets > 0 ? (metrics.cashAllTwd / totalGrossAssets) * 100 : 0;

  const topHoldings = [...metrics.enrichedHoldings]
    .sort((a, b) => b._marketValueTwd - a._marketValueTwd)
    .slice(0, 5);

  const navBase = metrics.totalNavTwd > 0 ? metrics.totalNavTwd : metrics.totalExposureTwd;

  document.getElementById('dashboard-allocation-card').innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">資產配置與核心部位</h2>
        <p class="card-subtitle">台股 vs. 美股 vs. 現金｜前 5 大持股佔淨值比</p>
      </div>
    </div>
    <div class="stacked-bar" aria-label="資產配置比例">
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
        ? '<div class="empty-state">尚無持股明細</div>'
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

  // 5. 今日智慧單提醒卡片
  const alerts = buildSmartOrderAlerts(metrics.enrichedHoldings);
  const alertsEl = document.getElementById('dashboard-alerts-card');
  alertsEl.innerHTML = `
    <div class="card-header-row">
      <div>
        <h2 class="card-title">今日智慧單提醒</h2>
        <p class="card-subtitle">自動比對現價與策略規則（移動停利 / 網格加碼 / 防守停損）</p>
      </div>
      <span class="badge badge-neutral">${alerts.length} 則提醒</span>
    </div>
    ${
      alerts.length === 0
        ? '<div class="empty-state">目前所有持股皆位於正常區間，無觸發智慧單調整條件。</div>'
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
  const usdTwd = getUsdTwdRate();
  const funds = state.dashboard.funds || [];

  // 1. 資金與槓桿總管區
  const totalSummary = funds.reduce(
    (acc, f) => {
      acc.principal += toNum(f.投入總本金) || 0;
      acc.cashTwd += toNum(f.可用現金TWD) || 0;
      acc.cashUsd += toNum(f.可用現金USD) || 0;
      acc.debt += (toNum(f.融資總額) || 0) + (toNum(f.質押總額) || 0);
      return acc;
    },
    { principal: 0, cashTwd: 0, cashUsd: 0, debt: 0 }
  );

  document.getElementById('funds-summary-strip').innerHTML = `
    <span>合計本金：<strong class="num">${formatCurrencyTwd(totalSummary.principal)}</strong></span>
    <span>總現金(折合)：<strong class="num">${formatCurrencyTwd(totalSummary.cashTwd + totalSummary.cashUsd * usdTwd)}</strong></span>
    <span>總負債：<strong class="num ${totalSummary.debt > 0 ? 'text-warn' : ''}">${formatCurrencyTwd(totalSummary.debt)}</strong></span>
  `;

  const fundsListEl = document.getElementById('funds-list');
  if (funds.length === 0) {
    fundsListEl.innerHTML = '<div class="empty-state">尚無券商資金資料，請點擊右上角「+ 新增券商」建立。</div>';
  } else {
    fundsListEl.innerHTML = funds
      .map((f) => {
        const debt = (toNum(f.融資總額) || 0) + (toNum(f.質押總額) || 0);
        return `
          <div class="fund-card" data-edit-fund="${escapeHtml(f.券商)}">
            <div class="fund-card-head">
              <span class="fund-broker-name">${escapeHtml(f.券商)}</span>
              <span class="badge badge-neutral">點擊編輯</span>
            </div>
            <div class="fund-metrics-grid">
              <div>
                <div class="fund-metric-label">投入總本金</div>
                <div class="fund-metric-val num">${formatCompactTwd(toNum(f.投入總本金) || 0)}</div>
              </div>
              <div>
                <div class="fund-metric-label">可用現金 TWD/USD</div>
                <div class="fund-metric-val num">${formatCompactTwd(toNum(f.可用現金TWD) || 0)} / $${formatNum(toNum(f.可用現金USD) || 0, 0)}</div>
              </div>
              <div>
                <div class="fund-metric-label">融資＋質押總額</div>
                <div class="fund-metric-val num ${debt > 0 ? 'text-warn' : ''}">${formatCompactTwd(debt)}</div>
              </div>
            </div>
            ${f.備註 ? `<div class="kpi-sub" style="margin-top:6px;">${escapeHtml(f.備註)}</div>` : ''}
          </div>
        `;
      })
      .join('');
  }

  // 2. 持股篩選列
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

  // 3. 計算佔總資金比率（以目前篩選範圍或全帳戶總淨值為基準）
  const allPortfolioMetrics = computePortfolioMetrics('ALL');
  const totalNavBase = allPortfolioMetrics.totalNavTwd > 0
    ? allPortfolioMetrics.totalNavTwd
    : allPortfolioMetrics.totalExposureTwd;

  const filtered = allPortfolioMetrics.enrichedHoldings.filter((h) => {
    const matchBroker = state.portfolioBroker === 'ALL' || String(h.券商).trim() === state.portfolioBroker;
    const matchMarket =
      state.portfolioMarket === 'ALL' ||
      (state.portfolioMarket === 'US' ? h._isUS : !h._isUS);
    return matchBroker && matchMarket;
  });

  const holdingsListEl = document.getElementById('holdings-list');
  if (filtered.length === 0) {
    holdingsListEl.innerHTML = '<div class="empty-state">此篩選條件下尚無持股紀錄。</div>';
    return;
  }

  holdingsListEl.innerHTML = filtered
    .map((h) => {
      const decimals = h._isUS ? 2 : 2;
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
      const loanAmt = toNum(h.借款金額) || 0;
      const loanRate = toNum(h['貸款利率%']) || 0;
      const tradeLabel = loanAmt > 0 && loanRate > 0 ? `${tradeType} ${loanRate}%` : tradeType;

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
              <div class="holding-mid-val num">${currencyPrefix}${formatPrice(h._price, decimals)}</div>
            </div>
            <div>
              <div class="holding-mid-label">成本均價</div>
              <div class="holding-mid-val num">${currencyPrefix}${formatPrice(h._cost, decimals)}</div>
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
              <button type="button" class="btn btn-secondary btn-sm" data-edit-holding="${escapeHtml(h.ID)}">編輯</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

// ============================ 分頁三：策略與智慧單 ============================

function renderStrategyView() {
  const strategies = state.dashboard.strategies || [];
  const holdings = state.dashboard.holdings || [];

  // 1. 策略下拉選單
  const stratSelect = document.getElementById('calc-strategy-select');
  if (!state.selectedStrategyName || !strategies.some((s) => s.策略名稱 === state.selectedStrategyName)) {
    state.selectedStrategyName = strategies[0] ? strategies[0].策略名稱 : '';
    state.checklistChecked = {};
  }

  stratSelect.innerHTML = strategies.length
    ? strategies
        .map(
          (s) =>
            `<option value="${escapeHtml(s.策略名稱)}" ${s.策略名稱 === state.selectedStrategyName ? 'selected' : ''}>${escapeHtml(s.策略名稱)} (${escapeHtml(s.初始基數設定 || '自訂')})</option>`
        )
        .join('')
    : '<option value="">請先新增策略</option>';

  // 2. 帶入現有持股下拉選單
  const holdingSelect = document.getElementById('calc-holding-select');
  holdingSelect.innerHTML =
    '<option value="">-- 新建買進部位 --</option>' +
    holdings
      .map(
        (h) =>
          `<option value="${escapeHtml(h.ID)}" ${h.ID === state.selectedCalcHoldingId ? 'selected' : ''}>${escapeHtml(h.代號)} ${escapeHtml(h.名稱)} (${escapeHtml(h.券商)})</option>`
      )
      .join('');

  // 若第一次進入尚未填入券商，預設帶入第一個券商
  const brokerInput = document.getElementById('calc-broker');
  if (!brokerInput.value.trim()) {
    brokerInput.value = getAllBrokersList()[0] || '永豐大戶投';
  }

  renderStrategyChecklistAndCalculator();
  renderStrategyRulesList();
}

function renderStrategyChecklistAndCalculator() {
  const strategies = state.dashboard.strategies || [];
  const currentStrat = strategies.find((s) => s.策略名稱 === state.selectedStrategyName) || strategies[0];

  // 1. 檢查項目清單
  const checklistItems = parseChecklistItems(currentStrat ? currentStrat.買進前檢查項目JSON : '[]');
  const container = document.getElementById('calc-checklist-container');
  const progressBadge = document.getElementById('calc-checklist-progress');
  const confirmBtn = document.getElementById('btn-confirm-buy-holding');

  if (checklistItems.length === 0) {
    container.innerHTML = '<div class="text-muted" style="font-size:12.5px;">此策略未設定檢查項目，可直接寫入。</div>';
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

  // 2. 智慧單參數生成
  const price = toNum(document.getElementById('calc-price').value);
  const qty = toNum(document.getElementById('calc-qty').value);
  const market = document.getElementById('calc-market').value;
  const isUS = market === 'US';
  const decimals = isUS ? 2 : 2;
  const unitLabel = isUS ? 'USD' : '元';

  const gridPct = currentStrat ? toNum(currentStrat['網格間距%']) || 5 : 5;
  const trailPct = currentStrat ? toNum(currentStrat['移動停利回檔%']) || 8 : 8;
  const stopPct = currentStrat ? toNum(currentStrat['防守停損%']) || 10 : 10;

  const stopPrice = price ? price * (1 - stopPct / 100) : null;
  const grid1Price = price ? price * (1 - gridPct / 100) : null;
  const grid2Price = price ? price * (1 - (gridPct * 2) / 100) : null;
  const trailTriggerPrice = price ? price * (1 + trailPct / 100) : null;
  const estAmount = price && qty ? price * qty * (isUS ? getUsdTwdRate() : 1) : null;

  document.getElementById('calc-smart-order-cards').innerHTML = `
    <div class="checklist-header" style="margin-bottom:4px;">
      <span>智慧單參數自動生成（可照抄至大戶投 / 投資先生）</span>
      ${estAmount ? `<span class="num text-muted" style="font-size:12px;">約 ${formatCompactTwd(estAmount)}</span>` : ''}
    </div>
    <div class="smart-order-grid">
      <div class="smart-param-card">
        <div class="smart-param-label">防守停損價 (-${stopPct}%)</div>
        <div class="smart-param-val num text-down">${stopPrice ? `${formatPrice(stopPrice, decimals)} ${unitLabel}` : '--'}</div>
        <div class="smart-param-sub">跌破即市價/限價觸發停損</div>
      </div>
      <div class="smart-param-card">
        <div class="smart-param-label">下一階網格加碼價 (-${gridPct}%)</div>
        <div class="smart-param-val num text-warn">${grid1Price ? `${formatPrice(grid1Price, decimals)} ${unitLabel}` : '--'}</div>
        <div class="smart-param-sub">第 2 階 (-${gridPct * 2}%): ${grid2Price ? formatPrice(grid2Price, decimals) : '--'}</div>
      </div>
      <div class="smart-param-card">
        <div class="smart-param-label">移動停利回檔設定</div>
        <div class="smart-param-val num text-up">回檔 ${trailPct}%</div>
        <div class="smart-param-sub">建議啟動價: ${trailTriggerPrice ? `${formatPrice(trailTriggerPrice, decimals)} ${unitLabel}` : '--'}</div>
      </div>
      <div class="smart-param-card">
        <div class="smart-param-label">策略初始基數</div>
        <div class="smart-param-val">${escapeHtml(currentStrat ? currentStrat.初始基數設定 || '標準' : '--')}</div>
        <div class="smart-param-sub">模板：${escapeHtml(currentStrat ? currentStrat.策略名稱 : '--')}</div>
      </div>
    </div>
  `;

  // 更新「更新至選中持股」按鈕狀態
  document.getElementById('btn-save-smart-order-to-holding').disabled = !state.selectedCalcHoldingId;
}

function buildSmartOrderSummaryText() {
  const strategies = state.dashboard.strategies || [];
  const currentStrat = strategies.find((s) => s.策略名稱 === state.selectedStrategyName) || strategies[0];
  const price = toNum(document.getElementById('calc-price').value);
  const market = document.getElementById('calc-market').value;
  const gridPct = currentStrat ? toNum(currentStrat['網格間距%']) || 5 : 5;
  const trailPct = currentStrat ? toNum(currentStrat['移動停利回檔%']) || 8 : 8;
  const stopPct = currentStrat ? toNum(currentStrat['防守停損%']) || 10 : 10;

  if (!price) {
    return `策略：${currentStrat ? currentStrat.策略名稱 : ''}｜移動停利回檔 ${trailPct}%｜網格間距 ${gridPct}%｜防守停損 ${stopPct}%`;
  }

  const unit = market === 'US' ? 'USD' : '元';
  const stopPrice = formatPrice(price * (1 - stopPct / 100), 2);
  const grid1 = formatPrice(price * (1 - gridPct / 100), 2);
  return `防守停損 ${stopPrice}${unit}｜下一階加碼 ${grid1}${unit}｜移動停利回檔 ${trailPct}%`;
}

function renderStrategyRulesList() {
  const strategies = state.dashboard.strategies || [];
  const container = document.getElementById('strategy-rules-list');

  if (strategies.length === 0) {
    container.innerHTML = '<div class="empty-state">尚未建立策略模板，請點擊「+ 新增策略」。</div>';
    return;
  }

  container.innerHTML = strategies
    .map((s) => {
      const checks = parseChecklistItems(s.買進前檢查項目JSON);
      return `
        <div class="strategy-rule-card">
          <div class="strategy-rule-head">
            <span class="strategy-rule-name">${escapeHtml(s.策略名稱)}</span>
            <button type="button" class="btn btn-secondary btn-sm" data-edit-strategy="${escapeHtml(s.策略名稱)}">編輯</button>
          </div>
          <div class="strategy-rule-params">
            <span class="badge badge-spot">${escapeHtml(s.初始基數設定 || '未設基數')}</span>
            <span class="badge badge-neutral">網格 ${toNum(s['網格間距%']) ?? 0}%</span>
            <span class="badge badge-neutral">移動停利 ${toNum(s['移動停利回檔%']) ?? 0}%</span>
            <span class="badge badge-margin">停損 ${toNum(s['防守停損%']) ?? 0}%</span>
          </div>
          <div class="kpi-sub">檢查項目 ${checks.length} 項${s.備註 ? ` ・ ${escapeHtml(s.備註)}` : ''}</div>
        </div>
      `;
    })
    .join('');
}

// ============================ 分頁四：類股雷達 ============================

function renderSectorsView() {
  const data = state.sectors;
  const listEl = document.getElementById('sector-list');
  const majorTabsEl = document.getElementById('sector-major-tabs');
  const summaryEl = document.getElementById('sector-summary-text');

  if (!data) {
    majorTabsEl.innerHTML = '';
    summaryEl.textContent = '載入中...';
    listEl.innerHTML = '<div class="empty-state">正在載入類股雷達資料...</div>';
    return;
  }

  const majorCategories = data.majorCategories || [];
  const allSubCount = (data.subCategoryRanking || []).length;

  // 1. 大分類橫向滑動頁籤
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

  // 2. 週期按鈕同步
  document.querySelectorAll('#sector-period-pills .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.period === state.sectorPeriod);
  });
  document.getElementById('sector-sort-indicator').textContent = state.sectorSortDesc ? '▼' : '▲';

  // 3. 組合要顯示的細項族群清單（全部模式合併跨大分類多標籤族群與其不重複成分股）
  let groups = [];
  if (state.sectorMajor === 'ALL') {
    const mergedStocksBySub = {};
    majorCategories.forEach((m) => {
      (m.subGroups || []).forEach((sg) => {
        if (!mergedStocksBySub[sg.subCategory]) {
          mergedStocksBySub[sg.subCategory] = new Map();
        }
        (sg.stocks || []).forEach((st) => {
          const symKey = `${st.market || 'TW'}:${st.symbol}`;
          if (!mergedStocksBySub[sg.subCategory].has(symKey)) {
            mergedStocksBySub[sg.subCategory].set(symKey, st);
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
      stocks: sg.stocks || [],
    }));
  }

  // 4. 搜尋篩選（支援搜尋族群名稱、大分類、股票代號、股票名稱）
  const q = state.sectorSearch.trim().toLowerCase();
  const heldSymbolSet = new Set(
    (state.dashboard.holdings || []).map((h) => String(h.代號 || '').trim().toUpperCase())
  );

  let filteredGroups = groups;
  if (q) {
    filteredGroups = groups
      .map((g) => {
        const groupMatched =
          g.subCategory.toLowerCase().includes(q) ||
          g.majorLabel.toLowerCase().includes(q);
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

  // 5. 依所選週期排序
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
  summaryEl.textContent = `顯示 ${filteredGroups.length} 個族群・${periodLabel}平均漲跌幅`;

  if (filteredGroups.length === 0) {
    listEl.innerHTML = '<div class="empty-state">找不到符合搜尋條件的類股或個股。</div>';
    return;
  }

  listEl.innerHTML = filteredGroups
    .map((g) => {
      const avgVal = getGroupMetric(g);
      const pillClass = avgVal === null ? 'is-flat' : avgVal > 0 ? 'is-up' : avgVal < 0 ? 'is-down' : 'is-flat';
      const isOpen = Boolean(state.sectorExpanded[g.key] || g._autoExpand);

      // 依所選週期排序底下成分股
      const sortedStocks = [...g._visibleStocks].sort((a, b) => {
        const va = getStockMetric(a);
        const vb = getStockMetric(b);
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return state.sectorSortDesc ? vb - va : va - vb;
      });

      const heldInGroupCount = g.stocks.filter((st) => heldSymbolSet.has(String(st.symbol || '').toUpperCase())).length;

      return `
        <div class="sector-item ${isOpen ? 'is-open' : ''}">
          <button type="button" class="sector-row-btn" data-toggle-sector="${escapeHtml(g.key)}">
            <div class="sector-row-left">
              <div class="sector-sub-name">
                <span>${escapeHtml(g.subCategory)}</span>
                ${heldInGroupCount > 0 ? `<span class="badge badge-holding">持股 ${heldInGroupCount}</span>` : ''}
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
                      ${st.market === 'US' ? '<span class="badge badge-neutral">US</span>' : ''}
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

// ============================ Modals 操作邏輯 ============================

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function openSettingsModal() {
  document.getElementById('input-gas-url').value = getApiUrl();
  const statusEl = document.getElementById('settings-test-status');
  statusEl.classList.add('hidden');
  openModal('modal-settings');
}

function openHoldingModal(holdingId = '') {
  const form = document.getElementById('form-holding');
  form.reset();
  const delBtn = document.getElementById('btn-delete-holding');

  if (!holdingId) {
    document.getElementById('modal-holding-title').textContent = '新增持股';
    document.getElementById('holding-id').value = '';
    document.getElementById('holding-row-index').value = '';
    document.getElementById('holding-broker').value = getAllBrokersList()[0] || '永豐大戶投';
    document.getElementById('holding-market').value = 'TW';
    document.getElementById('holding-trade-type').value = '現股';
    document.getElementById('holding-loan-amount').value = 0;
    document.getElementById('holding-loan-rate').value = 0;
    document.getElementById('holding-strategy').value = (state.dashboard.strategies[0] && state.dashboard.strategies[0].策略名稱) || '';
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
    document.getElementById('holding-change-pct').value = h['漲跌幅%'] ?? '';
    document.getElementById('holding-trade-type').value = h.交易類型 || '現股';
    document.getElementById('holding-loan-amount').value = h.借款金額 ?? 0;
    document.getElementById('holding-loan-rate').value = h['貸款利率%'] ?? 0;
    document.getElementById('holding-strategy').value = h.採用策略 || '';
    document.getElementById('holding-smart-note').value = h.智慧單設定紀錄 || '';
    delBtn.classList.remove('hidden');
  }
  openModal('modal-holding');
}

function openFundModal(brokerName = '') {
  const form = document.getElementById('form-fund');
  form.reset();
  const delBtn = document.getElementById('btn-delete-fund');

  if (!brokerName) {
    document.getElementById('modal-fund-title').textContent = '新增券商資金帳戶';
    document.getElementById('fund-original-broker').value = '';
    document.getElementById('fund-row-index').value = '';
    delBtn.classList.add('hidden');
  } else {
    const f = (state.dashboard.funds || []).find((item) => item.券商 === brokerName);
    if (!f) return;
    document.getElementById('modal-fund-title').textContent = `編輯資金：${f.券商}`;
    document.getElementById('fund-original-broker').value = f.券商 || '';
    document.getElementById('fund-row-index').value = f._rowIndex || '';
    document.getElementById('fund-broker').value = f.券商 || '';
    document.getElementById('fund-principal').value = f.投入總本金 ?? 0;
    document.getElementById('fund-cash-twd').value = f.可用現金TWD ?? 0;
    document.getElementById('fund-cash-usd').value = f.可用現金USD ?? 0;
    document.getElementById('fund-margin').value = f.融資總額 ?? 0;
    document.getElementById('fund-pledge').value = f.質押總額 ?? 0;
    document.getElementById('fund-short-deposit').value = f.融券保證金 ?? 0;
    document.getElementById('fund-note').value = f.備註 || '';
    delBtn.classList.remove('hidden');
  }
  openModal('modal-fund');
}

function openStrategyModal(strategyName = '') {
  const form = document.getElementById('form-strategy');
  form.reset();
  const delBtn = document.getElementById('btn-delete-strategy');

  if (!strategyName) {
    document.getElementById('modal-strategy-title').textContent = '新增策略規則';
    document.getElementById('strategy-original-name').value = '';
    document.getElementById('strategy-row-index').value = '';
    document.getElementById('strategy-grid-pct').value = 5;
    document.getElementById('strategy-trailing-pct').value = 8;
    document.getElementById('strategy-stoploss-pct').value = 10;
    delBtn.classList.add('hidden');
  } else {
    const s = (state.dashboard.strategies || []).find((item) => item.策略名稱 === strategyName);
    if (!s) return;
    document.getElementById('modal-strategy-title').textContent = `編輯策略：${s.策略名稱}`;
    document.getElementById('strategy-original-name').value = s.策略名稱 || '';
    document.getElementById('strategy-row-index').value = s._rowIndex || '';
    document.getElementById('strategy-name').value = s.策略名稱 || '';
    document.getElementById('strategy-base-unit').value = s.初始基數設定 || '';
    document.getElementById('strategy-grid-pct').value = s['網格間距%'] ?? 5;
    document.getElementById('strategy-trailing-pct').value = s['移動停利回檔%'] ?? 8;
    document.getElementById('strategy-stoploss-pct').value = s['防守停損%'] ?? 10;
    document.getElementById('strategy-checklist-lines').value = parseChecklistItems(s.買進前檢查項目JSON).join('\n');
    document.getElementById('strategy-note').value = s.備註 || '';
    delBtn.classList.remove('hidden');
  }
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

  // 類股雷達：延遲按需載入（Lazy Load）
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

  document.getElementById('calc-broker').value = h.券商 || '';
  document.getElementById('calc-market').value = isUSMarket(h.市場) ? 'US' : 'TW';
  document.getElementById('calc-trade-type').value = h.交易類型 || '現股';
  document.getElementById('calc-symbol').value = h.代號 || '';
  document.getElementById('calc-name').value = h.名稱 || '';
  document.getElementById('calc-price').value = toNum(h.現價) || toNum(h.成本均價) || '';
  document.getElementById('calc-qty').value = toNum(h.股數) || '';
  document.getElementById('calc-loan-amount').value = toNum(h.借款金額) || 0;
  document.getElementById('calc-loan-rate').value = toNum(h['貸款利率%']) || 0;

  switchTab('strategy');
  renderStrategyView();
}

function bindEvents() {
  // 底部 4 大分頁導覽
  document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // 頂部按鈕
  document.getElementById('btn-refresh').addEventListener('click', handleManualRefreshPrices);
  document.getElementById('btn-settings').addEventListener('click', openSettingsModal);

  // Modal 關閉鈕 & 背景點擊關閉
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // 委派事件：Dashboard / Portfolio / Strategy / Sectors
  document.getElementById('view-dashboard').addEventListener('click', (e) => {
    const brokerBtn = e.target.closest('[data-dash-broker]');
    if (brokerBtn) {
      state.dashboardBroker = brokerBtn.dataset.dashBroker;
      renderDashboardView();
      return;
    }
    const jumpBtn = e.target.closest('[data-jump-strategy]');
    if (jumpBtn) {
      jumpToStrategyWithHolding(jumpBtn.dataset.jumpStrategy);
    }
  });

  document.getElementById('view-portfolio').addEventListener('click', (e) => {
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
    const jumpBtn = e.target.closest('[data-jump-strategy]');
    if (jumpBtn) {
      jumpToStrategyWithHolding(jumpBtn.dataset.jumpStrategy);
    }
  });

  document.getElementById('btn-add-fund').addEventListener('click', () => openFundModal(''));
  document.getElementById('btn-add-holding').addEventListener('click', () => openHoldingModal(''));
  document.getElementById('btn-add-strategy').addEventListener('click', () => openStrategyModal(''));

  // 策略頁互動
  document.getElementById('calc-strategy-select').addEventListener('change', (e) => {
    state.selectedStrategyName = e.target.value;
    state.checklistChecked = {};
    renderStrategyChecklistAndCalculator();
  });

  document.getElementById('calc-holding-select').addEventListener('change', (e) => {
    const id = e.target.value;
    state.selectedCalcHoldingId = id;
    if (id) {
      jumpToStrategyWithHolding(id);
    } else {
      renderStrategyChecklistAndCalculator();
    }
  });

  ['calc-price', 'calc-qty', 'calc-market'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderStrategyChecklistAndCalculator);
    document.getElementById(id).addEventListener('change', renderStrategyChecklistAndCalculator);
  });

  document.getElementById('calc-checklist-container').addEventListener('change', (e) => {
    if (e.target.matches('[data-check-idx]')) {
      state.checklistChecked[e.target.dataset.checkIdx] = e.target.checked;
      renderStrategyChecklistAndCalculator();
    }
  });

  document.getElementById('btn-copy-smart-order').addEventListener('click', async () => {
    const text = buildSmartOrderSummaryText();
    try {
      await navigator.clipboard.writeText(text);
      showToast('已複製智慧單設定參數！', 'ok');
    } catch (_) {
      showToast(text, 'ok');
    }
  });

  document.getElementById('btn-save-smart-order-to-holding').addEventListener('click', async () => {
    const id = state.selectedCalcHoldingId;
    if (!id) return;
    const summaryText = buildSmartOrderSummaryText();
    try {
      await apiPost({
        sheet: '1_持股明細',
        operation: 'update',
        id,
        data: {
          採用策略: state.selectedStrategyName,
          智慧單設定紀錄: summaryText,
        },
      });
      await loadDashboardSWR(true);
      showToast('已更新該筆持股的智慧單紀錄！', 'ok');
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
    const loanAmount = toNum(document.getElementById('calc-loan-amount').value) || 0;
    const loanRate = toNum(document.getElementById('calc-loan-rate').value) || 0;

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
          借款金額: loanAmount,
          '貸款利率%': loanRate,
          採用策略: state.selectedStrategyName,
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
    if (editBtn) {
      openStrategyModal(editBtn.dataset.editStrategy);
    }
  });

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
    showToast('正在更新類股排行資料...', 'ok');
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

  // Modal：設定儲存 & 測試連線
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
      statusEl.textContent = `連線成功！已讀取 ${(json.data.holdings || []).length} 筆持股與即時匯率 ${json.data.meta ? json.data.meta.usdTwd : ''}`;
      statusEl.classList.add('is-ok');
    } catch (err) {
      statusEl.textContent = `連線失敗：${err.message}（請確認 Web App 部署權限為「所有人」）`;
      statusEl.classList.add('is-err');
    }
  });

  document.getElementById('btn-save-settings').addEventListener('click', async () => {
    const newUrl = document.getElementById('input-gas-url').value.trim();
    if (newUrl) {
      localStorage.setItem(STORAGE_KEYS.API_URL, newUrl);
    } else {
      localStorage.removeItem(STORAGE_KEYS.API_URL);
    }
    localStorage.removeItem(STORAGE_KEYS.CACHE_DASHBOARD);
    localStorage.removeItem(STORAGE_KEYS.CACHE_SECTORS);
    state.sectors = null;
    state.sectorsLoadedOnce = false;

    closeModal('modal-settings');
    updateHeaderMeta();
    await loadDashboardSWR(true);
    if (state.activeTab === 'sectors') {
      await loadSectorsSWR(true);
    }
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
    const priceRaw = document.getElementById('holding-price').value.trim();

    const data = {
      券商: document.getElementById('holding-broker').value.trim(),
      市場: market,
      代號: document.getElementById('holding-symbol').value.trim().toUpperCase(),
      名稱: document.getElementById('holding-name').value.trim(),
      股數: toNum(document.getElementById('holding-shares').value) || 0,
      成本均價: toNum(document.getElementById('holding-cost').value) || 0,
      現價: priceRaw === '' ? '' : toNum(priceRaw),
      '漲跌幅%': toNum(document.getElementById('holding-change-pct').value) || 0,
      交易類型: document.getElementById('holding-trade-type').value,
      借款金額: toNum(document.getElementById('holding-loan-amount').value) || 0,
      '貸款利率%': toNum(document.getElementById('holding-loan-rate').value) || 0,
      採用策略: document.getElementById('holding-strategy').value.trim(),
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

  // Modal：資金與槓桿 CRUD 表單
  document.getElementById('form-fund').addEventListener('submit', async (e) => {
    e.preventDefault();
    const origBroker = document.getElementById('fund-original-broker').value.trim();
    const rowIndex = document.getElementById('fund-row-index').value.trim();
    const data = {
      券商: document.getElementById('fund-broker').value.trim(),
      投入總本金: toNum(document.getElementById('fund-principal').value) || 0,
      可用現金TWD: toNum(document.getElementById('fund-cash-twd').value) || 0,
      可用現金USD: toNum(document.getElementById('fund-cash-usd').value) || 0,
      融資總額: toNum(document.getElementById('fund-margin').value) || 0,
      質押總額: toNum(document.getElementById('fund-pledge').value) || 0,
      融券保證金: toNum(document.getElementById('fund-short-deposit').value) || 0,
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
    const checklistLines = document.getElementById('strategy-checklist-lines').value
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const data = {
      策略名稱: document.getElementById('strategy-name').value.trim(),
      初始基數設定: document.getElementById('strategy-base-unit').value.trim(),
      買進前檢查項目JSON: JSON.stringify(checklistLines),
      '網格間距%': toNum(document.getElementById('strategy-grid-pct').value) || 0,
      '移動停利回檔%': toNum(document.getElementById('strategy-trailing-pct').value) || 0,
      '防守停損%': toNum(document.getElementById('strategy-stoploss-pct').value) || 0,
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
  if (abs >= 100000000) {
    return `${sign}${(abs / 100000000).toFixed(2)}億`;
  }
  if (abs >= 100000) {
    return `${sign}${(abs / 10000).toFixed(1)}萬`;
  }
  return `${sign}NT$${formatNum(Math.round(abs), 0)}`;
}

function formatSignedPct(val) {
  const n = Number(val || 0);
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toFixed(2)}%`;
}

function formatSharesDisplay(shares, isUS) {
  if (isUS) {
    return `${formatPrice(shares, 4)} 股`;
  }
  if (shares >= 1000 && shares % 1000 === 0) {
    return `${shares / 1000} 張 (${formatNum(shares, 0)}股)`;
  }
  return `${formatNum(shares, 0)} 股`;
}

function parseChecklistItems(raw) {
  if (Array.isArray(raw)) return raw;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch (_) {
    return String(raw)
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
}

function normalizeDateStr(val) {
  if (!val) return '';
  return String(val).slice(0, 10);
}

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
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
  setTimeout(() => {
    toast.remove();
  }, 3200);
}

// ============================ 啟動流程 & SW 註冊 ============================

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // ignore registration errors on unsupported previews
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  updateHeaderMeta();
  loadDashboardSWR(true);
  registerServiceWorker();
});
